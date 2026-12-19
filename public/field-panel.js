import {runningOrders} from "./tactical-scene.js";
import {partNames,partKey} from "./world-models.js";
import {partFacts,renderEquipment} from "./selection-hud.js";

const el=id=>document.getElementById(id);
const make=(tag,label)=>{const node=document.createElement(tag);node.textContent=label;return node;};
const button=(caption,title,run)=>{
    const b=make("button",caption);
    b.type="button";b.title=title;b.setAttribute("aria-label",title);b.onclick=run;
    return b;
};
const setText=(id,text)=>{if(el(id).textContent!==text)el(id).textContent=text;};
const name=p=>partNames[partKey(p)]??"Деталь";
const stockOf=state=>(state.arena?.workshop?.stock??state.stock??[]).map(record=>record.part??record);
const reservedIds=book=>new Set([...runningOrders(book),...(book?.queue??[])].flatMap(o=>o?.partIds??[]));
const minHealth=state=>state.arena?.workshop?.requiredPartCondition??state.requiredPartCondition??1;

export function createFieldPanel({redraw,refresh,renderFacts,request,send,dropCargo,dismantle,report,actions,types,clearGroup,clearPending}) {
    const cargo=el("cargo-equipment"),drop=el("drop-cargo"),dock=el("dock-actions");
    const equipment=el("selection-equipment"), stock=el("stock-list"), list=el("order-list");
    const dialog=el("builder"), options=el("build-options"), submit=el("build-submit");
    let selection,partId,owner,book,job,activeSession;
    for (const toggle of document.querySelectorAll(".fold")) {
        const card=toggle.closest(".deck"),body=el(toggle.getAttribute("aria-controls"));
        const title=toggle.textContent.trim();
        toggle.onclick=()=>{
            body.hidden=!body.hidden;
            toggle.title=(body.hidden?"Развернуть":"Свернуть")+" · "+title;
            card.classList.toggle("collapsed",body.hidden);
            toggle.setAttribute("aria-expanded",String(!body.hidden));
            requestAnimationFrame(redraw);
        };
    }
    function selectPart(id) {
        partId=partId===id?null:id;
        if (el("info-body").hidden) el("info-card").querySelector(".fold").click();
        el("info-body").scrollTop=0;
        refresh();
    }
    equipment.onclick=cargo.onclick=event=>{
        const item=event.target.closest("[data-part]");
        if(item)selectPart(item.dataset.part);
    };
    el("part-back").onclick=()=>selectPart(null);

    function showInfo({id,parts,rows,single,actor,shop,state,group,ownBase,can}) {
        if (selection!==id) {
            el("object-body").scrollTop=0;
            partId=null;selection=id;
            el("info-body").scrollTop=el("orders-body").scrollTop=0;
        }
        renderEquipment(equipment,parts,id);
        const carried=single?.unitId ? (Array.isArray(actor?.cargo)?actor.cargo:actor?.cargo?.parts)??[] : [];
        const cargoParts=carried.map(part=>({key:partKey(part)??"other",part,condition:part.condition}));
        renderEquipment(cargo,cargoParts,id);
        el("cargo-section").hidden=!carried.length;
        setText("cargo-title","Кузов · "+carried.length);
        const cargoItem=cargoParts.find(entry=>entry.part.id===partId);
        drop.hidden=!(can && cargoItem && (actor?.orders?.available??actor?.orders??[]).includes?.("DROP_CARGO"));
        drop.onclick=cargoItem?()=>dropCargo(single,cargoItem.part.id):null;
        const reserved=reservedIds(book);
        const available=shop?stockOf(state):[];
        const signature=JSON.stringify(available.map(p=>[p.id,p.condition,reserved.has(p.id)]));
        if (stock.dataset.signature!==signature) {
            stock.dataset.signature=signature;
            stock.replaceChildren(...available.map(p=>{
                const b=button(name(p)+" · "+p.condition+"%",name(p)+" · состояние "+p.condition+"%",()=>selectPart(p.id));
                b.dataset.part=p.id;
                b.title=name(p)+" · "+p.id+" · "+p.condition+"%";
                if(reserved.has(p.id))b.append(" · в сборке");
                b.dataset.worn=String(p.condition<minHealth(state));
                return b;
            }));
        }
        const item=available.find(p=>p.id===partId);
        const selected=item?{key:partKey(item)??"other",part:item,condition:item.condition}
            :cargoItem??parts.find((record,i)=>(record.part?.id??String(i))===partId);
        if (!selected) partId=null;
        for (const node of [equipment,stock,cargo]) for(const b of node.children)
            b.setAttribute("aria-pressed",String(b.dataset.part===partId));
        const detail=selected&&partFacts(selected,cargoItem?null:actor?.systems);
        const refund=item&&state.arena?.workshop?.stock.find(x=>x.part.id===item.id)?.recovery;
        if(detail&&refund)detail.rows.push(["Разборка",refund.m+" мет. · "+refund.e+" эл."]);
        setText("info-title",cargoItem?"Кузов · "+detail.name:detail?.name??(shop?"Склад цеха":single?"Характеристики":group?"Группа":"Как играть"));
        el("part-back").hidden=!detail;
        setText("part-back",shop?"К складу":"К дрону");
        let hint="";
        if (!single) hint=group?"Выберите одного дрона в группе, чтобы посмотреть его детали и очередь."
            :"Выберите дрон, здание или кучу на карте. Сиреневые стопки обозначают кучи деталей. Туман скрывает всё, что не видят локаторы.";
        else if (shop) hint=available.length?"Выберите деталь для осмотра. Для сборки нужны детали от "+minHealth(state)+"%.":"Разгрузите кузов у цеха, чтобы пополнить склад.";
        else if (ownBase) hint=state.arena?.workshop||state.workshop?"Для сборки выберите соседнее здание с зубчатой крышей.":"Центр поддерживает связь с дронами.";
        else if (single.kind==="pile") hint=state.competitive?.mode==="pvp"?"Сборщик может забрать из кучи артефакт.":rows.some(([k])=>k==="После сканирования")?"":"Чтобы увидеть все детали, просканируйте кучу локатором.";
        else if (parts.length) hint="Выберите деталь в панели дрона для осмотра.";
        setText("part-description",cargoItem?"Номер детали · "+cargoItem.part.id:detail?.description??hint);
        el("selection-details").hidden=!single;
        const data=detail?.rows??rows;
        el("info-body").classList.toggle("many",data.length>5);
        renderFacts(el("selection-facts"),data.slice(0,2));
        renderFacts(el("selection-measurements"),data.slice(2));
    }

    function showQueue(orders,canEdit) {
        const running=runningOrders(orders);
        const all=[...running,...(orders?.queue??[])];
        const key=JSON.stringify([owner,all,running.length,canEdit,!!orders]);
        if (list.dataset.key===key) return;
        list.dataset.key=key;
        el("queue-clear").hidden=!canEdit||(!all.length && !!owner);
        setText("queue-title","Очередь"+(all.length?" · "+all.length:""));
        list.replaceChildren(...all.map((o,i)=>{
            const li=document.createElement("li"), current=i<running.length;
            li.dataset.order=o.id;
            li.classList.toggle("executing",current);
            const title=actions[o.type]??({ASSEMBLE:"Сборка",ASSEMBLE_COLLECTOR:"Сборка",DEPLOY_COLLECTOR:"Вызов сборщика"})[o.type]??o.type;
            const target=o.target?" · "+[o.target.x,o.target.y].map(Math.round).join(", ")+(o.target.z!=null?" · "+Number(o.target.z.toFixed(1))+" м":""):o.pileId!=null?" · куча "+o.pileId:
                o.partIds?.length?" · деталей "+o.partIds.length:o.headingRadians!=null?" · "+Math.round(o.headingRadians*180/Math.PI)+"°":"";
            const label=make("span",title+target);
            label.title=(current?"Выполняется":"В очереди")+" · № "+o.id;
            li.append(make("small",current?"Сейчас":String(i-running.length+1)),label);
            if (canEdit) {
                for (const offset of [-1,1]) {
                    const next=all[i+offset], b=button(offset<0?"↑":"↓",(offset<0?"Выше":"Ниже")+" · "+title,()=>
                        edit({action:"SWAP",orderId:o.id,otherId:next.id}));
                    b.disabled=!next || current && i+offset<running.length;li.append(b);
                }
                li.append(button(owner==="workshop"?"Отменить":"×",(owner==="workshop"?"Отменить":"Удалить")+" · "+title,()=>edit({action:"REMOVE",orderId:o.id})));
            }
            return li;
        }));
        if (!all.length) list.append(make("li",owner?orders?canEdit&&owner!=="workshop"?(matchMedia("(any-pointer:coarse)").matches?"Выберите приказ и коснитесь цели на карте.":"ПКМ задаёт цель. Удерживайте ПКМ для выбора действия."):"Нет приказов":"Запрашиваем приказы…":"Выберите дрон или цех"));
    }
    function pending(busy) {
        const card=el("orders-body");
        card.setAttribute("aria-busy",String(!!busy));
        el("queue-clear").disabled=!!busy;
        for(const b of list.querySelectorAll("button")) {
            if(busy && !b.disabled){b.disabled=true;b.dataset.wait="";}
            if(!busy && b.hasAttribute("data-wait")){b.disabled=false;delete b.dataset.wait;}
        }
    }
    async function edit(change) {
        const key=owner,session=activeSession;
        if (!key||session.sending) return;
        if (change.action==="CLEAR") clearPending(session,key);
        session.sending=true;
        pending(true);
        report("Обновляем очередь…");
        try {
            await request("/queue/"+encodeURIComponent(key),session,"POST",change);
            if (session!==activeSession) return;
            for (const [id,r] of session.mapReceipts) if(r.unitId===key && (change.action==="CLEAR"||change.action==="REMOVE"&&id===change.orderId))
                session.mapReceipts.delete(id);
            if(key===owner)report(change.action==="SWAP"?"Порядок изменён":change.action==="CLEAR"?"Очередь очищена":"Приказ отменён");
        } catch(e) {
            if (session===activeSession)report(e.status===409||e.code==="INVALID_ORDER"?"Очередь изменилась. Выберите приказ ещё раз.":e.message,"error");
        } finally {
            session.sending=false;
            if(session===activeSession) {job=null;book=null;refresh();}
        }
    }
    el("queue-clear").onclick=()=>owner?edit({action:"CLEAR"}):clearGroup();
    function update(args) {
        const {session,single,actor,shop,can,group,mode,observer}=args;
        const key=shop?"workshop":single?.unitId;
        if (activeSession!==session || key!==owner) {
            owner=key;book=job=null;
            if (dialog.open)dialog.close();
            el("orders-body").scrollLeft=0;
            const strip=el("orders-body").querySelector(".command-console");
            if(strip)strip.scrollLeft=0;
            if (activeSession!==session)selection=null;
            activeSession=session;
        }
        showInfo(args);
        const enabled=can && !!key;
        const workshop=args.state.arena?.workshop;
        const nearby=can&&shop?(workshop?.docked??args.state.docked??[]):[];
        const blocked=workshop?.blocking??nearby.filter(id=>{
            const p=id==="collector"?args.state.collector:args.state.assembledDrone?.position;
            const exit=args.state.workshopExit;
            return !p||exit && Math.hypot(exit.x-p.x,exit.y-p.y)<=2.5;
        });
        const gates=new Map((args.state.arena?.systems?.shop?.lines??[]).flatMap(l=>(l.blocking??[]).map(id=>[id,l.line])));
        const keyDock=JSON.stringify([nearby,blocked,[...gates]]);
        if (dock.dataset.key!==keyDock) {
            dock.dataset.key=keyDock;
            dock.hidden=!nearby.length;
            dock.replaceChildren(...nearby.map(id=>button((gates.has(id)?"Ворота "+gates.get(id)+" · ":blocked.includes(id)?"Выход занят · ":"")+"Разобрать "+id,
                "Вернуть детали и груз на склад",()=>dismantle(id))));
        }
        el("deploy").hidden=!(can&&shop&&!args.state.arena&&!args.state.collector&&!nearby.includes("collector"));
        el("order-tip").hidden=!!mode || !!key&&!shop;
        setText("order-tip",observer?"Доступен только просмотр":group?"Приказ получат все подходящие дроны":shop?"Выберите корпус и модули. Сборку можно отменить в очереди.":key?
            "Выберите приказ и укажите цель. Следующий приказ добавится в очередь.":"Выберите дрон или цех на карте.");
        if (actor?.orders && !Array.isArray(actor.orders)) book=actor.orders;
        else if (key && session.latest.phase==="RUNNING" && (!job||job.next<Date.now())) {
            const turn=job={next:Infinity};
            request("/queue/"+encodeURIComponent(key),session).then(data=>{
                if (turn===job){book=data;showQueue(data,enabled);pending(session.sending);}
            }).catch(()=>{
                if(turn===job){book=null;list.dataset.key="";showQueue(null,false);list.textContent="Очередь недоступна";}
            }).finally(()=>{turn.next=Date.now()+550;});
        }
        showQueue(book,enabled || can && group);
        pending(session.sending);
    }

    el("deploy").onclick=()=>send({type:"DEPLOY_COLLECTOR"}).catch(()=>{});
    el("build-close").onclick=()=>dialog.close();
    el("map-workshop").onclick=()=>{
        const state=activeSession.latest, all=stockOf(state).filter(p=>!reservedIds(book).has(p.id));
        const minimum=minHealth(state);
        const blocked=["ARTIFACT","BRIDGE_CRANE","CONVEYOR_COMPONENTS","SCRAP"];
        setText("build-help","Выберите корпус и модули в состоянии от "+minimum+"%."+(state.arena?"":" Сборка займёт 5 секунд. Её можно отменить в очереди."));
        const search=el("build-filter");
        search.hidden=!state.arena?.systems;
        search.value="";
        const byId=new Map(all.map(p=>[p.id,p]));
        const filter=()=>{
            const query=search.value.trim().toLocaleLowerCase();
            for(const row of options.querySelectorAll("label"))row.hidden=!!query&&!row.firstChild.checked&&!row.textContent.toLocaleLowerCase().includes(query);
        };
        search.oninput=filter;
        options.replaceChildren();
        for(const hull of [true,false]){
            const group=make("fieldset","");
            group.append(make("legend",hull?"1 · Корпус":"2 · Модули"));
            for(const p of all.filter(p=>(p.type==="HULL")===hull)) {
                const label=make("label",""),box=document.createElement("input");
                box.type=hull?"radio":"checkbox";box.name=hull?"hull":"module";box.value=p.id;
                box.disabled=p.condition<minimum||blocked.includes(p.type);
                label.append(box,make("span",name(p)),make("small",p.condition+"% · "+Number(p.mountAreaM2.toFixed(3))+" м²"+
                    (state.arena?.systems?" · "+p.id:"")));
                group.append(label);
            }
            if(group.childElementCount===1)group.append(make("p",hull?"На складе нет корпусов":"На складе нет модулей"));
            options.append(group);
        }
        function check() {
            const chosen=Array.from(options.querySelectorAll(":checked"),b=>byId.get(b.value));
            const hull=chosen.find(p=>p.type==="HULL");
            options.lastElementChild.disabled=!hull;
            const result=checkAssembly(state,chosen,types);
            const abilities=assemblyAbilities(chosen);
            el("build-abilities").hidden=!abilities.length;
            setText("build-abilities","Способности · "+abilities.join(" · "));
            setText("build-summary",result.message);
            submit.disabled=!result.ok;
            return result;
        }
        options.onchange=()=>{check();filter();};
        el("build-form").onsubmit=async e=>{
            e.preventDefault();
            const kit=check();
            if(!kit.ok||activeSession.sending)return;
            const remain=new Set(stockOf(activeSession.latest).map(p=>p.id));
            if(!kit.order.partIds.every(id=>remain.has(id))) {
                setText("build-summary","Склад изменился. Откройте сборку заново.");submit.disabled=true;return;
            }
            submit.disabled=true;
            const session=activeSession;
            try {
                await send(kit.order);
                if(session===activeSession){dialog.close();book=job=null;refresh();}
            } catch (error) {
                if(session===activeSession){setText("build-summary",error.message);submit.disabled=false;}
            }
        };
        check();dialog.showModal();options.scrollTop=0;
    };
    return update;
}

