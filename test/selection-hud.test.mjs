import {test} from "node:test";
import assert from "node:assert/strict";
import {inSight,locatorCoverage} from "../public/tactical-scene.js";
import {ammunition,partFacts,partLoadout,selectionFacts} from "../public/selection-hud.js";

test("fog is the union of current optical ranges, including zero range and lost links",()=>{
    const view=(x,r,status="ONLINE")=>({locator:{position:{x,y:0},sightRadiusMeters:r,radioRadiusMeters:200,status},objects:[]});
    const a=view(0,10),b=view(16,10),off=view(100,0),lost=view(150,30,"OFFLINE");
    const visible=locatorCoverage([a,b,off,lost],44);
    for (const x of [0,8,16,26]) assert.ok(inSight({x,y:0},visible));
    for (const x of [-11,27,100,150]) assert.equal(inSight({x,y:0},visible),false);
    assert.equal(inSight({x:16,y:0},locatorCoverage([a],44)),false);
});

test("equipment prioritizes inspected instances and keeps identical parts and unknown condition",()=>{
    const marker={parts:["hull-m","manipulator","manipulator"]};
    assert.deepEqual(partLoadout(marker,null).map(p=>p.condition),[null,null,null]);
    const actor={systems:{parts:[{type:"HULL",condition:100}]},installedParts:[
        {type:"HULL",hullClass:"M",condition:83},{type:"MANIPULATOR",condition:0},{type:"MANIPULATOR",condition:62}]};
    assert.deepEqual(partLoadout(marker,actor).map(({key,condition})=>({key,condition})),[
        {key:"hull-m",condition:83},{key:"manipulator",condition:0},{key:"manipulator",condition:62}]);
});

test("ammunition includes capacity for identified clips only and preserves an empty magazine",()=>{
    for(const [key,n] of [["light",36],["medium",30],["ap",21],["heavy",24],["aa",42],["art",6]]){
        const id="ammo-"+key, parts=["hull-l",id];
        assert.equal(ammunition({},parts,"ffa"),null);
        assert.equal(ammunition({rounds:0,model:{parts}},null,"ffa"),"0 / "+n);
        assert.equal(ammunition({rounds:n},parts,"ffa"),n+" / "+n);
        assert.ok(partFacts({key:id}).rows.some(([k,v])=>k==="Полный магазин"&&v===String(n)));
    }
    assert.equal(ammunition({rounds:9},null,"ffa"),"9");
    assert.equal(ammunition({rounds:14},[],"artifact-hunt"),"14 / 18");
    assert.equal(ammunition({weapon:{rounds:9}},[],"training-range"),"9 / 12");
});

test("center estimate uses the actual magazine and gun wear and never guesses enemy condition",()=>{
    const marker={x:1,y:2,parts:["gun-medium","ammo-medium"]};
    const damage=(actor,mode="ffa")=>Object.fromEntries(selectionFacts(marker,actor,{},false,mode))["По центру до"];
    assert.equal(damage({rounds:2}),undefined);
    assert.equal(damage(undefined),undefined);
    for(const [gun,clip,condition,expected] of [
        ["gun-light","ammo-light",100,2],["gun-medium","ammo-medium",100,10],
        ["gun-precision","ammo-medium",100,8],["gun-precision","ammo-ap",50,10],
        ["gun-heavy","ammo-heavy",75,30],["art","ammo-art",100,160],
        ["art","ammo-art",0,0],["gun-heavy","ammo-heavy",1,1]
    ]){
        const actor={rounds:2,installedParts:[{kind:gun,condition},{kind:clip,condition:92}]};
        assert.equal(damage(actor),String(expected));
        assert.equal(damage(actor,"artifact-hunt"),undefined);
    }
});
