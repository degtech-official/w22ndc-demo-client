import {test} from 'node:test';
import assert from 'node:assert/strict';
import {envelopes,planMounts,mountBounds,mountPoint} from '../public/mount-plan.js';
import {MechanicalMesh,fittings} from '../public/mount-hardware.js';
import {starter} from '../public/model-layout.js';
import {partNames, markerModel} from '../public/world-models.js';
import {readFile} from 'node:fs/promises';

const L=['hull-l','left-large','right-large','left-large','right-large',
    ...Array(8).fill('motor-heavy'),'traction-cell','traction-cell','cpu','wave','locator'];
const M=['hull-m','motor-heavy','motor-heavy','left-medium','right-medium','cpu','wave','traction-cell','locator'];
const rigs=[starter,[...starter,'locator'],[...L,'gun-heavy','ammo-heavy'],
    [...M,'gun-precision','ammo-ap','plate'],[...M,'anti-air','ammo-aa'],
    [...L,'art','ammo-art'],[...L,'bearing','press','rotor','regulator'],
    ['hull-xs','cell','cell','cpu','wave','jet','locator'],
    ['hull-s','jet','cell','wave','cpu','locator','gun-light','ammo-light'],
    ['hull-xs','jet','jet','cpu','locator','wave','cell'],
    ['hull-s','left-light','right-light','cpu','wave','motor-light','tool','cell','plate-light'],
    ['hull-s','jet','cpu','cell','wave','locator','drop']];
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' vs '+b);
const apart=(a,b)=>a.min.some((q,i)=>b.min[i]>=a.max[i]||q>=b.max[i]);

test('Sockets cover every reported module, preserve identity and never invent a frame',()=>{
    for(const key of Object.keys(partNames)) {
        const keys=key.startsWith('hull-')?[key]:['hull-l',key];
        assert.deepEqual(planMounts(keys).map(p=>p.key),keys);
        assert.ok(envelopes[key].every(x=>x>0));
    }
    for(const keys of [[],[null],['hull-l','unknown'],['hull-l','hull-xs'],['cell'],['toString']]){
        assert.equal(planMounts(keys),null);
    }
    assert.equal(markerModel({kind:'workshop',width:12,depth:14,heightMeters:7}),'workshop');
    assert.equal(markerModel({kind:'wall',width:12,depth:14,heightMeters:7}),'wall');
});

test('Standard equipment uses dedicated seats and clears its neighbours and the ground',()=>{
    const signature=plan=>plan.map(p=>JSON.stringify(p)).sort();
    for(const keys of rigs){
        const plan=planMounts(keys);
        assert.deepEqual(signature(plan),signature(planMounts(keys.toReversed())));
        for(const [i,p] of plan.entries()){
            if(p.slot==='frame')continue;
            assert.ok(p.fix.length>0&& !p.slot.includes('rail'),p.key+' on '+p.slot);
            const b=mountBounds(p);
            assert.ok(b.min[1]>=-1e-6,p.key);
            for(const q of plan.slice(1,i))assert.ok(apart(b,mountBounds(q)),q.key+' / '+p.key);
            if(p.slot.startsWith('running-'))close(b.min[1],0);
            if(p.key.startsWith('motor-')){
                const hull=plan.find(q=>q.slot==='frame');
                assert.ok(b.min[1]>=mountBounds(hull).min[1]*.40,'drive clears the ground');
                assert.ok(b.max[1]<=mountBounds(hull).min[1],'drive stays below the frame');
            }
            if(p.slot.startsWith('shoulder-')){
                const pivot=mountPoint(p,[-1.26255,0,0]);
                const flange=p.fix.find(([type])=>type==='disc')[1];
                for(let d=0;d<3;d++)close(pivot[d],flange[d]);
            }
            if(p.key==='jet'){
                const inlet=mountPoint(p,[-.285,.1945,0]),exhaust=mountPoint(p,[.285,.1945,0]);
                close(inlet[1],exhaust[1]);close(inlet[2],exhaust[2]);
                assert.ok(inlet[0]>exhaust[0]&&exhaust[1]>0,'intake ahead of horizontal nozzle');
            }
            if(p.key==='drop'||p.key==='press'){
                assert.ok(mountPoint(p,[0,envelopes[p.key][1],0])[1]<p.at[1]);
            }
        }
    }
});

test('Repeated equipment has independent positions in mixed and nonstandard layouts',()=>{
    for(const size of ['xs','s','m','l']){
        const keys=['hull-'+size,'cell','cell','cell','cell','jet','jet','jet','jet',
            'traction-cell','wave','manipulator','manipulator','cpu','wave','locator','locator'];
        for(const frame of [[1,1,1],[.55,1.31,1.14],[1.84,.76,.93]]){
            const mounts=planMounts(keys,frame,keys.map((_,i)=>.94+(i%3)*.07));
            const occupied=[];
            assert.equal(mounts.length,keys.length);
            for(const p of mounts.slice(1)){
                const b=mountBounds(p);
                assert.ok([...b.min,...b.max].every(Number.isFinite));
                for(const q of occupied)assert.ok(apart(b,q),p.key);
                occupied.push(b);
            }
        }
    }
});

