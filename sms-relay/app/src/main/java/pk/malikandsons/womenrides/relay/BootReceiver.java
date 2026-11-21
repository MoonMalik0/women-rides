package pk.malikandsons.womenrides.relay;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** After the phone restarts, start sending again if it was switched on. */
public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent i) {
        if (Intent.ACTION_BOOT_COMPLETED.equals(i.getAction()) && c.getSharedPreferences("relay", Context.MODE_PRIVATE).getBoolean("sender", false)) {
            OutboxService.start(c);
        }
    }
}
