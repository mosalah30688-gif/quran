package com.quran.mushaf;

import android.content.Context;
import android.content.Intent;
import android.os.Handler;
import android.os.Looper;
import android.os.Process;

import org.json.JSONObject;

/**
 * إغلاق التطبيق بعد الأذان — منطق أصلي بسيط كبقية تطبيقات الأذان، بلا أي إذن خاص.
 *
 * التطبيق نفسه هو الذي يُغلق نفسه: مؤقّت داخل العملية (Handler) يبدأ عند بداية
 * الأذان، وعند انتهائه يمسح الإشعارات ويُنهي النشاط والعملية. لا يعتمد على مؤقّتات
 * الواجهة، ولا يحتاج استثناء بطارية ولا إذن منبّهات، لأن الإغلاق يحدث والتطبيق حيّ.
 */
final class AdhanCloser {

    private static final long MAX_DELAY_MS = 10 * 60 * 1000L;
    private static final Handler HANDLER = new Handler(Looper.getMainLooper());
    private static Runnable pendingClose = null;

    private AdhanCloser() {}

    /** مهلة الإغلاق من إعدادات المستخدم؛ -1 يعني أن الإغلاق متوقف. */
    static int delayMs(Context context) {
        JSONObject settings = AdhanScheduler.settings(context);
        if (!settings.optBoolean("closeAfterAdhan", true)) return -1;
        int seconds;
        try {
            seconds = settings.optInt("closeDelaySeconds", 0);
        } catch (Exception error) {
            seconds = 0;
        }
        long ms = Math.max(0, Math.min(600, seconds)) * 1000L;
        return (int) Math.min(ms, MAX_DELAY_MS);
    }

    static void schedule(Context context) {
        schedule(context, delayMs(context));
    }

    /** يجدول الإغلاق داخل العملية نفسها؛ صفر يعني الإغلاق فور انتهاء الأذان. */
    static void schedule(Context context, int delayMs) {
        if (delayMs < 0) return;
        final Context app = context.getApplicationContext() == null
                ? context : context.getApplicationContext();
        cancel();
        pendingClose = () -> closeNow(app, "after-adhan");
        HANDLER.postDelayed(pendingClose, Math.max(0L, Math.min(delayMs, MAX_DELAY_MS)));
    }

    /** أي لمسة أو إيقاف يدوي أو أذان جديد يلغي الموعد. */
    static void cancel() {
        if (pendingClose != null) {
            HANDLER.removeCallbacks(pendingClose);
            pendingClose = null;
        }
    }

    /**
     * الإغلاق الفعلي: إزالة كل الإشعارات، إيقاف الخدمة، إنهاء النشاط وإزالته من
     * قائمة المهام، ثم إنهاء العملية — كل ذلك بلا أي إذن، كما تفعل تطبيقات الأذان.
     */
    static void closeNow(Context context, String reason) {
        cancel();
        try {
            androidx.core.app.NotificationManagerCompat.from(context).cancelAll();
        } catch (Exception ignored) {
            // بعض الأنظمة تمنع الإلغاء الجماعي أحيانًا
        }
        try {
            android.app.NotificationManager manager =
                    (android.app.NotificationManager) context.getSystemService(Context.NOTIFICATION_SERVICE);
            if (manager != null) manager.cancelAll();
        } catch (Exception ignored) {
            // لا شيء
        }
        try {
            context.stopService(new Intent(context, AdhanService.class));
        } catch (Exception ignored) {
            // الخدمة غير قائمة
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
        HANDLER.postDelayed(() -> {
            try {
                Process.killProcess(Process.myPid());
            } catch (Exception ignored) {
                // النظام سيتولى إنهاء العملية الخاملة
            }
        }, 500);
    }
}
