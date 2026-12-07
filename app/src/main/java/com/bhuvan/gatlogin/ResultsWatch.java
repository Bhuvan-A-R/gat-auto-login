package com.bhuvan.gatlogin;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.TreeSet;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** Looks at the public list of published results on the E-Results home page (no login, no captcha). */
final class ResultsWatch {
    private static final String HOME = "https://eresultsglobal.contineo.in/";

    private ResultsWatch() {
    }

    private static String http(String u) throws Exception {
        HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
        c.setConnectTimeout(15000);
        c.setReadTimeout(20000);
        c.setRequestProperty("User-Agent", "Mozilla/5.0 (Linux; Android 13) AppleWebKit/537.36 Chrome/120 Mobile Safari/537.36");
        try (InputStream in = c.getInputStream()) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n, total = 0;
            while ((n = in.read(buf)) > 0 && total < 3000000) {
                out.write(buf, 0, n);
                total += n;
            }
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        } finally {
            c.disconnect();
        }
    }

    private static String clean(String s) {
        return s.replaceAll("<[^>]+>", " ").replace("&amp;", "&").replace("&nbsp;", " ")
                .replaceAll("\\s+", " ").trim().replaceAll("\\.+$", "").trim();
    }

    /** Every line of "The following results are now available". */
    static List<String> fetchEntries() throws Exception {
        String html = http(HOME);
        int a = html.indexOf("uk-list-decimal");
        String seg = a >= 0 ? html.substring(a) : html;
        int b = seg.indexOf("</ol>");
        if (b > 0) seg = seg.substring(0, b);
        List<String> out = new ArrayList<>();
        Matcher m = Pattern.compile("<li[^>]*>(.*?)</li>", Pattern.DOTALL | Pattern.CASE_INSENSITIVE).matcher(seg);
        while (m.find()) {
            String t = clean(m.group(1));
            if (t.length() > 10 && t.toLowerCase(Locale.ROOT).contains("published on")) out.add(t);
        }
        return out;
    }

    /** "Artificial Intelligence and Machine learning Semester VII" style names, for the settings picker. */
    static List<String> programs() throws Exception {
        Set<String> set = new TreeSet<>();
        Pattern p = Pattern.compile("(?i)results? of (.+?) published on");
        for (String e : fetchEntries()) {
            Matcher m = p.matcher(e);
            if (m.find()) set.add(m.group(1).trim());
        }
        return new ArrayList<>(set);
    }

    static void run(Context c) throws Exception {
        List<String> entries = fetchEntries();
        if (entries.isEmpty()) return;
        SharedPreferences p = c.getSharedPreferences("gat", Context.MODE_PRIVATE);
        String raw = p.getString("seenResults", null);
        Set<String> seen = new LinkedHashSet<>();
        if (raw != null) {
            JSONArray a = new JSONArray(raw);
            for (int i = 0; i < a.length(); i++) seen.add(a.getString(i));
        }
        List<String> fresh = new ArrayList<>();
        if (raw != null) for (String e : entries) if (!seen.contains(e)) fresh.add(e);

        // remember everything we have now seen (newest first, capped)
        Set<String> all = new LinkedHashSet<>(entries);
        all.addAll(seen);
        JSONArray save = new JSONArray();
        int n = 0;
        for (String s : all) {
            if (n++ >= 500) break;
            save.put(s);
        }
        p.edit().putString("seenResults", save.toString()).apply();

        if (fresh.isEmpty() || !Store.flag(c, "notifyResults", true)) return;
        JSONArray watch = Store.read(c).optJSONArray("watchResults");
        if (watch == null || watch.length() == 0) return;
        List<String> hits = new ArrayList<>();
        for (String e : fresh) {
            String low = e.toLowerCase(Locale.ROOT);
            for (int i = 0; i < watch.length(); i++) {
                if (low.contains(watch.getString(i).toLowerCase(Locale.ROOT))) {
                    hits.add(e);
                    break;
                }
            }
        }
        if (hits.isEmpty()) return;
        StringBuilder sb = new StringBuilder();
        for (String h : hits) sb.append(sb.length() == 0 ? "" : "\n").append(h);
        Notifier.post(c, Notifier.CH_RESULTS, 2000 + Math.abs(sb.toString().hashCode() % 5000),
                hits.size() == 1 ? "Result published" : hits.size() + " results published", sb.toString(), "eresults");
    }
}
