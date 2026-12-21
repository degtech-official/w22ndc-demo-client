import com.sun.net.httpserver.HttpExchange;
import com.sun.net.httpserver.HttpServer;
import java.io.IOException;
import java.net.InetSocketAddress;
import java.net.URI;
import java.net.URLDecoder;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.net.http.HttpTimeoutException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Duration;
import java.util.HashMap;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

public class DemoClient {
    public static final String VERSION = "0.0.48-00";
    private static final int DEFAULT_PORT = 18180;
    private static final int MAX_ORDER_BYTES = 8192;
    private static final String JSON = "application/json; charset=utf-8";
    private static final String CONTENT_SECURITY_POLICY =
        "default-src 'self'; img-src 'self' blob:; connect-src 'self' blob: ws: wss:; media-src 'self' https://w22ndc.sknt.ru/soundtrack/v5/ https://w22ndc.sknt.ru/soundtrack/v6/; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";
    private static final String PVP = "artifact-hunt", FFA = "ffa";
    private static final Set<String> MISSIONS = Set.of("recon", "assembly", "training-range", "wave-speedlink",
        "part-condition", "recovery", PVP, FFA);
    private static final Pattern BEARER = Pattern.compile("Bearer [A-Za-z0-9._~+/=-]{1,512}");
    private static final Pattern UNIT_PATH = Pattern.compile("/(orders|queue|locator-scan|locator-view|drone-info)/([a-z][a-z0-9-]{0,63})");
    private static final Pattern RESULT_PATH = Pattern.compile("/(?:order-result|workshop-cancel)/([1-9][0-9]{0,18})");

    private record Asset(String contentType, byte[] data) {}
    private record Route(URI endpoint, String mission, String gameId) {}

    private enum Operation {
        FIELD("GET"), QUEUE("GET, POST"), STATE("GET"), SLOTS("GET"), MAPS("GET"), SETUP("POST"), ALL_SENSORS("GET"), LOCATORS("GET"), LOCATOR_VIEW("GET"), RESULT("GET"), CREATE("POST"), JOIN("POST"), JOIN_CODE("POST"), HANDOFF("POST"), START("POST"), ADVANCE("POST"), ROOMS("GET"), TEAM("POST"), LEAVE("DELETE"),
        ORDERS("POST, DELETE"), SCAN("POST"), INSPECT("POST"), WORKSHOP("POST"), CANCEL_WORKSHOP("DELETE"), RESIGN("DELETE"), SURRENDER("POST"),
        VERSION_INFO("GET");

        private final String methods;

        Operation(String methods) {
            this.methods = methods;
        }

        boolean accepts(String method) {
            return this == QUEUE ? method.equals("GET") || method.equals("POST") : this == ORDERS ? method.equals("POST") || method.equals("DELETE") : methods.equals(method);
        }
    }

