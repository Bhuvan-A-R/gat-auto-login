package com.bhuvan.gatlogin;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.res.ColorStateList;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.util.Base64;
import android.print.PrintAttributes;
import android.print.PrintManager;
import android.text.SpannableString;
import android.text.Spanned;
import android.text.style.ForegroundColorSpan;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.URLUtil;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ProgressBar;
import android.widget.TextView;
import android.widget.Toast;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.util.Iterator;

public class MainActivity extends Activity {

    // Colours from the GAT logo
    private static final int NAVY = 0xFF2E2C75;
    private static final int NAVY_D = 0xFF1E1C55;
    private static final int GOLD = 0xFFD8C820;

    private static final String CREDIT_URL = "https://github.com/Bhuvan-A-R";
    private static final String ASSET_BASE = "file:///android_asset/";

    // portal key -> start page
    private static final String[][] PORTALS = {
            {"student", "https://global.contineo.in/sims/index.php"},
            {"parent", "https://globalparents.contineo.in/newparents/"},
            {"oe", "https://global-oe.contineo.in:5055/"},
            {"eresults", "https://eresultsglobal.contineo.in/"}
    };

    // the auto-login script is only injected on these exact hosts
    private static final String[] INJECT_HOSTS = {
            "global.contineo.in", "globalparents.contineo.in",
            "global-oe.contineo.in", "eresultsglobal.contineo.in"
    };

    // values the websites are allowed to save back (nothing that holds your login)
    private static final String[] PAGE_WRITABLE = {"feedbackChoice", "reportData"};

    static volatile boolean foreground;     // the background check skips the Parent portal while the app is open

    private SharedPreferences prefs;
    private WebView web;
    private WebView panel;          // overlay pages: settings, switcher, report
    private WebView nativeView;     // the app's own Parent / Results screens
    private WebView engine;         // hidden browser that reads the portals
    private String nativePage;
    private ProgressBar progress;
    private boolean errorShown;

    // cached assets
    private String shimJs, defaultsJs, parsersJs, contentJs;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        prefs = getSharedPreferences("gat", MODE_PRIVATE);

        getWindow().setStatusBarColor(NAVY_D);
        getWindow().setNavigationBarColor(Color.WHITE);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setBackgroundColor(Color.WHITE);

        col.addView(buildHeader(), new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        FrameLayout content = new FrameLayout(this);
        web = buildWeb();
        content.addView(web, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        progress = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        progress.setMax(100);
        progress.setProgressTintList(ColorStateList.valueOf(GOLD));
        progress.setVisibility(View.GONE);
        content.addView(progress, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));

        nativeView = buildLocalView();
        nativeView.setVisibility(View.GONE);
        content.addView(nativeView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        engine = buildEngine();
        FrameLayout.LayoutParams ep = new FrameLayout.LayoutParams(2, 2);
        engine.setAlpha(0f);
        content.addView(engine, ep);

        panel = buildLocalView();
        panel.setVisibility(View.GONE);
        content.addView(panel, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        col.addView(content, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, 0, 1f));
        col.addView(buildFooter(), new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        setContentView(col);

        if (!isSetupDone()) {
            showPanel("setup.html?first=1");          // first launch: ask USN, date of birth, website
        } else if (store().optBoolean("askEveryTime", false) && portalFromIntent(getIntent()).isEmpty()) {
            showPanel("portals.html");                // user wants to pick the website every time
        } else {
            String fromNote = portalFromIntent(getIntent());
            showPortal(fromNote.isEmpty() ? lastPortal() : fromNote);
        }
        Updater.check(this, false);
        if (isSetupDone()) {
            try {
                CheckJob.schedule(this);
                maybeAskNotifPermission(false);
            } catch (Throwable ignored) {
            }
        }
        showCrashIfAny();
    }

    private int dp(int v) {
        return (int) (v * getResources().getDisplayMetrics().density);
    }

    /* ---------------- header: back / home / reload, logo, settings ---------------- */

    private ImageView iconButton(int res, String desc, View.OnClickListener l) {
        ImageView iv = new ImageView(this);
        iv.setImageResource(res);
        iv.setContentDescription(desc);
        iv.setScaleType(ImageView.ScaleType.CENTER);
        TypedValue tv = new TypedValue();
        if (getTheme().resolveAttribute(android.R.attr.selectableItemBackgroundBorderless, tv, true)) {
            iv.setBackgroundResource(tv.resourceId);
        }
        iv.setOnClickListener(l);
        return iv;
    }

    private View buildHeader() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);

        LinearLayout row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER_VERTICAL);
        row.setBackgroundColor(NAVY);
        row.setPadding(dp(6), dp(6), dp(6), dp(6));

