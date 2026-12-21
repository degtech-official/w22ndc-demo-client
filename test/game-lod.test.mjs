import {test} from "node:test";
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import * as three from "../public/drone-three.js";
import {markerModel,partNames,makeAsset,aimModel} from "../public/world-models.js";
import {modelMounts,starter,worldNames} from "../public/model-layout.js";

class LocalLoader extends three.GLTFLoader {
    async loadAsync(path) {
        const bytes=await readFile(new URL(path));
        return this.parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),"");
    }
}
const local={...three,GLTFLoader:LocalLoader};

import {machined,moduleModel} from "../tools/game-lod/ffa-parts.mjs";
import {envelopes,weaponGeometry} from "../public/mount-plan.js";

test("Every machined part rebuilds exactly at both distances",async()=>{
    assert.equal(new Set(machined).size,15);
    for(const id of machined)for(const far of [false,true]){
        const {data,tris,calls}=moduleModel(id,far);
        const articulated=["art","anti-air","gun-precision"].includes(id);
        assert.ok(calls<=(far?2:articulated?6:4),id);
        assert.ok(tris>80&&tris<=(far?2000:9000),id);
        const saved=await readFile(new URL("../public/models/"+(far?"distant":"game")+"/"+id+".glb",import.meta.url));
        assert.deepEqual(Buffer.from(data),saved,id);
    }
});

test("Every part and field model loads at both distances with the same envelope",async()=>{
    const names=[...Object.keys(partNames),...Object.keys(worldNames)];
    assert.equal(names.length,63);
    let near=0,far=0,extraNear=0,extraFar=0;
    for(const id of names){
        let size,previous;
        for(const tier of ["game","distant"]){
            const root=await makeAsset(local,id,"BLUE","native",tier);
            let triangles=0,batches=0;
            root.traverse(node=>{
                if(!node.isMesh)return;
                const g=node.geometry;
                assert.ok(g.getAttribute("normal").normalized,id);
                assert.ok(g.getAttribute("color").normalized,id);
                assert.ok(g.index.count%3===0,id);
                triangles+=g.index.count/3;batches++;
            });
            const shop=id.startsWith("workshop");
            const lanes=shop?Number(id.split("-")[1]??1):0;
            assert.ok(batches>0&&batches<=(id==="manipulator"?42:id==="carrier"?11:shop?(tier==="game"?20:12):6),id);
            const budget=shop?(tier==="game"?5000+7400*lanes:1200+1400*lanes):tier==="game"?16000:4800;
            assert.ok(triangles>0&&triangles<=budget,id);
            if(id==="carrier")for(const name of ["FanFL","FanFR","FanRL","FanRR"])assert.ok(root.getObjectByName(name),name);
            if(shop){
                for(const node of ["Roof","Transfer","Payload"])assert.ok(root.getObjectByName(node),node);
                for(const node of ["Gantry","Hoist"])assert.ok(!root.getObjectByName(node),node);
                const belt=root.getObjectByName("Transfer"),pallet=root.getObjectByName("Payload");
                assert.ok(Math.abs(belt.position.x-pallet.position.x)<.001,id+" transfer alignment");
                assert.ok(pallet.position.y>belt.position.y&&pallet.parent===belt.parent,id+" lifting point");
                const dim=new three.Box3().setFromObject(root,true).getSize(new three.Vector3());
                assert.ok(dim.distanceTo(new three.Vector3(16,7,lanes*6.4+1.2))<.002,id);
            }
            const dims=new three.Box3().setFromObject(root,true).getSize(new three.Vector3());
            assert.ok(dims.toArray().every(v=>v>0&&Number.isFinite(v)),id);
            if(Object.hasOwn(envelopes,id)){
                const bounds=new three.Vector3().fromArray(envelopes[id]);
                assert.ok(bounds.distanceTo(dims)<.002,id+" "+dims.toArray());
            }
            if(tier==="game"){
                size=dims;previous=triangles;
                if(machined.includes(id))extraNear+=triangles;else if(lanes<=1)near+=triangles;
            }else{
                assert.ok(triangles<previous,id);
                assert.ok(size.distanceTo(dims)<.0001,id);
                if(machined.includes(id))extraFar+=triangles;else if(lanes<=1)far+=triangles;
            }
        }
    }
    // Preserve the existing budget for shared models. Measure the additional
    // fifteen modules separately so neither group can absorb the other's margin.
    assert.ok(near<280000&&far<60000,near+" / "+far);
    assert.ok(extraNear<80000&&extraFar<16500,extraNear+" / "+extraFar);
});

