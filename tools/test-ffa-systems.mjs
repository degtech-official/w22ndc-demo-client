import assert from 'node:assert/strict';
import test from 'node:test';
import {projectLocatorView} from '../public/locator-view.js';
import {orderFrame} from '../public/speedlink.js';
import {ffaRules} from '../public/ffa-rules.js';
import {partNames,partKey} from '../public/world-models.js';
import {checkAssembly,assemblyAbilities} from '../public/field-panel.js';
import {systemRows,lostWithout,pileAccess,patchQuote,pickMagazine,partActionAvailable,supplyMagazines} from '../public/ffa-production.js';

test('a compact observation preserves the full inventory when the roster sorts before a partial view',()=>{
    const summary={mode:'ffa',phase:'RUNNING',team:'BLUE',objectives:[{id:'ffa'}]};
    const first={tick:59,locator:{id:'base'},objects:[{id:'unit:red-drone-2'}],
        arena:{workshop:{stock:[]},systems:{time:59},units:[{id:'red-drone-2'}],
            contacts:[],piles:[{id:1}]}};
    const second={tick:59,locator:{id:'blue-scout'},objects:[{id:'unit:blue-drone-4'}],
        arena:{units:[],contacts:[{id:'unit:blue-drone-4',team:'BLUE'}],piles:[{id:2}]}};
    const map=projectLocatorView(summary,[second,first]);
    assert.deepEqual(map.arena,first.arena);
    assert.deepEqual(map.piles,[{id:1},{id:2}]);
    assert.deepEqual(map.opponents.map(m=>m.id),['unit:blue-drone-4']);
    assert.equal(projectLocatorView(summary,[]).arena,null);
});

test('direct supply selects a carried serial without requiring arms or cargo space on the shooter',()=>{
    const fresh={type:'MEDIUM_AMMO',id:'ammo-medium-blue-23',condition:95};
    const ap={...fresh,id:'ammo-ap-blue-1',condition:75};
    const carrier={orders:['HANDOFF','REARM'],rounds:null,cargo:[fresh,ap,
        {...fresh,id:'ammo-medium-worn',condition:74},{...fresh,id:'ammo-light-10',type:'LIGHT_AMMO'}]};
    const ally={rounds:0,model:{parts:['ammo-medium','gun-medium']},orders:['REARM','FIRE']};
    assert.ok(partActionAvailable(carrier,'REARM_ALLY'));
    assert.ok(!partActionAvailable(carrier,'REARM_ID'));
    assert.ok(!partActionAvailable(carrier,'REARM'));
    assert.ok(!partActionAvailable(ally,'REARM_ALLY'));
    assert.ok(partActionAvailable(ally,'REARM_ID'));
    assert.ok(partActionAvailable({orders:{available:['SALVO','REARM']}},'REARM_ID'));
    assert.deepEqual(supplyMagazines(carrier,ally,75),[fresh,ap]);
    assert.deepEqual(supplyMagazines(carrier,{rounds:0},75,{installedParts:[ap]}),[fresh,ap]);
    assert.deepEqual(supplyMagazines(carrier,{...ally,rounds:1},75),[]);
    assert.deepEqual(supplyMagazines(carrier,{...ally,rounds:5},75,{installedParts:[{...fresh,condition:0}]}),[fresh,ap]);
    assert.deepEqual(supplyMagazines(carrier,{...ally,rounds:5},75,{installedParts:[{...fresh,condition:1}]}),[]);
    assert.deepEqual(supplyMagazines(carrier,{rounds:null},75),[]);
    assert.deepEqual(supplyMagazines({...carrier,cargo:[]},ally,75),[]);
    assert.throws(()=>orderFrame(1,'loader',{type:'REARM',targetUnitId:'tank'}));
});

