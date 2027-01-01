package fi.roadtrippy.car;

import android.graphics.Canvas;
import android.graphics.Rect;
import android.view.Surface;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;
import androidx.car.app.AppManager;
import androidx.car.app.CarContext;
import androidx.car.app.Screen;
import androidx.car.app.SurfaceCallback;
import androidx.car.app.SurfaceContainer;
import androidx.car.app.model.Action;
import androidx.car.app.model.Header;
import androidx.car.app.model.Pane;
import androidx.car.app.model.PaneTemplate;
import androidx.car.app.model.Row;
import androidx.car.app.model.Template;
import androidx.car.app.navigation.model.MapWithContentTemplate;

/** The one screen: the road in its colours, and the next trouble ahead. */
final class RoadScreen extends Screen implements SurfaceCallback {
    private final RoadMap map;
    @Nullable private Surface surface;
    private final Rect visible = new Rect();

    RoadScreen(@NonNull CarContext car) {
        super(car);
        map = new RoadMap(car);
        if (drawsMap()) car.getCarService(AppManager.class).setSurfaceCallback(this);
    }

    /** Cars with an older Android Auto get the words without the map. */
    private boolean drawsMap() { return getCarContext().getCarAppApiLevel() >= 7; }

    @NonNull @Override public Template onGetTemplate() {
        CarContext c = getCarContext();
        Pane pane = new Pane.Builder()
            .addRow(new Row.Builder().setTitle(c.getString(R.string.next)).addText(c.getString(R.string.where)).build())
            .addRow(new Row.Builder().setTitle(c.getString(R.string.trip)).addText(c.getString(R.string.via)).build())
            .build();
        PaneTemplate words = new PaneTemplate.Builder(pane)
            .setHeader(new Header.Builder().setTitle(c.getString(R.string.title)).setStartHeaderAction(Action.APP_ICON).build())
            .build();
        return drawsMap() ? new MapWithContentTemplate.Builder().setContentTemplate(words).build() : words;
    }

    @Override public void onSurfaceAvailable(@NonNull SurfaceContainer s) { surface = s.getSurface(); draw(); }
    @Override public void onSurfaceDestroyed(@NonNull SurfaceContainer s) { surface = null; }
    @Override public void onVisibleAreaChanged(@NonNull Rect area) { visible.set(area); draw(); }

    void draw() {
        if (surface == null || !surface.isValid()) return;
        Canvas canvas = surface.lockCanvas(null);
        try { map.draw(canvas, visible, getCarContext().isDarkMode()); } finally { surface.unlockCanvasAndPost(canvas); }
    }
}
