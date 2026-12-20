import {runningOrders} from "./tactical-scene.js";
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const bearing = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
const angle = radians => Math.atan2(Math.sin(radians),Math.cos(radians));
const point = (center,heading,radius) => ({x:center.x+radius*Math.cos(heading),y:center.y+radius*Math.sin(heading)});
const radius = marker => marker.radius ?? Math.hypot(marker.width??0,marker.depth??0)/2;
const command = (actor,type,fields={}) => ({unitId:actor.unitId,type,...fields});
const go = (actor,target) => command(actor,"GO",{target});

function crosses(a,b,r) {
    let start=.001, end=.999;
    for (const [k,min,max] of [['x',r.left,r.right],['y',r.top,r.bottom]]) {
        const velocity=b[k]-a[k];
        if (Math.abs(velocity)<1e-8) {
            if (a[k]<=min || a[k]>=max) return false;
        } else {
            const first=(min-a[k])/velocity,last=(max-a[k])/velocity;
            start=Math.max(start,Math.min(first,last));
            end=Math.min(end,Math.max(first,last));
            if (start>=end) return false;
        }
    }
    return true;
}

export function groundRoute(start,goal,obstacles,bounds) {
    const direct=(a,b)=>obstacles.every(block=>!crosses(a,b,block));
    if (direct(start,goal)) return [goal];
    const points=[start,goal,...obstacles.flatMap(r=>
        [r.left-.35,r.right+.35].flatMap(x=>[r.top-.35,r.bottom+.35].map(y=>({x,y}))))
        .filter(p=>!bounds || p.x>=bounds.left && p.x<=bounds.right && p.y>=bounds.top && p.y<=bounds.bottom)];
    const best=Array(points.length).fill(Infinity), previous=Array(points.length).fill(-1), pending=new Set(points.keys());
    best[0]=0;
    while (pending.size) {
        let current=-1;
        for (const index of pending) if (current<0 || best[index]<best[current]) current=index;
        if (!Number.isFinite(best[current])) break;
        if (current===1) {
            const path=[];
            for(let at=1;at>0;at=previous[at]) path.unshift(points[at]);
            return path;
        }
        pending.delete(current);
        for (const next of pending) {
            const length=best[current]+distance(points[current],points[next]);
            if (length>=best[next] || !direct(points[current],points[next])) continue;
            best[next]=length;
            previous[next]=current;
        }
    }
    return [goal];
}

// Route the approach in a compound order around the known static obstacles.
// Do not modify a standalone GO or send extra waypoints on a clear path.
export function routeApproach(orders,actor,scene,from=actor) {
    if (!actor || actor.airborne || orders.length<2 || orders[0].type!=="GO") return orders;
    const goal=orders[0].target;
    const padding=Math.max(radius(actor),({m:2.24,l:4.2,s:1.35})[actor.hull]??1.2)+.4;
    const boxes=[...scene.walls,...(scene.reserved?[scene.reserved]:[]),
        ...scene.markers.filter(m=>["center","workshop","pile"].includes(m.kind))].flatMap(m=>{
        const w=(m.width/2 || m.radius || 0)+padding, h=((m.depth??m.height)/2 || m.radius || 0)+padding;
        const inside=p=>Math.abs(p.x-m.x)<=w && Math.abs(p.y-m.y)<=h;
        if(inside(from) || inside(goal))return [];
        return [{left:m.x-w,right:m.x+w,top:m.y-h,bottom:m.y+h}];
    });
    const b=scene.bounds;
    const limits=b && {left:b.left+padding,right:b.right-padding,top:b.top+padding,bottom:b.bottom-padding};
    return [...groundRoute(from,goal,boxes,limits).map(p=>go(actor,p)),...orders.slice(1)];
}

function approach(actor,marker,range) {
    const target=point(marker,bearing(marker,actor),range);
    if(actor.airborne)target.z=1;
    return go(actor,target);
}

export function plannedGrip(held,book,piles=[]) {
    for(const order of [...runningOrders(book),...(book?.queue??[])]) {
        if(order?.type==="TAKE")held=piles.find(p=>p.id===order.pileId)?.top??{};
        else if(["PUT_CARGO","PUT_GROUND","HITCH"].includes(order?.type))held=null;
    }
    return held;
}

// Plan a compound action from the last known waypoint and orientation. Keep
// the actual position for rendering and for the server's interaction checks.
export function afterQueue(actor,book,piles=[]) {
    let pose=actor;
    for (const order of [...runningOrders(book),...(book?.queue??[])]) {
        if(order?.type==="GO" && order.target) {
            const {x,y,z}=order.target;
            pose={...pose,x,y,altitude:z??pose.altitude,plannedMove:true,heading:bearing(pose,{x,y})};
        } else if(order?.type==="TURN") {
            pose={...pose,heading:order.headingRadians};
        } else if(order?.type==="FACE_PILE") {
            const pile=piles.find(p=>p.id===order.pileId);
            if(pile?.position)pose={...pose,heading:bearing(pose,pile.position)};
        }
    }
    return pose;
}

