package app.doneanddusted;

import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.os.Build;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import com.google.android.gms.location.Geofence;
import com.google.android.gms.location.GeofencingEvent;
import org.json.JSONArray;
import org.json.JSONObject;

/** You arrived somewhere with a task waiting: show "📍 At the market: buy milk". Also re-registers places after a restart. */
public class PlaceReceiver extends BroadcastReceiver {
    static final String ENTER = "app.doneanddusted.PLACE_ENTER";
    private static final String CH = "dd_places";

    @Override
    public void onReceive(Context c, Intent i) {
        String a = i.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(a) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(a)) { PlacePlugin.register(c, null); return; }
        GeofencingEvent ev = GeofencingEvent.fromIntent(i);
        if (ev == null || ev.hasError() || ev.getGeofenceTransition() != Geofence.GEOFENCE_TRANSITION_ENTER) return;
        try {
            JSONArray all = new JSONArray(PlacePlugin.sp(c).getString("fences", "[]"));
            for (Geofence g : ev.getTriggeringGeofences()) {
                for (int k = 0; k < all.length(); k++) {
                    JSONObject f = all.getJSONObject(k);
                    if (!g.getRequestId().equals(f.optString("id"))) continue;
                    // once a day per task at most, so walking past twice doesn't nag
                    String seen = "seen_" + f.optString("id"), today = String.valueOf(System.currentTimeMillis() / 86400000L);
                    if (today.equals(PlacePlugin.sp(c).getString(seen, ""))) continue;
                    PlacePlugin.sp(c).edit().putString(seen, today).apply();
                    notify(c, f.optString("id").hashCode(), "📍 " + f.optString("place", "You're there"), f.optString("title"));
                }
            }
        } catch (Exception ignored) { }
    }

    private static void notify(Context c, int id, String title, String text) {
        NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O && nm.getNotificationChannel(CH) == null)
            nm.createNotificationChannel(new NotificationChannel(CH, "Place reminders", NotificationManager.IMPORTANCE_HIGH));
        Intent open = new Intent(c, MainActivity.class).setAction("app.doneanddusted.TODAY").addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        PendingIntent pi = PendingIntent.getActivity(c, id, open, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CH).setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title).setContentText(text).setAutoCancel(true).setContentIntent(pi).setPriority(NotificationCompat.PRIORITY_HIGH);
        try { NotificationManagerCompat.from(c).notify(id, b.build()); } catch (SecurityException ignored) { }
    }
}
