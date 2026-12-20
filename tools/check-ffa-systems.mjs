// Run against the disposable FFA server and desktop asset proxy, never a public match.
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {join} from 'node:path';
const {chromium}=createRequire(import.meta.url)(process.env.PLAYWRIGHT_MODULE||'playwright');
const server=process.env.ROOM_BACKEND,client=process.env.MAP_CLIENT;
for(const address of [server,client])assert.equal(new URL(address).hostname,'127.0.0.1');
async function api(method,path,seat,body){
    const res=await fetch(server+'/api/v2'+path,{method,headers:{'Content-Type':'application/json',
        ...(seat?{'X-Game-Id':seat.gameId,Authorization:'Bearer '+seat.token}:{})},body:JSON.stringify(body)});
    assert(res.ok,method+' '+path+' '+res.status);
    return res.status===204?null:res.json();
}
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--mute-audio']});
const errors=[];
try {
    for(const viewport of [{width:1366,height:768},{width:375,height:812}]) {
        const owner=await api('POST','/games',null,{mode:'ffa',roomName:'UI test',publicRoom:false});
        let peer;
        const page=await browser.newPage({viewport,hasTouch:viewport.width<400});
        const frameCodes=[];
        const snap=async key=>{
            if(process.env.W22_SCREENSHOTS)await page.screenshot({path:join(process.env.W22_SCREENSHOTS,'systems-'+key+'-'+viewport.width+'.png')});
        };
        try {
            peer=await api('POST','/rooms/join',null,{roomCode:owner.roomCode,requestId:crypto.randomUUID()});
            for(const seat of [owner,peer])await api('POST','/rooms/setup',seat,{ready:true});
            await api('POST','/rooms/start',owner);
            page.on('pageerror',e=>{errors.push(e.message);console.error(e.message.slice(0,200));});
            page.on('websocket',socket=>socket.on('framesent',({payload})=>{
                if(typeof payload==='string' && payload.startsWith('[32,'))frameCodes.push(JSON.parse(payload)[3]);
            }));
            // Test-only access to the actual hit list and projection. Never inject game objects or credentials into the build.
            await page.route('**/client.js',async route=>{
                const response=await route.fetch();
                const body=await response.text();
                await route.fulfill({response,body:body+'\nwindow.ffaTest={state:()=>session?.latest,feed:()=>session?.waveGroups?.filter(g=>g.view.arena?.systems).length,live:()=>session?.waveAt,pad:()=>[scene.reserved?.width,scene.gates?.length,scene.markers.find(m=>m.kind==="workshop"&&m.own)?.depth,scene.gates?.every(b=>b.position.x===b.exit.x&&b.gate.x===b.exit.x&&Math.abs(b.gate.y-b.exit.y)===2.5)],shop:()=>chooseObject(scene.markers.find(m=>m.kind==="workshop"&&m.own)),unit:id=>setMapSelection([id],false)};'});
            });
            await page.goto(client);
            await page.locator('#access-file').setInputFiles({name:'room.json',mimeType:'application/json',
                buffer:Buffer.from(JSON.stringify({...owner,server}))});
            await page.waitForFunction(()=>window.ffaTest?.state()?.arena?.systems?.shop && window.ffaTest.live());
            assert.equal(await page.evaluate(()=>window.ffaTest.feed()),1);
            assert.deepEqual(await page.evaluate(()=>window.ffaTest.pad()),[33.2,1,16,true]);
            await snap('map');
            await page.evaluate(()=>window.ffaTest.shop());
            await page.locator('#ffa-shop').click();
            assert.equal(await page.locator('#ffa-slot-6').count(),1);
            assert(await page.locator('#ffa-confirm').isDisabled());
            await snap('install');
            await page.selectOption('#ffa-action','FABRICATE');
            assert.equal(await page.locator('#ffa-part option').count(),42);
            await page.selectOption('#ffa-part','cpu');
            const rate=(await api('GET','/public/ffa/economy')).cpu;
            const preview=await page.locator('#ffa-preview').innerText();
            assert(preview.includes(rate.price.m+' мет. · '+rate.price.e+' эл.'));
            assert(await page.locator('#ffa-confirm').isDisabled());
            assert(await page.evaluate(()=>{const el=document.querySelector('#ffa-order');return el.scrollWidth<=el.clientWidth+1;}));
            await snap('price');
            await page.locator('#ffa-close').click();
            await page.evaluate(()=>window.ffaTest.unit('blue-scout'));
            await page.locator('[data-command=FLARE]').click();
            await page.waitForFunction(()=>window.ffaTest.state().arena.systems.units['blue-scout'].flare===false);
            assert(frameCodes.includes(26));
            assert(await page.evaluate(()=>{const body=document.querySelector('#orders-body');return body.scrollWidth<=body.clientWidth+1;}));
            await snap('flight');
            await page.evaluate(()=>window.ffaTest.unit('blue-collector'));
            await page.locator('[data-command=REARM_ALLY]').click();
            assert.equal(await page.inputValue('#ffa-action'),'REARM_ALLY');
            assert.equal(await page.locator('#ffa-action option[value=REARM_ID]').count(),0);
            assert(await page.locator('#ffa-confirm').isDisabled());
            assert(!await page.locator('[data-command=REARM]').isVisible());
            await page.locator('#ffa-close').click();
            await page.locator('[data-command=LOAD_RAW]').click();
            await page.selectOption('#ffa-action','TAKE_ID');
            assert(await page.locator('#ffa-confirm').isDisabled());
            await page.locator('#ffa-close').click();
            await page.evaluate(()=>window.ffaTest.unit('blue-scout'));
            await page.locator('#map-scan').click();
            await page.waitForFunction(()=>window.ffaTest.state().piles.some(p=>p.contents?.length));
            await page.evaluate(()=>window.ffaTest.unit('blue-collector'));
            await page.locator('[data-command=TAKE_ID]').click();
            assert((await page.locator('#ffa-part option').count())>0);
            assert(await page.evaluate(()=>window.ffaTest.state().piles.some(p=>p.contents?.some(q=>q.id===document.querySelector('#ffa-part').value))));
            assert(await page.evaluate(()=>document.querySelector('#ffa-preview').textContent.includes(document.querySelector('#ffa-part').value)));
            await snap('forms');
            await page.locator('#ffa-close').click();
            assert.equal(errors.length,0);
            console.log('FFA',viewport.width,'compact frames, stock, price, flare, scan, specific ID passed');
        } catch(e) {
            await snap('error');
            throw e;
        } finally {
            await page.close();
            for(const seat of [owner,peer].filter(Boolean))await api('DELETE','/rooms/membership',seat).catch(()=>{});
        }
    }
} finally { await browser.close(); }
