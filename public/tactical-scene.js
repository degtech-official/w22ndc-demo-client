import {WorkshopMotion} from "./workshop-lift.js";
const KINDS = { DRONE:"drone", CENTER:"center", WORKSHOP:"workshop", TARGET:"target", PILE:"pile", TRAILER:"wagon" };
export function markerKey(m) {
    return m.objectId ?? (m.unitId ? "unit:"+m.unitId : m.pileId!=null ? "pile:"+m.pileId : [m.kind,m.x,m.y].join(":"));
}

export function inSight(point, circles) {
    return circles.some(circle=>Math.hypot(point.x-circle.x,point.y-circle.y)<=circle.radius);
}

export function locatorCoverage(views, legacyRadius) {
    return views.flatMap(({locator,objects})=>{
        if (locator?.status!=="ONLINE" || !Number.isFinite(locator.position?.x) || !Number.isFinite(locator.position?.y)) return [];
        // Older servers only confirm individual detections. Clear just the measured contacts when no public range is known.
        const radius=locator.sightRadiusMeters ?? legacyRadius;
        if (radius==null) return [locator,...objects].filter(o=>o.position).map(o=>({...o.position,
            radius:Math.max(1,o.radiusMeters ?? Math.hypot(o.widthMeters??0,o.depthMeters??0)/2)}));
        return radius>0?[{...locator.position,radius}]:[];
    });
}
// The snapshot never carries a hidden aim target. Interpolate only the reported axes.
export function weaponPose(source) {
    if (!Number.isFinite(source?.weaponHeadingRadians)) return {};
    return { weaponHeadingRadians:source.weaponHeadingRadians,
        weaponElevationRadians:source.weaponElevationRadians ?? 0, lastShotTick:source.lastShotTick ?? null };
}

export function runningOrders(orders) {
    return orders?.running ?? (orders?.current ? [orders.current] : []);
}

function turnDelta(a,b) {
    const d=b-a;
    const turn=Math.atan2(Math.sin(d),Math.cos(d));
    return Math.abs(Math.abs(turn)-Math.PI)<1e-6 ? Math.PI : turn;
}

function weaponTrack(m,previous,time,tick) {
    if (m.kind==="wreck" || !Number.isFinite(m.weaponHeadingRadians)) return null;
    if (previous && tick < previous.tick) return previous;
    const yaw=m.weaponHeadingRadians, pitch=m.weaponElevationRadians??0;
    const last=m.lastShotTick??-1;
    if (previous && previous.yaw===yaw && previous.pitch===pitch && previous.last===last) {
        previous.tick=tick;
        return previous;
    }
    const current=previous && weaponFrame(previous,time);
    const from=current?.weaponHeadingRadians ?? yaw;
    const rise=current?.weaponElevationRadians ?? pitch;
    const turn=turnDelta(from,yaw);
    const duration=Math.min(150,150*Math.max(Math.abs(turn),Math.abs(rise-pitch))/Math.PI);
    const fired=previous && last>previous.last && (!Number.isFinite(tick) || tick-last<=60);
    return {tick,start:time,duration,from,rise,turn,yaw,pitch,last,
        flashAt:fired ? time+duration : previous?.flashAt ?? -Infinity};
}

function weaponFrame(g,time) {
    const t=g.duration ? Math.min(1,Math.max(0,(time-g.start)/g.duration)) : 1;
    const age=time-g.flashAt;
    return { weaponHeadingRadians:t===1?g.yaw:g.from+g.turn*t,
        weaponElevationRadians:g.rise+(g.pitch-g.rise)*t,
        muzzleFlash:age>=0 && age<130 ? 1-age/130 : 0 };
}

const FOOTPRINT_FIELDS = { width:"widthMeters", depth:"depthMeters", radius:"radiusMeters", altitude:"altitudeMeters" };

function contactGeometry(contact) {
    const geometry = {};
    for (const [key,field] of Object.entries(FOOTPRINT_FIELDS)) {
        if (Number.isFinite(contact[field])) geometry[key] = contact[field];
    }
    return geometry;
}

