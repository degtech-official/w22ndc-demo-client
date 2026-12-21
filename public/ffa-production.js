import {partNames,partKey} from './world-models.js';
import {waitingForCarrier} from "./workshop-lift.js";
import {ffaRules} from './ffa-rules.js';

// An explicit ID is never replaced. Missing or partial telemetry leaves the physical feed to the depot.
export function pickMagazine(arena,unitId,details){
    const unit=arena?.units?.find(u=>u.id===unitId);
    const kind=unit?.model?.parts?.find(k=>k.startsWith('ammo-'));
    const kit=details?.installedParts;
    const hull=kit?.find(p=>p.type==='HULL');
    const old=kit?.find(p=>p.type?.endsWith('_AMMO'));
    if(!kind || !hull || !old || !arena?.workshop?.stock || unit.rounds==null)return null;
    const keep=kit.filter(p=>p!==hull && p!==old);
    const free=hull.mountAreaM2-keep.reduce((n,p)=>n+p.mountAreaM2,0);
    const jet=kit.find(p=>p.type==='FLIGHT_ENGINE');
    const kg=jet?kit.filter(p=>p!==old).reduce((n,p)=>n+p.massKg,0):0;
    let best;
    for(const entry of arena.workshop.stock){
        const part=entry.part;
        if(entry.kind!==kind || !(entry.rounds>0) || part.condition<(arena.workshop.requiredPartCondition??75)
                || old.condition>0 && entry.rounds<=unit.rounds || !(part.mountAreaM2<=free+1e-10))continue;
        if(jet && !((kg+part.massKg)*9.81<jet.engine?.maxThrustNewtons))continue;
        if(!best || entry.rounds>best.rounds)best=entry;
    }
    return best?.part.id??null;
}

const label=key=>partNames[key]??key;
const stat=raw=>(raw?.m??0)+' мет. · '+(raw?.e??0)+' эл.';
const sec=t=>Number((Math.max(0,t)/60).toFixed(2)).toLocaleString('ru-RU')+' с';
const partLabel=p=>label(partKey(p))+' · '+p.condition+'% · '+p.id;
const canRefit=p=>['POWER_CELL','PROCESSOR','LOCATOR','WAVESPEEDLINK_MODULE','GROUND_ENGINE','LEFT_TRACK',
    'RIGHT_TRACK','MANIPULATOR','MULTITOOL','FLIGHT_ENGINE','LIGHT_GUN','MEDIUM_GUN','HEAVY_GUN','AA_GUN','ART_GUN'].includes(p.type);
export function energyLabel(c){
    if(!c)return '';
    const percent=c.capacityWh>0?Math.min(100,Math.round(c.chargeWh/c.capacityWh*100)):0;
    return percent+'% · '+Math.round(c.chargeWh)+' / '+Math.round(c.capacityWh)+' Вт·ч'+(c.charging?' · зарядка':'');
}
const refitLabel=(p,levels)=>partLabel(p)+(levels?.[p.id]?' · заряд '+energyLabel(levels[p.id]):'');
const tierName={SMALL:'XS / S',MEDIUM:'до M',LARGE:'до L'};
const tiers=Object.keys(tierName);
const supply=['motor-light','cell','wave','cpu','manipulator','manipulator'];
export const extraOrders={
    EXTEND:'Добавить линию',INSTALL_RECYCLER:'Установить секцию утилизации',RECYCLE:'Разобрать деталь',FABRICATE:'Изготовить деталь',
    LOAD_ID:'Взять со склада',LOAD_RAW:'Погрузить сырьё',HANDOFF:'Передать деталь',PASS_RAW:'Передать сырьё',
    PATCH:'Починить корпус',REFIT:'Снять или поставить деталь',SWAP_CPU:'Заменить рядом',BOARD_SWAP:'Прыгнуть и заменить процессор',FLARE:'Ловушка',SERVICE:'Обслужить в цехе',
    TOUCH:'Контактный заряд',RELEASE:'Сбросить заряд',SALVO:'Указать точку',PULSE:'Запустить пресс',UNLOAD_RAW:'Сдать сырьё',
    TAKE_ID:'Взять по ID',PATCH_ID:'Ремонт по деталям',FIRE_ID:'Выбрать компонент',REARM_ID:'Выбрать свой магазин',REARM_ALLY:'Перезарядить союзника'
};
export const supplies=new Set(['TAKE_ID','PATCH_ID','FIRE_ID','REARM_ID','REARM_ALLY','REFIT','LOAD_ID','LOAD_RAW','HANDOFF','PASS_RAW','SERVICE']);
export const commandOf=k=>k==='REARM_ALLY'?'REARM':['TAKE_ID','PATCH_ID','FIRE_ID','REARM_ID'].includes(k)?k.slice(0,-3):k;
export function partActionAvailable(unit,key){
    const orders=unit?.orders?.available??unit?.orders??[];
    if(!orders.includes(commandOf(key)))return false;
    if(key==='REARM_ALLY')return orders.includes('HANDOFF');
    if(key==='REARM_ID'||key==='REARM')return orders.includes('FIRE')||orders.includes('SALVO');
    return key!=='FIRE_ID'||unit.model?.parts?.includes('gun-precision');
}
const magazineType=k=>k==='ammo-ap'?'ammo-medium':k;
function magazineFamily(u,details){
    return u?.model?.parts?.find(k=>k.startsWith('ammo-'))??
        partKey(details?.installedParts?.find(p=>p.type.endsWith('_AMMO')));
}
function needsMagazine(unit,details){
    return unit?.rounds===0 || unit?.rounds>0 &&
        details?.installedParts?.some(p=>p.type.endsWith('_AMMO')&&p.condition===0);
}
export function supplyMagazines(carrier,recipient,minimum,details){
    const family=magazineFamily(recipient,details);
    if(!family||!needsMagazine(recipient,details))return [];
    return (carrier?.cargo??[]).filter(p=>p.condition>=minimum&&magazineType(partKey(p))===magazineType(family));
}
export function pileAccess(p,position,index){
    const fromA=index,fromB=p.count-index-1;
    if(!Number.isFinite(p.frontRadians))return {depth:fromA,edge:null};
    const x=position.x-p.position.x,y=position.y-p.position.y;
    const dot=x*Math.cos(p.frontRadians)+y*Math.sin(p.frontRadians);
    const edge=Math.abs(dot)<=.35*Math.hypot(x,y)?0:dot>0?1:-1;
    return {edge,depth:edge>0?fromA:edge<0?fromB:null,fromA,fromB};
}

