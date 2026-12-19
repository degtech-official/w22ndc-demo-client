// Use a disposable local game server and the unpacked desktop client.
import assert from "node:assert/strict";
import {createRequire} from "node:module";

const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE || "playwright");
const client=process.env.MAP_CLIENT || "http://127.0.0.1:18180";
const backend=process.env.ROOM_BACKEND || "http://127.0.0.1:18198";
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
const context=await browser.newContext({viewport:{width:390,height:844},hasTouch:true});
const errors=[];
context.on("page",page=>page.on("pageerror",error=>errors.push(error.message)));
await context.addInitScript(({server,origin})=>{
    if(location.origin===origin)localStorage.setItem("w22ndc-server",server);
},{server:backend,origin:new URL(client).origin});

try {
    let page=await context.newPage();
    const tap=selector=>page.locator(selector).tap();
    const wait=selector=>page.locator(selector).waitFor();
    await page.goto(client);
    assert.equal(await page.locator("#demo-mission,#ffa-autoplay,#stop-demo,#mcp-open,#change-team").count(),0);
    await tap("#settings");
    await page.fill("#name-draft","Горизонт");
    await tap("#settings-form .primary");
    await tap("#open-create");
    const size=()=>page.locator("#create-game").evaluate(el=>[el.offsetWidth,el.offsetHeight]);
    await tap('input[value="campaign"]');
    const campaign=await size();
    await tap('input[value="pvp"]');
    assert.deepEqual(await size(),campaign);
    assert.equal(await page.locator('input[name="debug"],option[value="camera-training"]').count(),0);
    assert.ok(await page.isEnabled('input[name="listed"]'));
    await tap('input[name="listed"]');
    await tap("#new-mission");
    await wait("#spawns button:nth-child(3)");
    await tap("button.team-dot");
    await tap("#swatches button:nth-child(2)");
    await wait("#crew-rows tr:nth-child(3) .access:enabled");
    await tap(".access");
    const viewer=await page.textContent("#invite-key");
    assert.ok(!await page.isChecked("#invite-control"));
    await tap("#invite-agent");
    assert.equal(await page.textContent("#invite-key"),viewer);
    await tap("#invite-control");
    const shared=await page.textContent("#invite-key");
    assert.notEqual(shared,viewer);
    await tap("#invite-player");
    assert.equal(await page.textContent("#invite-key"),shared);
    await tap("#invite-picker [data-cancel]");
    await tap("#show-key");
    assert.ok(await page.isHidden("#allow-control"));
    assert.notEqual(await page.textContent("#invite-key"),shared);
    assert.equal(await page.textContent("#invite-key"),await page.textContent("#public-key"));
    await tap("#invite-picker [data-cancel]");
    await tap(".access");
    assert.equal(await page.textContent("#invite-key"),viewer);
    await tap("#invite-picker [data-cancel]");
    const code=await page.textContent("#public-key");
    for (const [width,height] of [[320,700],[844,390],[390,844],[1280,720]]) {
        await page.setViewportSize({width,height});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),"Overflow at "+width);
        const map=await page.locator("#room-preview").boundingBox();
        const actions=await page.locator(".room-actions").boundingBox();
        assert.ok(actions.y>=map.y+map.height-1,"Action bar covers the map at "+width);
    }

    // Hold the first request until the player has already pressed Ready.
    const actions=[];
    let release;
    const delayed=new Promise(resolve=>{release=resolve;});
    await page.route("**/room-setup?*",async route=>{
        const action=route.request().postDataJSON();
        actions.push(action);
        if(action.position)await delayed;
        await route.continue();
    });
    try {
        await tap("#spawns button:nth-child(3)");
        await tap("#ready");
    } finally {release();}
    await wait('#ready[aria-pressed="true"]');
    assert.deepEqual(actions,[{position:3},{ready:true}]);
    assert.equal(await page.textContent("#position"),"Старт · 3");
    assert.ok(await page.isDisabled("#ffa-start"));
    await page.close();
    page=await context.newPage();
    await page.goto(client);
    await tap("#resume");
    await wait('#ready[aria-pressed="true"]');
    assert.equal(await page.textContent("#public-key"),code);
    assert.equal(await page.textContent("#position"),"Старт · 3");
    assert.equal(await page.locator("#crew-rows tr:not(.empty-seat)").count(),1);
    await tap("#disconnect");
    await wait("#open-create");
    assert.ok(await page.isHidden("#resume"));
    assert.deepEqual(errors,[]);
    console.log("Room layout, delayed position and readiness, re-entry and leave passed");
} finally {
    await browser.close();
}
