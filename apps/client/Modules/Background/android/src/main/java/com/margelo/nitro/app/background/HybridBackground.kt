package com.margelo.nitro.app.background

import android.Manifest
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Intent
import android.media.AudioAttributes
import android.media.RingtoneManager
import android.content.pm.PackageManager
import android.os.Build
import android.provider.Settings
import androidx.core.app.ActivityCompat
import androidx.core.app.NotificationCompat
import androidx.core.app.Person
import androidx.core.content.ContextCompat
import com.margelo.nitro.core.Callback

class HybridBackground : HybridBackgroundSpec() {
  private val context get() = BackgroundModule.context
  private val notifications get() = context.getSystemService(NotificationManager::class.java)

  override var stayConnected: Boolean
    get() = ConnectionService.running
    set(value) {
      ConnectionService.stay = value
      ConnectionService.update(context)
    }

  override val visible: Boolean
    get() = BackgroundModule.visible

  override val deviceName: String
    get() = Settings.Global.getString(context.contentResolver, Settings.Global.DEVICE_NAME) ?: Build.MODEL

  override var onVisibleChanged: Callback<(visible: Boolean) -> Unit>?
    get() = BackgroundModule.onVisibleChanged
    set(value) {
      BackgroundModule.onVisibleChanged = value
    }

  override var onOpen: Callback<(tag: String) -> Unit>?
    get() = BackgroundModule.onOpen
    set(value) {
      BackgroundModule.onOpen = value
    }

  override fun notify(tag: String, title: String, text: String) {
    notifications.createNotificationChannel(NotificationChannel(CHANNEL, "Messages", NotificationManager.IMPORTANCE_HIGH))
    val notification = NotificationCompat.Builder(context, CHANNEL)
      .setSmallIcon(notificationIcon(context))
      .setContentTitle(title)
      .setContentText(text)
      .setContentIntent(openApp(context, tag))
      .setAutoCancel(true)
      .build()
    if (canNotify()) notifications.notify(tag, 0, notification)
  }

  override fun cancel(tag: String) {
    notifications.cancel(tag, 0)
    if (tag == BackgroundModule.ringing) {
      BackgroundModule.ringing = null
      BackgroundModule.overLockScreen(false)
    }
  }

  override var onCall: Callback<(tag: String, answer: Boolean) -> Unit>?
    get() = BackgroundModule.onCall
    set(value) {
      BackgroundModule.onCall = value
    }

  override fun ring(
    tag: String,
    title: String,
    video: Boolean,
  ) {
    val channel =
      NotificationChannel(CALLS, "Calls", NotificationManager.IMPORTANCE_HIGH).apply {
        setSound(
          RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE),
          AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE).build(),
        )
      }
    notifications.createNotificationChannel(channel)
    val caller = Person.Builder().setName(title).setImportant(true).build()
    val open = openApp(context, tag)
    val notification =
      NotificationCompat.Builder(context, CALLS)
        .setSmallIcon(notificationIcon(context))
        .setContentTitle(title)
        .setContentText(if (video) "Incoming video call" else "Incoming call")
        .setCategory(NotificationCompat.CATEGORY_CALL)
        .setOngoing(true)
        .setContentIntent(open)
        .setFullScreenIntent(open, true)
        .setStyle(NotificationCompat.CallStyle.forIncomingCall(caller, callAction(tag, false), callAction(tag, true)))
        .build()
    // Ring until the call is answered or stops.
    notification.flags = notification.flags or Notification.FLAG_INSISTENT
    BackgroundModule.ringing = tag
    BackgroundModule.overLockScreen(true)
    if (canNotify()) notifications.notify(tag, 0, notification)
  }

  override fun inCall(
    on: Boolean,
    video: Boolean,
  ) {
    ConnectionService.call = if (!on) CallUse.NONE else if (video) CallUse.VIDEO else CallUse.AUDIO
    ConnectionService.update(context)
    BackgroundModule.overLockScreen(on)
  }

  /** Answer by opening the app or reject in the background. */
  private fun callAction(
    tag: String,
    answer: Boolean,
  ): PendingIntent {
    if (answer) {
      val intent = checkNotNull(context.packageManager.getLaunchIntentForPackage(context.packageName))
      intent.putExtra(EXTRA_ANSWER, tag)
      return PendingIntent.getActivity(context, tag.hashCode() + 1, intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
    }
    val intent = Intent(context, CallReceiver::class.java).putExtra(EXTRA_TAG, tag)
    return PendingIntent.getBroadcast(context, tag.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
  }

  override fun requestPermission() {
    val activity = BackgroundModule.activity.get() ?: return
    if (!canNotify()) ActivityCompat.requestPermissions(activity, arrayOf(Manifest.permission.POST_NOTIFICATIONS), 0)
  }

  private fun canNotify(): Boolean =
    Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
      ContextCompat.checkSelfPermission(context, Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED

  companion object : HybridBackgroundSpec.Companion {
    private const val CHANNEL = "messages"
    private const val CALLS = "calls"

    override fun constructor() = HybridBackground()
  }
}
