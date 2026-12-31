package com.hinopt.gymorbit;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (!Intent.ACTION_BOOT_COMPLETED.equals(intent.getAction())) return;
        SharedPreferences prefs = context.getSharedPreferences(MainActivity.PREFS_NAME, Context.MODE_PRIVATE);
        if (!prefs.getBoolean(MainActivity.KEY_REMINDER_ENABLED, false)) return;
        int hour = prefs.getInt(MainActivity.KEY_REMINDER_HOUR, 7);
        int minute = prefs.getInt(MainActivity.KEY_REMINDER_MINUTE, 0);
        String body = prefs.getString(MainActivity.KEY_REMINDER_BODY, "Time for your gym session. Open GymOrbit to check in.");
        MainActivity.scheduleDailyAlarm(context, hour, minute, body);
    }
}