export function walkingKit(kit){
    return kit.some(p=>p.type==="HULL"&&p.hullClass==="XS")&&kit.some(p=>p.type==="MULTITOOL")&&
        !kit.some(p=>["GROUND_ENGINE","FLIGHT_ENGINE","LEFT_TRACK","RIGHT_TRACK"].includes(p.type));
}

// A preview of public assembly rules. Stock, reservations, power and final fit are decided by the server.
export function ffaConflict(state,kit){
    const count=t=>kit.filter(p=>p.type===t).length;
    const hull=kit.find(p=>p.type==="HULL")?.hullClass;
    if(kit.some(p=>p.condition<minHealth(state)))return "Состояние детали ниже порога цеха.";
    if(new Set(kit.map(p=>p.id)).size!==kit.length)return "Выберите разные ID деталей.";
    const unique=["MULTITOOL","AA_GUN","CONTACT","DROP_CHARGE","ART_GUN","PRESS_HEAD","FLYWHEEL","REGULATOR","RING"];
    if(unique.some(t=>count(t)>1))return "Этот модуль допускается в одном экземпляре.";
    const air=count("FLIGHT_ENGINE")>0;
    const guns=kit.filter(p=>p.type.endsWith("_GUN"));
    const mags=kit.filter(p=>p.type.endsWith("_AMMO"));
    const modules=guns.length+count("CONTACT")+count("DROP_CHARGE")+count("PRESS_HEAD");
    if(modules>1)return "Выберите один боевой модуль.";
    if(air&&(count("AA_GUN")||count("ART_GUN")||count("PRESS_HEAD")))return "Для модуля нужен наземный корпус.";
    if(!air&&count("DROP_CHARGE"))return "Для сброса нужен полётный двигатель.";
    if(count("ART_GUN")&&!["M","L"].includes(hull))return "Для артиллерии нужен корпус M или L.";
    const light=kit.filter(p=>partKey(p)==="plate-light").length;
    if(light>1 || light && air)return "Разрешена одна лёгкая плита на наземном шасси.";
    if(count("ARMOR")>({XS:0,S:1,M:2,L:4})[hull] || hull==="S" && count("ARMOR")>light)
        return "На S доступна одна лёгкая плита, на M до двух плит и на L до четырёх.";
    if(walkingKit(kit)&&modules)return "У шагающего XS нет места для боевого модуля.";
    if(guns.length!==mags.length||guns[0]&&guns[0].type.replace(/_GUN$/,"_AMMO")!==mags[0]?.type)
        return "Выберите модуль и один совместимый магазин.";
    const mechanism=["PRESS_HEAD","FLYWHEEL","REGULATOR","RING"];
    if(mechanism.some(t=>count(t)) && (hull!=="L" || !mechanism.every(t=>count(t))))
        return "Нужны корпус L, пресс, маховик, регулятор и опорное кольцо.";
    if(count("PRESS_HEAD")&&state.arena.systems?.shop.press)return "Сторона уже использовала свой пресс.";
    return null;
}

