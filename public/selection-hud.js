import {partKey,partNames} from "./world-models.js";
import {ffaRules} from "./ffa-rules.js";

const capacities = new Map([
    ["ammo-light",ffaRules.weapons.LIGHT.rounds],
    ["ammo-medium",ffaRules.weapons.MEDIUM.rounds],
    ["ammo-ap",ffaRules.impact.apRounds],
    ["ammo-heavy",ffaRules.weapons.HEAVY.rounds],
    ["ammo-aa",ffaRules.weapons.AA.rounds],
    ["ammo-art",ffaRules.weapons.ART.rounds],
    ["ammo-training",12]
]);

// Only append a capacity for an identified magazine. Unknown rounds must
// stay unknown even when a unit's silhouette reveals its equipment.
export function ammunition(actor,parts,scenario) {
    const remaining = actor?.rounds ?? actor?.weapon?.rounds;
    if (remaining == null) return null;
    const installed = actor?.model?.parts ?? parts;
    const magazine = installed?.find?.(key => capacities.has(key));
    const max = scenario === "artifact-hunt" ? 18 : scenario === "training-range" ? 12 : capacities.get(magazine);
    return max && remaining <= max ? remaining+" / "+max : String(remaining);
}

const siege = new Map([
    ["gun-light",ffaRules.impact.lightOnCenter],
    ["gun-medium",ffaRules.impact.mediumOnCenter],
    ["gun-precision",ffaRules.impact.precisionOnCenter],
    ["gun-heavy",ffaRules.impact.heavyOnCenter],
    ["art",ffaRules.impact.artOnCenter]
]);

function centerPower(parts) {
    const gun=parts.find(p=>siege.has(p.key));
    if(!Number.isFinite(gun?.condition))return null;
    const magazine=parts.find(p=>capacities.has(p.key));
    if(!magazine)return null;
    const power=magazine.key==="ammo-ap" ? ffaRules.impact.apDamage : siege.get(gun.key);
    if(gun.condition<=0)return 0;
    return Math.max(1,Math.round(power*gun.condition/100));
}

// Paths share a 24 px grid so duplicate parts and small condition readings stay legible.
const equipment = {
    hull:["M3 8 7 4h10l4 4v9l-4 3H7l-4-3z M7 9h10v6H7z","Несёт установленные модули. Площадь корпуса ограничивает сборку."],
    motor:["M4 8h13v9H4z M17 11h5v3h-5 M7 6v3m3-3v3m3-3v3","Даёт тягу наземному шасси вместе с гусеницами и аккумулятором."],
    jet:["M3 9 15 5l5 2v10l-5 2L3 15z M7 9v6m8-8v10m5-7 3-1m-3 5 3 1","Создаёт тягу для полёта, подъёма и изменения высоты."],
    track:["M5 7h14l3 5-3 5H5l-3-5z M6 10h12l1 2-1 2H6l-1-2z","Передаёт тягу двигателя на грунт. Нужна для движения и разворота наземного шасси."],
    cell:["M3 7h16v11H3z M19 10h3v5h-3 M12 8l-4 5h5l-2 4","Питает двигатель и оборудование. Износ уменьшает доступную ёмкость."],
    cpu:["M6 6h12v12H6z M9 9h6v6H9z M9 3v3m6-3v3m-6 12v3m6-3v3M3 9h3m-3 6h3m12-6h3m-3 6h3","Исполняет приказы владельца процессора. При повреждении может пропускать приказы."],
    wave:["M2 13h4l3-7 5 13 3-8h5","Передаёт управление и телеметрию в реальном времени по WaveSpeedlink."],
    locator:["M20 12a8 8 0 1 1-8-8m0 8 8-8m-8 3a5 5 0 1 0 5 5","Обнаруживает объекты в радиусе обзора. Связанные локаторы расширяют сеть игрока."],
    manipulator:["M3 20h6m-4-2 4-7 5 1 3-6m-2-3 3 3 3-2M11 11a2 2 0 1 1-4 0 2 2 0 0 1 4 0","Пара манипуляторов осматривает и берёт верхнюю деталь, укладывает груз и сцепляет буксир."],
    gun:["M3 15h10l6-7-2-2-7 6H5z M7 16v4h7v-4","Даёт возможность стрелять по доступной цели с совместимым боезапасом."],
    ammo:["M4 10l2-4 2 4v9H4zm6 0 2-4 2 4v9h-4zm6 0 2-4 2 4v9h-4z","Снабжает совместимый боевой модуль выстрелами."],
    tool:["M3 9h6V3h6v6h6v6h-6v6H9v-6H3z","Обслуживает соседний корпус за металл и электронику. На шагающем XS позволяет сменить процессор."],
    plate:["M2 5l10-4 10 4-2 11-8 7-8-7z M7 9h10M8 14h8","Принимает часть урона. Добавляет массу и занимает место на M или L."],
    "anti-air":["M2 18 12 2l10 16z M1 12Q12 -3 23 12M7 22h10","Показывает воздушные цели выше модуля. Доступная область растёт с высотой цели."],
    art:["M3 12a9 9 0 1 1 18 0 9 9 0 0 1-18 0M0 12h7m10 0h7M12 0v7m0 10v7","Работает по точке под обзором. До срабатывания на карте виден круг с отсчётом."],
    contact:["M1 12 12 1l11 11-11 11z M12 7v6m0 3v1","Активируется рядом с чужим наземным дроном. Носитель и свои дроны в зоне тоже рискуют."],
    drop:["M12 1C10 6 4 9 4 15a8 8 0 0 0 16 0c0-6-6-9-8-14Z","После сброса зона остаётся на карте. Новый заряд берут в цехе по ID."],
    press:["M2 7 12 1l10 6v10l-10 6-10-6z M7 8h10l-5 5zM7 14l5 4 5-4","Занимает единственное место для пресса на стороне. Требует корпус L и три редкие детали."],
    rotor:["M3 12a9 9 0 1 0 18 0 9 9 0 1 0-18 0 M3 12h18 M12 3v18","Редкая деталь пресса. После разборки сохраняется право на одно восстановление."],
    regulator:["M4 5h16M4 12h16M4 19h16M9 2v6m6 1v6m-5 1v6","Редкая деталь пресса. Для восстановления нужен след исходного регулятора."],
    bearing:["M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M7 12a5 5 0 1 0 10 0 5 5 0 1 0-10 0","Редкая деталь пресса. Секция не выпускает новые кольца без оригинала."],
    other:["M3 8 12 3l9 5v9l-9 5-9-5z M3 8l9 5 9-5m-9 5v9","Характеристики этой детали уточняются по данным локатора."]
};

