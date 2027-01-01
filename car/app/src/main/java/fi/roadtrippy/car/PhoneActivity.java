package fi.roadtrippy.car;

import android.app.Activity;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.TextView;

/** On the phone there is nothing to see yet, only where to look. */
public final class PhoneActivity extends Activity {
    @Override protected void onCreate(Bundle state) {
        super.onCreate(state);
        TextView text = new TextView(this);
        int pad = (int) (28 * getResources().getDisplayMetrics().density);
        text.setPadding(pad, pad, pad, pad); text.setTextSize(20); text.setGravity(Gravity.CENTER); text.setText(R.string.phone);
        setContentView(text);
    }
}