        LinearLayout left = new LinearLayout(this);
        left.setOrientation(LinearLayout.HORIZONTAL);
        left.setGravity(Gravity.START | Gravity.CENTER_VERTICAL);
        left.addView(iconButton(R.drawable.ic_back, "Back", v -> goBack()),
                new LinearLayout.LayoutParams(dp(44), dp(44)));
        left.addView(iconButton(R.drawable.ic_home, "Home", v -> goHome()),
                new LinearLayout.LayoutParams(dp(44), dp(44)));
        left.addView(iconButton(R.drawable.ic_reload, "Reload", v -> reloadPage()),
                new LinearLayout.LayoutParams(dp(44), dp(44)));
        row.addView(left, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        // centre: GAT logo. Tap it to switch website.
        ImageView logo = new ImageView(this);
        try (InputStream in = getAssets().open("icons/icon128.png")) {
            Bitmap bmp = BitmapFactory.decodeStream(in);
            logo.setImageBitmap(bmp);
        } catch (Exception ignored) {
        }
        GradientDrawable ring = new GradientDrawable();
        ring.setShape(GradientDrawable.OVAL);
        ring.setColor(Color.WHITE);
        ring.setStroke(dp(2), GOLD);
        logo.setBackground(ring);
        logo.setClipToOutline(true);
        logo.setScaleType(ImageView.ScaleType.CENTER_CROP);
        logo.setContentDescription("Switch website");
        logo.setOnClickListener(v -> {
            if (needSetup()) return;
            showPanel("portals.html");
        });
        row.addView(logo, new LinearLayout.LayoutParams(dp(46), dp(46)));

        LinearLayout right = new LinearLayout(this);
        right.setOrientation(LinearLayout.HORIZONTAL);
        right.setGravity(Gravity.END | Gravity.CENTER_VERTICAL);
        right.addView(iconButton(R.drawable.ic_settings, "Settings", v -> {
                    if (isSetupDone()) showPanel("setup.html");
                }),
                new LinearLayout.LayoutParams(dp(44), dp(44)));
        row.addView(right, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));

