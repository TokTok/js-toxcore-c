package com.margelo.nitro.app.device

import android.Manifest
import android.content.ActivityNotFoundException
import android.content.ClipData
import android.content.ClipboardManager
import android.content.ContentValues
import android.content.Intent
import android.content.pm.PackageManager
import android.location.LocationManager
import android.net.Uri
import android.os.Build
import android.os.Environment
import android.provider.MediaStore
import android.webkit.MimeTypeMap
import androidx.activity.result.contract.ActivityResultContract
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.location.LocationManagerCompat
import androidx.core.os.CancellationSignal
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import java.io.File
import java.io.FileInputStream
import java.io.RandomAccessFile
import java.nio.ByteBuffer
import java.nio.channels.FileChannel
import java.util.concurrent.atomic.AtomicInteger

class HybridDevice : HybridDeviceSpec() {
  private val context get() = DeviceModule.context

  override val filesDir: String
    get() = context.filesDir.path

  override var onShared: Callback<(shared: Shared) -> Unit>?
    get() = DeviceModule.onShared
    set(value) {
      DeviceModule.onShared = value
    }

  override fun copy(text: String) {
    context.getSystemService(ClipboardManager::class.java).setPrimaryClip(ClipData.newPlainText(null, text))
  }

  override fun open(url: String): Boolean = start(Intent(Intent.ACTION_VIEW, Uri.parse(url)))