export function assemblyAbilities(chosen) {
    const active=chosen.filter(p=>p.condition>0);
    const has=type=>active.some(p=>p.type===type);
    const abilities=[];
    if(has("FLIGHT_ENGINE")) abilities.push("Полёт");
    if(["GROUND_ENGINE","LEFT_TRACK","RIGHT_TRACK"].every(has)) abilities.push("Наземный ход");
    if(has("ARMOR")) abilities.push("Бронеплит · "+active.filter(p=>p.type==="ARMOR").length);
    if(has("MULTITOOL")) abilities.push("Полевой ремонт и замена деталей");
    if(walkingKit(active))abilities.push("Шагающее шасси",active.filter(p=>p.type==="PROCESSOR").length===2?"Замена процессора":"Нет запасного процессора");
    if(active.some(p=>partKey(p)==="gun-precision"))abilities.push("Выбор компонента");
    if(active.some(p=>partKey(p)==="ammo-ap"))abilities.push("Бронебойный магазин");
    if(has("AA_GUN")) abilities.push("ПВО");
    if(has("ART_GUN")) abilities.push("Удар по точке");
    if(has("DROP_CHARGE")) abilities.push("Сброс");
    if(has("CONTACT")) abilities.push("Контактный заряд");
    if(has("PRESS_HEAD")) abilities.push("Ударный пресс");
    if(has("LOCATOR")) abilities.push("Обзор и ретрансляция");
    if(has("WAVESPEEDLINK_MODULE")) abilities.push("WaveSpeedlink");
    if(active.some(p=>p.type.endsWith("_GUN"))) abilities.push("Стрельба");
    const arms=active.filter(p=>p.type==="MANIPULATOR").map(p=>p.condition).sort((a,b)=>b-a).slice(0,2);
    if(arms.length) {
        const ticks=Math.ceil(60*(arms.length===1?300:200)/arms.reduce((a,b)=>a+b));
        abilities.push("Работа с кучами · "+(ticks/60).toLocaleString("ru-RU",{maximumFractionDigits:2})+" с на деталь");
        abilities.push("Перевозка деталей");
    }
    return abilities;
}

