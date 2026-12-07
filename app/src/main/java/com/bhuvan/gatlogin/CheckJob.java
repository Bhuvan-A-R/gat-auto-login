package com.bhuvan.gatlogin;

import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

import org.json.JSONObject;

/** Runs about every 30 minutes: new results, new app version, and (best effort) the Parent portal. */
public class CheckJob extends JobService {
    static final int JOB_ID = 77;
    private static final long PARENT_EVERY_MS = 110L * 60 * 1000;
    private static final long WEBVIEW_TIMEOUT_MS = 110L * 1000;

    private Handler main;
    private WebView wv;
    private JobParameters params;
    private boolean done;

    /** Starts or stops the schedule depending on the notification settings. Safe to call often. */
    static void schedule(Context c) {
        JSONObject st = Store.read(c);
        boolean any = st.optBoolean("setupDone", false) && (st.optBoolean("notifyResults", true)
                || st.optBoolean("notifyAttendance", true) || st.optBoolean("notifyCie", true)
                || st.optBoolean("notifyUpdate", true));
        JobScheduler js = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        if (js == null) return;
        if (!any) {
            js.cancel(JOB_ID);
            return;
        }
        if (js.getPendingJob(JOB_ID) != null) return;
        try {
            js.schedule(new JobInfo.Builder(JOB_ID, new ComponentName(c, CheckJob.class))
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .setPeriodic(30L * 60 * 1000)
                    .setPersisted(true)
                    .build());
        } catch (Throwable ignored) {
            // scheduling must never crash the app
        }
    }

    @Override
    public boolean onStartJob(JobParameters p) {
        params = p;
        done = false;
        main = new Handler(Looper.getMainLooper());
        new Thread(() -> {
            try {
                lightChecks();
            } catch (Throwable t) {
                finishJob();
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters p) {
        main.post(() -> {
            done = true;
            destroyWebView();
        });
        return false;
    }

    private void lightChecks() {
        Context c = getApplicationContext();
        JSONObject st = Store.read(c);
        try {
            if (st.optBoolean("notifyResults", true)) ResultsWatch.run(c);
        } catch (Exception ignored) {
        }
        try {
            if (st.optBoolean("notifyUpdate", true)) checkUpdate(c);
        } catch (Exception ignored) {
        }
        if (parentDue(c, st)) main.post(() -> {
            try {
                startParentCheck();
            } catch (Throwable t) {
                finishJob();
            }
        });
        else finishJob();
    }

    private void checkUpdate(Context c) throws Exception {
        JSONObject o = Updater.fetchLatest();
        int code = o.getInt("versionCode");
        long cur = c.getPackageManager().getPackageInfo(c.getPackageName(), 0).getLongVersionCode();
        SharedPreferences p = c.getSharedPreferences("gat", Context.MODE_PRIVATE);
        if (code > cur && code != p.getInt("notifiedUpdate", 0)) {
            p.edit().putInt("notifiedUpdate", code).apply();
            String notes = o.optString("notes", "");
            Notifier.post(c, Notifier.CH_UPD, 4001, "Update available: v" + o.optString("versionName"),
                    (notes.isEmpty() ? "" : notes + "\n") + "Open the app and tap Update now.", "");
        }
    }

    private boolean parentDue(Context c, JSONObject st) {
        if (!st.optBoolean("setupDone", false) || !st.optBoolean("notifyBackground", true)) return false;
        if (!st.optBoolean("notifyAttendance", true) && !st.optBoolean("notifyCie", true)) return false;
        if (st.optString("usn", "").isEmpty() || st.optString("dob", "").isEmpty()) return false;
        if (MainActivity.foreground) return false;                   // the app itself is refreshing
        SharedPreferences p = c.getSharedPreferences("gat", Context.MODE_PRIVATE);
        if (p.getBoolean("bgLoginFailed", false)) return false;      // never retry a wrong password in a loop
        return System.currentTimeMillis() - p.getLong("lastParentCheck", 0L) >= PARENT_EVERY_MS;
    }

    /* ---------- Parent portal through a hidden browser (best effort) ---------- */

    private void startParentCheck() {
        try {
            final Context c = getApplicationContext();
            wv = new WebView(c);
            WebSettings s = wv.getSettings();
            s.setJavaScriptEnabled(true);
            s.setDomStorageEnabled(true);
            s.setAllowFileAccess(false);
            CookieManager cm = CookieManager.getInstance();
            cm.setAcceptCookie(true);
            cm.setAcceptThirdPartyCookies(wv, true);
            wv.addJavascriptInterface(new Bridge(), "AndroidEngine");
            wv.setWebChromeClient(new WebChromeClient());
            wv.setWebViewClient(new WebViewClient() {
                @Override
                public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                    Uri u = request.getUrl();
                    String h = u.getHost();
                    return !("https".equals(u.getScheme()) && h != null && (h.equals("contineo.in") || h.endsWith(".contineo.in")));
                }

                @Override
                public void onPageStarted(WebView view, String url, Bitmap favicon) {
                }

                @Override
                public void onPageFinished(WebView view, String url) {
                    try {
                        if (url != null && "globalparents.contineo.in".equals(Uri.parse(url).getHost())) {
                            view.evaluateJavascript(EngineScripts.bundle(c, "globalparents.contineo.in"), null);
                        }
                    } catch (Exception e) {
                        finishJob();
                    }
                }
            });
            main.postDelayed(this::finishJob, WEBVIEW_TIMEOUT_MS);
            wv.loadUrl("https://globalparents.contineo.in/newparents/");
        } catch (Exception e) {
            finishJob();
        }
    }

    private class Bridge {
        @JavascriptInterface
        public void post(final String json) {
            main.post(() -> onEngine(json));
        }

        @JavascriptInterface
        public void saveFile(String name, String mime, String b64) {
        }
    }

    private void onEngine(String json) {
        if (done) return;
        try {
            JSONObject o = new JSONObject(json);
            String type = o.optString("type", "");
            SharedPreferences p = getApplicationContext().getSharedPreferences("gat", Context.MODE_PRIVATE);
            if ("prData".equals(type)) {
                p.edit().putLong("lastParentCheck", System.currentTimeMillis()).apply();
                ParentWatch.process(getApplicationContext(), o.getJSONObject("data"));
                finishJob();
            } else if ("prError".equals(type)) {
                if ("login".equals(o.optString("code"))) p.edit().putBoolean("bgLoginFailed", true).apply();
                finishJob();
            }
        } catch (Exception e) {
            finishJob();
        }
    }

    private void destroyWebView() {
        if (wv != null) {
            try {
                wv.stopLoading();
                wv.destroy();
            } catch (Exception ignored) {
            }
            wv = null;
        }
    }

    private void finishJob() {
        main.post(() -> {
            if (done) return;
            done = true;
            main.removeCallbacksAndMessages(null);
            destroyWebView();
            jobFinished(params, false);
        });
    }
}
