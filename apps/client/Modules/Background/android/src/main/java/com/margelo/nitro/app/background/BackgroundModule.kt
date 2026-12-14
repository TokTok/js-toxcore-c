package com.margelo.nitro.app.background

import android.content.Context
import android.content.Intent
import androidx.core.content.ContextCompat
import androidx.lifecycle.DefaultLifecycleObserver
import androidx.lifecycle.LifecycleOwner
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.invoke
import com.margelo.nitroui.runtime.NitroActivity
import com.margelo.nitroui.runtime.NitroActivityInitializer
import java.lang.ref.WeakReference

/** Tracks the Activity and whether it is on screen. */
object BackgroundModule : NitroActivityInitializer {
  lateinit var context: Context
    private set
  var activity = WeakReference<NitroActivity>(null)
    private set
  var visible = false
    private set
  internal var onVisibleChanged: Callback<(visible: Boolean) -> Unit>? = null
  internal var onOpen: Callback<(tag: String) -> Unit>? = null
    set(value) {
      field = value
      opened?.let(::open)
    }

  internal var onCall: Callback<(tag: String, answer: Boolean) -> Unit>? = null

  /** The tag of the call that rings now. */
  internal var ringing: String? = null

  /** The tag of a tapped notification, kept until [onOpen] is set. */
  private var opened: String? = null

  override fun onCreate(activity: NitroActivity) {
    context = activity.applicationContext
    this.activity = WeakReference(activity)
    activity.lifecycle.addObserver(object : DefaultLifecycleObserver {
      override fun onStart(owner: LifecycleOwner) = setVisible(true)

      // Post the service notification again after the permission dialog.
      override fun onResume(owner: LifecycleOwner) {
        if (ConnectionService.running) ContextCompat.startForegroundService(context, Intent(context, ConnectionService::class.java))
      }

      override fun onStop(owner: LifecycleOwner) = setVisible(false)
    })
    activity.intent?.let(::opened)
    activity.addOnNewIntentListener(::opened)
  }

  private fun opened(intent: Intent) {
    intent.getStringExtra(EXTRA_ANSWER)?.let { tag ->
      intent.removeExtra(EXTRA_ANSWER)
      call(tag, true)
    }
    val tag = intent.getStringExtra(EXTRA_TAG) ?: return
    // Don't open it again after a rotation.
    intent.removeExtra(EXTRA_TAG)
    open(tag)
  }

  private fun open(tag: String) {
    val callback = onOpen
    opened = if (callback == null) tag else null
    callback?.invoke(tag)
  }

  internal fun call(
    tag: String,
    answer: Boolean,
  ) {
    onCall?.invoke(tag, answer)
  }

  /** Show the app over the lock screen while a call rings or goes on. */
  internal fun overLockScreen(on: Boolean) {
    val activity = activity.get() ?: return
    activity.runOnUiThread {
      activity.setShowWhenLocked(on)
      activity.setTurnScreenOn(on)
    }
  }

  private fun setVisible(visible: Boolean) {
    this.visible = visible
    onVisibleChanged?.invoke(visible)
  }
}
