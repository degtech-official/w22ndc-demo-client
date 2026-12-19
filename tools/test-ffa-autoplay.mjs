import assert from 'node:assert/strict';
import { playFfa } from '../public/ffa-autoplay.js';
import { ffaRules } from '../public/ffa-rules.js';

const teams=['BLUE','RED','GREEN','AMBER'];
const distances=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y);
const size=ffaRules.arena.size;
const heading=-Math.PI*.75;
const at=({x,y},angle,r)=>({x:x+Math.cos(angle)*r,y:y+Math.sin(angle)*r});
const house=at({x:size/2,y:size/2},heading,ffaRules.arena.spawnRadius);
const blueprints={
    COLLECTOR:{'hull-s':1,'motor-light':1,'left-light':1,'right-light':1,cell:1,cpu:1,wave:1,manipulator:2},
    SCOUT:{'hull-xs':1,jet:1,cell:1,cpu:1,wave:1,locator:1},
    MEDIUM:{'hull-m':1,'motor-heavy':2,'left-medium':1,'right-medium':1,'traction-cell':1,
        cpu:1,wave:1,locator:1,'gun-medium':1,'ammo-medium':1,manipulator:2},
    LARGE:{'hull-l':1,'motor-heavy':8,'left-large':2,'right-large':2,'traction-cell':2,
        cpu:1,wave:1,locator:1,'gun-heavy':1,'ammo-heavy':1}
};
const tow=new Set(['hull-xs','hull-s','hull-m','hull-l','gun-heavy','bridge-crane','conveyor-components']);
const pileReach=unit=>unit.role==='MEDIUM'?7.1:5.4;

