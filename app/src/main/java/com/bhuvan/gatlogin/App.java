package com.bhuvan.gatlogin;

import android.app.Application;
import android.os.Build;

import java.io.PrintWriter;
import java.io.StringWriter;

/** Remembers the last crash so the app can show it on the next start. */
public class App extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        final Thread.UncaughtExceptionHandler prev = Thread.getDefaultUncaughtExceptionHandler();
        Thread.setDefaultUncaughtExceptionHandler((t, e) -> {
            try {
                StringWriter sw = new StringWriter();
                e.printStackTrace(new PrintWriter(sw));
                String s = "GAT Auto Login v" + Updater.versionName(this) + "\n" + Build.MODEL + ", Android " + Build.VERSION.RELEASE
                        + "\nThread: " + t.getName() + "\n\n" + sw;
                if (s.length() > 6000) s = s.substring(0, 6000);
                getSharedPreferences("gat", MODE_PRIVATE).edit().putString("crashLog", s).commit();
            } catch (Throwable ignored) {
            }
            if (prev != null) prev.uncaughtException(t, e);
        });
    }
}
