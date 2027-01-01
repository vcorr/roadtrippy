package fi.roadtrippy.car;

import android.content.Intent;
import android.content.pm.ApplicationInfo;
import android.content.res.Configuration;
import androidx.annotation.NonNull;
import androidx.car.app.CarAppService;
import androidx.car.app.Screen;
import androidx.car.app.Session;
import androidx.car.app.validation.HostValidator;

/** What Android Auto starts when the app is opened on the car's screen. */
public final class RoadService extends CarAppService {
    @NonNull @Override public HostValidator createHostValidator() {
        if ((getApplicationInfo().flags & ApplicationInfo.FLAG_DEBUGGABLE) != 0) return HostValidator.ALLOW_ALL_HOSTS_VALIDATOR;
        return new HostValidator.Builder(getApplicationContext()).addAllowedHosts(androidx.car.app.R.array.hosts_allowlist_sample).build();
    }

    @NonNull @Override public Session onCreateSession() {
        return new Session() {
            private RoadScreen screen;
            @NonNull @Override public Screen onCreateScreen(@NonNull Intent intent) { return screen = new RoadScreen(getCarContext()); }
            @Override public void onCarConfigurationChanged(@NonNull Configuration c) { if (screen != null) screen.draw(); }
        };
    }
}
