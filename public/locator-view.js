export function projectLocatorView(summary, observations, previous) {
    const scenario = summary.objectives[0].id;
    observations = [...observations].sort((a, b) => a.tick - b.tick || a.locator.id.localeCompare(b.locator.id));
    if (summary.mode === "pvp" || summary.mode === "ffa") {
        if (summary.phase !== "RUNNING" && previous?.arena) {
            return {...previous,phase:summary.phase,competitive:summary};
        }
        // The compact side feed has one complete inventory. A later sort may put it anywhere.
        const latest = observations.findLast(view => view.arena?.systems) ?? observations.findLast(view => view.arena);
        const objects = [...new Map(observations.flatMap(view => view.objects.map(item => [item.id,item]))).values()];
        const piles = new Map();
        for (const view of observations) {
            for (const pile of view.arena?.piles ?? []) {
                piles.set(pile.id,pile);
            }
        }
        const ownPrefix = summary.team.toLowerCase() + "-";
        const contacts = [...new Map(observations.flatMap(view => (view.arena?.contacts ?? []).map(item => [item.id,item]))).values()];
        const arena = latest?.arena ?? null;
        const owns = new Set((arena?.units ?? []).map(unit => "unit:" + unit.id));
        const visibleContacts = new Set(contacts.map(c=>c.id));
        const enemies = summary.mode === "ffa"
            ? objects.filter(item => !owns.has(item.id) && visibleContacts.has(item.id))
            : objects.filter(item => item.kind === "DRONE" && !item.id.slice(5).startsWith(ownPrefix));
        return { phase:summary.phase, competitive:summary, tick:latest?.tick ?? previous?.tick ?? 0,
            arena,piles:[...piles.values()],objects,contacts,
            artifact:objects.find(item => item.kind === "TARGET" && item.id.startsWith("artifact:")) ?? null,
            opponents:enemies };
    }
    if (summary.phase !== "RUNNING" && previous) {
        return { ...previous, phase: summary.phase, centerOnline: summary.phase !== "FAILED" };
    }
    const lead = observations.at(-1);
    const facts = lead?.telemetry;
    const objects = [...new Map(observations.flatMap(view => view.objects.map(item => [item.id, item]))).values()];
    const aircraft = Object.assign({}, ...observations.map(view => view.telemetry.aircraft));
    const ground = Object.assign({}, ...observations.map(view => view.telemetry.ground));
    const visibleWalls = objects.filter(item => item.kind === "WALL").map(item => ({
        ...item.position, width: item.widthMeters, height: item.depthMeters, heightMeters: item.heightMeters
    }));
    const pile = objects.find(item => item.kind === "PILE");
    const target = objects.find(item => item.kind === "TARGET");
    const orders = { active: facts?.orders.active, running: facts?.orders.running, pendingCount: facts?.orders.pending ?? 0, lastOutcome: facts?.orders.last };
    const equipment = Object.fromEntries([...Object.entries(aircraft),...Object.entries(ground)].map(([id,unit]) =>
        [id,unit.systems?.parts ?? unit.build?.parts ?? []]));
    const core = { ...orders, equipment, tick: Math.max(previous?.tick ?? 0, ...observations.map(view => view.tick)),
        phase: summary.phase, objects, centerOnline: summary.phase !== "FAILED", center: facts?.center ?? previous?.center,
        maxAltitudeMeters: facts?.maxAltitudeMeters, visibleWalls, stage: facts?.stage };

    if (scenario === "recon") {
        const scout = aircraft.scout;
        return { ...core, collector:ground.collector?.position, droneLinked: !!scout, reportedParts: facts?.reportedPile?.position,
            drone: scout && { ...scout, ...orders, maxAltitudeMeters: facts.maxAltitudeMeters, visibleWalls,
                visibleParts: pile?.position, visiblePartsId: pile && Number(pile.id.split(":")[1]),
                visiblePartsRadiusMeters: pile?.radiusMeters } };
    }
    if (scenario === "wave-speedlink") {
        const flyer = aircraft.pursuer;
        const units = Object.entries(aircraft).map(([id, drone]) => ({ id,
            abilities: drone.speedlinkLinked ? ["WAVESPEEDLINK"] : [] }));
        return { ...core, units, collector:ground.collector?.position, pursuer: aircraft.pursuer?.position,
            altitudeMeters: flyer?.altitudeMeters, systems: flyer?.systems, visibleTarget: target,
            speedlinkLinked: flyer?.speedlinkLinked,
            captureTicks: facts?.capture?.ticks, requiredTicks: facts?.capture?.requiredTicks ?? 0 };
    }
    if (scenario === "recovery") {
        const recovery = facts?.recovery;
        return { ...core, relay: aircraft.relay, collector: ground.collector, recovered: ground.recovered,
            recoveryPad: recovery?.pad ?? previous?.recoveryPad, repairRangeMeters: recovery?.rangeMeters,
            droppedParts: recovery?.drops ?? [], spares: recovery?.spares ?? [], canRepair: !!recovery?.canRepair };
    }
    const workshop = facts?.workshop;
    const collector = ground.collector;
    const cargo = collector?.cargo;
    const assembledDrone = aircraft.assembled ?? aircraft.combat;
    const visiblePiles = new Map(observations.flatMap(view => view.telemetry.nearbyPiles.map(item => [item.id, item])));
    for (const item of objects.filter(item => item.kind === "PILE")) {
        const id = Number(item.id.split(":")[1]);
        if (!visiblePiles.has(id)) visiblePiles.set(id,{ id, position: item.position, radiusMeters: item.radiusMeters });
    }
    return { ...core, workshop: core.center, workshopPosition: workshop?.position, workshopExit: workshop?.exit, workshopLayout: workshop?.layout, reception: workshop?.reception, docked: workshop?.docked??[], scout: aircraft.scout?.position, scoutAltitudeMeters: aircraft.scout?.altitudeMeters,
        scoutSystems: aircraft.scout?.systems, collector: collector?.position, collectorHeadingRadians: collector?.headingRadians,
        assembledDrone, visiblePile: pile?.position, reportedPile: facts?.reportedPile?.position,
        reportedPileId: facts?.reportedPile?.id, piles: [...visiblePiles.values()],
        heldPart: cargo?.heldPart, cargoCapacityM2: cargo?.capacityM2 ?? 0, cargoAreaM2: cargo?.areaM2 ?? 0,
        cargoMassKg: cargo?.massKg ?? 0, cargo: cargo?.parts ?? [], towMassKg: cargo?.towMassKg ?? 0,
        wagons: cargo?.wagons ?? [], collectorMaxSpeedMps: cargo?.maxSpeedMps ?? 0,
        stock: workshop?.stock ?? [], recipe: workshop?.recipe ?? [], missing: workshop?.missing ?? [],
        requiredPartCondition: workshop?.requiredPartCondition,
        range: scenario === "training-range" ? { visibleWalls, target: target&&facts?.reportedTarget, targetInSight: !!target,
            weapon: assembledDrone?.weapon } : null };
}
