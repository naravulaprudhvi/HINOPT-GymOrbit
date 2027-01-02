package com.hinopt.gymorbit;

import android.Manifest;
import android.app.AlarmManager;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.ActivityNotFoundException;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.Base64;
import android.view.View;
import android.webkit.JavascriptInterface;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.widget.Toast;

import androidx.activity.OnBackPressedCallback;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.FileProvider;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.view.WindowInsetsControllerCompat;

import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeActivity;
import com.getcapacitor.BridgeWebViewClient;

import java.io.File;
import java.io.FileOutputStream;
import java.io.IOException;
import java.util.Calendar;
import java.util.regex.Pattern;

public class MainActivity extends BridgeActivity {
    public static final String PREFS_NAME = "gymorbit_native_prefs";
    public static final String KEY_REMINDER_ENABLED = "reminder_enabled";
    public static final String KEY_REMINDER_HOUR = "reminder_hour";
    public static final String KEY_REMINDER_MINUTE = "reminder_minute";
    public static final String KEY_REMINDER_BODY = "reminder_body";
    private static final int REQ_POST_NOTIFICATIONS = 2001;
    private static final int REMINDER_REQUEST_CODE = 1001;
    private static final String TRUSTED_HOST = "hinopt-gymorbit.vercel.app";
    private static final String BUNDLED_HOST = "localhost";
    private static final int MAX_PDF_BYTES = 10 * 1024 * 1024;
    private static final Pattern SAFE_NAME = Pattern.compile("[^a-zA-Z0-9._-]");
    private long lastBackPressMs = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        ensureNotificationChannels(this);

        // AND-001: Safe-area, status bar, display cutout, navigation bar & keyboard inset handling
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        int barColor = Color.parseColor("#102C25");
        getWindow().setStatusBarColor(barColor);
        getWindow().setNavigationBarColor(barColor);
        WindowInsetsControllerCompat controller = WindowCompat.getInsetsController(getWindow(), getWindow().getDecorView());
        if (controller != null) {
            controller.setAppearanceLightStatusBars(false);
            controller.setAppearanceLightNavigationBars(false);
        }

        View contentRoot = findViewById(android.R.id.content);
        if (contentRoot != null) {
            contentRoot.setBackgroundColor(barColor);
            ViewCompat.setOnApplyWindowInsetsListener(contentRoot, (view, windowInsets) -> {
                Insets bars = windowInsets.getInsets(
                        WindowInsetsCompat.Type.systemBars()
                                | WindowInsetsCompat.Type.displayCutout()
                                | WindowInsetsCompat.Type.ime()
                );
                view.setPadding(bars.left, bars.top, bars.right, bars.bottom);
                return WindowInsetsCompat.CONSUMED;
            });
            ViewCompat.requestApplyInsets(contentRoot);
        }

        Bridge bridge = getBridge();
        if (bridge == null || bridge.getWebView() == null) {
            return;
        }

