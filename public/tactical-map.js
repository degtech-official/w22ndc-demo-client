import {drawSystems} from "./ffa-systems.js";
import {drawFleet} from "./workshop-lift.js";
import { terrain } from "./ffa-terrain.js";
import { triangles } from "./terrain-grid.js";
import {markerKey} from "./tactical-scene.js";
import { MAP_SYMBOLS, TEAM_COLORS, markerHeading, symbolScreenBounds, symbolSize, unitMarker, unitSymbol, walkingXS, worldFootprint } from "./tactical-symbols.js";

const WORLD_STROKE = "#8195b4";
const INK = "#e8f1ff";
const ORDER = "#ded5ff";
const FILL = "#15263a";

export function drawOverview(canvas, scene, bounds, viewport, selected, inspected) {
    const width=canvas.clientWidth, height=canvas.clientHeight;
    if (!width || !height) return null;
    const ratio=window.devicePixelRatio || 1;
    if (canvas.width!==Math.round(width*ratio)) canvas.width=Math.round(width*ratio);
    if (canvas.height!==Math.round(height*ratio)) canvas.height=Math.round(height*ratio);
    const ctx=canvas.getContext("2d");
    ctx.setTransform(ratio,0,0,ratio,0,0);
    const scale=Math.min(Math.max(1,width-10)/Math.max(1,bounds.right-bounds.left),Math.max(1,height-10)/Math.max(1,bounds.bottom-bounds.top));
    const minX=(bounds.left+bounds.right-width/scale)/2, minY=(bounds.top+bounds.bottom-height/scale)/2;
    const xAt=x=>(x-minX)*scale, yAt=y=>(y-minY)*scale;
    const area = {left:xAt(bounds.left),top:yAt(bounds.top),right:xAt(bounds.right),bottom:yAt(bounds.bottom)};
    const areaWidth=area.right-area.left, areaHeight=area.bottom-area.top;
    ctx.fillStyle="#101620";
    ctx.fillRect(0,0,width,height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(area.left,area.top,areaWidth,areaHeight);
    ctx.clip();
    ctx.fillStyle=FILL;
    ctx.fillRect(area.left,area.top,areaWidth,areaHeight);
    ctx.fillStyle=WORLD_STROKE;
    for (const w of scene.walls) {
        ctx.fillRect(xAt(w.x-w.width/2),yAt(w.y-w.height/2),Math.max(1,w.width*scale),Math.max(1,w.height*scale));
    }
    drawFog(ctx,scene,{width,height,scale,xAt,yAt},true);
    for (const m of scene.markers) {
        if (m.stale) continue;
        const x=xAt(m.x), y=yAt(m.y);
        const base=m.kind==="center" || m.kind==="workshop";
        const size=base?5:3;
        ctx.fillStyle=TEAM_COLORS[m.paint??m.team] ?? (m.unitId?"#a5cbff":m.kind==="pile"?MAP_SYMBOLS.pile[1]:INK);
        ctx.fillRect(x-size/2,y-size/2,size,size);
        if (selected.has(m.unitId) || markerKey(m)===inspected) {
            ctx.strokeStyle=INK;
            ctx.strokeRect(x-3.5,y-3.5,7,7);
        }
    }
    ctx.restore();
    ctx.strokeStyle="#536a83";
    ctx.strokeRect(area.left,area.top,areaWidth,areaHeight);
    const left=Math.max(xAt(viewport.minX),area.left), top=Math.max(yAt(viewport.minY),area.top);
    const right=Math.min(xAt(viewport.minX+viewport.width/viewport.scale),area.right);
    const bottom=Math.min(yAt(viewport.minY+viewport.height/viewport.scale),area.bottom);
    if (right>left && bottom>top) {
        ctx.strokeStyle="#b9eedc";
        ctx.strokeRect(left,top,right-left,bottom-top);
    }
    const x=xAt(viewport.minX+viewport.width/viewport.scale/2), y=yAt(viewport.minY+viewport.height/viewport.scale/2);
    if (x>=area.left && x<=area.right && y>=area.top && y<=area.bottom) {
        ctx.strokeStyle="#b9eedc";
        stroke(ctx,[[x-3,y],[x+3,y]]);
        stroke(ctx,[[x,y-3],[x,y+3]]);
    }
    return {minX,minY,scale};
}

function stroke(ctx, points, closed = false, fill = false) {
    ctx.beginPath();
    ctx.moveTo(...points[0]);
    for (const point of points.slice(1)) ctx.lineTo(...point);
    if (closed) ctx.closePath();
    if (fill) ctx.fill();
    ctx.stroke();
}

function circle(ctx, x, y, radius, fill = false) {
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, Math.PI * 2);
    if (fill) ctx.fill();
    ctx.stroke();
}

