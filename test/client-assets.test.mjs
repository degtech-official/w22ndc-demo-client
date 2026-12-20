import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const source=path=>readFileSync(new URL("../"+path,import.meta.url),"utf8");
test("each local script has a Java and Android route including dynamic imports",()=>{
    const java=source("DemoClient.java");
    const app=source("android/src/dev/w22ndc/client/MainActivity.java");
    const html=source("public/index.html");
    const scripts=new Set([...html.matchAll(/<script\b[^>]*\bsrc="\/([\w-]+\.js)"/g)].map(m=>m[1]));
    assert.ok(scripts.has("client.js"));
    for(const file of scripts){
        const code=source("public/"+file);
        for(const m of code.matchAll(/["']\.\/([\w-]+\.js)["']/g))scripts.add(m[1]);
        // Only the portal injects the web transport meta tag.
        if(file==="web-transport.js")continue;
        assert.ok(java.includes('asset("'+file+'"'),"Java HTTP route missing: "+file);
        assert.ok(app.includes('"'+file+'"'),"Android local route missing: "+file);
    }
    assert.ok(scripts.has("ffa-production.js")&&scripts.has("ffa-systems.js"));
    assert.ok(scripts.has("workshop-lift.js")&&scripts.has("room-qr-decoder.js"));
});
