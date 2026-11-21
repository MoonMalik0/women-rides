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

/** Keeps a small queue of EasyPaisa SMS and sends them to the Nisa server. */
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
