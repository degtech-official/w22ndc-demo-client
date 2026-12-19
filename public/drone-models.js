import { makeAsset, partNames, aimModel } from "./world-models.js";
import {worldNames} from "./model-layout.js";
const TEAM_LIGHT = {
    BLUE: "#75bdff",
    RED: "#ff7f69",
    GREEN: "#77ee96",
    AMBER: "#ffc46b"
};

const TEAM_PANEL = {
    BLUE: "#308eff",
    RED: "#ff263b",
    GREEN: "#27ec72",
    AMBER: "#ffba26"
};

export function teamColor(team) {
    return TEAM_LIGHT[team] ?? "#75dacd";
}

export function teamPanelColor(team) {
    return TEAM_PANEL[team] ?? "#75dacd";
}

export { makeAsset as makeDroneAsset } from "./world-models.js";

export function lightScene(three, scene) {
    const key = new three.DirectionalLight(0xfff6eb, 2.25);
    key.position.set(3, 5, 4);
    const rim = new three.DirectionalLight(0xc3deff, 1.05);
    rim.position.set(-4, 2, -3);
    const fill=new three.DirectionalLight(0xffead9,1.3);
    fill.position.set(-2,3,4);
    scene.add(new three.HemisphereLight(0xfff9f0, 0x889ab0, 2.15), key, rim, fill);
}

async function makeRenderer() {
    const three = await import("./drone-three.js");
    const renderer = new three.WebGLRenderer({ alpha: true, antialias: true, powerPreference: "low-power" });
    const scene = new three.Scene();
    lightScene(three, scene);
    const camera = new three.OrthographicCamera(-1, 1, 1, -1, .01, 20);
    const variants = new Map();
    return async (kind, team, canvas, azimuth, elevation, extent, isCurrent = () => true, tier="game", pose=null) => {
        const key = JSON.stringify([kind,team,tier]);
        if (!variants.has(key)) {
            if (variants.size >= 96) variants.delete(variants.keys().next().value);
            variants.set(key,makeAsset(three,kind,team,null,tier).catch(e=>{variants.delete(key);throw e;}));
        }
        const root = await variants.get(key);
        if (!isCurrent()) return;
        const { width, height } = canvas;
        const aspect = width / height;
        camera.left = -extent * aspect;
        camera.right = extent * aspect;
        camera.top = extent;
        camera.bottom = -extent;
        camera.position.set(Math.sin(azimuth) * Math.cos(elevation), Math.sin(elevation),
            Math.cos(azimuth) * Math.cos(elevation)).multiplyScalar(3);
        camera.lookAt(0, 0, 0);
        camera.updateProjectionMatrix();
        if (renderer.domElement.width !== width || renderer.domElement.height !== height) {
            renderer.setSize(width, height, false);
        }
        const light=aimModel(three,root,pose);
        scene.add(root);
        renderer.render(scene, camera);
        scene.remove(root);
        const context = canvas.getContext("2d");
        context.clearRect(0, 0, width, height);
        context.drawImage(renderer.domElement, 0, 0);
        for(const tip of light) {
            tip.project(camera);
            if(tip.z < -1 || tip.z > 1)continue;
            const x=(1+tip.x)*width/2,y=(1-tip.y)*height/2,r=width*.068*Math.sqrt(pose.flash);
            const glow=context.createRadialGradient(x,y,0,x,y,r);
            glow.addColorStop(0,"#fffde5");
            glow.addColorStop(.21,"#ffe7a4");
            glow.addColorStop(.48,"#ff9b4190");
            glow.addColorStop(1,"#ff710000");
            context.fillStyle=glow;
            context.fillRect(x-r,y-r,2*r,2*r);
        }
        return root.userData.dimensions;
    };
}

// The inspector and map share a single context. Cache only the model image,
// never a contact, its position, inventory counts, or visibility information.
let graphics;
function sharedRenderer(){return graphics??=makeRenderer()}
export function mapImages(redraw){
    const cache=new Map(),queue=[];
    let running=false;
    async function next(){
        if(!queue.length){running=false;return}
        running=true;
        const {key,kind,team,tier}=queue.shift();
        try{
            const draw=await sharedRenderer();
            const image=document.createElement("canvas");
            const n=image.width=image.height=tier==="game"?384:144;
            // Keep the map plane parallel to the camera. Elevate the front edge of
            // structures slightly so doors and work bays remain distinguishable.
            const pitch=Array.isArray(kind)||kind==="hill"?Math.PI/2-.00001:1.24;
            const size=await draw(kind,team,image,0,pitch,.51,()=>true,tier);
            const factor=n/(size.length()*1.02);
            const w=Math.min(n,Math.ceil(size.x*factor)+2);
            const h=Math.min(n,Math.ceil((size.z*Math.sin(pitch)+size.y*Math.cos(pitch))*factor)+2);
            cache.set(key,{image,w,h});
            if(cache.size>64)cache.delete(cache.keys().next().value);
            redraw();
        }catch{
            cache.set(key,{retryAt:performance.now()+15000});
        }
        requestAnimationFrame(next);
    }
    return (kind,team,extent)=>{
        const tier=extent>95?"game":"distant";
        const key=JSON.stringify([kind,team,tier]),hit=cache.get(key);
        if(hit?.image)return hit;
        if((!cache.has(key)||hit?.retryAt<=performance.now())&&queue.length<32){
            cache.set(key,null);
            queue.push({key,kind,team,tier});
            if(!running){running=true;requestAnimationFrame(next)}
        }
        return cache.get(JSON.stringify([kind,team,tier==="game"?"distant":"game"]))??null;
    };
}

