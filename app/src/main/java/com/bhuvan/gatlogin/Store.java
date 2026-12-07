package com.bhuvan.gatlogin;

import android.content.Context;

import org.json.JSONObject;

/** Read access to the settings the app keeps (same data MainActivity writes). */
final class Store {
    private Store() {
    }

    static JSONObject read(Context c) {
        try {
            return new JSONObject(c.getSharedPreferences("gat", Context.MODE_PRIVATE).getString("store", "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    static boolean flag(Context c, String key, boolean def) {
        return read(c).optBoolean(key, def);
    }
}
