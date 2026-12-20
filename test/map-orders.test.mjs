import {test} from "node:test";
import assert from "node:assert/strict";
import {MapMotion,mapOrders} from "../public/tactical-scene.js";
import {dockOrders,afterQueue,plannedGrip,objectActions,onlyMove,OrderDispatcher,putBeside,routeApproach} from "../public/map-actions.js";
import {orderFrame,WaveOrders} from "../public/speedlink.js";
import {selectionFacts} from "../public/selection-hud.js";

const collector={unitId:"collector",x:10,y:32,hull:"m",heading:0,airborne:false};
const go={type:"GO",id:12,target:{x:50,y:24}};
const turn={type:"TURN",id:13,headingRadians:1};
test("redirect only the sole move, including a move awaiting its first tick",()=>{
    assert.equal(onlyMove({current:go,queue:[]}),go);
    assert.equal(onlyMove({current:null,queue:[go]}),go);
    for(const book of [{current:turn},{current:go,queue:[turn]},{current:go,queue:[go]},{}])assert.equal(onlyMove(book),null);
});
test("each drone has its own FIFO and clearing it aborts the remaining steps",async()=>{
    const dispatcher=new OrderDispatcher(),sent=[];
    let release;
    const wait=new Promise(resolve=>release=resolve);
    const first=dispatcher.enqueue("a",async signal=>{sent.push(1);await wait;signal.throwIfAborted();});
    const second=dispatcher.enqueue("a",()=>sent.push(2));
    await dispatcher.enqueue("b",()=>sent.push(3));
    dispatcher.clear("a");
    release();
    const done=await Promise.allSettled([first,second]);
    assert.ok(done.every(r=>r.reason?.name==="AbortError"));
    await dispatcher.enqueue("a",()=>sent.push(4));
    assert.deepEqual(sent,[1,3,4]);
});
test("the assembly approach goes around the wall, then faces and takes, with no server macro",()=>{
    const pile={kind:"pile",x:54,y:24,pileId:1,radius:2.4};
    const options=objectActions(pile,[collector],{piles:[{id:1,radiusMeters:2.4}]},()=>["GO","FACE_PILE","TAKE"]);
    const orders=options.find(action=>action.type==="TAKE").orders;
    assert.deepEqual(orders.map(o=>o.type),["GO","FACE_PILE","TAKE"]);
    const route=routeApproach(orders,collector,{walls:[{x:35,y:24,width:4,height:8}],markers:[pile]});
    assert.ok(route.length>3 && route[0].target.y>30);
    assert.deepEqual(route.slice(-3),orders);
    assert.deepEqual(routeApproach([go],collector,{}),[go]);
});
test("repair specifies target and spares, and put beside turns back even near a boundary",()=>{
    const target={kind:"recovered",x:59,y:31};
    const actions=objectActions(target,[collector],{spares:[{id:"track"},{id:"cell"}],repairRangeMeters:5.2},()=>["GO","TURN","REPAIR"]);
    const steps=actions.find(a=>a.primary).orders;
    assert.deepEqual(steps.map(o=>o.type),["GO","TURN","REPAIR"]);
    assert.deepEqual(orderFrame(5,"collector",steps[2]),[32,5,"collector",16,["recovered","track","cell"]]);
    const drop=putBeside(collector,[],{left:0,right:60,top:0,bottom:34});
    assert.deepEqual(drop.map(o=>o.type),["TURN","PUT_GROUND","TURN"]);
    assert.equal(drop[0].headingRadians,-Math.PI/2);
    assert.equal(drop[2].headingRadians,collector.heading);
});
test("queued interactions use the previous destination and return to the planned heading",()=>{
    const pile={id:1,canInteract:true,canReach:true,position:{x:14,y:32},radiusMeters:1};
    const marker={...pile.position,pileId:1,kind:"pile"};
    const future=afterQueue(collector,{current:go,queue:[turn]},[pile]);
    assert.deepEqual([future.x,future.y],[50,24]);
    assert.equal(putBeside(future)[2].headingRadians,1);
    const commands=()=>["GO","TAKE","FACE_PILE","HITCH"];
    const actions=objectActions(marker,[future],{piles:[pile]},commands);
    assert.deepEqual(actions.find(a=>a.type==="TAKE").orders.map(o=>o.type),["GO","FACE_PILE","TAKE"]);
    assert.equal(objectActions(marker,[collector],{piles:[pile],heldPart:{towOnly:true}},commands).find(a=>a.primary).type,"HITCH");
    assert.deepEqual(objectActions(collector,[collector],{},commands),[]);
    assert.equal(collector.heading,0);
});
test("a future take and release change available actions without changing observed cargo",()=>{
    const top={type:"LOCATOR"},piles=[{id:2,top}];
    const current={type:"TAKE",pileId:2};
    assert.equal(plannedGrip(null,{current},piles),top);
    assert.equal(plannedGrip(top,{current,queue:[{type:"PUT_CARGO"}]},piles),null);
    assert.equal(plannedGrip(top,{current:turn},piles),top);
});
test("WaveSpeedlink acknowledges an order once after a pacing response",async()=>{
    const socket=new EventTarget();
    let sends=0;
    const channel=new WaveOrders(socket);
    socket.readyState=1;
    socket.send=packet=>{
        const [,id]=JSON.parse(packet);
        channel.receive(++sends===1?[127,id,11,1]:[34,id,77]);
    };
    channel.receive([2,1]);
    assert.deepEqual(await channel.send("collector",go,new AbortController().signal),{orderId:77});
    assert.equal(sends,2);
});
test("the top is always distinct from scanned layers and the two cargo locations",()=>{
    const top={type:"WAVESPEEDLINK_MODULE",condition:92},other={type:"LOCATOR",condition:80};
    const pile={id:1,top},marker={x:2,y:4,pileId:1};
    const rows=()=>Object.fromEntries(selectionFacts(marker,null,{piles:[pile]},false));
    assert.match(rows()["Верхняя деталь"],/WaveSpeedlink/);
    assert.equal(rows()["Слой 2"],undefined);
    pile.contents=[top,other];
    assert.match(rows()["Слой 2"],/Локатор/);
    const cargo=Object.fromEntries(selectionFacts(collector,{cargo:[other],heldPart:top},{},false));
    assert.match(cargo["Манипулятор"],/WaveSpeedlink/);
    assert.equal(cargo["Кузов"],"1 шт.");
});

