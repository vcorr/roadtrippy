package fi.roadtrippy.car;

import android.content.Context;
import android.graphics.Canvas;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.Rect;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import org.json.JSONArray;
import org.json.JSONException;
import org.json.JSONObject;

/** Draws the country, its lakes and the road, in the same colours as the web app. */
final class RoadMap {
    private static final int[] LIGHT = {0xFF1F9D55, 0xFFE2A400, 0xFFE0610F, 0xFFB3122A};
    private static final int[] DARK = {0xFF58D0A4, 0xFFFADB5A, 0xFFF47A2A, 0xFFE0245A};
    private static final double SQUASH = Math.cos(Math.toRadians(63)); // a degree east is this much of a degree north

    private final JSONObject data;
    private final float density;
    private double scale, midX, midY; // pixels per degree north, and the road's middle
    private float cx, cy;

    RoadMap(Context context) {
        density = context.getResources().getDisplayMetrics().density;
        try (InputStream in = context.getAssets().open("sample.json")) {
            data = new JSONObject(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException | JSONException e) { throw new IllegalStateException(e); }
    }

    /** @param visible the part of the picture that no panel covers; empty means all of it */
    void draw(Canvas canvas, Rect visible, boolean dark) {
        try { paint(canvas, visible.isEmpty() ? new Rect(0, 0, canvas.getWidth(), canvas.getHeight()) : visible, dark); }
        catch (JSONException e) { throw new IllegalStateException(e); }
    }

    private void paint(Canvas canvas, Rect area, boolean dark) throws JSONException {
        JSONArray parts = data.getJSONArray("parts");
        fit(parts, area);
        canvas.drawColor(dark ? 0xFF0A1420 : 0xFFB9D3E6);
        fill(canvas, data.getJSONArray("land"), dark ? 0xFF152230 : 0xFFE6E7E1);
        fill(canvas, data.getJSONArray("finland"), dark ? 0xFF1F2F40 : 0xFFF7F6F1);
        fill(canvas, data.getJSONArray("lakes"), dark ? 0xFF0A1420 : 0xFFB9D3E6);

        Paint road = new Paint(Paint.ANTI_ALIAS_FLAG);
        road.setStyle(Paint.Style.STROKE); road.setStrokeCap(Paint.Cap.ROUND); road.setStrokeJoin(Paint.Join.ROUND);
        int back = dark ? 0xFF101B28 : 0xFFFFFFFF;
        road.setColor(back); road.setStrokeWidth(11 * density);
        for (int i = 0; i < parts.length(); i++) canvas.drawPath(path(parts.getJSONObject(i).getJSONArray("line")), road);
        road.setStrokeWidth(7 * density);
        for (int level = 0; level < 4; level++) { // the worst last, so that it is never hidden
            road.setColor((dark ? DARK : LIGHT)[level]);
            for (int i = 0; i < parts.length(); i++) {
                JSONObject p = parts.getJSONObject(i);
                if (p.getInt("level") == level) canvas.drawPath(path(p.getJSONArray("line")), road);
            }
        }
        towns(canvas, area, dark ? 0xFFEEF3F8 : 0xFF101820, back);
    }

    private void towns(Canvas canvas, Rect area, int ink, int back) throws JSONException {
        Paint text = new Paint(Paint.ANTI_ALIAS_FLAG);
        text.setTextSize(18 * density); text.setFakeBoldText(true); text.setStrokeJoin(Paint.Join.ROUND);
        Paint dot = new Paint(Paint.ANTI_ALIAS_FLAG);
        JSONArray towns = data.getJSONArray("towns");
        for (int i = 0; i < towns.length(); i++) {
            JSONObject t = towns.getJSONObject(i);
            float x = x(t.getDouble("lon")), y = y(t.getDouble("lat"));
            dot.setColor(ink); canvas.drawCircle(x, y, 6 * density, dot);
            dot.setColor(back); canvas.drawCircle(x, y, 3 * density, dot);
            String name = t.getString("name");
            float gap = 13 * density, wide = text.measureText(name);
            float left = x + gap + wide > area.right ? x - gap - wide : x + gap;
            text.setStyle(Paint.Style.STROKE); text.setStrokeWidth(4 * density); text.setColor(back);
            canvas.drawText(name, left, y + 6 * density, text);
            text.setStyle(Paint.Style.FILL); text.setColor(ink);
            canvas.drawText(name, left, y + 6 * density, text);
        }
    }

    /** Fits the whole road into the area, with a margin. */
    private void fit(JSONArray parts, Rect area) throws JSONException {
        double n = -90, s = 90, e = -180, w = 180;
        for (int i = 0; i < parts.length(); i++) {
            JSONArray line = parts.getJSONObject(i).getJSONArray("line");
            for (int k = 0; k < line.length(); k++) {
                double lat = line.getJSONArray(k).getDouble(0), lon = line.getJSONArray(k).getDouble(1);
                n = Math.max(n, lat); s = Math.min(s, lat); e = Math.max(e, lon); w = Math.min(w, lon);
            }
        }
        float margin = 28 * density;
        scale = Math.min(Math.max(1, area.height() - 2 * margin) / (n - s), Math.max(1, area.width() - 2 * margin) / ((e - w) * SQUASH));
        midX = (e + w) / 2; midY = (n + s) / 2; cx = area.exactCenterX(); cy = area.exactCenterY();
    }

    private float x(double lon) { return (float) (cx + (lon - midX) * SQUASH * scale); }
    private float y(double lat) { return (float) (cy - (lat - midY) * scale); }

    private Path path(JSONArray line) throws JSONException {
        Path p = new Path();
        for (int k = 0; k < line.length(); k++) {
            float y = y(line.getJSONArray(k).getDouble(0)), x = x(line.getJSONArray(k).getDouble(1));
            if (k == 0) p.moveTo(x, y); else p.lineTo(x, y);
        }
        return p;
    }

    private void fill(Canvas canvas, JSONArray shapes, int colour) throws JSONException {
        Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG); paint.setColor(colour);
        for (int i = 0; i < shapes.length(); i++) canvas.drawPath(path(shapes.getJSONArray(i)), paint);
    }
}