test("FFA layouts place repeated components independently of packet order",async()=>{
    const kits=[
        ["hull-xs","jet","cell","cpu","wave","locator"],
        ["hull-s","motor-light","left-light","right-light","cell","cpu","wave","manipulator","manipulator"],
        ["hull-s","jet","cell","cpu","wave","locator","gun-light","ammo-light"],
        ["hull-m","motor-heavy","motor-heavy","left-medium","right-medium","traction-cell","cpu","wave",
            "locator","gun-medium","ammo-medium","manipulator","manipulator"],
        ["hull-l",...Array(8).fill("motor-heavy"),"left-large","left-large","right-large","right-large",
            "traction-cell","traction-cell","cpu","wave","locator","gun-heavy","ammo-heavy"]
    ];
    for(const parts of kits){
        const reversed=parts.slice().reverse();
        const layout=modelMounts(reversed);
        assert.deepEqual(layout.map(m=>m.key),reversed);
        assert.equal(new Set(layout.map(m=>m.at.join(","))).size,parts.length);
        const a=await makeAsset(local,parts,"BLUE","native","game");
        const b=await makeAsset(local,reversed,"RED","native","distant");
        for(const model of [a,b])assert.equal(model.children[0].children.length,parts.length);
        assert.ok(a.userData.dimensions.distanceTo(b.userData.dimensions)<.0001,parts[0]);
    }
    assert.equal(modelMounts(["hull-m","hull-s"]),null);
    assert.equal(modelMounts(["hull-xs","not-identified"]),null);
});

test("Model selection respects identification, obstacles and the three pile variants",()=>{
    for(const [w,d,h,expected] of [[6,1,1.5,"barrier"],[8,6,9,"outcrop"],[3,9,4,"wall"]]){
        assert.equal(markerModel({kind:"wall",width:w,depth:d,heightMeters:h}),expected);
    }
    for(let i=0;i<3;i++){
        const key="pile-"+(i+1);
        assert.equal(markerModel({kind:"pile",pileId:i}),key);
    }
    assert.equal(markerModel({kind:"collector",unitId:"collector"}),starter);
    assert.equal(markerModel({kind:"collector",unitId:"collector",stale:true}),null);
    assert.equal(markerModel({kind:"reported",parts:starter}),null);
    assert.equal(markerModel({kind:"evader"}),null);
    assert.equal(markerModel({kind:"wagon"}),"trailer");
    assert.deepEqual(markerModel({parts:["hull-xs","unknown"]}),["hull-xs"]);
});

test("slewing around the bearing never spins the hull or accumulates rotation", async()=>{
    for (const [hull,key] of [["s","training-gun"],["m","gun-precision"],["m","anti-air"],["l","art"],
        ["s","gun-light"],["m","gun-medium"],["l","gun-heavy"]]) {
        const drone=await makeAsset(local,["hull-"+hull,key,"cpu","wave"],"RED");
        const [body,gun]=drone.children[0].children;
        const origin=gun.position.clone(),yaw=gun.rotation.y;
        const bearing=()=>gun.localToWorld(new three.Vector3(weaponGeometry[key].pivot,0,0));
        const start=bearing();
        drone.updateMatrixWorld(true);
        const fixed=body.matrixWorld.clone();
        const lamps=aimModel(local,drone,{turn:2.2,pitch:.7,flash:1});
        drone.updateMatrixWorld(true);
        assert.ok(fixed.equals(body.matrixWorld),key);
        assert.ok(Math.abs(yaw-gun.rotation.y-2.2)<1e-6,key);
        assert.ok(start.distanceTo(bearing())<1.e-6,key);
        assert.equal(lamps.length,key==="anti-air"?2:1,key);
        assert.ok(lamps.every(v=>Number.isFinite(v.length())),key);
        if(["art","gun-precision","anti-air","training-gun"].includes(key)){
            const barrel=gun.getObjectByName("Elevation");
            assert.ok(barrel?.rotation.z<-.3,key);
        }
        aimModel(local,drone,null);
        assert.equal(gun.rotation.y,yaw);
        assert.ok(gun.position.distanceTo(origin)<1.e-7,key);
        assert.ok(!gun.getObjectByName("Elevation")?.rotation.z,key);
    }
});