// Forecast for the currently observed positions only. Recompute locally if the roster moves.
export function lostWithout(arena,removed) {
    const pool=arena.units.filter(u=>u.id!==removed);
    const radius=u=>u.locator?ffaRules.arena.sight+Math.max(0,u.altitudeMeters??0):0;
    const queue=[{position:arena.base.position,range:arena.base.radioRadius??ffaRules.arena.sight}];
    const missing=new Set(pool);
    for(const eye of queue)for(const u of missing){
        if(Math.hypot(eye.position.x-u.position.x,eye.position.y-u.position.y)>Math.max(eye.range,radius(u)))continue;
        missing.delete(u);
        if(u.locator)queue.push({position:u.position,range:radius(u)});
    }
    return [...missing].map(u=>u.id);
}

export function systemRows(state,marker,shop,details) {
    const data=state.arena?.systems, result=[];
    if(!data)return result;
    if(shop) {
        const s=data.shop, w=state.arena.workshop, occupied=s.lines.filter(l=>l.job).length;
        result.push(['Корпуса',tierName[w.tier]??w.tier],['Занято линий',occupied+' / '+s.lines.length],
            ['Ждут сборки',String(s.waiting)],['Разборка',!s.recycler?'Нет секции':s.working?label(s.working)+' · '+sec(s.ready-data.time):'Свободна'],
            ['Склад сырья',stat(s.raw)]);
        const yard=w.reception;
        if(yard){
            const hauling=yard.flights.filter(f=>f.items.length||f.raw?.m||f.raw?.e).length;
            result.push(['Свободно мест',yard.freeBerths+' / '+yard.carriers],
                ['Сервисные дроны',yard.flights.length+' / '+yard.carriers+' в работе'],
                ['На тележках',String(yard.parked.length)],['Летит на склад',String(hauling)]);
        }
        if(s.unique.length)result.push(['Редкие оригиналы',s.unique.map(label).join(', ')]);
        if(w.layout){
            const b=w.layout.building;
            result.push(['Габариты',[b.widthMeters,b.depthMeters,b.heightMeters].map(v=>+v.toFixed(1)).join(' × ')+' м']);
            for(const l of s.lines)result.push(['Ворота '+l.line,l.blocking?.join(', ')||(l.blocked?'Дрон ждёт выезда':'Свободны')]);
        } else if(w.blocking.length)result.push(['У выезда',w.blocking.join(', ')]);
    }
    const u=data.units[marker?.unitId];
    if(!u)return result;
    result.push(['Связь',marker.unitId]);
    const cells=(details?.installedParts??[]).filter(p=>p.type==='POWER_CELL').map(p=>data.batteries?.[p.id]).filter(Boolean);
    if(cells.length)result.push(['Питание · '+cells.length,energyLabel({
        chargeWh:cells.reduce((n,c)=>n+c.chargeWh,0),capacityWh:cells.reduce((n,c)=>n+c.capacityWh,0),charging:cells.some(c=>c.charging)})]);
    if(u.relay)result.push(['Снижение через',u.relay]);
    if(u.linkFloor!=null)result.push(['Высота для связи',u.linkFloor.toFixed(1)+' м']);
    if(marker.locator&&state.arena.base?.position&&state.arena.units){
        const lost=lostWithout(state.arena,marker.unitId);
        result.push(['При уходе вне сети',lost.length?lost.length+' · '+lost.slice(0,2).join(', ')+(lost.length>2?'…':''):'0']);
    }
    if(u.lastHit){
        const hit=u.lastHit,tail=Object.entries(hit.wear).map(([id,n])=>id+' −'+n);
        result.push(['Урон · '+sec(data.time-hit.tick)+' назад',['корпус −'+hit.hull,'броня −'+hit.armor,...tail].join(' · ')]);
    }
    if(u.paint!==state.competitive.team)result.push(['Прежний цвет',u.paint]);
    if(u.maxArmor)result.push(['Броня',u.armor+' / '+u.maxArmor]);
    if(marker.airborne)result.push(['Ловушка',u.flareUntil>data.time?'Горит ещё '+sec(u.flareUntil-data.time):u.flare?'Готова':'Нужен цех']);
    if(u.spentDrop)result.push(['Заряд','Сброшен']);
    if(u.uses>=0)result.push(['Удары пресса',String(u.uses)]);
    if(u.socket)result.push(['Запасной CPU',u.socket+' · '+u.condition+'%']);
    if(u.raw?.m+u.raw?.e>0)result.push(['Сырьё',stat(u.raw)]);
    if(u.task){
        const name=u.task==='UNLOAD'?'Разгрузка':extraOrders[u.task]??u.task;
        result.push([name,waitingForCarrier(u,data.time)?'Ждёт разгрузки':sec(u.due-data.time)]);
    }
    if(u.ready>data.time)result.push(['Готовность через',sec(u.ready-data.time)]);
    return result;
}

