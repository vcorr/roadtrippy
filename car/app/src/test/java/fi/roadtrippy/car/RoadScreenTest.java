package fi.roadtrippy.car;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.Rect;
import androidx.car.app.model.PaneTemplate;
import androidx.car.app.navigation.model.MapWithContentTemplate;
import androidx.car.app.testing.TestCarContext;
import java.io.File;
import java.io.FileOutputStream;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.RuntimeEnvironment;
import org.robolectric.annotation.Config;
import org.robolectric.annotation.GraphicsMode;

@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34, qualifiers = "mdpi")
@GraphicsMode(GraphicsMode.Mode.NATIVE)
public class RoadScreenTest {
    private final Context app = RuntimeEnvironment.getApplication();

    @Test public void showsTheMapWhereTheCarCanDrawOne() {
        TestCarContext car = TestCarContext.createCarContext(app);
        car.updateHandshakeInfo(new androidx.car.app.HandshakeInfo("test", 7));
        assertTrue(new RoadScreen(car).onGetTemplate() instanceof MapWithContentTemplate);
    }

    @Test public void showsWordsAloneInAnOlderCar() {
        TestCarContext car = TestCarContext.createCarContext(app);
        car.updateHandshakeInfo(new androidx.car.app.HandshakeInfo("test", 5));
        assertTrue(new RoadScreen(car).onGetTemplate() instanceof PaneTemplate);
    }

    @Test public void drawsTheRoadInsideTheFreeArea() throws Exception {
        for (boolean dark : new boolean[] {false, true}) {
            Bitmap picture = Bitmap.createBitmap(1024, 600, Bitmap.Config.ARGB_8888);
            Rect free = new Rect(420, 20, 1004, 580);
            new RoadMap(app).draw(new Canvas(picture), free, dark);
            int orange = dark ? 0xFFF47A2A : 0xFFE0610F, inside = 0, outside = 0;
            for (int x = 0; x < 1024; x++) for (int y = 0; y < 600; y++)
                if (picture.getPixel(x, y) == orange) { if (free.contains(x, y)) inside++; else outside++; }
            assertTrue("poor road is drawn", inside > 100);
            assertEquals(0, outside);
            File out = new File("build/picture-" + (dark ? "dark" : "light") + ".png");
            try (FileOutputStream f = new FileOutputStream(out)) { picture.compress(Bitmap.CompressFormat.PNG, 100, f); }
        }
    }
}