        box.addView(row, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        View strip = new View(this);
        strip.setBackgroundColor(GOLD);
        box.addView(strip, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(3)));
        return box;
    }

    /* ---------------- footer: one line ---------------- */

    private View buildFooter() {
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setBackgroundColor(Color.WHITE);

        View line = new View(this);
        line.setBackgroundColor(0xFFDCDAEE);
        box.addView(line, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(1)));

        TextView credit = new TextView(this);
        SpannableString sp = new SpannableString("Made with \u2764 by Bhuvan A R");
        int h = sp.toString().indexOf('\u2764');
        sp.setSpan(new ForegroundColorSpan(0xFFE0245E), h, h + 1, Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        int b = sp.toString().indexOf("Bhuvan");
        sp.setSpan(new ForegroundColorSpan(NAVY), b, sp.length(), Spanned.SPAN_EXCLUSIVE_EXCLUSIVE);
        credit.setText(sp, TextView.BufferType.SPANNABLE);
        credit.setTextSize(12);
        credit.setTextColor(0xFF5E5C85);
        credit.setSingleLine(true);
        credit.setGravity(Gravity.CENTER);
        credit.setPadding(0, dp(9), 0, dp(9));
        credit.setOnClickListener(v -> {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(CREDIT_URL)));
            } catch (Exception ignored) {
            }
        });
        box.addView(credit, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        return box;
    }

    /* ---------------- header actions ---------------- */

    private boolean needSetup() {
        if (isSetupDone()) return false;
        Toast.makeText(this, "Please save your details first.", Toast.LENGTH_SHORT).show();
        return true;
    }

    private boolean panelOpen() {
        return panel.getVisibility() == View.VISIBLE;
    }

    private boolean nativeOpen() {
        return nativeView.getVisibility() == View.VISIBLE;
    }

    private void goBack() {
        if (needSetup()) return;
        if (panelOpen()) {
            hidePanel();
        } else if (nativeOpen()) {
            nativeBack(null);
        } else if (web.canGoBack()) {
            web.goBack();
        }
    }

    // asks the Parent / Results screen to go back one step; runs "otherwise" when it is already at the top
    private void nativeBack(final Runnable otherwise) {
        nativeView.evaluateJavascript("(window.onBack?window.onBack():false)", v -> {
            if (!"true".equals(v) && otherwise != null) otherwise.run();
        });
    }

    private void goHome() {
        if (needSetup()) return;
        hidePanel();
        showPortal(lastPortal());
        if (nativeOpen()) nativeView.evaluateJavascript("window.onHome&&window.onHome()", null);
    }

    private void reloadPage() {
        if (needSetup()) return;
        hidePanel();
        if (nativeOpen()) {
            nativeView.evaluateJavascript("window.onReload&&window.onReload()", null);
        } else if (web.getUrl() == null) {
            showPortal(lastPortal());
        } else {
            web.reload();
        }
    }

    @Override
    public void onBackPressed() {
        if (panelOpen()) {
            if (isSetupDone()) hidePanel();
            else super.onBackPressed();           // first launch: back leaves the app
        } else if (nativeOpen()) {
            nativeBack(() -> MainActivity.super.onBackPressed());
        } else if (web.canGoBack()) {
            web.goBack();
        } else {
            super.onBackPressed();
        }
    }

    // if the app crashed last time, show the error so it can be copied and sent
    private void showCrashIfAny() {
        final String log = prefs.getString("crashLog", null);
        if (log == null) return;
        prefs.edit().remove("crashLog").apply();
        try {
            android.widget.ScrollView sv = new android.widget.ScrollView(this);
            TextView tv = new TextView(this);
            tv.setText(log);
            tv.setTextSize(11);
            tv.setTextIsSelectable(true);
            tv.setPadding(dp(16), dp(8), dp(16), dp(8));
            sv.addView(tv);
            new AlertDialog.Builder(this)
                    .setTitle("The app closed unexpectedly last time")
                    .setView(sv)
                    .setPositiveButton("Copy", (d, w) -> {
                        android.content.ClipboardManager cm = (android.content.ClipboardManager) getSystemService(Context.CLIPBOARD_SERVICE);
                        cm.setPrimaryClip(android.content.ClipData.newPlainText("crash", log));
                        Toast.makeText(this, "Copied. Paste it in the chat.", Toast.LENGTH_LONG).show();
                    })
                    .setNegativeButton("Close", null)
                    .show();
        } catch (Throwable ignored) {
        }
    }

    private String portalFromIntent(Intent i) {
        String p = i == null ? null : i.getStringExtra("portal");
        return p == null ? "" : p;
    }

    // tapping a notification while the app is already open
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);
        String p = portalFromIntent(intent);
        if (!p.isEmpty() && isSetupDone()) {
            hidePanel();
            showPortal(p);
            if ("parent".equals(p)) nativeView.evaluateJavascript("window.onReload&&window.onReload()", null);
        }
    }

    // Android 13+ asks before showing notifications
    private void maybeAskNotifPermission(boolean force) {
        if (Notifier.allowed(this)) return;
        if (!force && prefs.getBoolean("askedNotif", false)) return;
        prefs.edit().putBoolean("askedNotif", true).apply();
        if (android.os.Build.VERSION.SDK_INT >= 33) {
            requestPermissions(new String[]{"android.permission.POST_NOTIFICATIONS"}, 31);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        foreground = true;
    }

    @Override
    protected void onPause() {
        super.onPause();
        foreground = false;
        CookieManager.getInstance().flush();
    }

    /* ---------------- the website view ---------------- */

    private WebView buildWeb() {
        WebView w = new WebView(this);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setUseWideViewPort(true);
        s.setLoadWithOverviewMode(true);
        s.setBuiltInZoomControls(true);
        s.setDisplayZoomControls(false);
        s.setAllowFileAccess(false);
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(w, true);

        // The websites can only call these three small methods (see PageBridge)
        w.addJavascriptInterface(new PageBridge(), "AndroidPage");

        w.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onProgressChanged(WebView view, int newProgress) {
                progress.setProgress(newProgress);
                progress.setVisibility(newProgress >= 100 ? View.GONE : View.VISIBLE);
            }
        });

        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                String scheme = u.getScheme();
                if (("https".equals(scheme)) && isContineo(u.getHost())) return false;   // stays in the app
                if ("http".equals(scheme) || "https".equals(scheme)
                        || "mailto".equals(scheme) || "tel".equals(scheme)) {
                    try {
                        startActivity(new Intent(Intent.ACTION_VIEW, u));
                    } catch (Exception ignored) {
                    }
                }
                return true;
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                errorShown = false;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (url != null && isInjectHost(Uri.parse(url).getHost())) inject(Uri.parse(url).getHost());
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame() && !errorShown) {
                    errorShown = true;
                    Toast.makeText(MainActivity.this,
                            "Could not load the page. Check your internet connection and tap reload.",
                            Toast.LENGTH_LONG).show();
                }
            }
        });

        // PDFs / marksheets and other files go to the phone's Downloads folder
        w.setDownloadListener((url, userAgent, contentDisposition, mime, length) -> {
            try {
                Uri u = Uri.parse(url);
                if (!"https".equals(u.getScheme()) || !isContineo(u.getHost())) {
                    Toast.makeText(this, "This download is not supported.", Toast.LENGTH_LONG).show();
                    return;
                }
                String name = URLUtil.guessFileName(url, contentDisposition, mime);
                DownloadManager.Request r = new DownloadManager.Request(u);
                if (mime != null && !mime.isEmpty()) r.setMimeType(mime);
                String cookies = CookieManager.getInstance().getCookie(url);
                if (cookies != null) r.addRequestHeader("Cookie", cookies);
                if (userAgent != null) r.addRequestHeader("User-Agent", userAgent);
                r.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
                r.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, name);
                ((DownloadManager) getSystemService(Context.DOWNLOAD_SERVICE)).enqueue(r);
                Toast.makeText(this, "Downloading " + name + " to Downloads", Toast.LENGTH_LONG).show();
            } catch (Exception e) {
                Toast.makeText(this, "Download failed: " + e.getMessage(), Toast.LENGTH_LONG).show();
            }
        });
        return w;
    }

    private static boolean isContineo(String host) {
        return host != null && (host.equals("contineo.in") || host.endsWith(".contineo.in"));
    }

    private static boolean isInjectHost(String host) {
        if (host == null) return false;
        for (String h : INJECT_HOSTS) if (h.equals(host)) return true;
        return false;
    }

    /* ---------------- the app's own pages (setup, switcher, report) ---------------- */

    // a WebView that only shows the app's own pages and can talk to the app through AndroidPanel
    private WebView buildLocalView() {
        WebView p = new WebView(this);
        p.setBackgroundColor(0xFFF6F6FB);
        WebSettings s = p.getSettings();
        s.setJavaScriptEnabled(true);
        s.setAllowFileAccess(false);          // does not affect file:///android_asset/
        p.addJavascriptInterface(new PanelBridge(), "AndroidPanel");
        p.setWebChromeClient(new WebChromeClient());   // lets confirm() dialogs work
        p.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                // these pages never navigate anywhere except to other bundled pages
                return !request.getUrl().toString().startsWith(ASSET_BASE);
            }
        });
        return p;
    }

    // the hidden browser: it logs in, reads the portal pages and sends data to the app screens. Never shown.
    private WebView buildEngine() {
        WebView w = new WebView(this);
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        CookieManager cm = CookieManager.getInstance();
        cm.setAcceptCookie(true);
        cm.setAcceptThirdPartyCookies(w, true);
        w.addJavascriptInterface(new EngineBridge(), "AndroidEngine");
        w.setWebChromeClient(new WebChromeClient());
        w.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri u = request.getUrl();
                return !("https".equals(u.getScheme()) && isContineo(u.getHost()));
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (url != null && isInjectHost(Uri.parse(url).getHost())) injectEngine(Uri.parse(url).getHost());
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    forwardToNative("{\"type\":\"engineError\",\"message\":\"Could not reach the website. Check your internet connection.\"}");
                }
            }
        });
        return w;
    }

    // Parent and E-Results open the app's own screens. Student and OE open the website.
    private void showPortal(String key) {
        if ("parent".equals(key) || "eresults".equals(key)) {
            String page = "parent".equals(key) ? "parent.html" : "results.html";
            if (!page.equals(nativePage)) {
                nativePage = page;
                nativeView.loadUrl(ASSET_BASE + page);
            }
            nativeView.setVisibility(View.VISIBLE);
        } else {
            nativeView.setVisibility(View.GONE);
            web.loadUrl(portalUrl(key));
        }
    }

    private void forwardToNative(String json) {
        if (nativeView == null) return;
        nativeView.evaluateJavascript(
                "window.onNative&&window.onNative(JSON.parse(" + JSONObject.quote(json) + "))", null);
    }

    private void showPanel(String page) {
        panel.loadUrl(ASSET_BASE + page);
        panel.setVisibility(View.VISIBLE);
    }

    private void hidePanel() {
        panel.setVisibility(View.GONE);
    }

    /* ---------------- stored settings ---------------- */

    private JSONObject store() {
        try {
            return new JSONObject(prefs.getString("store", "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private synchronized void mergeStore(JSONObject add, String[] onlyKeys) {
        try {
            JSONObject cur = store();
            Iterator<String> it = add.keys();
            while (it.hasNext()) {
                String k = it.next();
                if (onlyKeys != null) {
                    boolean ok = false;
                    for (String a : onlyKeys) if (a.equals(k)) ok = true;
                    if (!ok) continue;
                }
                cur.put(k, add.get(k));
            }
            prefs.edit().putString("store", cur.toString()).apply();
        } catch (Exception ignored) {
        }
    }

    private boolean isSetupDone() {
        return store().optBoolean("setupDone", false);
    }

    private String lastPortal() {
        return store().optString("lastPortal", "student");
    }

    private String portalUrl(String key) {
        for (String[] p : PORTALS) if (p[0].equals(key)) return p[1];
        return PORTALS[0][1];
    }

    /* ---------------- auto-login script injection ---------------- */

    private String readText(String name) throws Exception {
        try (InputStream in = getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    // Only what the script needs. The Student password goes to the Student portal only.
    private String pageStoreJson(String host) {
        try {
            JSONObject all = store();
            JSONObject o = new JSONObject();
            String[] keys = {"usn", "dob", "autoStudent", "autoParent", "autoEresults", "feedbackChoice"};
            for (String k : keys) if (all.has(k)) o.put(k, all.get(k));
            if ("global.contineo.in".equals(host) && all.has("studentPwd")) {
                o.put("studentPwd", all.get("studentPwd"));
            }
            return o.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        } catch (Exception e) {
            return "{}";
        }
    }

    private void inject(String host) {
        try {
            if (shimJs == null) {
                shimJs = readText("page-shim.js");
                defaultsJs = readText("defaults.js");
                parsersJs = readText("parsers.js");
                contentJs = readText("content.js");
            }
            String shim = shimJs.replace("__VER__", Updater.versionName(this))
                    .replace("__STORE__", pageStoreJson(host));
            String js = "(function(){if(window.__gatLoaded)return;window.__gatLoaded=true;\n"
                    + shim + "\n" + defaultsJs + "\n" + parsersJs + "\n" + contentJs + "\n})();";
            web.evaluateJavascript(js, null);
        } catch (Exception e) {
            Toast.makeText(this, "Auto login failed to load: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private void injectEngine(String host) {
        try {
            engine.evaluateJavascript(EngineScripts.bundle(this, host), null);
        } catch (Exception e) {
            forwardToNative("{\"type\":\"engineError\",\"message\":\"Could not start: " + e.getMessage() + "\"}");
        }
    }

    /* ---------------- saving files to Downloads ---------------- */

    private void saveToDownloads(final String name, final String mime, final byte[] bytes) {
        try {
            ContentValues cv = new ContentValues();
            cv.put(MediaStore.Downloads.DISPLAY_NAME, name);
            cv.put(MediaStore.Downloads.MIME_TYPE, mime);
            cv.put(MediaStore.Downloads.RELATIVE_PATH, Environment.DIRECTORY_DOWNLOADS);
            final Uri uri = getContentResolver().insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, cv);
            if (uri == null) throw new Exception("could not create the file");
            try (OutputStream out = getContentResolver().openOutputStream(uri)) {
                out.write(bytes);
            }
            new AlertDialog.Builder(this)
                    .setTitle("Saved to Downloads")
                    .setMessage(name)
                    .setPositiveButton("Open", (d, w) -> {
                        try {
                            Intent i = new Intent(Intent.ACTION_VIEW);
                            i.setDataAndType(uri, mime);
                            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                            startActivity(i);
                        } catch (Exception e) {
                            Toast.makeText(this, "No app found to open this file.", Toast.LENGTH_LONG).show();
                        }
                    })
                    .setNegativeButton("Close", null)
                    .show();
        } catch (Exception e) {
            Toast.makeText(this, "Could not save the file: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    /* ---------------- bridge for the hidden browser ---------------- */

    private class EngineBridge {
        @JavascriptInterface
        public void post(final String json) {
            if (json == null || json.length() > 3000000) return;
            runOnUiThread(() -> {
                try {
                    JSONObject o = new JSONObject(json);
                    if ("prData".equals(o.optString("type")) && o.optJSONObject("data") != null) {
                        prefs.edit().remove("bgLoginFailed").putLong("lastParentCheck", System.currentTimeMillis()).apply();
                        ParentWatch.process(MainActivity.this, o.getJSONObject("data"));
                    }
                    if (o.has("report")) {                       // keeps the Progress report page up to date
                        mergeStore(new JSONObject().put("reportData", o.get("report")), null);
                        o.remove("report");
                    }
                    forwardToNative(o.toString());
                } catch (Exception ignored) {
                }
            });
        }

        @JavascriptInterface
        public void saveFile(final String name, final String mime, final String b64) {
            try {
                if (b64 == null || b64.length() > 20000000) return;
                final byte[] bytes = Base64.decode(b64, Base64.DEFAULT);
                final boolean pdf = bytes.length > 4 && bytes[0] == '%' && bytes[1] == 'P' && bytes[2] == 'D' && bytes[3] == 'F';
                final String safe = (name == null ? "file.pdf" : name.replaceAll("[^A-Za-z0-9._-]", "_"));
                runOnUiThread(() -> {
                    if (!pdf) {
                        Toast.makeText(MainActivity.this, "The website did not return a PDF.", Toast.LENGTH_LONG).show();
                        return;
                    }
                    saveToDownloads(safe, "application/pdf", bytes);
                });
            } catch (Exception ignored) {
            }
        }
    }

    /* ---------------- bridge for the websites (3 small methods) ---------------- */

    private class PageBridge {
        @JavascriptInterface
        public void toast(final String msg) {
            if (msg == null) return;
            final String m = msg.length() > 140 ? msg.substring(0, 140) : msg;
            runOnUiThread(() -> Toast.makeText(MainActivity.this, m, Toast.LENGTH_LONG).show());
        }

        @JavascriptInterface
        public void saveStore(String json) {
            try {
                if (json == null || json.length() > 2000000) return;
                mergeStore(new JSONObject(json), PAGE_WRITABLE);
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void openReport() {
            runOnUiThread(() -> showPanel("report.html"));
        }
    }

    /* ---------------- bridge for the app's own pages only ---------------- */

    private class PanelBridge {
        @JavascriptInterface
        public String storageGet() {
            return prefs.getString("store", "{}");
        }

        @JavascriptInterface
        public void storageSet(String json) {
            try {
                JSONObject o = new JSONObject(json);
                mergeStore(o, null);
                if (o.has("usn") || o.has("dob")) prefs.edit().remove("bgLoginFailed").apply();   // new details: allow sign-in again
                if (o.has("setupDone") || o.has("notifyResults") || o.has("notifyAttendance")
                        || o.has("notifyCie") || o.has("notifyUpdate")) {
                    runOnUiThread(() -> CheckJob.schedule(MainActivity.this));
                }
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void testNotification() {
            runOnUiThread(() -> {
                if (!Notifier.allowed(MainActivity.this)) {
                    maybeAskNotifPermission(true);
                    Toast.makeText(MainActivity.this, "Allow notifications, then tap the test button again.", Toast.LENGTH_LONG).show();
                    return;
                }
                Notifier.post(MainActivity.this, Notifier.CH_UPD, 4999, "GAT Auto Login",
                        "Notifications are working.", "");
            });
        }

        @JavascriptInterface
        public void fetchPrograms() {
            new Thread(() -> {
                String js;
                try {
                    JSONArray a = new JSONArray(ResultsWatch.programs());
                    js = "window.onPrograms&&window.onPrograms(JSON.parse(" + JSONObject.quote(a.toString()) + "))";
                } catch (Exception e) {
                    js = "window.onPrograms&&window.onPrograms(null)";
                }
                final String run = js;
                runOnUiThread(() -> panel.evaluateJavascript(run, null));
            }).start();
        }

        @JavascriptInterface
        public void openPortal(final String key) {
            try {
                mergeStore(new JSONObject().put("lastPortal", key), null);
            } catch (Exception ignored) {
            }
            runOnUiThread(() -> {
                hidePanel();
                showPortal(key);
                if (isSetupDone()) {
                    CheckJob.schedule(MainActivity.this);
                    maybeAskNotifPermission(false);
                }
            });
        }

        @JavascriptInterface
        public void openSite(final String key) {                // fallback: show the real website
            runOnUiThread(() -> {
                hidePanel();
                nativeView.setVisibility(View.GONE);
                web.loadUrl(portalUrl(key));
            });
        }

        @JavascriptInterface
        public void engineStart(final String kind) {
            runOnUiThread(() -> {
                engine.stopLoading();
                engine.loadUrl("parent".equals(kind) ? PORTALS[1][1] : PORTALS[3][1]);
            });
        }

        @JavascriptInterface
        public void engineCall(final String fn, final String argsJson) {
            try {
                if (!fn.matches("erCaptcha|erSubmit|erView|erOfficial|prRun")) return;
                final String args = new JSONArray(argsJson).toString();
                runOnUiThread(() -> engine.evaluateJavascript(
                        "window.__gat&&window.__gat." + fn + ".apply(null," + args + ")", null));
            } catch (Exception ignored) {
            }
        }

        @JavascriptInterface
        public void makePdf(final String json) {
            new Thread(() -> {
                try {
                    JSONObject d = new JSONObject(json);
                    final byte[] pdf = GradeCardPdf.build(MainActivity.this, d);
                    String usn = d.optJSONObject("student") != null ? d.getJSONObject("student").optString("usn", "") : "";
                    String sem = d.optJSONObject("student") != null ? d.getJSONObject("student").optString("semester", "") : "";
                    final String name = ((usn.isEmpty() ? "Result" : usn) + "_Provisional_Grade_Card"
                            + (sem.isEmpty() ? "" : "_Sem" + sem) + ".pdf").replaceAll("[^A-Za-z0-9._-]", "_");
                    runOnUiThread(() -> saveToDownloads(name, "application/pdf", pdf));
                } catch (final Exception e) {
                    runOnUiThread(() -> Toast.makeText(MainActivity.this,
                            "Could not create the PDF: " + e.getMessage(), Toast.LENGTH_LONG).show());
                }
            }).start();
        }

        @JavascriptInterface
        public void openReport() {
            runOnUiThread(() -> showPanel("report.html"));
        }

        @JavascriptInterface
        public void saveAndReload() {
            runOnUiThread(() -> {
                hidePanel();
                if (nativeOpen()) nativeView.evaluateJavascript("window.onReload&&window.onReload()", null);
                else if (web.getUrl() == null) showPortal(lastPortal());
                else web.reload();
            });
        }

        @JavascriptInterface
        public void showSettings() {
            runOnUiThread(() -> showPanel("setup.html"));
        }

        @JavascriptInterface
        public void closePanel() {
            runOnUiThread(MainActivity.this::hidePanel);
        }

        @JavascriptInterface
        public void clearAll() {
            runOnUiThread(() -> {
                prefs.edit().clear().apply();
                CookieManager.getInstance().removeAllCookies(null);
                web.clearCache(true);
                web.clearHistory();
                web.loadUrl("about:blank");
                engine.loadUrl("about:blank");
                nativePage = null;
                nativeView.loadUrl("about:blank");
                nativeView.setVisibility(View.GONE);
                showPanel("setup.html?first=1");
            });
        }

        @JavascriptInterface
        public String appVersion() {
            return "v" + Updater.versionName(MainActivity.this);
        }

        @JavascriptInterface
        public void checkUpdate() {
            runOnUiThread(() -> Updater.check(MainActivity.this, true));
        }

        @JavascriptInterface
        public void print() {
            runOnUiThread(() -> {
                try {
                    PrintManager pm = (PrintManager) getSystemService(Context.PRINT_SERVICE);
                    String job = "GAT Progress Report";
                    pm.print(job, panel.createPrintDocumentAdapter(job), new PrintAttributes.Builder().build());
                } catch (Exception e) {
                    Toast.makeText(MainActivity.this, "Could not open print: " + e.getMessage(),
                            Toast.LENGTH_LONG).show();
                }
            });
        }

        @JavascriptInterface
        public void toast(final String msg) {
            if (msg == null) return;
            runOnUiThread(() -> Toast.makeText(MainActivity.this, msg, Toast.LENGTH_LONG).show());
        }
    }
}
