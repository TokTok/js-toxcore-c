package com.margelo.nitro.app.background

import android.app.NotificationManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/** Decline a call from the notification without opening the app. */
class CallReceiver : BroadcastReceiver() {
  override fun onReceive(
    context: Context,
    intent: Intent,
  ) {
    val tag = intent.getStringExtra(EXTRA_TAG) ?: return
    context.getSystemService(NotificationManager::class.java).cancel(tag, 0)
    BackgroundModule.call(tag, false)
  }
}
