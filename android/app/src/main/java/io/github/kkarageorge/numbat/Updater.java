package io.github.kkarageorge.numbat;

import android.app.Activity;
import android.app.AlertDialog;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.provider.Settings;
import android.widget.Toast;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import org.json.JSONArray;
import org.json.JSONObject;

/** Checks the "android" release on GitHub. If it has a newer version, asks once and installs it with one tap.
 *  The page itself always comes from the live site, so this is only for the app around it. */
class Updater {
  static final String RELEASE = "https://api.github.com/repos/kkarageorge/numbat-household/releases/tags/android";
  static final String ACTION = "io.github.kkarageorge.numbat.INSTALL_STATUS";

  static long lastCheck = 0;
  /** Checks when the app opens, and again when it comes back to the front (at most every 30 minutes). */
  static void check(Activity a) { check(a, false, null); }
  /** manual = the menu's "Check for updates" button: no 30-minute wait, and the result goes back to the page
   *  ("newer" = the update prompt is showing, "current", "error"). */
  static void check(Activity a, boolean manual, java.util.function.Consumer<String> done) {
    long now = System.currentTimeMillis();
    if (!manual && now - lastCheck < 30 * 60 * 1000L) return;
    lastCheck = now;
    final java.util.function.Consumer<String> tell = st -> { if (done != null) a.runOnUiThread(() -> done.accept(st)); };
    new Thread(() -> {
      try {
        JSONObject r = new JSONObject(new String(get(RELEASE), "UTF-8"));
        long latest = 0; String apk = null;
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("versionCode:\\s*(\\d+)").matcher(r.optString("body"));
        if (m.find()) latest = Long.parseLong(m.group(1));
        JSONArray as = r.optJSONArray("assets");
        for (int i = 0; as != null && i < as.length(); i++) {
          JSONObject o = as.getJSONObject(i);
          if (o.optString("name").endsWith(".apk")) apk = o.optString("browser_download_url");
        }
        long mine = a.getPackageManager().getPackageInfo(a.getPackageName(), 0).getLongVersionCode();
        if (latest <= mine || apk == null) { tell.accept("current"); return; }
        final String url = apk; final long v = latest;
        a.runOnUiThread(() -> {
          if (a.isFinishing()) { tell.accept("busy"); return; }
          tell.accept("newer");
          new AlertDialog.Builder(a).setTitle("Update Numbat?")
              .setMessage("A newer version of the Numbat app is ready (version " + v + "). It takes a few seconds.")
              .setPositiveButton("Update", (d, w) -> install(a, url))
              .setNegativeButton("Later", null).show();
        });
      } catch (Exception e) { tell.accept("error"); }
    }).start();
  }

  static void install(Activity a, String url) {
    if (!a.getPackageManager().canRequestPackageInstalls()) {
      Toast.makeText(a, "Allow Numbat to install its updates, then tap Update again", Toast.LENGTH_LONG).show();
      a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.getPackageName())));
      return;
    }
    Toast.makeText(a, "Downloading the update…", Toast.LENGTH_SHORT).show();
    new Thread(() -> {
      try {
        byte[] data = get(url);
        PackageInstaller pi = a.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams p = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        p.setAppPackageName(a.getPackageName());
        p.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_NOT_REQUIRED);
        int id = pi.createSession(p);
        try (PackageInstaller.Session s = pi.openSession(id)) {
          try (OutputStream o = s.openWrite("numbat.apk", 0, data.length)) { o.write(data); s.fsync(o); }
          a.getApplicationContext().registerReceiver(new BroadcastReceiver() {
            @Override public void onReceive(Context c, Intent i) {
              int st = i.getIntExtra(PackageInstaller.EXTRA_STATUS, -999);
              if (st == PackageInstaller.STATUS_PENDING_USER_ACTION) {
                Intent confirm = i.getParcelableExtra(Intent.EXTRA_INTENT, Intent.class);
                if (confirm != null) { confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); c.startActivity(confirm); }
              } else if (st != PackageInstaller.STATUS_SUCCESS) {
                Toast.makeText(c, "Update didn't install: " + i.getStringExtra(PackageInstaller.EXTRA_STATUS_MESSAGE), Toast.LENGTH_LONG).show();
              }
            }
          }, new IntentFilter(ACTION), Context.RECEIVER_NOT_EXPORTED); // only the phone's installer answers, through our own PendingIntent
          Intent back = new Intent(ACTION).setPackage(a.getPackageName());
          s.commit(PendingIntent.getBroadcast(a, id, back, PendingIntent.FLAG_MUTABLE | PendingIntent.FLAG_UPDATE_CURRENT).getIntentSender());
        }
      } catch (Exception e) {
        a.runOnUiThread(() -> Toast.makeText(a, "Update failed: " + e.getMessage(), Toast.LENGTH_LONG).show());
      }
    }).start();
  }

  static byte[] get(String u) throws Exception {
    for (int hop = 0; hop < 5; hop++) {
      HttpURLConnection c = (HttpURLConnection) new URL(u).openConnection();
      c.setInstanceFollowRedirects(false);
      c.setRequestProperty("Accept", u.contains("api.github.com") ? "application/vnd.github+json" : "application/octet-stream");
      c.setConnectTimeout(15000); c.setReadTimeout(60000);
      int code = c.getResponseCode();
      if (code >= 300 && code < 400) { u = c.getHeaderField("Location"); continue; }
      if (code != 200) throw new Exception("HTTP " + code);
      try (InputStream in = c.getInputStream()) {
        ByteArrayOutputStream b = new ByteArrayOutputStream(); byte[] buf = new byte[65536]; int n;
        while ((n = in.read(buf)) > 0) b.write(buf, 0, n);
        return b.toByteArray();
      }
    }
    throw new Exception("Too many redirects");
  }
}