test('same IDs, stock, known module families and units on the wire',()=>{
    const order=(code,body,args,who='blue-drone-3')=>assert.deepEqual(orderFrame(7,who,body),[32,7,who,code,args]);
    order(8,{type:'TAKE',pileId:93,partIds:['yard-51-cpu-48']},[93,'yard-51-cpu-48']);
    order(20,{type:'LOAD_ID',partIds:['cpu-4']},['cpu-4']);
    order(21,{type:'LOAD_RAW',metal:19,electronics:0},[19,0]);
    order(22,{type:'HANDOFF',targetUnitId:'b',partIds:['cpu-4']},['b','cpu-4']);
    order(23,{type:'PASS_RAW',targetUnitId:'a',metal:34,electronics:2},['a',34,2]);
    order(24,{type:'PATCH',targetUnitId:'b',points:6},['b',6]);
    order(24,{type:'PATCH',targetUnitId:'b'},['b']);
    order(24,{type:'PATCH',targetUnitId:'b',targetPartId:'cpu-x'},['b',null,null,'cpu-x']);
    order(24,{type:'PATCH',targetUnitId:'b',targetPartId:'cpu-x',points:4,partIds:['spare']},['b',4,'spare','cpu-x']);
    order(24,{type:'PATCH',targetUnitId:'b',partIds:['arm-6']},['b',null,'arm-6']);
    order(24,{type:'PATCH',targetUnitId:'b',points:4,partIds:['left-2']},['b',4,'left-2']);
    order(15,{type:'FIRE',targetUnitId:'unit:r',partIds:['R-wave-8']},['unit:r','R-wave-8']);
    order(17,{type:'REARM'},[]);
    order(17,{type:'REARM',partIds:['ammo-ap-8']},['ammo-ap-8']);
    order(17,{type:'REARM',targetUnitId:'ally',partIds:['mag']},['ally','mag']);
    order(39,{type:'REFIT',targetUnitId:'b',targetPartId:'old',partIds:['spare']},['b','old','spare']);
    order(39,{type:'REFIT',targetUnitId:'b',partIds:['spare']},['b',null,'spare']);
    order(39,{type:'REFIT',targetUnitId:'b',targetPartId:'old'},['b','old',null]);
    order(25,{type:'SWAP_CPU',targetUnitId:'unit:r'},['unit:r']);
    order(40,{type:'BOARD_SWAP',targetUnitId:'unit:r'},['unit:r']);
    order(26,{type:'FLARE'},[]);order(27,{type:'SERVICE'},[]);
    order(27,{type:'SERVICE',partIds:['d1']},['d1']);
    order(28,{type:'TOUCH',targetUnitId:'unit:r'},['unit:r']);
    order(29,{type:'RELEASE'},[]);
    order(30,{type:'SALVO',target:{x:12.32,y:75.9}},[1232,7590]);
    order(31,{type:'PULSE'},[]);order(32,{type:'UNLOAD_RAW'},[]);
    ['EXTEND','INSTALL_RECYCLER','RECYCLE','FABRICATE','ASSEMBLE'].forEach((type,i)=>{
        const ids=i<2?['1','2','3','4','5','6','7']:['cpu'];
        order(33+i,{type,partIds:ids},ids,'workshop');
    });
    order(38,{type:'CANCEL_WORKSHOP',orderId:19},[19],'workshop');
    assert.equal(Object.keys(ffaRules.economy).length,42);
    for(const k in ffaRules.economy)assert.ok(partNames[k],k);
    assert.equal(partKey({type:'RING'}),'bearing');
    assert.equal(partKey({type:'AA_AMMO'}),'ammo-aa');
    const data={units:{x:{paint:'BLUE',raw:{m:35,e:3},uses:-1,flare:true,armor:15,maxArmor:20}},time:61};
    const rows=systemRows({arena:{systems:data},competitive:{team:'RED'}},{unitId:'x'});
    assert.deepEqual(rows.slice(0,3),[['Связь','x'],['Прежний цвет','BLUE'],['Броня','15 / 20']]);
});