const node=id=>document.getElementById(id);
const put=(n,v)=>{if(n.textContent!==v)n.textContent=v;};
const make=(tag,txt)=>{const el=document.createElement(tag);if(txt!=null)el.textContent=txt;return el;};
function field(label,id,control,wide=false) {
    const wrap=make('label',label);
    if(wide)wrap.className='wide';
    control.id=id;
    wrap.append(control);node('ffa-options').append(wrap);
    return control;
}
function select(title,id,items,wide=true){
    const c=field(title,id,make('select'),wide);
    for(const [key,value] of items)c.add(new Option(value,key));
    if(!c.length){c.add(new Option('Нет доступных вариантов',''));c.disabled=true;}
    return c;
}
function amount(title,id,max) {
    const el=field(title+' · до '+max,id,make('input'));
    el.type='number';el.min='0';el.max=String(max);el.step='1';el.value='0';el.required=true;
    return el;
}
function issue(message){return {error:message};}
const preview=(type,ids,message)=>({order:{type,partIds:ids},message});
const noSelection=issue('Подходящего предмета или цели нет. Обновите склад или подойдите ближе.');
// Same integer boundaries as PartEconomy. For a partially spent magazine the
// client may not see the original round count, so its credit is only an estimate.
export function patchQuote(key, hp, maximum, points, donor=null) {
    const price=ffaRules.economy[key], taken=donor&&ffaRules.economy[partKey(donor)];
    const limit=Math.min(Math.floor(maximum/5),Math.floor(maximum*4/5)-hp);
    if(!price||!Number.isInteger(points)||points<1||points>limit||donor&&!taken)return null;
    const percent=Math.ceil(100*points/maximum);
    let m=Math.ceil(price.m*percent/200)+1, e=Math.ceil(price.e*65*percent/10000)+1;
    if(taken){
        const q=Math.max(0,Math.min(1000,Math.floor(1000*donor.massKg/taken.kg+1e-8)));
        const credit=(n,f)=>Math.floor(Math.floor(n*q/1000)*f/10000);
        m=Math.max(0,m-credit(taken.m,4000+35*donor.condition));
        e=Math.max(0,e-credit(taken.e,1500+50*donor.condition));
    }
    return {m,e,ticks:120+15*percent+(taken?.cut??0),approximate:!!taken&&partKey(donor).startsWith('ammo-')};
}

const repairable=p=>p.condition<80 && !['ARMOR','HULL','DROP_CHARGE','CONTACT'].includes(p.type)
    && !p.type.endsWith('_AMMO') && !['press','rotor','regulator','bearing'].includes(partKey(p))
    && !!ffaRules.economy[partKey(p)];

