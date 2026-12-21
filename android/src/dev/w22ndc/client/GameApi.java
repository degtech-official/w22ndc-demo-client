package dev.w22ndc.client;

import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URI;
import java.net.SocketTimeoutException;
import java.nio.charset.StandardCharsets;
import java.util.UUID;
import java.util.regex.Pattern;

final class GameApi {
    private static final int TIMEOUT_MS = 5000;
    private static final int MAX_ORDER_BYTES = 8192;
    private static final int MAX_RESPONSE_BYTES = 1024 * 1024;
    private static final Pattern TOKEN = Pattern.compile("[A-Za-z0-9._~+/=-]{1,512}");
    private static final Pattern QUEUE = Pattern.compile("/queue/([a-z][a-z0-9-]{0,63})");
    private static final Pattern UNIT_ORDERS = Pattern.compile("/orders/([a-z][a-z0-9-]{0,63})");
    private static final Pattern LOCATOR_SCAN = Pattern.compile("/locator-scan/([a-z][a-z0-9-]{0,63})");
    private static final Pattern LOCATOR_VIEW = Pattern.compile("/locator-view/([a-z][a-z0-9-]{0,63})");
    private static final Pattern DRONE_INFO = Pattern.compile("/drone-info/([a-z][a-z0-9-]{0,63})");
    private static final Pattern ORDER_RESULT = Pattern.compile("/order-result/([1-9][0-9]{0,18})");

    static final class Reply {
        final int status;
        final String body;

        Reply(int status, String body) {
            this.status = status;
            this.body = body;
        }
    }

    static Reply request(String operation, String server, String mission, String id, String token, String method, String json) {
        try {
            return send(operation, origin(server), mission, id, token, method, json);
        } catch (IllegalArgumentException invalidRequest) {
            return error(400, "INVALID_CONNECTION");
        } catch (SocketTimeoutException timeout) {
            return error(504, "GAME_SERVER_TIMEOUT");
        } catch (IOException failure) {
            return error(502, "GAME_SERVER_UNAVAILABLE");
        }
    }

