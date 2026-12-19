// Use a disposable local game server and demo-client proxy. ASSET_DIR can point at extracted APK assets.
import assert from "node:assert/strict";
import {readFile} from "node:fs/promises";
import {createRequire} from "node:module";
import path from "node:path";
import {fileURLToPath} from "node:url";

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
const assets=process.env.ASSET_DIR || fileURLToPath(new URL("../public/",import.meta.url));
const server=process.env.ROOM_BACKEND || "http://127.0.0.1:18198";
const proxy=process.env.MAP_CLIENT || "http://127.0.0.1:18194";
const origin="https://w22ndc.local";
const version=(await readFile(new URL("../DemoClient.java",import.meta.url),"utf8")).match(/String VERSION = "([^"]+)"/)[1];
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const seats=[];
async function api(route,method,data,seat) {
    const r=await fetch(server+"/api/v2"+route,{method,headers:{"Content-Type":"application/json","User-Agent":"W22NDC/"+version,
        ...(seat?{"X-Game-Id":seat.gameId,Authorization:"Bearer "+seat.token}:{})},body:data && JSON.stringify(data)});
    assert(r.ok,route+" "+r.status);
    return r.status===204?null:r.json();
}
async function room(settings) {
    const seat=await api("/games","POST",settings);
    seats.push(seat);
    return seat;
}
async function mobile(options={}) {
    const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:393,height:852},...options});
    const errors=[],calls=[],sockets=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route(origin+"/**",async route=>{
        const name=new URL(route.request().url()).pathname.slice(1) || "index.html";
        const type={".html":"text/html",".css":"text/css",".js":"text/javascript",".ttf":"font/ttf",".png":"image/png",".webp":"image/webp"};
        await route.fulfill({contentType:type[path.extname(name)] || "application/octet-stream",body:await readFile(path.join(assets,name))});
    });
    await page.routeWebSocket(/.*/,socket=>{
        const route=new URL(socket.url()).pathname;
        socket.onMessage(message=>sockets.push([route,message]));
    });
    await page.exposeFunction("bridge",async(op,mission,id,token,method,body)=>{
        const query=new URLSearchParams({server});
        if (mission) query.set("mission",mission);
        if (id) query.set("id",id);
        calls.push([method,op]);
        const r=await fetch(proxy+op+"?"+query,{method,headers:{Origin:proxy,...(token?{Authorization:"Bearer "+token}:{}),
            ...(body?{"Content-Type":"application/json"}:{})},body:body || undefined});
        const data=await r.text();
        if (r.ok && op==="/missions") seats.push(JSON.parse(data));
        return [r.status,data];
    });
    await page.addInitScript(version=>{
        window.W22ndcAndroid={ready(){},clientVersion(){return version;},setLightTheme(){},
            request(seq,op,server,mission,id,token,method,body){
                window.bridge(op,mission,id,token,method,body).then(([status,text])=>window.w22ndcAndroidResponse(seq,status,text));
            }};
        // Record rendered symbol centres to tap the real map independently of scale and device orientation.
        const canvas=CanvasRenderingContext2D.prototype, translate=canvas.translate, clear=canvas.fillRect;
        const strokeRect=canvas.strokeRect, drawImage=canvas.drawImage;
        canvas.fillRect=function(x,y,w,h){
            if (this.canvas.id==="map" && !x && !y && w===this.canvas.clientWidth) window.symbols=[];
            if (this.canvas.id==="overview" && this.fillStyle==="#101620" && !x && !y && w===this.canvas.clientWidth) {
                window.overviewTerrain=window.overviewFog=null;
                window.overviewViewport=null;
            }
            return clear.call(this,x,y,w,h);
        };
        canvas.strokeRect=function(x,y,w,h){
            if(this.canvas.id==="overview" && this.strokeStyle==="#536a83")window.overviewTerrain={x,y,w,h};
            if (this.canvas.id==="overview" && this.strokeStyle==="#b9eedc") window.overviewViewport=[x,y,w,h];
            return strokeRect.call(this,x,y,w,h);
        };
        canvas.drawImage=function(layer,...args){
            if (this.canvas.id==="overview" && layer instanceof HTMLCanvasElement) {
                const data=layer.getContext("2d").getImageData(0,0,layer.width,layer.height).data;
                window.overviewFog={clear:data.some((n,i)=>i%4===3&&n<20),fog:data.some((n,i)=>i%4===3&&n>120)};
            }
            return drawImage.call(this,layer,...args);
        };
        canvas.translate=function(x,y){
            if (this.canvas.id==="map" && this.getTransform().e===0 && this.getTransform().f===0 && x>0 && y>0)
                window.symbols?.push([x,y]);
            return translate.call(this,x,y);
        };
    },version);
    await page.goto(origin);
    await page.evaluate(async () => {
        await Promise.all([".chassis-photo img",".project img"].map(selector=>document.querySelector(selector).decode()));
        await document.fonts.ready;
    });
    assert.equal(await page.locator(".project img").evaluate(el=>el.naturalWidth),192);
    assert(await page.locator(".chassis-art").isVisible());
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    return {page,calls,sockets,errors};
}

