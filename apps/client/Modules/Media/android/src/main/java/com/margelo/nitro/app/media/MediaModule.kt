package com.margelo.nitro.app.media

import android.content.Context
import com.margelo.nitroui.runtime.NitroActivity
import com.margelo.nitroui.runtime.NitroActivityInitializer
import java.lang.ref.WeakReference

/** Track the Activity for permission requests. */
object MediaModule : NitroActivityInitializer {
  lateinit var context: Context
    private set
  var activity = WeakReference<NitroActivity>(null)
    private set

  override fun onCreate(activity: NitroActivity) {
    context = activity.applicationContext
    this.activity = WeakReference(activity)
  }
}
