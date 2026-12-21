import {walkingXS} from "./tactical-symbols.js";
import {waitingForCarrier} from "./workshop-lift.js";
// Only data legitimately visible to the selected player is present in this function.
const paper='#081627',muted='#a4c2d8';
const tints={BLUE:'#59e5f4',RED:'#ff776d',GREEN:'#9cea9e',AMBER:'#ffbd65'};
const mint='#99efb8',violet='#d2b1ff',orange='#ffb95a',red='#ff776d',cyan='#59e5f4';
const full=2*Math.PI;
const pct=v=>Math.max(0,Math.min(1,v));
const timer=n=>Math.max(0,n/60).toFixed(2).replace('.',',')+' с';
function glyph(c,form,x,y,r,color,fill=paper){
    c.save();c.translate(x,y);c.scale(r/12,r/12);
    c.strokeStyle=color;c.fillStyle=fill;c.lineWidth=1.95;c.lineJoin='round';c.lineCap='round';
    const line=d=>c.stroke(new Path2D(d));
    const frame=d=>{const p=new Path2D(d);c.fill(p);c.stroke(p)};
    switch(form) {
        case 'plate':
            frame('M-10 -7 L0 -11 L10 -7 L9 3 Q7 9 0 12 Q-7 9 -9 3Z');line('M-5 -3H5M-4 2H4');break;
        case 'tool':
            frame('M-10 1 H-3 V-8 H3 V-2 H10 V4 H3 V10 H-3 V6 H-10Z');break;
        case 'precision':
            frame('M-9 -5L0 -10L9 -5V5L0 10L-9 5Z');line('M-11 0H-3M3 0H11M0 -12V-3M0 3V12');break;
        case 'ap':
            frame('M-9 7L-1 -8L9 -8L1 7Z');line('M-7 11L7 -12');break;
        case 'anti-air':
            frame('M-10 6 L0 -11 L10 6Z');line('M-12 0Q0 -17 12 0M-5 10H5');break;
        case 'art':
            frame('M-9 0 A9 9 0 1 1 9 0 A9 9 0 1 1 -9 0');line('M-13 0H-5 M13 0H5 M0 -13V-5 M0 13V5 M-2 0H2');break;
        case 'press':
            frame('M-10 -5 L0 -11 L10 -5V5L0 11L-10 5Z');line('M-5 -4H5L0 1Z M-5 2L0 6L5 2');break;
        case 'contact':
            frame('M-11 0L0 -11L11 0L0 11Z');line('M0 -5V1 M0 5H.25');break;
        case 'drop':
            frame('M0 -11L-6 0Q-11 11 0 11Q11 11 6 0Z');line('M-2 3L0 6L2 3');break;
        case 'flare':
            frame('M0 -11L3 -3L11 0L3 3L0 11L-3 3L-11 0L-3 -3Z');break;
        case 'loop':
            line('M-10 1A10 10 0 0 1 8 -6L11 -2 M11 -8V-2H5 M10 1A10 10 0 0 1 -8 6L-11 2M-11 8V2H-5');break;
        case 'belt':
            frame('M-11 -7H11V7H-11Z');line('M-6 3H6 M-6 -3H-4 M-1 -3H1 M4 -3H6');break;
        case 'hands':
            line('M-10 -9V-3L-6 1V9 M10 -9V-3L6 1V9 M-2 -8H2V-4H-2Z M-6 4H6');break;
        case 'mark':
            line('M-9 -5V-9H-5 M5 -9H9V-5 M9 5V9H5 M-5 9H-9V5 M-3 0H3 M0 3V-3');break;
        case 'cpu':
            frame('M-7 -7H7V7H-7Z M-3 -3H3V3H-3Z');line('M-3 -7V-11M3 -7V-11M-3 7V11M3 7V11M7 -3H11M7 3H11M-7 -3H-11M-7 3H-11');break;
        case 'link':
            line('M-11 3L-7 7L-3 3M7 8H-7V-2 M11 -3L7 -7L3 -3 M-7 -8H7V2');break;
    }
    c.restore();
}
const actions={UNLOAD:['РАЗГРУЗКА','hands'],UNLOAD_RAW:['СЫРЬЁ','hands'],REARM:['СМЕНА МАГАЗИНА','hands'],BOARD_SWAP:['ЗАХВАТ','cpu'],SWAP_CPU:['ЗАМЕНА','cpu'],REFIT:['МОНТАЖ','tool'],PATCH:['РЕМОНТ','tool'],PULSE:['ПОДГОТОВКА','press'],HANDOFF:['ПЕРЕДАЧА','link'],LOAD_ID:['ПОГРУЗКА','hands'],PASS_RAW:['СНАБЖЕНИЕ','link'],LOAD_RAW:['ПОГРУЗКА','hands'],SERVICE:['ЗАРЯДКА','flare']};
function symbol(parts,air){
    const has=k=>parts?.includes(k);
    if(has('gun-precision'))return 'precision';
    if(has('ammo-ap'))return 'ap';
    if(has('plate-light'))return 'plate';
    for (const id of ['press','anti-air','art','contact','drop','tool','plate'])if(has(id))return id;
    if(has('gun-precision')||has('ammo-ap'))return 'mark';
    if(air)return 'flare';
    if(has('manipulator'))return 'hands';
    return '';
}

