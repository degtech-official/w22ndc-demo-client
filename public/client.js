import {createProduction,systemRows,extraOrders,supplies,pickMagazine,commandOf,partActionAvailable} from "./ffa-production.js";
import {workshopView} from "./workshop-lift.js";
import {createMenu} from "./menu.js";
import { installedParts, partKey, markerModel } from "./world-models.js";
import { drawTacticalMap,drawOverview,portrait,legendSymbol } from "./tactical-map.js";
import { MAP_SYMBOLS, TEAM_COLORS, footprintScreenBounds, unitMarker, unitSymbol, walkingXS, separateContacts } from "./tactical-symbols.js";
import { MapMotion,mapOrders,weaponPose,runningOrders, withObservedObjects,markerKey,inSight,locatorCoverage } from "./tactical-scene.js";
import {createFieldPanel} from "./field-panel.js";
import { ammunition,partLoadout,selectionFacts } from "./selection-hud.js";
import { ffaRules } from "./ffa-rules.js";
import { afterQueue, dockOrders, plannedGrip, objectActions, onlyMove, OrderDispatcher, putBeside, routeApproach } from "./map-actions.js";
import { android, requestOnAndroid } from "./android-transport.js";
import { bindSteering, Speedlink, WaveOrders } from "./speedlink.js";
import { projectLocatorView } from "./locator-view.js";
import { DRAG_THRESHOLD, formation, hitMarker, rectangle, toWorld, unitsInRectangle } from "./map-controls.js";
import { DroneModels, teamColor as modelTeamColor } from "./drone-models.js";

const form = document.querySelector("#connection");
const statusLabel = document.querySelector("#connection-status");
const clientVersion = document.querySelector("#client-version");
const serverVersion = document.querySelector("#server-version");
const root = document.documentElement;
const themeToggle = document.querySelector("#theme-toggle");
const themeColor = document.querySelector('meta[name="theme-color"]');
const lobbyModes = document.querySelector("#lobby-modes");
const scenarioField = document.querySelector("#scenario-field");
const pvpMode = document.querySelector("#pvp-mode");
const disconnectButton = document.querySelector("#disconnect");
const roomTools = document.querySelector("#room-tools");
const crewPanel = document.querySelector("#crew-panel");
const crewRows = document.querySelector("#crew-rows");
const pilotName = form.elements.playerName;
try { pilotName.value=localStorage.getItem("w22-pilot") ?? ""; } catch {}
pilotName.addEventListener("change",()=>{try { localStorage.setItem("w22-pilot",pilotName.value.trim()); } catch {}});
const roomActionStatus = document.querySelector("#room-action-status");
const canvas = document.querySelector("#map");
const context = canvas.getContext("2d");
const droneModels = new DroneModels(document.querySelector("#drone-model-panel"));
const mapEmpty = document.querySelector("#map-empty");
const mapScale = document.querySelector("#map-scale");
const mapObjectActions = document.querySelector("#map-object-actions");
const leaveDialog = document.querySelector("#leave-dialog");
const mapFit = document.querySelector("#map-fit");
const mapActions = document.querySelector("#map-actions");
const mapZoomIn = document.querySelector("#map-zoom-in");
const mapZoomOut = document.querySelector("#map-zoom-out");
const mapInspectModel = document.querySelector("#map-inspect-model");
const mapCommandBar = document.querySelector("#map-command-bar");
const mapHint = document.querySelector("#map-hint");
const mapStatus = document.querySelector("#map-command-status");
const mapTouchOrder = document.querySelector("#map-touch-order");
const touchMap = android || window.matchMedia("(any-pointer: coarse)").matches;
const mcpPanel = document.querySelector("#mcp-connection");
const accessFile = document.querySelector("#access-file");

const mcpCopyStatus = document.querySelector("#mcp-copy-status");
const legend = document.querySelector("#legend");
const newMissionButton = document.querySelector("#new-mission");
const findRoomsButton = document.querySelector("#find-rooms");
const joinRoomButton = document.querySelector("#join-room");
const handoffSlot = document.querySelector("#handoff-slot");
const resignMatch = document.querySelector("#resign-match");
const pvpReturn = document.querySelector("#pvp-return");
const pvpHud = document.querySelector("#pvp-hud");
const pvpSide = document.querySelector("#pvp-side");
const pvpClock = document.querySelector("#pvp-clock");
const pvpAmmo = document.querySelector("#pvp-ammo");
const pvpCargo = document.querySelector("#pvp-cargo");
const controls = document.querySelector("#play-controls");
const campaignStats = document.querySelector("#campaign-stats");
const resultPanel = document.querySelector("#mission-result");
const resultTitle = document.querySelector("#result-title");
const resultEmblem = document.querySelector("#result-emblem");
const resultSummary = document.querySelector("#result-summary");
const resultStats = document.querySelector("#result-stats");
const dashboard = document.querySelector(".dashboard");
const nextMissionButton = document.querySelector("#next-mission");
const missionOptions = [...form.elements.mission.options];
const campaignLog = new Map();
const missionGoal = document.querySelector("#mission-goal");
const commandRow = document.querySelector("#command-row");
const unit = document.querySelector("#order-unit");
const mapTurn = document.querySelector("#map-turn");
const altitudeControls = document.querySelector("#altitude-controls");
const altitudeDown = document.querySelector("#altitude-down");
const altitudeUp = document.querySelector("#altitude-up");
const altitudeValue = document.querySelector("#altitude-value");
const ALTITUDE_STEP = 2;
const recoveryControls = document.querySelector("#recovery-controls");
const spareChoices = document.querySelector("#spare-choices");
const repairButton = document.querySelector("#repair");
const orderButtons = [...document.querySelectorAll("[data-order]")];
const scanPanel = document.querySelector("#locator-result");
const scanSummary = document.querySelector("#locator-summary");
const scanObjects = document.querySelector("#locator-objects");
const speedlinkControls = document.querySelector("#speedlink-controls");
const speedlinkInputs = document.querySelector("#speedlink-inputs");
const startControl = document.querySelector("#speedlink-control");
const startObserve = document.querySelector("#speedlink-observe");
const closeLink = document.querySelector("#speedlink-close");
const RECOVERY = "recovery";
const PVP = "artifact-hunt", FFA = "ffa";
const competitive = scenario => scenario === PVP || scenario === FFA;
const ffaLobby = document.querySelector("#ffa-lobby");
const ffaStart = document.querySelector("#ffa-start");

const ffaLobbyStatus = document.querySelector("#ffa-lobby-status");

const unitOptions = [...unit.options].map(option => [option.value,option.textContent]);
const FFA_UNIT = {SCOUT:"Разведдрон",COLLECTOR:"Сборщик",LIGHT:"Лёгкий боевой дрон",MEDIUM:"Средний гусеничный",
    LARGE:"Тяжёлый танк"};
const serverInput = form.elements.server;
const webVersion = document.querySelector('meta[name="w22ndc-web"]')?.content;
const web = webVersion ? await import("./web-transport.js") : null;
const PUBLIC_SERVER = serverInput.defaultValue;
const campaignOptions = missionOptions.filter(option => !competitive(option.value));
let lastCampaignMission = form.elements.mission.value;
const joinRequests = new Map();
const PvPRoles = { SCOUT:"SCOUT", COLLECTOR:"COLLECTOR" };
const PvPNames = { SCOUT:"Разведдрон", COLLECTOR:"Сборщик", FIGHTER:"Боевой дрон" };

const themePreference = "w22ndc-theme";
let lightTheme = root.dataset.theme==="light";

function applyTheme(light) {
    const label = light ? "Тёмная тема" : "Светлая тема";
    root.dataset.theme = light ? "light" : "dark";
    themeColor.content = light ? "#e6f3ff" : "#0a2454";
    themeToggle.setAttribute("aria-label", label);
    themeToggle.title = label;
    android?.setLightTheme?.(light);
}

applyTheme(lightTheme);
themeToggle.addEventListener("click", () => {
    lightTheme = !lightTheme;
    applyTheme(lightTheme);
    try {
        localStorage.setItem(themePreference, root.dataset.theme);
    } catch {
        // The current page keeps the chosen theme.
    }
});

const serverPreference = "w22ndc-server";
serverInput.placeholder = PUBLIC_SERVER;
try {
    const savedOrigin = gameServerOrigin(localStorage.getItem(serverPreference));
    if (savedOrigin && !/^https?:\/\/degtech\.sknt\.ru:18080$/.test(savedOrigin)) {
        serverInput.value = savedOrigin;
    } else {
        localStorage.removeItem(serverPreference);
    }
} catch { /* The HTML default works when local storage is unavailable. */ }

serverInput.addEventListener("change", () => {
    if (!serverInput.value.trim()) serverInput.value = PUBLIC_SERVER;
    const origin = gameServerOrigin(serverInput.value);
    if (!origin) return;
    serverInput.value = origin;
    try { localStorage.setItem(serverPreference, origin); } catch {}
});

if (android) {
    root.classList.add("android-client");
    document.title="W22NDC · Наблюдение";
    mapCommandBar.setAttribute("aria-label","Информация об объекте");
    mapHint.textContent="Коснитесь объекта, чтобы посмотреть сведения. Перетащите карту или измените масштаб щипком.";
    for (const panel of document.querySelectorAll(".command-console,.roster-line,#play-controls,#map-object-actions")) panel.inert=true;
    serverInput.pattern = "https://.*";
    document.querySelector("#mobile-privacy").hidden = false;

}

const PART_NAME = {
    MULTITOOL:"Мультитул",
    ARMOR:"Бронеплита",
    AA_GUN:"Модуль ПВО",
    AA_AMMO:"Магазин ПВО",
    CONTACT:"Контактный заряд",
    DROP_CHARGE:"Сбрасываемый заряд",
    ART_GUN:"Артиллерийский модуль",
    ART_AMMO:"Артиллерийский магазин",
    PRESS_HEAD:"Ударный пресс",
    FLYWHEEL:"Маховик",
    REGULATOR:"Регулятор",
    RING:"Опорное кольцо",
    HULL: "Корпус", FLIGHT_ENGINE: "Лётный двигатель", POWER_CELL: "Блок питания",
    PROCESSOR: "Процессор", LOCATOR: "Локатор", TRAINING_GUN: "Учебное орудие",
    AMMO_MAGAZINE: "Магазин с боезапасом", WAVESPEEDLINK_MODULE: "Модуль WaveSpeedlink", SCRAP: "Лом",
    GROUND_ENGINE: "Наземный двигатель", LEFT_TRACK: "Левая гусеница", RIGHT_TRACK: "Правая гусеница", ARTIFACT:"Артефакт",
    LIGHT_GUN: "Лёгкое орудие", MEDIUM_GUN: "Среднее орудие", HEAVY_GUN: "Тяжёлое орудие",
    LIGHT_AMMO: "Лёгкий боезапас", MEDIUM_AMMO: "Средний боезапас", HEAVY_AMMO: "Тяжёлый боезапас",
    CONVEYOR_COMPONENTS: "Детали конвейера", BRIDGE_CRANE: "Комплект подъёмников", MANIPULATOR: "Манипулятор"
};
const STAGE_NAME = {
    FIND_PILE: "Поиск кучи", ORDER_COLLECTOR: "Вызов сборщика", RECOVER_PARTS: "Доставка деталей",
    ASSEMBLE: "Готово к сборке", SCOUT_TARGET: "Поиск мишени", DESTROY_TARGET: "Уничтожение мишени",
    SEARCH: "Поиск дрона", DELIVER: "Ремонт", RETURN: "Возвращение", COMPLETE: "Выполнено"
};
const PHASE_NAME = { RUNNING: "Идёт", SUCCEEDED: "Выполнена", FAILED: "Провалена", WAITING:"Ожидание участников", DRAW:"Ничья", ELIMINATED:"Выбыли" };
const GOAL = {
    FIND_PILE: "Подлетите разведдроном к сиреневой стопке и нажмите «Сканировать».",
    ORDER_COLLECTOR: "Выберите цех сборки и нажмите «Вызвать сборщика».",
    RECOVER_PARTS: "Подведите сборщика к куче, разверните его и доставьте нужные детали на склад.",
    ASSEMBLE: "Выберите цех рядом с центром, нажмите «Собрать дрон» и подберите корпус и модули.",
    SCOUT_TARGET: "Найдите мишень разведдроном и выполните сканирование локатором.",
    DESTROY_TARGET: "Подведите боевой дрон на дистанцию выстрела по прямой видимости.",
    SEARCH: "Поднимите Связного над препятствием, чтобы обнаружить пропавший дрон.",
    DELIVER: "Подведите сборщика к дрону и замените повреждённые детали запчастями из кузова.",
    RETURN: "Отправьте восстановленный дрон к площадке возле главного центра.",
    COMPLETE: "Миссия выполнена."
};
const EMPTY_SCENE = { markers: [], walls: [] };

let session = null;
let creation = null;
let pendingRoomInvitation = null;
let scene = EMPTY_SCENE;
let displayedScene=scene,animation;
const motion=new MapMotion();
let projection = null;
let mapCamera = null;
let mapGesture = null;
let mapSelection = new Set();
let mapDestination = null;
let mapMode = null;
let inspectedKey = null;
let multiPick = false;
const controlGroups = new Map();
let lastGroup = null;
let inspectedUnits = new Map();
let inspectionRequest = null;
const hud = Object.fromEntries(["selection-title","selection-side","selection-icons","selection-facts","selection-equipment","part-description",
    "map-attack","map-scan","map-center","map-multi","map-workshop","map-cargo-actions","map-link"].map(id=>[id,document.getElementById(id)]));
