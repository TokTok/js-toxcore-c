package com.margelo.nitro.app.background

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.IBinder
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/** Android doesn't kill the process while this foreground service runs. */
class ConnectionService : Service() {
  override fun onBind(intent: Intent?): IBinder? = null

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val manager = getSystemService(NotificationManager::class.java)
    manager.createNotificationChannel(NotificationChannel(CHANNEL, "Connection", NotificationManager.IMPORTANCE_LOW))
    val notification = NotificationCompat.Builder(this, CHANNEL)
      .setSmallIcon(notificationIcon(this))
      .setContentTitle(if (call == CallUse.NONE) "Connected to Tox" else "In a call")
      .setContentText(if (call == CallUse.NONE) "Messages arrive while the app is closed." else "Tap to go back to the call.")
      .setContentIntent(openApp(this))
      .setOngoing(true)
      .build()
    try {
      ServiceCompat.startForeground(this, ID, notification, type())
    } catch (e: SecurityException) {
      // The microphone or camera may not be used yet. Messages still arrive.
      ServiceCompat.startForeground(this, ID, notification, messaging())
    }
    running = true
    return START_STICKY
  }

  override fun onDestroy() {
    running = false
    super.onDestroy()
  }

  private fun type(): Int {
    var type = messaging()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      if (call != CallUse.NONE && granted(Manifest.permission.RECORD_AUDIO)) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
      if (call == CallUse.VIDEO && granted(Manifest.permission.CAMERA)) type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
    }
    return type
  }

  private fun messaging(): Int = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) ServiceInfo.FOREGROUND_SERVICE_TYPE_REMOTE_MESSAGING else 0

  private fun granted(permission: String) = ContextCompat.checkSelfPermission(this, permission) == PackageManager.PERMISSION_GRANTED

  companion object {
    private const val CHANNEL = "connection"
    private const val ID = 1

    /** Whether the user wants to stay connected while the app is closed. */
    @Volatile
    var stay = false

    @Volatile
    var call = CallUse.NONE

    /** Start or restart the service after state changes. Stop the service when idle. */
    fun update(context: Context) {
      val intent = Intent(context, ConnectionService::class.java)
      if (stay || call != CallUse.NONE) ContextCompat.startForegroundService(context, intent) else context.stopService(intent)
    }

    /** Whether the service runs now. */
    @Volatile
    var running = false
      private set
  }
}

/** Get the notification icon from the manifest, or else the launcher icon. */
internal fun notificationIcon(context: Context): Int {
  val info = context.packageManager.getApplicationInfo(context.packageName, PackageManager.GET_META_DATA)
  return info.metaData?.getInt("com.margelo.nitro.app.background.icon", 0).takeIf { it != 0 } ?: info.icon
}

/** Resume the app or open the notification matching [tag]. */
internal fun openApp(context: Context, tag: String? = null): PendingIntent {
  val intent = checkNotNull(context.packageManager.getLaunchIntentForPackage(context.packageName))
  intent.putExtra(EXTRA_TAG, tag)
  // Android ignores extras when it matches PendingIntents. Each tag needs its own request code.
  return PendingIntent.getActivity(context, tag.hashCode(), intent, PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
}

internal const val EXTRA_TAG = "com.margelo.nitro.app.background.TAG"
internal const val EXTRA_ANSWER = "com.margelo.nitro.app.background.ANSWER"

/** Track microphone and camera requirements for audio and video calls. */
enum class CallUse { NONE, AUDIO, VIDEO }