        WebView webView = bridge.getWebView();
        // AND-002: Clean WebView viewport & scrolling behavior
        WebSettings settings = webView.getSettings();
        settings.setDomStorageEnabled(true);
        settings.setUseWideViewPort(true);
        settings.setLoadWithOverviewMode(true);
        settings.setSupportMultipleWindows(false);
        webView.setVerticalScrollBarEnabled(true);
        webView.setHorizontalScrollBarEnabled(false);
        webView.setOverScrollMode(View.OVER_SCROLL_IF_CONTENT_SCROLLS);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            webView.setImportantForAutofill(View.IMPORTANT_FOR_AUTOFILL_YES);
        }

        // AND-003: Origin-locked native PDF receipt bridge (save to private cache + FileProvider view/share)
        webView.addJavascriptInterface(new GymOrbitNativeBridge(webView), "GymOrbitNative");

        // AND-005 & AND-006: Route WhatsApp (wa.me), UPI, tel, mailto, and external links outside WebView
        webView.setWebViewClient(new BridgeWebViewClient(bridge) {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (handleExternalUri(uri)) {
                    return true;
                }
                return super.shouldOverrideUrlLoading(view, request);
            }
        });

        // AND-003: Fallback download listener for any non-blob PDF download link
        webView.setDownloadListener((url, userAgent, contentDisposition, mimetype, contentLength) -> {
            if (url == null) return;
            if (url.startsWith("http://") || url.startsWith("https://")) {
                openExternalUri(Uri.parse(url));
            }
        });

        // AND-004: Hardware & gesture back button handling (dialog -> drawer -> role main dashboard -> double-back exit)
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                String js = "(function(){"
                        + "var d=document.querySelector('dialog[open]');"
                        + "if(d){var c=d.querySelector('button[aria-label=\"Close\"]');if(c){c.click();}else{d.close();}return 'closed-dialog';}"
                        + "var bd=document.querySelector('.drawer-backdrop');"
                        + "if(bd){bd.click();return 'closed-drawer';}"
                        + "var a=document.querySelector('aside.open');"
                        + "if(a){var m=document.querySelector('button.mobile');if(m){m.click();}else{a.classList.remove('open');}return 'closed-drawer';}"
                        + "var login=document.querySelector('.login');"
                        + "if(login){return 'on-login';}"
                        + "if(typeof window.__gymorbitGoHome==='function'&&window.__gymorbitGoHome()){return 'went-home';}"
                        + "return 'on-home';})()";
                webView.evaluateJavascript(js, value -> {
                    if (value != null && (value.contains("closed-dialog") || value.contains("closed-drawer") || value.contains("went-home"))) {
                        return;
                    }
                    long now = System.currentTimeMillis();
                    if (now - lastBackPressMs < 2000L) {
                        finish();
                    } else {
                        lastBackPressMs = now;
                        Toast.makeText(MainActivity.this, "Press back again to exit", Toast.LENGTH_SHORT).show();
                    }
                });
            }
        });
    }

    private boolean isTrustedOrigin(String current) {
        if (current == null) return false;
        Uri uri = Uri.parse(current);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();
        return "https".equals(scheme) && (BUNDLED_HOST.equals(host) || TRUSTED_HOST.equals(host));
    }

    private boolean isTrustedPage(WebView webView) {
        return isTrustedOrigin(webView.getUrl());
    }

    private boolean handleExternalUri(Uri uri) {
        if (uri == null) return false;
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase();
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase();

        // Keep bundled Capacitor host, authoritative GymOrbit host, and Supabase auth inside WebView
        if ("https".equals(scheme) && (BUNDLED_HOST.equals(host) || TRUSTED_HOST.equals(host) || host.endsWith(".supabase.co"))) {
            return false;
        }
        // Real WhatsApp links (wa.me / api.whatsapp.com / whatsapp://) -> native WhatsApp app with browser fallback
        if ("whatsapp".equals(scheme)
                || ("https".equals(scheme) && ("wa.me".equals(host) || "api.whatsapp.com".equals(host)))) {
            openWhatsApp(uri);
            return true;
        }
        // UPI, phone, email, and external HTTPS links -> native handler / system browser
        if ("upi".equals(scheme) || "tel".equals(scheme) || "mailto".equals(scheme) || "sms".equals(scheme)) {
            openExternalUri(uri);
            return true;
        }
        if ("http".equals(scheme) || "https".equals(scheme)) {
            openExternalUri(uri);
            return true;
        }
        return false;
    }

    private void openWhatsApp(Uri uri) {
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "WhatsApp is not installed on this device.", Toast.LENGTH_SHORT).show();
        }
    }

    private void openExternalUri(Uri uri) {
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(intent);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "No app available to open this link.", Toast.LENGTH_SHORT).show();
        }
    }

    private final class GymOrbitNativeBridge {
        private final WebView webView;

        GymOrbitNativeBridge(WebView webView) {
            this.webView = webView;
        }

        @JavascriptInterface
        public boolean canScheduleNativeReminder() {
            return true;
        }

        @JavascriptInterface
        public boolean hasRemotePushConfig() {
            try (java.io.InputStream is = getAssets().open("public/runtime-config.js")) {
                java.io.ByteArrayOutputStream bos = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[1024];
                int n;
                while ((n = is.read(buf)) > 0) bos.write(buf, 0, n);
                String cfg = bos.toString("UTF-8");
                return cfg.contains("\"oneSignalAppId\":\"") && !cfg.contains("\"oneSignalAppId\":\"\"");
            } catch (Exception ignored) {
                return false;
            }
        }

        @JavascriptInterface
        public String getNotificationPermissionStatus() {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                return ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED
                        ? "granted" : "denied";
            }
            NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
            return (nm != null && nm.areNotificationsEnabled()) ? "granted" : "denied";
        }

        @JavascriptInterface
        public boolean openNotificationSettings() {
            if (!isTrustedCaller()) return false;
            runOnUiThread(() -> {
                Intent intent = new Intent();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    intent.setAction(android.provider.Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    intent.putExtra(android.provider.Settings.EXTRA_APP_PACKAGE, getPackageName());
                } else {
                    intent.setAction(android.provider.Settings.ACTION_APPLICATION_DETAILS_SETTINGS);
                    intent.setData(Uri.parse("package:" + getPackageName()));
                }
                intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                startActivity(intent);
            });
            return true;
        }

        @JavascriptInterface
        public boolean requestNotificationPermission() {
            if (!isTrustedCaller()) return false;
            ReminderReceiver.ensureChannel(MainActivity.this);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                int granted = ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.POST_NOTIFICATIONS);
                if (granted != PackageManager.PERMISSION_GRANTED) {
                    runOnUiThread(() -> ActivityCompat.requestPermissions(
                            MainActivity.this,
                            new String[]{Manifest.permission.POST_NOTIFICATIONS},
                            REQ_POST_NOTIFICATIONS
                    ));
                    return false;
                }
            }
            return true;
        }

        @JavascriptInterface
        public boolean scheduleDailyReminder(int hour, int minute, String body) {
            if (!isTrustedCaller()) return false;
            if (hour < 0 || hour > 23 || minute < 0 || minute > 59) return false;
            String safeBody = (body == null || body.trim().isEmpty())
                    ? "Time for your gym session. Open GymOrbit to check in."
                    : body.trim().substring(0, Math.min(body.trim().length(), 200));

            ReminderReceiver.ensureChannel(MainActivity.this);
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit()
                    .putBoolean(KEY_REMINDER_ENABLED, true)
                    .putInt(KEY_REMINDER_HOUR, hour)
                    .putInt(KEY_REMINDER_MINUTE, minute)
                    .putString(KEY_REMINDER_BODY, safeBody)
                    .apply();

            scheduleDailyAlarm(MainActivity.this, hour, minute, safeBody);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                    && ContextCompat.checkSelfPermission(MainActivity.this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
                runOnUiThread(() -> ActivityCompat.requestPermissions(
                        MainActivity.this,
                        new String[]{Manifest.permission.POST_NOTIFICATIONS},
                        REQ_POST_NOTIFICATIONS
                ));
            }
            return true;
        }

        @JavascriptInterface
        public boolean cancelDailyReminder() {
            if (!isTrustedCaller()) return false;
            SharedPreferences prefs = getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE);
            prefs.edit().putBoolean(KEY_REMINDER_ENABLED, false).apply();
            AlarmManager am = (AlarmManager) getSystemService(Context.ALARM_SERVICE);
            if (am != null) {
                Intent intent = new Intent(MainActivity.this, ReminderReceiver.class);
                PendingIntent pi = PendingIntent.getBroadcast(
                        MainActivity.this,
                        REMINDER_REQUEST_CODE,
                        intent,
                        PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
                );
                am.cancel(pi);
            }
            return true;
        }

        private boolean isTrustedCaller() {
            final String[] urlHolder = new String[1];
            final Object lock = new Object();
            synchronized (lock) {
                runOnUiThread(() -> {
                    synchronized (lock) {
                        urlHolder[0] = webView.getUrl();
                        lock.notifyAll();
                    }
                });
                try {
                    lock.wait(1000L);
                } catch (InterruptedException ignored) {
                    return false;
                }
            }
            return isTrustedOrigin(urlHolder[0]);
        }

        @JavascriptInterface
        public boolean saveAndOpenPdf(String base64Data, String rawFileName) {
            if (!isTrustedCaller()) {
                return false;
            }
            if (base64Data == null || base64Data.isEmpty()) {
                return false;
            }
            byte[] pdfBytes;
            try {
                pdfBytes = Base64.decode(base64Data, Base64.DEFAULT);
            } catch (IllegalArgumentException e) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Invalid receipt data.", Toast.LENGTH_SHORT).show());
                return false;
            }
            if (pdfBytes.length == 0 || pdfBytes.length > MAX_PDF_BYTES) {
                return false;
            }

            String safeName = SAFE_NAME.matcher(rawFileName == null ? "receipt.pdf" : rawFileName).replaceAll("_");
            if (!safeName.toLowerCase().endsWith(".pdf")) {
                safeName = safeName + ".pdf";
            }

            File dir = new File(getCacheDir(), "receipts");
            if (!dir.exists() && !dir.mkdirs()) {
                return false;
            }
            File outFile = new File(dir, safeName);
            try (FileOutputStream fos = new FileOutputStream(outFile)) {
                fos.write(pdfBytes);
                fos.flush();
            } catch (IOException e) {
                runOnUiThread(() -> Toast.makeText(MainActivity.this, "Could not save PDF receipt.", Toast.LENGTH_SHORT).show());
                return false;
            }

            Uri contentUri = FileProvider.getUriForFile(
                    MainActivity.this,
                    getPackageName() + ".fileprovider",
                    outFile
            );
            runOnUiThread(() -> {
                Intent viewIntent = new Intent(Intent.ACTION_VIEW);
                viewIntent.setDataAndType(contentUri, "application/pdf");
                viewIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION | Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    startActivity(Intent.createChooser(viewIntent, "Open receipt PDF"));
                } catch (ActivityNotFoundException e) {
                    Intent shareIntent = new Intent(Intent.ACTION_SEND);
                    shareIntent.setType("application/pdf");
                    shareIntent.putExtra(Intent.EXTRA_STREAM, contentUri);
                    shareIntent.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
                    startActivity(Intent.createChooser(shareIntent, "Share receipt PDF"));
                }
            });
            return true;
        }
    }

    public static void ensureNotificationChannels(Context context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;
        Object[][] defs = new Object[][]{
                {"go_messages", "Direct messages", "Incoming chat messages and replies", NotificationManager.IMPORTANCE_HIGH},
                {"go_renewals", "Membership renewals", "Expiry alerts and renewal request updates", NotificationManager.IMPORTANCE_HIGH},
                {"go_payment_due", "Payment due reminders", "Payment status and due date reminders", NotificationManager.IMPORTANCE_HIGH},
                {"go_announcements", "Announcements", "Gym announcements and schedule updates", NotificationManager.IMPORTANCE_DEFAULT},
                {"go_payments", "Payment confirmations", "Confirmed payments and generated receipts", NotificationManager.IMPORTANCE_DEFAULT},
                {"go_training", "Training & nutrition", "Assigned workout and diet plan updates", NotificationManager.IMPORTANCE_DEFAULT},
                {"go_workouts", "Workout reminders", "Daily workout and session reminders", NotificationManager.IMPORTANCE_DEFAULT},
                {"go_system", "System updates", "Account and operational notices", NotificationManager.IMPORTANCE_DEFAULT},
                {"go_attendance", "Attendance updates", "Check-in confirmations and alerts", NotificationManager.IMPORTANCE_LOW},
        };
        for (Object[] d : defs) {
            String id = (String) d[0];
            if (nm.getNotificationChannel(id) != null) continue;
            NotificationChannel ch = new NotificationChannel(id, (String) d[1], (Integer) d[3]);
            ch.setDescription((String) d[2]);
            ch.enableVibration((Integer) d[3] >= NotificationManager.IMPORTANCE_HIGH);
            nm.createNotificationChannel(ch);
        }
    }

    public static void scheduleDailyAlarm(Context context, int hour, int minute, String body) {
        ReminderReceiver.ensureChannel(context);
        AlarmManager am = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        Intent intent = new Intent(context, ReminderReceiver.class);
        intent.putExtra(ReminderReceiver.EXTRA_TITLE, "Hinopt GymOrbit");
        intent.putExtra(ReminderReceiver.EXTRA_BODY, body);
        PendingIntent pi = PendingIntent.getBroadcast(
                context,
                REMINDER_REQUEST_CODE,
                intent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Calendar cal = Calendar.getInstance();
        cal.set(Calendar.HOUR_OF_DAY, hour);
        cal.set(Calendar.MINUTE, minute);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        if (cal.getTimeInMillis() <= System.currentTimeMillis()) {
            cal.add(Calendar.DAY_OF_YEAR, 1);
        }
        am.setInexactRepeating(AlarmManager.RTC_WAKEUP, cal.getTimeInMillis(), AlarmManager.INTERVAL_DAY, pi);
    }
}