test('Hardware forms one valid indexed batch at each distance and contains no empty geometry',()=>{
    assert.equal(new MechanicalMesh().glb(),null);
    for(const keys of rigs){
        const plan=planMounts(keys);
        let full;
        for(const far of [false,true]){
            const bytes=fittings(plan,far),v=new DataView(bytes);
            assert.equal(v.getUint32(8,true),bytes.byteLength);
            assert.equal(bytes.byteLength%4,0);
            const n=v.getUint32(12,true);
            const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(bytes,20,n)));
            assert.equal(doc.meshes.length,1);
            const [pos,norm,col,idx]=doc.accessors;
            assert.equal(pos.count,col.count);assert.equal(pos.count,norm.count);
            assert.equal(idx.count%3,0);
            assert.ok(pos.count>0);
            const view=doc.bufferViews[1],array=idx.componentType===5123?Uint16Array:Uint32Array;
            for(const i of new array(bytes,28+n+view.byteOffset,idx.count))assert.ok(i<pos.count);
            if(far)assert.ok(idx.count<full);
            else full=idx.count;
        }
    }
});

test('Workshop dimensions agree at both detail levels. Desktop and Android serve the mounting code',async()=>{
    for(const lines of [1,2,3,4,5])for(const suffix of ['','-far']){
        const id=markerModel({kind:'workshop',lanes:lines,width:16,depth:7.6+6.4*(lines-1),heightMeters:7});
        assert.equal(id,lines===1?'workshop':'workshop-'+lines);
        const raw=await readFile(new URL('../public/models/world/'+id+suffix+'.glb',import.meta.url));
        const doc=JSON.parse(raw.toString('utf8',20,20+raw.readUInt32LE(12)));
        const bounds=[[],[],[]];
        // Extents are local to the node. Keep all moving conveyor groups on their own pivots.
        function include(index,offset=[0,0,0]){
            const node=doc.nodes[index];
            assert.ok(!node.matrix&&!node.rotation&&!node.scale);
            const origin=offset.map((v,i)=>v+(node.translation?.[i]??0));
            for(const p of doc.meshes[node.mesh]?.primitives??[]){
                const acc=doc.accessors[p.attributes.POSITION];
                for(const [i,axis] of bounds.entries())axis.push(acc.min[i]+origin[i],acc.max[i]+origin[i]);
            }
            for(const child of node.children??[])include(child,origin);
        }
        for(const root of doc.scenes[doc.scene??0].nodes)include(root);
        for(const [i,span] of [16,7,7.6+6.4*(lines-1)].entries()){
            close(Math.max(...bounds[i])-Math.min(...bounds[i]),span);
        }
    }
    for(const path of ['DemoClient.java','android/src/dev/w22ndc/client/MainActivity.java']){
        const source=await readFile(new URL('../'+path,import.meta.url),'utf8');
        for(const name of ['mount-plan.js','mount-hardware.js'])assert.ok(source.includes('"'+name+'"'),path);
    }
});

test('An armour kit follows the hull, with distinct locks and one cage at either detail level',()=>{
    for(const keys of [
        [...M,'gun-precision','ammo-ap','plate'],
        [...M,'manipulator','manipulator','plate','plate'],
        [...L,'gun-heavy','ammo-heavy','plate','plate','plate','plate'],
        ['hull-s','left-light','right-light','cpu','tool','plate-light'],
        ['hull-xs','jet','jet','locator','cpu','plate-light']
    ]){
        const plan=planMounts(keys);
        const installed=plan.filter(p=>p.key.startsWith('plate'));
        assert.ok(installed.every(p=>p.slot.startsWith('armour-lock-')));
        assert.equal(new Set(installed.map(p=>p.at.join(','))).size, installed.length);
        const cover=plan.flatMap(p=>p.fix??[]).filter(([type])=>type==='armour');
        assert.equal(cover.length,1);
        const [{x,hw,deck}]=cover.map(c=>c[1]);
        assert.equal(x, (keys[0]==='hull-xs'?envelopes[keys[0]][2]:envelopes[keys[0]][0])/2);
        for(const low of [false,true]){
            const mesh=new MechanicalMesh(low);
            mesh.fixture(cover[0]);
            assert.ok(mesh.min[0]<-x && mesh.max[0]>x,'fore and aft protection');
            assert.ok(mesh.min[2]<-hw && mesh.max[2]>hw,'both sides');
            assert.ok(mesh.min[1]>0 && mesh.max[1]>=deck,'ground and crown');
            assert.ok(mesh.points.every(Number.isFinite));
            assert.ok(mesh.indices.length/3<(low?5200:23000));
            for(let i=3;i<mesh.points.length;i+=9) {
                const n=Math.hypot(mesh.points[i],mesh.points[i+1],mesh.points[i+2]);
                assert.ok(n>.999 && n<1.001,'non-degenerate normals');
            }
        }
        const unprotected=planMounts(keys.filter(k=>!k.startsWith('plate')));
        assert.equal(unprotected.flatMap(p=>p.fix??[]).filter(([k])=>k==='armour').length,0);
    }
});
