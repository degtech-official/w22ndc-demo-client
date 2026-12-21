import {attachFittings} from "./mount-hardware.js";
import {turretPose,barrelPose,weaponGeometry} from "./mount-plan.js";
import {modelMounts,obstacleKind,starter,worldNames} from "./model-layout.js";

export const partNames = {
    "hull-xs":"Корпус XS","hull-s":"Корпус S","hull-m":"Корпус M","hull-l":"Корпус L",
    jet:"Полётный двигатель","motor-light":"Лёгкий электродвигатель","motor-heavy":"Мощный электродвигатель",
    cell:"Аккумулятор","traction-cell":"Тяговый аккумулятор",cpu:"Процессор",
    wave:"WaveSpeedlink",locator:"Локатор",
    manipulator:"Манипулятор","training-gun":"Учебный излучатель","ammo-training":"Учебный магазин",
    "gun-light":"Лёгкий модуль","gun-medium":"Средний модуль","gun-heavy":"Тяжёлый модуль",
    "tool":"Мультитул",
    "plate":"Бронеплита","plate-light":"Лёгкая броня",
    "anti-air":"Модуль ПВО",
    "ammo-aa":"Магазин ПВО",
    "gun-precision":"Точный модуль","ammo-ap":"Бронебойный магазин",
    "contact":"Контактный заряд",
    "drop":"Сбрасываемый заряд",
    "art":"Артиллерийский модуль",
    "ammo-art":"Артиллерийский магазин",
    "press":"Ударный пресс",
    "rotor":"Маховик",
    "regulator":"Регулятор",
    "bearing":"Опорное кольцо",
    "ammo-light":"Магазин лёгкого модуля",
    "ammo-medium":"Магазин среднего модуля",
    "ammo-heavy":"Магазин тяжёлого модуля",
    "left-light":"Левая лёгкая гусеница","right-light":"Правая лёгкая гусеница",
    "left-medium":"Левая средняя гусеница","right-medium":"Правая средняя гусеница",
    "left-large":"Левая тяжёлая гусеница","right-large":"Правая тяжёлая гусеница",
    "conveyor-components":"Детали конвейера","bridge-crane":"Комплект подъёмников",artifact:"Артефакт",scrap:"Повреждённая деталь"
};
// Use only the models and contacts the server has actually revealed. A missed
// contact or an unidentified unit must not resolve to an invented loadout.
export function markerModel(m) {
    if(!m || m.stale || m.kind==="reported")return null;
    switch(m.kind){
        case "pile":return Number.isFinite(m.cartHeadingRadians)?m.asset??"trailer":pileKey(m.pileId??m.objectId);
        case "wall":return obstacleKind(m.width,m.depth??m.height,m.heightMeters);
        case "wagon":return "trailer";
        case "workshop": {
            const lines=m.lanes??(m.width===16?Math.round((m.depth-1.2)/6.4):1);
            return lines>1&&lines<=5?"workshop-"+lines:"workshop";
        }
        case "center":case "target":case "pad":case "artifact":return m.kind;
    }
    const parts=installedParts(m);
    if(parts.length)return parts;
    if(m.kind==="collector" && m.unitId==="collector")return starter;
    if(m.xsHull)return ["hull-xs",...(m.battery===false?[]:["cell"])];
    if(m.kind==="wreck")return "scrap";
    return null;
}
const colors={BLUE:"#3798ff", RED:"#ff344e", GREEN:"#30de80", AMBER:"#ffb935"};
const templates=new Map(), fittingTemplates=new Map();
const types={
    "MULTITOOL":"tool",
    "ARMOR":"plate",
    "AA_GUN":"anti-air",
    "AA_AMMO":"ammo-aa",
    "CONTACT":"contact",
    "DROP_CHARGE":"drop",
    "ART_GUN":"art",
    "ART_AMMO":"ammo-art",
    "PRESS_HEAD":"press",
    "FLYWHEEL":"rotor",
    "REGULATOR":"regulator",
    "RING":"bearing",
    FLIGHT_ENGINE:"jet",PROCESSOR:"cpu",LOCATOR:"locator",
    WAVESPEEDLINK_MODULE:"wave",MANIPULATOR:"manipulator",TRAINING_GUN:"training-gun",AMMO_MAGAZINE:"ammo-training",
    LIGHT_GUN:"gun-light",MEDIUM_GUN:"gun-medium",HEAVY_GUN:"gun-heavy",LIGHT_AMMO:"ammo-light",MEDIUM_AMMO:"ammo-medium",
    HEAVY_AMMO:"ammo-heavy",CONVEYOR_COMPONENTS:"conveyor-components",BRIDGE_CRANE:"bridge-crane",SCRAP:"scrap",ARTIFACT:"artifact"};