export function withObservedObjects(scene, state) {
    const byId = new Map((state.objects ?? []).map(object=>[object.id,object]));
    const byPosition = new Map();
    for (const contact of byId.values()) {
        byPosition.set(`${contact.kind}:${contact.position.x}:${contact.position.y}`,contact);
    }
    const sourceKind = {center:"CENTER",workshop:"WORKSHOP",pad:null,target:"TARGET",pile:"PILE",
        wagon:"TRAILER",evader:"DRONE",recovered:"DRONE"};
    const drawn = new Set();
    const markers = scene.markers.map(marker => {
        const id = marker.objectId ?? (marker.unitId ? "unit:"+marker.unitId : marker.pileId != null ? "pile:"+marker.pileId : null);
        const key = `:${marker.x}:${marker.y}`;
        const source = byId.get(id) ?? byPosition.get(sourceKind[marker.kind]+key)
            ?? (marker.kind === "center" ? byPosition.get("WORKSHOP"+key) : null);
        if (!source) return marker;
        drawn.add(source.id);
        return {...marker,...contactGeometry(source),objectId:source.id,
            kind:marker.kind === "center" && source.kind === "WORKSHOP" ? "workshop" : marker.kind};
    });
    for (const contact of byId.values()) {
        const kind = contact.kind === "TARGET" && contact.id.startsWith("artifact:") ? "artifact" : KINDS[contact.kind];
        if (!kind || drawn.has(contact.id)) continue;
        if (kind === "artifact" && markers.some(marker => marker.artifact &&
                (((marker.unitId || marker.targetUnitId) && contact.id === "artifact:unit:"+(marker.unitId ?? marker.targetUnitId)) ||
                 (marker.pileId != null && contact.id === "artifact:pile:"+marker.pileId)))) continue;
        const team = /^(?:base:|workshop:|unit:)(blue|red|green|amber)(?:-|$)/i.exec(contact.id)?.[1]?.toUpperCase();
        const pileId = kind === "pile" && /^pile:\d+$/.test(contact.id) ? Number(contact.id.slice(5)) : undefined;
        const isDrone = kind === "drone";
        const seen = state.contacts?.find(entry=>entry.id===contact.id);
        const shape = seen?.recoverable ? "wreck" : kind;
        markers.push({...contact.position,...contactGeometry(contact),kind:shape,team,objectId:contact.id,pileId,
            isDrone, heading:seen?.headingRadians,...weaponPose(seen), label:kind==="workshop"?"Цех сборки":kind === "center" ? "Главный центр" :
                kind === "artifact" ? "Артефакт" : undefined});
    }
    return {...scene,markers};
}

/** Targets are available only for orders issued by this client and matched to a server receipt. */
export function mapOrders(state, receipts, selection, now) {
    if (state?.phase !== "RUNNING") return [];
    const active=new Map();
    for (const u of state.arena?.units ?? [])
        for (const id of u.activeOrderIds ?? [u.activeOrderId]) if (id!=null) active.set(id,u.id);
    for (const order of state.running ?? [state.active ?? state.drone?.active]) {
        if (order) active.set(order.id,receipts.get(order.id)?.unitId);
    }
    const orders = [];
    for (const [id,order] of receipts) {
        if (active.has(id)) order.seenActive = true;
        const done = state.lastOutcome?.orderId === id || state.drone?.lastOutcome?.orderId === id;
        if (done || !active.has(id) && (order.seenActive || now-order.createdAt > 15_000)) {
            receipts.delete(id);
            continue;
        }
        if (!selection.size || selection.has(order.unitId)) {
            if (active.has(id) || selection.has(order.unitId) || now-order.createdAt < 1600)
                orders.push({...order,active:active.has(id)});
        }
    }
    for (const [id,unitId] of active) {
        if (unitId && !receipts.has(id) && (!selection.size || selection.has(unitId))) {
            orders.push({unitId,type:"BUSY",active:true});
        }
    }
    return orders;
}

// Only interpolate poses. Contact membership, sensor readings and order targets
// always come from the newest snapshot, including the first frame after a loss.
export class MapMotion {
    tracks=new Map();
    dispatch=new WorkshopMotion();
    update(scene,time) {
        this.dispatch.update(scene.dispatch,time);
        const previous=this.tracks;
        this.tracks=new Map();
        for(const m of scene.markers) {
            if(m.stale || !(m.unitId || m.isDrone || m.kind==="wagon" || m.kind==="evader"))continue;
            const key=markerKey(m), old=previous.get(key);
            const gun=weaponTrack(m,old?.gun,time,scene.tick);
            const to={x:m.x,y:m.y,heading:m.heading,course:m.course};
            if(old && Object.keys(to).every(k=>to[k]===old.to[k])) {
                old.gun=gun;
                this.tracks.set(key,old);
                continue;
            }
            const dt=old?time-old.start:0;
            const jump=!old || dt>500 || Math.hypot(m.x-old.to.x,m.y-old.to.y)>10;
            const duration=jump?0:Math.min(180,Math.max(34,dt));
            this.tracks.set(key,{from:jump?to:this.pose(old,time),to,start:time,duration,gun});
        }
    }
    pose({from,to,start,duration},time) {
        if(!duration || time>=start+duration)return to;
        const t=Math.max(0,(time-start)/duration);
        const turn=k=>{
            const d=to[k]-from[k];
            return Number.isFinite(d)?from[k]+turnDelta(from[k],to[k])*t:to[k];
        };
        return {x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t,heading:turn("heading"),course:turn("course")};
    }
    frame(scene,time) {
        this.moving=false;
        const markers=scene.markers.map(m=>{
            const track=this.tracks.get(markerKey(m));
            if(!track)return m;
            const g=track.gun;
            const turning=g && (time<g.start+g.duration || time<g.flashAt+130);
            if(!turning && time>=track.start+track.duration)return m;
            this.moving=true;
            return {...m,...this.pose(track,time),...(g?weaponFrame(g,time):{})};
        });
        const reception=this.dispatch.frame(time);
        if (reception) {
            this.moving||=reception.animating;
            return {...scene,markers,reception};
        }
        return this.moving?{...scene,markers}:scene;
    }
}