export function createProduction({active,send,cancel}) {
    const dialog=node('ffa-order'), action=node('ffa-action'), confirm=node('ffa-confirm');
    let session,unitId,read,linesKey,busy=false,lastFailure='';
    const valid=()=>session===active() && !session.observe && session.latest.phase==='RUNNING';
    function paint() {
        if(!dialog.open || busy)return;
        if(!valid()){dialog.close();return;}
        const state=session.latest,{systems,workshop}=state.arena??{};
        if(!systems || unitId&&!systems.units[unitId]){dialog.close();return;}
        const s=systems.shop;
        put(node('ffa-ledger'),unitId?unitId+'  /  '+stat(systems.units[unitId].raw):
            'Корпуса '+tierName[workshop.tier]+'   ·   Склад '+stat(s.raw)+'\n'+workshop.stock.length+
            ' дет.   ·   В очереди '+s.waiting+'   ·   Свободно ворот '+s.lines.filter(l=>!l.blocked&&!l.blocking?.length).length+' / '+s.lines.length+
            (workshop.reception?'\nСервисные дроны   '+workshop.reception.flights.length+' / '+workshop.reception.carriers+'   ·   Тележки   '+workshop.reception.parked.length+'   ·   Мест свободно   '+workshop.reception.freeBerths:''));
        if(!unitId) {
            const lines=s.lines.map(l=>[l.receipt,'Линия '+l.line+'  /  '+(!l.job?'свободна':
                (extraOrders[l.job]??'Сборка')+' · '+(l.blocked?'ожидание выезда':sec(l.ready-systems.time)))+
                (l.blocking?.length?' · у ворот '+l.blocking.join(', '):'')]);
            lines.push([s.conversion,'Секция  /  '+(!s.recycler?'не установлена':!s.working?'свободна':
                label(s.working)+' · '+sec(s.ready-systems.time))]);
            const key=JSON.stringify(lines.map(([n])=>n));
            const holder=node('ffa-lines');
            if(key!==linesKey){
                linesKey=key;
                holder.replaceChildren(...lines.map(([receipt],i)=>{
                    const row=make('div');row.append(make('span'));
                    if(receipt!=null){
                        const stop=make('button','Отменить № '+receipt);
                        stop.type='button';stop.onclick=()=>run(()=>cancel(receipt));
                        row.append(stop);
                    }
                    return row;
                }));
            }
            lines.forEach(([,text],i)=>put(holder.children[i].firstChild,text));
        }
        const result=read?.(state)??noSelection, note=node('ffa-preview');
        const ref=node('ffa-part');
        const item=ref?.value&&action.value!=='FABRICATE'?'ID · '+ref.value+'\n':'';
        put(note,item+(lastFailure||result.error||result.message));note.dataset.issue=String(!!lastFailure||!!result.error);
        confirm.disabled=!!result.error||session.sending;
        return result;
    }
    function choose(){
        read=null;lastFailure='';
        node('ffa-options').replaceChildren();
        const type=action.value;
        const state=session.latest;
        const {workshop:w,systems:d}=state.arena;
        const prices=ffaRules.economy;
        const stock=w.stock, minimum=w.requiredPartCondition;
        const current=st=>st.arena.units.find(u=>u.id===unitId);
        const unit=current(state);
        // A disabled ally may still be observed physically. Enemy details have no order book.
        const patients=st=>{
            const own=new Map(st.arena.units.map(u=>[u.id,u]));
            for(const v of session.sensorDetails?.values()??[])if(v.orders&&v.payload?.health>0&&!own.has(v.unitId))
                own.set(v.unitId,{id:v.unitId,...v.payload,position:v.position,offline:true});
            return [...own.values()].filter(x=>x.id!==unit.id);
        };
        const needPart=(id,st)=>st.arena.workshop.stock.find(x=>x.part.id===id);
        put(confirm,extraOrders[type]??'Выполнить');
        if(type==='EXTEND'||type==='INSTALL_RECYCLER'){
            const line=type==='EXTEND';
            const need=[...supply,line?'conveyor-components':'tool'];
            const selects=need.map((key,i)=>{
                const candidates=stock.filter(x=>x.kind===key&&x.part.condition>=minimum)
                    .sort((a,b)=>a.part.condition-b.part.condition)
                    .map(x=>[x.part.id,x.part.condition+'% · '+x.part.id]);
                const sel=select((i+1)+' · '+label(key),'ffa-slot-'+i,candidates,false);
                if(candidates.length>1&&i===5)sel.selectedIndex=1;
                return sel;
            });
            read=st=>{
                const shop=st.arena.systems.shop;
                if(line && st.arena.workshop.tier==='SMALL')return issue('Доставьте исправные детали конвейера для уровня M. Для линии понадобится ещё один комплект этих деталей.');
                if(line && shop.lines.length>=5)return issue('Все пять линий уже установлены.');
                if(!line&&shop.recycler)return issue('Секция уже установлена. Выберите разборку или изготовление.');
                const ids=selects.map(s=>s.value);
                const missing=need.filter((key,i)=>!needPart(ids[i],st)||ids.indexOf(ids[i])!==i);
                if(missing.length)return issue('Не хватает разных деталей от '+minimum+'% · '+missing.map(label).join(', '));
                return preview(type,ids,'Семь выбранных ID уйдут со склада. Монтаж займёт '+(line?'24 с. Выезд остаётся общим.':'18 с. Дальше секция работает отдельно от линий сборки.'));
            };
        } else if(type==='RECYCLE'||type==='FABRICATE'){
            const makeNew=type==='FABRICATE';
            const keys=Object.keys(prices);
            const part=select(makeNew?'Деталь для изготовления':'Деталь для разборки','ffa-part',
                makeNew?keys.map(k=>[k,label(k)]):[...stock].sort((a,b)=>a.part.condition-b.part.condition).map(x=>[x.part.id,partLabel(x.part)]));
            read=st=>{
                const s=st.arena.systems.shop;
                const rec=makeNew?null:needPart(part.value,st);
                if(!makeNew&&!rec)return issue('На складе нет этой детали.');
                const key=makeNew?part.value:rec.kind,p=prices[key];
                if(!p)return noSelection;
                const summary=(makeNew?'Расход '+stat(p):'Возврат '+stat(rec.recovery)+'\nНовая деталь стоит '+stat(p))+
                    '   ·   '+sec(makeNew?p.make:p.cut)+(p.unique?'\nРедкий оригинал даёт право на одно восстановление.':'');
                let why=!s.recycler?'Сначала установите секцию.':s.working?'Секция занята.':null;
                if(!why&&makeNew){
                    if(p.tier>tiers.indexOf(st.arena.workshop.tier))why='Нужен цех '+tierName[tiers[p.tier]]+'.';
                    else if(p.unique&&!s.unique.includes(key))why='Нет оригинала этого типа.';
                    else if(s.raw.m<p.m||s.raw.e<p.e)why='Не хватает '+stat({m:Math.max(p.m-s.raw.m,0),e:Math.max(p.e-s.raw.e,0)});
                }
                return why?issue(summary+'\n'+why):preview(type,[part.value],summary);
            };
        } else if(type==='FIRE_ID'){
            const options=(state.contacts??[]).filter(c=>c.id.startsWith('unit:')&&!c.recoverable);
            const destination=select('Видимая машина','ffa-destination',options.map(c=>[c.id,c.id.slice(5)]));
            const part=select('Конкретная деталь','ffa-part',[]);
            const visible=()=>{
                const drone=session.sensorDetails?.get(destination.value.slice(5));
                return (drone?.installedParts??[]).filter(p=>p.condition>0&&!['ARMOR','HULL'].includes(p.type)
                    && !(p.type.endsWith('_AMMO')&&drone.payload?.rounds===0)
                    && (p.type!=='DROP_CHARGE'||session.latest.contacts
                        .find(c=>c.id===destination.value)?.model?.parts?.includes('drop')));
            };
            function update(){
                const choices=visible();
                part.replaceChildren(...choices.map(p=>new Option(partLabel(p),p.id)));
                part.disabled=!choices.length;
            }
            destination.onchange=update;update();
            read=st=>{
                if(!st.contacts.some(c=>c.id===destination.value)||!visible().some(p=>p.id===part.value))
                    return issue('Узел не виден. Подведите локатор или выберите другую машину.');
                const ap=current(st)?.model?.parts?.includes('ammo-ap');
                return {order:{unitId,type:'FIRE',targetUnitId:destination.value,partIds:[part.value]},
                    message:ap?'Бронебойный магазин · 20 очков. При целой плите 2 уйдут в броню, до 15 в выбранный узел.':
                    'Точный модуль · 32 очка. Плиты принимают основной урон до распределения.'};
            };
        } else if(type==='REARM_ALLY'){
            const details=id=>session.sensorDetails?.get(id);
            const distance=u=>Math.hypot(u.position.x-unit.position.x,u.position.y-unit.position.y);
            const spares=(st,u)=>supplyMagazines(current(st),u,minimum,details(u?.id));
            const choices=patients(state).filter(u=>needsMagazine(u,details(u.id))&&magazineFamily(u,details(u.id)))
                .sort((a,b)=>Number(!!spares(state,b).length)-Number(!!spares(state,a).length)||distance(a)-distance(b));
            const dest=select('Пустой или сломанный магазин','ffa-destination',choices.map(u=>[u.id,
                u.id+' · '+distance(u).toLocaleString('ru-RU',{maximumFractionDigits:2})+' м'+(u.rounds>0?' · отказ':'')]));
            const part=select('Магазин из груза снабженца','ffa-part',[]);
            const patient=st=>patients(st).find(u=>u.id===dest.value);
            function refill(){
                const options=spares(state,patient(state));
                part.replaceChildren(...options.map(p=>new Option(p.id+' · '+p.condition+'%',p.id)));
                if(!options.length)part.add(new Option('Нет подходящего магазина',''));
                part.disabled=!options.length;
            }
            dest.onchange=refill;refill();
            read=st=>{
                const target=patient(st),carrier=current(st);
                if(!target)return issue('Нужен свой дрон с пустым или сломанным магазином. Для проверки поломки нужен обзор.');
                if(!needsMagazine(target,details(target.id)))return issue('У цели ещё есть выстрелы.');
                const gun=details(target.id)?.installedParts?.find(p=>p.type.endsWith('_GUN'));
                if(gun?.condition===0)return issue('Сначала почините орудие мультитулом или замените его.');
                if(!partActionAvailable(carrier,type))return issue('Нужен исправный манипулятор снабженца.');
                if(carrier.heldPart)return issue('Освободите манипулятор. Магазин должен быть в кузове.');
                const selected=spares(st,target).find(p=>p.id===part.value);
                if(!selected)return issue('В кузове нужен совместимый магазин от '+minimum+'%. Тип у цели — '+label(magazineFamily(target,details(target.id)))+'.');
                return {order:{unitId,type:'REARM',targetUnitId:dest.value,partIds:[selected.id]},
                    message:label(partKey(selected))+' · '+selected.condition+'%\nУстановка за 8 с. Держите обе машины рядом на земле. Попадание или потеря контакта прервёт работу. '+
                        (target.rounds>0?'Сломанный магазин вернётся в кузов снабженца.':'Манипулятор у получателя не нужен.')};
            };
        } else if(type==='REARM_ID'){
            const family=magazineFamily(unit,session.sensorDetails?.get(unit.id));
            const compatible=k=>!!family&&magazineType(k)===magazineType(family);
            const items=stock.filter(x=>compatible(x.kind)&&x.rounds>0&&x.part.condition>=minimum);
            const carried=needsMagazine(unit,session.sensorDetails?.get(unit.id)) &&
                unit.orders.includes('HANDOFF') ?
                (unit.cargo??[]).filter(p=>compatible(partKey(p))&&p.condition>=minimum):[];
            const part=select('Магазин','ffa-part',[
                ...carried.map(p=>[p.id,'Кузов · '+partLabel(p)]),
                ...items.map(x=>[x.part.id,'Склад · '+label(x.kind)+' · '+x.rounds+' · '+x.part.id])]);
            read=st=>{
                const field=carried.some(p=>p.id===part.value);
                if(field ? !(current(st)?.cargo??[]).some(p=>p.id===part.value) : !needPart(part.value,st))return noSelection;
                return {order:{unitId,type:'REARM',partIds:[part.value]},
                    message:field?'Смена из кузова за 8 с. Можно продолжать движение. Сломанный магазин с остатком вернётся в кузов.':
                        'У центра. Снятый непустой магазин вернётся на склад с остатком и износом.'};
            };
        } else if(type==='REFIT'){
            const details=id=>session.sensorDetails?.get(id);
            const mounts=id=>(details(id)?.installedParts??[]).filter(canRefit);
            const distance=u=>Math.hypot(u.position.x-unit.position.x,u.position.y-unit.position.y);
            const choices=patients(state).sort((a,b)=>distance(a)-distance(b));
            const dest=select('Свой дрон','ffa-destination',choices.map(u=>[u.id,u.id+' · '+distance(u).toFixed(1)+' м'+(u.offline?' · нет связи':'')]));
            const old=select('Снять','ffa-mount',[['','Не снимать']]);
            const spare=select('Установить из груза','ffa-part',[['','Не устанавливать']]);
            const partName=p=>refitLabel(p,d.batteries);
            function refill(){
                const mounted=mounts(dest.value).find(p=>p.id===old.value);
                const options=unit.cargo.filter(p=>canRefit(p)&&p.condition>0&&(!mounted||mounted.type===p.type));
                spare.replaceChildren(new Option('Не устанавливать',''),...options.map(p=>new Option(partName(p),p.id)));
            }
            function refresh(){
                old.replaceChildren(new Option('Не снимать',''),...mounts(dest.value).map(p=>new Option(partName(p),p.id)));
                refill();
            }
            dest.onchange=refresh;old.onchange=refill;refresh();
            read=st=>{
                if(!patients(st).some(u=>u.id===dest.value))return issue('Подведите мастера к своему дрону в области сканирования.');
                const removed=mounts(dest.value).find(p=>p.id===old.value);
                const installed=current(st)?.cargo.find(p=>p.id===spare.value);
                if((old.value&&!removed)||(spare.value&&!installed))return issue('Состав деталей изменился. Откройте список заново.');
                if(!removed&&!installed)return issue('Выберите деталь на дроне или запчасть в грузе мастера. Для замены укажите обе.');
                const seconds=[removed,installed].some(p=>p&&partKey(p)==='traction-cell')?8:4;
                const verb=removed&&installed?'Замена':removed?'Снятие в лоток мастера':'Установка';
                return {order:{unitId,type:'REFIT',targetUnitId:dest.value,
                    ...(removed?{targetPartId:removed.id}:{}),...(installed?{partIds:[installed.id]}:{})},
                    message:verb+' · '+seconds+' с\nПоставьте обе машины рядом на землю. Движение или попадание прервёт работу.'+
                        (removed&&!installed&&['POWER_CELL','PROCESSOR','WAVESPEEDLINK_MODULE'].includes(removed.type)?'\nСнятие может отключить дрон.':'')};
            };
        } else if(type==='PATCH_ID'){
            const details=id=>session.sensorDetails?.get(id);
            const mounts=id=>(details(id)?.installedParts??[]).filter(repairable);
            const distance=u=>Math.hypot(u.position.x-unit.position.x,u.position.y-unit.position.y);
            const choices=patients(state).filter(u=>u.health<Math.floor(.8*u.maxHealth)||mounts(u.id).length)
                .sort((a,b)=>distance(a)-distance(b));
            const dest=select('Машина','ffa-destination',choices.map(u=>[u.id,u.id+' · '+distance(u).toFixed(1)+' м'+(u.offline?' · нет связи':'')]));
            const mount=select('Восстановить','ffa-mount',[]);
            const part=select('Деталь-донор','ffa-part',[]);
            const points=amount('Восстановить очков','ffa-points',1000000);
            const patient=st=>patients(st).find(u=>u.id===dest.value);
            const cargo=st=>[current(st),patient(st)].flatMap(u=>(u?.cargo??[]).map(p=>[p,u.id]))
                .filter(([p])=>p.condition<minimum&&prices[partKey(p)]&&!prices[partKey(p)].unique&&!["press","rotor","regulator","bearing"].includes(partKey(p)));
            const selected=()=>mounts(dest.value).find(p=>p.id===mount.value);
            function resources(){
                const u=patient(state),piece=selected();
                const options=cargo(state).filter(([p])=>piece?.condition!==0||partKey(p)===partKey(piece)&&p.condition>0);
                const raw=piece?.condition!==0;
                part.replaceChildren(...(raw?[new Option('Только сырьё','')]:[]),
                    ...options.map(([p,id])=>new Option(id+' · '+partLabel(p),p.id)));
                part.disabled=!options.length;
                points.max=String(piece?Math.min(20,80-piece.condition):
                    u?Math.min(Math.floor(u.maxHealth/5),Math.floor(.8*u.maxHealth)-u.health):0);
                points.parentElement.firstChild.textContent='Очков · до '+points.max;
                points.value=points.max;points.min='1';
            }
            function reload(){
                const u=patient(state);
                const options=mounts(dest.value).map(p=>new Option(partLabel(p),p.id));
                if(u&&u.health<Math.floor(.8*u.maxHealth))options.unshift(new Option('Корпус · '+u.health+' / '+u.maxHealth,''));
                mount.replaceChildren(...options);mount.disabled=!options.length;
                resources();
            }
            dest.onchange=reload;mount.onchange=resources;reload();
            read=st=>{
                const u=patient(st),piece=selected(),donor=cargo(st).find(([p])=>p.id===part.value)?.[0];
                if(!u||mount.value&&!piece||part.value&&!donor)return issue('Нет подходящей машины или деталь уже недоступна.');
                if(piece?.condition===0&&(!donor||partKey(donor)!==partKey(piece)||donor.condition<=0))
                    return issue('Узел отказал. Нужен донор того же вида с остаточной прочностью от 1 до 74%.');
                if(donor){
                    const holder=cargo(st).find(([p])=>p.id===donor.id)[1];
                    const owner=holder===unitId?current(st):u;
                    const arm=details(holder)?.installedParts?.some(p=>p.type==='MANIPULATOR'&&p.condition>0);
                    if(owner.orders?!owner.orders.includes('HANDOFF'):arm===false)
                        return issue('Разобрать донора может только машина с исправным манипулятором. Владелец донора — '+holder+'.');
                }
                const n=points.valueAsNumber;
                const key=piece?partKey(piece):u.model?.parts?.find(k=>k.startsWith('hull-'))??
                    partKey(details(u.id)?.installedParts?.find(p=>p.type==='HULL'));
                const q=patchQuote(key,piece?.condition??u.health,piece?100:u.maxHealth,n,donor);
                if(!q)return issue('Выберите число очков в пределах полевого ремонта.');
                const raw=st.arena.systems.units[unitId].raw;
                const cost=(q.approximate?'Оценка расхода ':'Расход ')+stat(q)+' · '+sec(q.ticks);
                if(raw.m<q.m||raw.e<q.e)return issue(cost+'\nВ кузове не хватает сырья.');
                return {order:{unitId,type:'PATCH',targetUnitId:dest.value,points:n,
                    ...(piece?{targetPartId:piece.id}:{}),...(donor?{partIds:[donor.id]}:{})},
                    message:cost+(donor?'\nДонор будет израсходован. Излишки теряются.':'')+
                        '\nОстановите обе машины рядом. Попадание прервёт работу.'};
            };
        } else if(type==='TAKE_ID'){
            const piles=state.piles.filter(p=>p.contents?.length).sort((a,b)=>Number(b.canInteract)-Number(a.canInteract));
            const pile=select('Осмотренная куча','ffa-pile',piles.map(p=>[p.id,'Куча '+p.id+' · '+p.count+' дет.']));
            const part=select('Забрать конкретную деталь','ffa-part',[]);
            function reload(){
                const options=piles.find(p=>p.id===Number(pile.value))?.contents??[];
                part.replaceChildren(...options.map(p=>new Option(partLabel(p),p.id)));
                part.disabled=!options.length;
            }
            pile.onchange=reload;reload();
            read=st=>{
                const source=st.piles.find(p=>p.id===Number(pile.value));
                if(!source || !part.value)return issue('Осмотрите кучу, чтобы увидеть ID деталей.');
                if(!source.contents?.some(p=>p.id===part.value))return issue('Деталь перемещена. Осмотрите кучу ещё раз.');
                const idx=source.contents.findIndex(p=>p.id===part.value);
                const link=pileAccess(source,current(st).position,idx);
                const edges=link.edge==null?'':'До детали со стороны А · '+link.fromA+'  /  Б · '+link.fromB+'\n';
                if(link.edge===0)return issue(edges+'Подъедьте к одному из отмеченных краёв.');
                if(source.contents[idx].massKg>25&&link.depth>0)return issue(edges+'Тяжёлую деталь можно взять только с края.');
                return {order:{unitId,type:'TAKE',pileId:source.id,partIds:[part.value]},
                    message:edges+'Нужны два работающих манипулятора и разворот к куче.'};
            };
        } else {
            const pass=type==='PASS_RAW'||type==='HANDOFF';
            const sorted=state.arena.units.filter(u=>u.id!==unit.id)
                .map(u=>[u.id,Math.hypot(u.position.x-unit.position.x,u.position.y-unit.position.y)]).sort((a,b)=>a[1]-b[1]);
            const dest=pass?select('Свой дрон рядом','ffa-destination',sorted.map(([id,m])=>[id,id+' · '+m.toFixed(1)+' м'])):null;
            const source=pass?d.units[unit.id].raw:d.shop.raw;
            const order=()=>({unitId,type,...(dest?{targetUnitId:dest.value}:{})});
            if(type==='PASS_RAW'||type==='LOAD_RAW'){
                const m=amount('Металл','ffa-metal',source.m),e=amount('Электроника','ffa-electronics',source.e);
                read=st=>{
                    const {shop,units}=st.arena.systems;
                    const stock=pass?units[unit.id].raw:shop.raw;
                    const metal=Number(m.value),electronics=Number(e.value);
                    if(dest&&!units[dest.value])return noSelection;
                    if(![metal,electronics].every(n=>Number.isSafeInteger(n)&&n>=0&&n<=1000000)||!(metal+electronics))
                        return issue('Укажите целое количество. Одна единица весит 10 г.');
                    if(metal>stock.m||electronics>stock.e)return issue('Доступно '+stat(stock));
                    return {order:{...order(),metal,electronics},message:'Масса '+((metal+electronics)/100).toLocaleString('ru-RU')+
                        ' кг. Без манипулятора дрон с мультитулом вмещает до 6 кг сырья.'};
                };
            } else {
                const service=type==='SERVICE';
                const parts=pass?unit.cargo:stock.filter(x=>!service || x.kind==='drop' && x.part.condition>=minimum).map(x=>x.part);
                const choices=parts.map(p=>[p.id,refitLabel(p,d.batteries)]);
                if(service)choices.unshift(['','Только перезарядить ловушку']);
                const part=select(pass?'Из кузова':'Со склада','ffa-part',choices);
                read=st=>{
                    const id=part.value, data=st.arena.systems;
                    if(dest&&!data.units[dest.value])return noSelection;
                    if(id && !(pass?current(st).cargo.some(p=>p.id===id):needPart(id,st)))return issue('Эта деталь уже перемещена.');
                    if(!id&&!service)return noSelection;
                    if(pass&&current(st).cargo.find(p=>p.id===id)?.type.endsWith('_AMMO')){
                        const receiver=st.arena.units.find(u=>u.id===dest.value);
                        if(!receiver?.orders.includes('HANDOFF'))
                            return issue('Получатель не может принять магазин в кузов. Для прямой установки выберите «Перезарядить союзника».');
                        return {order:{...order(),partIds:[id]},message:'Магазин попадёт в кузов. Для установки в оружие выберите «Перезарядить союзника».'};
                    }
                    if(service && !id && data.units[unit.id].flare)return issue('Ловушка заряжена. Для замены сброшенного заряда выберите его ID.');
                    return {order:{...order(),...(id?{partIds:[id]}:{})},message:service?
                        'У цеха · 4 с. Ловушка не занимает места. Новый сбрасываемый заряд берётся со склада.':
                        (pass?'Подведите дроны друг к другу.':'Подведите дрон к цеху.')+' Исправный процессор можно установить в свободное гнездо шагающего XS.'};
                };
            }
        }
        paint();
    }
    async function run(fn){
        if(!valid()||busy||session.sending)return;
        busy=true;
        const owner=session;
        confirm.disabled=true;
        try{
            await fn();
            if(session===owner)dialog.close();
        }catch(e){
            if(session===owner)lastFailure=e.message;
        }finally{
            busy=false;paint();
        }
    }
    action.onchange=choose;
    node('ffa-options').oninput=()=>{lastFailure='';paint();};
    node('ffa-options').onchange=paint;
    node('ffa-close').onclick=()=>dialog.close();
    node('ffa-command-form').onsubmit=e=>{
        e.preventDefault();
        lastFailure='';const result=paint();
        if(result?.order)void run(()=>send(result.order));
    };
    return {
        update:paint,
        close(){dialog.close();},
        open(id,type){
            session=active();unitId=id;
            if(!valid() || !session.latest.arena?.systems || busy)return;
            const {systems,units}=session.latest.arena;
            const unit=units.find(u=>u.id===id);
            if(id&&!unit)return;
            const choices=unit?[...supplies].filter(k=>partActionAvailable(unit,k)):
                systems.shop.recycler?['RECYCLE','FABRICATE','EXTEND']:['INSTALL_RECYCLER','EXTEND','FABRICATE','RECYCLE'];
            if(!choices.length)return;
            action.replaceChildren(...choices.map(k=>new Option(extraOrders[k],k)));
            if(type&&choices.includes(type))action.value=type;
            put(node('ffa-title'),unit?'Действие с деталью':'Цех и склад');
            linesKey=null;node('ffa-lines').replaceChildren();
            dialog.showModal();choose();dialog.scrollTop=0;
        }
    };
}
