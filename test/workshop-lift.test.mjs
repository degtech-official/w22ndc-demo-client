import {test} from "node:test";
import assert from "node:assert/strict";
import {WorkshopMotion,waitingForHoist,workshopView} from "../public/workshop-lift.js";

const point={x:22,y:7},shop={x:12,y:15};
function frame(time,cargo,tow,began,due){
    const units=[{id:"driver",position:point,cargo:Array(cargo).fill({}),tow:Array(tow).fill({})}];
    const driver={task:due==null?null:"UNLOAD",began,due};
    return workshopView({arena:{units,systems:{time,units:{driver}}}},[{unitId:"driver"}],null,shop);
}

test("the crane follows the receipt clock, with a separate stroke for each trailer",()=>{
    const motion=new WorkshopMotion();
    motion.update(frame(20,3,2,0,23),0);
    assert.equal(motion.frame(0).load,false);
    // Browser animation alone cannot deliver a load.
    assert.equal(motion.frame(1500).load,false);
    motion.update(frame(24,0,2,71,93),1550);
    assert.equal(motion.frame(1550).type,"pallet");
    assert.equal(motion.frame(1550).load,true);
    motion.update(frame(54,0,2,71,93),2050);
    assert.ok(motion.frame(2050).pos>.5);
    motion.update(frame(82,0,2,71,93),2500);
    assert.equal(motion.frame(2500).load,false);
    motion.update(frame(96,0,1,141,164),2750);
    const first=motion.frame(2750);
    assert.equal(first.type,"trailer");
    assert.equal(first.from.train,2);
    motion.update(frame(162,0,1,141,164),3850);
    motion.update(frame(165,0,0,null,null),3900);
    assert.equal(motion.frame(3900).from.train,1);
    motion.update(frame(213,0,0,null,null),4700);
    assert.equal(motion.frame(4700),undefined);
});

test("cancel, wait, lost contact and a replay seek cannot create a delivery",()=>{
    assert.ok(waitingForHoist({task:"UNLOAD",began:null,due:null},100));
    assert.ok(waitingForHoist({task:"UNLOAD_RAW",began:120,due:180},100));
    assert.ok(!waitingForHoist({task:"UNLOAD_RAW",began:120,due:180},120));
    const motion=new WorkshopMotion();
    motion.update(frame(20,0,1,0,23),0);
    motion.update(frame(25,0,1,null,null),90);
    assert.equal(motion.frame(90),undefined);
    motion.update(frame(30,0,1,30,53),170);
    motion.update(undefined,230);
    assert.equal(motion.frame(230),undefined);
    motion.update(frame(75,0,0,null,null),930);
    assert.equal(motion.frame(930),undefined);
    motion.update(frame(16,0,0,null,null),980);
    assert.equal(motion.frame(980),undefined);
    const hidden=workshopView({arena:{units:[{id:"other",position:point}],systems:{time:2,units:{}}}},
        [{unitId:"other"}],{},shop);
    assert.equal(hidden.vehicles.size,0);
});

test("training uses the actual position of the final wagon and a confirmed stock id",()=>{
    const motion=new WorkshopMotion();
    const snap=(tick,wagons,stock)=>workshopView({tick,collector:point,cargo:[],wagons,stock},[],{},shop);
    const rear={part:{id:"m1"},position:{x:30,y:7}};
    motion.update(snap(1,[rear],[]),0);
    motion.update(snap(4,[],[]),50);
    assert.equal(motion.frame(50),undefined);
    motion.update(snap(7,[rear],[]),100);
    motion.update(snap(10,[],[rear.part]),150);
    assert.deepEqual(motion.frame(150).from.tail,rear.position);
});