test("delivery approaches the workshop without occupying the exit",()=>{
    const position={x:4,y:16}, exit={x:9,y:16};
    const orders=dockOrders({...collector,x:42,y:16},position,{workshopPosition:position,workshopExit:exit,center:{position:{x:10,y:24}}},"UNLOAD");
    const {x,y}=orders[0].target;
    assert.ok(Math.hypot(x-4,y-16)<=6.5 && Math.hypot(x-9,y-16)>3);
    assert.deepEqual(orderFrame(8,"collector",{type:"DROP_CARGO",partIds:["cell"]}),[32,8,"collector",18,["cell"]]);
    assert.deepEqual(orderFrame(9,"collector",{type:"DISASSEMBLE"}),[32,9,"collector",19,[]]);
});

test("docking uses any built bay and avoids every gate and the entire reserved pad",()=>{
    const bays=Array.from({length:3},(_,i)=>({line:i+1,position:{x:60,y:40+6.4*i},exit:{x:49.5,y:40+6.4*i}}));
    const reserved={center:{x:60,y:52.8},widthMeters:16,depthMeters:33.2};
    const arena={deliveryRadiusMeters:15,base:{position:{x:80,y:65}},
        workshop:{position:bays[0].position,exit:bays[0].exit,layout:{bays,reserved}}};
    const dock=(x,y)=>dockOrders({...collector,x,y},arena.workshop.position,{arena},"UNLOAD");
    assert.equal(dock(49,56).length,1);
    for(const [x,y] of [[11,53],[60,91],[82,31],[60,19]]){
        const {target:p}=dock(x,y)[0];
        assert.ok(Math.abs(p.x-60)>10.25||Math.abs(p.y-52.8)>18.85);
        assert.ok(bays.some(b=>Math.hypot(p.x-b.position.x,p.y-b.position.y)<15));
        assert.ok(bays.every(b=>Math.hypot(p.x-b.exit.x,p.y-b.exit.y)>3.6));
    }
});