function family(key) {
    if (Object.hasOwn(equipment,key)) return key;
    if (key === "traction-cell") return "cell";
    if (/^(left|right)-/.test(key)) return "track";
    if (key === "training-gun") return "gun";
    return key.split("-")[0];
}

export function partLoadout(marker, actor) {
    const records = actor?.installedParts ?? actor?.systems?.parts ?? actor?.build?.parts;
    if (Array.isArray(records) && records.length) {
        return records.map(record => {
            const part=record.part ?? record;
            const status=actor?.systems?.parts?.find(item=>item.id && item.id===part.id);
            return {key:record.kind ?? partKey(part) ?? "other",part,condition:status?.condition ?? part.condition ?? null};
        });
    }
    return (marker.parts ?? []).map(key=>({key,condition:null}));
}

export function renderEquipment(container, parts, identity) {
    const signature = JSON.stringify([identity,parts]);
    if (container.dataset.signature === signature) return;
    container.dataset.signature = signature;
    container.replaceChildren();
    for (const [index,{key,condition,part}] of parts.entries()) {
        const [pathData,ability] = equipment[family(key)] ?? equipment.other;
        const name = partNames[key] ?? "Деталь";
        const value = condition == null ? "—" : Math.round(condition)+"%";
        const hint = name+" · "+(condition == null ? "состояние неизвестно" : "состояние "+value)+". "+ability;
        const button = document.createElement("button");
        button.type = "button";
        button.setAttribute("aria-label",hint);
        button.dataset.part=part?.id ?? String(index);
        button.setAttribute("aria-controls","info-body");
        button.title = hint;
        button.dataset.condition = condition == null ? "unknown" : condition >= 75 ? "good" : condition >= 50 ? "worn" : "damaged";
        const ns = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(ns,"svg");
        svg.setAttribute("viewBox","0 0 24 24");
        svg.setAttribute("aria-hidden","true");
        const path = document.createElementNS(ns,"path");
        path.setAttribute("d",pathData);
        svg.append(path);
        const label = document.createElement("small");
        label.textContent = value;
        button.append(svg,label);
        container.append(button);
    }
}

