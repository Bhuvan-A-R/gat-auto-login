package com.bhuvan.gatlogin;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.Dialog;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.provider.Settings;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;
import android.widget.Toast;

import androidx.core.content.FileProvider;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Checks GitHub Releases for a newer version.json and installs the new APK. */
final class Updater {

    // The repo must be public so the app can read its releases.
    static final String REPO = "Bhuvan-A-R/gat-auto-login";

    private static final long SNOOZE_MS = 6L * 60 * 60 * 1000;          // "Later" hides the prompt for 6 hours
    private static final long GRACE_MS = 7L * 24 * 60 * 60 * 1000;      // after 7 days the update is mandatory
    private static final long DAY_MS = 24L * 60 * 60 * 1000;

    private static final int NAVY_D = 0xFF1E1C55;
    private static final int NAVY = 0xFF2E2C75;
    private static final int GOLD = 0xFFD8C820;
    private static final int TINT = 0xFFEEEDF7;
    private static final int INK = 0xFF17163A;
    private static final int MUTED = 0xFF5E5C85;

    private Updater() { }

    static String versionName(Context c) {
        try {
            return c.getPackageManager().getPackageInfo(c.getPackageName(), 0).versionName;
        } catch (Exception e) {
            return "?";
        }
    }

    /** The newest release's version.json (used by the background check). */
    static JSONObject fetchLatest() throws Exception {
        return new JSONObject(httpText("https://github.com/" + REPO + "/releases/latest/download/version.json"));
    }

    static void check(final Activity act, final boolean manual) {
        if (REPO.startsWith("YOUR_")) {
            if (manual) toast(act, "Updates are not set up yet (set REPO in Updater.java).");
            return;
        }
        final SharedPreferences prefs = act.getSharedPreferences("gat", Context.MODE_PRIVATE);

        new Thread(() -> {
            try {
                String url = "https://github.com/" + REPO + "/releases/latest/download/version.json";
                JSONObject o = new JSONObject(httpText(url));
                final int code = o.getInt("versionCode");
                final String name = o.getString("versionName");
                final String apk = o.getString("apkUrl");
                final String notes = o.optString("notes", "");
                final long releasedAtMs = o.optLong("releasedAt", 0L) * 1000L;
                // only ever download from this repo
                if (!apk.startsWith("https://github.com/" + REPO + "/")) throw new Exception("bad link");

                long cur = act.getPackageManager().getPackageInfo(act.getPackageName(), 0).getLongVersionCode();
                if (code <= cur) {
                    if (manual) toast(act, "You are on the latest version (v" + versionName(act) + ").");
                    return;
                }

                // when did this update first become available to this phone?
                long now = System.currentTimeMillis();
                String seenKey = "updateSeen_" + code;
                long since = releasedAtMs > 0 ? releasedAtMs : prefs.getLong(seenKey, 0L);
                if (since <= 0) {
                    since = now;
                    prefs.edit().putLong(seenKey, now).apply();
                }
                final long age = Math.max(0L, now - since);
                final boolean forced = age >= GRACE_MS;
                final int daysLeft = (int) Math.max(1L, (GRACE_MS - age + DAY_MS - 1) / DAY_MS);
                final int daysOld = (int) (age / DAY_MS);

                if (!manual && !forced && now < prefs.getLong("updateSnooze", 0L)) return;

                act.runOnUiThread(() -> showDialog(act, name, notes, apk, prefs, forced, daysLeft, daysOld));
            } catch (Exception e) {
                if (manual) toast(act, "Update check failed. Check your internet connection.");
            }
        }).start();
    }

    /* ---------------- dialog ---------------- */

    private static int dp(Context c, int v) {
        return (int) (v * c.getResources().getDisplayMetrics().density);
    }

    private static GradientDrawable round(int color, int radiusDp, Context c) {
        GradientDrawable g = new GradientDrawable();
        g.setColor(color);
        g.setCornerRadius(dp(c, radiusDp));
        return g;
    }

    private static TextView text(Context c, String s, int sp, int color, boolean bold) {
        TextView t = new TextView(c);
        t.setText(s);
        t.setTextSize(sp);
        t.setTextColor(color);
        if (bold) t.setTypeface(Typeface.DEFAULT_BOLD);
        return t;
    }