test("each mirrored FFA dock keeps returns away from all five L lanes",()=>{
    for(const sx of [-1,1])for(const sy of [-1,1]){
        const base={x:170,y:170};
        const bays=Array.from({length:5},(_,i)=>{
            const x=base.x+sx*(12+6.4*i);
            return {line:i+1,position:{x,y:base.y},gate:{x,y:base.y+8*sy},exit:{x,y:base.y+10.5*sy}};
        });
        const reserved={widthMeters:33.2,depthMeters:16,center:{x:base.x+sx*24.8,y:base.y}};
        const workshop={layout:{bays,reserved},position:bays[0].position,exit:bays[0].exit};
        const arena={deliveryRadiusMeters:15,base:{position:base},workshop};
        for(const lane of bays){
            const actor={...collector,...lane.exit};
            const [move,unload]=dockOrders(actor,workshop.position,{arena},"UNLOAD");
            assert.equal(move.type,"GO");
            assert.equal(unload.type,"UNLOAD");
            assert.ok(bays.some(b=>Math.hypot(move.target.x-b.position.x,move.target.y-b.position.y)<=15));
            for (const b of bays){
                assert.ok(Math.abs(move.target.x-b.gate.x)>4 || (move.target.y-b.gate.y)*sy<0);
            }
        }
    }
});

test("interpolation crosses the heading seam and forgets lost contacts immediately",()=>{
    const motion=new MapMotion(),scene={markers:[{...collector,heading:3}]};
    motion.update(scene,0);
    scene.markers=[{...collector,x:14,heading:-3}];
    motion.update(scene,100);
    const m=motion.frame(scene,150).markers[0];
    assert.equal(m.x,12);
    assert.ok(Math.abs(m.heading-Math.PI)<1e-6);
    assert.equal(scene.markers[0].x,14);
    motion.update({markers:[]},160);
    motion.update(scene,170);
    assert.equal(motion.frame(scene,170).markers[0].x,14);
});

test("a stationary drone slews independently and flashes once on the observed shot",()=>{
    const motion=new MapMotion();
    const sample=(tick,yaw,shot)=>({tick,markers:[{...collector,weaponHeadingRadians:yaw,
        weaponElevationRadians:0,lastShotTick:shot}]});
    const old=sample(700,0,510), fired=sample(710,-Math.PI,709);
    motion.update(old,0);
    assert.equal(motion.frame(old,0),old);
    motion.update(fired,900);
    const mid=motion.frame(fired,975).markers[0];
    assert.equal(mid.heading,0);
    assert.ok(Math.abs(mid.weaponHeadingRadians-Math.PI/2)<1e-6);
    assert.equal(mid.muzzleFlash,0);
    assert.ok(motion.frame(fired,1052).markers[0].muzzleFlash>.9);
    motion.update(fired,1110);
    assert.equal(motion.frame(fired,1220),fired);
    assert.equal(motion.moving,false);
    motion.update({markers:[]},1230);
    const found=sample(750,0,730);
    motion.update(found,1231);
    assert.equal(motion.frame(found,1231),found);
});
test("weapon motion takes the shortest arc and instantly forgets obscured drones",()=>{
    const motion=new MapMotion(), sample=(angle)=>({markers:[{isDrone:true,objectId:"unit:en",x:1,y:2,
        heading:0,weaponHeadingRadians:angle,lastShotTick:null}]});
    const left=sample(3.0),right=sample(-3.0);
    motion.update(left,0);motion.update(right,60);
    assert.ok(Math.abs(motion.frame(right,67).markers[0].weaponHeadingRadians-Math.PI)<.03);
    const lost={markers:[]};
    motion.update(lost,68);
    assert.equal(motion.frame(lost,69),lost);
    assert.equal(motion.tracks.size,0);
});
test("new and legacy queue views preserve all active receipts without duplicates",()=>{
    const receipts=new Map([go,{type:"FIRE",id:2},{type:"REARM",id:3}].map(order=>[order.id,{...order,
        unitId:"collector",createdAt:0}]));
    const state={phase:"RUNNING",arena:{units:[{id:"collector",activeOrderId:go.id,activeOrderIds:[go.id,2,3]}]}};
    const orders=()=>mapOrders(state,receipts,new Set(["collector"]),20_000);
    assert.deepEqual(orders().map(o=>o.type),["GO","FIRE","REARM"]);
    assert.ok(orders().every(o=>o.active));
    state.arena.units[0].activeOrderIds=[go.id,3];
    assert.deepEqual(orders().map(o=>o.type),["GO","REARM"]);
    delete state.arena.units[0].activeOrderIds;
    assert.deepEqual(orders().map(o=>o.type),["GO"]);
    assert.equal(onlyMove({current:go,running:[go,turn],queue:[]}),null);
});
