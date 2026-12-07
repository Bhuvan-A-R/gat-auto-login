package com.bhuvan.gatlogin;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Iterator;
import java.util.List;

/** Compares fresh Parent-portal data with the last copy and raises attendance / CIE alerts. */
final class ParentWatch {
    private ParentWatch() {
    }

    private static String fmt(Object o) {
        if (o instanceof Number) {
            double d = ((Number) o).doubleValue();
            return d == Math.rint(d) ? String.valueOf((long) d) : String.valueOf(d);
        }
        return String.valueOf(o);
    }

    private static String join(List<String> l, String sep) {
        StringBuilder sb = new StringBuilder();
        for (String s : l) sb.append(sb.length() == 0 ? "" : sep).append(s);
        return sb.toString();
    }

    static void process(Context c, JSONObject data) {
        try {
            JSONArray cs = data.optJSONArray("courses");
            if (cs == null || cs.length() == 0) return;
            SharedPreferences p = c.getSharedPreferences("gat", Context.MODE_PRIVATE);
            boolean first = !p.contains("parentSnap");          // the very first copy is saved silently
            JSONObject old = first ? new JSONObject() : new JSONObject(p.getString("parentSnap", "{}"));
            JSONObject now = new JSONObject();
            List<String> low = new ArrayList<>();
            List<String> marks = new ArrayList<>();

            for (int i = 0; i < cs.length(); i++) {
                JSONObject co = cs.getJSONObject(i);
                String code = co.optString("code", "");
                if (code.isEmpty()) continue;
                JSONObject o = old.optJSONObject(code);

                JSONObject att = co.optJSONObject("att");
                int pct = att == null ? -1 : att.optInt("pct", -1);
                if (att == null && o != null) pct = o.optInt("pct", -1);       // page failed this time: keep the old value

                JSONObject items = new JSONObject();
                JSONObject cie = co.optJSONObject("cie");
                JSONArray arr = cie == null ? null : cie.optJSONArray("items");
                if (arr != null) {
                    for (int j = 0; j < arr.length(); j++) {
                        JSONObject it = arr.getJSONObject(j);
                        items.put(it.optString("name"), fmt(it.opt("obt")) + "/" + fmt(it.opt("max")));
                    }
                } else if (o != null && o.optJSONObject("items") != null) {
                    items = o.getJSONObject("items");
                }
                now.put(code, new JSONObject().put("pct", pct).put("items", items));

                if (!first && o != null) {
                    if (pct >= 0 && pct < 80 && o.optInt("pct", -1) >= 80) low.add(code + " (" + pct + "%)");
                    JSONObject oi = o.optJSONObject("items");
                    Iterator<String> it = items.keys();
                    while (it.hasNext()) {
                        String name = it.next();
                        String nv = items.getString(name);
                        String ov = oi == null ? "" : oi.optString(name, "");
                        if (!nv.equals(ov)) marks.add(code + ": " + name + " " + nv);
                    }
                }
            }
            p.edit().putString("parentSnap", now.toString()).apply();

            if (!low.isEmpty() && Store.flag(c, "notifyAttendance", true)) {
                Notifier.post(c, Notifier.CH_ATT, 3001, "Attendance dropped below 80%",
                        "Below 80% in " + join(low, ", ") + ". Open the app to see how many classes you need.", "parent");
            }
            if (!marks.isEmpty() && Store.flag(c, "notifyCie", true)) {
                Notifier.post(c, Notifier.CH_CIE, 3002,
                        marks.size() == 1 ? "New CIE marks" : "New CIE marks (" + marks.size() + ")", join(marks, "\n"), "parent");
            }
        } catch (Exception ignored) {
        }
    }
}