export function partKey(part) {
    if (!part) return null;
    // Variants retain the same mount and compatibility as their medium counterparts.
    if (part.type==="ARMOR" && part.id?.startsWith("plate-light-")) return "plate-light";
    if (part.type==="MEDIUM_GUN" && part.id?.startsWith("gun-precision-")) return "gun-precision";
    if (part.type==="MEDIUM_AMMO" && part.id?.startsWith("ammo-ap-")) return "ammo-ap";
    if (part.type==="HULL") return "hull-"+(part.hullClass??"XS").toLowerCase();
    if (part.type==="GROUND_ENGINE") return (part.dimensions?.lengthMeters??0)>.58 ? "motor-heavy":"motor-light";
    if (part.type==="POWER_CELL") return part.id?.startsWith("traction-cell-") ||
        (!part.id?.startsWith("cell-") && (part.mountAreaM2??0)>.4) ? "traction-cell":"cell";
    if (part.type==="LEFT_TRACK" || part.type==="RIGHT_TRACK") {
        const length=part.dimensions?.lengthMeters??0;
        return (part.type==="LEFT_TRACK"?"left-":"right-")+(length<1.6?"light":(part.dimensions?.widthMeters??0)>.67?"large":"medium");
    }
    return types[part.type]??null;
}
export function pileKey(id) {
    const n=Number(String(id??"").split(":").pop());
    return "pile-"+(1+Math.abs(Number.isInteger(n)?n:0)%3);
}
export function installedParts(model, fallback=[]) {
    return Array.isArray(model?.parts) ? model.parts.filter(key=>Object.hasOwn(partNames,key)) : fallback;
}
function matte(material, color) {
    const m=material.clone();
    m.emissive.copy(color);
    m.emissiveIntensity=.50;
    if (m.userData.enamel) {
        m.color.copy(color).multiplyScalar(.64);
        m.emissiveIntensity=.12;
    } else if (m.name==="TEAM_LIGHT_MASK" && m.emissiveMap) {
        // Only the emissive mask changes the surface finish. Preserve the surrounding metal.
        m.onBeforeCompile=shader=>{
            shader.uniforms.panelTint={value:color};
            shader.fragmentShader=shader.fragmentShader.replace("#include <common>","#include <common>\nuniform vec3 panelTint;")
                .replace("#include <metalnessmap_fragment>",`#include <metalnessmap_fragment>
                vec3 lightMask = texture2D(emissiveMap, vEmissiveMapUv).rgb;
                float panel = smoothstep(0.06, 0.60, max(lightMask.r, max(lightMask.g, lightMask.b)));
                roughnessFactor = mix(roughnessFactor, 0.96, panel);
                metalnessFactor *= 1.0 - panel;
                diffuseColor.rgb = mix(diffuseColor.rgb, panelTint, panel);`);
        };
        m.customProgramCacheKey=()=>"w22ndc-matte-mask-1";
    } else {
        m.color.copy(color);m.roughness=.96;m.metalness=0;
    }
    return m;
}
async function load(three,kind,tier) {
    const world=Object.hasOwn(worldNames,kind);
    if(!world&&!Object.hasOwn(partNames,kind))throw Error("Unknown model "+kind);
    const key=world?"world/"+kind+(tier==="distant"?"-far":""):tier+"/"+kind;
    if (!templates.has(key)) {
        const url = new URL("./models/"+key+".glb", import.meta.url);
        const loading=new three.GLTFLoader().loadAsync(url.href).then(({scene})=>{
            const bounds=new three.Box3().setFromObject(scene);
            const size=bounds.getSize(new three.Vector3());
            // Center on the horizontal footprint, leave the base at local height zero.
            scene.position.set(-(bounds.min.x+bounds.max.x)/2,-bounds.min.y,-(bounds.min.z+bounds.max.z)/2);
            return {scene,size,variants:new Map()};
        }).catch(e=>{templates.delete(key);throw e;});
        templates.set(key,loading);
    }
    return templates.get(key);
}
async function instance(three,kind,team,tier) {
    const {scene,size,variants}=await load(three,kind,tier);
    const key=Object.hasOwn(colors,team)?team:"NEUTRAL";
    if (!variants.has(key)) {
        const node=scene.clone(true), mats=new Map(), tint=new three.Color(colors[key]??"#81a8aa");
        const replace=m=>{
            if (key==="NEUTRAL" || !/^TEAM_LIGHT(_MASK)?(?:\.\d+)?$/.test(m.name)) return m;
            if (!mats.has(m)) mats.set(m,matte(m,tint));
            return mats.get(m);
        };
        node.traverse(obj=>{if(obj.isMesh)obj.material=Array.isArray(obj.material)?obj.material.map(replace):replace(obj.material)});
        variants.set(key,node);
    }
    const root=new three.Group();
    root.add(variants.get(key).clone(true));root.userData.size=size;
    return root;
}
async function assemble(three,parts,team,tier) {
    const plan=modelMounts(parts);
    if(!plan){
        // No known frame (or an ambiguous two-hull observation). Only draw
        // the identified item; never invent equipment for a hidden contact.
        return parts.length?instance(three,parts.find(k=>k.startsWith("hull-"))??parts[0],team,tier):new three.Group();
    }
    const root=new three.Group();
    const items=await Promise.all(parts.map(key=>instance(three,key,team,tier)));
    items.forEach((item,i)=>{
        const {at,yaw,roll=0,tilt=0,scale,slot,key}=plan[i];
        item.position.fromArray(at);
        item.rotation.set(roll,yaw,tilt);
        item.scale.setScalar(scale);
        item.name=key;
        item.userData.socket=slot;
        if(slot==="turret")item.userData.turret=plan[i];
        root.add(item);
    });
    const frame=items[plan.findIndex(p=>p.slot==="frame")];
    await attachFittings(three,frame,plan,tier==="distant",fittingTemplates);
    return root;
}
// A cached assembly may be shared by different contacts. Always apply an
// absolute pose, including the neutral pose of a plain catalogue preview.
export function aimModel(three,root,pose) {
    const turrets=root.children[0]?.children.filter(item=>item.userData.turret) ?? [];
    const lit=[];
    for(const node of turrets) {
        const p=node.userData.turret;
        const {at,yaw}=turretPose(p,pose?.turn??0);
        node.position.fromArray(at);
        node.rotation.y=yaw;
        const barrel=node.getObjectByName("Elevation");
        if(barrel) {
            const elevation=barrelPose(p.key,pose?.pitch,pose?.flash);
            barrel.position.fromArray(elevation.at);
            barrel.rotation.z=elevation.tilt;
        }
        if(pose?.flash>0) {
            const {muzzle}=weaponGeometry[p.key];
            const origin=barrel??node;
            const port=new three.Vector3().fromArray(muzzle);
            lit.push(origin.localToWorld(port));
            if(p.key==="anti-air")lit.push(origin.localToWorld(new three.Vector3(muzzle[0],muzzle[1],-muzzle[2])));
        }
    }
    return lit;
}

// size is the desired footprint, null normalizes a preview. "native" retains metres.
export async function makeAsset(three,kind,team,size="native",tier="game") {
    const parts=Array.isArray(kind)?kind:null;
    const object=parts?await assemble(three,parts,team,tier):await instance(three,kind,team,tier);
    const bounds=new three.Box3().setFromObject(object),dims=bounds.getSize(new three.Vector3());
    const root=new three.Group();
    const center=bounds.getCenter(new three.Vector3());
    // In the world, mount an asymmetric assembly on the physical hull centre.
    if(parts && size==="native") {center.x=0;center.z=0;}
    object.position.sub(center); root.add(object);
    const factor=size==="native"?1:size==null?1/dims.length():size/Math.max(dims.x,dims.z);
    root.scale.setScalar(factor);root.userData.height=dims.y*factor;root.userData.dimensions=dims;
    return root;
}
