package dev.w22ndc.client;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.view.View;
import android.widget.FrameLayout;
import java.io.ByteArrayInputStream;
import java.io.ByteArrayOutputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Collections;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import org.json.JSONObject;

public final class MainActivity extends Activity {
    private static final String HOST = "w22ndc.local";
    private static final String BRIDGE_NAME = "W22ndcAndroid";
    private static final int BACKGROUND = 0xff0a2454;
    private static final String CSP = "default-src 'self'; img-src 'self' blob:; connect-src 'self' blob: ws: wss:; media-src 'self' https://w22ndc.sknt.ru/soundtrack/v5/ https://w22ndc.sknt.ru/soundtrack/v6/; frame-src 'none'; object-src 'none'; "
        + "base-uri 'none'; form-action 'none'";

    private final ExecutorService network = Executors.newFixedThreadPool(2);
    private static final int SCAN = 1;
    private static final int CAMERA_PERMISSION = 2;
    private static final int OPEN_ACCESS = 3;
    private static final int SAVE_ACCESS = 4;
    private static final int ACCESS_LIMIT = 4096;
    private WebView viewer;
    private FrameLayout container;
    private boolean ready;
    private RoomInvitation pendingInvitation;
    private String accessToSave;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        container = new FrameLayout(this);
        container.setBackgroundColor(BACKGROUND);
        if (Build.VERSION.SDK_INT >= 35) {
            container.setOnApplyWindowInsetsListener((view, windowInsets) -> {
                Insets space = windowInsets.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()
                    | WindowInsets.Type.ime());
                view.setPadding(space.left, space.top, space.right, space.bottom);
                return windowInsets;
            });
        }
        viewer = new WebView(this);
        viewer.setBackgroundColor(BACKGROUND);
        viewer.setWebViewClient(new LocalContent());
        WebSettings settings = viewer.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);
        settings.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        viewer.addJavascriptInterface(new Bridge(), BRIDGE_NAME);
        container.addView(viewer);
        setContentView(container);
        if (state != null) {
            String saved = state.getString("invitation");
            if (saved != null) pendingInvitation = new RoomInvitation(saved, state.getBoolean("publicServer"));
        } else {
            acceptLink(getIntent());
        }
        viewer.loadUrl("https://" + HOST + "/");
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        acceptLink(intent);
    }

    @Override
    protected void onSaveInstanceState(Bundle state) {
        if (pendingInvitation != null) {
            state.putString("invitation", pendingInvitation.code());
            state.putBoolean("publicServer", pendingInvitation.publicServer());
        }
        super.onSaveInstanceState(state);
    }

    private void acceptLink(Intent intent) {
        if (!Intent.ACTION_VIEW.equals(intent.getAction())) return;
        RoomInvitation invitation = RoomInvitation.parse(intent.getDataString(), false);
        if (invitation != null) deliver(invitation);
    }

    private void deliver(RoomInvitation invitation) {
        pendingInvitation = invitation;
        if (!ready || viewer == null) return;
        viewer.evaluateJavascript("globalThis.w22ndcAndroidInvitation(" + JSONObject.quote(invitation.code())
            + "," + invitation.publicServer() + ")", null);
        pendingInvitation = null;
    }

    private void beginScan() {
        if (isFinishing() || isDestroyed()) return;
        if (checkSelfPermission(Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED) {
            startActivityForResult(new Intent(this, QrScanActivity.class), SCAN);
        } else {
            requestPermissions(new String[]{Manifest.permission.CAMERA}, CAMERA_PERMISSION);
        }
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        if (requestCode != CAMERA_PERMISSION) return;
        if (results.length == 1 && results[0] == PackageManager.PERMISSION_GRANTED) beginScan();
        else android.widget.Toast.makeText(this, "Камера недоступна. Введите ключ комнаты.",
                android.widget.Toast.LENGTH_LONG).show();
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent result) {
        super.onActivityResult(requestCode, resultCode, result);
        if (requestCode == OPEN_ACCESS || requestCode == SAVE_ACCESS) {
            String content = accessToSave;
            if (requestCode == SAVE_ACCESS) accessToSave = null;
            if (resultCode == RESULT_OK && result != null && result.getData() != null) {
                transferAccessFile(requestCode, result.getData(), content);
            }
            return;
        }
        if (requestCode != SCAN || resultCode != RESULT_OK || result == null) return;
        RoomInvitation invitation = RoomInvitation.parse(result.getStringExtra(QrScanActivity.RESULT), true);
        if (invitation != null) deliver(invitation);
    }

    private void chooseAccessFile(String content) {
        if (isFinishing() || isDestroyed()) return;
        boolean save = content != null;
        accessToSave = content;
        var intent = new Intent(save ? Intent.ACTION_CREATE_DOCUMENT : Intent.ACTION_OPEN_DOCUMENT);
        intent.addCategory(Intent.CATEGORY_OPENABLE);
        intent.setType("application/json");
        if (save) intent.putExtra(Intent.EXTRA_TITLE, "w22ndc-access.json");
        try {
            startActivityForResult(intent, save ? SAVE_ACCESS : OPEN_ACCESS);
        } catch (ActivityNotFoundException missing) {
            accessToSave = null;
            accessMessage("Выбор файлов недоступен.");
        }
    }

    private void transferAccessFile(int operation, Uri file, String content) {
        if (network.isShutdown()) return;
        network.execute(() -> {
            try {
                if (operation == SAVE_ACCESS) {
                    if (content == null) return;
                    try (var output = getContentResolver().openOutputStream(file, "wt")) {
                        if (output == null) throw new IOException("Missing document");
                        output.write(content.getBytes(StandardCharsets.UTF_8));
                    }
                    accessMessage("Файл доступа сохранён.");
                } else {
                    try (var input = getContentResolver().openInputStream(file)) {
                        if (input == null) throw new IOException("Missing document");
                        var bytes = new ByteArrayOutputStream();
                        byte[] buffer = new byte[1024];
                        int count;
                        while ((count = input.read(buffer)) != -1) {
                            if (bytes.size() + count > ACCESS_LIMIT) throw new IOException("Document too large");
                            bytes.write(buffer, 0, count);
                        }
                        String json = new String(bytes.toByteArray(), StandardCharsets.UTF_8);
                        runOnUiThread(() -> {
                            if (viewer != null) viewer.evaluateJavascript(
                                "globalThis.w22ndcAndroidAccessFile(" + JSONObject.quote(json) + ")", null);
                        });
                    }
                }
            } catch (IOException | SecurityException inaccessible) {
                accessMessage("Файл доступа недоступен.");
            }
        });
    }

    private void accessMessage(String message) {
        runOnUiThread(() -> android.widget.Toast.makeText(this, message, android.widget.Toast.LENGTH_LONG).show());
    }

    @Override
    protected void onDestroy() {
        network.shutdownNow();
        if (viewer != null) {
            viewer.removeJavascriptInterface(BRIDGE_NAME);
            ((FrameLayout) viewer.getParent()).removeView(viewer);
            viewer.destroy();
            viewer = null;
        }
        super.onDestroy();
    }

    public final class Bridge {
        @JavascriptInterface
        public void ready() {
            runOnUiThread(() -> {
                ready = true;
                if (pendingInvitation != null) deliver(pendingInvitation);
            });
        }

        @JavascriptInterface
        public void scanRoomCode() {
            runOnUiThread(MainActivity.this::beginScan);
        }

        @JavascriptInterface
        @SuppressWarnings("deprecation") // Legacy WebViews use the system UI flags for status and navigation icons.
        public void setLightTheme(boolean light) {
            runOnUiThread(() -> {
                if (viewer == null) return;
                int background = light ? 0xffe6f3ff : BACKGROUND;
                viewer.setBackgroundColor(background);
                container.setBackgroundColor(background);
                var window = getWindow();
                window.setStatusBarColor(background);
                window.setNavigationBarColor(background);
                if (Build.VERSION.SDK_INT >= 30) {
                    int bars = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS
                        | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
                    var controller = window.getInsetsController();
                    if (controller != null) controller.setSystemBarsAppearance(light ? bars : 0, bars);
                } else {
                    int bars = View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR | View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
                    var decor = window.getDecorView();
                    decor.setSystemUiVisibility((decor.getSystemUiVisibility() & ~bars) | (light ? bars : 0));
                }
            });
        }

        @JavascriptInterface
        public boolean copyQr(String png) {
            return InvitationImage.copy(MainActivity.this,png);
        }

        @JavascriptInterface
        public void openAccessFile() {
            runOnUiThread(() -> chooseAccessFile(null));
        }

        @JavascriptInterface
        public void saveAccessFile(String content) {
            if (content != null && content.getBytes(StandardCharsets.UTF_8).length <= ACCESS_LIMIT) {
                runOnUiThread(() -> chooseAccessFile(content));
            }
        }

        @JavascriptInterface
        public String clientVersion() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionName;
            } catch (android.content.pm.PackageManager.NameNotFoundException impossible) {
                throw new IllegalStateException(impossible);
            }
        }

        @JavascriptInterface
        public void request(int sequence, String operation, String server, String mission, String id, String token,
                            String method, String body) {
            if (network.isShutdown()) {
                return;
            }
            network.execute(() -> {
                GameApi.Reply reply = GameApi.request(operation, server, mission, id, token, method, body);
                runOnUiThread(() -> {
                    if (viewer != null) {
                        String code = "globalThis.w22ndcAndroidResponse(" + sequence + "," + reply.status + ","
                            + JSONObject.quote(reply.body) + ")";
                        viewer.evaluateJavascript(code, null);
                    }
                });
            });
        }
    }

    private final class LocalContent extends WebViewClient {
        @Override
        public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
            String url = request.getUrl().toString();
            if (request.isForMainFrame() && (url.equals(RoomInvitation.ORIGIN + "/mcp/")
                    || url.equals(RoomInvitation.ORIGIN + "/") || url.equals(RoomInvitation.ORIGIN + "/privacy/"))) {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, request.getUrl()));
                } catch (ActivityNotFoundException ignored) {
                    android.widget.Toast.makeText(MainActivity.this, "Браузер недоступен", android.widget.Toast.LENGTH_SHORT).show();
                }
            }
            return true;
        }

        @Override
        public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
            var uri = request.getUrl();
            // The WebView media stack handles byte ranges and cancellation for the radio.
            if ("GET".equals(request.getMethod()) && !request.isForMainFrame()
                    && uri.toString().matches("https://w22ndc[.]sknt[.]ru/soundtrack/(v5/(dust|pulse|orbit|works)-[0-9]{2}|v6/threat-0[1-3])[.]ogg")) {
                return null;
            }
            if (!"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost()) || uri.getPort() != -1
                    || !"GET".equals(request.getMethod())) {
                return missing();
            }
            String path = uri.getPath();
            String file = path == null || path.isEmpty() || "/".equals(path) ? "index.html" : path.substring(1);
            String type = switch (file) {
                case "index.html" -> "text/html";
                case "styles.css", "chassis.css", "field.css", "menu.css", "soundtrack.css" -> "text/css";
                case "waves-dust.bin", "waves-pulse.bin", "waves-orbit.bin", "waves-works.bin", "waves-threat.bin" -> "application/octet-stream";
                case "rts-hero.webp" -> "image/webp";
                case "chassis-mark.png" -> "image/png";
                case "GolosText.ttf", "IBMPlexMono-Regular.ttf" -> "font/ttf";
                case "w22ndc-xs-hull.glb", "w22ndc-battery.glb" -> "model/gltf-binary";
                case "client.js", "chassis.js", "theme.js", "field-panel.js", "menu.js", "soundtrack.js", "radio-waves.js", "autoplay.js", "android-transport.js", "speedlink.js", "speedlink-codec.js",
                     "locator-view.js", "map-controls.js", "map-actions.js", "selection-hud.js", "tactical-map.js", "tactical-symbols.js", "tactical-scene.js",
                     "ffa-production.js", "ffa-systems.js", "workshop-lift.js", "room-qr-decoder.js",
                     "ffa-autoplay.js", "ffa-rules.js", "ffa-terrain.js", "terrain-grid.js", "model-layout.js", "mount-plan.js", "mount-hardware.js", "world-models.js", "drone-models.js", "drone-three.js", "room-qr.js" -> "text/javascript";
                default -> file.matches("models/(game|distant|world)/[a-z0-9-]+[.]glb") ? "model/gltf-binary" : null;
            };
            if (type == null) {
                return missing();
            }
            try {
                return new WebResourceResponse(type, "UTF-8", 200, "OK",
                    Collections.singletonMap("Content-Security-Policy", CSP), getAssets().open(file));
            } catch (IOException missingAsset) {
                return missing();
            }
        }

        private WebResourceResponse missing() {
            return new WebResourceResponse("text/plain", "UTF-8", 404, "Not Found",
                Collections.emptyMap(), new ByteArrayInputStream(new byte[0]));
        }
    }
}