test('only installed cells contribute to a vehicle charge summary',()=>{
    const systems={units:{x:{paint:'BLUE',uses:-1}},batteries:{
        a:{capacityWh:2200,chargeWh:1100,charging:true},b:{capacityWh:2200,chargeWh:2200,charging:false},
        cargo:{capacityWh:8800,chargeWh:100,charging:true}}};
    const details={installedParts:[{type:'POWER_CELL',id:'a'},{type:'POWER_CELL',id:'b'}]};
    const rows=systemRows({arena:{systems},competitive:{team:'BLUE'}},{unitId:'x'},false,details);
    assert.deepEqual(rows[1],['Питание · 2','75% · 3300 / 4400 Вт·ч · зарядка']);
    assert.equal(ffaRules.economy['traction-cell'].kg,12);
});

test('a mobile S with AA and forty-two rounds fits without a separate map locator',()=>{
    const state={arena:{workshop:{tier:'SMALL',requiredPartCondition:75,stock:[]},systems:{shop:{press:false}}}};
    const aa=ffaRules.weapons.AA;
    assert.equal(aa.rounds,42);
    assert.equal(aa.damage,34);
    assert.equal(aa.cycleSeconds,.4);
    assert.ok(aa.rounds*aa.roundKg/3<aa.magazineKg);
    const kit=[
        ['HULL',1.08,17.5],['GROUND_ENGINE',.18,2.4],['LEFT_TRACK',.13,2.5],['RIGHT_TRACK',.13,2.5],
        ['POWER_CELL',.1615,3],['PROCESSOR',.0285,.5],['WAVESPEEDLINK_MODULE',.0855,.8],
        ['AA_GUN',aa.weaponArea,aa.weaponKg],['AA_AMMO',aa.magazineArea,aa.magazineKg]
    ].map(([type,mountAreaM2,massKg],i)=>({id:'aa-'+i,type,hullClass:i===0?'S':null,condition:100,massKg,mountAreaM2}));
    assert.equal(kit.reduce((sum,p)=>sum+p.massKg,0).toFixed(2),'36.55');
    assert.equal(kit.slice(1).reduce((sum,p)=>sum+p.mountAreaM2,0).toFixed(4),'1.0315');
    assert.equal(checkAssembly(state,kit,{}).order.partIds.length,9);
    const plate={type:'ARMOR',condition:100,massKg:15,mountAreaM2:.04,id:'plate-light-test'};
    assert.equal(partKey(plate),'plate-light');
    assert.equal(checkAssembly(state,[...kit,plate],{}).order.partIds.length,10);
    assert.ok(!checkAssembly(state,[...kit,{...plate,id:'plate-test'}],{}).order);
    assert.equal(partKey({id:'cell-1',type:'POWER_CELL'}),'cell');
    assert.equal(partKey({id:'traction-cell-x',type:'POWER_CELL'}),'traction-cell');
    assert.ok(assemblyAbilities(kit).includes('ПВО'));
    assert.ok(assemblyAbilities(kit).includes('Наземный ход'));
    assert.ok(!assemblyAbilities(kit).includes('Обзор и ретрансляция'));
    assert.equal(checkAssembly(state,[...kit,{id:'locator',type:'LOCATOR',condition:100,massKg:1,mountAreaM2:.1045}],{}).ok,false);
});

