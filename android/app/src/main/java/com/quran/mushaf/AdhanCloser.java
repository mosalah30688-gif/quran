package com.quran.mushaf;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;

import org.json.JSONObject;

/**
 * إغلاق التطبيق بعد الأذان — منطق أصلي مستقل تمامًا عن الواجهة.
 *
 * الواجهة قد تتجمّد أو يُقيّد النظام مؤقتاتها، فلا يصح أن يتوقف الإغلاق عليها.
 * هنا: مؤقّت منبّه (AlarmManager) يُجدول عند انتهاء الأذان، وعند انطلاقه يُلغي كل
 * إشعارات التطبيق ويُنهي النشاط والعملية. وأي لمسة للمستخدم تُلغي الموعد.
 */
final class AdhanCloser {

    static final String ACTION_CLOSE = "com.quran.mushaf.action.ADHAN_CLOSE";
    private static final int REQUEST_CODE = 7811;
    private static final long MAX_DELAY_MS = 10 * 60 * 1000L;

    private AdhanCloser() {}

    /** مهلة الإغلاق من إعدادات المستخدم؛ -1 يعني أن الإغلاق متوقف. */
    static int delayMs(Context context) {
        JSONObject settings = AdhanScheduler.settings(context);
        if (!settings.optBoolean("closeAfterAdhan", true)) return -1;
        int seconds;
        try {
            seconds = settings.optInt("closeDelaySeconds", 20);
        } catch (Exception error) {
            seconds = 20;
        }
        long ms = Math.max(0, Math.min(600, seconds)) * 1000L;
        return (int) Math.min(ms, MAX_DELAY_MS);
    }

    static void schedule(Context context) {
        schedule(context, delayMs(context));
    }

    static void schedule(Context context, int delayMs) {
        if (delayMs < 0) return;
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        long at = System.currentTimeMillis() + delayMs;
        PendingIntent pending = pendingIntent(context);
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pending);
            } else {
                manager.setExact(AlarmManager.RTC_WAKEUP, at, pending);
            }
        } catch (SecurityException error) {
            // بلا إذن المنبّهات الدقيقة: نستخدم موعدًا عاديًا يكفي للإغلاق.
            manager.set(AlarmManager.RTC_WAKEUP, at, pending);
        }
    }

    static void cancel(Context context) {
        AlarmManager manager = (AlarmManager) context.getSystemService(Context.ALARM_SERVICE);
        if (manager == null) return;
        manager.cancel(pendingIntent(context));
    }

    private static PendingIntent pendingIntent(Context context) {
        Intent intent = new Intent(context, AdhanCloseReceiver.class);
        intent.setAction(ACTION_CLOSE);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(context, REQUEST_CODE, intent, flags);
    }

    /**
     * الإغلاق الفعلي: إزالة كل الإشعارات، إيقاف الخدمة، إنهاء النشاط وإزالة التطبيق
     * من قائمة المهام، ثم إنهاء العملية. يُنادى من المستلم أو من الواجهة.
     */
    static void closeNow(Context context, String reason) {
        cancel(context);
        try {
            androidx.core.app.NotificationManagerCompat.from(context).cancelAll();
        } catch (Exception ignored) {
            // بعض الأنظمة تمنع الإلغاء الجماعي أحيانًا
        }
        try {
            context.stopService(new Intent(context, AdhanService.class));
        } catch (Exception ignored) {
            // الخدمة غير قائمة
        }
        try {
            android.app.NotificationManager manager =
                    (android.app.NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) manager.cancelAll();
        } catch (Exception ignored) {
            // لا شيء
        }
        MainActivity activity = MainActivity.current();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                try {
                    activity.finishAndRemoveTask();
                } catch (Exception error) {
                    try { activity.finish(); } catch (Exception ignored) { }
                }
            });
        }
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            try {
                Process.killProcess(Process.myPid());
            } catch (Exception ignored) {
                // النظام سيتولى إنهاء العملية الخاملة
            }
        }, 700);
    }
}
