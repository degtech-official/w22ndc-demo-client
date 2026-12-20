// Input: indexed GLBs from w22ndc-site/tools/studio/collector.cpp (5099a13).
// The WASM simplifier is the C++ meshoptimizer build. It is not shipped with the client.
import {createRequire} from "node:module";
import {join,resolve} from "node:path";
import {readFileSync,writeFileSync,mkdirSync} from "node:fs";
import {worldNames} from "../../public/model-layout.js";
import {partNames} from "../../public/world-models.js";
import {machined,moduleModel} from "./ffa-parts.mjs";
const require=createRequire(import.meta.url);
const {MeshoptSimplifier:opt}=require(process.env.MESHOPT_DIR?resolve(process.env.MESHOPT_DIR):"meshoptimizer");
await opt.ready;
const src=resolve(process.argv[2]||"masters"),out=resolve(process.argv[3]||join(import.meta.dirname,"../../public/models"));
const white=[1,1,1,1],zero=[0,0,0];
const bounds=()=>({lo:[Infinity,Infinity,Infinity],hi:[-Infinity,-Infinity,-Infinity]});
function include(b,p){
    for(let i=0;i<3;i++){b.lo[i]=Math.min(b.lo[i],p[i]);b.hi[i]=Math.max(b.hi[i],p[i])}
}
const add=(a,b)=>a.map((v,i)=>v+b[i]);
const span=b=>b.hi.map((v,i)=>v-b.lo[i]);
function read(id){
    const data=readFileSync(join(src,id+".glb")),n=data.readUInt32LE(12);
    const doc=JSON.parse(data.toString("utf8",20,n+20));
    const offset=i=>{
        const a=doc.accessors[i],v=doc.bufferViews[a.bufferView];
        return data.byteOffset+n+28+(v.byteOffset||0)+(a.byteOffset||0);
    };
    const limits=bounds(), surfaces=[];
    // Keep every arm joint and its pivot. Weld the static display groups into
    // a small set of render batches. Fittings use the shared socket plan.
    const articulated=id==="manipulator";
    const nodes=doc.nodes.slice(0,articulated?undefined:1).map(node=>{
        const {mesh,children,...rest}=node;
        if(articulated&&children)rest.children=children;
        return rest;
    });
    // Only the moving groups survive batching. One crane, one hoist, one
    // conveyor carriage and one roof, even in a five-line workshop.
    const works=id.startsWith("workshop");
    function walk(nodeIndex,parent,parentIndex=0){
        const node=doc.nodes[nodeIndex],at=add(parent,node.translation||zero);
        let moving=0;
        if(works&&["Gantry","Hoist","Transfer","Payload","Roof"].includes(node.name)){
            const {mesh,children,...rest}=node;
            moving=nodes.push(rest)-1;
            (nodes[parentIndex].children??=[]).push(moving);
        }
        if(node.rotation||node.scale)throw Error("Non-translation transform in "+id);
        for(const p of doc.meshes[node.mesh]?.primitives||[]){
            const a=p.attributes.POSITION,ind=doc.accessors[p.indices];
            if(doc.bufferViews[doc.accessors[a].bufferView].byteStride!==24||offset(p.attributes.NORMAL)!==offset(a)+12)throw Error(id);
            const vertices=new Float32Array(data.buffer,offset(a),doc.accessors[a].count*6);
            const ArrayType=ind.componentType===5123?Uint16Array:Uint32Array;
            const indices=new Uint32Array(new ArrayType(data.buffer,offset(p.indices),ind.count));
            const positions=new Float32Array(vertices.length/2),normals=new Float32Array(positions.length);
            for(let i=0;i<positions.length;i+=3){
                const pt=add(at,vertices.subarray(i*2,i*2+3));
                positions.set(pt,i);include(limits,pt);
                normals.set(vertices.subarray(i*2+3,i*2+6),i);
            }
            const gimbal=id==="training-gun" && (node.name==="Gimbal" || node.name==="Optic");
            surfaces.push({index:articulated?nodeIndex:gimbal?1:moving,origin:articulated||moving?at:zero,
                positions,normals,indices,mat:doc.materials[p.material]});
        }
        for(const child of node.children||[])walk(child,at,moving);
    }
    walk(0,zero);
    if(id==="training-gun"){
        nodes[0].children=[1];
        nodes.push({name:"Elevation"});
    }
    return {nodes,limits,surfaces};
}
// Collapse the position topology, not the disconnected per-face shading
// vertices. Reattach the original normal closest to each surviving face.
function welded(positions,indices,normals){
    const same=new Map(),sets=new Map(),represent=new Uint32Array(positions.length/3);
    for(let i=0;i<represent.length;i++){
        const key=positions[i*3]+","+positions[i*3+1]+","+positions[i*3+2];
        if(!same.has(key))same.set(key,i);
        const j=represent[i]=same.get(key);
        if(i!==j){
            if(!sets.has(j))sets.set(j,[j]);
            sets.get(j).push(i);
        }
    }
    function split(tri){
        for(let i=0;i<tri.length;i+=3){
            const a=tri[i]*3,b=tri[i+1]*3,c=tri[i+2]*3,p=positions;
            const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2],u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
            const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
            for(let k=i;k<i+3;k++){
                const candidates=sets.get(tri[k]);if(!candidates)continue;
                let best=-Infinity;
                for(const j of candidates){
                    const d=nx*normals[j*3]+ny*normals[j*3+1]+nz*normals[j*3+2];
                    if(d>best){best=d;tri[k]=j}
                }
            }
        }
        return tri;
    }
    return {source:indices.map(i=>represent[i]),split};
}
function simplify(surface,length,far,world,id,limits){
    const {indices,positions,normals,mat}=surface;
    const accent=mat.name==="TEAM_LIGHT"||mat.emissiveFactor?.some(v=>v>0);
    const scale=opt.getScale(positions,3);
    const joint=id==="manipulator";
    const hall=id.startsWith("workshop");
    const local=joint?Math.min(length,scale*2):hall?Math.min(length,16):length;
    // Keep the 5.7 m gates open even on the widest deck.
    const error=local*(far?(hall?.015:.023):.007)*(accent?.55:1);
    const {source,split}=welded(positions,indices,normals);
    const tracks=/^(left|right)-/.test(id);
    const ratio=far?(world?.016:.024):tracks?.092:hall?.079:world?.105:.14;
    const count=Math.max(far?8:16,Math.floor(indices.length/3*ratio))*3;
    if(source.length<=count)return indices;
    const prune=local*(far?.019:.005)*(accent?.24:1);
    // Do not lose the corner eyes, apron lights or the last loose wheel.
    // Pin one representative at each extreme, without locking a whole flat deck.
    if(["hull-l","pad","pile-2"].includes(id)){
        const locks=new Uint8Array(positions.length/3),found=new Set();
        for(const i of source)for(let k=0;k<3;k++){
            const v=positions[i*3+k];
            if(id==="hull-l"&&k===1&&v>limits.hi[1]-length*.005){locks[i]=1;found.add(4)}
            const key=Math.abs(v-limits.lo[k])<length*1e-6?k:Math.abs(v-limits.hi[k])<length*1e-6?k+3:-1;
            if(key>=0&&!found.has(key)){locks[i]=1;found.add(key)}
        }
        if(found.size){
            // Compact explicitly so the lock array uses the same indices as
            // the welded surface, even on simplifiers with sparse remapping.
            const ids=Uint32Array.from(new Set(source)),lookup=new Uint32Array(locks.length);
            const compact=new Float32Array(ids.length*3),flags=new Uint8Array(ids.length);
            ids.forEach((v,i)=>{
                lookup[v]=i;flags[i]=locks[v];compact.set(positions.subarray(3*v,3*v+3),3*i);
            });
            const result=opt.simplifyWithAttributes(source.map(i=>lookup[i]),compact,3,
                compact,3,[0,0,0],flags,count,error,["ErrorAbsolute"])[0];
            return split(result.map(i=>ids[i]));
        }
    }
    const base=opt.simplifyPrune(source,positions,3,prune/Math.max(1e-8,scale));
    if(base.length<=count)return split(base);
    return split(opt.simplify(base,positions,3,count,error,
        joint||id==="hull-l"||id==="pad"?["Sparse","ErrorAbsolute"]:["Sparse","ErrorAbsolute","Prune"])[0]);
}
function remesh(master,id,far,world){
    const {limits,surfaces}=master,actual=bounds(),len=Math.max(...span(limits));
    const nodes=structuredClone(master.nodes),batches=new Map(),finishes=new Map();
    for(const surface of surfaces){
        const {index,origin,mat,positions,normals}=surface;
        const indices=simplify(surface,len,far,world,id,limits);
        if(!indices.length)continue;
        // The stencil on the moving pallet uses vertex colour. Keep a
        // separate emissive batch only for lamps on the building itself.
        const team=mat.name==="TEAM_LIGHT";
        const glow=nodes[index]?.name!=="Payload"&&mat.emissiveFactor?.some(v=>v>0);
        const p=mat.pbrMetallicRoughness,accent=team||glow;
        const name=accent?mat.name:id==="training-gun" && index===1 && !far?"Alloy":far?"Body":p.metallicFactor>.55?"Alloy":p.roughnessFactor>.6?"Matte":"Coating";
        if(!finishes.has(name)){
            const material=accent?structuredClone(mat):{name,pbrMetallicRoughness:{baseColorFactor:white,
                metallicFactor:name==="Alloy"?.54:name==="Matte"?.09:.27,
                roughnessFactor:name==="Alloy"?.36:name==="Matte"?.76:.44}};
            finishes.set(name,{id:finishes.size,material});
        }
        const color=accent?white:p.baseColorFactor;
        const material=finishes.get(name).id,key=index+":"+material;
        if(!batches.has(key))batches.set(key,{index,origin,material,verts:[],tri:[]});
        const batch=batches.get(key),remap=new Uint32Array(positions.length/3),planes=new Map();
        for(let t=0;t<indices.length;t+=3){
            // After a bevel collapses a corner may only have a bevel normal.
            // Keep smooth curves, but split the new planar face at hard breaks.
            const a=indices[t]*3,b=indices[t+1]*3,c=indices[t+2]*3,p=positions;
            const x=p[b]-p[a],y=p[b+1]-p[a+1],z=p[b+2]-p[a+2];
            const u=p[c]-p[a],v=p[c+1]-p[a+1],w=p[c+2]-p[a+2];
            const nx=y*w-z*v,ny=z*u-x*w,nz=x*v-y*u;
            const mag=Math.hypot(nx,ny,nz);
            if(!mag)continue;
            const flat=mag>len*len*(far?.0008:.00009) &&
                [a,b,c].some(j=>nx*normals[j]+ny*normals[j+1]+nz*normals[j+2]<.84*mag);
            const face=flat?[nx/mag,ny/mag,nz/mag]:null;
            const faceKey=flat?face.map(v=>Math.round(v*127)).join(","):"";
            for(let k=t;k<t+3;k++){
                const i=indices[k];
                if(flat||!remap[i]){
                    const pos=p.subarray(3*i,3*i+3);include(actual,pos);
                    if(flat){
                        const key=i+":"+faceKey;
                        if(!planes.has(key))planes.set(key,batch.verts.push({pos,normal:face,color})-1);
                        batch.tri.push(planes.get(key));continue;
                    }
                    remap[i]=batch.verts.push({pos,normal:normals.subarray(3*i,3*i+3),color});
                }
                batch.tri.push(remap[i]-1);
            }
        }
    }
    const modelSpan=span(limits),newSpan=span(actual),scale=modelSpan.map((v,i)=>v/newSpan[i]);
    if(scale.some(v=>!Number.isFinite(v)||v>1.1))throw Error("Lost silhouette: "+id+" "+scale);
    const doc={asset:{version:"2.0",generator:"W22NDC C++ Studio / meshoptimizer 0.25"},
        extensionsUsed:["KHR_mesh_quantization"],extensionsRequired:["KHR_mesh_quantization"],
        scene:0,scenes:[{nodes:[0]}],nodes,meshes:[],materials:[...finishes.values()].map(f=>f.material),
        accessors:[],bufferViews:[],buffers:[{byteLength:0}]};
    const parts=[];
    function append(data,target,stride){
        const byteOffset=doc.buffers[0].byteLength;
        const i=doc.bufferViews.push({buffer:0,byteOffset,byteLength:data.length,target,byteStride:stride})-1;
        const pad=Buffer.alloc((4-data.length%4)%4);parts.push(data,pad);doc.buffers[0].byteLength+=data.length+pad.length;
        return i;
    }
    let tris=0;
    for(const {index,origin,material,verts,tri} of batches.values()){
        const b=bounds(),buffer=Buffer.alloc(verts.length*20);
        for(let i=0;i<verts.length;i++){
            const {pos,normal,color}=verts[i],v=i*20;
            // Keep the server envelope identical at each distance and both sides of a mirrored belt.
            const point=scale.map((s,k)=>Math.fround((pos[k]-actual.lo[k])*s+limits.lo[k]-origin[k]));
            include(b,point);
            const n=scale.map((s,k)=>normal[k]/s),mag=Math.hypot(...n);
            for(let k=0;k<3;k++){
                buffer.writeFloatLE(point[k],v+4*k);
                buffer.writeInt8(Math.round(n[k]/mag*127),v+12+k);
                buffer[v+16+k]=Math.round(color[k]*255);
            }
        }
        const vertex=append(buffer,34962,20),small=verts.length<65536;
        const elements=small?new Uint16Array(tri):new Uint32Array(tri);
        const indices=append(Buffer.from(elements.buffer),34963);
        const attr={bufferView:vertex,type:"VEC3",count:verts.length};
        const start=doc.accessors.length;
        doc.accessors.push({...attr,componentType:5126,min:b.lo,max:b.hi},
            {...attr,byteOffset:12,componentType:5120,normalized:true},
            {...attr,byteOffset:16,componentType:5121,normalized:true},
            {bufferView:indices,componentType:small?5123:5125,type:"SCALAR",count:tri.length});
        const node=nodes[index];
        node.mesh??=doc.meshes.push({name:node.name,primitives:[]})-1;
        doc.meshes[node.mesh].primitives.push({attributes:{POSITION:start,NORMAL:start+1,COLOR_0:start+2},indices:start+3,material});
        tris+=tri.length/3;
    }
    const json=Buffer.from(JSON.stringify(doc)),pad=Buffer.alloc((4-json.length%4)%4,32),n=json.length+pad.length;
    const length=doc.buffers[0].byteLength;
    const header=Buffer.alloc(20),bin=Buffer.alloc(8);
    [0x46546c67,2,28+n+length,n,0x4e4f534a].forEach((v,i)=>header.writeUInt32LE(v,4*i));
    bin.writeUInt32LE(length);bin.writeUInt32LE(0x004e4942,4);
    return {data:Buffer.concat([header,json,pad,bin,...parts]),tris,calls:batches.size};
}
for(const dir of ["world","game","distant"])mkdirSync(join(out,dir),{recursive:true});
// The art library also ships a standalone radio. Valid in-game orders
// use WaveSpeedlink, so the legacy part has no corresponding field type.
for(const id of [...Object.keys(partNames),"radio",...Object.keys(worldNames)]){
    if(process.argv.length>4&&!process.argv.slice(4).includes(id))continue;
    const world=Object.hasOwn(worldNames,id),master=machined.includes(id)?null:read(id);
    const row=[id];
    for(const far of [false,true]){
        const {data,tris,calls}=master?remesh(master,id,far,world):moduleModel(id,far);
        writeFileSync(join(out,world?"world":far?"distant":"game",id+(world&&far?"-far":"")+".glb"),data);
        row.push(tris,calls);
    }
    console.log(...row);
}
