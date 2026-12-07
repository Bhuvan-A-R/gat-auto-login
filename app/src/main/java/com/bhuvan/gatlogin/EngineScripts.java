package com.bhuvan.gatlogin;

import android.content.Context;

import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;

/** Builds the script that runs inside the hidden browser (used by the app and by the background check). */
final class EngineScripts {
    private static String shim, defaults, parsers, content, engine;

    private EngineScripts() {
    }

    private static String read(Context c, String name) throws Exception {
        try (InputStream in = c.getAssets().open(name)) {
            ByteArrayOutputStream out = new ByteArrayOutputStream();
            byte[] buf = new byte[16384];
            int n;
            while ((n = in.read(buf)) > 0) out.write(buf, 0, n);
            return new String(out.toByteArray(), StandardCharsets.UTF_8);
        }
    }

    static synchronized String bundle(Context c, String host) throws Exception {
        if (shim == null) {
            shim = read(c, "page-shim.js");
            defaults = read(c, "defaults.js");
            parsers = read(c, "parsers.js");
            content = read(c, "content.js");
            engine = read(c, "engine.js");
        }
        JSONObject all = Store.read(c);
        JSONObject o = new JSONObject();
        String[] keys = {"usn", "dob", "autoStudent", "autoParent", "autoEresults", "feedbackChoice"};
        for (String k : keys) if (all.has(k)) o.put(k, all.get(k));
        o.put("autoParent", true);                   // the Parent screen always needs to sign in
        String store = o.toString().replace("\u2028", "\\u2028").replace("\u2029", "\\u2029");
        String s = shim.replace("__VER__", Updater.versionName(c)).replace("__STORE__", store);
        return "(function(){if(window.__gatLoaded)return;window.__gatLoaded=true;window.__gatEngine=true;\n"
                + s + "\n" + defaults + "\n" + parsers + "\n" + content + "\n" + engine + "\n})();";
    }
}