const battleNav=document.querySelector("#battle-nav");
const fieldDialog=document.querySelector("#field-dialog");
const content=document.querySelector("#field-content");
let restorePanels=[];
function restoreField() {
    for (const restore of restorePanels) restore();
    restorePanels=[];
    content.replaceChildren();
    delete fieldDialog.dataset.panel;
}
function openPanel(title,...panels) {
    if (!session || fieldDialog.open) return;
    mapObjectActions.hidden=true;
    mapMode=null;
    session.speedlink?.release();
    document.querySelector("#dialog-title").textContent=title;
    for (const panel of panels) {
        const place=document.createComment("field panel");
        panel.before(place);
        content.append(panel);
        restorePanels.push(()=>place.replaceWith(panel));
    }
    fieldDialog.dataset.panel=panels[0].id || "help";
    fieldDialog.showModal();
    fieldDialog.scrollTop=0;
}
fieldDialog.addEventListener("close",restoreField);
fieldDialog.onclick=e=>{
    if (e.target!==fieldDialog) return;
    const r=fieldDialog.getBoundingClientRect();
    if(e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) fieldDialog.close();
};
document.querySelector("#dialog-close").onclick=()=>fieldDialog.close();
document.querySelector("#open-room").onclick=()=>{
    openPanel("Игровая комната",roomTools,document.querySelector(".battle-objective"),document.querySelector("#pvp-hud"));
    void refreshRoomSlots(session);
};
document.querySelector("#open-help").onclick=()=>{
    const help=document.querySelector(".map-key");
    help.open=true;
    openPanel("Цель и управление",document.querySelector(".battle-objective"),help,document.querySelector(".campaign-card"));
    renderLegend();
};
function showBattleScreen(name) {
    if (fieldDialog.open) fieldDialog.close();
    root.dataset.screen=name;
    const parent=name==="field"?document.querySelector("#orders-body .selection-heading"):document.querySelector("#operation-status");
    if (mapStatus.parentNode!==parent) parent.append(mapStatus);
    mapObjectActions.hidden=true;
    mapMode=null;
    if (name==="field") requestAnimationFrame(drawMap);
}
const overview=document.querySelector("#overview");
const overviewToggle=document.querySelector("#overview-toggle");
let overviewView=null;
let overviewGesture=null;
overviewToggle.addEventListener("click",()=>{
    const closed=overviewToggle.getAttribute("aria-expanded")==="true";
    overviewToggle.setAttribute("aria-expanded",String(!closed));
    overviewToggle.title=closed? "Показать мини-карту":"Скрыть мини-карту";
    overviewToggle.setAttribute("aria-label",overviewToggle.title);
    overview.inert=mapActions.inert=closed;
    overview.parentElement.classList.toggle("minimized",closed);
    drawMap();
});
function moveFromOverview(event,view) {
    if (!projection) return;
    const rect=overview.getBoundingClientRect();
    const point=toWorld({x:event.clientX-rect.left-overview.clientLeft,y:event.clientY-rect.top-overview.clientTop},view);
    mapCamera={
        x:Math.min(view.bounds.right,Math.max(view.bounds.left,point.x)),
        y:Math.min(view.bounds.bottom,Math.max(view.bounds.top,point.y)),
        scale:projection.scale
    };
    drawMap();
}
overview.addEventListener("pointerdown",event=>{
    if (!overviewView || overviewGesture || event.button!==0) return;
    event.preventDefault();
    overview.focus({preventScroll:true});
    overview.setPointerCapture(event.pointerId);
    overviewGesture={id:event.pointerId,view:overviewView};
    moveFromOverview(event,overviewGesture.view);
});
overview.addEventListener("pointermove",event=>{
    if (overviewGesture?.id===event.pointerId) moveFromOverview(event,overviewGesture.view);
});
overview.addEventListener("pointerup",event=>{
    if (overviewGesture?.id===event.pointerId) moveFromOverview(event,overviewGesture.view);
});
overview.addEventListener("lostpointercapture",event=>{
    if (overviewGesture?.id!==event.pointerId) return;
    overviewGesture=null;
    drawMap();
});
overview.addEventListener("keydown",event=>{
    const step={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[event.key];
    if (!step || !projection || !overviewView) return;
    event.preventDefault();
    event.stopPropagation();
    const at=cameraFromProjection();
    mapCamera={x:at.x+step[0]*canvas.clientWidth/(4*at.scale),y:at.y+step[1]*canvas.clientHeight/(4*at.scale),scale:at.scale};
    drawMap();
});
const mapTouches = new Map();
let versionRequest;
let fieldUnavailableOn;

async function showServerVersion() {
    versionRequest?.abort();
    const server = session?.server??form.elements.server.value.trim();
    const started=performance.now();
    if (!server || !form.elements.server.validity.valid) return;
    const controller = new AbortController();
    versionRequest = controller;
    try {
        const reply = android
            ? await requestOnAndroid("/server-version", { server, scenario: "", controller }, "GET")
            : await fetch(web ? "/api/v2/version" : "/server-version?" + new URLSearchParams({ server }), { signal: controller.signal, cache: "no-store" });
        const value = reply.ok ? (await reply.json()).version : null;
        if (!controller.signal.aborted && form.elements.server.value.trim() === server) {
            fieldUnavailableOn = value === "0.0.31" ? server : undefined;
            menu.network(typeof value==="string",performance.now()-started);
            serverVersion.textContent = typeof value === "string" ? value : "неизвестна";
        }
    } catch {
        if (!controller.signal.aborted) {serverVersion.textContent = "недоступна";menu.network(false);}
    }
}

async function showClientVersion() {
    try {
        clientVersion.textContent = webVersion ?? (android ? android.clientVersion() : (await (await fetch("/client-version")).json()).version);
    } catch {
        clientVersion.textContent = "неизвестна";
    }
}

function status(message, tone = "") {
    if(tone==="error") menu.notice(message);
    if (statusLabel.textContent !== message) statusLabel.textContent = message;
    if (statusLabel.dataset.tone !== tone) statusLabel.dataset.tone = tone;
}

function validPoint(point) {
    return !!point && Number.isFinite(point.x) && Number.isFinite(point.y);
}

function position(point) {
    return validPoint(point) ? `${point.x.toFixed(1)}, ${point.y.toFixed(1)} м` : "—";
}

function selectedFlyer(state) {
    if (session?.scenario===FFA) return state?.arena?.units.find(actor=>actor.id===unit.value);
    if (state?.competitive) return competitiveActor(state);
    if (session?.scenario === "recon") return unit.value === "SCOUT" ? state?.drone : null;
    if (session?.scenario === "wave-speedlink") return unit.value === "PURSUER" ? { position: state?.pursuer, altitudeMeters: state?.altitudeMeters } : null;
    if (session?.scenario === RECOVERY) return unit.value === "RELAY" ? state?.relay : null;
    if (unit.value === "COLLECTOR" || !state) return null;
    if (unit.value === "COMBAT") return state.assembledDrone;
    return { position: state.scout, altitudeMeters: state.scoutAltitudeMeters };
}

function goOrder(target) {
    return { type: "GO", unitId: selectedUnitId(session), target };
}

function selectedUnitId(current, option = unit.value) {
    if (current?.scenario === PVP) return PvPRoles[option] && competitiveActor(current.latest, PvPRoles[option])?.id;
    if (current?.scenario === FFA) return current.latest?.arena?.units.some(actor => actor.id===option) ? option : undefined;
    return option.toLowerCase();
}

function commandRequest(current, order, signal=current.controller.signal) {
    if (!order) {
        return cancelUnitOrders(current,selectedUnitId(current));
    }
    const { unitId = order.type === "FIRE" ? "combat" : "collector", ...body } = order;
    const scenario = current.scenario;
    if (scenario===FFA && body.type==="REARM" && body.targetUnitId==null && body.partIds==null) {
        const magazine=pickMagazine(current.latest?.arena,unitId,current.sensorDetails?.get(unitId));
        if (magazine) body.partIds=[magazine];
    }
    const path = ["ASSEMBLE","ASSEMBLE_COLLECTOR","DEPLOY_COLLECTOR","EXTEND","INSTALL_RECYCLER","RECYCLE","FABRICATE"].includes(body.type) ? "/workshop-actions"
        : "/orders/" + unitId;
    const workshop=path==="/workshop-actions";
    const send = (!workshop || scenario===FFA && !body.type.endsWith("_COLLECTOR")) && current.waveOrders?.ready && current.waveOnly
        ? current.waveOrders.send(workshop?"workshop":unitId,body,signal)
        : gameRequest(path,current,"POST",body,2,signal);
    return send.then(result => {
        if (result?.orderId) {
            current.matchStats.orders++;
            if (session === current && current.scenario === scenario && path !== "/workshop-actions") {
                current.mapReceipts.set(result.orderId,{...body,unitId,createdAt:Date.now()});
                drawMap();
            }
        }
        return result;
    });
}
async function cancelUnitOrders(current,id) {
    current.dispatcher.clear(id);
    const result=current.waveOrders?.ready && current.waveOnly
        ? await current.waveOrders.send(id,null,current.controller.signal)
        : await gameRequest("/orders/"+id,current,"DELETE");
    for (const [receipt,item] of current.mapReceipts) if (item.unitId===id) current.mapReceipts.delete(receipt);
    return result;
}

function competitiveActor(state, role = PvPRoles[unit.value]) {
    return state?.arena?.units.find(item => item.role === role);
}

const DETECTION_NAME = {
    WALL: "Препятствие", PILE: "Куча", DRONE: "Дрон", TARGET: "Цель",
    CENTER: "Главный центр", WORKSHOP: "Цех сборки", TRAILER: "Вагон"
};

function locatorUnit(current) {
    return current?.units?.find(drone => drone.present && drone.locator && drone.id === selectedUnitId(current))
        ?? current?.units?.find(drone => drone.present && drone.locator);
}

async function scanLocator(current, unitId) {
    const scan = current.waveOrders?.ready && current.waveOnly
        ? await current.waveOrders.send(unitId,{type:"SCAN"},current.controller.signal)
        : await gameRequest("/locator-scan/"+unitId,current,"POST");
    if (session === current) {
        if (current.scenario===RECOVERY) {
            current.scannedDrops??=new Set();
            for(const object of scan.objects){
                const id=object.id ?? object[0];
                if(id?.startsWith("pile:"))current.scannedDrops.add(id);
            }
        }
        scanPanel.hidden = false;
        scanPanel.dataset.locator=unitId;
        scanSummary.textContent="Локатор · "+scan.objects.length+" объектов";
        await refreshLocatorView(current);
    }
    return scan;
}

function observation(state, scenario) {
    const scene = projectScene(state, scenario);
    const unitsById = new Map(session.units?.map(u=>[u.id,u]));
    const equipped = scene.markers.map(marker => {
        const equipped=state.equipment?.[marker.unitId];
        const unit = unitsById.get(marker.unitId);
        const info=session.sensorDetails?.get(droneId(marker));
        const pose=marker.kind!=="wreck" && marker.weaponHeadingRadians==null ? weaponPose(info) : {};
        return { ...marker,...pose,parts:equipped?.length ? equipped.map(partKey).filter(Boolean) : marker.parts,
            wave:marker.wave ?? !!unit,locator:marker.locator ?? unit?.locator,
            weapon:marker.weapon ?? unit?.orders.some(type=>type==="FIRE" || type==="SALVO"),
            team:marker.team ?? (!state.competitive && marker.unitId ? "BLUE" : undefined) };
    });
    const observed = withObservedObjects({...scene,tick:state.tick,markers:equipped},state);
    const views=session.wire?.observations ?? [];
    const coverage=locatorCoverage(views,scenario===FFA ? ffaRules.arena.sight : scenario==="wave-speedlink" ? 44 : undefined);
    const connected=new Set(session.units?.map(u=>u.id));
    const optical=new Set(views.flatMap(v=>v.objects.map(o=>o.id)));
    const opticalPositions=new Set(views.flatMap(v=>v.objects.map(o=>o.position.x+","+o.position.y)));
    const markers=observed.markers.filter(m=>
        !m.stale && m.kind!=="reported" && (connected.has(m.unitId) ||
        inSight(m,coverage) && (optical.has(markerKey(m)) || (!m.objectId && opticalPositions.has(m.x+","+m.y)) || m.kind==="pad")));
    if(scenario===FFA)separateContacts(markers);
    const terrain=session.layout;
    const factory=state.arena?.workshop;
    const shop=factory?.position??state.workshopPosition??terrain?.workshop;
    const hall=factory?.layout??state.workshopLayout??terrain?.workshopLayout;
    const plot=hall?.reserved;
    const gate=factory?.exit??state.workshopExit;
    const gateBusy=factory?.blocking?.length>0 || state.workshopExit &&
        [state.collector,state.assembledDrone?.position].some(p=>p && Math.hypot(p.x-state.workshopExit.x,p.y-state.workshopExit.y)<=2.5);
    if (shop && (factory || state.workshop)) {
        const team=state.competitive?.team ?? "BLUE";
        const id=state.competitive?"workshop:"+team:"workshop";
        const box=hall?.building,center=box?.center??shop;
        const building=markers.find(m=>m.objectId===id || m.kind==="workshop" && m.x===center.x && m.y===center.y);
        const info={...center,kind:"workshop",width:box?.widthMeters??building?.width??12,
            depth:box?.depthMeters??building?.depth??14,heightMeters:box?.heightMeters??7,objectId:id,team,own:true,
            bays:hall?.bays,storage:hall?.storage};
        if(!building)markers.push(info);
        else Object.assign(building,info);
    }
    const gates=hall?.bays?.map(b=>{
        const line=state.arena?.systems?.shop?.lines?.find(l=>l.line===b.line);
        return {...b,busy:line ? !!(line.blocked||line.blocking?.length) : !!gateBusy};
    });
    const dispatch=workshopView(state,hall);
    if (!terrain) return {...observed,markers,coverage,dispatch};
    return {...observed,markers,coverage,walls:terrain.walls,
        gate,workshop:shop,gateBusy,gates,dispatch,
        reserved:plot && {...plot.center,width:plot.widthMeters,depth:plot.depthMeters},
        bounds:{left:0,top:0,right:terrain.width,bottom:terrain.height},
        // Unidentified spawn sites are part of the landscape. Never persist a contact or its loot.
        sites:terrain.piles.filter(p=>!inSight(p,coverage))};
}

function projectScene(state, scenario) {
    if (competitive(scenario)) {
        const ffa=scenario===FFA;
        const arena = state.arena;
        if (!arena) return EMPTY_SCENE;
        const carrier = state.artifact?.id.startsWith("artifact:unit:") ? state.artifact.id.slice("artifact:unit:".length) : null;
        const team = state.competitive.team;
        const markers = [{ kind:"center", team, ...arena.base.position, objectId:ffa ? "base:"+team : undefined,
            depotRadius:ffa?undefined:arena.deliveryRadiusMeters, label:"Главный центр" }];
        for (const drone of arena.units) markers.push({ kind:drone.role === "SCOUT" || drone.role === "COLLECTOR" ? drone.role.toLowerCase() : "built",
            ...drone.position, unitId:drone.id, artifact:drone.id === carrier || hasArtifact(drone),
            hull:drone.role === "COLLECTOR" || drone.role === "MEDIUM" ? "m" : drone.role === "LARGE" ? "l" : undefined,
            airborne:ffa ? drone.altitudeMeters != null : drone.role === "SCOUT",
            altitude:drone.altitudeMeters, locator:drone.locator, wave:drone.wave,
            xsHull:drone.model?.xsHull ?? (drone.role === "SCOUT"),
            paint:arena.systems?.units[drone.id]?.paint,ffaParts:drone.model?.parts,
            parts:installedParts(drone.model), battery:drone.model?.battery, team, heading:drone.headingRadians,...weaponPose(drone) });
        for (const enemy of state.opponents) {
            const contact=ffa && state.contacts.find(item=>item.id===enemy.id);
            const affiliation = /^unit:(blue|red|green|amber)-(.*)$/i.exec(enemy.id);
            const scout = affiliation?.[2] === "scout";
            const base = enemy.kind === "CENTER";
            markers.push({ kind:base ? "center" : contact?.recoverable ? "wreck" : "evader", ...enemy.position,
                objectId:enemy.id, isDrone:!base, altitude:enemy.altitudeMeters, airborne:!ffa && affiliation ? scout : undefined,
                width:enemy.widthMeters, depth:enemy.depthMeters, radius:enemy.radiusMeters,
                targetUnitId:contact?.recoverable ? null : ffa ? enemy.id : enemy.id.slice(5),
                artifact:!ffa && enemy.id.slice(5)===carrier, xsHull:contact?.model?.xsHull ?? scout,
                ffaParts:contact?.model?.parts,parts:installedParts(contact?.model), battery:contact?.model?.battery, team:contact ? contact.team : affiliation?.[1].toUpperCase(),
                heading:contact?.headingRadians,...weaponPose(contact),label:base ? "Главный центр" : undefined });
        }
        for (const pile of state.piles) {
            const revealed = state.artifact?.id === "artifact:pile:" + pile.id;
            const kind=({"front-gun":"Орудия","front-art":"Артиллерия",center:"Центр"})[pile.zone];
            const label="Куча "+pile.id+(kind?" · "+kind:"")+
                (ffa && pile.groundMeters!=null?" · "+(+pile.groundMeters.toFixed(1))+" м":"");
            markers.push({kind:"pile", ...pile.position, radius:pile.radiusMeters, artifact:revealed,
                cartHeadingRadians:pile.cartHeadingRadians,asset:partKey(pile.top),zone:pile.zone,label:Number.isFinite(pile.cartHeadingRadians)?"На тележке · "+pile.id:revealed ? "Артефакт" : label, pileId:pile.id,frontRadians:pile.frontRadians});
        }
        const walls = state.objects.filter(item => item.kind === "WALL").map(item => ({
            ...item.position,width:item.widthMeters,height:item.depthMeters,heightMeters:item.heightMeters
        }));
        const aims=ffa && state.phase==="RUNNING"?state.objects.filter(o=>o.kind==="AIM"):[];
        return { markers,walls,systems:arena.systems,aims,hills:ffa && arena.mapWidth===ffaRules.arena.size,localFocus:ffa,bounds:{left:0,top:0,right:arena.mapWidth,bottom:arena.mapHeight} };
    }
    if (scenario === RECOVERY) {
        const markers = [["center", state.center?.position], ["pad", state.recoveryPad], ["relay", state.relay?.position, "relay"],
            ["collector", state.collector?.position, "collector"], ["recovered", state.recovered?.position, "recovered"]]
            .filter(([, point]) => validPoint(point)).map(([kind, point, unitId]) => ({ kind, ...point, unitId, xsHull:kind === "relay",
                airborne:unitId ? kind === "relay" : undefined, altitude:state.relay?.altitudeMeters,
                hull:kind === "collector" ? "m" : undefined }));
        for (const pile of state.piles) markers.push({kind:"pile",...pile.position,pileId:pile.id,radius:pile.radiusMeters,label:"Куча "+pile.id});
        return { markers, walls: state.visibleWalls ?? [] };
    }
    if (scenario === "wave-speedlink") {
        const markers = [["center", state.center?.position], ["pursuer", state.pursuer, "pursuer"],
            ["evader", state.visibleTarget?.position], ["collector", state.collector, "collector"]]
            .filter(([, point]) => validPoint(point)).map(([kind, point, unitId]) => ({ kind, ...point, unitId,
                isDrone:kind === "evader", airborne:unitId ? kind !== "collector" : kind === "evader" ? true : undefined,
                altitude:state.altitudeMeters,xsHull:kind !== "collector",hull:kind === "collector" ? "m" : undefined }));
        const mark = markers.find(item => item.kind === "evader");
        if (mark && state.visibleTarget) Object.assign(mark, {width:state.visibleTarget.widthMeters,
            depth:state.visibleTarget.depthMeters,radius:state.visibleTarget.radiusMeters});
        return { markers, walls: state.visibleWalls ?? [] };
    }
    const assembly = scenario !== "recon";
    const visible = assembly ? state.visiblePile : state.drone?.visibleParts;
    const center = assembly ? state.workshop?.position : state.center?.position;
    const scout = assembly ? state.scout : state.drone?.position;
    const markers = [
        ["center", center], ["scout", scout, "scout"], ["collector", state.collector, "collector"],
        ["built", assembly ? state.assembledDrone?.position : null, scenario === "training-range" ? "combat" : "assembled"]
    ].filter(([, point]) => validPoint(point)).map(([kind, point, unitId]) => ({ kind, ...point, unitId, xsHull:kind === "scout",
        airborne:unitId ? kind !== "collector" : undefined,
        hull:kind === "collector" ? "m" : undefined, heading:kind === "collector" ? state.collectorHeadingRadians : undefined,
        ...weaponPose(kind==="built" ? state.assembledDrone?.weapon : null),
        altitude:kind === "built" ? state.assembledDrone?.altitudeMeters : assembly ? state.scoutAltitudeMeters : state.drone?.altitudeMeters,
        label:kind === "center" ? "Главный центр" : undefined }));
    if (assembly) {
        for (const pile of state.piles) {
            markers.push({ kind: "pile", ...pile.position, radius: pile.radiusMeters, cartHeadingRadians:pile.cartHeadingRadians,asset:partKey(pile.top),label:(Number.isFinite(pile.cartHeadingRadians)?"Тележка ":"Куча ")+pile.id, pileId:pile.id });
        }
        for (const wagon of state.wagons) {
            markers.push({kind:"wagon", ...wagon.position, radius:wagon.radiusMeters, coupledTo:"collector", asset:partKey(wagon.part)});
        }
        if (state.range?.target) {
            const { position, radiusMeters, integrity } = state.range.target;
            markers.push({ kind: "target", ...position, radius: radiusMeters, outline: integrity === 0 });
        }
    } else if (validPoint(visible)) {
        markers.push({ kind: "pile", ...visible, radius: state.drone?.visiblePartsRadiusMeters });
    }
    const walls = state.visibleWalls.filter(
        wall => validPoint(wall) && Number.isFinite(wall.width) && Number.isFinite(wall.height)
    );
    return { markers, walls };
}

function drawMap() {
    const { clientWidth: width, clientHeight: height } = canvas;
    if (!width || !height) return;
    displayedScene=motion.frame(scene,performance.now());
    if (droneModels.panel.open) droneModels.animate(displayedScene.markers.find(m=>markerKey(m)===droneModels.subject));
    if(motion.moving && !animation && !document.hidden) {
        animation=requestAnimationFrame(()=>{animation=null;drawMap();});
    }
    const ratio = window.devicePixelRatio || 1;
    const pixelWidth = Math.round(width * ratio), pixelHeight = Math.round(height * ratio);
    if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
    if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    context.fillStyle = "#101a2b";
    context.fillRect(0, 0, width, height);

    const extents = scene.markers.filter(marker=>!marker.stale).map(marker => {
        const {x,y} = marker;
        const half = footprintScreenBounds(marker,1);
        return {left:x-half.x,right:x+half.x,top:y-half.y,bottom:y+half.y};
    });
    for (const wall of scene.localFocus ? [] : scene.walls) {
        extents.push({
            left: wall.x - wall.width / 2, right: wall.x + wall.width / 2,
            top: wall.y - wall.height / 2, bottom: wall.y + wall.height / 2
        });
    }
    if (scene.bounds && (!scene.localFocus || session?.fitting)) extents.push(scene.bounds);
    overviewToggle.hidden=!extents.length;
    overviewView=null;
    if (!extents.length && !overview.hidden) overview.getContext("2d").clearRect(0,0,overview.width,overview.height);
    mapEmpty.hidden = extents.length !== 0;
    mapActions.hidden = !extents.length;
    if (!extents.length) {
        projection = null;
        mapScale.textContent = "Координаты в метрах";
        return;
    }

    const left = Math.min(...extents.map(item => item.left));
    const right = Math.max(...extents.map(item => item.right));
    const top = Math.min(...extents.map(item => item.top));
    const bottom = Math.max(...extents.map(item => item.bottom));
    const inset = Math.min(height*.48,mapCommandBar.hidden || mapCommandBar.classList.contains("empty") ?
        height*(width<=740 && !android ? .48 : .31) : mapCommandBar.offsetHeight);
    const fitScale = Math.min(Math.max(1, width - 64) / Math.max(25, right - left),
        Math.max(1, height - inset - 64) / Math.max(25, bottom - top));
    if (scene.localFocus && !mapCamera && !session?.fitting) {
        const base=scene.markers.find(m=>m.kind==="center" && m.team===session?.latest?.competitive?.team);
        const initial=Math.max(2.6,Math.min(width,height-inset)/62);
        if (base) mapCamera={x:base.x,y:base.y+inset/(2*initial),scale:initial};
    }
    const  {x:mapX, y:mapY, scale} = mapCamera ?? {x:(left + right) / 2, y:(top + bottom) / 2+inset/(2*fitScale), scale:fitScale};

    const minX = mapX - width / (2 * scale);
    const minY = mapY - height / (2 * scale);
    projection = { minX, minY, scale };
    mapZoomIn.disabled = scale >= 64;
    mapZoomOut.disabled = scale <= .25;
    const xAt = x => (x - minX) * scale;
    const yAt = y => (y - minY) * scale;
    if (!overview.hidden) {
        const bounds = overviewGesture?.view.bounds ?? scene.bounds ?? {
            left:Math.min(left,...(scene.coverage??[]).map(c=>c.x-c.radius)),
            right:Math.max(right,...(scene.coverage??[]).map(c=>c.x+c.radius)),
            top:Math.min(top,...(scene.coverage??[]).map(c=>c.y-c.radius)),
            bottom:Math.max(bottom,...(scene.coverage??[]).map(c=>c.y+c.radius))
        };
        const rendered=drawOverview(overview,displayedScene,bounds,{minX,minY,scale,width,height},mapSelection,inspectedKey);
        if (rendered) overviewView={...rendered,bounds};
    }
    const target = 66 / scale;
    const magnitude = 10 ** Math.floor(Math.log10(target));
    const grid = [1, 2, 5, 10].find(step => step * magnitude >= target) * magnitude;
    mapScale.textContent = `${grid} м на клетку`;
    context.save();
    context.fillStyle="#142a48";
    if (scene.bounds) {
        const {left,top,right,bottom}=scene.bounds;
        context.fillRect(xAt(left),yAt(top),(right-left)*scale,(bottom-top)*scale);
    } else context.fillRect(0,0,width,height);
    if (scene.bounds) {
        const {left,top,right,bottom}=scene.bounds;
        context.save();
        context.beginPath();context.rect(xAt(left),yAt(top),(right-left)*scale,(bottom-top)*scale);context.clip();
        context.fillStyle="#86c8ff55";
        const step=grid/4;
        for(let x=Math.ceil(minX/step)*step;xAt(x)<width;x+=step)
            for(let y=Math.ceil(minY/step)*step;yAt(y)<height;y+=step) context.fillRect(xAt(x),yAt(y),1.3,1.3);
        context.restore();
    }
    context.strokeStyle = "#4e8ac538";
    context.fillStyle = "#c5cfe3";
    context.font = '11px "IBM Plex Mono", Consolas, monospace';
    context.lineWidth = 1;
    context.beginPath();
    for (let x = Math.ceil(minX / grid) * grid; xAt(x) < width; x += grid) {
        context.moveTo(xAt(x), 0);
        context.lineTo(xAt(x), height);
        if (!scene.bounds || x>=0 && x<=scene.bounds.right) context.fillText(x.toFixed(0), xAt(x) + 4, 14);
    }
    for (let y = Math.ceil(minY / grid) * grid; yAt(y) < height; y += grid) {
        context.moveTo(0, yAt(y));
        context.lineTo(width, yAt(y));
        if (yAt(y) > 24 && (!scene.bounds || y>=0 && y<=scene.bounds.bottom)) context.fillText(y.toFixed(0), 8, yAt(y) - 4);
    }
    context.stroke();
    context.strokeStyle = "#7083a4";
    context.setLineDash([6, 3, 1, 3]);
    context.beginPath();
    if (xAt(0) >= 0 && xAt(0) <= width) {
        context.moveTo(xAt(0), 0);
        context.lineTo(xAt(0), height);
    }
    if (yAt(0) >= 0 && yAt(0) <= height) {
        context.moveTo(0, yAt(0));
        context.lineTo(width, yAt(0));
    }
    context.stroke();
    context.setLineDash([]);

    // A selected drone's route follows the authoritative queue, including edits by a co-pilot.
    let orders=session ? mapOrders(session.latest,session.mapReceipts,mapSelection,Date.now()) : [];
    for (const id of mapSelection) {
        const book=session?.sensorDetails?.get(id)?.orders;
        if(!book || !Array.isArray(book.queue))continue;
        orders=orders.filter(order=>order.unitId!==id);
        for(const entry of runningOrders(book)) orders.push({...entry,unitId:id,active:true});
        for(const entry of book.queue) orders.push({...entry,unitId:id,active:false});
    }
    drawTacticalMap(context,displayedScene,{xAt,yAt,scale,width,height},mapSelection,orders,inspectedKey);
    context.restore();

    if (mapDestination && performance.now() < mapDestination.expires) {
        const x = xAt(mapDestination.x), y = yAt(mapDestination.y);
        context.beginPath();
        context.arc(x, y, 9, 0, Math.PI * 2);
        context.moveTo(x - 4, y); context.lineTo(x + 4, y);
        context.moveTo(x, y - 4); context.lineTo(x, y + 4);
        context.strokeStyle = "#83f7b3";
        context.lineWidth = 1.5;
        context.stroke();
    }
    if (mapGesture?.type === "select" && mapGesture.dragging) {
        const area = rectangle(mapGesture.start, mapGesture.end);
        context.fillStyle = "rgba(110, 233, 178, .18)";
        context.strokeStyle = "#83f7b3";
        context.lineWidth = 1;
        context.fillRect(area.left, area.top, area.width, area.height);
        context.strokeRect(area.left, area.top, area.width, area.height);
    }
}

function text(tag, value, className) {
    const element = document.createElement(tag);
    element.textContent = value;
    if (className) element.className = className;
    return element;
}

function renderLegend() {
    const keys = new Set(scene.markers.filter(marker=>!unitMarker(marker)).map(marker => marker.kind));
    for (const marker of scene.markers.filter(unitMarker)) {
        if (marker.stale) { keys.add("reported"); continue; }
        if (marker.kind === "wreck") { keys.add("wreck"); continue; }
        if (walkingXS(marker)) { keys.add("spider"); continue; }
        const mods = unitSymbol(marker);
        keys.add(mods.air === true ? "air" : mods.air === false ? mods.grip ? "grip" : "ground" : "drone");
        for (const key of ["locator","wave","weapon"]) if (mods[key]) keys.add(key);
    }
    if (scene.markers.some(marker => marker.artifact)) keys.add("artifact");
    if (scene.walls.length) keys.add("wall");
    if (scene.hills) keys.add("slope");
    if (session?.mapReceipts.size || session?.latest?.active || session?.latest?.arena?.units.some(unit=>unit.activeOrderId!=null)) keys.add("order");
    if (mapSelection.size) keys.add("selected");
    const signature=[...keys].join();
    if (legend.dataset.symbols===signature) return;
    legend.dataset.symbols=signature;
    const items = [...keys].map(key => {
        const [name] = MAP_SYMBOLS[key];
        const item = document.createElement("li");
        const icon = document.createElement("canvas");
        icon.className="legend-symbol";
        legendSymbol(icon,key);
        icon.setAttribute("aria-hidden","true");
        item.append(icon,name);
        return item;
    });
    legend.replaceChildren(...items);
}

function stateRows(rows) {
    const list = document.createElement("dl");
    list.className = "state-list";
    for (const [key, value] of rows) {
        const row = document.createElement("div");
        row.className = "state-row";
        row.append(text("dt", key), text("dd", value));
        list.append(row);
    }
    return list;
}

function partNames(parts = []) {
    return parts.map(part => `${PART_NAME[part.type] ?? part.type} ${part.condition}%`).join(", ") || "—";
}

function partDetail(part) {
    const dimensions = part.dimensions;
    const size = dimensions ? ` · ${dimensions.lengthMeters.toFixed(2)} × ${dimensions.widthMeters.toFixed(2)} × ${dimensions.heightMeters.toFixed(2)} м` : "";
    return `${partNames([part])} · ${part.massKg.toFixed(2)} кг${size}`;
}

function updatePartChoices(container, parts, defaultChecked = false) {
    const signature = parts.map(part => `${part.id}:${part.condition}`).join(",");
    if (signature === container.dataset.signature) return;
    const previous = new Map([...container.querySelectorAll("input")].map(input => [input.value, input.checked]));
    container.replaceChildren(...parts.map(part => {
        const label = document.createElement("label");
        const input = document.createElement("input");
        input.type = "checkbox";
        input.value = part.id;
        input.checked = previous.get(part.id) ?? defaultChecked;
        label.append(input, document.createTextNode(`${part.id} · ${partDetail(part)}`));
        return label;
    }));
    container.dataset.signature = signature;
}

function renderState(state, scenario) {
    scene = state ? observation(state, scenario) : EMPTY_SCENE;
    motion.update(scene,performance.now());
    if (fieldDialog.open) renderLegend();
    drawMap();
}

function endPolling() {
    resetMapInput();
    if (session) {
        const current = session;
        production.close();
        session = null;
        clearTimeout(current.timer);
        current.controller.abort();
        releaseSpeedlink(current);
    }
}

function feedback(message, tone = "") {
    mapFeedback(message,tone);
}

function updateCampaign(current, state) {
    if (state?.competitive) state = null;
    campaignStats.closest("section").hidden = !state;
    nextMissionButton.hidden = true;
    if (!state) return;
    const key = "w22ndc-campaign:" + new URL(current.server).origin;
    if (!campaignLog.has(key)) {
        let saved = {};
        try {
            const data = JSON.parse(localStorage.getItem(key));
            if (data && typeof data === "object" && !Array.isArray(data)) saved = data;
        } catch { /* Stats still work in memory. */ }
        campaignLog.set(key, saved);
    }
    const log = campaignLog.get(key);
    const finished = state.phase === "SUCCEEDED" || state.phase === "FAILED";
    const attempt = current.id + ":" + current.scenario;
    if (finished && !Object.hasOwn(log, attempt) && log[current.id]?.mission !== current.scenario) {
        log[attempt] = {mission:current.scenario, phase:state.phase};
        try { localStorage.setItem(key,JSON.stringify(log)); } catch { /* Stats still work in memory. */ }
    }
    const results = Object.values(log).filter(entry => campaignOptions.some(option => option.value === entry?.mission));
    const wins = new Set(results.filter(r => r?.phase === "SUCCEEDED").map(r => r.mission));
    const losses = results.filter(r => r?.phase === "FAILED").length;
    const index = campaignOptions.findIndex(opt => opt.value === current.scenario);
    const next = campaignOptions[index + 1];
    const summary = [
        ["Текущая миссия", index + 1 + " / " + campaignOptions.length],
        ["Пройдено", wins.size + " / " + campaignOptions.length],
        ["Неудачных попыток", losses]
    ];
    renderMetrics(campaignStats, summary);
    nextMissionButton.hidden = !next || state.phase !== "SUCCEEDED" || current.observe || (current.lobby && !menu.host(current));
    nextMissionButton.disabled = !!creation;
    nextMissionButton.textContent = next ? "Далее · " + next.textContent : "";
}

function renderMetrics(list, summary) {
    const signature = JSON.stringify(summary);
    if (list.dataset.signature === signature) return;
    list.dataset.signature = signature;
    list.replaceChildren(...summary.map(([label, value]) => {
        const cell = document.createElement("div");
        cell.append(text("dt", label), text("dd", String(value)));
        return cell;
    }));
}

function newMatchStats() {
    return {firstTick:null, lastTick:0, seen:new Set(), orders:0};
}

const TEAM_NAME = {BLUE:"Синие", RED:"Красные",GREEN:"Зелёные",AMBER:"Янтарные"};
const END_REASON = {CONNECTION_LOST:"Ни один командующий стороны не вернулся за 60 секунд.",CENTERS_DESTROYED:"Уничтожены главные центры остальных сторон.",ROOM_CLOSED:"Создатель закрыл комнату.",DELIVERED:"Артефакт доставлен на базу.", OPPONENT_RESIGNED:"Одна из сторон сдалась.",
    TIME_LIMIT:"Истекло время матча.", COLLECTORS_DISABLED:"Сборщики обеих сторон обездвижены."};

function renderMatchResult(current, state) {
    const finished = ["SUCCEEDED","FAILED","DRAW"].includes(state?.phase);
    const show = finished && resultPanel.hidden;
    pvpReturn.hidden = !finished || !state?.competitive;
    resultPanel.hidden = !finished;
    if (!finished) return;
    if (resultPanel.dataset.outcome !== state.phase) {
        resultPanel.dataset.outcome = state.phase;
        resultEmblem.textContent = {SUCCEEDED:"✓", FAILED:"×", DRAW:"="}[state.phase];
    }
    const match = state.competitive;
    const mission = missionOptions.find(option => option.value === current.scenario)?.textContent;
    resultTitle.textContent = match ? "Матч завершён" : "Миссия завершена · " + mission;
    const reason = match && END_REASON[match.end];
    const winner = match?.winner ? "Победитель — " + TEAM_NAME[match.winner] : state.phase === "DRAW" ? "Ничья" : "Комната закрыта";
    resultSummary.textContent = match ? winner + (reason ? ". " + reason : "")
        : state.phase === "SUCCEEDED" ? "Цель выполнена." : "Связь с главным центром потеряна.";
    const stats = current.matchStats;
    const info = [];
    if (stats.firstTick !== null) {
        const seconds = Math.max(0, Math.floor((stats.lastTick - stats.firstTick) / 60));
        const elapsed = Math.floor(seconds / 60) + " мин " + seconds % 60 + " с";
        info.push(["Время наблюдения", elapsed], ["Замечено объектов", stats.seen.size]);
    }
    if (!current.observe) info.push(["Приказы этого клиента", stats.orders]);
    renderMetrics(resultStats, info);
    resultStats.hidden = info.length === 0;
    if (show && (!match || root.dataset.screen!=="room")) {
        showBattleScreen("field");
        resultPanel.scrollIntoView({block:"start"});
    }
    if (!match && current.lobby && !nextMissionButton.hidden && current.completed!==current.scenario) {
        const completed=current.completed=current.scenario;
        // Keep the result readable before returning everyone to the same room.
        setTimeout(()=>{
            if(session===current && current.scenario===completed && !nextMissionButton.hidden) nextMissionButton.click();
        },4000);
    }
}

function validServerInput() {
    if (gameServerOrigin(serverInput.value)) return true;
    document.querySelector("#settings").click();
    return false;
}

function updateLobbyMode() {
    const selected = form.elements.mission.value;
    const pvp = competitive(selected);
    if (!pvp) lastCampaignMission = selected;
    const mode = pvp?"pvp":"campaign";
    if (pvp) form.elements.pvpScenario.value=selected;
    if (form.elements.lobbyMode.value !== mode) form.elements.lobbyMode.value = mode;
    for (const option of form.elements.lobbyMode) option.disabled = !!creation;
    form.elements.mission.disabled = !!creation;
    form.elements.pvpScenario.disabled = !!creation;
    scenarioField.hidden = pvp;
    pvpMode.hidden = !pvp;
    menu.mode();
}

function updateControls() {
    if (!creation && pendingRoomInvitation) {
        const {code, usePublicServer} = pendingRoomInvitation;
        pendingRoomInvitation = null;
        form.elements.roomCode.value = code;
        if (usePublicServer) form.elements.server.value = PUBLIC_SERVER;
        queueMicrotask(() => void joinByCode());
    }
    const state = session?.latest;
    if(!session) {
        if(fieldDialog.open)fieldDialog.close();
        delete root.dataset.screen;
    }
    root.dataset.view = session ? "game" : "lobby";
    form.hidden = !!session;
    dashboard.hidden = !session;
    disconnectButton.hidden = !session;
    disconnectButton.disabled = !!session?.leaving || !!session?.changingTeam;
    disconnectButton.textContent = session?.observe ? "Выйти из просмотра" : "Покинуть комнату";
    updateRoomTools();
    renderCompetitiveHud(state);
    ffaLobby.hidden = true;
    if (state?.phase==="WAITING" && session.lobby) {
        resignMatch.hidden=true;
        menu.stage(session);
        return;
    }
    if (android) {
        updateObserverControls(state);
        return;
    }
    if (session?.scenario!==FFA && unit.dataset.ffa) {
        delete unit.dataset.ffa;
        unit.replaceChildren(...unitOptions.map(([value,label])=>new Option(label,value)));
        unit.value=session?.scenario===RECOVERY?"RELAY":"SCOUT";
    }
    if (session?.scenario===FFA) {
        updateFfaControls(state);
        updateMapControls();
        return;
    }
    updateLobbyMode();
    handoffSlot.disabled = !!session?.sending;
    findRoomsButton.disabled = joinRoomButton.disabled = !!creation;
    if (session?.scenario === PVP) {
        updateCompetitiveControls(state);
        updateMapControls();
        return;
    }
    resignMatch.hidden = true;
    const pursuit = session?.scenario === "wave-speedlink";
    const recovery = session?.scenario === RECOVERY;
    const assembly = !!session && session.scenario !== "recon" && !pursuit && !recovery;
    const range = session?.scenario === "training-range";
    const running = state?.phase === "RUNNING" && state.centerOnline;
    const showCommands = running && !session.observe;
    const piloting = recovery && session.speedlink?.control;
    const optionEnabled = {
        SCOUT: !recovery && !pursuit && (assembly ? !!state?.scout : !!state?.droneLinked),
        PURSUER: pursuit && !session.speedlink?.control && !!state?.pursuer && state.speedlinkLinked !== false,
        COLLECTOR: !!state?.collector,
        COMBAT: range && !!state?.assembledDrone,
        RELAY: recovery && !piloting && !!state?.relay?.speedlinkLinked,
        RECOVERED: recovery && state?.stage === "RETURN"
    };
    for (const option of unit.options) {
        option.hidden = !optionEnabled[option.value];
        option.disabled = option.hidden;
    }
    if (state && !optionEnabled[unit.value]) unit.value = Object.keys(optionEnabled).find(key => optionEnabled[key]) ?? "SCOUT";
    const canSend = showCommands && !session.sending;
    const manual = canSend && optionEnabled[unit.value];
    controls.hidden = !state || !running || session.observe && !pursuit && !recovery;
    commandRow.hidden = !showCommands;
    recoveryControls.hidden = !showCommands || !recovery || !state?.spares?.length || !state.recovered;
    if (!recoveryControls.hidden) updatePartChoices(spareChoices, state.spares, true);
    repairButton.disabled = !canSend || !state?.canRepair || !spareChoices.querySelector("input:checked");
    newMissionButton.disabled = !!creation;
    unit.disabled = !canSend;
    updateMapControls();
    speedlinkControls.hidden = !pursuit && !recovery || !running;
    speedlinkInputs.hidden = !session?.speedlink?.control || !session.speedlink.stream;
    startControl.hidden = !!session?.observe;
    startControl.disabled = startObserve.disabled = !!(session?.speedlinkOpening
        || recovery && !state?.relay?.speedlinkLinked);
    closeLink.disabled = !session?.speedlink;
    if (!state) return;

    missionGoal.textContent = state.phase === "FAILED" ? "Связь с главным центром потеряна."
        : pursuit ? (state.phase === "SUCCEEDED" ? "Цель догнали."
            : session.observe ? "Захват засчитывается после полусекунды в пределах 2 м от цели."
                : "Держитесь в 2 м от цели полсекунды. Управление стрелками или WASD, высота Q и E.")
        : recovery ? GOAL[state.stage]
        : assembly ? ((GOAL[state.stage] ?? "") + (session?.scenario === "part-condition" && running
            ? ` Для сборки нужны детали в состоянии от ${state.requiredPartCondition}%.` : ""))
        : state.phase === "SUCCEEDED" ? "Куча обнаружена сканированием."
            : "Выберите разведдрон, подлетите к сиреневой стопке и нажмите «Сканировать».";
    const eligible = {DEPLOY_COLLECTOR:!state.collector};
    for (const button of orderButtons) {
        button.hidden = !assembly || !eligible[button.dataset.order];
        button.disabled = !manual;
    }
}

function updateObserverControls(state) {
    updateLobbyMode();
    newMissionButton.disabled = findRoomsButton.disabled = joinRoomButton.disabled = !!creation;
    if (session?.scenario===FFA && state?.phase==="WAITING") updateFfaLobby(session,state);
    updateMapControls();
}

function competitiveStatus(state) {
    if (state.phase === "ELIMINATED") return "Главный центр потерян";
    if (state.phase === "SUCCEEDED") return "Победа";
    if (state.phase === "FAILED") return state.competitive.winner ? "Поражение" : "Комната закрыта";
    return PHASE_NAME[state.phase];
}

function hasArtifact(collector) {
    return collector?.heldPart?.type === "ARTIFACT" || collector?.cargo.some(part => part.type === "ARTIFACT");
}

function inDepot(position, arena) {
    return Math.hypot(position.x-arena.base.position.x,position.y-arena.base.position.y) <= arena.deliveryRadiusMeters;
}

function renderCompetitiveHud(state) {
    pvpHud.hidden = !state?.competitive || state.phase !== "RUNNING";
    if (pvpHud.hidden) return;
    const scout = session.scenario===FFA?state.arena?.units.find(item=>item.id===unit.value):competitiveActor(state,"SCOUT");
    const collector = competitiveActor(state,"COLLECTOR");
    const seconds = state.arena && Math.ceil(state.arena.remainingTicks/60);
    pvpClock.hidden = session.scenario === FFA;
    pvpSide.textContent = TEAM_NAME[state.competitive.team];
    pvpSide.dataset.team = state.competitive.team;
    pvpClock.textContent = seconds == null ? "Время —" : Math.floor(seconds/60) + ":" + String(seconds%60).padStart(2,"0");
    pvpAmmo.textContent = session.scenario===FFA && scout?.rounds==null ? "Центр "+(state.arena?.baseHealth ?? "—") : scout?.rounds==null?"Локатор недоступен":"Боезапас "+ammunition(scout,undefined,session.scenario);
    const load = collector?.heldPart?.type === "ARTIFACT";
    const unload = collector && hasArtifact(collector) && inDepot(collector.position,state.arena);
    pvpCargo.hidden = session.scenario===FFA || session.observe || !(load || unload);
    pvpCargo.disabled = !!session.sending || collector?.activeOrderId != null;
    pvpCargo.dataset.order = load ? "PUT_CARGO" : "UNLOAD";
    pvpCargo.textContent = load ? "Погрузить артефакт" : "Сдать артефакт";
}

function competitiveGoal(state, collector) {
    if (state.phase === "WAITING") return "Поделитесь ключом комнаты со вторым игроком.";
    if (state.phase !== "RUNNING") return competitiveStatus(state);
    if (!state.arena) return "Нет свежего обзора. Дождитесь восстановления связи с локатором.";
    if (collector?.heldPart?.type === "ARTIFACT") return "Артефакт в захвате. Погрузите его в кузов.";
    if (hasArtifact(collector)) return "Артефакт в кузове. Прикройте сборщика, верните его в круг своей базы и сдайте груз.";
    if (state.artifact?.id.startsWith("artifact:unit:")) return "Носитель противника обнаружен. Перехватите его до возвращения на базу.";
    if (state.artifact) return "Артефакт обнаружен. Подведите сборщика к отмеченной куче и возьмите груз.";
    return "Проверьте центральный проход или фланги локатором. Сигнал артефакта появляется при сближении.";
}

function updateCompetitiveControls(state) {
    const running = state?.phase === "RUNNING";
    const control = running && !session.observe && !session.sending;
    const collector = competitiveActor(state,"COLLECTOR");
    const usable = [...unit.options].filter(option => Object.hasOwn(PvPRoles,option.value));
    for (const option of unit.options) {
        option.hidden = !usable.includes(option);
        option.disabled = !competitiveActor(state,PvPRoles[option.value]);
    }
    if (!competitiveActor(state)) unit.value = usable.find(option => !option.disabled)?.value ?? "SCOUT";
    controls.hidden = !state || session.observe || !running && state.phase !== "WAITING";
    speedlinkControls.hidden = speedlinkInputs.hidden = true;
    repairButton.disabled = true;
    recoveryControls.hidden = true;
    unit.disabled = !control;
    newMissionButton.disabled = !!creation;
    if (!state) return;
    missionGoal.textContent = competitiveGoal(state,collector);
    commandRow.hidden = true;
}


function updateFfaLobby(current,state) {
    if(current.lobby) {menu.stage(current);return;}
    const slots=current.ffaSlots ?? [];
    const occupied=slots.filter(slot=>slot.occupied).length;
    const host=state.competitive.team===(current.roomOwner ?? "BLUE") && !current.observe;
    ffaLobby.hidden=false;
    ffaStart.hidden=!host;
    ffaStart.disabled=occupied<2 || current.sending;

    ffaLobbyStatus.textContent=host?"Пригласите участников. Для запуска нужно не меньше двух игроков.":"Матч запускает создатель комнаты.";

}

function updateFfaControls(state) {
    const current=session;
    const running=state?.phase==="RUNNING";
    const active=running&&!current.observe;
    const allowed=active&&!current.sending;
    const arena=state?.arena;
    const units=arena?.units??[];
    const values=units.map(actor=>actor.id);
    const old=unit.value;
    if (!unit.dataset.ffa || [...unit.options].map(option=>option.value).join(",")!==values.join(",")) {
        unit.dataset.ffa="1";
        unit.replaceChildren(...units.map(actor=>{
            const hull=actor.model?.parts?.find(k=>k.startsWith("hull-"));
            const prefix=hull?hull.slice(5).toUpperCase():FFA_UNIT[actor.role]??"Дрон";
            return new Option(prefix+" · "+actor.id,actor.id);
        }));
        if(values.includes(old)) unit.value=old;
    }
    const actor=units.find(item=>item.id===unit.value);
    controls.hidden=!active;
    recoveryControls.hidden=true;
    unit.disabled=!allowed;
    speedlinkControls.hidden=!active||!actor?.wave;
    speedlinkInputs.hidden=speedlinkControls.hidden||!current.speedlink?.control;
    startControl.hidden=actor?.altitudeMeters==null;
    startControl.disabled=!allowed||!!current.speedlinkOpening;
    startObserve.disabled=!allowed||!!current.speedlinkOpening;
    closeLink.disabled=!current.speedlink;
    if (state?.phase==="WAITING") updateFfaLobby(current,state);
    missionGoal.textContent=state?.phase==="ELIMINATED"?"Ваш центр уничтожен. Остальные стороны продолжают матч."
        :running?"Уничтожьте главные центры соперников. Отвезите детали к цеху и освободите выезд перед сборкой.":"";
    commandRow.hidden=true;

}

ffaStart.addEventListener("click",async()=>{
    const current=session;
    if (!current || ffaStart.disabled || current.sending) return;
    current.sending=true;
    updateFfaLobby(current,current.latest);
    reportRoomAction("");
    try {
        await gameRequest("/start-match",current,"POST");
        await refreshLocatorView(current);
    } catch (error) {
        if (session===current) reportRoomAction(error.status===409?"Проверьте готовность участников.":error.message);
    } finally {
        current.sending=false;
        if (session === current) updateControls();
    }
});

function failMessage(code, reason) {
    if (reason === "SLOT_OCCUPIED" || reason === "ROOM_FULL_OR_ENDED") return "Место занято или игра завершена";
    if (reason === "NO_LINK") return "Дрон вне зоны связи";
    if (reason === "MISSION_ENDED") return "Миссия уже завершена";
    if (reason === "UNIT_BUSY") return "Юнит выполняет другой приказ";
    if (reason === "COMMAND_CONFLICT") return "В этот же тик союзник отдал несовместимый приказ";
    if (reason === "ORDER_QUEUE_FULL" || reason === "INBOX_FULL") return "Очередь приказов заполнена";
    if (reason === "INVALID_ORDER") return "Сервер отклонил параметры приказа";
    if (code === 401) return "Токен игрока отклонён";
    if (code === 404) return "Игра не найдена. Проверьте приглашение и сервер.";
    if (code === 400) return "Проверьте адрес сервера и ID игры";
    if (code === 403) return "Доступ отклонён";
    return "Игровой сервер временно недоступен";
}

async function gameRequest(path, connection, method = "GET", order, attempts=2, signal=connection.controller.signal) {
    signal.throwIfAborted();
    const query = { server: connection.server, mission: connection.scenario };

    const headers = {};
    if (connection.id) {
        query.id = connection.id;
        if (connection.token) headers.Authorization = "Bearer " + connection.token;
    }
    if (order) headers["Content-Type"] = "application/json";
    const transport = web?.requestOnSite ?? (android ? requestOnAndroid : null);
    const response = transport
        ? await transport(path, connection, method, order)
        : await fetch(path + "?" + new URLSearchParams(query), {
            method, headers, signal: connection.controller.signal, cache: "no-store",
            body: order ? JSON.stringify(order) : undefined
        });
    if (!response.ok) {
        const body = await response.json().catch(() => ({}));
        if (attempts && response.status===429 && body.error==="ORDER_RATE_LIMIT" && Number.isFinite(body.retryAfterMs)) {
            await new Promise(resolve=>setTimeout(resolve,Math.min(1100,Math.max(1,body.retryAfterMs))+5));
            connection.controller.signal.throwIfAborted();
            return gameRequest(path,connection,method,order,attempts-1,signal);
        }
        const error = new Error(failMessage(response.status, body.error));
        error.status = response.status;
        error.code = body.error;
        throw error;
    }
    return response.status === 204 ? null : response.json();
}

function showSnapshot(current, state) {
    current.latest = state;
    const outcome=state?.lastOutcome;
    if(outcome?.orderId && current.lastOrderResult!==outcome.orderId) {
        current.lastOrderResult=outcome.orderId;
        if(!mapMode && MATCH_OUTCOME[outcome.outcome]) mapFeedback(MATCH_OUTCOME[outcome.outcome]);
    }
    updateCampaign(current, state);
    renderMatchResult(current, state);
    renderState(state && current.live ? { ...state, ...current.live } : state, current.scenario);
    updateControls();
}

function releaseSpeedlink(current) {
    const channel = current.speedlink;
    current.speedlink = null;
    current.live = null;
    if (channel) current.speedlinkClosed = channel.close();
    return current.speedlinkClosed;
}

async function openSpeedlink(current, control) {
    if (!current || control && (current.observe || android) || current.speedlinkOpening || current.speedlink?.control === control) return;
    current.speedlinkOpening = true;
    updateControls();
    let channel;
    try {
        await releaseSpeedlink(current);
        if (session !== current || current.latest?.phase !== "RUNNING" || android && control) return;
        const id = current.scenario === FFA ? current.latest.arena?.units.find(actor=>actor.id===unit.value&&actor.wave)?.id
            : current.scenario === RECOVERY ? "relay"
            : current.latest.units.find(unit => unit.abilities.includes("WAVESPEEDLINK"))?.id;
        if (!id) throw new Error("У игрока нет дрона с WaveSpeedlink");
        channel = new Speedlink(current, id, control, false, {
            frame(data) {
                if (session !== current || current.speedlink !== channel || !current.latest) return;
                if (current.scenario===FFA) {
                    const arena=current.latest.arena;
                    const position=data.pursuer;
                    if (arena&&position && data.tick>=current.latest.tick) renderState({...current.latest,tick:data.tick,
                        arena:{...arena,units:arena.units.map(actor=>actor.id===id ?
                            {...actor,...data.weapon,position,altitudeMeters:data.altitudeMeters??actor.altitudeMeters}:actor)}},FFA);
                    return;
                }
                current.live = current.scenario === RECOVERY
                    ? data.pursuer && current.latest.relay ? {
                        relay: { ...current.latest.relay, position: data.pursuer, altitudeMeters: data.altitudeMeters }
                    } : null
                    : id==="combat" && data.pursuer && current.latest.assembledDrone ? {
                        tick:data.tick,assembledDrone:{...current.latest.assembledDrone,position:data.pursuer,
                            altitudeMeters:data.altitudeMeters, weapon:{...current.latest.assembledDrone.weapon,...data.weapon}}
                    } : data;
                renderState({ ...current.latest, ...current.live }, current.scenario);
            },
            ready() {
                if (session !== current || current.speedlink !== channel) return;
                feedback("WaveSpeedlink подключён");
                updateControls();
            },
            phase(value) {
                if (session !== current || current.speedlink !== channel) return;
                current.latest = { ...current.latest, phase: value };
                feedback(value === "SUCCEEDED" && current.scenario === "wave-speedlink" ? "Цель догнали" : "Миссия завершена");
                showSnapshot(current, current.latest);
            },
            error(message) {
                if (session === current && current.speedlink === channel) feedback(message, "error");
            },
            closed() {
                if (session !== current || current.speedlink !== channel) return;
                current.speedlink = null;
                current.live = null;
                updateControls();
            }
        });
        current.speedlink = channel;
        feedback("Подключаем WaveSpeedlink…");
    } catch (error) {
        if (session === current) feedback(error.message, "error");
    } finally {
        current.speedlinkOpening = false;
        if (session === current) updateControls();
    }
}

async function poll(current) {
    let nextDelay = 500;
    try {
        const state = await refreshLocatorView(current);
        if (session !== current) return;
        if (!state) return;
        status(state.phase === "RUNNING" ? "Подключено" : state.phase==="WAITING"?"Ожидание игроков":state.competitive ? competitiveStatus(state) : "Миссия завершена", "live");
        if (state.phase !== "WAITING" && (state.competitive || !current.slotsPhase || crewPanel.open ||
            mcpPanel.open && !mcpPanel.hidden && mcpPanel.closest("dialog").open) && Date.now() >= (current.nextRoster ?? 0)) {
            current.nextRoster=Date.now()+(current.crew?.commanders.length>1?1000:2500);
            void refreshRoomSlots(current);
        }
        if (state.phase === "WAITING") {
            await refreshRoomSlots(current);
            if (session!==current) return;
            current.timer = setTimeout(() => poll(current),nextDelay);
            return;
        }
        if (state.phase !== "RUNNING") {
            if (state.phase === "ELIMINATED") {
                current.timer=setTimeout(()=>poll(current),1500);
                return;
            }
            if (state.competitive || state.phase === "FAILED") return;
            current.timer = setTimeout(() => poll(current), 1200);
            return;
        }
        if (current.scenario === "wave-speedlink" && !current.observe && !android && !current.speedlinkStarted && current.latest?.speedlinkLinked) {
            current.speedlinkStarted = true;
            openSpeedlink(current, !current.observe);
        }
    } catch (error) {
        if (session !== current) return;
        if(current.changingTeam){current.timer=setTimeout(()=>poll(current),500);return;}
        const retry = !error.status || error.status >= 500 || error.status === 429;
        if (!retry) {
            if ([401,403,404].includes(error.status)) forget(current);
            endPolling();
            offerResume();
            void menu.load();
        }
        showSnapshot(current, null);
        status(retry ? "Телеметрия временно недоступна. Повторяем запрос." : error.message, "error");
        nextDelay = 2000;
    }
    if (session === current) current.timer = setTimeout(() => poll(current), nextDelay);
}

async function refreshLocatorView(current) {
    const generation = ++current.viewGeneration;
    const summary = await gameRequest("/state", current);
    const scenario = summary?.objectives?.[0]?.id;
    if ((summary?.mode !== "campaign" && summary?.mode !== "pvp" && summary?.mode !== FFA) || !Object.hasOwn(PHASE_NAME, summary.phase)
            || !missionOptions.some(opt => opt.value === scenario)) {
        const error = new Error("Для подключения нужен игровой сервер с API v2");
        error.status = 400;
        throw error;
    }
    if (session !== current || generation < current.appliedView) return current.latest;
    if (current.scenario !== scenario || summary.phase !== "RUNNING") {
        const feed = current.sensorFeed;
        current.sensorFeed = null;
        feed?.close();
        current.waveAt = 0;
        current.waveGroups = [];
        current.otherGroups = [];
        current.waveOrders=null;current.waveOnly=false;
        current.sensorSummary = null;
        current.sensorDetails = null;
        current.retryFeed = 0;
    }
    if (current.scenario !== scenario) {
        // Never offer last mission's readiness while fetching the new roster.
        current.slotsPhase=current.roster=current.crew=current.lobby=current.roomPreview=current.slots=null;
        current.legacySensors = false;
        resetMapInput();
        releaseSpeedlink(current);
        current.speedlinkStarted = false;
        current.locators.clear();
        current.layout=null;current.lastOrderResult=null;
        current.mapReceipts.clear();
        current.dispatcher=new OrderDispatcher();
        current.latest = null;
        current.matchStats = newMatchStats();
        resultPanel.hidden = true;
        scanPanel.hidden = true;
    }
    if (summary.phase==="RUNNING" && current.layout==null && current.server !== fieldUnavailableOn) {
        try { current.layout=await gameRequest("/field",current); }
        catch(error) { if (error.status!==404) throw error; current.layout=false; }
        if (session!==current || generation<current.appliedView) return current.latest;
    }
    const observations = [];
    if (summary.phase === "RUNNING" && !current.legacySensors) {
        try {
            const live=current.sensorFeed && current.waveAt && performance.now()-current.waveAt<1400;
            if(!live || !current.waveOnly){
                const data=await gameRequest("/observations",current);
                if (session!==current || generation<current.appliedView) return current.latest;
                current.otherGroups=data.observations.filter(g=>g.channel!=="WAVE");
                current.waveOnly=data.observations.length>0 && !current.otherGroups.length;
                if(!live && !(current.waveAt && performance.now()-current.waveAt<1400))
                    current.waveGroups=data.observations.filter(g=>g.channel==="WAVE");
            }
            current.sensorSummary=summary;
            if (current.waveGroups?.length && !current.sensorFeed && Date.now()>=(current.retryFeed??0)) startSensorFeed(current);
            fillSensorData(current,observations);
        } catch(error) {
            if (error.status!==404) throw error;
            current.legacySensors=true;
        }
    }
    if (summary.phase === "RUNNING" && current.legacySensors) {
        const listing = await gameRequest("/locators", current);
        for (const id of listing.locators) current.locators.add(id);
        const candidates = [...current.locators];
        const reports = await Promise.all(candidates.map(async id => {
            try { return await gameRequest("/locator-view/" + encodeURIComponent(id), current); }
            catch (error) { if (error.status !== 409) throw error; }
        }));
        observations.push(...reports.filter(Boolean));
        for (const view of observations) {
            for (const unit of view.units) if (unit.locator) current.locators.add(unit.id);
        }
    }
    if (session !== current) return null;
    if (generation < current.appliedView) return current.latest;
    current.appliedView = generation;
    return drawObservations(current,summary,scenario,observations);
}

function fillSensorData(current,views) {
    const groups=new Map();
    for (const g of [...(current.waveGroups??[]),...(current.otherGroups??[])]) groups.set(g.view.locator.id,g);
    current.sensorDetails=new Map();
    for (const g of [...groups.values()].sort((a,b)=>a.view.tick-b.view.tick)) {
        views.push(g.view);
        for (const part of g.drones) current.sensorDetails.set(part.unitId,part);
    }
}
function startSensorFeed(current) {
    const url=new URL("/api/v2/speedlink",current.server);
    url.protocol=url.protocol==="https:"?"wss:":"ws:";
    let socket;
    try { socket=new WebSocket(url,"w22ndc.v3.text"); } catch {current.retryFeed=Date.now()+5000;return;}
    current.sensorFeed=socket;
    const orders=current.waveOrders=new WaveOrders(socket);
    socket.onopen=()=>socket.send(JSON.stringify([1,1,current.token,"map-"+crypto.randomUUID(),current.id]));
    socket.onmessage=event=>{
        if (session!==current || current.sensorFeed!==socket) return;
        try {
            const packet=JSON.parse(event.data);
            if(orders.receive(packet))return;
            const [op,data]=packet;
            if (op===2) socket.send(current.scenario===FFA && !current.classicFeed?"[69,2,1]":"[69,2]");
            if (op===127 && data===2) current.classicFeed=true;
            if (op===127) socket.close();
            if (op===70 && Array.isArray(data)) {
                current.waveGroups=data;
                current.waveAt=performance.now();
                if (current.latest?.phase==="RUNNING" && current.sensorSummary) {
                    const views=[];fillSensorData(current,views);
                    drawObservations(current,current.sensorSummary,current.scenario,views);
                }
                if (!data.length) socket.close();
            }
        } catch {socket.close();}
    };
    socket.onclose=()=>{if(current.sensorFeed===socket){current.sensorFeed=null;current.waveAt=0;current.retryFeed=Date.now()+3000;}};
    const close = () => socket.close();
    current.controller.signal.addEventListener("abort", close, {once:true});
    socket.addEventListener("close", () => current.controller.signal.removeEventListener("abort", close), {once:true});
}
function drawObservations(current,summary,scenario,observations) {
    current.scenario = scenario;
    remember(current);
    current.units = [...new Map(observations.flatMap(view => view.units.map(unit => [unit.id,{ ...unit, present:true }]))).values()];
    current.wire = { session:summary, observations };
    if (!scanPanel.hidden) {
        const live=observations.find(v=>v.locator.id===scanPanel.dataset.locator);
        const detections=live?.objects??[];
        scanSummary.textContent=live?"Локатор · "+detections.length+" объектов":"Локатор вне связи";
        scanObjects.replaceChildren(stateRows(detections.map(item=>[
            (DETECTION_NAME[item.kind]??item.kind)+" · "+item.id,position(item.position)+
            (item.altitudeMeters?" · высота "+item.altitudeMeters.toFixed(1)+" м":"")
        ])));
    }
    form.elements.mission.value = scenario;
    const state = projectLocatorView(summary, observations, current.latest);
    if(scenario===RECOVERY) {
        state.piles=(state.droppedParts??[]).flatMap(drop=>{
            const contact=state.objects?.find(o=>o.kind==="PILE" && o.position.x===drop.position.x && o.position.y===drop.position.y);
            return contact?[{id:Number(contact.id.slice(5)),position:drop.position,radiusMeters:drop.radiusMeters,
                top:drop.parts[0],contents:current.scannedDrops?.has(contact.id)?drop.parts:null}]:[];
        });
    }
    for (const view of observations) {
        const stats = current.matchStats;
        stats.firstTick ??= view.tick;
        stats.lastTick = Math.max(stats.lastTick, view.tick);
        for (const object of view.objects) stats.seen.add(object.id);
    }
    showSnapshot(current, state);
    return state;
}

// A private re-entry uses the original bearer, never an invite that would add another pilot.
const resumeKey="w22ndc.last-session.v1";
const resumeBox=document.querySelector("#resume-box");
const forgetDialog=document.querySelector("#forget-dialog");
function lastSession() {
    try {
        const saved=JSON.parse(localStorage.getItem(resumeKey));
        if(saved && gameServerOrigin(saved.server)===saved.server && typeof saved.server==="string" &&
            /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(saved.gameId) &&
            /^[A-Za-z0-9._~+/=-]{1,512}$/.test(saved.token) && missionOptions.some(o=>o.value===saved.mission) &&
            ["PLAYER","OBSERVER"].includes(saved.role)) return saved;
    } catch { /* Storage is optional. */ }
}
function offerResume() {
    const saved=lastSession();
    resumeBox.hidden=!saved;
    if (!saved) return;
    const mission=missionOptions.find(o=>o.value===saved.mission).textContent;
    document.querySelector("#resume-label").textContent=(saved.role==="OBSERVER"?"Наблюдение · ":"")+
        (saved.title || mission)+" · "+new URL(saved.server).host;
}
function remember(current) {
    if(session!==current || current.leaving || current.stored===false)return;
    const saved={gameId:current.id,server:current.server,token:current.token,mission:current.scenario,
        role:current.observe?"OBSERVER":"PLAYER",title:current.lobby?.title};
    const value=JSON.stringify(saved);
    if(current.stored===value)return;
    try {
        // A background tab must not replace a newer game or restore a forgotten seat.
        if(!current.stored || localStorage.getItem(resumeKey)===current.stored) localStorage.setItem(resumeKey,value);
        current.stored=value;
    } catch { current.stored=false; }
}
function forget(current) {
    const saved=lastSession();
    if(saved && saved.gameId===current?.id && saved.token===current.token && saved.server===current.server) {
        try{localStorage.removeItem(resumeKey);}catch{}
    }
    offerResume();
}
window.addEventListener("storage",e=>{if(e.key===resumeKey||!e.key)offerResume();});
document.querySelector("#forget").onclick=()=>{
    const saved=lastSession();
    if(!saved)return offerResume();
    forgetDialog.returnValue="";
    forgetDialog.addEventListener("close",()=>{
        if(forgetDialog.returnValue==="forget") forget({...saved,id:saved.gameId});
    },{once:true});
    forgetDialog.showModal();
};
document.querySelector("#resume").onclick=async()=>{
    const saved=lastSession();
    if(!saved || creation || session)return offerResume();
    status("");
    const button=document.querySelector("#resume");
    const request={server:saved.server,id:saved.gameId,token:saved.token,scenario:saved.mission,controller:new AbortController()};
    button.disabled=true;
    creation=request;
    try {
        const summary=await gameRequest("/state",request);
        if(creation!==request || session)return;
        const mission=summary.objectives[0].id;
        creation=null;
        restoreAccessFile(JSON.stringify({...saved,mission}));
    } catch(error) {
        if(creation!==request)return;
        if([401,403,404].includes(error.status)) {
            forget(request);
            status("Комната закрыта или доступ отозван. Войдите по новому приглашению.","error");
        } else status("Сервер недоступен. Подключение сохранено, попробуйте ещё раз.","error");
    } finally {
        if(creation===request)creation=null;
        button.disabled=false;
        updateControls();
    }
};

function beginSession(connection) {
    roomActionStatus.hidden = true;
    roomActionStatus.textContent = "";
    menu.dismiss();
    crewPanel.open=true;
    delete crewPanel.dataset.phase;
    delete crewRows.dataset.signature;
    resetMapInput();
    void showServerVersion();
    spareChoices.replaceChildren();
    delete spareChoices.dataset.signature;
    scanPanel.hidden = true;
    scanPanel.open = false;
    endPolling();
    session = { ...connection, controller: new AbortController(),
        dispatcher:new OrderDispatcher(),locators:new Set(), layout:null, mapReceipts:new Map(),viewGeneration:0,appliedView:0,matchStats:newMatchStats() };
    unit.value = connection.scenario === RECOVERY ? "RELAY" : "SCOUT";
    showBattleScreen("field");
    feedback("");
    showSnapshot(session, null);
    status("Подключение…", "pending");
    void poll(session);
}

async function createMission() {
    if (creation || !validServerInput()) return;
    endPolling();
    const request = {
        server: form.elements.server.value.trim(), scenario: form.elements.mission.value, controller: new AbortController()
    };
    updateCampaign(null, null);
    creation = request;
    renderState(null);
    updateControls();
    status(competitive(request.scenario) ? "Создаём комнату…" : "Создаём миссию…", "pending");
    try {
        const settings=request.scenario===FFA ? {mode:"ffa"}
            : request.scenario===PVP ? {mode:"pvp"} : {mode:"campaign",campaign:{mission:request.scenario}};
        const roomName=form.elements.roomName.value.trim();
        if(!roomName)throw new Error("Укажите название комнаты.");
        const publicRoom=competitive(request.scenario)&&form.elements.listed.checked;
        const mission = await gameRequest("/missions",request,"POST",{...settings,roomName,publicRoom,playerName:pilotName.value.trim()});
        if (creation !== request) return;
        const id = mission?.gameId;
        if (typeof id !== "string" || typeof mission?.token !== "string") {
            throw new Error("Сервер не вернул данные новой миссии");
        }
        form.elements.mission.value = request.scenario;
        beginSession({ server: request.server, scenario: request.scenario, id, token: mission.token, controlCode:mission.controlCode, roomCode:mission.roomCode,
            observationCode:mission.observationCode });
    } catch (error) {
        if (creation === request) {
            status(error.status === 404 ? "На этом сервере выбранная миссия недоступна" : error.message, "error");
        }
    } finally {
        if (creation === request) creation = null;
        updateControls();
    }
}

function joinRequestId(server,id) {
    const key = server + "/" + id;
    if (!joinRequests.has(key)) {
        const bytes = crypto.getRandomValues(new Uint8Array(16));
        bytes[6] = (bytes[6] & 15) | 64;
        bytes[8] = (bytes[8] & 63) | 128;
        const hex = [...bytes].map(value => value.toString(16).padStart(2,"0")).join("");
        joinRequests.set(key,`${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`);
    }
    return joinRequests.get(key);
}

async function joinCompetitiveRoom(id,scenario=PVP) {
    if (creation || !validServerInput()) return;
    const gameId = id.trim();
    if (!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(gameId)) {
        status("Укажите ID комнаты PvP", "error");
        return;
    }
    const request = {server:form.elements.server.value.trim(),scenario,id:gameId,controller:new AbortController()};
    form.elements.mission.value=scenario;
    creation = request;
    updateControls();
    try {
        const game = await gameRequest("/join-room",request,"POST",{requestId:joinRequestId(request.server,gameId),playerName:pilotName.value.trim()});
        if (creation !== request) return;
        beginSession({server:request.server,scenario:game.mission,id:game.gameId,token:game.token,controlCode:game.controlCode, roomCode:game.roomCode,observationCode:game.observationCode});
    } catch (error) {
        if (creation === request) status(error.status === 409 ? "Комната заполнена или закрыта" : error.message,"error");
    } finally {
        if (creation === request) creation = null;
        updateControls();
    }
}

function parseInvitation(value) {
    const raw=value.trim();
    if (/^[23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8}$/i.test(raw)) return {code:raw.toUpperCase()};
    if (!raw.startsWith(PUBLIC_SERVER + "/")) return null;
    const match=/^\/(?:join\/#|mcp\/(?:(?:watch|play|room)\/)?)([23456789ABCDEFGHJKLMNPQRSTUVWXYZ]{8})\/?$/.exec(raw.slice(PUBLIC_SERVER.length));
    return match && {code:match[1],publicLink:true};
}

async function joinByCode() {
    const parsed=parseInvitation(form.elements.roomCode.value);
    if (!parsed) {
        status("Введите ключ из восьми символов или ссылку W22NDC.", "error");
        return;
    }
    const roomCode=parsed.code;
    if (parsed.publicLink) form.elements.server.value=PUBLIC_SERVER;
    if (creation || !validServerInput()) return;
    const request = {server:form.elements.server.value.trim(), scenario:form.elements.mission.value, controller:new AbortController()};
    creation = request;
    updateControls();
    status("Подключаемся по ключу…", "pending");
    try {
        const game = await gameRequest("/join-code", request, "POST", {roomCode, requestId:joinRequestId(request.server, roomCode),playerName:pilotName.value.trim()});
        if (creation !== request) return;
        form.elements.mission.value = game.mission;
        beginSession({server:request.server, scenario:game.mission, id:game.gameId, token:game.token,
            controlCode:game.controlCode, roomCode:game.roomCode, observationCode:game.observationCode,
            observe:game.role === "OBSERVER"});
    } catch (error) {
        if (creation === request) status(error.message, "error");
    } finally {
        if (creation === request) creation = null;
        updateControls();
    }
}

function cancelCreation() {
    creation?.controller.abort();
    creation = null;
}

async function sendManual(order) {
    const current = session;
    if (android || !current?.latest || current.sending || current.observe) return;
    current.sending = true;
    updateControls();
    try {
        const receipt = await commandRequest(current, order);
        if (session !== current) return;
        feedback(order ? `Приказ № ${receipt.orderId} принят` : "Очередь очищена");
        if (order && competitive(current.scenario)) void showCompetitiveResults(current,[receipt]);
    } catch (error) {
        if (session === current) feedback(error.message, "error");
    } finally {
        current.sending = false;
        updateControls();
    }
}

const MATCH_OUTCOME = {
    ALREADY_READY:"Модуль уже обслужен",
    ARMOR_HIT:"Броня приняла удар",
    ARM_REQUIRED:"Нужен манипулятор",
    BUSY:"Дрон занят",
    CAPTURED:"Процессор заменён, управление передано",
    CONTACT_LOST:"Контакт прерван",
    DECOY_ACTIVE:"Цель использовала ловушку",
    FABRICATED:"Новая деталь на складе",
    FIELD_LIMIT:"Достигнут предел полевого ремонта",
    FLARE_ACTIVE:"Ловушка выпущена. На отход до пяти секунд",
    GROUND_ENEMY_ONLY:"Нужен чужой наземный дрон",
    GROUND_ONLY:"Для операции нужно находиться на земле",
    HEAVY_TOP_ONLY:"Тяжёлую деталь можно взять только сверху",
    INTERRUPTED:"Операция прервана",
    INVALID_ORDER:"Проверьте параметры приказа",
    LINE_READY:"Линия сборки готова",
    LOADED:"Погрузка завершена",
    NO_DECOY:"Ловушка израсходована",
    NO_PAYLOAD:"Сначала установите новый заряд",
    ORIGINAL_REQUIRED:"Для восстановления нужен редкий оригинал",
    PATCHED:"Ремонт завершён",
    REFITTED:"Состав деталей изменён",
    PRESS_LIMIT:"На сторону разрешён один пресс",
    PRESS_SPENT:"Ресурс пресса исчерпан",
    RAW_MISSING:"Не хватает металла или электроники",
    RECYCLED:"Сырьё поступило на склад",
    RECYCLER_READY:"Секция утилизации готова",
    RESCAN:"Обновите осмотр кучи",
    SERVICED:"Обслуживание завершено",
    SIGNALLED:"На карте появилось предупреждение",
    SOCKET_OCCUPIED:"Запасной процессор уже установлен",
    SPARE_CPU_REQUIRED:"Нужен исправный запасной процессор",
    TARGET_BUSY:"Цель занята",
    TARGET_MOVED:"Цель сдвинулась",
    TOOL_REQUIRED:"Нужен исправный мультитул",
    TRANSFERRED:"Груз передан",
    UNKNOWN_PART:"Неизвестный тип детали",
    BAD_DONOR:"Донор должен быть пригоден для разборки и иметь менее 75 % прочности. Для отказавшего узла нужен тот же вид с остатком 1–74 %.",
    APPROACH_END:"Подъедьте к одному из отмеченных краёв завала",
    LINK_FLOOR:"Локатор удержал высоту для связи. Подведите соседний ретранслятор и повторите снижение.",
    AIM_UNAVAILABLE:"Компонент недоступен или нет точного модуля",
    UNIT_LIMIT:"Достигнут предел дронов стороны",
    MODULE_OFFLINE:"Модуль недоступен",
    NO_LINK:"Нет связи",
    ORDER_QUEUE_FULL:"Очередь заполнена",
    CENTER_DESTROYED:"Главный центр противника уничтожен", UNIT_DESTROYED:"Юнит уничтожен",
    REARMED:"Магазин заменён", MAGAZINE_FULL:"Магазин полон", NO_TRACTION:"Не хватает тяги",
    NEEDS_TOW:"Деталь перевозится на буксире", PLACEMENT_BLOCKED:"Место занято", EMPTY_TOW:"Буксир пуст",
    PAD_BLOCKED:"Освободите выезд из цеха и проверьте очередь", ALREADY_ASSEMBLED:"Дрон уже собран",
    INSUFFICIENT_TRACTION:"Не хватает тяги",PILE_UNDISCOVERED:"Сначала выполните обзор локатором",
    PILE_BLOCKED:"Деталь закрыта",HITCH_BLOCKED:"Нет места для сцепки",TOW_REQUIRED:"Возьмите деталь на буксир",
    PARTS_MISSING:"Нужная деталь отсутствует или непригодна", ASSEMBLED:"Дрон собран", INCOMPATIBLE_PARTS:"Детали несовместимы",
    REPAIRED:"Процессор заменён", WEAPON_DISABLED:"Орудие или магазин не работает", UPGRADE_REQUIRED:"Сначала улучшите цех",
    ARRIVED:"Юнит прибыл", COLLISION:"Движение остановилось у препятствия", CANCELLED:"Приказ отменён",
    DONE:"Действие выполнено", TOO_FAR:"Подойдите ближе", NOT_FACING:"Разверните сборщика к куче",
    PILE_NOT_FOUND:"Куча исчезла", ALREADY_HOLDING:"Захват занят", NOTHING_HELD:"Захват пуст",
    CARGO_FULL:"Груз не помещается или нет подходящего отсека", EMPTY_CARGO:"Кузов пуст",
    OUT_OF_RANGE:"Цель вне дальности", SHOT_BLOCKED:"Линия огня перекрыта", TARGET_LOST:"Цель недоступна",
    NO_AMMO:"Магазин пуст", RELOADING:"Орудие перезаряжается",
    HIT:"Попадание", UNIT_DISABLED:"Юнит противника отключён", ARTIFACT_DELIVERED:"Артефакт доставлен"
};

async function showCompetitiveResults(current, receipts) {
    const ticket = {};
    current.pvpReceipt = ticket;
    const active = () => session === current && current.pvpReceipt === ticket;
    const deadline = Date.now()+(current.scenario===FFA?90000:25000);
    const results = await Promise.all(receipts.map(async ({orderId}) => {
        while (active() && Date.now() < deadline) {
            try {
                const result = await gameRequest("/order-result/"+orderId,current);
                current.mapReceipts.delete(orderId);
                if (session === current) drawMap();
                return result;
            }
            catch (error) { if (error.status !== 404) return null; }
            await new Promise(resolve => setTimeout(resolve,240));
        }
        return null;
    }));
    if (!active()) return;
    const messages = results.filter(Boolean).map(result => MATCH_OUTCOME[result.outcome] ?? result.outcome);
    if (!messages.length) return;
    const message = [...new Set(messages)].join(" · ");
    feedback(message);
    mapFeedback(message);
}

form.addEventListener("submit", event => {
    event.preventDefault();
    if(document.querySelector("#create-game").open)newMissionButton.click();
    else void joinByCode();
});

newMissionButton.addEventListener("click", () => createMission());
form.elements.mission.addEventListener("change",updateControls);
form.elements.pvpScenario.addEventListener("change", () => {
    form.elements.mission.value = form.elements.pvpScenario.value;
    updateControls();
});
lobbyModes.addEventListener("change", () => {
    form.elements.mission.value = form.elements.lobbyMode.value === "pvp" ? form.elements.pvpScenario.value : lastCampaignMission;
    updateControls();
});
handoffSlot.addEventListener("click", async () => {
    const current = session;
    if (!current || current.observe || current.sending || competitive(current.scenario)) return;
    current.sending = true;
    updateControls();
    try {
        const viewer = await gameRequest("/handoff", current, "POST");
        if (session !== current) return;
        beginSession({server:current.server, scenario:viewer.mission, id:viewer.gameId, token:viewer.token,
            roomCode:current.roomCode, observationCode:viewer.observationCode, observe:true});
        feedback("Место свободно. Передайте ключ игрока нейросети.");
    } catch (error) {
        if (session === current) feedback(error.message, "error");
    } finally {
        current.sending = false;
        updateControls();
    }
});

function teamActions(current) {
    const ready=competitive(current.scenario) && current.latest?.phase==="RUNNING";
    const party=ready ? current.crew : null;
    const people=party?.commanders ?? [];
    const away=people.filter(p=>p.reconnectSeconds>0);
    const mine=people.find(p=>p.self);
    const lines=[];
    if(party?.votes) lines.push("Сдача · "+party.votes+" из "+party.required+" · "+party.voteSeconds+" с");
    if(away.length) lines.push("Ждём возврата · "+away.map(c=>c.name+" ("+c.reconnectSeconds+" с)").join(", "));
    const notice=document.querySelector("#crew-notice");
    const badge=document.querySelector("#crew-badge"), open=badge.parentElement;
    const message=lines.join(" · ");
    notice.hidden=!message;
    if(notice.textContent!==message)notice.textContent=message;
    badge.hidden=!message && people.length<2;
    badge.dataset.alert=String(!!message);
    const mark=message?"!":String(people.length);
    if(badge.textContent!==mark)badge.textContent=mark;
    open.title=message || (people.length>1 ? "Командующих · "+people.length : "Комната");
    open.setAttribute("aria-label",badge.hidden?"Комната":"Комната · "+open.title);
    const closing=current.latest?.phase==="WAITING" && !current.lobby && menu.host(current);
    resignMatch.hidden=current.observe || !competitive(current.scenario) || (!closing && !ready);
    resignMatch.disabled=!!current.voting || !!current.sending || !!current.leaving;
    const label=closing?"Закрыть комнату":mine?.agrees?"Отозвать голос"
        :people.length>1 ? (party.votes?"Поддержать сдачу":"Предложить сдаться") : "Сдаться";
    if(resignMatch.textContent!==label)resignMatch.textContent=label;
}

resignMatch.addEventListener("click",async () => {
    const current=session;
    if(!competitive(current?.scenario) || current.observe || current.voting || current.leaving)return;
    const waiting=current.latest?.phase==="WAITING";
    const withdraw=current.crew?.commanders.some(p=>p.self && p.agrees);
    const question=waiting?"Закрыть комнату?":current.crew?.required>1
        ? "Голосовать за сдачу стороны? Для поражения нужны голоса всех командующих."
        : "Сдаться и завершить матч для вашей стороны?";
    if(!withdraw && !confirm(question))return;
    current.voting=true;
    teamActions(current);
    try {
        if(waiting)await gameRequest("/resign",current,"DELETE");
        else await gameRequest("/surrender",current,"POST",{agree:!withdraw});
        if(session!==current)return;
        await refreshRoomSlots(current,true);
        if(session===current)await refreshLocatorView(current);
    } catch (error) { if(session===current)reportRoomAction(error.message); }
    finally {
        current.voting=false;
        if(session===current)teamActions(current);
    }
});
nextMissionButton.addEventListener("click", async () => {
    const current = session;
    if (current?.latest?.phase !== "SUCCEEDED" || current.observe || current.sending || creation) return;
    current.sending = true;
    nextMissionButton.disabled = true;
    try {
        await gameRequest("/advance", current, "POST", {fromMission:current.scenario});
        if (session === current) await refreshLocatorView(current);
    } catch (error) {
        if (session === current) feedback(error.message, "error");
    } finally {
        current.sending = false;
        updateControls();
    }
});
function returnToLobby() {
    forget(session);
    cancelCreation();
    endPolling();
    renderState(null);
    updateCampaign(null, null);
    renderMatchResult(null, null);
    updateControls();
    status("Отключено");
    menu.dismiss();
    void menu.load();
    document.querySelector("#open-create").focus();
}

disconnectButton.addEventListener("click", async () => {
    const current = session;
    if (!current || current.observe) { returnToLobby(); return; }
    if (current.leaving || leaveDialog.open) return;
    // Re-entry can show the map before the first live snapshot arrives.
    if (!current.latest || current.latest.phase === "RUNNING") {
        const side=current.latest?.competitive?.team ?? "PLAYER";
        const shared=(current.roster ?? []).filter(p=>p.side===side).length>1;
        document.querySelector("#leave-description").textContent = !current.latest
            ? "Связь с комнатой восстанавливается. При выходе можно потерять место в начавшейся игре."
            : shared ? "Другие командующие вашей стороны останутся в игре. Если они потеряли связь, у них есть 60 секунд на возврат."
            : competitive(current.scenario) ? "Вы последний командующий. Ваша сторона выбывает из матча." : "Учебная комната закроется.";
        leaveDialog.returnValue = "";
        const confirmed = await new Promise(resolve => {
            leaveDialog.addEventListener("close", () => resolve(leaveDialog.returnValue === "leave"), {once:true});
            leaveDialog.showModal();
        });
        if (!confirmed || session !== current) return;
    }
    current.leaving = true;
    disconnectButton.disabled = true;
    try {
        for (let attempt=0;;attempt++) {
            try { await gameRequest("/room-membership",current,"DELETE"); break; }
            catch (error) {
                if (error.status === 401 || error.status === 404) break;
                if (error.status !== 409 || attempt >= 2 || session !== current) throw error;
                await new Promise(resolve => setTimeout(resolve,300));
            }
        }
    } catch (error) {
        if (session === current) {
            reportRoomAction("Не удалось покинуть комнату. " + error.message);
            status(error.message,"error");
        }
        return;
    } finally {
        current.leaving = false;
        disconnectButton.disabled = false;
    }
    if (session !== current) return;
    joinRequests.delete(current.server + "/" + current.id);
    joinRequests.delete(current.server + "/" + current.roomCode);
    returnToLobby();
});

pvpReturn.addEventListener("click", () => disconnectButton.click());
pvpCargo.addEventListener("click", () => {
    const collector = competitiveActor(session?.latest,"COLLECTOR");
    if (collector) void sendManual({type:pvpCargo.dataset.order,unitId:collector.id});
});

function altitudeTarget(state) {
    const flyer = selectedFlyer(state);
    const limit = state?.competitive ? state.arena?.maxAltitudeMeters : state?.drone?.maxAltitudeMeters ?? state?.maxAltitudeMeters;
    return validPoint(flyer?.position) && Number.isFinite(flyer.altitudeMeters) && Number.isFinite(limit)
        ? {position:flyer.position, height:flyer.altitudeMeters, limit} : null;
}

function adjustAltitude(step) {
    const flyer = altitudeTarget(session?.latest);
    if (!flyer) return;
    const z = Math.max(0, Math.min(flyer.limit, Math.round((flyer.height + step) * 10) / 10));
    void sendMapOrders([goOrder({x:flyer.position.x, y:flyer.position.y, z})],flyer.position);
}

altitudeDown.addEventListener("click", () => adjustAltitude(-ALTITUDE_STEP));
altitudeUp.addEventListener("click", () => adjustAltitude(ALTITUDE_STEP));

spareChoices.addEventListener("change", updateControls);
repairButton.addEventListener("click", () => {
    const partIds = [...spareChoices.querySelectorAll("input:checked")].map(input => input.value);
    if (partIds.length) void sendManual({ type: "REPAIR", unitId: "collector", targetUnitId: "recovered", partIds });
});

for (const button of orderButtons) {
    button.addEventListener("click", () => {
        const type = button.dataset.order;
        void sendManual({type});
    });
}

async function scanSelection() {
    const current = session;
    const detector = locatorUnit(current);
    if (!mapOrdersAvailable() || !detector || !mapSelection.has(detector.id) || current.scanning || current.sending) return;
    current.scanning = true;
    updateControls();
    try {
        await scanLocator(current, detector.id);
        if (session === current) {
            scanPanel.open = true;
            mapFeedback(scanSummary.textContent);
        }
    } catch (error) {
        if (session === current) feedback(error.message, "error");
    } finally {
        current.scanning = false;
        if (session === current) updateControls();
    }
}
startControl.addEventListener("click", () => openSpeedlink(session, true));
startObserve.addEventListener("click", () => openSpeedlink(session, false));
closeLink.addEventListener("click", () => {
    releaseSpeedlink(session);
    feedback("Канал WaveSpeedlink закрыт");
    updateControls();
});
if (!android) bindSteering(speedlinkInputs, () => root.dataset.screen==="room" || leaveDialog.open || fieldDialog.open && !content.contains(speedlinkControls) ? null : session?.speedlink);
function resetMapInput() {
    cancelHold();
    mapTip.hidden=true;
    mapCamera = null;
    mapGesture = null;
    overviewGesture = null;
    mapSelection.clear();
    inspectedKey=null;
    multiPick=false;
    lastGroup=null;
    controlGroups.clear();
    inspectedUnits.clear();
    inspectionRequest=null;
    mapDestination = null;
    mapMode = null;
    mapTouches.clear();
    mapObjectActions.hidden = true;
    mapFeedback("");
}

function mapOrdersAvailable() {
    const state = session?.latest;
    return !android && state?.phase === "RUNNING" && !session.observe && (!state.competitive || !!state.arena);
}

function commandsFor(marker) {
    if (!marker.unitId) return [];
    const channel = session?.speedlink;
    if (channel?.control && channel.stream && (["pursuer","relay"].includes(marker.unitId) || session.scenario===FFA && channel.unitId===marker.unitId)) return [];
    const routed=session?.units?.find(unit => unit.id === marker.unitId)?.orders ?? [];
    const info=inspectedUnits.get(marker.unitId);
    return info ? routed.filter(type=>info.orders?.available.includes(type)) : routed;
}

function selectableMarkers() { return scene.markers.filter(marker => commandsFor(marker).length > 0); }

function updateMapControls() {

    const enabled = mapOrdersAvailable();
    const markers = scene.markers.filter(m=>m.unitId && !m.stale);
    const selectable = new Set(markers.map(marker => marker.unitId));
    const previousCount = mapSelection.size;
    for (const id of mapSelection) if (!selectable.has(id)) mapSelection.delete(id);
    if (mapSelection.size !== previousCount) {
        mapFeedback(mapSelection.size ? "Выделено юнитов — " + mapSelection.size : "Выберите юниты.");
        drawMap();
    }
    if (android) {
        mapCommandBar.hidden = !session?.latest || session.latest.phase==="WAITING";
        renderSelectionHud();
        updateDroneModels();
        return;
    }
    const marker = mapSelection.size === 1 && markers.find(item => mapSelection.has(item.unitId));
    const canTurn = enabled && !!marker && commandsFor(marker).includes("TURN");
    if (!mapSelection.size || mapMode === "turn" && !canTurn) mapMode = null;
    if (!mapTip.hidden && !mapObjects().some(m=>markerKey(m)===mapTip.dataset.key)) mapTip.hidden=true;
    if (!mapObjectActions.hidden && !mapObjects().some(m=>markerKey(m)===mapObjectActions.dataset.key)) mapObjectActions.hidden = true;
    mapCommandBar.hidden = !session?.latest || session.latest.phase==="WAITING";
    mapHint.textContent = touchMap ? "Выберите юнита и коснитесь цели. Два пальца перемещают и приближают карту."
        : "ЛКМ выбирает объект. ПКМ выполняет действие, удержание открывает меню. Перетащите ПКМ, чтобы сдвинуть карту. Колесо меняет масштаб.";
    canvas.dataset.select = String(enabled);
    canvas.dataset.target = String(enabled && !!mapMode);
    mapTouchOrder.hidden = !touchMap || !enabled || !markers.some(m=>mapSelection.has(m.unitId) && commandsFor(m).includes("GO"));
    mapTouchOrder.disabled = !!session?.sending;
    mapTouchOrder.setAttribute("aria-pressed", String(mapMode === "order"));
    mapTurn.hidden = !canTurn;
    mapTurn.disabled = !!session?.sending;
    mapTurn.setAttribute("aria-pressed", String(mapMode === "turn"));
    const flyer = enabled && marker && marker.airborne && selectedUnitId(session)===marker.unitId && commandsFor(marker).includes("GO") && altitudeTarget(session.latest);
    altitudeControls.hidden = !flyer;
    if (flyer) {
        altitudeValue.textContent = flyer.height.toFixed(1) + " м";
        altitudeDown.disabled = flyer.height <= 0.05 || !!session.sending;
        altitudeUp.disabled = flyer.height >= flyer.limit - 0.05 || !!session.sending;
    }
    renderSelectionHud();
    updateDroneModels();
}

function updateDroneModels() {
    const state = session?.latest;
    if (!state) {
        droneModels.update([]);
        mapInspectModel.hidden = true;
        return;
    }
    const id = mapSelection.size===1 ? [...mapSelection][0] : null;
    const marker = inspectedMarker() || scene.markers.find(item => id && item.unitId === id);
    if (!marker) { droneModels.update([]); mapInspectModel.hidden=true; return; }
    const model=markerModel(marker);
    const selectedParts=Array.isArray(model)?model:model?[model]:[];
    const modelKinds = new Set(selectedParts);
    const teams = {};
    const competitiveUnit = id && state.arena?.units.find(item => item.id === id);
    const campaignParts = id === "collector" ? [state?.heldPart ?? state?.collector?.heldPart,
        ...(state?.cargo ?? state?.collector?.cargo?.parts ?? [])]
        : ["assembled", "combat"].includes(id) ? state?.assembledDrone?.build?.parts
        : id === "recovered" ? state?.recovered?.systems?.parts : state?.systems?.parts;
    // Never mix the selected actor's private cargo into a contact's model list.
    const parts = !id || marker.unitId!==id ? [] : competitiveUnit
        ? [competitiveUnit.heldPart, ...(competitiveUnit.cargo??[]), ...(competitiveUnit.tow ?? [])]
        : campaignParts ?? [];
    if(marker.asset)modelKinds.add(marker.asset);
    if(marker.kind==="workshop" && marker.own && (state.reception||state.arena?.workshop?.reception))modelKinds.add("carrier");
    if(marker.artifact)modelKinds.add("artifact");
    for (const part of parts) {
        const key=partKey(part);if(key)modelKinds.add(key);
    }
    const kinds=selectedParts.length>1?["assembly",...modelKinds]:[...modelKinds];
    for (const kind of kinds) teams[kind]=marker?.team;
    const key=markerKey(marker);
    droneModels.update(kinds,teams,selectedParts,key,displayedScene.markers.find(m=>markerKey(m)===key)??marker);
    mapInspectModel.hidden = kinds.length === 0;
}

function mapFeedback(message, tone = "") {
    mapStatus.textContent = message;
    mapStatus.dataset.tone = tone;
    const prompt=document.querySelector("#selection-prompt");
    prompt.textContent=message && tone==="error" ? message : "Выберите объект на карте";
}

function setMapSelection(ids, extend, toggle = false) {
    mapObjectActions.hidden = true;
    inspectedKey=null;
    mapMode=null;
    if (!extend) mapSelection.clear();
    for (const id of ids) {
        if (extend && toggle && mapSelection.has(id)) mapSelection.delete(id);
        else mapSelection.add(id);
    }
    const lead = mapSelection.values().next().value;
    const option = lead && [...unit.options].find(item => selectedUnitId(session, item.value) === lead);
    if (option) unit.value = option.value;
    if (!android) mapFeedback("");
    updateControls();
    drawMap();
}

function mapObjects() {
    return scene.markers.concat(scene.walls.filter(w=>!scene.coverage || inSight(w,scene.coverage)).map(w=>({...w,kind:"wall",depth:w.height})));
}
function objectAt(point,view,objects=mapObjects()) {
    if(displayedScene===scene)return hitMarker(objects,point,view);
    const displayed=new Map(displayedScene.markers.map(m=>[markerKey(m),m]));
    const hit=hitMarker(objects.map(o=>displayed.get(markerKey(o))??o),point,view);
    return hit && objects.find(o=>markerKey(o)===markerKey(hit));
}
function inspectedMarker() {
    return inspectedKey && mapObjects().find(m=>markerKey(m)===inspectedKey);
}
function chooseObject(marker) {
    setMapSelection([],false);
    inspectedKey=markerKey(marker);
    if (!android) mapFeedback("");
    updateMapControls(); drawMap();
}
function markedUnits() {return scene.markers.filter(m=>m.unitId && mapSelection.has(m.unitId));}
function plannedUnit(marker) {
    const orderBook=inspectedUnits.get(marker.unitId)?.orders;
    return {...afterQueue(marker,orderBook,session.latest.piles),orderBook};
}
function nameOf(marker) {
    return droneId(marker) ?? marker.label ?? MAP_SYMBOLS[marker.kind]?.[0] ?? "Объект";
}
function droneId(marker) {
    if (marker.unitId) return marker.unitId;
    if (marker.kind==="evader" && marker.objectId==="target:2") return "evader";
    if (unitMarker(marker) && marker.objectId?.startsWith("unit:")) return marker.objectId.slice(5);
    return null;
}
function sameSnapshot(current,stamp) { return session===current && inspectionRequest===stamp; }
function loadInspections(markers) {
    const current=session;
    if (current?.sensorDetails) {
        inspectedUnits.clear();
        for (const marker of markers) {
            const id=droneId(marker),info=current.sensorDetails.get(id);
            if (info) inspectedUnits.set(id,info);
        }
        return;
    }
    const views=current?.wire?.observations ?? [];
    const ids=[...new Set(markers.map(droneId).filter(Boolean))].sort();
    const stamp=JSON.stringify([current?.id,current?.appliedView,ids]);
    if (inspectionRequest===stamp) return;
    inspectionRequest=stamp;
    const calls=new Map();
    for (const id of ids) {
        const view=views.find(v=>v.locator.sightRadiusMeters!=null && (v.locator.id===id ||
            v.objects.some(o=>o.id==="unit:"+id || id==="evader" && o.id==="target:2")));
        if (!view) {inspectedUnits.delete(id);continue;}
        const addr=view.locator.id;
        if (!calls.has(addr)) calls.set(addr,[]);
        calls.get(addr).push(id);
    }
    for (const id of inspectedUnits.keys()) if (!ids.includes(id)) inspectedUnits.delete(id);
    for (const [addr,group] of calls) for (let i=0;i<group.length;i+=64) {
        const batch=group.slice(i,i+64);
        gameRequest("/drone-info/"+addr,current,"POST",{unitIds:batch}).then(report=>{
            if (!sameSnapshot(current,stamp)) return;
            batch.forEach(id=>inspectedUnits.delete(id));
            for (const item of report.drones) inspectedUnits.set(item.unitId,item);
            renderSelectionHud();
        }).catch(()=>{
            if (!sameSnapshot(current,stamp)) return;
            batch.forEach(id=>inspectedUnits.delete(id));
            renderSelectionHud();
        });
    }
}
const ACTION_LABELS={...extraOrders,GO:"Движение",TURN:"Разворот",FACE_PILE:"Повернуться к куче",INSPECT:"Сканировать кучу",
    TAKE:"Взять деталь",PUT_CARGO:"В кузов",PUT_GROUND:"На землю",BESIDE:"Положить рядом",HITCH:"Прицепить",DETACH:"Снять последнюю",DETACH_TRAIN:"Отцепить сцепку",UNLOAD:"Разгрузить",
    DROP_CARGO:"Выложить из кузова",DISASSEMBLE:"Разобрать",FIRE:"Атака",REARM:"Сменить магазин",REPAIR:"Восстановить",QUEUE_EDIT:"Очередь",CANCEL:"Отмена",
    CANCEL_BUILD:"Отмена сборки",ASSEMBLE:"Сборка",EXTEND:"Расширение",RECYCLE:"Переработка",FABRICATE:"Производство",FLARE:"Вспышка"};
const targetActions=new Set(["FACE_PILE","INSPECT","TAKE","REPAIR","FIRE","PATCH","SWAP_CPU","BOARD_SWAP","TOUCH","SALVO"]);
function selectedActor(marker) {
    const id=droneId(marker),info=inspectedUnits.get(id);
    if (info) return {...(marker.unitId && session.latest?.arena?.units.find(u=>u.id===id)),...info,...info.payload};
    if (!marker.unitId) return null;
    const state=session.latest;
    return state.arena?.units.find(u=>u.id===id) ?? session.wire?.observations.map(v=>
        v.telemetry?.aircraft?.[id] ?? v.telemetry?.ground?.[id]).find(Boolean);
}
function personalAction(actor,type) {
    const cargo=actor?.cargo;
    const held=plannedGrip(actor?.heldPart ?? cargo?.heldPart,actor?.orders,session.latest.piles);
    if (session.scenario===FFA && (type==="REARM"||type==="REARM_ALLY"))return partActionAvailable(actor,type);
    if (type==="TAKE") return !held;
    if (type==="PUT_CARGO") return !!held && !held.towOnly;
    if (type==="PUT_GROUND" || type==="HITCH") return !!held;
    if (type==="DETACH"||type==="DETACH_TRAIN") return !!(actor?.tow?.length || cargo?.wagons?.length);
    if (type==="UNLOAD") return !!(cargo?.length || cargo?.parts?.length || actor?.tow?.length || cargo?.wagons?.length);
    return true;
}
function confirmAction(title,detail,accept) {
    const dialog=document.getElementById("confirm-action");
    document.getElementById("confirm-title").textContent=title;
    const message=document.getElementById("confirm-detail");
    message.hidden=!detail;
    message.textContent=detail;
    dialog.returnValue="";
    dialog.onclose=()=>{if(dialog.returnValue==="yes")accept();};
    dialog.showModal();
}
document.querySelector(".project").onclick=()=>confirmAction(
    "вы действительно хотите перейти на сайт w22ndc.sknt.ru?","",()=>location.assign("https://w22ndc.sknt.ru/"));

function ownWorkshop(){
    return scene.markers.find(m=>m.kind==="workshop" && !m.targetUnitId && (!session.latest.competitive||m.team===session.latest.competitive.team));
}
function dismantle(id) {
    const current=session;
    confirmAction("Разобрать "+id+"?","Дрон вернётся к цеху. Детали и груз поступят на склад, остальные приказы дрона будут отменены.",()=>{
        if(current!==session || !mapOrdersAvailable())return;
        const actor=scene.markers.find(m=>m.unitId===id);
        const shop=ownWorkshop();
        if(!shop)return mapFeedback("Цех недоступен.","error");
        if(actor && commandsFor(actor).includes("DISASSEMBLE")) {
            void sendMapOrders(dockOrders(plannedUnit(actor),shop,current.latest,"DISASSEMBLE"),shop);
        } else if((current.latest.arena?.workshop?.docked??current.latest.docked??[]).includes(id)) {
            // The workshop can remove a disabled unit without a route to it.
            gameRequest("/orders/"+encodeURIComponent(id),current,"POST",{type:"DISASSEMBLE"}).then(receipt=>{
                if(current===session)void showCompetitiveResults(current,[receipt]);
            }).catch(e=>{if(current===session)mapFeedback(e.message,"error");});
        } else mapFeedback("Нет связи с дроном.","error");
    });
}

async function sendFieldOrder(order) {
    const current=session;
    if(!mapOrdersAvailable()||current.sending) return;
    current.sending=true;
    try {
        const receipt=await commandRequest(current,order);
        if(session!==current)return;
        mapFeedback("Приказ № "+receipt.orderId+" принят");
        if(competitive(current.scenario))void showCompetitiveResults(current,[receipt]);
    } catch(e) {if(session===current){mapFeedback(e.message,"error");throw e;}}
    finally {current.sending=false;if(session===current)updateControls();}
}
const production=createProduction({
    active:()=>session,
    send:sendFieldOrder,
    async cancel(orderId) {
        const current=session;
        if(!mapOrdersAvailable()||current.sending)return;
        current.sending=true;
        try {
            if(current.waveOrders?.ready && current.waveOnly)
                await current.waveOrders.send("workshop",{type:"CANCEL_WORKSHOP",orderId},current.controller.signal);
            else await gameRequest("/workshop-cancel/"+orderId,current,"DELETE");
            if(session===current)mapFeedback("Заказ № "+orderId+" отменён");
        } finally {current.sending=false;if(session===current)updateControls();}
    }
});
const shopControls=document.getElementById("ffa-shop");
shopControls.onclick=()=>production.open(null);
const updateFieldPanel=createFieldPanel({
    dismantle,
    dropCargo(actor,id) {
        const pose=plannedUnit(actor);
        const drop={type:"DROP_CARGO",unitId:actor.unitId,partIds:[id]};
        const side=commandsFor(actor).includes("TURN") && putBeside(pose,mapObjects(),scene.bounds,scene.reserved);
        return sendMapOrders(side?.length?[side[0],drop,side[2]]:[drop],actor);
    },
    redraw:drawMap,refresh:renderSelectionHud,renderFacts:renderSelectionFacts,
    report:mapFeedback,request:gameRequest,actions:ACTION_LABELS,types:PART_NAME,
    clearGroup:stopSelected,clearPending:(current,id)=>current.dispatcher.clear(id),
    send:sendFieldOrder
});
function renderSelectionFacts(container, rows) {
    const key=JSON.stringify(rows);
    if (container.dataset.signature===key) return;
    container.dataset.signature=key;
    container.replaceChildren(...rows.flatMap(([label,value])=>[text("dt",label),text("dd",value)]));
}
function renderSelectionHud() {
    const state=session?.latest;
    if (!state) {production.close();return;}
    const chosen=markedUnits(), object=inspectedMarker(), single=object ?? (chosen.length===1 ? chosen[0] : null);
    if (inspectedKey && !object) {inspectedKey=null;mapFeedback("Контакт потерян. Выберите другой объект.","error");}
    loadInspections(object?[object]:chosen);
    const actor=single && selectedActor(single);
    mapCommandBar.classList.toggle("empty",!single && !chosen.length);
    const ownBase=single && ["center","workshop"].includes(single.kind) && !single.targetUnitId &&
        (!state.competitive || single.team===state.competitive.team);
    hud["selection-title"].textContent=single ? nameOf(single) : chosen.length ? "Выбрано дронов · "+chosen.length : android ? "Коснитесь объекта на карте" : "Выберите объект";
    const side=hud["selection-side"], team=single?.team ?? actor?.team;
    side.hidden=!TEAM_COLORS[team];
    side.title=TEAM_NAME[team] ?? "";
    side.setAttribute("aria-label",side.title);
    side.style.backgroundColor=TEAM_COLORS[team] ?? "";
    const icons=hud["selection-icons"], iconMarkers=single ? [single] : chosen;
    const signature=JSON.stringify(iconMarkers.map(m=>[markerKey(m),m.kind,m.team,unitSymbol(m),nameOf(m)]));
    if (icons.dataset.signature!==signature) {
        icons.dataset.signature=signature;
        icons.replaceChildren(...iconMarkers.map(m=>{
            const linked=!!m.unitId && chosen.length>1;
            const tile=document.createElement(linked?"button":"span");
            tile.className="unit-portrait";
            tile.title=nameOf(m);
            tile.setAttribute("aria-label",nameOf(m));
            if (linked) {
                tile.type="button";tile.dataset.unit=m.unitId;
                tile.addEventListener("click",e=>setMapSelection([m.unitId],e.shiftKey || multiPick,true));
            }
            const icon=document.createElement("canvas");icon.setAttribute("aria-hidden","true");portrait(icon,m);tile.append(icon);
            return tile;
        }));
    }
    const rows=single ? selectionFacts(single,actor,state,ownBase,session.scenario) : [];
    const detector=single?.unitId && session.wire?.observations.find(v=>v.locator.id===single.unitId)?.locator;
    if (Number.isFinite(detector?.sightRadiusMeters)) rows.push(["Обзор",detector.sightRadiusMeters.toFixed(1)+" м"]);
    const shop=!!(ownBase && single.kind==="workshop" && (state.arena?.workshop || state.workshop));
    if (session.crew?.orders.length && (shop || single?.unitId)) {
        const last=session.crew.orders.find(o=>o.unitId===(shop?"workshop":single.unitId));
        const team=session.crew.commanders;
        if(last && (team.length>1 || !team.some(c=>c.id===last.commanderId && c.self))) {
            rows.push(["Приказ",last.name+" · "+(ACTION_LABELS[last.action] ?? last.action)]);
        }
    }
    const can = mapOrdersAvailable();
    rows.push(...systemRows(state,single,shop,single?.unitId&&session.sensorDetails?.get(single.unitId)));
    shopControls.hidden=!(can && shop && state.arena?.systems);
    shopControls.disabled=!!session.sending;
    production.update();
    updateFieldPanel({session,state,single,actor,rows,shop,ownBase,can,mode:mapMode,
        observer:android||session.observe,group:chosen.length>1,
        id:single?markerKey(single):chosen.map(markerKey).join(","),
        parts:single&&droneId(single)?partLoadout(single,actor):[]});
    hud["map-center"].hidden=!single && !chosen.length;
    if (android) return;
    const available=new Set(can?chosen.flatMap(commandsFor):[]);
    const busy=!!session.sending;
    hud["map-multi"].hidden=!can || !touchMap || !scene.markers.some(m=>m.unitId);
    hud["map-multi"].setAttribute("aria-pressed",String(multiPick));
    hud["map-attack"].hidden=!available.has("FIRE");hud["map-attack"].disabled=busy;
    hud["map-attack"].setAttribute("aria-pressed",String(mapMode==="FIRE"));
    hud["map-scan"].hidden=!can || chosen.length!==1 || !session.units?.some(u=>u.id===single?.unitId && u.locator);
    hud["map-scan"].disabled=!!session.scanning || busy;
    hud["map-workshop"].hidden=!(can && shop);
    const own=can && chosen.length===1 && single?.unitId;
    hud["map-link"].hidden=!(own && (session.scenario===FFA ? unitSymbol(single).wave :
        ["relay","pursuer"].includes(own) && [RECOVERY,"wave-speedlink"].includes(session.scenario)));
    const extra=hud["map-cargo-actions"];
    const types=Object.keys(ACTION_LABELS).filter(t=>available.has(t) && !["GO","TURN","FIRE","DROP_CARGO"].includes(t) && (t!=="DISASSEMBLE"||chosen.length===1));
    if (state.arena?.systems && chosen.length===1) {
        for(const t of ["TAKE","PATCH","REARM"])if(available.has(t))types.push(t+"_ID");
        if(available.has("REARM") && available.has("HANDOFF"))types.push("REARM_ALLY");
        if(available.has("FIRE") && chosen[0].ffaParts?.includes("gun-precision"))types.push("FIRE_ID");
    }
    if(available.has("TURN") && available.has("PUT_GROUND"))types.splice(types.indexOf("PUT_GROUND")+1,0,"BESIDE");
    if (extra.dataset.types!==types.join()) {
        extra.dataset.types=types.join();
        extra.replaceChildren(...types.map(type=>{
            const b=text("button",ACTION_LABELS[type]);b.type="button";b.dataset.command=type;
            b.onclick=()=>performHudAction(type);
            return b;
        }));
    }
    for (const b of extra.children) {
        const type=b.dataset.command;
        const action=type==="BESIDE"?"PUT_GROUND":commandOf(type);
        b.hidden=!chosen.some(m=>commandsFor(m).includes(action) && personalAction(selectedActor(m),type==="REARM_ALLY"?type:action));
        if(supplies.has(type) && chosen.length!==1)b.hidden=true;
        b.disabled=busy;
        if (targetActions.has(type)) b.setAttribute("aria-pressed",String(mapMode===type));
    }
}
function performHudAction(type) {
    if (!mapOrdersAvailable() || session.sending) return;
    if(supplies.has(type))return production.open(markedUnits()[0]?.unitId,type);
    if(type==="SALVO"){changeMapMode(type,"Укажите точку в зоне обзора локатора");return;}
    if(type==="BESIDE"){
        const actors=markedUnits().filter(m=>commandsFor(m).includes("TURN") && commandsFor(m).includes("PUT_GROUND") && personalAction(selectedActor(m),"PUT_GROUND"));
        const orders=actors.flatMap(m=>putBeside(plannedUnit(m),mapObjects(),scene.bounds,scene.reserved));
        if(!orders.length){mapFeedback("Нет свободного места сбоку.","error");return;}
        void sendMapOrders(orders,actors[0]);return;
    }
    if(type==="DISASSEMBLE")return dismantle(markedUnits()[0].unitId);
    if(type==="UNLOAD"){
        const home=ownWorkshop()??scene.markers.find(m=>m.kind==="center" && !m.targetUnitId);
        if(home){
            const orders=objectActions(home,markedUnits().map(plannedUnit),session.latest,commandsFor).filter(a=>a.type==="UNLOAD").flatMap(a=>a.orders);
            if(orders.length){void sendMapOrders(orders,home);return;}
        }
    }
    if (targetActions.has(type)) {changeMapMode(type,"Укажите объект на карте · "+ACTION_LABELS[type]);return;}
    const actors=markedUnits().filter(m=>commandsFor(m).includes(type) && personalAction(selectedActor(m),type));
    if (actors.length) void sendMapOrders(actors.map(m=>({type,unitId:m.unitId})),actors[0]);
}

function screenPoint(event) {
    const bounds = canvas.getBoundingClientRect();
    return { x:event.clientX - bounds.left, y:event.clientY - bounds.top };
}

function cameraFromProjection() {
    return { ...toWorld({x:canvas.clientWidth / 2, y:canvas.clientHeight / 2}, projection), scale:projection.scale };
}

function drawTarget(point) {
    const target = { ...point, expires:performance.now() + 1200 };
    mapDestination = target;
    drawMap();
    setTimeout(() => {
        if (mapDestination !== target) return;
        mapDestination = null;
        drawMap();
    }, 1200);
}

const mapTip=document.querySelector("#map-tip");
const holdRing=document.querySelector("#hold-ring");
const HOLD_MS=480;
holdRing.style.setProperty("--hold-time",HOLD_MS+"ms");
function besidePointer(node,x,y) {
    node.style.left=Math.max(6,Math.min(x+14,innerWidth-node.offsetWidth-6))+"px";
    node.style.top=Math.max(6,Math.min(y+14,innerHeight-node.offsetHeight-6))+"px";
}
function cancelHold() {
    clearTimeout(mapGesture?.hold);
    holdRing.classList.remove("running");
}
function startHold(gesture,event) {
    const {clientX:x,clientY:y}=event;
    const marker=objectAt(gesture.start,gesture.projection);
    if(!marker)return;
    const key=markerKey(marker);
    holdRing.classList.add("running");
    besidePointer(holdRing,x,y);
    gesture.hold=setTimeout(()=>{
        if(gesture!==mapGesture || gesture.dragging)return;
        cancelHold();
        gesture.handled=true;
        const live=mapObjects().find(m=>markerKey(m)===key);
        if(live)showMapObjectActions(live,markedUnits(),x,y);
    },HOLD_MS);
}
canvas.addEventListener("pointerleave",()=>mapTip.hidden=true);
document.addEventListener("pointerdown",e=>{
    if(!mapObjectActions.contains(e.target)) mapObjectActions.hidden=true;
});
window.addEventListener("blur",()=>{cancelHold();mapGesture=null;mapTouches.clear();mapTip.hidden=true;});
function showMapObjectActions(marker, selected,x,y) {
    const title = text("strong",nameOf(marker));
    const actions = text("div","","command-row");
    const current = session;
    const key=markerKey(marker);
    mapObjectActions.dataset.key=key;
    for (const {label,type} of mapOrdersAvailable()?objectActions(marker,selected.map(plannedUnit),current.latest,commandsFor):[]) {
        const button = text("button",label,"tonal");
        button.type = "button";
        button.addEventListener("click",() => {
            if (session!==current) return;
            const live=mapObjects().find(m=>markerKey(m)===key);
            const action=live && objectActions(live,markedUnits().map(plannedUnit),current.latest,commandsFor).find(a=>a.type===type);
            if (action) void sendMapOrders(action.orders,live);
            else {mapObjectActions.hidden=true;mapFeedback("Действие больше недоступно.");}
        });
        actions.append(button);
    }
    if(marker.unitId && mapOrdersAvailable() && current.units?.some(u=>u.id===marker.unitId && u.locator)){
        const scan=text("button","Сканировать","tonal");
        scan.onclick=()=>{setMapSelection([marker.unitId],false);void scanSelection();};
        actions.append(scan);
    }
    const close = text("button","Закрыть","text-button");
    close.type = "button";
    close.addEventListener("click",() => { mapObjectActions.hidden=true; canvas.focus({preventScroll:true}); });
    const info=text("button","Сведения","text-button");
    info.type="button";info.onclick=()=>{const live=mapObjects().find(m=>markerKey(m)===key);if(live) live.unitId?setMapSelection([live.unitId],false):chooseObject(live);};
    actions.append(info,close);
    mapObjectActions.replaceChildren(title,actions);
    mapObjectActions.hidden = false;
    besidePointer(mapObjectActions,x,y);
}

function orderFromMap(screen, mode = "order") {
    const current = session;
    if (!projection || !mapOrdersAvailable()) return;
    const markers = selectableMarkers().filter(marker => mapSelection.has(marker.unitId));
    if (!markers.length) {
        const object=objectAt(screen,projection);
        if (object?.unitId) setMapSelection([object.unitId],false);
        else if (object) chooseObject(object);
        else mapFeedback("Сначала выберите дрон.","error");
        return;
    }
    const point = toWorld(screen, projection);
    const [lead] = markers;
    if (mode === "turn") {
        return sendMapOrders(markers.length === 1 && commandsFor(lead).includes("TURN")
            ? [{type:"TURN",unitId:lead.unitId,headingRadians:Math.atan2(point.y-lead.y,point.x-lead.x)}] : [],point);
    }
    const object = objectAt(screen,projection,mapObjects().filter(m=>!mapSelection.has(m.unitId)));
    if(mode==="SALVO"){
        const orders=markers.filter(m=>commandsFor(m).includes(mode)).map(m=>({type:mode,unitId:m.unitId,target:{x:point.x,y:point.y}}));
        return sendMapOrders(orders,point);
    }
    if(["PATCH","SWAP_CPU","BOARD_SWAP","TOUCH"].includes(mode)){
        const targetUnitId=mode==="PATCH"?object?.unitId:object?.targetUnitId;
        if(!targetUnitId || targetUnitId.startsWith("base:")){
            mapFeedback(mode==="PATCH"?"Выберите свой повреждённый дрон рядом.":"Нужен чужой наземный дрон рядом.","error");return;
        }
        const orders=markers.filter(m=>commandsFor(m).includes(mode)).map(m=>({type:mode,unitId:m.unitId,targetUnitId}));
        return sendMapOrders(orders,object);
    }
    if (targetActions.has(mode)) {
        const action=object && objectActions(object,markers.map(plannedUnit),current.latest,commandsFor).find(a=>a.type===mode);
        if (action) return sendMapOrders(action.orders,object);
        mapFeedback(mode==="REPAIR"?"Нужен повреждённый дрон и запчасти в кузове.":mode==="FIRE"?"Укажите видимую цель.":"Укажите видимую кучу деталей.","error");
        return;
    }
    if (object) {
        const action=objectActions(object,markers.map(plannedUnit),current.latest,commandsFor).find(a=>a.primary);
        if(action)return sendMapOrders(action.orders,object);
        mapFeedback("Нет подходящего действия. Удерживайте ПКМ для меню.");
        return;
    }
    const orders = formation(markers.filter(marker=>commandsFor(marker).includes("GO")),point,scene.bounds)
        .map(order=>({type:"GO",...order}));
    return sendMapOrders(orders,point);
}

async function sendSequence(current,id,orders) {
    const scenario=current.scenario;
    return current.dispatcher.enqueue(id,async signal=>{
        const live=()=>{
            signal.throwIfAborted();
            if(session!==current || current.scenario!==scenario || current.latest?.phase!=="RUNNING")
                throw new DOMException("Матч завершён","AbortError");
        };
        live();
        if (orders.length===1 && orders[0].type==="GO") {
            const path="/queue/"+encodeURIComponent(id);
            const move=onlyMove(await gameRequest(path,current));
            live();
            if(move){
                // Delete that specific receipt, never clear a teammate's new orders.
                try {await gameRequest(path,current,"POST",{action:"REMOVE",orderId:move.id});}
                catch(e){if(e.code!=="INVALID_ORDER")throw e;}
                current.mapReceipts.delete(move.id);
            }
        }
        const actor=scene.markers.find(m=>m.unitId===id);
        const book=inspectedUnits.get(id)?.orders;
        const from=[...runningOrders(book),...(book?.queue??[])].findLast(o=>o?.type==="GO")?.target;
        const receipts=[];
        for(const order of routeApproach(orders,actor,scene,from)) {
            live();
            receipts.push(await commandRequest(current,order,signal));
        }
        return receipts;
    });
}

async function sendMapOrders(orders,point) {
    const current=session;
    if(!mapOrdersAvailable())return;
    mapObjectActions.hidden=true;
    if(!orders.length){mapFeedback("Нет доступного действия.","error");return;}
    drawTarget(point);
    const groups=new Map();
    for(const order of orders){
        if(!groups.has(order.unitId))groups.set(order.unitId,[]);
        groups.get(order.unitId).push(order);
    }
    const ticket=current.lastDispatch={};
    mapFeedback(orders.length>1?"В очередь · "+orders.map(o=>ACTION_LABELS[o.type]).join(" → "):"Отправка…");
    const results=await Promise.allSettled([...groups].map(([id,batch])=>sendSequence(current,id,batch)));
    if(session!==current || ticket!==current.lastDispatch)return;
    const failure=results.find(r=>r.status==="rejected" && r.reason.name!=="AbortError");
    const receipts=results.flatMap(r=>r.status==="fulfilled"?r.value:[]);
    if(failure)mapFeedback(failure.reason.message,"error");
    else if(receipts.length)mapFeedback(receipts.length===1?"Приказ принят":"Принято приказов · "+receipts.length);
    if(competitive(current.scenario) && receipts.length)void showCompetitiveResults(current,receipts);
    updateControls();
}

function touchPair() {
    const [a,b] = [...mapTouches.values()];
    return { point:{x:(a.x+b.x)/2,y:(a.y+b.y)/2}, distance:Math.max(1,Math.hypot(a.x-b.x,a.y-b.y)) };
}

canvas.addEventListener("pointerdown", event => {
    if (!projection || ![0,1,2].includes(event.button)) return;
    const touch = event.pointerType === "touch";
    if (!touch && (mapGesture || !event.isPrimary)) return;
    event.preventDefault();
    cancelHold();
    mapTip.hidden=true;
    canvas.focus({preventScroll:true});
    canvas.setPointerCapture(event.pointerId);
    const point = screenPoint(event);
    mapObjectActions.hidden = true;
    mapCamera ??= cameraFromProjection();
    if (touch) {
        mapTouches.set(event.pointerId,point);
        if (mapTouches.size === 2) {
            const start = touchPair();
            mapGesture = {type:"pinch",distance:start.distance,anchor:toWorld(start.point,projection),scale:projection.scale};
            return;
        }
        if (mapTouches.size !== 1 || mapGesture) return;
    }
    mapGesture = {id:event.pointerId, start:point, end:point, projection, camera:{...mapCamera},
        type:android ? "inspect" : touch ? "tap" : event.button ? "pan" : "select", command:event.button === 2,
        dragging:false, extend:event.shiftKey};
    if(mapGesture.command || touch)startHold(mapGesture,event);
});
canvas.addEventListener("pointermove", event => {
    const point = screenPoint(event);
    if (!mapGesture && projection && event.pointerType==="mouse" && mapObjectActions.hidden) {
        const marker=objectAt(point,projection);
        mapTip.hidden=!marker;
        canvas.style.cursor=mapMode?"crosshair":marker?"pointer":"";
        if(marker) {
            const action=mapOrdersAvailable() && objectActions(marker,markedUnits().map(plannedUnit),session.latest,commandsFor).find(a=>a.primary);
            mapTip.dataset.key=markerKey(marker);
            mapTip.textContent=nameOf(marker)+(action?" · ПКМ — "+action.label:"");
            besidePointer(mapTip,event.clientX,event.clientY);
        }
    }
    if (mapTouches.has(event.pointerId)) {
        mapTouches.set(event.pointerId,point);
        if (mapGesture?.type === "pinch" && mapTouches.size >= 2) {
            const pair = touchPair();
            positionMapCamera(mapGesture.anchor,pair.point,mapGesture.scale*pair.distance/mapGesture.distance);
            return;
        }
    }
    if (mapGesture?.id !== event.pointerId) return;
    if(mapGesture.handled)return;
    const dx = point.x - mapGesture.start.x, dy = point.y - mapGesture.start.y;
    mapGesture.end = point;
    mapGesture.dragging ||= Math.hypot(dx, dy) >= DRAG_THRESHOLD;
    if(mapGesture.dragging)cancelHold();
    if ((mapGesture.type === "pan" || mapGesture.type === "inspect") && mapGesture.dragging) {
        const {x, y, scale} = mapGesture.camera;
        mapCamera = { x:x - dx / scale, y:y - dy / scale, scale };
    }
    drawMap();
});
canvas.addEventListener("pointerup", event => {
    mapTouches.delete(event.pointerId);
    if (mapGesture?.type === "pinch") {
        if (!mapTouches.size) mapGesture = null;
        return;
    }
    if (mapGesture?.id !== event.pointerId) return;
    const gesture = mapGesture;
    cancelHold();
    mapGesture = null;
    if(gesture.handled)return;
    const point = screenPoint(event);
    if (gesture.type === "inspect") {
        if (!gesture.dragging) {
            const object=objectAt(point,gesture.projection);
            if (object?.unitId) setMapSelection([object.unitId],false);
            else if (object) chooseObject(object);
            else setMapSelection([],false);
        }
        return;
    }
    if (gesture.type === "pan") {
        if (gesture.command && !gesture.dragging) {
            const mode=mapMode ?? "order";mapMode=null;updateMapControls();void orderFromMap(point,mode);
        }
        drawMap();
        return;
    }
    if (!gesture.dragging && mapMode) {
        const mode = mapMode;
        mapMode = null;
        updateMapControls();
        void orderFromMap(point, mode);
        return;
    }
    const candidates = scene.markers.filter(m=>m.unitId);
    if (gesture.type === "tap") {
        if (gesture.dragging) return;
        const marker = objectAt(point,gesture.projection,candidates);
        const object = marker ?? objectAt(point,gesture.projection);
        if (marker) setMapSelection([marker.unitId],multiPick,true);
        else if (object && !multiPick) chooseObject(object);
        else if (!multiPick && mapSelection.size && mapOrdersAvailable()) void orderFromMap(point);
        else if (object) chooseObject(object);
        return;
    }
    if (gesture.dragging) setMapSelection(unitsInRectangle(candidates, rectangle(gesture.start, point), gesture.projection), gesture.extend);
    else {
        const marker = objectAt(point,gesture.projection,candidates) ?? objectAt(point,gesture.projection);
        if (marker && !marker.unitId) chooseObject(marker);
        else setMapSelection(marker ? [marker.unitId] : [], gesture.extend, true);
    }
});
function cancelMapGesture(event) {
    mapTouches.delete(event.pointerId);
    if (mapGesture?.id !== event.pointerId && !(mapGesture?.type === "pinch" && !mapTouches.size)) return;
    cancelHold();
    mapGesture = null;
    drawMap();
}
canvas.addEventListener("pointercancel", cancelMapGesture);
canvas.addEventListener("lostpointercapture", cancelMapGesture);
canvas.addEventListener("contextmenu", event => {
    event.preventDefault();
});
function positionMapCamera(anchor,screen,requestedScale) {
    const scale = Math.min(64,Math.max(.25,requestedScale));
    mapCamera = { x:anchor.x+(canvas.clientWidth/2-screen.x)/scale,
        y:anchor.y+(canvas.clientHeight/2-screen.y)/scale,scale };
    drawMap();
}

function zoomMap(factor, point = {x:canvas.clientWidth / 2, y:canvas.clientHeight / 2}) {
    if (!projection || mapGesture) return;
    mapObjectActions.hidden = true;
    positionMapCamera(toWorld(point,projection),point,projection.scale*factor);
}

canvas.addEventListener("wheel", event => {
    if (!projection || mapGesture) return;
    event.preventDefault();
    zoomMap(Math.exp(-Math.sign(event.deltaY) * .17),screenPoint(event));
}, {passive:false});
mapZoomIn.addEventListener("click", () => zoomMap(1.42));
mapZoomOut.addEventListener("click", () => zoomMap(1 / 1.42));
mapInspectModel.addEventListener("click", () => {
    openPanel("Осмотр объекта",droneModels.panel);
    droneModels.panel.open = true;
    droneModels.panel.scrollIntoView({block:"nearest"});
    droneModels.panel.querySelector("summary").focus({preventScroll:true});
});
function centerSelection() {
    const group=inspectedMarker()?[inspectedMarker()]:markedUnits();
    if (!group.length || !projection) return;
    const bounds=group.reduce((b,m)=>[Math.min(b[0],m.x),Math.max(b[1],m.x),Math.min(b[2],m.y),Math.max(b[3],m.y)],
        [Infinity,-Infinity,Infinity,-Infinity]);
    mapCamera={x:(bounds[0]+bounds[1])/2,y:(bounds[2]+bounds[3])/2,scale:Math.min(projection.scale,
        Math.max(1,canvas.clientWidth-48)/Math.max(.01,bounds[1]-bounds[0]),Math.max(1,canvas.clientHeight-48)/Math.max(.01,bounds[3]-bounds[2]))};
    drawMap();
}
hud["map-center"].onclick=centerSelection;
hud["map-link"].onclick=()=>{
    openPanel("Пилотирование · WaveSpeedlink",speedlinkControls);
    speedlinkControls.scrollIntoView({block:"center"});
    [startControl,startObserve,closeLink].find(b=>!b.hidden && !b.disabled)?.focus({preventScroll:true});
};
hud["map-multi"].onclick=()=>{multiPick=!multiPick;updateMapControls();};
hud["map-attack"].onclick=()=>performHudAction("FIRE");
hud["map-scan"].onclick=scanSelection;
async function stopSelected(){
    const current=session;
    if (!mapOrdersAvailable() || current.sending) return;
    const actors=markedUnits().filter(m=>commandsFor(m).length);
    current.sending=true;updateControls();
    try {
        const results=await Promise.allSettled(actors.map(m=>cancelUnitOrders(current,m.unitId)));
        if (session!==current) return;
        const failed=results.find(r=>r.status==="rejected");
        mapFeedback(failed ? "Отмена принята для "+results.filter(r=>r.status==="fulfilled").length+" из "+actors.length+". "+failed.reason.message :
            "Приказы отменены · "+actors.length,failed?"error":"");
    } finally {current.sending=false;if(session===current)updateControls();}
};
document.addEventListener("keydown",event=>{
    if (android) return;
    if (root.dataset.screen!=="field" || event.defaultPrevented || event.isComposing || event.altKey || event.repeat || !session?.latest ||
        mapCommandBar.hidden || document.querySelector("dialog[open]") || event.target.closest?.("input,textarea,select,[contenteditable=true],#drone-model-panel,#mcp-connection")) return;
    if (!event.target.closest?.(".map-card,#battle-nav") && event.target!==document.body) return;
    const mod=event.ctrlKey || event.metaKey, code=event.code;
    if (/^Digit[1-9]$/.test(code)) {
        const n=code.slice(-1);
        if (mod) {
            if (!mapSelection.size) return;
            controlGroups.set(n,[...mapSelection]);mapFeedback("Группа "+n+" сохранена · "+mapSelection.size);
        } else {
            if (!controlGroups.has(n)) return;
            const ids=new Set(controlGroups.get(n));
            const live=scene.markers.filter(m=>ids.has(m.unitId)).map(m=>m.unitId);
            setMapSelection(live,event.shiftKey);
            if (lastGroup?.n===n && performance.now()-lastGroup.time<450) centerSelection();
            lastGroup={n,time:performance.now()};
        }
    } else if (mod && code==="KeyA") setMapSelection(scene.markers.filter(m=>m.unitId).map(m=>m.unitId),false);
    else if (mod) return;
    else if (code==="Escape") {
        if (!mapObjectActions.hidden) mapObjectActions.hidden=true;
        else if (mapMode) {mapMode=null;updateMapControls();mapFeedback("Выбор цели отменён.");}
        else setMapSelection([],false);
    } else if (code==="Space") {
        if (event.target.closest?.("button,summary,a")) return;
        centerSelection();
    } else {
        if (code==="KeyX") {event.preventDefault();void stopSelected();return;}
        if(code==="KeyM" && mapOrdersAvailable() && markedUnits().length){event.preventDefault();changeMapMode("order","Укажите точку назначения");return;}
        const button={KeyT:mapTurn,KeyA:hud["map-attack"],KeyR:hud["map-scan"]}[code];
        if (!button || button.hidden || button.disabled || session.speedlink?.control && session.speedlink.stream) return;
        button.click();
    }
    event.preventDefault();
});
unit.addEventListener("change", () => {
    const id = selectedUnitId(session);
    if (selectableMarkers().some(marker => marker.unitId === id)) setMapSelection([id], false);
    else updateControls();
});
mapFit.addEventListener("click", () => {
    mapCamera=null;mapObjectActions.hidden=true;
    if (session)session.fitting=true;
    drawMap();
    if (projection)mapCamera=cameraFromProjection();
    if (session)session.fitting=false;
});
function changeMapMode(mode, message) {
    mapMode = mapMode === mode ? null : mode;
    mapFeedback(mapMode ? message : "");
    updateMapControls();
}

mapTouchOrder.addEventListener("click", () => changeMapMode("order", "Укажите точку назначения или объект на карте."));
mapTurn.addEventListener("click", () => changeMapMode("turn", "Укажите на карте направление разворота."));

async function refreshRoomSlots(current, afterChange = false) {
    if (!current?.latest || (current.loadingSlots && !afterChange)) return;
    // A poll started before a setup command can still contain the old readiness.
    const load = current.loadingSlots = Symbol();
    const phase = current.latest.phase, scenario=current.scenario;
    try {
        const {slots,owner,preview,players,invitations,lobby,crew} = await gameRequest("/slots", current);
        if (session !== current || current.scenario!==scenario || current.loadingSlots!==load) return;
        current.lobby=lobby;
        current.crew=crew ?? null;
        remember(current);
        current.slots = slots;
        current.roster=players ?? [];
        if (invitations) Object.assign(current,invitations);
        current.ffaSlots = slots;
        current.roomOwner = owner;
        current.roomPreview = preview;
        current.slotsPhase = phase;
    } catch (error) {
        if (session !== current || current.loadingSlots!==load) return;
        if (!current.slots) current.slots = [];
        current.slotsPhase = phase;
    } finally {
        if (current.loadingSlots===load) {
            current.loadingSlots = null;
        }
        if (session === current && !current.loadingSlots) {
            updateRoomTools();
            if (current.latest?.phase==="WAITING" && (current.lobby || current.scenario===FFA)) updateFfaLobby(current,current.latest);
        }
    }
}

function reportRoomAction(message) {
    roomActionStatus.textContent = message;
    roomActionStatus.hidden = !message;
}

function updateRoomTools() {
    const current = session;
    roomTools.hidden = !current;
    const phase=current?.latest?.phase;
    const waitingBefore=root.dataset.waiting==="true";
    const waitingNow=phase==="WAITING";
    root.dataset.waiting=String(waitingNow);
    battleNav.hidden=!current || waitingNow;
    if (current && phase && waitingBefore!==waitingNow) showBattleScreen(waitingNow?"room":"field");
    if (current) {
        const name=missionOptions.find(o=>o.value===current.scenario)?.label ?? current.scenario;
        document.querySelector("#map-title").textContent=name+(current.observe?" · Наблюдение":"");
    }
    if (!current) return;
    if (phase && crewPanel.dataset.phase!==phase) {
        crewPanel.open=true;
        crewPanel.dataset.phase=phase;
    }
    const missionLabel=missionOptions.find(o=>o.value===current.scenario)?.label ?? current.scenario;
    document.querySelector("#room-mode").textContent=missionLabel+" · "+(phase==="WAITING"?"ожидание игроков":current.observe?"наблюдатель":competitive(current.scenario)?"командующий":android?"наблюдение":"управление");
    menu.stage(current);
    teamActions(current);
}
crewPanel.addEventListener("toggle",()=>{ if (crewPanel.open && session) void refreshRoomSlots(session); });

async function changeTeam(team) {
    const current=session;
    if (!current || current.changingTeam || current.leaving || current.latest?.phase!=="WAITING") return;
    current.changingTeam=true;
    updateRoomTools();
    try {
        await current.setupQueue;
        if(session!==current || current.leaving)return;
        const access=await gameRequest("/room-team",current,"POST",{team});
        if(session!==current)return;
        // Retire requests using the previous seat, keeping the waiting room visible.
        clearTimeout(current.timer);
        const next={...current, token:access.token, controlCode:access.controlCode,
            roomCode:access.roomCode, observationCode:access.observationCode,
            controller:new AbortController(), loadingSlots:null, timer:null};
        session=next;
        current.controller.abort();
        remember(next);
        reportRoomAction("");
        await refreshRoomSlots(next,true);
        next.changingTeam=false;
        if(session===next){
            updateRoomTools();
            void poll(next);
        }
    } catch (error) {
        if(session===current)reportRoomAction(error.status===409 ? "Команда уже занята или матч начался." : error.message);
    } finally {
        current.changingTeam=false;
        if(session===current)updateRoomTools();
    }
}

function gameServerOrigin(address) {
    try {
        const url = new URL(address);
        if (web && url.origin !== location.origin) return null;
        const supported = url.protocol === "https:" || !android && url.protocol === "http:";
        if (supported && !url.username && !url.password && url.port !== "0"
                && url.pathname === "/" && !url.search && !url.hash) return url.origin;
    } catch { /* Invalid addresses are handled by the caller. */ }
    return null;
}

function restoreAccessFile(json) {
    try {
        if (typeof json !== "string" || json.length > 4096) throw new Error();
        const data = JSON.parse(json);
        const origin = gameServerOrigin(data.server);
        if (!origin || !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(data.gameId ?? "")
                || !/^[A-Za-z0-9._~+/=-]{1,512}$/.test(data.token ?? "")) throw new Error();
        if (creation) return;
        form.elements.server.value = origin;
        beginSession({server:origin, id:data.gameId, token:data.token, scenario:missionOptions.some(opt => opt.value === data.mission)
            ? data.mission : form.elements.mission.value, observe:data.role === "OBSERVER",
            controlCode:data.controlCode, roomCode:data.roomCode, observationCode:data.observationCode});
    } catch {
        status("Не удалось открыть файл доступа к комнате.", "error");
    }
}

document.querySelector("#import-access").addEventListener("click", () => {
    if (android) android.openAccessFile();
    else accessFile.click();
});
accessFile.addEventListener("change", async () => {
    const [file] = accessFile.files;
    accessFile.value = "";
    if (!file) return;
    try {
        restoreAccessFile(file.size <= 4096 ? await file.text() : null);
    } catch {
        restoreAccessFile(null);
    }
});
document.querySelector("#export-access").addEventListener("click", () => {
    const current = session;
    if (!current?.latest || current.observe) return;
    const json = JSON.stringify({server:new URL(current.server).origin, gameId:current.id, token:current.token,
        role:"PLAYER", mission:current.scenario, roomCode:current.roomCode, observationCode:current.observationCode}, null, 2);
    if (android) android.saveAccessFile(json);
    else {
        const url = URL.createObjectURL(new Blob([json], {type:"application/json"}));
        const link = document.createElement("a");
        link.href = url;
        link.download = "w22ndc-access.json";
        link.click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
    }
    mcpCopyStatus.textContent = "Файл даёт управление этой стороной. Выберите его в другом клиенте или передайте локальному MCP.";
});
document.querySelector("#lobby-scan").addEventListener("click",()=>{
    if (android) android.scanRoomCode(); else document.querySelector("#qr-file").click();
});
let decoder;
document.querySelector("#qr-file").addEventListener("change",async event=>{
    const file=event.target.files?.[0];
    event.target.value="";
    if (!file) return;
    let bitmap;
    try {
        if (!decoder) decoder=new Promise((resolve,reject)=>{
            const script=document.createElement("script"); script.src=new URL("./room-qr-decoder.js",import.meta.url);
            script.onload=()=>resolve(globalThis.jsQR);
            script.onerror=()=>{decoder=null;reject(Error("QR"));}; document.head.append(script);
        });
        const read=await decoder;
        bitmap=await createImageBitmap(file);
        const scale=Math.min(1,1800/Math.max(bitmap.width,bitmap.height));
        const surface=document.createElement("canvas");
        surface.width=Math.max(1,Math.round(bitmap.width*scale));surface.height=Math.max(1,Math.round(bitmap.height*scale));
        const ctx=surface.getContext("2d",{willReadFrequently:true});ctx.drawImage(bitmap,0,0,surface.width,surface.height);
        const pixels=ctx.getImageData(0,0,surface.width,surface.height);
        const raw=read(pixels.data,pixels.width,pixels.height)?.data ?? "";
        if (!parseInvitation(raw)) throw Error("QR");
        form.elements.roomCode.value=raw;
        await joinByCode();
    } catch { status("На изображении не найден QR-код комнаты W22NDC.","error"); }
    finally { bitmap?.close(); }
});
const menu=createMenu({session:()=>session,request:gameRequest,join:joinCompetitiveRoom,
    changeTeam,teamNames:TEAM_NAME,serverOrigin:gameServerOrigin,probe:showServerVersion,refreshSlots:refreshRoomSlots,message:reportRoomAction,isAndroid:!!android});
offerResume();
void menu.load();
const mapResizer = new ResizeObserver(drawMap);
mapResizer.observe(canvas);
mapResizer.observe(overview);
document.fonts?.load('11px "IBM Plex Mono"').then(drawMap, () => {});
renderState(null);
updateControls();
form.elements.server.addEventListener("change", showServerVersion);
void showClientVersion();
if (android) {
    globalThis.w22ndcAndroidInvitation = (code, usePublicServer) => {
        pendingRoomInvitation = {code, usePublicServer};
        updateControls();
    };
    globalThis.w22ndcAndroidAccessFile = restoreAccessFile;
    android.ready();
}
void showServerVersion();