export function contours(grid) {
    const {samples,spacing,heights}=grid;
    const tiles=new Map(), block=12;
    // Clip by tile before touching individual segments. No new terrain paths on each animation tick.
    for(let j=0;j<samples-1;j++)for(let i=0;i<samples-1;i++){
        const k=j*samples+i;
        const z=[heights[k],heights[k+1],heights[k+1+samples],heights[k+samples]];
        const lo=Math.min(...z),hi=Math.max(...z);
        if(lo===hi || hi<1)continue;
        const x=i-i%block,y=j-j%block,key=y*samples+x;
        if(!tiles.has(key))tiles.set(key,{x,y,lines:[[],[]],steep:[]});
        const tile=tiles.get(key);
        if(i%2===0 && j%2===0) {
            const slope=Math.hypot(z[1]-z[0],z[3]-z[0])/spacing;
            if(slope>.16)tile.steep.push(i,j);
        }
        const xy=[[i,j],[i+1,j],[i+1,j+1],[i,j+1]];
        for(let level=Math.floor(lo)+1;level<=hi;level++)for(const tri of triangles(i,j)){
            const crossings=[];
            for(let e=0;e<3;e++){
                const a=tri[e],b=tri[(e+1)%3];
                if((z[a]>=level)===(z[b]>=level))continue;
                const t=(level-z[a])/(z[b]-z[a]);
                crossings.push(xy[a][0]+t*(xy[b][0]-xy[a][0]),xy[a][1]+t*(xy[b][1]-xy[a][1]));
            }
            if(crossings.length===4)tile.lines[level%2].push(...crossings);
        }
    }
    return {tiles:[...tiles.values()],block};
}

let relief;
function drawRelief(ctx,view) {
    relief??=contours(terrain);
    const {xAt,yAt,scale,width,height}=view;
    const {samples,spacing,centers}=terrain;
    const span=(samples-1)*spacing*scale;
    for(const [cx,cy] of centers) {
        const x=xAt(cx)-span/2,y=yAt(cy)-span/2,step=spacing*scale;
        if(x>width || x+span<0 || y>height || y+span<0)continue;
        const visible=relief.tiles.filter(t=>x+t.x*step<=width && y+t.y*step<=height &&
            x+(t.x+relief.block)*step>=0 && y+(t.y+relief.block)*step>=0);
        ctx.lineWidth=1;
        for(const n of [0,1]) {
            if(n && step<4)continue;
            ctx.strokeStyle=n?"#284952":"#406773";
            ctx.beginPath();
            for(const tile of visible){
                const line=tile.lines[n];
                for(let i=0;i<line.length;i+=4){
                    ctx.moveTo(x+line[i]*step,y+line[i+1]*step);
                    ctx.lineTo(x+line[i+2]*step,y+line[i+3]*step);
                }
            }
            ctx.stroke();
        }
        if(step<4)continue;
        ctx.strokeStyle="#57707b";
        ctx.beginPath();
        for(const tile of visible)for(let k=0;k<tile.steep.length;k+=2){
            const i=tile.steep[k],j=tile.steep[k+1];
            ctx.moveTo(x+(i+.16)*step,y+(j+.75)*step);
            ctx.lineTo(x+(i+.75)*step,y+(j+.16)*step);
        }
        ctx.stroke();
    }
}