// Aims only exist in the current sensor image. No guessed owner, impact time or last-known marker.
export function drawSystems(ctx, scene, view, markers, selection) {
    const data=scene.systems;
    if (!data) return;
    const {xAt:x,yAt:y,scale}=view;
    const now=data.time;
    const at=p=>[x(p.x),y(p.y)+(p.symbolOffsetY??0)];
    const arc=(X,Y,r,color,ratio=1,width=2)=>{
        ctx.strokeStyle=color;ctx.lineWidth=width;ctx.beginPath();
        ctx.arc(X,Y,r,-Math.PI/2,full*pct(ratio)-Math.PI/2);ctx.stroke();
    };
    const icon=(X,Y,key,tint,r=8)=>{
        ctx.fillStyle=paper;ctx.beginPath();ctx.arc(X,Y,r+2,0,full);ctx.fill();
        glyph(ctx,key,X,Y,r,tint);
    };
    const caption=(X,Y,txt,tint)=>{
        const w=ctx.measureText(txt).width+11;
        ctx.fillStyle=paper;ctx.fillRect(X-w/2,Y-10,w,19);
        ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle=tint;ctx.fillText(txt,X,Y);
    };
    const line=(u,p,color)=>{
        ctx.save();ctx.setLineDash([4,5]);ctx.strokeStyle=color;ctx.lineWidth=1.6;
        ctx.beginPath();ctx.moveTo(x(u.x),y(u.y));ctx.lineTo(...at(p));ctx.stroke();ctx.restore();
    };
    ctx.save();ctx.font='600 11px "IBM Plex Mono",monospace';
    const own=new Map(scene.markers.filter(m=>m.unitId).map(m=>[m.unitId,m]));
    for (const z of scene.aims??[]) {
        const [X,Y]=at(z.position),r=Math.max(6,z.radiusMeters*scale);
        const press=z.id.startsWith('aim:PULSE:'), color=press?violet:orange;
        ctx.save();ctx.setLineDash([6,4]);arc(X,Y,r,color,1,1.8);
        ctx.fillStyle=color+'20';ctx.fill();ctx.restore();
        glyph(ctx,'mark',X,Y,10,color);
        caption(X,Y-r-9,press?'Скан · пресс':'Скан · артиллерия',color);
    }
    for (const m of markers) if (m.kind==='pile' && Number.isFinite(m.frontRadians) && scale>=2.2) {
        const [X,Y]=at(m), r=Math.max(12,(m.radius??1)*scale+2);
        for (const sign of [1,-1]) {
            const angle=m.frontRadians+(sign<0?Math.PI:0);
            const color=sign>0?cyan:orange;
            ctx.save();ctx.lineWidth=2.4;ctx.strokeStyle=color;ctx.beginPath();
            ctx.arc(X,Y,r,angle-1.21,angle+1.21);ctx.stroke();ctx.restore();
            if(scale>=6)caption(X+Math.cos(angle)*(r+9),Y+Math.sin(angle)*(r+9),sign>0?'А':'Б',color);
        }
    }
    for(const z of data.radar) {
        const source=own.get(z.defense);
        if (!source) continue;
        const [X,Y]=at(z.at),color=now<z.lockReady?orange:red;
        line(source,z.at,color);
        glyph(ctx,'mark',X,Y,14,color);
        if (selection.has(z.defense) || scale>=5) caption(X,Y-25,
            z.altitude.toFixed(1).replace('.',',')+' м'+(now<z.lockReady?' · '+timer(z.lockReady-now):''),color);
    }
    for (const m of markers) {
        const [X,Y]=at(m);
        if (m.kind==='workshop' && m.own && scale>=3) {
            const shop=data.shop;
            icon(X+14,Y-18,'belt',shop.lines.some(l=>l.blocked)?red:mint,9);
            if(shop.recycler)icon(X-14,Y-18,'loop',shop.working?orange:mint,9);
            continue;
        }
        const u=data.units[m.unitId];
        const focused=selection.has(m.unitId);
        // The chassis and installed tool are observable. The controller does not know the rival's orders.
        const spider=walkingXS(m);
        if(!u && (spider || !m.ffaParts || scale<6))continue;
        const alarm=u && (u.task || u.armed || u.flareUntil>now);
        const changed=u && m.team!==u.paint;
        if(!focused && !alarm && !changed && !spider && scale<5) continue;
        const r=focused?19:12;
        const trait=actions[u?.task]?.[1]??(spider?'':symbol(m.ffaParts,m.airborne));
        const tint=u?.armed?red:alarm?orange:
            trait==='plate'||trait==='tool'?mint:trait==='anti-air'?violet:
            trait==='press'?orange:trait==='flare'&&u&&!u.flare?muted:tints[m.team]??cyan;
        if(changed) {
            ctx.save();ctx.setLineDash([4,4]);arc(X,Y,r+4,tints[m.team]??cyan);ctx.restore();
        }
        if(u?.task) {
            const target=own.get(u.target);
            if(target)line(m,target,tint);
            if(waitingForCarrier(u,now)) {
                ctx.save();ctx.setLineDash([3,5]);arc(X,Y,r+2,tint);ctx.restore();
            } else if(Number.isFinite(u.due)) arc(X,Y,r+2,tint,(now-u.began)/Math.max(1,u.due-u.began),3);
        }
        if(u?.flareUntil>now)arc(X,Y,r+5,orange,(u.flareUntil-now)/300,3);
        if(trait && (focused || alarm || !['hands','flare'].includes(trait))) {
            icon(X+r*.8,Y-r*.85,trait,tint,focused?9:7);
        }
        if(trait==='precision'&&m.ffaParts?.includes('ammo-ap')&&(focused||scale>=7))
            icon(X-r*.8,Y-r*.85,'ap',orange,focused?9:7);
        if (u?.maxArmor && (focused || scale>=7)) {
            ctx.fillStyle=paper;ctx.fillRect(X-r,Y+r+2,r*2,5);
            ctx.fillStyle=mint;ctx.fillRect(X-r+1,Y+r+3,(r*2-2)*pct(u.armor/u.maxArmor),3);
        }
        if(focused && u?.relay && own.has(u.relay))line(m,own.get(u.relay),cyan);
        if(u?.lastHit && now-u.lastHit.tick<90){
            arc(X,Y,r+6,red,1-(now-u.lastHit.tick)/90,2);
            if(focused)caption(X,Y-r-17,'Корпус −'+u.lastHit.hull+' · броня −'+u.lastHit.armor,red);
        }
        if (focused && alarm) {
            const label=u.flareUntil>now?'Ловушка · '+timer(u.flareUntil-now):
                waitingForCarrier(u,now)?'ЖДЁТ РАЗГРУЗКИ':
                u.task?(actions[u.task]?.[0]??u.task)+' · '+timer(u.due-now):'Активирован';
            caption(X,Y+r+18,label,tint);
        }
    }
    ctx.restore();
}
