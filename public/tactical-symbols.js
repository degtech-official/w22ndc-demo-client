const HULL_SIZE = { xs:18, s:22, m:29, l:37 };

export const TEAM_COLORS = { BLUE:"#85c1ff", RED:"#ff8f91", GREEN:"#84daa2", AMBER:"#f9c477" };

export const MAP_SYMBOLS = {
    spider:["Паук · шагающий XS","#85c1ff","✳"],
    center:["Главный центр","#afc6e2","▣"], workshop:["Цех сборки","#7bffdd","⚙"],
    pad:["Площадка","#9bb2cb","⌑"], air:["Летающий дрон","#85c1ff","○"],
    ground:["Наземный дрон","#85c1ff","▭"], grip:["Манипуляторы","#85c1ff","⊏"],
    drone:["Дрон","#b8cadb","◇"], scout:["Разведдрон","#85c1ff","○"], collector:["Сборщик","#85c1ff","⊏"],
    built:["Собранный дрон","#85c1ff","◇"], pursuer:["Преследователь","#85c1ff","○"],
    relay:["Связной","#85c1ff","○"], evader:["Замеченный дрон","#b8cadb","◇"],
    recovered:["Восстанавливаемый дрон","#aab8ca","⊠"], wreck:["Отключённый дрон","#aab8ca","⊠"],
    wagon:["Прицеп","#9daec2","▬"], pile:["Куча деталей","#ec9aff","◈"], reported:["Последняя позиция","#aab8ca","◌"],
    artifact:["Артефакт","#ffd089","◆"], target:["Мишень","#ff9c91","◎"],
    wall:["Препятствие","#8c9fb8","▰"], slope:["Склон","#85a8ad","≈"],
    locator:["Локатор","#d2e8ff","+"], wave:["WaveSpeedlink","#d2e8ff","◔"], weapon:["Вооружение","#d2e8ff","▷"],
    order:["Приказ","#ded5ff","⇢"], selected:["Выделение","#e8f1ff","⌜"]
};

const attachedWeapon = /^(?:training-gun$|gun-|anti-air$|art$)/;

// Do not infer the role from an id, a player or an order. Only observed parts count.
export function walkingXS(marker) {
    const parts=marker.ffaParts;
    return Array.isArray(parts) && marker.kind!=="wreck" && marker.kind!=="recovered" &&
        !marker.airborne && parts.includes("hull-xs") && parts.includes("tool") &&
        !parts.some(k=>/^(jet$|motor-|left-|right-)/.test(k));
}

// Offset only overlapping contacts actually drawn in this observation. Do not send the
// display offset to pathfinding, firing, or the simulation.
export function separateContacts(markers) {
    const units=markers.filter(m=>unitMarker(m)&&!m.stale);
    for(const m of units){
        if(!walkingXS(m))continue;
        if(units.some(u=>u!==m && !u.airborne && Math.hypot(u.x-m.x,u.y-m.y)<.22 &&
            (!walkingXS(u) || (m.altitude??0)>(u.altitude??0))))m.symbolOffsetY=-25;
    }
}

export function unitSymbol(marker) {
    const parts = marker.parts ?? [];
    const hull = parts.find(part => part.startsWith("hull-"))?.slice(5)
        ?? marker.hull ?? (marker.xsHull ? "xs" : "s");
    const tracked = parts.some(part => /^(left|right)-/.test(part));
    const knownFlyer = parts.includes("jet") || !parts.length && ["scout","pursuer","relay"].includes(marker.kind);
    const air = marker.airborne ?? (tracked || !parts.length && marker.kind === "collector" ? false : knownFlyer ? true : undefined);
    return {
        hull, air, grip:parts.includes("manipulator") || !parts.length && marker.kind === "collector",
        locator:parts.includes("locator") || marker.locator === true,
        wave:parts.includes("wave") || marker.wave === true,
        weapon:Number.isFinite(marker.weaponHeadingRadians) || parts.some(part => attachedWeapon.test(part)) || marker.weapon === true
    };
}

export function unitMarker(marker) {
    return !!(marker.unitId || marker.targetUnitId || marker.isDrone)
        && !["center","workshop","pad","pile","wagon","artifact","target","reported"].includes(marker.kind);
}

export function markerHeading(marker) {
    return marker.heading ?? marker.course ?? 0;
}

// Draw measured bodies in map metres, with a minimum size for readable symbols at overview zoom.
export function symbolSize(marker, scale) {
    if (!unitMarker(marker)) return { width:marker.kind === "center" || marker.kind === "workshop" ? 27 : 17, height:17 };
    const { hull, air } = unitSymbol(marker);
    const normal=HULL_SIZE[hull]??HULL_SIZE.s;
    const minimum=scale>=6?Math.max(normal,Math.min(33,scale*4)):normal;
    const shape = worldFootprint(marker);
    if (walkingXS(marker)) {
        const diameter=Math.max(24,minimum,Math.max(shape?.width??0,shape?.depth??0,2*(shape?.radius??0))*scale);
        return {width:diameter,height:diameter};
    }
    if (!shape) return {width:minimum,height:air === false ? minimum * .62 : minimum};
    if (shape.radius) {
        const diameter = Math.max(minimum, 2 * shape.radius * scale);
        return {width:diameter,height:diameter};
    }
    const factor = Math.max(scale, minimum / Math.max(shape.width,shape.depth));
    return {width:shape.width*factor,height:shape.depth*factor};
}

export function symbolScreenBounds(marker, scale) {
    const {width,height} = symbolSize(marker,scale);
    if (!unitMarker(marker) || walkingXS(marker)) return {x:width/2,y:height/2};
    const heading = markerHeading(marker);
    if (unitSymbol(marker).air === true) {
        const c = Math.cos(heading), s = Math.sin(heading);
        return {x:Math.hypot(c*width,s*height)/2,y:Math.hypot(s*width,c*height)/2};
    }
    return rotatedBounds(width,height,heading);
}

// Dimensions are emitted by the locator in metres. Absence of a measurement leaves a symbol only.
export function worldFootprint(marker) {
    if (Number.isFinite(marker.radius) && marker.radius > 0) return { radius:marker.radius };
    if (marker.width > 0 && marker.depth > 0) {
        return { width:marker.width, depth:marker.depth, heading:markerHeading(marker) };
    }
    return null;
}

export function footprintScreenBounds(marker, scale) {
    const shape = worldFootprint(marker);
    if (!shape) return { x:0, y:0 };
    if (shape.radius) return { x:shape.radius * scale, y:shape.radius * scale };
    return rotatedBounds(shape.width*scale,shape.depth*scale,shape.heading);
}

function rotatedBounds(width,height,heading) {
    const c = Math.abs(Math.cos(heading)), s = Math.abs(Math.sin(heading));
    return {x:(c*width+s*height)/2,y:(s*width+c*height)/2};
}