  override fun share(text: String) {
    val send = Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, text)
    start(Intent.createChooser(send, null))
  }

  override fun pickFiles(): Promise<Array<PickedFile>> {
    val promise = Promise<Array<PickedFile>>()
    launch(ActivityResultContracts.OpenMultipleDocuments(), arrayOf("*/*"), { promise.resolve(emptyArray()) }) { uris ->
      promise.resolve(
        uris.mapNotNull { uri ->
          // Persist URI read permission so file transfers survive restarts.
          runCatching {
            context.contentResolver.takePersistableUriPermission(uri, Intent.FLAG_GRANT_READ_URI_PERMISSION)
          }
          DeviceModule.picked(uri)
        }.toTypedArray(),
      )
    }
    return promise
  }

  override fun takePicture(path: String): Promise<Boolean> {
    val promise = Promise<Boolean>()
    val file = File(path).apply { parentFile?.mkdirs() }
    // Apps that declare the camera permission must hold it to use the camera app.
    withPermission(Manifest.permission.CAMERA, { promise.resolve(false) }) {
      launch(ActivityResultContracts.TakePicture(), shared(file), { promise.resolve(false) }) {
        promise.resolve(it && file.length() > 0)
      }
    }
    return promise
  }

  override fun findPlace(): Promise<Place?> {
    val promise = Promise<Place?>()
    withPermission(Manifest.permission.ACCESS_FINE_LOCATION, { promise.resolve(null) }) {
      val locations = context.getSystemService(LocationManager::class.java)
      val provider =
        listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER).firstOrNull {
          locations.isProviderEnabled(it)
        }
      if (provider == null) {
        promise.resolve(null)
        return@withPermission
      }
      @Suppress("MissingPermission")
      LocationManagerCompat.getCurrentLocation(
        locations,
        provider,
        CancellationSignal(),
        ContextCompat.getMainExecutor(context),
      ) { location ->
        promise.resolve(location?.let { Place(it.latitude, it.longitude) })
      }
    }
    return promise
  }

  override fun openRead(uri: String): Double {
    val channel =
      if (uri.startsWith("content:") || uri.startsWith("file:")) {
        val descriptor = context.contentResolver.openFileDescriptor(Uri.parse(uri), "r") ?: error("Can't open $uri")
        FileInputStream(descriptor.fileDescriptor).channel.also { descriptors[it] = descriptor }
      } else {
        FileInputStream(uri).channel
      }
    return add(channel)
  }

  override fun openWrite(path: String): Double {
    File(path).parentFile?.mkdirs()
    return add(RandomAccessFile(path, "rw").channel)
  }

  override fun read(handle: Double, position: Double, length: Double): ArrayBuffer {
    val channel = channel(handle)
    val buffer = ByteBuffer.allocateDirect(length.toInt())
    var at = position.toLong()
    while (buffer.hasRemaining()) {
      val n = channel.read(buffer, at)
      if (n < 0) break
      at += n
    }
    val out = ArrayBuffer.allocate(buffer.position())
    buffer.flip()
    out.getBuffer(false).put(buffer)
    return out
  }

  override fun write(handle: Double, position: Double, data: ArrayBuffer) {
    val channel = channel(handle)
    val buffer = data.getBuffer(false).duplicate()
    var at = position.toLong()
    while (buffer.hasRemaining()) at += channel.write(buffer, at)
  }

  override fun close(handle: Double) {
    val channel = channels.remove(handle.toInt()) ?: return
    channel.close()
    descriptors.remove(channel)?.close()
  }

  override fun sizeOf(path: String): Double {
    val file = File(path)
    return if (file.isFile) file.length().toDouble() else -1.0
  }

  override fun remove(path: String) {
    File(path).delete()
  }

  override fun rename(
    from: String,
    to: String,
  ) {
    if (!File(from).renameTo(File(to))) error("Can't move $from")
  }

  override fun saveToDownloads(path: String, name: String): String {
    val file = File(path)
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
      val resolver = context.contentResolver
      val values =
        ContentValues().apply {
          put(MediaStore.Downloads.DISPLAY_NAME, name)
          put(MediaStore.Downloads.MIME_TYPE, typeOf(name))
          put(MediaStore.Downloads.IS_PENDING, 1)
        }
      val uri = resolver.insert(MediaStore.Downloads.EXTERNAL_CONTENT_URI, values) ?: error("Can't save $name")
      resolver.openOutputStream(uri)?.use { out -> file.inputStream().use { it.copyTo(out) } }
      values.clear()
      values.put(MediaStore.Downloads.IS_PENDING, 0)
      resolver.update(uri, values, null, null)
      // Android may have renamed it to keep names apart.
      return resolver.query(uri, arrayOf(MediaStore.Downloads.DISPLAY_NAME), null, null, null)?.use {
        if (it.moveToFirst()) it.getString(0) else null
      } ?: name
    }
    val dir = context.getExternalFilesDir(Environment.DIRECTORY_DOWNLOADS) ?: error("No Downloads folder")
    val copy = File(dir, name)
    file.copyTo(copy, overwrite = true)
    return copy.path
  }

  override fun view(path: String, type: String): Boolean {
    val intent =
      Intent(Intent.ACTION_VIEW)
        .setDataAndType(shared(File(path)), type.ifEmpty { typeOf(path) })
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    return start(intent)
  }

  private fun shared(file: File): Uri = FileProvider.getUriForFile(context, "${context.packageName}.files", file)

  private fun start(intent: Intent): Boolean {
    val activity = DeviceModule.activity.get()
    return try {
      if (activity != null) {
        activity.startActivity(intent)
      } else {
        context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK))
      }
      true
    } catch (_: ActivityNotFoundException) {
      false
    }
  }

  private fun <I, O> launch(
    contract: ActivityResultContract<I, O>,
    input: I,
    noActivity: () -> Unit,
    result: (O) -> Unit,
  ) {
    val activity = DeviceModule.activity.get() ?: return noActivity()
    activity.runOnUiThread {
      val key = "device.${requests.incrementAndGet()}"
      lateinit var launcher: androidx.activity.result.ActivityResultLauncher<I>
      launcher =
        activity.activityResultRegistry.register(key, contract) {
          launcher.unregister()
          result(it)
        }
      launcher.launch(input)
    }
  }

  private fun withPermission(
    permission: String,
    denied: () -> Unit,
    granted: () -> Unit,
  ) {
    if (ContextCompat.checkSelfPermission(context, permission) == PackageManager.PERMISSION_GRANTED) {
      granted()
      return
    }
    launch(ActivityResultContracts.RequestPermission(), permission, denied) { if (it) granted() else denied() }
  }

  private fun add(channel: FileChannel): Double {
    val handle = handles.incrementAndGet()
    channels[handle] = channel
    return handle.toDouble()
  }

  private fun channel(handle: Double): FileChannel = channels[handle.toInt()] ?: error("No file $handle")

  private fun typeOf(name: String): String =
    MimeTypeMap.getSingleton().getMimeTypeFromExtension(name.substringAfterLast('.', "").lowercase())
      ?: "application/octet-stream"

  companion object : HybridDeviceSpec.Companion {
    private val requests = AtomicInteger()
    private val handles = AtomicInteger()
    private val channels = java.util.concurrent.ConcurrentHashMap<Int, FileChannel>()
    private val descriptors = java.util.concurrent.ConcurrentHashMap<FileChannel, android.os.ParcelFileDescriptor>()

    override fun constructor() = HybridDevice()
  }
}