export class DroneModels {
    constructor(panel) {
        this.panel = panel;
        this.canvas = panel.querySelector("canvas");
        this.status = panel.querySelector("[role=status]");
        this.buttons = [];
        this.asset = null;
        this.azimuth = .73;
        this.elevation = .78;
        this.renderId = 0;
        panel.addEventListener("toggle", () => this.updateViewer());
        this.canvas.addEventListener("keydown", event => {
            if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
            event.preventDefault();
            this.azimuth += event.key === "ArrowLeft" ? -.25 : .25;
            this.updateViewer();
        });
        this.canvas.addEventListener("pointerdown", event => {
            if (event.button !== 0 || !event.isPrimary) return;
            this.drag = { x: event.clientX, y: event.clientY };
            this.canvas.setPointerCapture(event.pointerId);
        });
        this.canvas.addEventListener("pointermove", event => {
            if (!this.drag || !this.canvas.hasPointerCapture(event.pointerId)) return;
            this.azimuth -= (event.clientX - this.drag.x) * .015;
            this.elevation = Math.max(.18, Math.min(1.48, this.elevation + (event.clientY - this.drag.y) * .012));
            this.drag = { x: event.clientX, y: event.clientY };
            this.updateViewer();
        });
    }

    renderer() {
        this.graphics ??= sharedRenderer();
        return this.graphics;
    }

    animate(marker) {
        const gun=Number.isFinite(marker?.weaponHeadingRadians) && marker.kind!=="wreck";
        const pose=gun?{turn:marker.weaponHeadingRadians-(marker.heading??marker.course??0),
            pitch:marker.weaponElevationRadians,flash:marker.muzzleFlash??0}:null;
        if(pose?.turn===this.pose?.turn && pose?.pitch===this.pose?.pitch && pose?.flash===this.pose?.flash)return;
        this.pose=pose;
        if(this.asset==="assembly" && this.panel.open)this.updateViewer(true);
    }

    update(kinds, teams = {}, assembly = [], subject, marker) {
        this.subject=subject;
        this.animate(marker);
        this.assembly=assembly;
        const signature = kinds.map(kind => kind + ":" + (teams[kind] ?? "")).join(",") + ":" + assembly.join(",");
        if (signature === this.signature) return;
        this.signature = signature;
        this.teams = teams;
        this.panel.hidden = !kinds.length;
        if (!kinds.includes(this.asset)) this.asset = kinds[0] ?? null;
        const container=this.panel.querySelector(".button-group");
        container.replaceChildren();
        this.buttons=kinds.map(kind=>{
            const button=document.createElement("button");
            button.type="button";button.className="tonal";button.dataset.droneModel=kind;
            button.textContent=kind==="assembly"?"Сборка":partNames[kind]??worldNames[kind]??kind;
            button.addEventListener("click",()=>{this.asset=kind;this.updateViewer()});
            container.append(button);return button;
        });
        this.updateViewer();
    }

    async updateViewer(motion=false) {
        const request = ++this.renderId;
        if (!this.panel.open || !this.asset || this.panel.hidden) return;
        const asset = this.asset;
        for (const button of this.buttons) {
            button.setAttribute("aria-pressed", String(button.dataset.droneModel === asset));
        }
        if(!motion)this.status.textContent = "Загружаем 3D-модель…";
        try {
            const render = await this.renderer();
            if (request !== this.renderId) return;
            const width=Math.min(1200,Math.max(480,Math.round(this.canvas.clientWidth*(window.devicePixelRatio||1))));
            if(this.canvas.width!==width){
                this.canvas.width=width;
                this.canvas.height=Math.round(width*.6);
            }
            await render(asset==="assembly"?this.assembly:asset, this.teams[asset], this.canvas, this.azimuth, this.elevation, .48,
                () => request === this.renderId,"game",asset==="assembly"?this.pose:null);
            if (request !== this.renderId) return;
            this.canvas.dataset.asset = asset;
            this.status.textContent = "";
        } catch {
            if (request !== this.renderId) return;
            delete this.canvas.dataset.asset;
            this.canvas.getContext("2d").clearRect(0, 0, this.canvas.width, this.canvas.height);
            this.status.textContent = "Не удалось показать 3D-модель.";
        }
    }
}
