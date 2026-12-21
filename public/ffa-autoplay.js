import { clearOfWorkshop, groundRoute } from './map-actions.js';
import { ffaRules } from './ffa-rules.js';

const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y);
const angle = (a,b) => Math.atan2(b.y-a.y,b.x-a.x);
const offset = (p,a,r) => ({x:p.x+Math.cos(a)*r,y:p.y+Math.sin(a)*r});
const stageCaches = {
    COLLECTOR:['starter'], SCOUT:['starter'],
    MEDIUM:['signal','drive','drive-control','medium','conveyor-components'],
    LARGE:['heavy-hull','heavy-drive','heavy-systems','heavy-gun','bridge-crane']
};
const empty = record => Object.values(record).every(value => value<=0);
const unitSizes = {COLLECTOR:Math.hypot(4,2)/2,MEDIUM:2.4,LARGE:4.2};
const tiers = ['SMALL','MEDIUM','LARGE'];

export async function playFfa(game) {
    const arena=()=>game.state().arena;
    const workshop=()=>arena()?.workshop;
    const actor=id=>arena()?.units.find(unit=>unit.id===id);
    const base=arena()?.base;
    if (!base || !workshop()?.tier) throw Error('Автопрохождение FFA требует сервер с улучшениями цеха.');
    const middle={x:arena().mapWidth/2,y:arena().mapHeight/2};
    if (arena().mapWidth!==ffaRules.arena.size || arena().mapHeight!==ffaRules.arena.size)
        throw Error('Неизвестная схема арены FFA.');
    const home=base.position, outward=angle(middle,home);
    const site=(depth,side,center=home,bearing=outward)=>{
        const point=offset(center,bearing, -depth);
        return offset(point,bearing+Math.PI/2,Math.cos(bearing)*Math.sin(bearing)<0?-side:side);
    };
    const clamps=p=>({x:Math.min(arena().mapWidth-6,Math.max(6,p.x)),y:Math.min(arena().mapHeight-6,Math.max(6,p.y)),...(p.z==null?{}:{z:p.z})});
    const alive=()=>game.state().phase==='RUNNING';
    const useful=(kind)=>workshop().stock.filter(item=>item.kind===kind && item.part.condition>=workshop().requiredPartCondition);
    const nextUpgrade=tier=>workshop().upgrades.find(upgrade=>upgrade.tier===tier);
    const caches=new Map(ffaRules.caches.filter(cache=>cache.zone==='local'||cache.zone==='center').map(cache=>[cache.id,{...cache,point:cache.zone==='center'?middle:site(cache.depth,cache.offset)}]));
    const knownPiles=new Map();
    const seats=(await game.slots()).filter(slot=>slot.occupied).map(slot=>slot.id);
    const enemySites=seats.map((team,index)=>{
        const turn=[0,.5,.25,.75][index];
        const bearing=-Math.PI*.75+Math.PI*2*turn;
        return {team,bearing,point:offset(middle,bearing,ffaRules.arena.spawnRadius)};
    }).filter(enemy=>enemy.team!==game.state().competitive.team);
    const terrain=[{point:home,bearing:outward},...enemySites].flatMap(sector=>
        [{point:sector.point,width:8,depth:8},...ffaRules.terrain.map(wall=>({
            point:site(wall.depth,wall.offset,sector.point,sector.bearing),width:wall.width,depth:wall.depthMeters
        }))]);

    async function command(id,type,params={}) {
        if (!alive()) return {outcome:'MATCH_ENDED'};
        if (id && !actor(id)) throw Error('Связь с юнитом '+id+' потеряна.');
        return game.command({type,...(id?{unitId:id}:{}),...params});
    }

    async function go(id,target) {
        return (await command(id,'GO',{target:clamps(target)})).outcome==='ARRIVED';
    }

    function obstacles(unit,goal,extra) {
        const padding=(unitSizes[unit.role]??.9)+(unit.tow?.length?2.2:.5);
        const area=workshop()?.layout?.reserved;
        const ownShop=area?.center??workshop()?.position;
        const boxes=[...terrain,...extra,...(ownShop?[{point:ownShop,width:area?.widthMeters??12,depth:area?.depthMeters??14}]:[]),
            ...game.state().objects.filter(o=>o.kind==='WALL'||o.kind==='CENTER'||o.kind==='WORKSHOP').map(o=>
            ({point:o.position,width:o.widthMeters,depth:o.depthMeters}))];
        for (const other of arena().units) {
            if (other.id===unit.id || (other.altitudeMeters??0)>3) continue;
            const diameter=2*(unitSizes[other.role]??.7);
            boxes.push({point:other.position,width:diameter,depth:diameter});
        }
        for (const w of workshop()?.reception?.parked??[]) {
            const diameter=Math.max(1,2*Math.sqrt(w.part.areaM2/Math.PI));
            boxes.push({point:w.position,width:diameter,depth:diameter});
        }
        for (const pile of game.state().piles) knownPiles.set(pile.id,pile);
        for (const pile of knownPiles.values()) {
            if (distance(pile.position,goal)<pile.radiusMeters+padding) continue;
            boxes.push({point:pile.position,width:pile.radiusMeters*2,depth:pile.radiusMeters*2});
        }
        return boxes.flatMap(({point,width,depth})=>{
            const halfX=width/2+padding,halfY=depth/2+padding;
            const encloses=p=>Math.abs(p.x-point.x)<halfX && Math.abs(p.y-point.y)<halfY;
            return encloses(unit.position)||encloses(goal)?[]:[{left:point.x-halfX,right:point.x+halfX,top:point.y-halfY,bottom:point.y+halfY}];
        });
    }

    async function ground(id,goal,canStop=()=>false) {
        const extra=[];
        for (let attempt=0;attempt<5 && alive();attempt++) {
            let unit=actor(id);
            if (!unit) break;
            if (canStop(unit.position)||distance(unit.position,goal)<.7) return true;
            let arrived=true;
            for (const step of groundRoute(unit.position,goal,obstacles(unit,goal,extra))) {
                if (await go(id,step)) continue;
                arrived=false;
                unit=actor(id);
                if (!unit) break;
                if (canStop(unit.position)) return true;
                const direction=angle(unit.position,step);
                const back=offset(unit.position,direction+Math.PI,unit.tow.length?5:3);
                await go(id,back);
                const room=6+attempt*4+(unit.tow.length?4:0);
                for (const side of [1,-1]) {
                    if (await go(id,offset(actor(id).position,direction+side*Math.PI/2,room))) break;
                }
                extra.push({point:offset(unit.position,direction,3),width:4+attempt,depth:4+attempt});
                break;
            }
            if (arrived) return true;
        }
        return false;
    }

    async function fly(id,point) {
        const flyer=actor(id);
        if (!flyer) return false;
        const z=Math.min(23,arena().maxAltitudeMeters);
        if ((flyer.altitudeMeters??0)<z-1 && !await go(id,{...flyer.position,z})) return false;
        return go(id,{...point,z});
    }

    function pickupAt(cache) {
        return game.state().piles.filter(p=>distance(p.position,cache.point)<=1.4)
            .sort((a,b)=>distance(a.position,cache.point)-distance(b.position,cache.point))[0];
    }

    async function approach(id,pile) {
        const approachFrom=angle(pile.position,actor(id).position);
        for (const turn of [0,1,-1,2,-2,3,-3,4]) {
            const near=offset(pile.position,approachFrom+turn*Math.PI/4,pile.radiusMeters+(unitSizes[actor(id).role]??1)+.8);
            const face=()=>command(id,'FACE_PILE',{pileId:pile.id});
            if (distance(actor(id).position,near)<3 && (await face()).outcome==='DONE') return true;
            if (await ground(id,near) && (await face()).outcome==='DONE') return true;
        }
        return false;
    }

    async function setAside(id,pile) {
        const towards=angle(actor(id).position,pile.position);
        for (const shift of [Math.PI/2,-Math.PI/2,Math.PI, Math.PI/4,-Math.PI/4]) {
            await command(id,'TURN',{headingRadians:towards+shift});
            const result=await command(id,'PUT_GROUND');
            if (result.outcome!=='DONE') continue;
            if (result.pileId!==pile.id) return true;
            await command(id,'FACE_PILE',{pileId:pile.id});
            if ((await command(id,'TAKE',{pileId:pile.id})).outcome!=='DONE') break;
        }
        return false;
    }

    async function unload(id) {
        if (!actor(id)?.cargo.length && !actor(id)?.tow.length) return;
        const {layout,position,exit}=arena().workshop;
        if(!position)throw Error('Не удалось получить координаты цеха.');
        const docks=(layout?.bays?.map(b=>b.position)??[position])
            .sort((a,b)=>distance(actor(id).position,a)-distance(actor(id).position,b));
        const radius=arena().deliveryRadiusMeters-.4;
        const within=p=>docks.some(dock=>distance(p,dock)<arena().deliveryRadiusMeters-.1);
        for(const dock of docks) {
            const incoming=angle(dock,actor(id).position);
            for (const turn of [0,.38,-.38,.8,-.8,1.3,-1.3,1.86,-1.86,2.4,-2.4,Math.PI]) {
                const pad=offset(dock,incoming+turn,radius);
                if(!clearOfWorkshop(pad,layout,(unitSizes[actor(id).role]??1)+.54)||exit && distance(pad,exit)<3)continue;
                if (!within(actor(id).position) && !await ground(id,pad,within)) continue;
                if ((await command(id,'UNLOAD')).outcome==='DONE') return;
            }
        }
        throw Error('Не удалось разгрузиться у цеха.');
    }

    async function findPile(id,cache) {
        let pile=pickupAt(cache);
        if (!pile) {
            const approach=angle(cache.point,home);
            await ground(id,offset(cache.point,approach,7));
            for (const clearance of [4,2.7,1.4,0]) {
                if (pickupAt(cache)) break;
                await go(id,offset(cache.point,approach,clearance));
            }
            pile=pickupAt(cache);
        }
        return pile;
    }

    async function attach(id,pile) {
        const unit=actor(id);
        const away=angle(pile.position,unit.position);
        for (const turn of [0,.62,-.62]) {
            if (await ground(id,offset(unit.position,away+turn,8))) break;
        }
        const position=actor(id).position;
        const [departure]=groundRoute(position,home,obstacles(actor(id),home,[]));
        const direction=angle(position,departure);
        for (const side of [0,.52,-.52,Math.PI/2,-Math.PI/2,Math.PI]) {
            const course=direction+side;
            await command(id,'TURN',{headingRadians:course});
            // TURN sets the actuator target. The measured chassis bearing can take seconds to settle.
            let stable=0;
            for(let i=0;i<130 && stable<4 && alive();i++) {
                const actual=actor(id)?.headingRadians;
                if(actual==null)break;
                const error=Math.abs(Math.atan2(Math.sin(actual-course),Math.cos(actual-course)));
                stable=error<.035?stable+1:0;
                await game.pause(100);
            }
            if(actor(id)?.headingRadians!=null && stable<4)continue;
            const result=await command(id,'HITCH');
            if (result.outcome==='DONE') return result;
        }
        return {outcome:'PLACEMENT_BLOCKED'};
    }

    async function salvage(id,cache,wanted) {
        for (let attempt=0;attempt<80 && alive() && !empty(wanted);attempt++) {
            const pile=await findPile(id,cache);
            if (!pile || !await approach(id,pile)) break;
            const inspected=await command(id,'INSPECT',{pileId:pile.id});
            if (inspected.outcome!=='DONE') break;
            const top=pickupAt(cache);
            if (!top?.inspectedTop) continue;
            const {inspectedKind:kind,inspectedTop:part}=top;
            const keep=(wanted[kind]??0)>0 && part.condition>=workshop().requiredPartCondition;
            if ((await command(id,'TAKE',{pileId:pile.id})).outcome!=='DONE') break;
            if (pile.count===1) knownPiles.delete(pile.id);
            if (keep) {
                const loaded=part.towOnly?await attach(id,pile):await command(id,'PUT_CARGO');
                if (loaded.outcome==='DONE') {
                    wanted[kind]--;
                    const chassis=actor(id);
                    if (chassis.tow.length || empty(wanted)) await unload(id);
                    continue;
                }
                if (loaded.outcome==='CARGO_FULL') {
                    await unload(id);
                    if ((await command(id,'PUT_CARGO')).outcome==='DONE') { wanted[kind]--; continue; }
                }
            }
            if (!await setAside(id,pile)) throw Error('Не удалось освободить захват сборщика.');
        }
        await unload(id);
    }

    function requirements(tier) {
        const recipe={...workshop().blueprints[tier].parts};
        if (tier==='COLLECTOR' && arena().units.filter(unit=>unit.role==='SCOUT').length<2) {
            for (const [kind,count] of Object.entries(workshop().blueprints.SCOUT.parts))
                recipe[kind]=(recipe[kind]??0)+count;
        }
        const needed=Object.fromEntries(Object.entries(recipe).map(([kind,count])=>[kind,Math.max(0,count-useful(kind).length)]));
        const upgrade=nextUpgrade(tier);
        if (upgrade && tiers.indexOf(workshop().tier)<tiers.indexOf(tier) && useful(upgrade.kind).length===0)
            needed[upgrade.kind]=1;
        return needed;
    }

    function jobsFor(tier,needed) {
        const remaining={...needed};
        return stageCaches[tier].flatMap(id=>{
            const cache=caches.get(id);
            const wanted={};
            for (const [kind,count] of Object.entries(cache.guaranteed)) {
                const amount=Math.min(remaining[kind]??0,count);
                if (amount>0) { wanted[kind]=amount; remaining[kind]-=amount; }
            }
            return empty(wanted)?[]:[{cache,wanted}];
        });
    }

    async function assemble(tier) {
        const missing=requirements(tier);
        if (tier==='LARGE' && useful('ammo-heavy').length<2) missing['ammo-heavy']=2-useful('ammo-heavy').length;
        const jobs=jobsFor(tier,missing);
        const haulers=arena().units.filter(unit=>unit.orders.includes('TAKE'));
        const scouts=arena().units.filter(unit=>unit.locator&&unit.altitudeMeters!=null);
        const small=haulers.filter(unit=>unit.role==='COLLECTOR').map(unit=>unit.id);
        const medium=haulers.find(unit=>unit.role==='MEDIUM')?.id;
        const crews=(small.length?small:[medium]).filter(Boolean).map(id=>({id,jobs:[],meters:0}));
        if (medium && small.length) crews.push({id:medium,jobs:[],meters:0});
        if (!crews.length) throw Error('Для добычи нужен доступный сборщик.');
        for (const job of jobs.sort((a,b)=>distance(home,b.cache.point)-distance(home,a.cache.point))) {
            const heavy=['bridge-crane','heavy-hull'].includes(job.cache.id);
            const crew=heavy?crews.find(crew=>crew.id===medium):crews.reduce((a,b)=>a.meters<=b.meters?a:b);
            if (!crew) throw Error('Для перевозки комплекта подъёмников и тяжёлого корпуса нужен Medium.');
            crew.jobs.push(job);
            crew.meters+=distance(home,job.cache.point)*(heavy?2.2:1);
        }
        game.progress('Автопрохождение FFA · '+workshop().blueprints[tier].name.toLowerCase());
        await Promise.all(crews.map(async (crew,index)=>{
            for (const {cache,wanted} of crew.jobs) {
                if (scouts[index]) await fly(scouts[index].id,cache.point);
                await salvage(crew.id,cache,wanted);
            }
        }));
        // Drivers can start their next haul as soon as the bed is clear.
        // Assembly alone waits for the remaining items to reach the shelves.
        const sources=new Set(crews.map(c=>c.id));
        const pending=w=>sources.has(w.owner.source);
        while(alive()){
            const yard=workshop().reception;
            if(!yard || !(yard.flights.some(pending) || yard.parked.some(pending)))break;
            if(empty(requirements(tier)) && (tier!=='LARGE'||useful('ammo-heavy').length>=2))break;
            await game.pause(166);
        }
        if (!alive()) return null;
        const recipe=Object.entries(workshop().blueprints[tier].parts);
        const outstanding=Object.entries(requirements(tier)).filter(([,count])=>count>0).map(([kind])=>kind);
        if (outstanding.length)
            throw Error('Не удалось доставить комплект '+workshop().blueprints[tier].name+' ('+outstanding.join(', ')+'). Можно продолжить вручную.');
        const ids=recipe.flatMap(([kind,count])=>useful(kind).slice(0,count).map(item=>item.part.id));
        const before=new Set(arena().units.map(unit=>unit.id));
        const result=await command(null,'ASSEMBLE',{partIds:ids});
        if (result.outcome==='MATCH_ENDED') return null;
        if (result.outcome!=='ASSEMBLED') throw Error('Цех: '+result.outcome);
        return arena().units.find(unit=>!before.has(unit.id) && unit.role===tier)?.id;
    }

    if (arena().units.filter(unit=>unit.role==='COLLECTOR').length<2) await assemble('COLLECTOR');
    if (alive() && arena().units.filter(unit=>unit.role==='SCOUT').length<2) await assemble('SCOUT');
    if (alive() && !arena().units.some(unit=>unit.role==='MEDIUM'||unit.role==='LARGE')) await assemble('MEDIUM');
    let tank=arena()?.units.find(unit=>unit.role==='LARGE')?.id;
    if (alive() && !tank) tank=await assemble('LARGE');
    if (!tank || !alive()) return;

    const scouts=arena().units.filter(unit=>unit.locator && unit.altitudeMeters!==null).map(unit=>unit.id);
    const [scout,relay]=scouts;
    if (!scout) throw Error('Для атаки нужен действующий летающий локатор.');
    const support=enemySites.length>1 ? arena().units.find(unit=>unit.role==='MEDIUM')?.id : null;
    const rearm=async ()=>{
        const reserve='ammo-heavy';
        if (!useful(reserve).length) {
            const carrier=arena().units.find(unit=>unit.orders.includes('TAKE'))?.id;
            if (!carrier) throw Error('Некому привезти боезапас.');
            for (const id of ['heavy-gun','central']) {
                await salvage(carrier,caches.get(id),{[reserve]:1});
                if (useful(reserve).length) break;
            }
        }
        if (!useful(reserve).length || !await ground(tank,site(8,-1)) ||
            (await command(tank,'REARM')).outcome!=='REARMED') throw Error('Не удалось пополнить боезапас танка.');
    };
    for (const enemy of enemySites.sort((a,b)=>distance(home,a.point)-distance(home,b.point))) {
        if (!alive()) break;
        if (game.state().competitive.eliminated?.includes(enemy.team)) continue;
        const direction=angle(home,enemy.point), range=ffaRules.weapons.HEAVY.range;
        if (distance(home,enemy.point)>base.radioRadius-25) {
            for (const id of [scout,tank,support].filter(Boolean)) {
                const position=actor(id)?.position;
                if (!position || distance(position,home)<base.radioRadius-50) continue;
                const safe=offset(home,angle(home,position),base.radioRadius*.84);
                if (!(id===scout?await fly(id,safe):await ground(id,safe))) throw Error('Не удалось вернуть юнит в зону связи центра.');
            }
            if (!relay || !await fly(relay,offset(home,direction,base.radioRadius*.67))) throw Error('Не удалось развернуть ретранслятор.');
        }
        const bearing=angle(enemy.point,home);
        const targetId='base:'+enemy.team;
        game.progress('Автопрохождение FFA · разведка и атака центра '+enemy.team);
        let supportShots=0;
        for (let attempt=0;attempt<3 && alive();attempt++) {
            const heading=bearing+[0,.42,-.42][attempt];
            await fly(scout,offset(enemy.point,heading,ffaRules.arena.sight*.6));
            if (!game.state().contacts.some(contact=>contact.id===targetId)) continue;
            const position=offset(enemy.point,heading,range*.77);
            if (!await ground(tank,position)) continue;
            if (support && (actor(support)?.rounds??0)>0 && supportShots<5) {
                const weapon=ffaRules.weapons.MEDIUM;
                const supportingPosition=offset(enemy.point,heading+.3,weapon.range*.84);
                if (await ground(support,supportingPosition)) {
                    while (supportShots<5 && (actor(support)?.rounds??0)>0 && alive()) {
                        const {outcome}=await command(support,'FIRE',{targetUnitId:targetId});
                        if (outcome!=='HIT') break;
                        supportShots++;
                        await game.pause((weapon.cycleSeconds+.15)*1000);
                    }
                }
            }
            let positionBlocked=false;
            while (alive() && game.state().contacts.some(contact=>contact.id===targetId)) {
                if (!actor(tank)?.rounds) { await rearm(); if (!await ground(tank,position)) break; }
                const {outcome}=await command(tank,'FIRE',{targetUnitId:targetId});
                if (outcome==='CENTER_DESTROYED' || outcome==='MATCH_ENDED') break;
                if (outcome==='HIT' || outcome==='RELOADING') {
                    await game.pause((ffaRules.weapons.HEAVY.cycleSeconds+.15)*1000);
                    continue;
                }
                positionBlocked=true;
                break;
            }
            if (!positionBlocked) break;
        }
    }
    if (alive() && game.state().competitive.winner) await game.pause(3000);
    if (alive() && !game.state().competitive.winner) throw Error('Остались действующие центры. Можно продолжить матч вручную.');
}
