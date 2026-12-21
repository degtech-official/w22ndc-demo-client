import {test} from "node:test";
import assert from "node:assert/strict";
import {WorkshopMotion,waitingForCarrier,workshopView} from "../public/workshop-lift.js";
import {orderFrame} from "../public/speedlink.js";

const point={x:22,y:7},shop={x:12,y:15},pad={x:5.7,y:13.53};
const layout={bays:[{position:shop}],facingX:1,facingY:0,expansionX:0,expansionY:1};
const owner={source:"driver",ticket:25,berth:0},part={id:"L1",type:"HULL",hullClass:"L"};
const flight={carrier:0,owner,kind:"CART",cartId:"L1",pad,position:point,headingRadians:1,
    startedTick:1,pickupTick:60,arrivalTick:144,items:[],raw:{m:0,e:0}};

function snap(time,f=flight) {
    const parked=f?.items.length===0?[{owner,position:point,headingRadians:1,part,sinceTick:1}]:[];
    const reception={carriers:2,freeBerths:2-parked.length,visitors:[],parked,flights:f?[f]:[]};
    return workshopView({arena:{systems:{time},workshop:{reception}}},layout);
}

test("a stalled frame cannot detach or credit a payload",()=>{
    const motion=new WorkshopMotion();
    motion.update(snap(57),10);
    const late=motion.frame(10000);
    assert.equal(late.fleet.length,2);
    assert.deepEqual(late.fleet[0].at,point);
    assert.equal(late.fleet[0].carrying,false);
    assert.equal(late.wheels.length,1);
    assert.equal(late.animating,false);
    motion.update(snap(64,{...flight,items:[part]}),10001);
    const back=motion.frame(10002);
    assert.equal(back.fleet[0].carrying,true);
    assert.equal(back.fleet[0].part.id,"L1");
    assert.equal(back.wheels.length,0);
    motion.update(snap(145,null),11000);
    assert.equal(motion.frame(11001).fleet[0].carrying,false);
});

test("service carriers have independent clocks and a private projection",()=>{
    const motion=new WorkshopMotion();
    const board=snap(25);
    board.board.flights.push({...flight,carrier:1,kind:"TRAY",pad:{x:5.7,y:16.47},owner:{...owner,source:"second"}});
    motion.update(board,0);
    const [a,b]=motion.frame(0).fleet;
    assert.notDeepEqual(a.at,b.at);
    assert.equal(waitingForCarrier({task:"UNLOAD",began:null,due:null},25),true);
    assert.equal(waitingForCarrier({task:"UNLOAD_RAW",began:1,due:50},25),false);
    motion.update(workshopView({arena:{systems:{time:2}}},layout),0);
    assert.equal(motion.frame(1),undefined);
});

test("a strategic recovery never resends field detach as a workshop order",()=>{
    assert.deepEqual(orderFrame(5,"u",{type:"DETACH_TRAIN"}),[32,5,"u",41,[]]);
    assert.deepEqual(orderFrame(6,"u",{type:"DETACH"}),[32,6,"u",12,[]]);
    const v=workshopView({tick:16,reception:snap(16).board},layout);
    assert.equal(v.wheels[0].part,part);
    assert.deepEqual(v.wheels[0].position,point);
    const bays=Array.from({length:5},(_,i)=>({position:{x:12,y:15+i*6.4}}));
    const many=workshopView({tick:6,reception:{flights:[],parked:[],carriers:10}},{...layout,bays});
    assert.equal(new Set(many.pads.map(p=>p.y)).size,10);
});
