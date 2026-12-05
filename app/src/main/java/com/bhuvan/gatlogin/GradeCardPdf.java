package com.bhuvan.gatlogin;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Rect;
import android.graphics.Typeface;
import android.graphics.pdf.PdfDocument;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/** Draws a "Provisional Grade Card" PDF (same layout as the university sample) from the parsed result. */
final class GradeCardPdf {

    private static final int W = 595, H = 842, M = 36;

    private GradeCardPdf() {
    }

    static int gradePoint(String grade) {
        if (grade == null) return 0;
        switch (grade.trim().toUpperCase(Locale.ROOT)) {
            case "O": return 10;
            case "A+": return 9;
            case "A": return 8;
            case "B+": return 7;
            case "B": return 6;
            case "C": return 5;
            case "P": return 4;
            default: return 0;
        }
    }

    private static String two(String v) {
        try {
            return String.format(Locale.US, "%.2f", Double.parseDouble(v));
        } catch (Exception e) {
            return v == null ? "" : v;
        }
    }

    private static String whole(String v) {
        try {
            double d = Double.parseDouble(v);
            return d == Math.rint(d) ? String.valueOf((long) d) : String.format(Locale.US, "%.2f", d);
        } catch (Exception e) {
            return v == null ? "" : v;
        }
    }