function atPile(actor,marker,pile) {
    const offset=actor.airborne?1.35:actor.hull==="m"?3:actor.hull==="l"?4.7:2.1;
    const reachable=(actor.plannedMove || pile.canReach) &&
        distance(actor,marker)<=(pile.radiusMeters??radius(marker))+offset+(actor.plannedMove ? .25 : 1.6);
    const facing=reachable && !actor.plannedMove && pile.canInteract && Math.abs(angle(bearing(actor,marker)-(actor.heading??0)))<.65;
    const orders=[];
    if(!reachable)orders.push(approach(actor,marker,(pile.radiusMeters??radius(marker))+offset));
    if(!facing)orders.push(command(actor,"FACE_PILE",{pileId:pile.id}));
    return orders;
}

// All three commands are normal unit orders. Keep the original direction even if
// the HTTP snapshot changes between the two turns.
export function putBeside(actor,objects=[],bounds,reserved) {
    const original=actor.heading??0;
    const side=[1,-1].map(s=>angle(original+s*Math.PI/2));
    const free=side.find(heading=>{
        const target=point(actor,heading,3.2);
        if(bounds && (target.x<bounds.left+.6 || target.x>bounds.right-.6 || target.y<bounds.top+.6 || target.y>bounds.bottom-.6))return false;
        if(reserved && Math.abs(target.x-reserved.x)<reserved.width/2+.65 && Math.abs(target.y-reserved.y)<reserved.depth/2+.65)return false;
        return objects.every(m=>m.unitId===actor.unitId || distance(m,target)>radius(m)+.65);
    });
    if(free==null)return [];
    return [command(actor,"TURN",{headingRadians:free}),command(actor,"PUT_GROUND"),command(actor,"TURN",{headingRadians:original})];
}

// The entire construction pad is protected from the first tick. Keep the
// rectangular strip in front of every open gate free even for long chassis.
export function clearOfWorkshop(p,layout,margin,allowExit=false){
    if(!layout)return true;
    const r=layout.reserved;
    if(Math.abs(p.x-r.center.x)<r.widthMeters/2+margin && Math.abs(p.y-r.center.y)<r.depthMeters/2+margin)return false;
    return allowExit || layout.bays.every(b=>{
        if(!b.gate)return distance(p,b.exit)>margin+1.6;
        // A 7 m chassis extends beyond its nominal exit while clearing the door.
        const axis=bearing(b.gate,b.exit);
        const along=(p.x-b.gate.x)*Math.cos(axis)+(p.y-b.gate.y)*Math.sin(axis);
        return distance(p,point(b.gate,axis,Math.min(7.4,Math.max(0,along))))>margin+1.75;
    });
}

export function dockOrders(actor,building,state,type) {
    const workshop=state.arena?.workshop;
    const shop=workshop?.position??state.workshopPosition;
    const layout=workshop?.layout??state.workshopLayout;
    const bays=layout?.bays??[{position:shop??building,exit:workshop?.exit??state.workshopExit}];
    const nearest=bays.map(b=>b.position).sort((a,b)=>distance(a,actor)-distance(b,actor))[0];
    const range=state.arena?.deliveryRadiusMeters??(state.workshopLayout?13:6.5);
    const orders=[];
    const size=actor.hull==="l"?4.2:actor.hull==="m"||actor.kind==="collector"?2.24:1;
    const allowExit=type==="DISASSEMBLE";
    const blocksGate=layout?.bays?.some(b=>b.gate) && !allowExit && !clearOfWorkshop(actor,layout,size);
    if(distance(actor,nearest)>range || actor.altitude>2.5 || blocksGate) {
        let target=approach(actor,nearest,range-.35);
        if(shop) {
            const base=state.arena?.base.position??state.center?.position??state.workshop?.position;
            const choices=bays.flatMap(b=>Array.from({length:48},(_,i)=>point(b.position,i*Math.PI/24,range-.25)))
                .filter(p=>p.x>=size && p.y>=size && (!base||Math.max(Math.abs(p.x-base.x),Math.abs(p.y-base.y))>4+size)
                    && clearOfWorkshop(p,layout,size+.28,allowExit)
                    && (layout||allowExit||!bays[0].exit||distance(p,bays[0].exit)>size+1))
                .sort((a,b)=>distance(a,actor)-distance(b,actor));
            if(choices.length)target=go(actor,actor.airborne?{...choices[0],z:1}:choices[0]);
        }
        orders.push(target);
    }
    orders.push(command(actor,type));
    return orders;
}

