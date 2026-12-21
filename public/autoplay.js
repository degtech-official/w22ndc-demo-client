const SCAN_STEP_METERS = 20;
// Interaction limits and serviceability come from the documented mission rules.
const PILE_REACH_METERS = 3.2;
const WORKSHOP_REACH_METERS = 13;
const LEGACY_SERVICEABLE_CONDITION = 21;
const TWO_PI = 2 * Math.PI;

function distance(a, b) {
    return Math.hypot(a.x - b.x, a.y - b.y);
}

function offset(point, angle, meters) {
    return { x: point.x + Math.cos(angle) * meters, y: point.y + Math.sin(angle) * meters };
}

function bearing(from, to) {
    return Math.atan2(to.y - from.y, to.x - from.x);
}

function validWaypoint(point, radio) {
    return point.x > 0 && point.y > 0 && distance(point, radio.position) < radio.radioRadius;
}

export async function playMission(scenario, game) {
    const assembly = scenario !== "recon";
    const inspection = scenario === "part-condition";
    const scout = () => {
        const position = assembly ? game.state().scout : game.state().drone?.position;
        if (!position) throw new Error("Пропала связь с разведдроном");
        return position;
    };
    const collector = () => {
        const position = game.state().collector;
        if (!position) throw new Error("Сборщик недоступен");
        return position;
    };
    const radio = assembly ? game.state().workshop : game.state().center;
    const visiblePile = () => assembly ? game.state().visiblePile : game.state().drone?.visibleParts;
    const minimumCondition = () => game.state().requiredPartCondition ?? LEGACY_SERVICEABLE_CONDITION;

    async function action(type, parameters = {}, expected = "DONE") {
        const result = await game.command({ type, ...parameters });
        const { outcome } = result;
        if (outcome !== expected) throw new Error(`Приказ ${type} завершился с результатом ${outcome}`);
        return result;
    }

    async function move(unit, target) {
        if (!validWaypoint(target, radio)) return "INVALID_ORDER";
        const command = { type: "GO", unitId: unit.toLowerCase(), target };
        try {
            return (await game.command(command)).outcome;
        } catch (error) {
            if (error.status === 400) return "INVALID_ORDER";
            throw error;
        }
    }

    async function scanFor(visible, label) {
        const start = scout();
        const limit = Math.max(1, Math.ceil(radio.radioRadius / SCAN_STEP_METERS));
        const laneOffsets = [0];
        for (let i = 1; i <= limit; i += 2) {
            for (const direction of [-1, 1]) {
                laneOffsets.push(direction * i * SCAN_STEP_METERS);
                if (i + 1 <= limit) laneOffsets.push(direction * (i + 1) * SCAN_STEP_METERS);
            }
        }

        for (const direction of [1, -1]) {
            for (const relativeY of laneOffsets) {
                if (visible()) return;
                const y = start.y + relativeY;
                if (y <= 0 || Math.abs(y - radio.position.y) >= radio.radioRadius - 1) continue;
                const halfWidth = Math.sqrt((radio.radioRadius - 1) ** 2 - (y - radio.position.y) ** 2);
                const entry = { x: Math.max(1, Math.min(radio.position.x + halfWidth,
                    Math.max(radio.position.x - halfWidth, scout().x))), y };
                if (distance(scout(), entry) > .05 && await move("SCOUT", entry) !== "ARRIVED") {
                    if (visible()) return;
                    continue;
                }
                for (let i = 0; i < limit * 2 && !visible(); i++) {
                    const current = scout();
                    const x = Math.max(1, Math.min(radio.position.x + halfWidth,
                        Math.max(radio.position.x - halfWidth, current.x + direction * SCAN_STEP_METERS)));
                    if (Math.abs(current.x - x) < .05 || await move("SCOUT", { x, y }) !== "ARRIVED") break;
                }
            }
        }
        if (!visible()) throw new Error(`Не удалось найти ${label}. Можно продолжить поиск вручную.`);
    }

    async function navigate(unit, target, position) {
        const tried = [];
        for (let attempt = 0; attempt < 8; attempt++) {
            const outcome = await move(unit, target);
            if (outcome === "ARRIVED") return true;
            if (outcome !== "COLLISION" && outcome !== "TRAILER_COLLISION") return false;

            const blockedAt = position();
            const forward = bearing(blockedAt, target);
            const backedOff = offset(blockedAt, forward + Math.PI, 1.5);
            let detoured = false;
            for (const meters of [7, 11, 16]) {
                for (const side of [1, -1]) {
                    const detour = offset(backedOff, forward + side * Math.PI / 2, meters);
                    if (tried.some(point => distance(point, detour) < 2)) continue;
                    tried.push(detour);
                    if (await move(unit, detour) === "ARRIVED") {
                        detoured = true;
                        break;
                    }
                }
                if (detoured) break;
            }
            if (!detoured) return false;
        }
        return false;
    }

    async function approach(point, reach, arrived = () => distance(collector(), point) <= reach) {
        if (arrived()) return;
        const from = bearing(point, collector());
        for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
            if (await navigate("COLLECTOR", offset(point, from + turn * TWO_PI / 8, reach - .8), collector) && arrived()) return;
        }
        throw new Error("Подъехать не удалось. Можно выбрать точку вручную.");
    }

    function wantedParts() {
        const state = game.state();
        const loaded = new Set([...state.cargo, ...(state.wagons ?? []).map(wagon => wagon.part)]
            .filter(part => part.condition >= minimumCondition()).map(part => part.type));
        return new Set(state.missing.filter(type => !loaded.has(type)));
    }

    const findPile = id => game.state().piles.find(pile => pile.id === id);

    async function putAside(pile, bufferId) {
        async function tryPut() {
            const result = await game.command({ type: "PUT_GROUND" });
            if (result.outcome === "DONE") return result.pileId;
            if (result.outcome === "PLACEMENT_BLOCKED") return null;
            throw new Error(`Не удалось положить деталь: ${result.outcome}`);
        }
        if (findPile(bufferId)?.canReach) {
            await action("FACE_PILE", { pileId: bufferId });
            const result = await tryPut();
            if (result !== null) return result;
        }
        const sourceBearing = bearing(collector(), pile.position);
        for (const turn of [-3, 3, -4, 4, 6]) {
            await action("TURN", { headingRadians: sourceBearing + turn * Math.PI / 6 });
            const result = await tryPut();
            if (result !== null) return result;
        }
        throw new Error("Рядом с кучей не нашлось места для детали");
    }

    async function collectFromPile(pileId, knownPosition) {
        let bufferId;
        for (let i = 0; i < 80; i++) {
            const needed = wantedParts();
            if (needed.size === 0) return;
            const pile = findPile(pileId);
            if (!pile && i) return;
            await approach(pile?.position ?? knownPosition, PILE_REACH_METERS + (pile?.radiusMeters ?? 0),
                () => findPile(pileId)?.canReach);
            const source = findPile(pileId);
            if (!source.canInteract) await action("FACE_PILE", { pileId });
            await action("TAKE", { pileId });
            const part = game.state().heldPart;
            if (!needed.has(part.type) || part.condition < minimumCondition()) {
                bufferId = await putAside(source, bufferId);
            } else {
                const { cargoAreaM2, cargoCapacityM2 } = game.state();
                const tow = part.towOnly || cargoAreaM2 + part.areaM2 > cargoCapacityM2 + 1e-9;
                if (!tow) await action("PUT_CARGO");
                else {
                    let result = await game.command({type:"HITCH"});
                    if (result.outcome === "HITCH_BLOCKED" && !game.state().wagons?.length) {
                        const towards = bearing(collector(), source.position);
                        for (const turn of [-.55,.55,-1.1,1.1,-1.75,1.75,-2.35,2.35]) {
                            await action("TURN", {headingRadians:towards+turn});
                            result = await game.command({type:"HITCH"});
                            if (result.outcome !== "HITCH_BLOCKED") break;
                        }
                    }
                    if (result.outcome !== "DONE") throw new Error("HITCH · " + result.outcome);
                }
            }
        }
        throw new Error("Разбор кучи остановлен. Можно продолжить вручную.");
    }

    async function completeRange() {
        if (!game.state().range.target) {
            game.progress("Автопрохождение · поиск мишени");
            await scanFor(() => game.state().range.targetInSight, "мишень");
            const scan = await game.scan("scout");
            if (!scan.objects.some(item => item.kind === "TARGET")) throw new Error("Мишень вне поля видимости локатора");
        }
        game.progress("Автопрохождение · выход на дистанцию выстрела");
        const { target, weapon } = game.state().range;
        if (!target || !weapon) throw new Error("Мишень или боевой дрон недоступны через локатор");
        const combat = () => {
            const point = game.state().assembledDrone?.position;
            if (!point) throw new Error("Потеряна связь с боевым дроном");
            return point;
        };
        const from = bearing(target.position, combat());
        for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
            const aim = offset(target.position, from + turn * TWO_PI / 8, weapon.rangeMeters * .78);
            if (game.state().range.visibleWalls.some(wall => Math.abs(aim.x - wall.x) <= wall.width / 2
                    && Math.abs(aim.y - wall.y) <= wall.height / 2)) continue;
            if (!await navigate("COMBAT", aim, combat)) continue;
            for (let shot = 0; shot < weapon.rounds; shot++) {
                const result = await game.command({ type: "FIRE" });
                if (result.outcome === "TARGET_DESTROYED") return;
                if (result.outcome === "OUT_OF_RANGE" || result.outcome === "SHOT_BLOCKED") break;
                if (result.outcome !== "HIT") throw new Error(`Приказ FIRE завершился с результатом ${result.outcome}`);
            }
        }
        throw new Error("Боевой дрон не смог уничтожить мишень. Можно продолжить вручную.");
    }

    game.progress(inspection ? "Автопрохождение · поиск трёх куч" : "Автопрохождение · поиск кучи");
    const sources = new Map();
    if (inspection) {
        await move("SCOUT", { ...scout(), z: 12 });
        await scanFor(() => {
            for (const pile of game.state().piles) sources.set(pile.id, pile.position);
            return sources.size >= 3;
        }, "все кучи");
    } else {
        await scanFor(visiblePile, "кучу");
    }
    const scan = await game.scan("scout");
    if (!scan.objects.some(item => item.kind === "PILE")) throw new Error("В снимке локатора нет куч");
    if (!assembly) return;

    game.progress("Автопрохождение · вызов сборщика");
    if (!game.state().collector) await action("DEPLOY_COLLECTOR");
    const { reportedPileId, reportedPile } = game.state();
    const trips = inspection ? [...sources] : Array.from({ length: 5 }, () => [reportedPileId, reportedPile]);
    for (const [id, point] of trips) {
        if (!game.state().missing.length) break;
        game.progress("Автопрохождение · подъезд и разбор кучи");
        await collectFromPile(id, point);
        if (!game.state().cargo.length && !game.state().wagons?.length) {
            if (inspection) continue;
            throw new Error("В доступной куче не нашли нужных деталей");
        }
        game.progress("Автопрохождение · доставка деталей");
        const shop=game.state().workshopPosition;
        if(!shop) throw new Error("Не удалось получить координаты цеха.");
        await approach(shop, WORKSHOP_REACH_METERS);
        const exit=game.state().workshopExit;
        if(exit && distance(collector(),exit)<3) await navigate("COLLECTOR",{x:exit.x+.65,y:exit.y-4},collector);
        await action("UNLOAD");
        for(let i=0;i<600;i++){
            const yard=game.state().reception;
            if(!yard || !(yard.flights.length || yard.parked.length) || !game.state().missing?.length)break;
            if(game.pause)await game.pause(200);
            else {await new Promise(resolve=>setTimeout(resolve,200));await game.scan("scout");}
        }
    }
    game.progress("Автопрохождение · сборка дрона");
    await action("ASSEMBLE", {}, "ASSEMBLED");
    if (scenario === "training-range") await completeRange();
}
export async function playRecovery(game) {
    async function command(order, expected) {
        const result = await game.command(order);
        if (result.outcome !== expected) throw new Error(order.type + " · " + result.outcome);
    }

    game.progress("Связной поднимается над препятствием");
    const { relay, maxAltitudeMeters } = game.state();
    await command({ type: "GO", unitId: "relay",
        target: { ...relay.position, z: Math.min(14, maxAltitudeMeters) } }, "ARRIVED");
    const scan = await game.scan("relay");
    const recovered = scan.objects.find(item => item.id === "unit:recovered");
    if (!recovered) throw new Error("Локатор ещё не обнаружил повреждённый дрон");

    game.progress("Сборщик доставляет запчасти");
    const { x, y } = recovered.position;
    const offset = game.state().repairRangeMeters / Math.sqrt(3);
    await command({ type: "GO", unitId: "collector", target: { x: x - offset, y: y + offset } }, "ARRIVED");
    if (!game.state().canRepair) throw new Error("Сборщик не смог приблизиться к месту ремонта");

    game.progress("Сборщик заменяет гусеницу и аккумулятор");
    await command({ type: "REPAIR", unitId: "collector", targetUnitId: "recovered",
        partIds: game.state().spares.map(part => part.id) }, "REPAIRED");
    game.progress("Восстановленный дрон возвращается к центру");
    await command({ type: "GO", unitId: "recovered", target: game.state().recoveryPad }, "ARRIVED");
}
