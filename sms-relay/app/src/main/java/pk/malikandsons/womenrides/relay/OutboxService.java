package pk.malikandsons.womenrides.relay;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

/**
 * Runs while this phone is the Nisa SMS sender: every 15 seconds it asks the server for
 * messages (trusted-contact alerts, SOS, sign-up codes) and sends them from this SIM.
 * A notification stays visible so Android keeps it running.
 */
public class OutboxService extends Service {
    private static final String CHANNEL = "sender";
    private static final long EVERY_MS = 15_000;
    private volatile boolean running;
    private Thread loop;

    static void start(Context c) {
        Intent i = new Intent(c, OutboxService.class);
        if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(i); else c.startService(i);
    }

    static void stop(Context c) { c.stopService(new Intent(c, OutboxService.class)); }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        NotificationManager nm = getSystemService(NotificationManager.class);
        if (Build.VERSION.SDK_INT >= 26 && nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(new NotificationChannel(CHANNEL, "SMS sender", NotificationManager.IMPORTANCE_LOW));
        }
        PendingIntent open = PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
        Notification.Builder b = Build.VERSION.SDK_INT >= 26 ? new Notification.Builder(this, CHANNEL) : new Notification.Builder(this);
        Notification n = b.setContentTitle("Nisa is sending safety SMS from this phone")
            .setContentText("Keep this phone on, with internet and SMS credit.")
            .setSmallIcon(android.R.drawable.ic_dialog_email)
            .setContentIntent(open)
            .setOngoing(true)
            .build();
        if (Build.VERSION.SDK_INT >= 34) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE);
        else startForeground(1, n);
        getSharedPreferences("relay", MODE_PRIVATE).edit().putBoolean("sender", true).apply();
        if (!running) {
            running = true;
            loop = new Thread(() -> {
                while (running) {
                    Relay.sendOutbox(getApplicationContext());
                    try { Thread.sleep(EVERY_MS); } catch (InterruptedException e) { return; }
                }
            });
            loop.start();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        running = false;
        if (loop != null) loop.interrupt();
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) { return null; }
}