export function objectActions(marker,selected,state,commandsFor) {
    const actions=[];
    const capable=type=>selected.filter(unit=>unit.unitId!==marker.unitId && commandsFor(unit).includes(type));
    const add=(label,type,orders,primary=false)=>{
        if(orders.length)actions.push({label,type,orders,primary});
    };
    const handler=capable("TAKE").sort((a,b)=>distance(a,marker)-distance(b,marker))[0];
    const pile=marker.pileId==null?null:state.piles?.find(item=>item.id===marker.pileId);
    if(pile && handler){
        const cargo=state.arena?.units.find(u=>u.id===handler.unitId)??state;
        const held=plannedGrip(cargo.heldPart,handler.orderBook,state.piles);
        const setup=atPile(handler,marker,pile);
        const pileId=pile.id;
        const approachOnly=setup.some(order=>order.type==="GO");
        add(approachOnly?"Подъехать и развернуться":"Повернуться к куче","FACE_PILE",setup,approachOnly || !!held);
        if(!held)add("Взять верхнюю деталь","TAKE",[...setup,command(handler,"TAKE",{pileId})],!approachOnly);
        else if(commandsFor(handler).includes("PUT_CARGO") && !held.towOnly)
            add("Переложить в кузов","PUT_CARGO",[command(handler,"PUT_CARGO")],!setup.length);
        else if(commandsFor(handler).includes("HITCH"))
            add("Прицепить деталь","HITCH",[command(handler,"HITCH")],!setup.length);
        if(commandsFor(handler).includes("INSPECT"))
            add("Сканировать кучу","INSPECT",[...setup,command(handler,"INSPECT",{pileId})],!actions.length);
    }
    if(marker.targetUnitId || marker.kind==="target" && state.range?.target?.integrity>0){
        add("Атаковать","FIRE",capable("FIRE").map(actor=>command(actor,"FIRE",marker.targetUnitId?{targetUnitId:marker.targetUnitId}:{})),true);
    }
    const repairTarget=marker.kind==="wreck"?marker.objectId:marker.kind==="recovered"?"recovered":null;
    if(repairTarget){
        for(const actor of capable("REPAIR")){
            const cpu=state.arena?.units.find(u=>u.id===actor.unitId)?.cargo?.find(part=>part.type==="PROCESSOR" && part.condition>0);
            const partIds=state.competitive?(cpu?[cpu.id]:[]):(state.spares??[]).map(part=>part.id);
            if(!partIds.length)continue;
            const orders=[];
            const range=state.repairRangeMeters??(radius(marker)+radius(actor)+2.5);
            if(distance(actor,marker)>range)orders.push(approach(actor,marker,Math.max(2,range-.75)));
            if(commandsFor(actor).includes("TURN"))orders.push(command(actor,"TURN",{headingRadians:bearing(actor,marker)}));
            orders.push(command(actor,"REPAIR",{partIds,targetUnitId:repairTarget}));
            add("Восстановить дрон","REPAIR",orders,true);
            break;
        }
    }
    if(["center","workshop"].includes(marker.kind) && !marker.targetUnitId && (!state.competitive || marker.team===state.competitive.team)){
        const shop=state.arena?.workshop?.position??state.workshopPosition;
        for(const actor of capable("UNLOAD")){
            const cargo=state.arena?.units.find(u=>u.id===actor.unitId)??state;
            if(!cargo.cargo?.length && !cargo.tow?.length && !cargo.wagons?.length)continue;
            add(shop?"Разгрузить у цеха":"Разгрузить у базы","UNLOAD",dockOrders(actor,marker,state,"UNLOAD"),true);
        }
    }
    if(!pile || !handler){
        const orders=capable("GO").map(actor=>marker.kind==="pad"?go(actor,{x:marker.x,y:marker.y}):
            go(actor,point(marker,bearing(marker,actor),radius(marker)+Math.max(1.5,radius(actor)+.3))));
        add(marker.kind==="pad"?"На площадку":"Подойти","GO",orders,!actions.some(a=>a.primary));
    }
    return actions;
}

export function onlyMove(book) {
    const all=[...runningOrders(book),...(book?.queue??[])].filter(Boolean);
    return all.length===1 && all[0].type==="GO"?all[0]:null;
}

// A separate chain per unit serializes taps and multi-step actions. Never let a
// rejected order poison the next chain, or an old session dispatch into a new one.
export class OrderDispatcher {
    chains=new Map();
    enqueue(id,task) {
        const previous=this.chains.get(id);
        const signal=previous?.signal??new AbortController();
        const job={signal};
        job.promise=(previous?.promise??Promise.resolve()).catch(()=>{}).then(()=>{
            signal.signal.throwIfAborted();
            return task(signal.signal);
        }).finally(()=>{if(this.chains.get(id)===job)this.chains.delete(id);});
        this.chains.set(id,job);
        return job.promise;
    }
    clear(id) {
        const job=this.chains.get(id);
        job?.signal.abort();
        this.chains.delete(id);
    }
}
