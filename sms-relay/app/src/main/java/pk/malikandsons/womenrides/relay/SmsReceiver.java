package pk.malikandsons.womenrides.relay;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.provider.Telephony;
import android.telephony.SmsMessage;

import java.util.LinkedHashMap;
import java.util.Map;

/** Every incoming SMS passes here; only EasyPaisa ones are kept and sent. Others are ignored. */
public class SmsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Telephony.Sms.Intents.SMS_RECEIVED_ACTION.equals(intent.getAction())) return;
        SmsMessage[] parts = Telephony.Sms.Intents.getMessagesFromIntent(intent);
        if (parts == null) return;
        // Long SMS arrive in parts: join them per sender.
        Map<String, StringBuilder> bySender = new LinkedHashMap<>();
        for (SmsMessage m : parts) {
            String from = m.getDisplayOriginatingAddress();
            bySender.computeIfAbsent(from == null ? "" : from, k -> new StringBuilder()).append(m.getMessageBody());
        }
        boolean any = false;
        for (Map.Entry<String, StringBuilder> e : bySender.entrySet()) {
            String body = e.getValue().toString();
            if (Relay.isEasypaisa(e.getKey(), body)) { Relay.enqueue(context, e.getKey(), body); any = true; }
        }
        if (!any) return;
        final PendingResult done = goAsync();
        final Context app = context.getApplicationContext();
        new Thread(() -> {
            try { Relay.flush(app); } finally { done.finish(); }
        }).start();
    }
}