function onlyObservations(sockets) {
    return sockets.every(([route,data])=>{
        if (route!=="/api/v2/speedlink" || typeof data!=="string") return false;
        const [opcode,,,clientId]=JSON.parse(data);
        return opcode===69 || opcode===1 && clientId?.startsWith("map-");
    });
}
async function join(page,code) {
    await page.locator("#open-join").tap();
    await page.locator('[name="roomCode"]').fill(code);
    await page.locator("#join-room").tap();
    await page.locator("#map-command-bar").waitFor();
}
async function pick(page,match) {
    const points=()=>page.evaluate(()=>[...new Set(window.symbols.map(p=>p.map(Math.round).join(",")))]);
    const inspected=[];
    for (let i=0;i<(await points()).length;i++) {
        const [x,y]=(await points())[i].split(",").map(Number);
        const map=page.locator("#map"), box=await map.boundingBox();
        if (x>=box.width || y>=box.height) continue;
        await map.tap({position:{x,y},force:true});
        if (await match()) return;
        inspected.push(await page.locator("#selection-title").textContent());
    }
    throw Error("Object not selected from rendered map: "+inspected.join(", "));
}
async function checkGestures(page) {
    const map=page.locator("#map"), bounds=await map.boundingBox();
    const mid={x:Math.floor(bounds.x+bounds.width/2),y:Math.floor(bounds.y+bounds.height/2)};
    const cdp=await page.context().newCDPSession(page);
    const touch=(type,...points)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:points.map(([x,y],id)=>({x:mid.x+x,y:mid.y+y,id}))});
    const positions=()=>page.evaluate(()=>window.symbols.map(([x,y])=>[Math.round(x),Math.round(y)]));
    const start=await positions();
    await touch("touchStart",[0,0]);await touch("touchMove",[25,10]);await touch("touchEnd");
    const pan=await positions();
    assert(pan.some(([x,y])=>start.some(([a,b])=>Math.abs(x-a-25)<=1 && Math.abs(y-b-10)<=1)),"one-finger pan");
    await touch("touchStart",[-22,0],[22,0]);await touch("touchMove",[-40,0],[40,0]);await touch("touchEnd");
    assert.notDeepEqual(await positions(),pan,"pinch must zoom the map");
    assert.match(await page.locator("#selection-title").textContent(),/Куча/);
    await cdp.detach();
}
async function checkOverview(page) {
    if (await page.locator("#overview").isHidden()) await page.locator("#overview-toggle").tap();
    const mini=page.locator("#overview"), box=await mini.boundingBox();
    const viewport=()=>page.evaluate(()=>window.overviewViewport);
    await mini.tap({position:{x:box.width*.67,y:box.height*.52}});
    const initial=await viewport();
    assert(initial, "tap on the minimap must position the viewport");
    const cdp=await page.context().newCDPSession(page);
    const touch=(type,x,y)=>cdp.send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:box.x+x,y:box.y+y}]});
    await touch("touchStart",box.width*.67,box.height*.52);
    const start=await viewport();
    await touch("touchMove",box.width*.31,box.height*.62);
    const moved=await viewport();
    assert(moved && Math.abs(start[0]-moved[0])>4, "drag must move the viewport before lifting the finger");
    await touch("touchEnd");
    await cdp.detach();
}
try {
    if (process.env.SHOTS) {
        const {page,errors}=await mobile({viewport:{width:432,height:768},deviceScaleFactor:2.5});
        await page.locator('#net[data-live=true]').waitFor();
        await page.waitForFunction(()=>!document.querySelector("#find-rooms").disabled);
        await page.waitForTimeout(650);
        await page.screenshot({path:path.join(process.env.SHOTS,"lobby.png")});
        await page.locator("#theme-toggle").tap();
        await page.locator("#open-create").tap();
        await page.locator('input[value="pvp"]').tap();
        await page.waitForTimeout(650);
        await page.screenshot({path:path.join(process.env.SHOTS,"new-room.png")});
        assert.deepEqual(errors,[]);
        await page.close();
    }
    const host=await room({mode:"ffa",publicRoom:false});
    const rival=await api("/rooms/join","POST",{roomCode:host.roomCode,requestId:crypto.randomUUID()});
    seats.push(rival);
    await api("/rooms/start","POST",null,host);
    for (const spectator of [true,false]) {
        const {page,calls,sockets,errors}=await mobile();
        await join(page,spectator?host.observationCode:host.controlCode);
        for (const id of ["#map-touch-order","#map-stop","#map-units","#map-workshop","#pvp-cargo","#play-controls","#mcp-open"])
            assert(await page.locator(id).isHidden(),id);
        await pick(page,async()=>await page.locator("#selection-equipment button").count()>0);
        const part=page.locator("#selection-equipment button").first();
        assert.match(await part.getAttribute("aria-label"),/состояние/);
        await part.tap();
        assert((await page.locator("#part-description").innerText()).length>12);
        await pick(page,async()=>/Куча/.test(await page.locator("#selection-title").textContent()));
        assert.match(await page.locator("#info-body").innerText(),/Верхняя деталь/);
        assert.match(await page.locator("#info-body").innerText(),/Позиция/);
        if (process.env.SHOTS && spectator) await page.screenshot({path:path.join(process.env.SHOTS,"ffa-pile.png")});
        await checkGestures(page);
        await checkOverview(page);
        await page.setViewportSize({width:852,height:393});
        assert((await page.locator("#map").boundingBox()).height>100);
        assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        const field=await page.locator(".map-field").boundingBox(), mini=await page.locator("#overview").boundingBox();
        assert(mini && mini.y+mini.height<=field.y+field.height, "minimap must fit inside the map in landscape");
        if (process.env.SHOTS && spectator) await page.screenshot({path:path.join(process.env.SHOTS,"ffa-landscape.png")});
        await page.setViewportSize({width:393,height:852});
        for (const key of ["m","r","x","a","ArrowUp"]) await page.keyboard.press(key);
        await page.locator("#map").click({button:"right",position:{x:12,y:12}});
        await page.locator("#map-fit").tap();
        assert.equal(await page.locator("#open-camera,#debug-camera,#camera-panel").count(),0);
        await page.locator("#open-room").tap();
        assert.equal(await page.locator("#demo-mission,#ffa-autoplay,#stop-demo").count(),0);
        await page.locator("#crew-rows .access").tap();
        assert.equal((await page.locator("#invite-key").innerText()).trim(),host.observationCode);
        await page.locator("#room-qr canvas").waitFor();
        await page.locator("#invite-picker [data-cancel]").tap();
        assert.deepEqual(calls.filter(([method,op])=>method!=="GET" && op!=="/join-code" && !op.startsWith("/drone-info/")),[]);
        assert(onlyObservations(sockets));
        assert.deepEqual(errors,[]);
        await page.close();
    }
    const chase=await room({mode:"campaign",campaign:{mission:"wave-speedlink"}});
    const idle=await mobile();
    await join(idle.page,chase.controlCode);
    await idle.page.waitForTimeout(1400);
    assert(onlyObservations(idle.sockets),"manual steering opened in spectator mode");
    assert.deepEqual(idle.errors,[]);
    await idle.page.close();
    const {page,calls,errors}=await mobile();
    await page.locator("#open-create").tap();
    assert.equal(await page.locator("#demo-mission,#ffa-autoplay,#stop-demo").count(),0);
    await page.locator("#select-scenario").tap();
    await page.locator('[data-id="assembly"]').tap();
    await page.locator("#accept-scenario").tap();
    await page.locator("#new-mission").tap();
    await page.locator("#ready").tap();
    await page.locator("#ffa-start:enabled").tap();
    await page.locator("#map").waitFor();
    assert(!calls.some(([method,op])=>method==="POST" && op.startsWith("/orders/")));
    const mini=page.locator("#overview");
    if (await mini.isHidden()) await page.locator("#overview-toggle").tap();
    await mini.waitFor();
    await page.waitForFunction(()=>window.overviewTerrain && window.overviewFog?.clear);
    if (process.env.SHOTS) await page.screenshot({path:path.join(process.env.SHOTS,"assembly-overview.png")});
    const campaignOverview=await mini.evaluate(canvas=>({
        width:canvas.clientWidth,height:canvas.clientHeight,...window.overviewTerrain
    }));
    const {x,y,w,h,width,height}=campaignOverview;
    assert(x>=0 && y>=0 && x+w<=width && y+h<=height && w>0 && h>0,
        "campaign minimap should fit the full terrain: "+JSON.stringify(campaignOverview));
    assert.deepEqual(errors,[]);
    console.log("Android viewer: both room roles, drone/pile inspection, no manual orders, QR, manual campaign launch and no autoplay controls passed.");
} finally {
    await browser.close();
    for (const seat of seats.reverse()) await api("/rooms/membership","DELETE",null,seat).catch(()=>{});
}
