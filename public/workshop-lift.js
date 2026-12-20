// The tactical map only receives the driver's inventory and the visible
// side's equipment clock. No predictions are applied to the warehouse.
const TICKS=60,RETURN=48;
const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>clamp(t)**2*(3-2*clamp(t));
export const hoisting=task=>task==="UNLOAD"||task==="UNLOAD_RAW";
export const waitingForHoist=(machine,tick)=>hoisting(machine?.task) &&
    (!Number.isFinite(machine.due)||!Number.isFinite(machine.began)||tick<machine.began);

export function workshopView(state,markers,layout,shop) {
    const arena=state.arena, data=arena?.systems;
    const store=layout?.storage?.center??shop;
    const tick=data?.time??state.tick;
    if (!store||!Number.isFinite(tick))return;
    const vehicles=new Map();
    if(data?.units) {
        for(const actor of arena.units){
            const unit=data.units[actor.id];
            if(!unit || !markers.some(m=>m.unitId===actor.id && !m.stale))continue;
            const on=actor.heldPart, raw=unit.raw;
            vehicles.set(actor.id,{id:actor.id, at:actor.position,
                tray:(actor.cargo?.length??0)+(on&&!on.towOnly?1:0),
                train:actor.tow?.length??0, raw:(raw?.m??0)+(raw?.e??0),
                socket:unit.socket, task:unit.task, began:unit.began, due:unit.due});
        }
    } else if(state.collector&&Array.isArray(state.wagons)&&Array.isArray(state.cargo)){
        // Training reports individual wagon positions, but no crane clock.
        const last=state.wagons.at(-1);
        vehicles.set("collector",{id:"collector",at:state.collector,tray:state.cargo.length,
            train:state.wagons.length,tail:last?.position,part:last?.part?.id,
            task:state.active?.command?.type??state.active?.type});
    } else return;
    return {tick,store,vehicles,stock:!data?state.stock?.map(p=>p.id):undefined};
}

function target(u) {
    if(u.task==="UNLOAD_RAW")return "raw";
    return u.tray||!u.train?"pallet":"trailer";
}

function transferred(u,v,stock) {
    if(!u||!v)return false;
    if(u.task==="UNLOAD_RAW")return u.raw>v.raw || (u.socket!=null && v.socket==null);
    if(stock) {
        if(u.tray>v.tray)return u.task==="UNLOAD";
        return u.train>v.train && stock.includes(u.part);
    }
    return u.task==="UNLOAD" && (u.tray>v.tray || u.train>v.train);
}

export class WorkshopMotion {
    reset(){this.before=null;this.job=null}
    update(after,now) {
        const before=this.before;
        if(!after){this.reset();return}
        if(before && (after.tick<before.tick || after.tick-before.tick>TICKS ||
            before.store.x!==after.store.x || before.store.y!==after.store.y))this.reset();
        const previous=this.before;
        this.before=after;
        this.at=now;
        if(!previous)return;
        for(const [id,u] of previous.vehicles) {
            const next=after.vehicles.get(id);
            if(!transferred(u,next,after.stock))continue;
            const released=Number.isFinite(u.due)?u.due:after.tick;
            if(released>after.tick||released<=previous.tick)continue;
            this.job={released,source:u,type:target(u)};
            break;
        }
    }
    frame(time) {
        const view=this.before;
        if(!view)return;
        // Interpolate within the short telemetry gap. A stopped clock
        // cannot complete a pickup or cause a second lift.
        const elapsed=Math.max(0,time-this.at);
        const t=view.tick+Math.min(elapsed*TICKS/1000,8);
        const job=this.job;
        if(job && t<job.released+RETURN){
            const a=(t-job.released)/RETURN;
            return {store:view.store,from:job.source,type:job.type,
                load:true, height:ease(a/.25)*(1-ease((a-.72)/.28)),
                pos:ease((a-.16)/.65), animating:elapsed<135};
        }
        for(const u of view.vehicles.values()){
            if(!hoisting(u.task)||waitingForHoist(u,view.tick))continue;
            const a=clamp((t-u.began)/Math.max(1,u.due-u.began));
            return {store:view.store,from:u,type:target(u),load:false,height:1-ease((a-.65)/.35),
                pos:1-ease(a/.7),animating:a<1 && elapsed<135};
        }
    }
}

// Schematic hook and lifted pallet. FFA does not publish hitch coordinates,
// so that end of the line is anchored to the driver symbol in this view.
export function drawHoist(ctx,job,view){
    if(!job || view.scale<2.1)return;
    const {xAt:x,yAt:y,scale}=view;
    const {from,store,type,height,pos,load}=job;
    const src=type==="trailer"&&from.tail?from.tail:from.at;
    const x0=x(src.x),y0=y(src.y),x1=x(store.x),y1=y(store.y);
    const X=x0+pos*(x1-x0),Y=y0+pos*(y1-y0);
    const r=Math.min(14,Math.max(6,scale*1.12));
    const top=2.1*r+height*r,hook=Y-top;
    ctx.save();
    const line=(a,b,c,d,ink,w)=>{
        ctx.strokeStyle=ink;ctx.lineWidth=w;ctx.beginPath();
        ctx.moveTo(a,b);ctx.lineTo(c,d);ctx.stroke();
    };
    ctx.globalAlpha=.78;
    line(x1,y1-2*r,X,Y-3.8*r,"#0a1a2e",6);
    line(x1,y1-2*r,X,Y-3.8*r,"#98b7cf",2);
    ctx.globalAlpha=1;
    ctx.fillStyle="#111e2f";ctx.fillRect(X-r*.7,Y-4.1*r,r*1.4,r*.65);
    ctx.fillStyle="#ffbf62";ctx.fillRect(X-r*.55,Y-4*r,r*1.1,r*.4);
    for(const dir of [-1,1])line(X+dir*r*.38,Y-3.65*r,X+dir*r*.66,hook,"#d1e4eb",1.3);
    if(load){
        ctx.fillStyle="rgba(0,9,16,.47)";
        ctx.beginPath();ctx.ellipse(X,Y,r*1.25,r*.65,0,0,Math.PI*2);ctx.fill();
        ctx.fillStyle="#19314c";ctx.strokeStyle="#a6efec";ctx.lineWidth=1.5;
        ctx.fillRect(X-r,hook,r*2,r*1.14);
        ctx.strokeRect(X-r,hook,r*2,r*1.14);
        if(type==="trailer"){
            ctx.fillStyle="#7f9db6";ctx.fillRect(X-r*.65,hook+r*.26,r*1.3,r*.6);
            for(const dir of [-1,1])line(X+dir*r*.8,hook,X+dir*r*.8,hook+r,"#e8f1ff",2.5);
        }else{
            for(const dir of [-1,1])line(X+dir*r*.4,hook,X+dir*r*.4,hook+r,"#ffbf62",2);
        }
    }
    line(X-r*1.12,hook,X+r*1.12,hook,"#fbd672",3);
    for(const dir of [-1,1])line(X+dir*r*1.11,hook,X+dir*r*1.11,hook+r*.63,"#fbd672",2);
    ctx.restore();
}
