package com.quran.mushaf;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * يستقبل موعد الإغلاق الذي جدوله {@link AdhanCloser} بعد انتهاء الأذان،
 * فيُغلق التطبيق ويزيل إشعاراته حتى لو كانت الواجهة متجمّدة أو مغلقة.
 */
public class AdhanCloseReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent != null && AdhanCloser.ACTION_CLOSE.equals(intent.getAction())) {
            AdhanCloser.closeNow(context, "after-adhan");
        }
    }
}
