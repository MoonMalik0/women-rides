package pk.malikandsons.womenrides.relay;

import android.Manifest;
import android.app.Activity;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.graphics.Typeface;
import android.os.Bundle;
import android.view.Gravity;
import android.widget.Button;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

/** One screen: is SMS access allowed, is the server reachable, and what was sent last. */
public class MainActivity extends Activity {
    private TextView status;

    @Override
    protected void onCreate(Bundle b) {
        super.onCreate(b);
        int pad = (int) (20 * getResources().getDisplayMetrics().density);
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(pad, pad * 2, pad, pad);
        col.setBackgroundColor(Color.parseColor("#17121f"));

        TextView title = new TextView(this);
        title.setText("Nisa · Helper phone");
        title.setTextSize(22);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setTextColor(Color.WHITE);
        col.addView(title);

        TextView about = new TextView(this);
        about.setText("This phone does two jobs for Nisa:\n\n1. It forwards only EasyPaisa \"money received\" SMS, so Captains' top-ups are added automatically. Other messages are never read or sent.\n\n2. It sends the SMS Nisa asks for from this SIM: trusted-contact trip links, SOS and route-watch alerts, and sign-up codes.\n\nKeep this phone on, charging, with internet and an SMS package.");
        about.setTextColor(Color.parseColor("#cfc6db"));
        about.setTextSize(15);
        about.setPadding(0, pad / 2, 0, pad);
        col.addView(about);

        status = new TextView(this);
        status.setTextColor(Color.WHITE);
        status.setTextSize(16);
        status.setPadding(0, 0, 0, pad);
        col.addView(status);

        col.addView(button("1. Allow SMS access", v -> requestPermissions(android.os.Build.VERSION.SDK_INT >= 33
            ? new String[]{Manifest.permission.RECEIVE_SMS, Manifest.permission.SEND_SMS, Manifest.permission.POST_NOTIFICATIONS}
            : new String[]{Manifest.permission.RECEIVE_SMS, Manifest.permission.SEND_SMS}, 1)));
        col.addView(button("3. Start sending Nisa SMS", v -> {
            if (checkSelfPermission(Manifest.permission.SEND_SMS) != PackageManager.PERMISSION_GRANTED) { status.setText("Tap button 1 first and allow SMS."); return; }
            OutboxService.start(this);
            refresh();
        }));
        col.addView(button("Stop sending", v -> {
            getSharedPreferences("relay", MODE_PRIVATE).edit().putBoolean("sender", false).apply();
            OutboxService.stop(this);
            refresh();
        }));
        col.addView(button("2. Test connection", v -> new Thread(() -> {
            String s = Relay.ping(this);
            runOnUiThread(this::refresh);
        }).start()));
        col.addView(button("Send waiting messages now", v -> new Thread(() -> {
            Relay.flush(this);
            runOnUiThread(this::refresh);
        }).start()));

        ScrollView sv = new ScrollView(this);
        sv.addView(col);
        setContentView(sv);
    }

    private Button button(String text, android.view.View.OnClickListener l) {
        Button btn = new Button(this);
        btn.setText(text);
        btn.setAllCaps(false);
        btn.setTextSize(16);
        btn.setGravity(Gravity.CENTER);
        btn.setOnClickListener(l);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, LinearLayout.LayoutParams.WRAP_CONTENT);
        lp.topMargin = 12;
        btn.setLayoutParams(lp);
        return btn;
    }

    @Override
    protected void onResume() {
        super.onResume();
        refresh();
        new Thread(() -> { Relay.flush(this); runOnUiThread(this::refresh); }).start();
    }

    @Override
    public void onRequestPermissionsResult(int code, String[] perms, int[] results) {
        refresh();
    }

    private void refresh() {
        boolean allowed = checkSelfPermission(Manifest.permission.RECEIVE_SMS) == PackageManager.PERMISSION_GRANTED
            && checkSelfPermission(Manifest.permission.SEND_SMS) == PackageManager.PERMISSION_GRANTED;
        boolean sending = getSharedPreferences("relay", MODE_PRIVATE).getBoolean("sender", false);
        int q = Relay.queued(this);
        status.setText((allowed ? "✓ SMS access allowed" : "✗ SMS access not allowed yet: tap button 1")
            + "\n" + (sending ? "✓ Sending Nisa SMS from this phone" : "✗ Not sending Nisa SMS yet: tap button 3")
            + "\n" + Relay.lastStatus(this)
            + (q > 0 ? "\n" + q + " message(s) waiting to send" : ""));
    }
}
