package pk.malikandsons.womenrides.relay;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.Locale;

/** Forwards EasyPaisa SMS to the Nisa server, and sends the SMS the server asks for. */
final class Relay {
    private static final String PREFS = "relay";

    static boolean isEasypaisa(String from, String body) {
        String f = from == null ? "" : from.toLowerCase(Locale.ROOT);
        String b = body == null ? "" : body.toLowerCase(Locale.ROOT);
        return f.contains("easypaisa") || b.contains("easypaisa") || b.contains("easy paisa");
    }

    static synchronized void enqueue(Context c, String from, String body) {
        try {
            SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
            JSONArray q = new JSONArray(p.getString("queue", "[]"));
            JSONObject m = new JSONObject();
            m.put("from", from == null ? "" : from);
            m.put("text", body == null ? "" : body);
            m.put("at", System.currentTimeMillis());
            q.put(m);
            p.edit().putString("queue", q.toString()).apply();
        } catch (Exception ignored) { }
    }

    static synchronized int queued(Context c) {
        try { return new JSONArray(c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("queue", "[]")).length(); }
        catch (Exception e) { return 0; }
    }

    static String lastStatus(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("status", "Nothing sent yet.");
    }

    private static void setStatus(Context c, String s) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("status", s).apply();
    }

    /** Sends everything waiting. Runs on a background thread. */
    static synchronized void flush(Context c) {
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        try {
            JSONArray q = new JSONArray(p.getString("queue", "[]"));
            JSONArray left = new JSONArray();
            int sent = 0;
            for (int i = 0; i < q.length(); i++) {
                JSONObject m = q.getJSONObject(i);
                JSONObject body = new JSONObject();
                body.put("from", m.optString("from"));
                body.put("text", m.optString("text"));
                int code = post("/api/payments/sms", body.toString());
                if (code == 200) sent++; else left.put(m);
            }
            p.edit().putString("queue", left.toString()).apply();
            if (q.length() > 0) setStatus(c, left.length() == 0 ? "Sent " + sent + " EasyPaisa message(s) at " + now() : "Could not send " + left.length() + " message(s). Will try again. " + now());
        } catch (Exception e) {
            setStatus(c, "Could not send: " + e.getMessage() + " (" + now() + ")");
        }
    }

    /** Checks the server and the key. Returns a short message for the screen. */
    static String ping(Context c) {
        try {
            int code = post("/api/payments/ping", "{}");
            String s = code == 200 ? "Connected to Nisa. " + now() : code == 401 ? "The key is wrong. Ask for a new helper app." : "Server answered " + code + ".";
            setStatus(c, s);
            return s;
        } catch (Exception e) {
            String s = "No internet or server not reachable.";
            setStatus(c, s);
            return s;
        }
    }

    /** Asks the server for SMS to send (trusted contacts, SOS, sign-up codes), sends them, reports back. */
    static synchronized int sendOutbox(Context c) {
        try {
            String[] res = request("/api/relay/outbox", "{}");
            if (!"200".equals(res[0])) { setStatus(c, "Server answered " + res[0] + " (" + now() + ")"); return 0; }
            JSONArray list = new JSONObject(res[1]).optJSONArray("messages");
            if (list == null || list.length() == 0) return 0;
            android.telephony.SmsManager sm = android.os.Build.VERSION.SDK_INT >= 31
                ? c.getSystemService(android.telephony.SmsManager.class)
                : android.telephony.SmsManager.getDefault();
            JSONArray done = new JSONArray();
            for (int i = 0; i < list.length(); i++) {
                JSONObject m = list.getJSONObject(i);
                String to = m.optString("phone"), text = m.optString("text");
                if (to.isEmpty() || text.isEmpty()) { done.put(m.optString("id")); continue; }
                try {
                    java.util.ArrayList<String> parts = sm.divideMessage(text);
                    sm.sendMultipartTextMessage(to, null, parts, null, null);
                    done.put(m.optString("id"));
                } catch (Exception e) { /* tried again next round */ }
            }
            if (done.length() > 0) {
                JSONObject body = new JSONObject();
                body.put("ids", done);
                request("/api/relay/sent", body.toString());
                setStatus(c, "Sent " + done.length() + " SMS at " + now());
            }
            return done.length();
        } catch (Exception e) {
            setStatus(c, "Could not check for SMS to send (" + now() + ")");
            return 0;
        }
    }

    private static String[] request(String path, String json) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(BuildConfig.SERVER + path).openConnection();
        h.setRequestMethod("POST");
        h.setConnectTimeout(15000);
        h.setReadTimeout(15000);
        h.setDoOutput(true);
        h.setRequestProperty("content-type", "application/json");
        h.setRequestProperty("x-relay-key", BuildConfig.RELAY_KEY);
        try (OutputStream o = h.getOutputStream()) { o.write(json.getBytes(StandardCharsets.UTF_8)); }
        int code = h.getResponseCode();
        StringBuilder sb = new StringBuilder();
        try (InputStream in = code < 400 ? h.getInputStream() : h.getErrorStream()) {
            if (in != null) { byte[] buf = new byte[4096]; int n; while ((n = in.read(buf)) != -1) sb.append(new String(buf, 0, n, StandardCharsets.UTF_8)); }
        }
        h.disconnect();
        return new String[]{String.valueOf(code), sb.toString()};
    }

    private static int post(String path, String json) throws Exception {
        HttpURLConnection h = (HttpURLConnection) new URL(BuildConfig.SERVER + path).openConnection();
        h.setRequestMethod("POST");
        h.setConnectTimeout(15000);
        h.setReadTimeout(15000);
        h.setDoOutput(true);
        h.setRequestProperty("content-type", "application/json");
        h.setRequestProperty("x-relay-key", BuildConfig.RELAY_KEY);
        try (OutputStream o = h.getOutputStream()) { o.write(json.getBytes(StandardCharsets.UTF_8)); }
        int code = h.getResponseCode();
        try (InputStream in = code < 400 ? h.getInputStream() : h.getErrorStream()) { if (in != null) while (in.read() != -1) { /* drain */ } }
        h.disconnect();
        return code;
    }

    private static String now() {
        return new java.text.SimpleDateFormat("d MMM, h:mm a", Locale.ENGLISH).format(new java.util.Date());
    }

    private Relay() { }
}