    private final Map<String, Asset> assets;
    private final Set<String> ownHosts;
    private final HttpClient http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(3))
        .followRedirects(HttpClient.Redirect.NEVER).build();

    private DemoClient(int port) throws IOException {
        ownHosts = Set.of("127.0.0.1:" + port, "localhost:" + port);
        assets = Map.ofEntries(
            Map.entry("/", asset("index.html", "text/html; charset=utf-8")),
            Map.entry("/theme.js", asset("theme.js", "text/javascript; charset=utf-8")),
            Map.entry("/chassis.js", asset("chassis.js", "text/javascript; charset=utf-8")),
            Map.entry("/menu.js", asset("menu.js", "text/javascript; charset=utf-8")),
            Map.entry("/radio-waves.js", asset("radio-waves.js", "text/javascript; charset=utf-8")),
            Map.entry("/waves-dust.bin", asset("waves-dust.bin", "application/octet-stream")),
            Map.entry("/waves-pulse.bin", asset("waves-pulse.bin", "application/octet-stream")),
            Map.entry("/waves-orbit.bin", asset("waves-orbit.bin", "application/octet-stream")),
            Map.entry("/waves-threat.bin", asset("waves-threat.bin", "application/octet-stream")),
            Map.entry("/waves-works.bin", asset("waves-works.bin", "application/octet-stream")),
            Map.entry("/soundtrack.js", asset("soundtrack.js", "text/javascript; charset=utf-8")),
            Map.entry("/soundtrack.css", asset("soundtrack.css", "text/css; charset=utf-8")),
            Map.entry("/field.css", asset("field.css", "text/css; charset=utf-8")),
            Map.entry("/ffa-production.js", asset("ffa-production.js", "text/javascript; charset=utf-8")),
            Map.entry("/ffa-systems.js", asset("ffa-systems.js", "text/javascript; charset=utf-8")),
            Map.entry("/workshop-lift.js", asset("workshop-lift.js", "text/javascript; charset=utf-8")),
            Map.entry("/field-panel.js", asset("field-panel.js", "text/javascript; charset=utf-8")),
            Map.entry("/chassis.css", asset("chassis.css", "text/css; charset=utf-8")),
            Map.entry("/menu.css", asset("menu.css", "text/css; charset=utf-8")),
            Map.entry("/client.js", asset("client.js", "text/javascript; charset=utf-8")),
            Map.entry("/room-qr-decoder.js", asset("room-qr-decoder.js","text/javascript; charset=utf-8")),
        Map.entry("/room-qr.js", asset("room-qr.js", "text/javascript; charset=utf-8")),
            Map.entry("/autoplay.js", asset("autoplay.js", "text/javascript; charset=utf-8")),
            Map.entry("/ffa-autoplay.js", asset("ffa-autoplay.js", "text/javascript; charset=utf-8")),
            Map.entry("/ffa-rules.js", asset("ffa-rules.js", "text/javascript; charset=utf-8")),
            Map.entry("/android-transport.js", asset("android-transport.js", "text/javascript; charset=utf-8")),
            Map.entry("/speedlink.js", asset("speedlink.js", "text/javascript; charset=utf-8")),
            Map.entry("/speedlink-codec.js", asset("speedlink-codec.js", "text/javascript; charset=utf-8")),
            Map.entry("/locator-view.js", asset("locator-view.js", "text/javascript; charset=utf-8")),
            Map.entry("/map-controls.js", asset("map-controls.js", "text/javascript; charset=utf-8")),
            Map.entry("/map-actions.js", asset("map-actions.js", "text/javascript; charset=utf-8")),
            Map.entry("/selection-hud.js", asset("selection-hud.js", "text/javascript; charset=utf-8")),
            Map.entry("/tactical-map.js", asset("tactical-map.js", "text/javascript; charset=utf-8")),
            Map.entry("/tactical-symbols.js", asset("tactical-symbols.js", "text/javascript; charset=utf-8")),
            Map.entry("/tactical-scene.js", asset("tactical-scene.js", "text/javascript; charset=utf-8")),
            Map.entry("/world-models.js", asset("world-models.js", "text/javascript; charset=utf-8")),
            Map.entry("/model-layout.js", asset("model-layout.js", "text/javascript; charset=utf-8")),
            Map.entry("/mount-plan.js", asset("mount-plan.js", "text/javascript; charset=utf-8")),
            Map.entry("/mount-hardware.js", asset("mount-hardware.js", "text/javascript; charset=utf-8")),
            Map.entry("/ffa-terrain.js", asset("ffa-terrain.js", "text/javascript; charset=utf-8")),
            Map.entry("/terrain-grid.js", asset("terrain-grid.js", "text/javascript; charset=utf-8")),
            Map.entry("/drone-models.js", asset("drone-models.js", "text/javascript; charset=utf-8")),
            Map.entry("/drone-three.js", asset("drone-three.js", "text/javascript; charset=utf-8")),
            Map.entry("/w22ndc-xs-hull.glb", asset("w22ndc-xs-hull.glb", "model/gltf-binary")),
            Map.entry("/w22ndc-battery.glb", asset("w22ndc-battery.glb", "model/gltf-binary")),
            Map.entry("/styles.css", asset("styles.css", "text/css; charset=utf-8")),
            Map.entry("/rts-hero.webp", asset("rts-hero.webp", "image/webp")),
            Map.entry("/chassis-mark.png", asset("chassis-mark.png", "image/png")),
            Map.entry("/GolosText.ttf", asset("GolosText.ttf", "font/ttf")),
            Map.entry("/IBMPlexMono-Regular.ttf", asset("IBMPlexMono-Regular.ttf", "font/ttf")),
            Map.entry("/client-version", new Asset(JSON, ("{\"version\":\"" + VERSION + "\"}").getBytes(StandardCharsets.UTF_8)))
        );
    }

    public static void main(String[] args) throws IOException {
        if (args.length > 1) {
            throw new IllegalArgumentException("Usage: java DemoClient.java [port]");
        }
        int port = args.length == 0 ? DEFAULT_PORT : Integer.parseInt(args[0]);
        if (port < 1 || port > 65535) {
            throw new IllegalArgumentException("Port must be between 1 and 65535.");
        }
        var viewer = new DemoClient(port);
        var server = HttpServer.create(new InetSocketAddress("127.0.0.1", port), 0);
        server.setExecutor(Executors.newVirtualThreadPerTaskExecutor());
        server.createContext("/", viewer::handle);
        server.start();
        System.out.println("w22ndc demo client " + VERSION + "  http://127.0.0.1:" + port);
    }

    private void handle(HttpExchange exchange) throws IOException {
        try (exchange) {
            String host = exchange.getRequestHeaders().getFirst("Host");
            if (host == null || !ownHosts.contains(host.toLowerCase(Locale.ROOT))) {
                error(exchange, 403, "LOCAL_HOST_REQUIRED");
                return;
            }
            String path = exchange.getRequestURI().getPath();
            var unitPath = UNIT_PATH.matcher(path);
            var resultPath = RESULT_PATH.matcher(path);
            boolean unitAddress = unitPath.matches();
            boolean resultAddress = resultPath.matches();
            Operation operation = switch (path) {
                case "/state" -> Operation.STATE;
                case "/observations" -> Operation.ALL_SENSORS;
                case "/field" -> Operation.FIELD;
                case "/slots" -> Operation.SLOTS;
                case "/room-setup" -> Operation.SETUP;
                case "/public-maps" -> Operation.MAPS;
                case "/room-team" -> Operation.TEAM;
                case "/room-membership" -> Operation.LEAVE;
                case "/locators" -> Operation.LOCATORS;
                case "/missions" -> Operation.CREATE;
                case "/join-room" -> Operation.JOIN;
                case "/join-code" -> Operation.JOIN_CODE;
                case "/handoff" -> Operation.HANDOFF;
                case "/start-match" -> Operation.START;
                case "/advance" -> Operation.ADVANCE;
                case "/public-rooms" -> Operation.ROOMS;
                case "/resign" -> Operation.RESIGN;
                case "/surrender" -> Operation.SURRENDER;
                case "/workshop-actions" -> Operation.WORKSHOP;
                case "/server-version" -> Operation.VERSION_INFO;
                default -> unitAddress ? switch (unitPath.group(1)) {
                    case "queue" -> Operation.QUEUE;
                    case "orders" -> Operation.ORDERS;
                    case "locator-scan" -> Operation.SCAN;
                    case "drone-info" -> Operation.INSPECT;
                    default -> Operation.LOCATOR_VIEW;
                } : resultAddress ? (path.startsWith("/workshop-cancel/") ? Operation.CANCEL_WORKSHOP : Operation.RESULT) : null;
            };
            if (operation != null) {
                forwardGameRequest(exchange, host, operation, unitAddress ? unitPath.group(2) : resultAddress ? resultPath.group(1) : null);
                return;
            }
            if (!exchange.getRequestMethod().equals("GET")) {
                exchange.getResponseHeaders().set("Allow", "GET");
                error(exchange, 405, "METHOD_NOT_ALLOWED");
                return;
            }
            if (path.matches("/soundtrack/(v5/(dust|pulse|orbit|works)-[0-9]{2}|v6/threat-0[1-3])[.]ogg")) {
                soundtrack(exchange, path);
                return;
            }
            if (path.matches("/models/(game|distant|world)/[a-z0-9-]+[.]glb")) {
                Path file=Path.of("public",path.substring(1));
                if (!Files.isRegularFile(file)) { error(exchange,404,"NOT_FOUND"); return; }
                var headers=exchange.getResponseHeaders();
                headers.set("Content-Type","model/gltf-binary");
                headers.set("X-Content-Type-Options","nosniff");
                headers.set("Cache-Control","no-cache");
                exchange.sendResponseHeaders(200,Files.size(file));
                try(var out=exchange.getResponseBody()){Files.copy(file,out);}
                return;
            }
            Asset asset = assets.get(path);
            if (asset == null) {
                error(exchange, 404, "NOT_FOUND");
                return;
            }
            send(exchange, 200, asset.contentType(), asset.data());
        }
    }

    private void forwardGameRequest(HttpExchange exchange, String host, Operation operation, String unitId) throws IOException {
        String method = exchange.getRequestMethod();
        if (!operation.accepts(method)) {
            exchange.getResponseHeaders().set("Allow", operation.methods);
            error(exchange, 405, "METHOD_NOT_ALLOWED");
            return;
        }
        String origin = exchange.getRequestHeaders().getFirst("Origin");
        if (origin == null ? !method.equals("GET")
                : !origin.equalsIgnoreCase("http://" + host)) {
            error(exchange, 403, "ORIGIN_MISMATCH");
            return;
        }
        String authorization = exchange.getRequestHeaders().getFirst("Authorization");
        boolean usesToken = operation != Operation.CREATE && operation != Operation.VERSION_INFO
            && operation != Operation.MAPS && operation != Operation.ROOMS && operation != Operation.JOIN && operation != Operation.JOIN_CODE;
        if (usesToken && (authorization == null || !BEARER.matcher(authorization).matches())) {
            error(exchange, 401, "TOKEN_REQUIRED");
            return;
        }
        Route route;
        try {
            route = playerRoute(exchange.getRequestURI().getRawQuery(), operation, unitId);
        } catch (IllegalArgumentException exception) {
            error(exchange, 400, "INVALID_CONNECTION");
            return;
        }
        var request = HttpRequest.newBuilder(route.endpoint())
            .timeout(Duration.ofSeconds(5))
            .header("Accept", "application/json");
        if (usesToken) {
            request.header("Authorization", authorization).header("X-Game-Id", route.gameId());
        }
        var body = HttpRequest.BodyPublishers.noBody();
        if (operation == Operation.CREATE) {
            var json = FFA.equals(route.mission()) ? "{\"mode\":\"ffa\"}"
                : PVP.equals(route.mission()) ? "{\"mode\":\"pvp\"}"
                : "{\"mode\":\"campaign\",\"campaign\":{\"mission\":\"" + route.mission() + "\"}}";
            byte[] settings=exchange.getRequestBody().readNBytes(MAX_ORDER_BYTES+1);
            if (settings.length>MAX_ORDER_BYTES) { error(exchange,413,"REQUEST_TOO_LARGE"); return; }
            body = settings.length==0
                ? HttpRequest.BodyPublishers.ofString(json) : HttpRequest.BodyPublishers.ofByteArray(settings);
            request.header("Content-Type", JSON);
        } else if (operation == Operation.JOIN || operation == Operation.JOIN_CODE || operation == Operation.SETUP || operation == Operation.SURRENDER || operation == Operation.ADVANCE || operation == Operation.TEAM
                || operation == Operation.WORKSHOP || operation == Operation.INSPECT
                || (operation == Operation.ORDERS || operation == Operation.QUEUE) && method.equals("POST")) {
            String contentType = exchange.getRequestHeaders().getFirst("Content-Type");
            if (contentType == null || !contentType.split(";", 2)[0].trim().equalsIgnoreCase("application/json")) {
                error(exchange, 415, "JSON_REQUIRED");
                return;
            }
            byte[] order = exchange.getRequestBody().readNBytes(MAX_ORDER_BYTES + 1);
            if (order.length > MAX_ORDER_BYTES) {
                error(exchange, 413, "ORDER_TOO_LARGE");
                return;
            }
            body = HttpRequest.BodyPublishers.ofByteArray(order);
            request.header("Content-Type", JSON);
        }
        HttpResponse<byte[]> response;
        try {
            response = http.send(request.method(method, body).build(), HttpResponse.BodyHandlers.ofByteArray());
        } catch (HttpTimeoutException exception) {
            error(exchange, 504, "GAME_SERVER_TIMEOUT");
            return;
        } catch (IOException exception) {
            error(exchange, 502, "GAME_SERVER_UNAVAILABLE");
            return;
        } catch (InterruptedException exception) {
            Thread.currentThread().interrupt();
            error(exchange, 503, "CLIENT_INTERRUPTED");
            return;
        }
        int code = response.statusCode();
        String contentType = response.headers().firstValue("Content-Type").orElse("");
        if (code == 204) {
            send(exchange, code, JSON, response.body());
        } else if ((code >= 200 && code < 300 || code >= 400 && code < 600)
                && contentType.startsWith("application/json")) {
            send(exchange, code, JSON, response.body());
        } else {
            error(exchange, code >= 400 && code <= 599 ? code : 502, "GAME_SERVER_RESPONSE");
        }
    }

    private static Route playerRoute(String rawQuery, Operation operation, String unitId) {
        Map<String, String> query = new HashMap<>();
        for (String field : (rawQuery == null ? "" : rawQuery).split("&")) {
            String[] pair = field.split("=", 2);
            if (pair.length != 2 || query.putIfAbsent(pair[0], URLDecoder.decode(pair[1], StandardCharsets.UTF_8)) != null) {
                throw new IllegalArgumentException();
            }
        }
        String scenario = query.getOrDefault("mission", "");
        String id = query.getOrDefault("id", "");
        URI origin = URI.create(query.getOrDefault("server", ""));
        boolean validFields = switch (operation) {
            case VERSION_INFO -> query.size() == 1;
            case ROOMS, MAPS -> query.size() == 2 && MISSIONS.contains(scenario);
            case JOIN_CODE -> query.size() == 2;
            case CREATE -> query.containsKey("mission") && query.containsKey("server") && MISSIONS.contains(scenario)
                && query.size() == 2;
            case JOIN, RESIGN, SURRENDER, TEAM -> query.size() == 3 && (PVP.equals(scenario) || FFA.equals(scenario)) && UUID.fromString(id).toString().equalsIgnoreCase(id);
            case SETUP, START -> query.size() == 3 && MISSIONS.contains(scenario) && UUID.fromString(id).toString().equalsIgnoreCase(id);
            case HANDOFF, ADVANCE, FIELD, QUEUE, STATE, SLOTS, ALL_SENSORS, LOCATORS, LOCATOR_VIEW, INSPECT, RESULT, ORDERS, SCAN, WORKSHOP, CANCEL_WORKSHOP, LEAVE -> query.size() == 3 && MISSIONS.contains(scenario)
                && UUID.fromString(id).toString().equalsIgnoreCase(id);
        };
        if (!validFields
            || origin.getHost() == null || origin.getPort() == 0 || origin.getPort() > 65535 || origin.getUserInfo() != null
            || origin.getQuery() != null || origin.getFragment() != null
            || (!origin.getRawPath().isEmpty() && !origin.getRawPath().equals("/"))
            || !("http".equalsIgnoreCase(origin.getScheme()) || "https".equalsIgnoreCase(origin.getScheme()))) {
            throw new IllegalArgumentException();
        }
        String suffix = switch (operation) {
            case CREATE -> "/games";
            case JOIN -> "/games/" + id + "/join";
            case JOIN_CODE -> "/rooms/join";
            case HANDOFF -> "/rooms/handoff";
            case START -> "/rooms/start";
            case ADVANCE -> "/campaign/advance";
            case ROOMS -> "/public/rooms";
            case MAPS -> "/public/maps";
            case SETUP -> "/rooms/setup";
            case RESIGN -> "/center/link";
            case SURRENDER -> "/rooms/surrender";
            case VERSION_INFO -> "/version";
            case STATE -> "/session";
            case FIELD -> "/field";
            case QUEUE -> "/units/" + unitId + "/queue";
            case SLOTS -> "/rooms/slots";
            case ALL_SENSORS -> "/locators/observations?compact=true";
            case TEAM -> "/rooms/team";
            case LEAVE -> "/rooms/membership";
            case LOCATORS -> "/locators";
            case LOCATOR_VIEW -> "/locators/" + unitId;
            case INSPECT -> "/locators/" + unitId + "/drones/query";
            case RESULT -> "/orders/" + unitId;
            case ORDERS -> "/units/" + unitId + "/orders";
            case SCAN -> "/locators/" + unitId + "/report";
            case WORKSHOP -> "/workshop/actions";
            case CANCEL_WORKSHOP -> "/workshop/actions/" + unitId;
        };
        return new Route(origin.resolve("/api/v2" + suffix), scenario, id);
    }

    // Optional on-host mirror for networks without NAT loopback. Only the exact
    // radio filenames above are reachable. Remote clients stream directly from Caddy.
    private static void soundtrack(HttpExchange exchange, String path) throws IOException {
        var headers = exchange.getResponseHeaders();
        Path file = Path.of("target", path.substring(1));
        if (!Files.isRegularFile(file)) {
            headers.set("Location", "https://w22ndc.sknt.ru" + path);
            exchange.sendResponseHeaders(307, -1);
            return;
        }
        long size = Files.size(file);
        String range = exchange.getRequestHeaders().getFirst("Range");
        var match = Pattern.compile("bytes=([0-9]{1,18})-([0-9]{0,18})").matcher(range == null ? "" : range);
        boolean partial = match.matches();
        long first = partial ? Long.parseLong(match.group(1)) : 0;
        long last = partial && !match.group(2).isEmpty() ? Math.min(size - 1, Long.parseLong(match.group(2))) : size - 1;
        if (first > last) {
            headers.set("Content-Range", "bytes */" + size);
            exchange.sendResponseHeaders(416, -1);
            return;
        }
        headers.set("Content-Type", "audio/ogg");
        headers.set("X-Content-Type-Options", "nosniff");
        headers.set("Accept-Ranges", "bytes");
        if (partial) headers.set("Content-Range", "bytes " + first + "-" + last + "/" + size);
        try (var in = Files.newInputStream(file)) {
            in.skipNBytes(first);
            long remaining = last - first + 1;
            exchange.sendResponseHeaders(partial ? 206 : 200, remaining);
            byte[] buffer = new byte[16384];
            while (remaining > 0) {
                int n = in.read(buffer, 0, (int)Math.min(buffer.length, remaining));
                if (n < 0) break;
                exchange.getResponseBody().write(buffer, 0, n);
                remaining -= n;
            }
        }
    }

    private static Asset asset(String name, String contentType) throws IOException {
        return new Asset(contentType, Files.readAllBytes(Path.of("public", name)));
    }

    private static void error(HttpExchange exchange, int status, String code) throws IOException {
        send(exchange, status, JSON, ("{\"error\":\"" + code + "\"}").getBytes(StandardCharsets.UTF_8));
    }

    private static void send(HttpExchange exchange, int status, String type, byte[] data) throws IOException {
        var headers = exchange.getResponseHeaders();
        headers.set("Content-Type", type);
        headers.set("Content-Security-Policy", CONTENT_SECURITY_POLICY);
        headers.set("Cache-Control", "no-store");
        headers.set("X-Content-Type-Options", "nosniff");
        if (status == 204) {
            exchange.sendResponseHeaders(status, -1);
        } else {
            exchange.sendResponseHeaders(status, data.length);
            exchange.getResponseBody().write(data);
        }
    }
}