    private static Reply send(String operation, URI origin, String mission, String id, String token, String method, String json)
            throws IOException {
        String path;
        byte[] data = null;
        boolean versionRequest = "/server-version".equals(operation) && "GET".equals(method);
        boolean ffa = "ffa".equals(mission);
        boolean pvp = ffa || "artifact-hunt".equals(mission);
        boolean rooms = "/public-rooms".equals(operation) && "GET".equals(method);
        boolean join = pvp && "/join-room".equals(operation) && "POST".equals(method);
        boolean joinCode = "/join-code".equals(operation) && "POST".equals(method);
        boolean advance = "/advance".equals(operation) && "POST".equals(method);
        boolean workshop = "/workshop-actions".equals(operation) && "POST".equals(method);
        var queue=QUEUE.matcher(operation);
        var unitOrders = UNIT_ORDERS.matcher(operation);
        boolean orders = unitOrders.matches() && ("POST".equals(method) || "DELETE".equals(method));
        var locator = LOCATOR_SCAN.matcher(operation);
        boolean scan = locator.matches() && "POST".equals(method);
        var view = LOCATOR_VIEW.matcher(operation);
        var inspection = DRONE_INFO.matcher(operation);
        var result = ORDER_RESULT.matcher(operation);
        if (versionRequest) {
            path = "/version";
        } else if ("/public-maps".equals(operation) && "GET".equals(method)) {
            path = "/public/maps";
        } else if (rooms) {
            path = "/public/rooms";
        } else if (joinCode) {
            if (json == null || json.length() > MAX_ORDER_BYTES) return error(400, "INVALID_CONNECTION");
            path = "/rooms/join";
            data = json.getBytes(StandardCharsets.UTF_8);
        } else if (join) {
            if (id == null || !UUID.fromString(id).toString().equalsIgnoreCase(id) || json == null || json.length() > MAX_ORDER_BYTES) {
                return error(400, "INVALID_CONNECTION");
            }
            path = "/games/" + id + "/join";
            data = json.getBytes(StandardCharsets.UTF_8);
        } else if ("/missions".equals(operation) && "POST".equals(method)) {
            if (!"recon".equals(mission) && !"assembly".equals(mission) && !"training-range".equals(mission)
                && !"wave-speedlink".equals(mission) && !"part-condition".equals(mission)
                && !"recovery".equals(mission) && !pvp) {
                return error(400, "INVALID_CONNECTION");
            }
            path = "/games";
            data = (ffa ? "{\"mode\":\"ffa\"}"
                : pvp ? "{\"mode\":\"pvp\"}" : "{\"mode\":\"campaign\",\"campaign\":{\"mission\":\"" + mission + "\"}}")
                .getBytes(StandardCharsets.UTF_8);
            if (json!=null && !json.isEmpty()) {
                if (json.length()>MAX_ORDER_BYTES) return error(413,"REQUEST_TOO_LARGE");
                data=json.getBytes(StandardCharsets.UTF_8);
            }
        } else {
            if (id == null || token == null || !UUID.fromString(id).toString().equalsIgnoreCase(id)
                    || !TOKEN.matcher(token).matches()) {
                return error(400, "INVALID_CONNECTION");
            }
            if ("/handoff".equals(operation) && "POST".equals(method)) {
                path = "/rooms/handoff";
            } else if ("/room-membership".equals(operation) && "DELETE".equals(method)) {
                path = "/rooms/membership";
            } else if (pvp && "/room-team".equals(operation) && "POST".equals(method)) {
                path = "/rooms/team";
                if (json == null || json.length() > 64) return error(400, "INVALID_TEAM");
                data = json.getBytes(StandardCharsets.UTF_8);
            } else if ("/room-setup".equals(operation) && "POST".equals(method)) {
                path = "/rooms/setup";
                if (json==null || json.length()>MAX_ORDER_BYTES) return error(400,"INVALID_CONNECTION");
                data=json.getBytes(StandardCharsets.UTF_8);
            } else if ("/start-match".equals(operation) && "POST".equals(method)) {
                path = "/rooms/start";
            } else if (pvp && "/surrender".equals(operation) && "POST".equals(method)) {
                if (json==null || json.length()>64) return error(400,"INVALID_ORDER");
                path="/rooms/surrender";
                data=json.getBytes(StandardCharsets.UTF_8);
            } else if (pvp && "/resign".equals(operation) && "DELETE".equals(method)) {
                path = "/center/link";
            } else if (scan) {
                path = "/locators/" + locator.group(1) + "/report";
            } else if (workshop || orders || queue.matches() && ("GET".equals(method) || "POST".equals(method)) || advance || "POST".equals(method) && inspection.matches()) {
                path = queue.matches() ? "/units/"+queue.group(1)+"/queue" : inspection.matches() ? "/locators/"+inspection.group(1)+"/drones/query" : advance ? "/campaign/advance" : workshop ? "/workshop/actions" : "/units/" + unitOrders.group(1) + "/orders";
                if ("POST".equals(method)) {
                    if (json == null || json.length() > MAX_ORDER_BYTES) {
                        return error(400, "INVALID_ORDER");
                    }
                    data = json.getBytes(StandardCharsets.UTF_8);
                    if (data.length > MAX_ORDER_BYTES) {
                        return error(400, "INVALID_ORDER");
                    }
                }
            } else if (!"GET".equals(method)) {
                return error(400, "INVALID_CONNECTION");
            } else if ("/state".equals(operation)) {
                path = "/session";
            } else if ("GET".equals(method) && "/observations".equals(operation)) {
                path="/locators/observations?compact=true";
            } else if ("/field".equals(operation)) {
                path = "/field";
            } else if ("/slots".equals(operation)) {
                path = "/rooms/slots";
            } else if ("/locators".equals(operation)) {
                path = "/locators";
            } else if (view.matches()) {
                path = "/locators/" + view.group(1);
            } else if (result.matches()) {
                path = "/orders/" + result.group(1);
            } else {
                return error(400, "INVALID_CONNECTION");
            }
        }

        HttpURLConnection connection = (HttpURLConnection) origin.resolve("/api/v2" + path).toURL().openConnection();
        try {
            connection.setInstanceFollowRedirects(false);
            connection.setConnectTimeout(TIMEOUT_MS);
            connection.setReadTimeout(TIMEOUT_MS);
            connection.setRequestMethod(method);
            connection.setRequestProperty("Accept", "application/json");
            connection.setRequestProperty("User-Agent", "W22NDC-Android");
            if (!versionRequest && !"/public/maps".equals(path) && !rooms && !join && !joinCode && !"/missions".equals(operation)) {
                connection.setRequestProperty("Authorization", "Bearer " + token);
                connection.setRequestProperty("X-Game-Id", id);
            }
            if (data != null) {
                connection.setDoOutput(true);
                connection.setFixedLengthStreamingMode(data.length);
                connection.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                try (OutputStream output = connection.getOutputStream()) {
                    output.write(data);
                }
            }
            int status = connection.getResponseCode();
            if (status >= 300 && status < 400 || status < 200 || status > 599) {
                return error(502, "GAME_SERVER_RESPONSE");
            }
            if (status == 204) {
                return new Reply(status, "");
            }
            try (InputStream input = status >= 400 ? connection.getErrorStream() : connection.getInputStream()) {
                if (input == null) return new Reply(status, "");
                byte[] bytes = readBody(input);
                return new Reply(status, new String(bytes, StandardCharsets.UTF_8));
            }
        } finally {
            connection.disconnect();
        }
    }

    private static URI origin(String server) {
        if (server == null) {
            throw new IllegalArgumentException();
        }
        URI uri = URI.create(server);
        if (!"https".equalsIgnoreCase(uri.getScheme())
                || uri.getHost() == null || uri.getPort() == 0 || uri.getPort() > 65535
                || uri.getUserInfo() != null || uri.getRawQuery() != null || uri.getRawFragment() != null
                || !uri.getRawPath().isEmpty() && !"/".equals(uri.getRawPath())) {
            throw new IllegalArgumentException();
        }
        return uri;
    }

    private static byte[] readBody(InputStream input) throws IOException {
        var bytes = new ByteArrayOutputStream();
        byte[] buffer = new byte[8192];
        int count;
        while ((count = input.read(buffer)) != -1) {
            if (bytes.size() + count > MAX_RESPONSE_BYTES) {
                throw new IOException("Game response exceeded size limit");
            }
            bytes.write(buffer, 0, count);
        }
        return bytes.toByteArray();
    }

    private static Reply error(int status, String code) {
        return new Reply(status, "{\"error\":\"" + code + "\"}");
    }
}