test('selection validates modules and permits building while the exit is occupied',()=>{
    const state={arena:{workshop:{tier:'LARGE',requiredPartCondition:75,blocking:['other'],stock:[]},systems:{shop:{press:false}}}};
    const kit=(size,...items)=>['HULL','PROCESSOR','POWER_CELL','WAVESPEEDLINK_MODULE',...items].map((type,i)=>({
        id:'id'+i,type,hullClass:i===0?size:null,condition:96,massKg:3,mountAreaM2:i===0?4:.1}));
    const build=(size,...items)=>checkAssembly(state,kit(size,...items),{});
    const spider=kit('XS','MULTITOOL','PROCESSOR');
    assert.ok(assemblyAbilities(spider).includes('Замена процессора'));
    assert.equal(checkAssembly(state,spider,{}).order.partIds.length,6);
    assert.equal(build('XS','PROCESSOR').ok,false);
    assert.equal(build('XS','MULTITOOL','PROCESSOR','ARMOR').ok,false);
    assert.equal(build('S','DROP_CHARGE').ok,false);
    assert.equal(build('S','FLIGHT_ENGINE','DROP_CHARGE').ok,true);
    assert.equal(build('M','ART_GUN','AA_AMMO').ok,false);
    assert.equal(build('M','ART_GUN','ART_AMMO','ARMOR','ARMOR').ok,true);
    assert.equal(build('M','AA_GUN','AA_AMMO','ARMOR','ARMOR','ARMOR').ok,false);
    assert.equal(build('L','PRESS_HEAD','RING','REGULATOR').ok,false);
    assert.equal(build('L','PRESS_HEAD','RING','REGULATOR','FLYWHEEL').ok,true);
    state.arena.systems.shop.press=true;
    assert.equal(build('L','PRESS_HEAD','RING','REGULATOR','FLYWHEEL').ok,false);
});

test('industrial piles have one inventory and two physically accessible ends',()=>{
    const p={position:{x:1,y:0},frontRadians:Math.PI/2,count:11};
    assert.equal(pileAccess(p,{x:1,y:4},9).depth,9);
    assert.equal(pileAccess(p,{x:1,y:-4},9).depth,1);
    assert.equal(pileAccess(p,{x:-3,y:0},9).depth,null);
    assert.equal(pileAccess({...p,frontRadians:null},{x:1,y:-4},9).depth,9);
    assert.equal(ffaRules.caches.filter(p=>p.twoEnded).length,53);
    assert.ok(ffaRules.economy['ammo-ap'].make>ffaRules.economy['ammo-medium'].make);
    assert.ok(ffaRules.impact.apDamage<ffaRules.weapons.MEDIUM.damage/2);
});
test('client forecasts radio disconnections and recognises an alternate route',()=>{
    const unit=(id,x,h)=>({id,position:{x,y:0},locator:h!=null,altitudeMeters:h});
    const arena={base:{position:{x:0,y:0}},units:[unit('high',59,18),unit('worker',111),unit('near',20)]};
    assert.deepEqual(lostWithout(arena,'high'),['worker']);
    arena.units.push(unit('low',42,1),unit('bridge',83,0));
    assert.deepEqual(lostWithout(arena,'high'),[]);
});

test('field quotes match component and donor rounding, repair caps and duration',()=>{
    assert.deepEqual(patchQuote('cpu',0,100,20),{m:2,e:7,ticks:420,approximate:false});
    assert.equal(patchQuote('cpu',63,100,18),null);
    assert.deepEqual(patchQuote('hull-s',18,58,11,
        {type:'POWER_CELL',id:'cell-donor',condition:48,massKg:3,batteryCapacityWh:500}),
        {m:21,e:0,ticks:458,approximate:false});
});

test('client selects an exact magazine ID by actual mount area, family and rounds',()=>{
    const unit={id:'a',rounds:1,model:{parts:['hull-s','anti-air','ammo-aa']}};
    const mag=(id,mountAreaM2,rounds,condition=100,kind='ammo-aa')=>({kind,rounds,part:{id,type:'AA_AMMO',mountAreaM2,condition}});
    const size=ffaRules.weapons.AA.rounds;
    const stock=[mag('large',.116,size),mag('partial',.09,2),mag('worn',.1,size,74),mag('wrong',.1,7,100,'ammo-ap'),mag('full',.10,size)];
    const arena={units:[unit],workshop:{stock,requiredPartCondition:75}};
    const details={installedParts:[{type:'HULL',mountAreaM2:1.08},{type:'AA_GUN',mountAreaM2:.975},mag('old',.1,1).part]};
    assert.equal(pickMagazine(arena,'a',details),'full');
    assert.equal(pickMagazine(arena,'a',null),null);
    assert.deepEqual(stock.map(x=>x.part.id),['large','partial','worn','wrong','full']);
    unit.rounds=size;
    assert.equal(pickMagazine(arena,'a',details),null);
});
