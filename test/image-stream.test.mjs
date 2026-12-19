import {test} from 'node:test';
import assert from 'node:assert/strict';
import {ImageStream} from '../tools/transport/image-stream.mjs';

test('standby JPEG receiver handles credentials, stale ticks and late frames', async t=>{
    const real=globalThis.WebSocket;
    let channel, payload;
    globalThis.WebSocket=class extends EventTarget {
        constructor(url){super(); channel=this; assert.equal(url.href,'wss://local.invalid/frames');}
        send(body){payload=JSON.parse(body);}
        close(){this.closed=true;}
    };
    t.after(()=>{globalThis.WebSocket=real;});
    const frames=[];
    const connection={server:'https://local.invalid',id:'test',observe:true,token:'viewer'};
    assert.throws(()=>new ImageStream({connection,path:'https://else.invalid/data'}).start());
    const client=new ImageStream({connection,path:'/frames', onFrame:(tick,jpeg)=>frames.push([tick,jpeg])});
    await client.watch();
    channel.dispatchEvent(new Event('open'));
    assert.deepEqual(payload,['test','viewer']);
    function frame(n,magic=0xffd8){
        const d=new DataView(new ArrayBuffer(16));
        d.setBigUint64(0,BigInt(n));d.setUint16(8,magic);
        channel.dispatchEvent(new MessageEvent('message',{data:d.buffer}));
    }
    const tick=2**32+45;
    frame(tick);frame(tick-1);frame(tick);frame(tick+1,0);frame(tick+2);
    client.stop();frame(tick+3);
    assert.equal(channel.closed,true);
    assert.deepEqual(frames.map(([i,b])=>[i,b.type,b.size]),[[tick,'image/jpeg',8],[tick+2,'image/jpeg',8]]);
});