export function selectionFacts(marker,actor,state,ownBase,scenario) {
    const rows = [];
    const add = (label,value) => {if (value != null) rows.push([label,String(value)]);};
    const metric = (label,value,suffix) => {if (Number.isFinite(value)) add(label,Number(value.toFixed(1))+" "+suffix);};
    add("Позиция",Math.round(marker.x)+" / "+Math.round(marker.y)+" м");
    if (marker.airborne || marker.altitude > 0) metric("Высота",marker.altitude,"м");
    const dims=actor?.dimensions;
    if (dims) add("Габариты",[dims.lengthMeters,dims.widthMeters,dims.heightMeters].map(v=>Number(v.toFixed(2))).join(" × ")+" м");
    else if (marker.width > 0 && marker.depth > 0)
        add("Габариты",[marker.width,marker.depth].map(v=>Number(v.toFixed(2))).join(" × ")+" м");
    metric("Высота препятствия",marker.heightMeters,"м");
    metric("Радиус",marker.radius,"м");
    const hp = ownBase && marker.kind==="center" ? state.arena?.baseHealth : actor?.health;
    const max = ownBase && marker.kind==="center" ? state.arena?.baseMaxHealth : actor?.maxHealth;
    if (hp != null) add("Прочность",max == null ? hp : hp+" / "+max);
    add("Боезапас",ammunition(actor,marker.parts,scenario));
    if (scenario==="ffa" && actor?.rounds!=null)
        add("По центру до",centerPower(partLoadout(marker,actor)));
    metric("Масса",actor?.massKg ?? actor?.systems?.massKg,"кг");
    const systems=actor?.systems, cells=systems?.batteries;
    const charge=systems?.chargeWh ?? cells?.reduce((sum,c)=>sum+c.chargeWh,0);
    const capacity=systems?.capacityWh ?? cells?.reduce((sum,c)=>sum+c.capacityWh,0);
    if (Number.isFinite(charge) && Number.isFinite(capacity)) add("Энергия",Math.round(charge)+" / "+Math.round(capacity)+" Вт·ч");
    metric("Скорость до",systems?.maxSpeedMps,"м/с");
    metric("Потребление",systems?.powerWatts,"Вт");
    metric("Запас полёта",systems?.estimatedHoverMinutes,"мин");
    metric("До обслуживания",systems?.remainingServiceHours*60,"мин");
    if (systems?.charging) add("Зарядка","Идёт");
    if (systems?.mobile===false) add("Состояние","Обездвижен");
    if (actor?.massKg==null && systems?.massKg==null && actor?.installedParts?.length)
        metric("Масса",actor.installedParts.reduce((sum,p)=>sum+p.massKg,0),"кг");
    const describe = part => {
        const p=part.part??part;
        return (partNames[part.kind??partKey(p)]??"Деталь")+(p.condition!=null?" · "+p.condition+"%":"");
    };
    const cargo = actor?.cargo;
    const items = Array.isArray(cargo)?cargo:cargo?.parts;
    const held = actor?.heldPart ?? cargo?.heldPart;
    const canHandle = marker.parts?.includes("manipulator") || actor?.orders?.available?.includes("TAKE")
        || actor?.orders?.includes?.("TAKE") || marker.unitId==="collector";
    if (canHandle || held || items?.length) {
        rows.unshift(["Манипулятор",held?describe(held):"Свободен"],
            ["Кузов",items?.length?items.length+" шт.":"Пуст"]);
        if (cargo?.capacityM2 != null) add("Занято",Number(cargo.areaM2.toFixed(2))+" / "+cargo.capacityM2+" м²");
        if(actor?.tow?.length)add("На буксире",actor.tow.map(describe).join(", "));
    }
    const pile = marker.pileId == null ? null : state.piles?.find(p=>p.id === marker.pileId);
    if (pile?.contents?.length) {
        rows.unshift(["После сканирования",pile.contents.length+" шт."],
            ...pile.contents.map((p,i)=>[i===0?"Сверху":"Слой "+(i+1),describe(p)]));
    } else if (pile?.top || pile?.inspectedTop) rows.unshift(["Верхняя деталь",describe(pile.top??pile.inspectedTop)]);
    if (ownBase && marker.kind==="workshop") {
        const stock = state.arena?.workshop?.stock ?? state.stock;
        if (stock) add("На складе",stock.length+" шт.");
        const shop=state.arena?.workshop;
        add("Макс. корпус",({SMALL:"S",MEDIUM:"M",LARGE:"L"})[shop?.tier]);
        add("Состояние деталей","от "+(shop?.requiredPartCondition??state.requiredPartCondition??1)+"%");
        if (!shop) add("Время сборки","5 с");
        if (shop?.building) add("В работе","Сборка дрона");
    }
    return rows;
}

export function partFacts({key,part:p,condition},systems) {
    const rows=[["Состояние",condition==null?"Нет данных":condition+"%"]];
    if(p?.id) rows.push(["ID",p.id]);
    if(capacities.has(key))rows.push(["Полный магазин",String(capacities.get(key))]);
    const value=(label,n,unit)=>{if(Number.isFinite(n))rows.push([label,Number(n.toFixed(3))+" "+unit]);};
    const battery=systems?.batteries?.find(b=>b.partId===p?.id);
    if (systems?.interruptedPartIds?.includes(p?.id)) rows.push(["Питание","Прервано"]);
    if (p?.dimensions) {
        const d=p.dimensions;
        rows.push(["Габариты",[d.lengthMeters,d.widthMeters,d.heightMeters].map(v=>Number(v.toFixed(3))).join(" × ")+" м"]);
    }
    value("Масса",p?.massKg,"кг");
    value(p?.type==="HULL"?"Под модули":"Занимает",p?.mountAreaM2,"м²");
    value("Заряд",battery?.chargeWh,"Вт·ч");
    if (p?.batteryCapacityWh>0) value("Ёмкость",battery?.capacityWh??p.batteryCapacityWh,"Вт·ч");
    value("Тяга до",p?.engine?.maxThrustNewtons??p?.groundEngine?.maxForceNewtons??p?.track?.maxForceNewtons,"Н");
    value("Мощность",p?.engine?.maxPowerWatts??p?.groundEngine?.shaftPowerWatts,"Вт");
    value("Скорость до",p?.track?.maxSpeedMps,"м/с");
    return {name:partNames[key]??"Деталь",description:(equipment[family(key)]??equipment.other)[1],rows};
}