export function checkAssembly(state,chosen,types) {
    const hull=chosen.find(p=>p.type==="HULL"),ffa=state.arena?.workshop;
    const error=message=>({ok:false,message});
    if(!hull)return error("Выберите корпус на складе.");
    const used=chosen.reduce((sum,p)=>sum+(p===hull?0:p.mountAreaM2),0);
    const space=Number(used.toFixed(3))+" / "+Number(hull.mountAreaM2.toFixed(3))+" м² · ";
    if(chosen.length>32||used>hull.mountAreaM2+1e-9)return error(space+"Снимите лишние модули.");
    const count=t=>chosen.filter(p=>p.type===t).length;
    const ground=!ffa && (count("GROUND_ENGINE")||count("LEFT_TRACK")||count("RIGHT_TRACK")||count("MANIPULATOR")||
        !count("FLIGHT_ENGINE") && stockOf(state).some(p=>p.type==="GROUND_ENGINE") && !stockOf(state).some(p=>p.type==="FLIGHT_ENGINE"));
    if(ffa && (hull.hullClass==="L"&&ffa.tier!=="LARGE"||hull.hullClass==="M"&&ffa.tier==="SMALL"))
        return error("Улучшите цех или выберите корпус меньше.");
    const required=ffa?["PROCESSOR","POWER_CELL","WAVESPEEDLINK_MODULE"]:ground?["GROUND_ENGINE","POWER_CELL","PROCESSOR","WAVESPEEDLINK_MODULE","LEFT_TRACK","RIGHT_TRACK","MANIPULATOR"]:state.recipe;
    const missing=required.flatMap(t=>{
        const need=(hull.hullClass==="L"&&t.endsWith("_TRACK")?2:1)-count(t);
        return need>0?[(types[t]??name({type:t}))+(need>1?" × "+need:"")]:[];
    });
    if(missing.length)return error(space+"Добавьте "+missing.join(", ").toLowerCase()+".");
    if(ffa){const fault=ffaConflict(state,chosen);if(fault)return error(space+fault);}
    if (ground) {
        const needed=({XS:180,S:180,M:6400,L:25600})[hull.hullClass];
        const drive=chosen.reduce((n,p)=>n+(p.groundEngine?.shaftPowerWatts??0)*p.condition/80,0);
        const power=chosen.reduce((n,p)=>n+(p.batteryCapacityWh>=8800?32000:p.batteryCapacityWh>0?18000:0)*p.condition/100,0);
        if(drive<needed)return error(space+"Добавьте двигатель. Для этого корпуса не хватает тяги.");
        if(power<needed)return error(space+"Добавьте аккумулятор. Недостаточно мощности.");
    }
    if (!ffa && !ground && chosen.some(p=>!required.includes(p.type)&&p.type!=="WAVESPEEDLINK_MODULE"))
        return error("Оставьте модули, необходимые для этой миссии.");
    if(count("PROCESSOR")>(ffa&&walkingKit(chosen)?2:1)||count("FLIGHT_ENGINE")>1||count("HULL")>1||
        !ffa&&!ground&&chosen.some(p=>p.type!=="POWER_CELL"&&count(p.type)>1))
        return error("Снимите дублирующий модуль.");
    const engine=chosen.find(p=>p.engine)?.engine;
    const mass=chosen.reduce((sum,p)=>sum+p.massKg,0);
    if(engine && mass*9.81>=Math.min(engine.maxThrustNewtons,engine.maxPowerWatts*engine.thrustNewtonsPerKilowatt/1000))
        return error(space+"Тяги двигателя не хватит для взлёта.");
    return {ok:true,message:space+Number(mass.toFixed(2))+" кг · "+(state.arena?.systems?.shop?.lines?.every(l=>l.blocking?.length||l.blocked)?"Можно начать. Освободите ворота для выпуска.":ground && state.collector?"Разгрузите сборщика у цеха и освободите выход.":"Можно собирать."),
        order:{type:ground?"ASSEMBLE_COLLECTOR":"ASSEMBLE",partIds:chosen.map(p=>p.id)}};
}
