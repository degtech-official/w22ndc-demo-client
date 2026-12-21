const endpoints = new Map(Object.entries({
    "/missions": "/games",
    "/join-code": "/rooms/join",
    "/handoff": "/rooms/handoff",
    "/start-match": "/rooms/start",
    "/advance": "/campaign/advance",
    "/public-rooms": "/public/rooms",
    "/public-maps": "/public/maps",
    "/room-setup": "/rooms/setup",
    "/resign": "/center/link",
    "/surrender": "/rooms/surrender",
    "/state": "/session",
    "/field": "/field",
    "/slots": "/rooms/slots",
    "/observations": "/locators/observations?compact=true",
    "/room-team": "/rooms/team",
    "/room-membership": "/rooms/membership",
    "/locators": "/locators",
    "/workshop-actions": "/workshop/actions",
}));

function endpoint(path, gameId) {
    if (endpoints.has(path)) return endpoints.get(path);
    if (path === "/join-room") return "/games/" + encodeURIComponent(gameId) + "/join";
    const [, operation, id] = /^\/([a-z-]+)\/([a-zA-Z0-9_-]+)$/.exec(path) ?? [];
    switch (operation) {
        case "queue":
        case "orders": return "/units/" + id + "/" + operation;
        case "locator-view": return "/locators/" + id;
        case "drone-info": return "/locators/" + id + "/drones/query";
        case "locator-scan": return "/locators/" + id + "/report";
        case "workshop-cancel": return "/workshop/actions/" + id;
        case "order-result": return "/orders/" + id;
        default: throw new Error("Неизвестный запрос клиента");
    }
}

export async function requestOnSite(path, connection, method, order) {
    if (connection.server !== location.origin) throw new Error("Проверьте адрес сервера");
    const headers = {};
    if (connection.token) {
        headers.Authorization = "Bearer " + connection.token;
        headers["X-Game-Id"] = connection.id;
    }
    if (order) headers["Content-Type"] = "application/json";
    return fetch("/api/v2" + endpoint(path, connection.id), {
        method, headers, body: JSON.stringify(order), signal: connection.controller.signal,
        mode: "same-origin", cache: "no-store"
    });
}
