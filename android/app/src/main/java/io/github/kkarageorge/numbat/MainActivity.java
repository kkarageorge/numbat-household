package io.github.kkarageorge.numbat;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.content.Intent;
import android.content.res.Configuration;
import android.graphics.Color;
import android.graphics.Insets;
import android.net.Uri;
import android.os.Bundle;
import android.view.WindowInsets;
import android.view.WindowInsetsController;
import android.webkit.CookieManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.FrameLayout;
import java.util.Locale;

/** Numbat as an Android app: the live phone page (always the latest), the phone's Back button, and updates to the app itself.
 *  No spending data is kept by the app. The sign-in lives in the page's own storage, and allowBackup is off. */
public class MainActivity extends Activity {
  static final String SITE = "/numbat-household/", HOME = "https://kkarageorge.github.io/numbat-household/phone/";
  private WebView web;
  private boolean failed;
  private int linkAt = -1; // where in the page's history a link from another app landed, so Back returns to that app

  @SuppressLint("SetJavaScriptEnabled")
  @Override protected void onCreate(Bundle b) {
    super.onCreate(b);
    boolean dark = (getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_YES;
    int bar = dark ? Color.rgb(0x2F, 0x2F, 0x2F) : Color.WHITE, page = dark ? Color.rgb(0x1B, 0x1B, 0x1B) : Color.rgb(0xFA, 0xFA, 0xFA);
    web = new WebView(this);
    web.setVerticalScrollBarEnabled(false);
    web.setHorizontalScrollBarEnabled(false);
    web.setBackgroundColor(page);
    WebSettings s = web.getSettings();
    s.setJavaScriptEnabled(true);
    s.setDomStorageEnabled(true);
    s.setAllowFileAccess(false);
    s.setAllowContentAccess(false);
    s.setSupportMultipleWindows(false);
    CookieManager.getInstance().setAcceptThirdPartyCookies(web, true); // Microsoft sign-in
    web.setWebViewClient(new WebViewClient() {
      @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) {
        Uri u = r.getUrl();
        String back = signedIn(u);
        if (back != null) { v.loadUrl(back); return true; }
        if (inApp(u)) return false;
        if ("https".equals(u.getScheme()) || "mailto".equals(u.getScheme())) try { startActivity(new Intent(Intent.ACTION_VIEW, u)); } catch (Exception ignored) { }
        return true;
      }
      @Override public void onPageStarted(WebView v, String url, android.graphics.Bitmap i) {
        String back = signedIn(Uri.parse(url));
        if (back != null) { v.stopLoading(); v.loadUrl(back); }
      }
      @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
        if (!r.isForMainFrame() || e.getErrorCode() == ERROR_UNKNOWN) return;
        failed = true;
        String html = "<meta name=viewport content='width=device-width'><meta name=color-scheme content='light dark'><body style='font:15px/1.5 Arial;padding:24px'><h1 style='font-size:20px'>No Connection</h1><p>Numbat needs the internet to show your spending.</p><a href='" + HOME + "' style='display:inline-block;padding:12px 16px;border-radius:6px;background:#0F548C;color:#fff;text-decoration:none'>Try again</a>";
        v.loadDataWithBaseURL(HOME, html, "text/html", "utf-8", HOME);
      }
    });
    web.addJavascriptInterface(new Object() {
      @JavascriptInterface public void checkForUpdates() { runOnUiThread(() -> Updater.check(MainActivity.this, true, st -> web.evaluateJavascript("window.numbatUpdate&&window.numbatUpdate('" + st + "')", null))); }
      /** The number the menu shows beside "Check for updates". */
      @JavascriptInterface public String version() { try { return String.valueOf(getPackageManager().getPackageInfo(getPackageName(), 0).getLongVersionCode()); } catch (Exception e) { return "?"; } }
    }, "NumbatAndroid");
    FrameLayout frame = new FrameLayout(this);
    frame.addView(web, new FrameLayout.LayoutParams(-1, -1));
    frame.setOnApplyWindowInsetsListener((v, in) -> {
      Insets i = in.getInsets(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout() | WindowInsets.Type.ime());
      v.setPadding(i.left, i.top, i.right, i.bottom);
      return WindowInsets.CONSUMED;
    });
    frame.setBackgroundColor(bar);
    getWindow().setStatusBarColor(bar);
    getWindow().setNavigationBarColor(page);
    setContentView(frame);
    int light = WindowInsetsController.APPEARANCE_LIGHT_STATUS_BARS | WindowInsetsController.APPEARANCE_LIGHT_NAVIGATION_BARS;
    getWindow().getInsetsController().setSystemBarsAppearance(dark ? 0 : light, light);
    frame.requestApplyInsets();
    if (b == null || web.restoreState(b) == null) { String to = linked(getIntent()); web.loadUrl(to == null ? HOME : to); }
    // Back closes the page's menu or open purchase first, then goes back a screen, then leaves the app
    getOnBackInvoked();
    Updater.check(this, false, null);
  }

  private void getOnBackInvoked() {
    if (android.os.Build.VERSION.SDK_INT >= 33) getOnBackInvokedDispatcher().registerOnBackInvokedCallback(android.window.OnBackInvokedDispatcher.PRIORITY_DEFAULT, this::back);
  }
  private void back() {
    if (linkAt >= 0 && web.copyBackForwardList().getCurrentIndex() <= linkAt) { linkAt = -1; moveTaskToBack(true); }
    else if (web.canGoBack() && !failed) web.goBack(); else finish();
  }

  @Override protected void onNewIntent(Intent i) {
    super.onNewIntent(i);
    setIntent(i);
    String to = linked(i);
    if (to == null) { linkAt = -1; return; } // opened from its icon: stay where it was
    failed = false;
    linkAt = to.equals(web.getUrl()) ? web.copyBackForwardList().getCurrentIndex() : web.copyBackForwardList().getCurrentIndex() + 1;
    web.loadUrl(to);
  }

  /** numbat://check opens To Check, and so on. Anything unknown opens This Week. Null when it isn't a link, or is an old one reopened from Recents. */
  static String linked(Intent i) {
    Uri u = i == null ? null : i.getData();
    if (u == null || !"numbat".equalsIgnoreCase(u.getScheme()) || (i.getFlags() & Intent.FLAG_ACTIVITY_LAUNCHED_FROM_HISTORY) != 0) return null;
    String v = u.getHost() == null ? "" : u.getHost().toLowerCase(Locale.ROOT), q = u.getEncodedQuery();
    if (!java.util.Arrays.asList("week", "check", "month", "all", "account").contains(v)) { v = "week"; q = null; }
    android.util.Log.i("Numbat", "link opens " + v);
    return HOME + "#" + v + (q == null || q.isEmpty() ? "" : "?" + q);
  }
  @Override public void onBackPressed() { back(); }

  /** Sign-in returns to the full site's address. Open the phone page with it instead, which finishes the sign-in. */
  static String signedIn(Uri u) {
    if (!"https".equals(u.getScheme()) || !"kkarageorge.github.io".equals(u.getHost()) || !SITE.equals(u.getPath())) return null;
    String q = u.getEncodedQuery();
    return q != null && (q.startsWith("code=") || q.contains("&code=") || q.contains("error_description=")) ? HOME + "?" + q : null;
  }

  /** Numbat and its sign-in stay in the app; every other link opens in the browser. */
  static boolean inApp(Uri u) {
    String h = u.getHost() == null ? "" : u.getHost().toLowerCase(Locale.ROOT);
    if (!"https".equals(u.getScheme())) return false;
    if (h.equals("kkarageorge.github.io")) return u.getPath() != null && u.getPath().startsWith(SITE);
    return h.equals("kigbyxxmhxxfdqqacrfc.supabase.co") || h.endsWith(".microsoftonline.com") || h.endsWith(".microsoft.com") || h.endsWith(".live.com")
        || h.endsWith(".msauth.net") || h.endsWith(".msftauth.net") || h.endsWith(".office.com") || h.endsWith(".windows.net");
  }

  @Override protected void onResume() { super.onResume(); if (failed) { failed = false; web.loadUrl(HOME); } else Updater.check(this, false, null); }
  @Override protected void onPause() { super.onPause(); CookieManager.getInstance().flush(); }
  @Override protected void onSaveInstanceState(Bundle o) { super.onSaveInstanceState(o); web.saveState(o); }
  @Override protected void onDestroy() { web.destroy(); super.onDestroy(); }
}