for (const seatCount of [2,3,4]) {
    let serial=0;
    const newPart=kind=>({id:'piece-'+(++serial),kind,condition:96,towOnly:tow.has(kind)});
    const groundPosition={x:house.x-19.5,y:house.y-17.5};
    const stock=[];
    const upgrades=[{kind:'conveyor-components',tier:'MEDIUM'},{kind:'bridge-crane',tier:'LARGE'}];
    const units=[], contacts=[], eliminated=[], actions=[];
    const workshop={stock,position:groundPosition,exit:{x:groundPosition.x-10.5,y:groundPosition.y},tier:'SMALL',upgrades,requiredPartCondition:75,
        blueprints:Object.fromEntries(Object.entries(blueprints).map(([name,parts])=>[name,{name,parts}]))};
    workshop.layout={bays:[{line:1,position:groundPosition,exit:workshop.exit}],
        reserved:{center:{x:groundPosition.x,y:groundPosition.y+12.8},widthMeters:16,depthMeters:33.2}};
    function unit(role) {
        const locator=role==='SCOUT'||role==='MEDIUM';
        const drone={id:role+'-'+(++serial),role,locator,altitudeMeters:role==='SCOUT'?0:null,position:workshop.exit,
            orders:['GO',...(role==='COLLECTOR'||role==='MEDIUM'?['TAKE']:[])],cargo:[],tow:[],
            rounds:role==='LARGE'?8:role==='MEDIUM'?10:null};
        units.push(drone);
    }
    unit('SCOUT'); unit('COLLECTOR');
    let phase='RUNNING';
    const damage={};
    const caches=ffaRules.caches.filter(c=>c.zone==='local'||c.zone==='center').map((cache,index)=>{
        const position=cache.zone==='center'?{x:size/2,y:size/2}:at(at(house,heading,-cache.depth),heading+Math.PI/2,cache.offset);
        const parts=Object.entries(cache.guaranteed).flatMap(([kind,count])=>Array.from({length:count},()=>newPart(kind)));
        const mixed=parts.filter((_,index)=>index%2).concat(parts.filter((_,index)=>index%2===0).reverse());
        return {id:index+1,position,radiusMeters:2.2,parts:[newPart('irrelevant'),...mixed],inspected:false};
    });
    const places=teams.slice(0,seatCount).map((team,index)=>({id:'base:'+team,position:at({x:size/2,y:size/2},
        heading+Math.PI*2*([0,.5,.25,.75][index]),ffaRules.arena.spawnRadius)})).slice(1);
    function state() {
        const piles=caches.filter(pile=>pile.parts.length && units.some(u=>distances(u.position,pile.position)<=
            (u.altitudeMeters==null?pileReach(u):ffaRules.arena.sight)));
        return {phase,competitive:{team:'BLUE',eliminated},arena:{base:{position:house,radioRadius:340},mapWidth:size,mapHeight:size,
            deliveryRadiusMeters:15,maxAltitudeMeters:24,units,workshop},contacts,objects:[],
            piles:piles.map(pile=>({...pile,inspectedTop:pile.inspected?pile.parts[0]:null,
                inspectedKind:pile.inspected?pile.parts[0].kind:null}))};
    }
    function command({type,unitId,target,pileId,targetUnitId,partIds}) {
        const drone=units.find(unit=>unit.id===unitId);
        const pile=caches.find(pile=>pile.id===pileId);
        actions.push(type);
        let outcome='DONE';
        switch (type) {
            case 'GO':
                drone.position=target;
                if (drone.altitudeMeters!=null) {
                    drone.altitudeMeters=target.z??drone.altitudeMeters;
                    for (const point of places) if (!eliminated.includes(point.id.slice(5)) &&
                        distances(point.position,target)<ffaRules.arena.sight && !contacts.some(item=>item.id===point.id)) contacts.push(point);
                }
                outcome='ARRIVED';
                break;
            case 'FACE_PILE':
                assert.ok(pile);
                if (distances(pile.position,drone.position)>pileReach(drone)) outcome='TOO_FAR';
                break;
            case 'INSPECT': pile.inspected=true; break;
            case 'TAKE': drone.heldPart=pile.parts.shift(); pile.inspected=false; break;
            case 'PUT_GROUND': drone.heldPart=null; break;
            case 'TURN':break;
            case 'HITCH':
            case 'PUT_CARGO':
                assert.equal(type==='HITCH',drone.heldPart.towOnly);
                (type==='HITCH'?drone.tow:drone.cargo).push(drone.heldPart);
                drone.heldPart=null;
                break;
            case 'UNLOAD':
                assert.ok(distances(drone.position,workshop.position)<=15);
                for (const part of drone.cargo.splice(0).concat(drone.tow.splice(0))) {
                    const upgrade=upgrades.find(upgrade=>upgrade.kind===part.kind);
                    if (upgrade) {
                        assert.equal(workshop.tier,upgrade.tier==='MEDIUM'?'SMALL':'MEDIUM');
                        workshop.tier=upgrade.tier;
                    } else stock.push({kind:part.kind,part});
                }
                break;
            case 'ASSEMBLE': {
                const consumed={};
                for (const id of partIds) {
                    const index=stock.findIndex(entry=>entry.part.id===id);
                    assert.ok(index>=0);
                    const [{kind}]=stock.splice(index,1);
                    consumed[kind]=(consumed[kind]??0)+1;
                }
                const [role]=Object.entries(blueprints).find(([,recipe])=>
                    Object.keys(recipe).length===Object.keys(consumed).length &&
                    Object.entries(recipe).every(([kind,count])=>count===consumed[kind]));
                if (role==='MEDIUM'||role==='LARGE') assert.equal(workshop.tier,role);
                unit(role);
                outcome='ASSEMBLED';
                break;
            }
            case 'FIRE': {
                assert.ok(drone.rounds>0);
                assert.ok(contacts.some(item=>item.id===targetUnitId));
                drone.rounds--;
                damage[targetUnitId]=(damage[targetUnitId]??0)+(drone.role==='LARGE'?110:42);
                outcome='HIT';
                if (damage[targetUnitId]>=640) {
                    eliminated.push(targetUnitId.slice(5));
                    contacts.splice(contacts.findIndex(item=>item.id===targetUnitId),1);
                    outcome='CENTER_DESTROYED';
                    if (eliminated.length===seatCount-1) phase='SUCCEEDED';
                }
                break;
            }
            case 'REARM': {
                assert.ok(distances(drone.position,house)<12);
                const index=stock.findIndex(entry=>entry.kind==='ammo-heavy');
                assert.ok(index>=0);
                stock.splice(index,1);
                drone.rounds=8;
                outcome='REARMED';
                break;
            }
            default: assert.fail(type);
        }
        return {outcome};
    }
    await playFfa({state,command,slots:async()=>teams.map((id,index)=>({id,occupied:index<seatCount})),pause(){},progress(){}});
    assert.equal(phase,'SUCCEEDED');
    assert.equal(workshop.tier,'LARGE');
    assert.equal(actions.filter(type=>type==='FIRE').length,seatCount===2?6:seatCount===3?18:24);
    assert.equal(actions.filter(type=>type==='REARM').length,seatCount===4?1:0);
    console.log('FFA',seatCount,'slots: from starter salvage to final center, including workshop upgrades and ammunition reloads');
}
