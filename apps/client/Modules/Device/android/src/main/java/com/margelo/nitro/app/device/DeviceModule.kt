package com.margelo.nitro.app.device

import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.invoke
import com.margelo.nitroui.runtime.NitroActivity
import com.margelo.nitroui.runtime.NitroActivityInitializer
import java.io.File
import java.lang.ref.WeakReference

/** Track the Activity, and pass on what other apps share. */
object DeviceModule : NitroActivityInitializer {
  lateinit var context: Context
    private set
  var activity = WeakReference<NitroActivity>(null)
    private set
  internal var onShared: Callback<(shared: Shared) -> Unit>? = null
    set(value) {
      field = value
      pending?.let(::give)
    }

  /** A share from before [onShared] was set. */
  private var pending: Shared? = null

  override fun onCreate(activity: NitroActivity) {
    context = activity.applicationContext
    this.activity = WeakReference(activity)
    activity.intent?.let(::received)
    activity.addOnNewIntentListener(::received)
  }

  private fun received(intent: Intent) {
    if (intent.action != Intent.ACTION_SEND && intent.action != Intent.ACTION_SEND_MULTIPLE) return
    val text = intent.getStringExtra(Intent.EXTRA_TEXT).orEmpty()
    val uris =
      if (intent.action == Intent.ACTION_SEND) {
        listOfNotNull(stream(intent))
      } else {
        streams(intent)
      }
    // Don't share it again after a rotation.
    intent.action = null
    // The permission to read the files ends with the activity. We need copies.
    give(Shared(text, uris.mapNotNull(::copied).toTypedArray()))
  }

  private fun stream(intent: Intent): Uri? =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableExtra(Intent.EXTRA_STREAM, Uri::class.java)
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableExtra(Intent.EXTRA_STREAM)
    }

  private fun streams(intent: Intent): List<Uri> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
      intent.getParcelableArrayListExtra(Intent.EXTRA_STREAM, Uri::class.java).orEmpty()
    } else {
      @Suppress("DEPRECATION")
      intent.getParcelableArrayListExtra<Uri>(Intent.EXTRA_STREAM).orEmpty()
    }

  private fun copied(uri: Uri): PickedFile? {
    val file = picked(uri) ?: return null
    val dir = File(context.cacheDir, "shared/${System.nanoTime()}").apply { mkdirs() }
    val copy = File(dir, file.name.ifEmpty { "file" })
    context.contentResolver.openInputStream(uri)?.use { input -> copy.outputStream().use { input.copyTo(it) } }
      ?: return null
    return file.copy(uri = copy.path, size = copy.length().toDouble())
  }

  /** Get the name, size and type of a document. */
  fun picked(uri: Uri): PickedFile? {
    val resolver = context.contentResolver
    var name = uri.lastPathSegment.orEmpty()
    var size = -1L
    resolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME, OpenableColumns.SIZE), null, null, null)?.use {
      if (it.moveToFirst()) {
        name = it.getString(0) ?: name
        if (!it.isNull(1)) size = it.getLong(1)
      }
    }
    if (size < 0) {
      size = resolver.openFileDescriptor(uri, "r")?.use { it.statSize } ?: return null
    }
    return PickedFile(uri.toString(), name, size.toDouble(), resolver.getType(uri).orEmpty())
  }

  private fun give(shared: Shared) {
    val callback = onShared
    pending = if (callback == null) shared else null
    callback?.invoke(shared)
  }
}