function drawFootprint(ctx, marker, view) {
    if (marker.stale || marker.kind === "reported") return;
    const {xAt,yAt,scale} = view;
    const shape = worldFootprint(marker);
    ctx.strokeStyle = WORLD_STROKE;
    ctx.lineWidth = 1;
    if (marker.depotRadius > 0) {
        ctx.setLineDash([3,5]);
        ctx.globalAlpha = .46;
        circle(ctx,xAt(marker.x),yAt(marker.y),marker.depotRadius*scale);
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
    }
    if (unitMarker(marker) || !shape || (shape.radius ? shape.radius*2 : Math.max(shape.width,shape.depth))*scale < 4) return;
    ctx.save();
    ctx.translate(xAt(marker.x),yAt(marker.y));
    ctx.globalAlpha = .74;
    ctx.fillStyle = marker.kind === "pile" ? "#392355" : "#202e43";
    if (shape.radius) circle(ctx,0,0,shape.radius*scale,true);
    else {
        ctx.rotate(shape.heading);
        const w = shape.width*scale, h = shape.depth*scale;
        ctx.fillRect(-w/2,-h/2,w,h);
        ctx.strokeRect(-w/2,-h/2,w,h);
        if (marker.kind==="workshop" && marker.bays?.length && marker.storage && scale>=3) {
            const rear=marker.storage;
            const relative=p=>[(p.x-marker.x)*scale,(p.y-marker.y)*scale];
            const [sx,sy]=relative(rear.center);
            const rw=rear.widthMeters*scale,rh=rear.depthMeters*scale;
            ctx.fillStyle="#506891";
            ctx.fillRect(sx-rw/2,sy-rh/2,rw,rh);
            ctx.strokeStyle="#92bcdf";ctx.lineWidth=1.6;
            for(let i=1;i<marker.bays.length;i++){
                const a=marker.bays[i-1].gate,b=marker.bays[i].gate;
                const [x,y]=relative({x:(a.x+b.x)/2,y:(a.y+b.y)/2});
                const start=a.x===b.x?[sx-Math.sign(sx)*rw/2,y]:[x,sy-Math.sign(sy)*rh/2];
                stroke(ctx,[start,[x,y]],false);
            }
        }
    }
    ctx.restore();
}

function drawModuleMarks(ctx, mods, selected, size) {
    const roomForDetails = size.width >= 24 || selected;
    if (mods.locator) {
        stroke(ctx,[[-4,0],[4,0]]);
        stroke(ctx,[[0,-4],[0,4]]);
    }
    if (mods.weapon && (!mods.locator || roomForDetails)) {
        const x = mods.locator ? size.width*.3 : 0;
        stroke(ctx,[[x-2.5,-3],[x+3.5,0],[x-2.5,3]],true);
    }
    if (mods.wave) {
        const y = -size.height/2-5;
        ctx.beginPath();
        ctx.moveTo(-6,y); ctx.quadraticCurveTo(0,y-6,6,y);
        ctx.moveTo(-3,y+3); ctx.quadraticCurveTo(0,y,3,y+3);
        ctx.stroke();
    }
}

function drawBarrel(ctx, marker, size) {
    ctx.save();
    ctx.rotate(marker.weaponHeadingRadians);
    const flash=marker.muzzleFlash ?? 0;
    const length=Math.max(9,Math.max(size.width,size.height)*.58+3)-flash*2;
    const ink=ctx.strokeStyle;
    ctx.strokeStyle=FILL;
    ctx.lineWidth=5;
    stroke(ctx,[[3,0],[length,0]]);
    ctx.strokeStyle=ink;
    ctx.lineWidth=2;
    stroke(ctx,[[3,0],[length,0]]);
    stroke(ctx,[[length,-1.7],[length,1.7]]);
    if(flash>0) {
        ctx.translate(length+1,0);
        ctx.globalAlpha*=Math.sqrt(flash);
        ctx.fillStyle="#ffb448";
        ctx.strokeStyle="#fff6c1";
        ctx.lineWidth=1;
        const r=flash*8;
        stroke(ctx,[[0,0],[r*.4,-r*.54],[r*.38,-r*.18],[r*1.65,0],[r*.38,r*.18],[r*.4,r*.54]],true,true);
    }
    ctx.restore();
}

