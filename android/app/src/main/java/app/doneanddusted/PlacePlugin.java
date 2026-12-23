package app.doneanddusted;

import android.Manifest;
import android.annotation.SuppressLint;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.gms.location.Geofence;
import com.google.android.gms.location.GeofencingClient;
import com.google.android.gms.location.GeofencingRequest;
import com.google.android.gms.location.LocationServices;
import com.google.android.gms.location.Priority;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONArray;
import org.json.JSONObject;

/**
 * "Remind me when I get there": saved places and geofences. The phone watches the places
 * itself (Google Play services), so it works with the app closed. Nothing leaves the phone.
 */
@CapacitorPlugin(
    name = "DDPlace",
    permissions = {
        @Permission(alias = "location", strings = { Manifest.permission.ACCESS_FINE_LOCATION, Manifest.permission.ACCESS_COARSE_LOCATION }),
        @Permission(alias = "background", strings = { Manifest.permission.ACCESS_BACKGROUND_LOCATION })
    }
)
public class PlacePlugin extends Plugin {
    static SharedPreferences sp(Context c) { return c.getSharedPreferences("dd_places", Context.MODE_PRIVATE); }

    private boolean needsBackground() { return Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q; }

    /** "granted" only when the phone lets us watch places with the app closed. */
    private String state() {
        if (getPermissionState("location") != PermissionState.GRANTED) return "denied";
        if (needsBackground() && getPermissionState("background") != PermissionState.GRANTED) return "foreground";
        return "granted";
    }

    @PluginMethod
    public void access(PluginCall call) { JSObject o = new JSObject(); o.put("state", state()); call.resolve(o); }

    /** Ask for location, then (Android 10+) "Allow all the time", one step after the other as Android requires. */
    @PluginMethod
    public void ask(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) { requestPermissionForAlias("location", call, "afterLocation"); return; }
        afterLocation(call);
    }

    @PermissionCallback
    private void afterLocation(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) { access(call); return; }
        if (needsBackground() && getPermissionState("background") != PermissionState.GRANTED) { requestPermissionForAlias("background", call, "afterBackground"); return; }
        access(call);
    }

    @PermissionCallback
    private void afterBackground(PluginCall call) { access(call); }

    /** Where the phone is now: { lat, lng, accuracy }. */
    @SuppressLint("MissingPermission")
    @PluginMethod
    public void here(PluginCall call) {
        if (getPermissionState("location") != PermissionState.GRANTED) { call.reject("Location is off for Done & Dusted"); return; }
        LocationServices.getFusedLocationProviderClient(getContext())
            .getCurrentLocation(Priority.PRIORITY_HIGH_ACCURACY, null)
            .addOnSuccessListener(loc -> {
                if (loc == null) { call.reject("Couldn't find where you are. Is location turned on?"); return; }
                JSObject o = new JSObject();
                o.put("lat", loc.getLatitude()); o.put("lng", loc.getLongitude()); o.put("accuracy", loc.getAccuracy());
                call.resolve(o);
            })
            .addOnFailureListener(e -> call.reject("Couldn't find where you are"));
    }

    /** Replace every watched place with this list: [{ id, lat, lng, radius, title, place }]. */
    @PluginMethod
    public void sync(PluginCall call) {
        JSArray fences = call.getArray("fences", new JSArray());
        sp(getContext()).edit().putString("fences", fences.toString()).apply();
        register(getContext(), (ok, msg) -> { JSObject o = new JSObject(); o.put("ok", ok); o.put("state", state()); if (msg != null) o.put("message", msg); call.resolve(o); });
    }

    interface Done { void run(boolean ok, String msg); }

    static PendingIntent pending(Context c) {
        Intent i = new Intent(c, PlaceReceiver.class).setAction(PlaceReceiver.ENTER);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S ? PendingIntent.FLAG_MUTABLE : 0);
        return PendingIntent.getBroadcast(c, 7, i, flags);
    }

    /** (Re)register the saved list with Play services: after a change, on app start and after a restart. */
    @SuppressLint("MissingPermission")
    static void register(Context c, Done done) {
        GeofencingClient gc = LocationServices.getGeofencingClient(c);
        List<Geofence> list = new ArrayList<>();
        try {
            JSONArray a = new JSONArray(sp(c).getString("fences", "[]"));
            for (int k = 0; k < a.length() && list.size() < 90; k++) {
                JSONObject f = a.getJSONObject(k);
                list.add(new Geofence.Builder().setRequestId(f.getString("id"))
                    .setCircularRegion(f.getDouble("lat"), f.getDouble("lng"), (float) Math.max(100, f.optDouble("radius", 150)))
                    .setExpirationDuration(Geofence.NEVER_EXPIRE)
                    .setTransitionTypes(Geofence.GEOFENCE_TRANSITION_ENTER).build());
            }
        } catch (Exception e) { if (done != null) done.run(false, "Bad place list"); return; }
        PendingIntent pi = pending(c);
        gc.removeGeofences(pi).addOnCompleteListener(r -> {
            if (list.isEmpty()) { if (done != null) done.run(true, null); return; }
            GeofencingRequest req = new GeofencingRequest.Builder().setInitialTrigger(0).addGeofences(list).build(); // not when you're already there
            try {
                gc.addGeofences(req, pi)
                    .addOnSuccessListener(x -> { if (done != null) done.run(true, null); })
                    .addOnFailureListener(e -> { if (done != null) done.run(false, "Android didn't accept the places: is location on and 'Allow all the time' set?"); });
            } catch (SecurityException e) { if (done != null) done.run(false, "Location permission is off"); }
        });
    }
}
