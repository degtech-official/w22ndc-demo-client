// The tactical renderer consumes only the owning side's confirmed dispatches.
// Never infer a warehouse receipt from a tractor returning empty.
const clamp=t=>Math.max(0,Math.min(1,t));
const ease=t=>clamp(t)**2*(3-2*clamp(t));
const blend=(a,b,f)=>({x:a.x+(b.x-a.x)*f,y:a.y+(b.y-a.y)*f});
const phase=(t,a,b)=>ease((t-a)/(b-a));
const loaded=f=>f.items.length>0 || f.raw?.m>0 || f.raw?.e>0;
export const waitingForCarrier=(machine,tick)=>["UNLOAD","UNLOAD_RAW"].includes(machine?.task) &&
    (!Number.isFinite(machine.due)||!Number.isFinite(machine.began)||tick<machine.began);

export function workshopView(state,layout) {
    const arena=state.arena, board=arena?.workshop?.reception??state.reception;
    const tick=arena?.systems?.time??state.tick;
    if(!board || !layout?.bays?.length || !Number.isFinite(tick))return;
    const {facingX:fx,facingY:fy,expansionX:ex,expansionY:ey}=layout;
    const pads=layout.bays.flatMap(({position:p})=>[-1.47,1.47].map(dx=>({
        x:p.x-6.3*fx+dx*ex,y:p.y-6.3*fy+dx*ey})));
    const wheels=[];
    const train=(id,at,positions,parts)=>{
        let previous=at;
        for(const [i,p] of positions.entries()){
            wheels.push({position:p,part:parts[i],previous,source:id,
                headingRadians:Math.atan2(previous.y-p.y,previous.x-p.x)});
            previous=p;
        }
    };
    for(const u of arena?.units??[])if(u.towPositions?.length)train(u.id,u.position,u.towPositions,u.tow);
    for(const cart of board.parked){
        const prev=wheels.at(-1);
        wheels.push({...cart,previous:prev?.owner?.ticket===cart.owner.ticket?prev.position:null});
    }
    return {tick,board,wheels,pads,angle:Math.atan2(fy,fx)};
}

function pose(f,pad,angle,t) {
    if(!f)return {at:pad,angle,height:0,carrying:false};
    const out=clamp((t-f.startedTick)/(f.pickupTick-f.startedTick));
    const carrying=loaded(f),back=carrying?clamp((t-f.pickupTick)/(f.arrivalTick-f.pickupTick)):0;
    const fraction=phase(out,.136,.776)*(1-phase(back,.168,.74));
    const height=phase(out,0,.24)*(1-phase(out,.58,.956))+
        phase(back,0,.26)*(1-phase(back,.673,.97));
    const yaw=f.headingRadians-angle;
    return {at:blend(f.pad,f.position,fraction),height,carrying,freight:f.kind,
        part:f.items[0],angle:angle+Math.atan2(Math.sin(yaw),Math.cos(yaw))*fraction,
        reach:phase(out,.52,1)*(1-phase(back,.72,.89))};
}
export class WorkshopMotion {
    update(view,now) {this.view=view;this.at=now}
    frame(time) {
        const view=this.view;
        if(!view)return;
        // Interpolate at most eight ticks. Cargo remains on its confirmed
        // side of the latch even with a stalled connection.
        const ms=Math.max(0,time-this.at);
        const t=view.tick+Math.min(ms*.06,8);
        const jobs=view.board.flights;
        const fleet=view.pads.map((pad,n)=>pose(jobs.find(f=>f.carrier===n),pad,view.angle,t));
        return {fleet,wheels:view.wheels,animating:jobs.length>0&&ms<135,tick:t};
    }
}

function trolley(ctx,part,s,rail){
    const l=part?.dimensions?.lengthMeters??1.8,w=part?.dimensions?.widthMeters??1.05;
    const half=Math.max(2.4,s*l*.5),wide=Math.max(1.65,s*w*.5);
    ctx.lineWidth=Math.min(2,s*.23);
    ctx.fillStyle="#101b2a";ctx.strokeStyle=rail;
    ctx.fillRect(-half,-wide,2*half,2*wide);ctx.strokeRect(-half,-wide,2*half,2*wide);
    ctx.fillStyle="#567387";
    ctx.fillRect(-half*.72,-wide*.65,half*1.44,wide*1.3);
    for(const i of [-1,1]){
        ctx.fillStyle="#ffe0a2";
        for(const j of [-1,1])ctx.fillRect(half*(i*.67-.19),j*wide-1,half*.38,2);
    }
}
export function drawFleet(ctx,frame,view){
    if(!frame || view.scale<2.1)return;
    const {xAt:x,yAt:y,scale}=view;
    const disc=(x,y,r,color,outline)=>{
        ctx.fillStyle=color;ctx.beginPath();ctx.arc(x,y,r,0,Math.PI*2);ctx.fill();
        if(outline){ctx.strokeStyle=outline;ctx.stroke()}
    };
    for(const cart of frame.wheels){
        const {position:p,previous,part}=cart;
        ctx.save();
        if(previous){
            ctx.strokeStyle="#9aaec3";ctx.lineWidth=1.5;
            ctx.beginPath();ctx.moveTo(x(previous.x),y(previous.y));ctx.lineTo(x(p.x),y(p.y));ctx.stroke();
        }
        ctx.translate(x(p.x),y(p.y));ctx.rotate(cart.headingRadians);
        trolley(ctx,part,scale,cart.owner?"#fbba64":"#adc1cd");
        ctx.restore();
    }
    for(const u of frame.fleet){
        const a=x(u.at.x),b=y(u.at.y),s=Math.max(2.35,Math.min(17,scale));
        if(a<-s*6||b<-s*6||a>view.width+s*6||b>view.height+s*6)continue;
        ctx.save();
        ctx.translate(a,b);
        const rise=u.height*s*.89;
        if(u.carrying){
            ctx.save();ctx.translate(0,-rise);ctx.rotate(u.angle);
            trolley(ctx,u.part,Math.min(10,scale),u.freight==="CART"?"#ffc479":"#7bead0");ctx.restore();
        }
        ctx.translate(0,-rise-(u.reach||0)*s*1.72);
        ctx.rotate(u.angle);
        ctx.scale(s,s);
        ctx.lineWidth=.195;
        ctx.fillStyle="#101b2a";ctx.fillRect(-1.68,-.58,3.36,1.16);
        ctx.fillStyle="#72a9cd";ctx.fillRect(-1.48,-.35,2.96,.70);
        ctx.fillStyle="#ffe3a3";ctx.fillRect(1.37,-.214,.38,.428);
        for(const i of [-1,1])for(const j of [-1,1]){
            ctx.save();ctx.translate(i*1.293,j*.854);
            disc(0,0,.582,"#132234","#c0c9d4");
            if(s>5) {
                ctx.rotate(i*j*.079*frame.tick);
                ctx.fillStyle="#7894a8";
                for(let k=0;k<3;k++){ctx.fillRect(-.46,-.064,.92,.128);ctx.rotate(Math.PI/3)}
            }
            disc(0,0,.188,u.carrying?"#66f8d3":"#ffba57");
            ctx.restore();
        }
        ctx.restore();
    }
}