// The symbol depends on the visible build only. A capture does not change the paint.
function drawWalkingXS(ctx,size) {
    ctx.save();
    const ink=ctx.strokeStyle;
    const scale=Math.min(size.width,size.height)/32;
    ctx.scale(scale,scale);
    const legs=[
        [[3,-4],[7,-9],[8,-14]],
        [[4,-2],[11,-6],[15,-4]],
        [[4,1],[12,2],[15,7]],
        [[4,4],[9,9],[9,14]]
    ];
    ctx.beginPath();
    for(const dir of [-1,1]) for(const [[a,b],[x,y],[p,q]] of legs) {
        ctx.moveTo(dir*a,b);ctx.lineTo(dir*x,y);ctx.lineTo(dir*p,q);
    }
    ctx.lineWidth=4.4;ctx.strokeStyle="#081627";ctx.stroke();
    ctx.lineWidth=2.55;ctx.strokeStyle=ink;ctx.stroke();
    ctx.lineWidth=1.5;ctx.fillStyle=ink;ctx.strokeStyle="#081627";
    ctx.beginPath();ctx.ellipse(0,4.7,5.9,7.3,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.beginPath();ctx.ellipse(0,-4,5.2,5.2,0,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.fillStyle="#081627";
    for(const x of [-1.95,1.95]) {ctx.beginPath();ctx.arc(x,-5,1.14,0,Math.PI*2);ctx.fill();}
    if(size.width>=29)ctx.fillRect(-2,3.1,4,3.6);
    ctx.restore();
}

function drawUnit(ctx, marker, size, selected) {
    if (walkingXS(marker)) {
        drawWalkingXS(ctx,size);
        if (marker.heading!=null || marker.course!=null) {
            ctx.save();ctx.rotate(markerHeading(marker));
            const x=size.width/2+2;
            stroke(ctx,[[x,-2.5],[x+3.5,0],[x,2.5]]);
            ctx.restore();
        }
        return;
    }
    const mods = unitSymbol(marker);
    const w = size.width/2, h = size.height/2;
    ctx.save();
    const heading = markerHeading(marker);
    if (Number.isFinite(heading)) ctx.rotate(heading);
    if (mods.air === true) {
        ctx.beginPath();
        ctx.ellipse(0,0,w,h,0,0,Math.PI*2);
        ctx.fill();
        ctx.stroke();
    }
    else if (mods.air === false) {
        const notchDepth = Math.min(w*.38,h*.75);
        const notch = mods.grip ? [[w,-h*.4],[w-notchDepth,-h*.4],[w-notchDepth,h*.4],[w,h*.4]] : [];
        stroke(ctx,[[-w,-h],[w,-h],...notch,[w,h],[-w,h]],true,true);
    } else stroke(ctx,[[0,-h],[w,0],[0,h],[-w,0]],true,true);
    if ((marker.heading!=null || marker.course!=null) && !mods.grip) stroke(ctx,[[w+1,-3],[w+5,0],[w+1,3]],false);
    ctx.restore();
    if (marker.kind === "wreck" || marker.kind === "recovered" && !marker.unitId) {
        stroke(ctx,[[-3,-3],[3,3]]);
        stroke(ctx,[[-3,3],[3,-3]]);
        return;
    }
    const armed=Number.isFinite(marker.weaponHeadingRadians);
    drawModuleMarks(ctx,armed ? {...mods,weapon:false} : mods,selected,size);
    if(armed)drawBarrel(ctx,marker,size);
}

function drawObject(ctx, kind) {
    switch (kind) {
        case "workshop":
            stroke(ctx,[[-11,9],[-11,-2],[-4,-7],[-4,-2],[3,-7],[3,-2],[7,-2],[7,-10],[11,-10],[11,9]],true,true);
            ctx.strokeRect(-5,3,9,6);
            break;
        case "center":
            stroke(ctx,[[-11,-10],[-5,-10],[-5,-7],[5,-7],[5,-10],[11,-10],[11,10],
                [5,10],[5,7],[-5,7],[-5,10],[-11,10]],true,true);
            ctx.strokeRect(-2.5,-2.5,5,5);
            break;
        case "artifact":
            stroke(ctx,[[0,-8],[8,0],[0,8],[-8,0]],true,true);
            stroke(ctx,[[-2,0],[2,0]]);
            break;
        case "pile": case "reported":
            stroke(ctx,[[0,-8],[9,-4],[0,0],[-9,-4]],true,true);
            stroke(ctx,[[-9,0],[0,4],[9,0]]); stroke(ctx,[[-9,4],[0,8],[9,4]]);
            break;
        case "wall":
            ctx.strokeRect(-11,-5,22,10);
            stroke(ctx,[[-8,4],[-1,-4]]); stroke(ctx,[[0,4],[7,-4]]);
            break;
        case "wagon":
            ctx.fillRect(-8,-5,16,10); ctx.strokeRect(-8,-5,16,10);
            stroke(ctx,[[-3,2],[3,-2]]);
            for(const i of [-1,1])for(const j of [-1,1])ctx.fillRect(i*5-2,j*6-1,4,2);
            break;
        case "pad":
            ctx.setLineDash([2,2]); ctx.strokeRect(-9,-7,18,14); ctx.setLineDash([]);
            stroke(ctx,[[-3,0],[3,0]]);
            stroke(ctx,[[0,-3],[0,3]]);
            break;
        default:
            circle(ctx,0,0,7,true); circle(ctx,0,0,2);
    }
}

function displayBounds(marker,view){
    const bounds=symbolScreenBounds(marker,view.scale);
    if (unitMarker(marker)) return bounds;
    const shape=worldFootprint(marker);
    return {x:Math.max(bounds.x,(shape?.radius??shape?.width/2)*view.scale||0),
        y:Math.max(bounds.y,(shape?.radius??shape?.depth/2)*view.scale||0)};
}
function drawMarker(ctx, marker, view, selected) {
    const size = symbolSize(marker,view.scale);
    ctx.save();
    ctx.translate(view.xAt(marker.x),view.yAt(marker.y));
    if(marker.symbolOffsetY) {
        ctx.strokeStyle="#acbecc";
        ctx.lineWidth=1;
        stroke(ctx,[[0,-5],[0,marker.symbolOffsetY+7]]);
        ctx.translate(0,marker.symbolOffsetY);
    }
    ctx.strokeStyle = TEAM_COLORS[marker.paint??marker.team] ?? MAP_SYMBOLS[marker.kind]?.[1] ?? "#a9bed6";
    ctx.fillStyle = FILL;
    ctx.lineWidth = 2;
    ctx.lineJoin = "round";
    ctx.lineCap = "round";
    if (marker.stale || marker.outline || marker.kind === "reported") {
        ctx.globalAlpha = .62;
        ctx.setLineDash([3,3]);
    }
    if(unitMarker(marker))drawUnit(ctx,marker,size,selected);
    else {
        const {x,y}=displayBounds(marker,view);
        const zoom=Math.max(1,Math.min(3.2,Math.min(x,y)/14));
        ctx.save();
        ctx.scale(zoom,zoom);
        ctx.lineWidth=1.8/Math.sqrt(zoom);
        if (Number.isFinite(marker.cartHeadingRadians))ctx.rotate(marker.cartHeadingRadians);
        drawObject(ctx,Number.isFinite(marker.cartHeadingRadians)?"wagon":marker.kind);
        // Only a discovered pile can have a zone. The relief never reveals its contents.
        if (marker.kind==="pile" && ["center","front-gun","front-art"].includes(marker.zone)) {
            ctx.strokeStyle=marker.zone==="center"?"#d6b3ff":"#ffc66a";
            stroke(ctx,[[-10,-10],[0,-15],[10,-10]]);
        }
        ctx.restore();
    }
    ctx.setLineDash([]);
    if (marker.artifact && marker.kind !== "artifact") {
        ctx.strokeStyle = MAP_SYMBOLS.artifact[1];
        ctx.translate(size.width*.47,-size.height/2-4);
        ctx.scale(.62,.62);
        drawObject(ctx,"artifact");
        ctx.scale(1/.62,1/.62);
        ctx.translate(-size.width*.47,size.height/2+4);
    }
    if (selected) {
        ctx.strokeStyle = INK;
        const bounds = displayBounds(marker,view);
        const w = bounds.x + 8, h = bounds.y + 7;
        for (const sx of [-1,1]) for (const sy of [-1,1])
            stroke(ctx,[[sx*(w-5),sy*h],[sx*w,sy*h],[sx*w,sy*(h-5)]]);
    }
    ctx.restore();
}

function drawOrders(ctx, markers, view, orders) {
    const units = new Map(markers.filter(m => m.unitId && !m.stale).map(m => [m.unitId,m]));
    const targets = new Map(markers.filter(m => (m.targetUnitId || m.unitId) && !m.stale)
        .map(m => [m.targetUnitId ?? m.unitId,m]));
    const piles = new Map(markers.filter(m => m.pileId != null).map(m => [m.pileId,m]));
    const waypoints=new Map();
    for (const order of orders) {
        const unit = units.get(order.unitId);
        if (!unit) continue;
        const target = order.target ?? targets.get(order.targetUnitId) ?? piles.get(order.pileId)
            ?? (order.type === "FIRE" && !order.targetUnitId ? markers.find(m => m.kind === "target") : undefined);
        if (!target && order.type === "GO") continue;
        const start=order.type==="GO" ? waypoints.get(order.unitId)??unit : unit;
        const x=view.xAt(start.x),y=view.yAt(start.y);
        if(target&&order.type==="GO")waypoints.set(order.unitId,target);
        const reach = target ? 0 : symbolSize(unit,view.scale).width/2+14;
        const heading = order.headingRadians ?? (order.type==="FIRE" ? unit.weaponHeadingRadians : null) ?? unit.heading ?? 0;
        const ex = target ? view.xAt(target.x) : x+reach*Math.cos(heading);
        const ey = target ? view.yAt(target.y) : y+reach*Math.sin(heading);
        ctx.save();
        ctx.strokeStyle = ORDER;
        ctx.fillStyle = FILL;
        ctx.lineWidth = 1.4;
        ctx.globalAlpha = order.active ? .95 : .48;
        if (target || order.type === "TURN") {
            ctx.setLineDash(order.active && order.type === "GO" ? [7,4] : [2,4]);
            stroke(ctx,[[x,y],[ex,ey]]);
            ctx.setLineDash([]);
        }
        if (order.type === "FIRE" || order.type === "GO") {
            const r = order.type === "FIRE" && target ? symbolSize(target,view.scale).width/2+6 : 5;
            circle(ctx,ex,ey,r);
            if (order.type === "FIRE") {
                stroke(ctx,[[ex-r-3,ey],[ex-r+4,ey]]);
                stroke(ctx,[[ex+r-4,ey],[ex+r+3,ey]]);
                stroke(ctx,[[ex,ey-r-3],[ex,ey-r+4]]);
            } else if (Math.hypot(ex-x,ey-y)>16) {
                const angle = Math.atan2(ey-y,ex-x);
                const tipX = ex-6*Math.cos(angle), tipY = ey-6*Math.sin(angle);
                stroke(ctx,[[tipX-6*Math.cos(angle-.6),tipY-6*Math.sin(angle-.6)],[tipX,tipY],
                    [tipX-6*Math.cos(angle+.6),tipY-6*Math.sin(angle+.6)]]);
            }
        } else {
            const offset = target ? symbolSize(target,view.scale).width/2+6 : 0;
            stroke(ctx,[[ex+offset,ey-4],[ex+offset+4,ey],[ex+offset,ey+4],[ex+offset-4,ey]],true,true);
            if (order.type === "REPAIR") {
                stroke(ctx,[[ex+offset-2,ey],[ex+offset+2,ey]]);
                stroke(ctx,[[ex+offset,ey-2],[ex+offset,ey+2]]);
            }
        }
        ctx.restore();
    }
}

export function legendSymbol(canvas,key) {
    if(key==="spider") {
        portrait(canvas,{kind:"built",isDrone:true,team:"BLUE",ffaParts:["hull-xs","tool"]});
        return;
    }
    if (["wave","locator","weapon","order","selected"].includes(key)) {
        canvas.width=88;canvas.height=68;
        const ctx=canvas.getContext("2d");
        ctx.scale(2,2);
        ctx.translate(22,key==="wave"?24:17);
        ctx.strokeStyle=MAP_SYMBOLS[key][1];
        ctx.lineWidth=2;
        if(key==="order") {
            ctx.setLineDash([3,3]);stroke(ctx,[[-12,0],[11,0]]);ctx.setLineDash([]);
            stroke(ctx,[[6,-4],[11,0],[6,4]]);
        } else if (key==="selected") {
            for(const x of [-1,1])for(const y of [-1,1])stroke(ctx,[[x*6,y*9],[x*11,y*9],[x*11,y*4]]);
        } else drawModuleMarks(ctx,{[key]:true},true,{width:0,height:0});
        return;
    }
    const unit=["air","ground","drone","grip","wreck"].includes(key);
    portrait(canvas,{kind:key,isDrone:unit,airborne:key==="air"?true:key==="drone"?undefined:false,
        parts:key==="grip"?["manipulator"]:[],team:unit && key!=="wreck"?"BLUE":undefined});
}

export function portrait(canvas,marker) {
    canvas.width=88; canvas.height=68;
    const ctx=canvas.getContext("2d");
    ctx.scale(2,2);
    drawMarker(ctx,{...marker,course:0,heading:0},{xAt:()=>22,yAt:()=>18,scale:0},false);
}

// Paint a new alpha mask from this frame's locator ranges. The buffer contains no world data.
const masks = new WeakMap();
function drawFog(ctx,scene,view,mini=false) {
    if (!scene.coverage) return;
    const {xAt,yAt,width,height,scale}=view;
    ctx.save();
    ctx.strokeStyle="#ffcbff"; ctx.lineWidth=1.5; ctx.fillStyle="#462d63";
    for (const site of scene.sites??[]) {
        const x=xAt(site.x),y=yAt(site.y);
        if (mini) {ctx.fillStyle="#ecaaff";ctx.fillRect(x-1,y-1,2,2);}
        else if (x>=-12 && x<width+12 && y>=-12 && y<height+12) {
            ctx.save();ctx.translate(x,y);drawObject(ctx,"pile");ctx.restore();
        }
    }
    let mask=masks.get(ctx);
    if (!mask) { mask=document.createElement("canvas");masks.set(ctx,mask); }
    if (mask.width!==width || mask.height!==height) {mask.width=width;mask.height=height;}
    const brush=mask.getContext("2d");
    brush.globalCompositeOperation="copy";
    brush.fillStyle=mini?"rgba(3,10,31,.64)":"rgba(5,14,39,.64)";
    brush.fillRect(0,0,width,height);
    brush.globalCompositeOperation="destination-out";
    for (const circle of scene.coverage) {
        const x=xAt(circle.x), y=yAt(circle.y), r=circle.radius*scale;
        const edge=Math.min(r*.32,mini?6:54);
        if (x+r+edge<0 || y+r+edge<0 || x-r-edge>width || y-r-edge>height) continue;
        const shade=brush.createRadialGradient(x,y,r-edge,x,y,r+edge*.35);
        shade.addColorStop(0,"#000");shade.addColorStop(.54,"rgba(0,0,0,.62)");shade.addColorStop(1,"rgba(0,0,0,0)");
        brush.fillStyle=shade;
        brush.fillRect(x-r-edge,y-r-edge,2*(r+edge),2*(r+edge));
    }
    ctx.drawImage(mask,0,0);
    if (!mini) {
        ctx.strokeStyle="#75dcff44";ctx.lineWidth=1;ctx.setLineDash([2,5]);
        for (const c of scene.coverage) {
            if(c.radius*scale<28)continue;
            circle(ctx,xAt(c.x),yAt(c.y),c.radius*scale);
        }
    }
    ctx.restore();
}
export function drawTacticalMap(ctx, scene, view, selection, orders, inspected) {
    if (scene.hills) drawRelief(ctx,view);
    const {xAt,yAt,scale} = view;
    ctx.font = '11px "IBM Plex Mono", Consolas, monospace';
    for (const wall of scene.walls) {
        const w = wall.width*scale, h = wall.height*scale;
        const x = xAt(wall.x)-w/2, y = yAt(wall.y)-h/2;
        if(x>view.width||y>view.height||x+w<0||y+h<0)continue;
        ctx.fillStyle = "#27374d"; ctx.fillRect(x,y,w,h);
        ctx.save();
        ctx.beginPath();ctx.rect(x,y,w,h);ctx.clip();
        ctx.strokeStyle="#455975";ctx.lineWidth=1;
        for (let d=-h;d<w;d+=8) stroke(ctx,[[x+d,y+h],[x+d+h,y]]);
        ctx.restore();
        ctx.strokeStyle = inspected===markerKey({...wall,kind:"wall"}) ? INK : WORLD_STROKE; ctx.lineWidth = 1; ctx.strokeRect(x,y,w,h);
        if (Number.isFinite(wall.heightMeters) && w > 26 && h > 13) {
            ctx.fillStyle = "#c4d2e5";
            ctx.fillText(wall.heightMeters+" м",x+3,y+12);
        }
    }
    drawFog(ctx,scene,view);
    if(scene.reserved && scale>=1.5){
        const r=scene.reserved;
        const x=xAt(r.x-r.width/2),y=yAt(r.y-r.depth/2),w=r.width*scale,h=r.depth*scale;
        ctx.save();
        ctx.fillStyle="#85caff12";ctx.fillRect(x,y,w,h);
        ctx.strokeStyle="#81b1ddaf";ctx.lineWidth=1;ctx.setLineDash([6,4]);
        ctx.strokeRect(x,y,w,h);
        ctx.restore();
    }
    const visible = scene.markers;
    for (const marker of visible) drawFootprint(ctx,marker,view);
    if(scene.workshop && scale>=3) {
        const paths=scene.gates??(scene.gate?[{exit:scene.gate,busy:scene.gateBusy}]:[]);
        for(const bay of paths){
            ctx.save();
            ctx.translate(xAt(bay.exit.x),yAt(bay.exit.y));
            const start=bay.gate??bay.position??scene.workshop;
            const dx=bay.exit.x-start.x,dy=bay.exit.y-start.y;
            ctx.rotate(Math.atan2(dy,dx));
            ctx.strokeStyle=bay.busy?"#ffac72":"#8df1dd";ctx.lineWidth=2;
            for(const x of [-3,2])stroke(ctx,[[x-3,-5],[x+2,0],[x-3,5]],false);
            if(bay.gate){
                const edge=-Math.hypot(dx,dy)*scale;
                ctx.lineWidth=3;
                stroke(ctx,[[edge,-scale*2.35],[edge,scale*2.35]],false);
            }
            ctx.restore();
        }
    }
    const tail = visible.filter(m=>m.kind === "wagon" && m.coupledTo === "collector");
    const collector = visible.find(m=>m.unitId === "collector" && !m.stale);
    if (collector && tail.length) {
        ctx.strokeStyle = "#9daec2"; ctx.lineWidth = 1.15;
        stroke(ctx,[collector,...tail].map(m=>[xAt(m.x),yAt(m.y)]));
    }
    drawOrders(ctx,visible,view,orders);
    const markers = visible.filter(m=>{
        const {x,y} = displayBounds(m,view);
        return xAt(m.x)>-x-16 && yAt(m.y)>-y-16 && xAt(m.x)<view.width+x+16 && yAt(m.y)<view.height+y+16;
    })
        .sort((a,b) => Number(unitMarker(a))-Number(unitMarker(b)) || Number(!!a.symbolOffsetY)-Number(!!b.symbolOffsetY));
    for (const marker of markers) drawMarker(ctx,marker,view,selection.has(marker.unitId) || markerKey(marker)===inspected);
    drawFleet(ctx,scene.reception,view);
    drawSystems(ctx,scene,view,markers,selection);
}
