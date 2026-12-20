package com.linkwell.app;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;

import com.capacitorjs.plugins.pushnotifications.PushNotificationsPlugin;
import com.google.firebase.messaging.FirebaseMessagingService;
import com.google.firebase.messaging.RemoteMessage;

import java.util.Map;

public class LinkWellMessagingService extends FirebaseMessagingService {

    private static final String CHANNEL_CALLS = "linkwell_calls_v1";
    private static final String CHANNEL_ALARMS = "linkwell_alarms_v1";
    private static final String CHANNEL_GENERAL = "linkwell_general_v1";
    private static final long CALL_TIMEOUT_MS = 60_000L;

    @Override
    public void onNewToken(@NonNull String token) {
        super.onNewToken(token);
        PushNotificationsPlugin.onNewToken(token);
    }

    @Override
    public void onMessageReceived(@NonNull RemoteMessage remoteMessage) {
        super.onMessageReceived(remoteMessage);
        PushNotificationsPlugin.sendRemoteMessage(remoteMessage);

        Map<String, String> data = remoteMessage.getData();
        String type = data.getOrDefault("type", "other");
        String title = data.getOrDefault("title", "LinkWell");
        String body = data.getOrDefault("body", "You have a new update.");
        String url = data.getOrDefault("url", "/dashboard");
        String tag = data.getOrDefault("tag", type + "-" + System.currentTimeMillis());

        if (remoteMessage.getNotification() != null) {
            if (remoteMessage.getNotification().getTitle() != null) {
                title = remoteMessage.getNotification().getTitle();
            }
            if (remoteMessage.getNotification().getBody() != null) {
                body = remoteMessage.getNotification().getBody();
            }
        }

        ensureChannels();
        showNativeNotification(type, title, body, url, tag);
    }

    private void ensureChannels() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return;
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        // 1. High-importance Call channel with ringtone & vibration
        if (nm.getNotificationChannel(CHANNEL_CALLS) == null) {
            NotificationChannel callChannel = new NotificationChannel(
                CHANNEL_CALLS,
                "Incoming Voice Calls",
                NotificationManager.IMPORTANCE_HIGH
            );
            callChannel.setDescription("Full-screen incoming voice call alerts with ringtone");
            callChannel.enableVibration(true);
            callChannel.setVibrationPattern(new long[]{0, 600, 300, 600, 300, 600});
            callChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            callChannel.setBypassDnd(true);
            Uri ringtoneUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            AudioAttributes ringAttr = new AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .build();
            callChannel.setSound(ringtoneUri, ringAttr);
            nm.createNotificationChannel(callChannel);
        }

        // 2. High-importance Alarm channel with alarm sound
        if (nm.getNotificationChannel(CHANNEL_ALARMS) == null) {
            NotificationChannel alarmChannel = new NotificationChannel(
                CHANNEL_ALARMS,
                "Meeting Alarms",
                NotificationManager.IMPORTANCE_HIGH
            );
            alarmChannel.setDescription("Full-screen meeting reminder alarms");
            alarmChannel.enableVibration(true);
            alarmChannel.setVibrationPattern(new long[]{0, 600, 250, 600, 250, 800});
            alarmChannel.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
            alarmChannel.setBypassDnd(true);
            Uri alarmUri = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM);
            AudioAttributes alarmAttr = new AudioAttributes.Builder()
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .setUsage(AudioAttributes.USAGE_ALARM)
                .build();
            alarmChannel.setSound(alarmUri, alarmAttr);
            nm.createNotificationChannel(alarmChannel);
        }

        // 3. Normal channel for Chat and general updates
        if (nm.getNotificationChannel(CHANNEL_GENERAL) == null) {
            NotificationChannel generalChannel = new NotificationChannel(
                CHANNEL_GENERAL,
                "Messages & Updates",
                NotificationManager.IMPORTANCE_DEFAULT
            );
            generalChannel.setDescription("Chat messages, leads, events, and general notifications");
            generalChannel.enableVibration(true);
            generalChannel.setVibrationPattern(new long[]{0, 250, 120, 250});
            nm.createNotificationChannel(generalChannel);
        }
    }

    private void showNativeNotification(String type, String title, String body, String url, String tag) {
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm == null) return;

        int notificationId = tag.hashCode();
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;

        Intent openIntent = new Intent(this, MainActivity.class);
        openIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        openIntent.putExtra("linkwell_url", url);
        openIntent.putExtra("linkwell_type", type);
        PendingIntent contentPendingIntent = PendingIntent.getActivity(this, notificationId, openIntent, flags);

        boolean isCall = "call".equals(type);
        boolean isAlarm = "alarm".equals(type);

        String channelId = isCall ? CHANNEL_CALLS : isAlarm ? CHANNEL_ALARMS : CHANNEL_GENERAL;
        NotificationCompat.Builder builder = new NotificationCompat.Builder(this, channelId)
            .setSmallIcon(R.mipmap.ic_launcher)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(contentPendingIntent)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setAutoCancel(true);

        if (isCall) {
            Intent answerIntent = new Intent(this, MainActivity.class);
            answerIntent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
            answerIntent.putExtra("linkwell_url", url);
            answerIntent.putExtra("linkwell_type", "call");
            answerIntent.putExtra("linkwell_action", "answer");
            PendingIntent answerPendingIntent = PendingIntent.getActivity(this, notificationId + 1, answerIntent, flags);

            Intent declineIntent = new Intent(this, CallActionReceiver.class);
            declineIntent.setAction(CallActionReceiver.ACTION_DECLINE_CALL);
            declineIntent.putExtra(CallActionReceiver.EXTRA_NOTIFICATION_ID, notificationId);
            PendingIntent declinePendingIntent = PendingIntent.getBroadcast(this, notificationId + 2, declineIntent, flags);

            builder
                .setCategory(NotificationCompat.CATEGORY_CALL)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setOngoing(true)
                .setTimeoutAfter(CALL_TIMEOUT_MS)
                .setFullScreenIntent(contentPendingIntent, true)
                .addAction(android.R.drawable.ic_menu_call, "Answer", answerPendingIntent)
                .addAction(android.R.drawable.ic_menu_close_clear_cancel, "Decline", declinePendingIntent);
        } else if (isAlarm) {
            builder
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setFullScreenIntent(contentPendingIntent, true);
        } else {
            builder.setPriority(NotificationCompat.PRIORITY_DEFAULT);
        }

        Notification notification = builder.build();
        if (isCall || isAlarm) {
            notification.flags |= Notification.FLAG_INSISTENT;
        }
        nm.notify(notificationId, notification);
    }
}