    private static Paint paint(float size, boolean bold) {
        Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);
        p.setColor(Color.BLACK);
        p.setTextSize(size);
        p.setTypeface(bold ? Typeface.DEFAULT_BOLD : Typeface.DEFAULT);
        return p;
    }

    private static void centered(Canvas c, String t, float cx, float baseline, Paint p) {
        c.drawText(t, cx - p.measureText(t) / 2f, baseline, p);
    }

    private static String fit(String t, float width, Paint p) {
        if (t == null) return "";
        if (p.measureText(t) <= width) return t;
        int n = p.breakText(t, true, width - p.measureText("..."), null);
        return t.substring(0, Math.max(0, n)) + "...";
    }

    private static int wrap(Canvas c, String text, float x, float y, float width, Paint p, float lead) {
        String[] words = text.split(" ");
        StringBuilder line = new StringBuilder();
        int lines = 0;
        for (String w : words) {
            String test = line.length() == 0 ? w : line + " " + w;
            if (p.measureText(test) > width && line.length() > 0) {
                c.drawText(line.toString(), x, y + lines * lead, p);
                lines++;
                line = new StringBuilder(w);
            } else {
                line = new StringBuilder(test);
            }
        }
        if (line.length() > 0) {
            c.drawText(line.toString(), x, y + lines * lead, p);
            lines++;
        }
        return lines;
    }

    static byte[] build(Context ctx, JSONObject d) throws Exception {
        JSONObject stu = d.optJSONObject("student");
        if (stu == null) stu = new JSONObject();
        JSONObject sum = d.optJSONObject("summary");
        if (sum == null) sum = new JSONObject();
        JSONArray courses = d.optJSONArray("courses");
        if (courses == null) courses = new JSONArray();

        PdfDocument doc = new PdfDocument();
        PdfDocument.Page page = doc.startPage(new PdfDocument.PageInfo.Builder(W, H, 1).create());
        Canvas c = page.getCanvas();
        c.drawColor(Color.WHITE);

        Paint bold = paint(9, true), norm = paint(9, false);
        Paint line = new Paint();
        line.setColor(Color.BLACK);
        line.setStyle(Paint.Style.STROKE);
        line.setStrokeWidth(0.7f);

        // ---- header: logo, title ----
        try (InputStream in = ctx.getAssets().open("logo.png")) {
            Bitmap bmp = BitmapFactory.decodeStream(in);
            if (bmp != null) {
                int lh = 62, lw = Math.round(bmp.getWidth() * (lh / (float) bmp.getHeight()));
                c.drawBitmap(bmp, null, new Rect(M, 26, M + lw, 26 + lh), new Paint(Paint.FILTER_BITMAP_FLAG));
            }
        } catch (Exception ignored) {
        }
        Paint title = paint(16, true);
        centered(c, "GLOBAL ACADEMY OF TECHNOLOGY", W / 2f + 20, 52, title);
        c.drawLine(M + 110, 66, W - M, 66, line);
        String exam = d.optString("title", "").trim();
        Paint sub = paint(12, true);
        centered(c, "Provisional Grade Card " + exam + (exam.isEmpty() ? "" : " ") + "Examination", W / 2f + 20, 88, sub);

        // ---- student info ----
        float y = 128;
        String branch = stu.optString("branch", "");
        String degree = stu.optString("degree", "");
        c.drawText("USN", M, y, bold);
        c.drawText(": " + stu.optString("usn", ""), M + 70, y, norm);
        c.drawText("Semester", 330, y, bold);
        c.drawText(": " + stu.optString("semester", ""), 440, y, norm);
        y += 17;
        c.drawText("NAME", M, y, bold);
        c.drawText(": " + stu.optString("name", ""), M + 70, y, norm);
        y += 17;
        c.drawText("Branch", M, y, bold);
        c.drawText(": " + branch, M + 70, y, norm);
        c.drawText("Program:", 330, y, bold);
        c.drawText(": " + degree, 440, y, norm);
        y += 12;

        // ---- table ----
        float[] cw = {30, 62, 0, 38, 38, 38, 40, 36, 44};
        float fixed = 0;
        for (float v : cw) fixed += v;
        cw[2] = (W - 2 * M) - fixed;
        String[] head = {"S.No", "Course Code", "Course Name", "CIE", "SEE", "Total", "Credits", "Grade", "Grade Point"};
        Paint hp = paint(7.5f, true), cp = paint(7.5f, false);
        float rowH = 17;

        float x = M;
        for (int i = 0; i < head.length; i++) {
            c.drawRect(x, y, x + cw[i], y + rowH, line);
            if (i == 2) c.drawText(head[i], x + 3, y + 11.5f, hp);
            else centered(c, head[i], x + cw[i] / 2f, y + 11.5f, hp);
            x += cw[i];
        }
        y += rowH;

        double totalCredits = 0;
        for (int r = 0; r < courses.length(); r++) {
            JSONObject co = courses.getJSONObject(r);
            String grade = co.optString("grade", "");
            String credits = co.optString("reg", co.optString("earned", ""));
            try {
                totalCredits += Double.parseDouble(co.optString("earned", credits));
            } catch (Exception ignored) {
            }
            String[] cells = {String.valueOf(r + 1), co.optString("code", ""), co.optString("name", ""),
                    two(co.optString("cie", "")), two(co.optString("see", "")), whole(co.optString("total", "")),
                    two(credits), grade, two(String.valueOf(gradePoint(grade)))};
            x = M;
            for (int i = 0; i < cells.length; i++) {
                c.drawRect(x, y, x + cw[i], y + rowH, line);
                if (i == 2) c.drawText(fit(cells[i], cw[i] - 6, cp), x + 3, y + 11.5f, cp);
                else centered(c, cells[i], x + cw[i] / 2f, y + 11.5f, cp);
                x += cw[i];
            }
            y += rowH;
        }

        // ---- totals ----
        String tc = sum.optString("creditsEarned", "");
        if (tc.isEmpty()) tc = whole(String.valueOf(totalCredits));
        float bx = M + cw[0] + cw[1] + cw[2] + cw[3] + cw[4] + cw[5] - 30;
        String[][] tot = {{"Total", whole(tc)}, {"SGPA", sum.optString("sgpa", "")}, {"CGPA", sum.optString("cgpa", "")}};
        y += 4;
        for (String[] t : tot) {
            Paint lp = paint(8, true);
            c.drawText(t[0], bx - lp.measureText(t[0]) - 8 + 30, y + 13, lp);
            float vx = bx + 30;
            c.drawRect(vx, y, vx + cw[6], y + 20, line);
            centered(c, t[1], vx + cw[6] / 2f, y + 13.5f, lp);
            y += 20;
        }

        // ---- date / signature ----
        y += 26;
        c.drawText("Date: " + new SimpleDateFormat("MMM dd, yyyy", Locale.US).format(new Date()), M, y, bold);
        c.drawText("Controller of Examinations", 400, y, bold);

        // ---- note ----
        y += 36;
        Paint np = paint(8, false);
        Paint nb = paint(8, true);
        c.drawText("Note:", M, y, nb);
        float nx = M + 28, nw = W - M - nx;
        String n1 = "The results published on this web site are provisional and are provided for immediate information to the examinees. "
                + "These results may not be used as official confirmation of your achievement.";
        String n2 = "While all efforts have been made to make the information available on this website as authentic as possible, "
                + "GLOBAL ACADEMY OF TECHNOLOGY or any of their staff will not be responsible for any loss caused by shortcoming, "
                + "defect or inaccuracy in the information provided on this website. Please contact the Examination Department "
                + "for the final official results.";
        int l1 = wrap(c, n1, nx, y, nw, np, 12);
        y += l1 * 12 + 4;
        wrap(c, n2, nx, y, nw, np, 12);

        doc.finishPage(page);
        ByteArrayOutputStream out = new ByteArrayOutputStream();
        doc.writeTo(out);
        doc.close();
        return out.toByteArray();
    }
}
