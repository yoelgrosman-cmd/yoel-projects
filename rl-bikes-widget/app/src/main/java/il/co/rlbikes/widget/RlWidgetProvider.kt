package il.co.rlbikes.widget

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.RemoteViews

class RlWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) {
            val v = RemoteViews(context.packageName, R.layout.rl_widget)
            v.setOnClickPendingIntent(R.id.root, link(context, 0, Config.SITE))
            v.setOnClickPendingIntent(R.id.btn_bikes, link(context, 1, Config.BIKES))
            v.setOnClickPendingIntent(R.id.btn_acc, link(context, 2, Config.ACCESSORIES))
            v.setOnClickPendingIntent(R.id.btn_parts, link(context, 3, Config.PARTS))
            manager.updateAppWidget(id, v)
        }
    }

    private fun link(c: Context, code: Int, url: String): PendingIntent =
        PendingIntent.getActivity(
            c, code, Intent(Intent.ACTION_VIEW, Uri.parse(url)).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
}