    private static void showDialog(final Activity act, String name, String notes, final String apk,
                                   final SharedPreferences prefs, final boolean forced,
                                   int daysLeft, int daysOld) {
        if (act.isFinishing()) return;

        final Dialog dlg = new Dialog(act);
        dlg.requestWindowFeature(Window.FEATURE_NO_TITLE);
        dlg.setCancelable(!forced);
        dlg.setCanceledOnTouchOutside(false);

        // ----- card -----
        LinearLayout card = new LinearLayout(act);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setBackground(round(Color.WHITE, 22, act));
        card.setClipToOutline(true);

        // gold + navy strip
        LinearLayout tri = new LinearLayout(act);
        int[] cols = {GOLD, NAVY};
        for (int col : cols) {
            View v = new View(act);
            v.setBackgroundColor(col);
            tri.addView(v, new LinearLayout.LayoutParams(0, dp(act, 4), 1f));
        }
        card.addView(tri, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(act, 4)));

        // navy header
        LinearLayout head = new LinearLayout(act);
        head.setOrientation(LinearLayout.VERTICAL);
        head.setGravity(Gravity.CENTER_HORIZONTAL);
        head.setPadding(dp(act, 20), dp(act, 22), dp(act, 20), dp(act, 20));
        GradientDrawable hg = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{NAVY_D, NAVY});
        head.setBackground(hg);

        ImageView logo = new ImageView(act);
        try (InputStream in = act.getAssets().open("icons/icon128.png")) {
            Bitmap bmp = BitmapFactory.decodeStream(in);
            logo.setImageBitmap(bmp);
        } catch (Exception ignored) { }
        GradientDrawable ring = new GradientDrawable();
        ring.setShape(GradientDrawable.OVAL);
        ring.setColor(Color.WHITE);
        ring.setStroke(dp(act, 3), GOLD);
        logo.setBackground(ring);
        logo.setClipToOutline(true);
        logo.setScaleType(ImageView.ScaleType.CENTER_CROP);
        head.addView(logo, new LinearLayout.LayoutParams(dp(act, 64), dp(act, 64)));

        TextView title = text(act, forced ? "Update required" : "Update available", 20, Color.WHITE, true);
        title.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams tlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        tlp.topMargin = dp(act, 12);
        head.addView(title, tlp);

        TextView chip = text(act, "v" + name, 13, NAVY_D, true);
        chip.setPadding(dp(act, 14), dp(act, 4), dp(act, 14), dp(act, 4));
        chip.setBackground(round(GOLD, 14, act));
        LinearLayout.LayoutParams clp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        clp.topMargin = dp(act, 8);
        head.addView(chip, clp);

        TextView installed = text(act, "You have v" + versionName(act), 12, 0xD9FFFFFF, false);
        LinearLayout.LayoutParams ilp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        ilp.topMargin = dp(act, 8);
        head.addView(installed, ilp);
        card.addView(head, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        // body
        LinearLayout body = new LinearLayout(act);
        body.setOrientation(LinearLayout.VERTICAL);
        body.setPadding(dp(act, 22), dp(act, 18), dp(act, 22), dp(act, 14));

        body.addView(text(act, "WHAT'S NEW", 11, NAVY, true));

        String shownNotes = (notes == null || notes.trim().isEmpty()) ? "Improvements and fixes." : notes.trim();
        TextView nt = text(act, shownNotes, 14, INK, false);
        nt.setLineSpacing(0f, 1.15f);
        ScrollView sv = new ScrollView(act);
        sv.addView(nt);
        LinearLayout.LayoutParams slp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                shownNotes.length() > 160 ? dp(act, 130) : ViewGroup.LayoutParams.WRAP_CONTENT);
        slp.topMargin = dp(act, 6);
        body.addView(sv, slp);

        // status note
        TextView note = new TextView(act);
        note.setTextSize(12);
        note.setPadding(dp(act, 12), dp(act, 9), dp(act, 12), dp(act, 9));
        if (forced) {
            note.setText("This update has been available for " + daysOld
                    + (daysOld == 1 ? " day" : " days") + ". Please install it to keep using the app.");
            note.setTextColor(0xFFB3261E);
            note.setBackground(round(0xFFFDECEC, 10, act));
        } else {
            note.setText("You can postpone this for now. It becomes required in "
                    + daysLeft + (daysLeft == 1 ? " day." : " days."));
            note.setTextColor(NAVY);
            note.setBackground(round(TINT, 10, act));
        }
        LinearLayout.LayoutParams nlp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        nlp.topMargin = dp(act, 14);
        body.addView(note, nlp);

        // buttons
        TextView update = text(act, "Update now", 15, NAVY_D, true);
        update.setGravity(Gravity.CENTER);
        update.setBackground(round(GOLD, 14, act));
        update.setOnClickListener(v -> {
            if (!forced) dlg.dismiss();
            download(act, apk);
        });
        LinearLayout.LayoutParams ulp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, dp(act, 50));
        ulp.topMargin = dp(act, 16);
        body.addView(update, ulp);

        if (!forced) {
            TextView later = text(act, "Remind me later", 14, NAVY, true);
            later.setGravity(Gravity.CENTER);
            later.setOnClickListener(v -> {
                prefs.edit().putLong("updateSnooze", System.currentTimeMillis() + SNOOZE_MS).apply();
                dlg.dismiss();
            });
            LinearLayout.LayoutParams llp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, dp(act, 44));
            llp.topMargin = dp(act, 4);
            body.addView(later, llp);
        }

        TextView foot = text(act, "Android will ask you to confirm the install.", 11, MUTED, false);
        foot.setGravity(Gravity.CENTER);
        LinearLayout.LayoutParams flp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        flp.topMargin = dp(act, 6);
        body.addView(foot, flp);

        card.addView(body, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        dlg.setContentView(card);
        Window w = dlg.getWindow();
        if (w != null) {
            w.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            int width = (int) (act.getResources().getDisplayMetrics().widthPixels * 0.9f);
            w.setLayout(width, ViewGroup.LayoutParams.WRAP_CONTENT);
        }
        dlg.show();
    }

    /* ---------------- download + install ---------------- */

    private static void download(final Activity act, final String apk) {
        if (!act.getPackageManager().canRequestPackageInstalls()) {
            toast(act, "Allow \"Install unknown apps\" for this app, then tap Update again.");
            Intent i = new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES,
                    Uri.parse("package:" + act.getPackageName()));
            act.startActivity(i);
            return;
        }
        final TextView tv = new TextView(act);
        tv.setPadding(48, 32, 48, 16);
        tv.setText("Downloading... 0%");
        final AlertDialog dlg = new AlertDialog.Builder(act)
                .setTitle("Updating").setView(tv).setCancelable(false).create();
        dlg.show();

        new Thread(() -> {
            try {
                File dir = new File(act.getCacheDir(), "updates");
                dir.mkdirs();
                final File f = new File(dir, "update.apk");
                HttpURLConnection c = open(apk);
                if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
                int total = c.getContentLength();
                try (InputStream in = c.getInputStream(); FileOutputStream out = new FileOutputStream(f)) {
                    byte[] buf = new byte[32768];
                    int n;
                    long got = 0;
                    int last = -1;
                    while ((n = in.read(buf)) > 0) {
                        out.write(buf, 0, n);
                        got += n;
                        if (total > 0) {
                            final int p = (int) (got * 100 / total);
                            if (p != last) {
                                last = p;
                                act.runOnUiThread(() -> tv.setText("Downloading... " + p + "%"));
                            }
                        }
                    }
                }
                act.runOnUiThread(() -> { dlg.dismiss(); install(act, f); });
            } catch (Exception e) {
                final String m = String.valueOf(e.getMessage());
                act.runOnUiThread(() -> {
                    dlg.dismiss();
                    Toast.makeText(act, "Download failed: " + m, Toast.LENGTH_LONG).show();
                });
            }
        }).start();
    }

    private static void install(Activity act, File f) {
        try {
            Uri uri = FileProvider.getUriForFile(act, act.getPackageName() + ".fileprovider", f);
            Intent i = new Intent(Intent.ACTION_VIEW);
            i.setDataAndType(uri, "application/vnd.android.package-archive");
            i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
            act.startActivity(i);
        } catch (Exception e) {
            Toast.makeText(act, "Could not open installer: " + e.getMessage(), Toast.LENGTH_LONG).show();
        }
    }

    private static HttpURLConnection open(String u) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
        c.setConnectTimeout(10000);
        c.setReadTimeout(20000);
        c.setInstanceFollowRedirects(true);
        c.setRequestProperty("User-Agent", "GATAutoLogin");
        return c;
    }

    private static String httpText(String u) throws Exception {
        HttpURLConnection c = open(u);
        if (c.getResponseCode() != 200) throw new Exception("HTTP " + c.getResponseCode());
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[4096];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), "UTF-8");
        }
    }

    private static void toast(final Activity act, final String m) {
        act.runOnUiThread(() -> Toast.makeText(act, m, Toast.LENGTH_LONG).show());
    }
}
