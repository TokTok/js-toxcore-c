package com.margelo.nitro.app.media

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.hardware.camera2.CameraCaptureSession
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraDevice
import android.hardware.camera2.CameraManager
import android.hardware.camera2.CaptureRequest
import android.hardware.camera2.params.OutputConfiguration
import android.hardware.camera2.params.SessionConfiguration
import android.hardware.display.DisplayManager
import android.media.AudioAttributes
import android.media.AudioDeviceInfo
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioRecord
import android.media.AudioTrack
import android.media.Image
import android.media.ImageReader
import android.media.MediaRecorder
import android.media.audiofx.AcousticEchoCanceler
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.os.Handler
import android.os.HandlerThread
import android.util.Log
import android.util.Range
import android.view.Display
import androidx.activity.result.contract.ActivityResultContracts
import androidx.core.content.ContextCompat
import com.margelo.nitro.core.ArrayBuffer
import com.margelo.nitro.core.Callback
import com.margelo.nitro.core.Promise
import com.margelo.nitro.core.invoke
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.ArrayBlockingQueue
import java.util.concurrent.Executor
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicInteger
import kotlin.concurrent.thread
import kotlin.math.abs

private const val TAG = "JsToxMedia"

/** Calls record and play 48 kHz audio in 20 ms frames. */
private const val AUDIO_RATE = 48000
private const val AUDIO_FRAME = AUDIO_RATE / 50

/** Prefer this camera size, and send at most 15 frames a second. */
private const val VIDEO_WIDTH = 640
private const val VIDEO_HEIGHT = 480
private const val MAX_FPS = 30
private const val FRAME_MS = 1000L / 15

/** At most this many frames wait to be played. More means the sound lags, so we drop the oldest. */
private const val PLAYOUT_FRAMES = 8

private const val EARPIECE = "earpiece"
private const val SPEAKER = "speaker"
private const val WIRED = "wired"
private const val BLUETOOTH = "bluetooth"

/** Get the output name of an Android audio device type, if calls can use it. */
private fun outputOf(type: Int): String? =
  when (type) {
    AudioDeviceInfo.TYPE_BUILTIN_EARPIECE -> EARPIECE
    AudioDeviceInfo.TYPE_BUILTIN_SPEAKER -> SPEAKER
    AudioDeviceInfo.TYPE_WIRED_HEADSET, AudioDeviceInfo.TYPE_WIRED_HEADPHONES, AudioDeviceInfo.TYPE_USB_HEADSET -> WIRED
    AudioDeviceInfo.TYPE_BLUETOOTH_SCO, AudioDeviceInfo.TYPE_BLE_HEADSET -> BLUETOOTH
    else -> null
  }

private class Played(
  val pcm: ShortArray,
  val channels: Int,
  val rate: Int,
)

/** The microphone and speaker of a call. The microphone uses the phone's echo cancellation. */
private class Sound(
  context: Context,
  private val recorded: (ShortArray) -> Unit,
) {
  private val audio = context.getSystemService(AudioManager::class.java)
  private val queue = ArrayBlockingQueue<Played>(PLAYOUT_FRAMES)

  @Volatile var running = true

  @Volatile var microphone = true

  init {
    audio.mode = AudioManager.MODE_IN_COMMUNICATION
  }

  private val record: AudioRecord? =
    if (ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
      null
    } else {
      val min = AudioRecord.getMinBufferSize(AUDIO_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
      try {
        AudioRecord(
          MediaRecorder.AudioSource.VOICE_COMMUNICATION,
          AUDIO_RATE,
          AudioFormat.CHANNEL_IN_MONO,
          AudioFormat.ENCODING_PCM_16BIT,
          maxOf(min, AUDIO_FRAME * 2 * 4),
        ).takeIf { it.state == AudioRecord.STATE_INITIALIZED }
      } catch (e: SecurityException) {
        Log.w(TAG, "no microphone", e)
        null
      }
    }

  private val effects =
    record?.let { r ->
      listOfNotNull(
        if (AcousticEchoCanceler.isAvailable()) AcousticEchoCanceler.create(r.audioSessionId) else null,
        if (NoiseSuppressor.isAvailable()) NoiseSuppressor.create(r.audioSessionId) else null,
      ).onEach { it.enabled = true }
    }.orEmpty()

  private val recorder =
    record?.let { r ->
      thread(name = "microphone") {
        r.startRecording()
        while (running) {
          val pcm = ShortArray(AUDIO_FRAME)
          var got = 0
          while (got < pcm.size && running) {
            val n = r.read(pcm, got, pcm.size - got, AudioRecord.READ_BLOCKING)
            if (n <= 0) break
            got += n
          }
          if (got == pcm.size && microphone) recorded(pcm)
        }
        r.stop()
      }
    }

  private val player =
    thread(name = "speaker") {
      var track: AudioTrack? = null
      var rate = 0
      var channels = 0
      while (running) {
        val frame = queue.poll(100, TimeUnit.MILLISECONDS) ?: continue
        if (frame.rate != rate || frame.channels != channels) {
          track?.release()
          rate = frame.rate
          channels = frame.channels
          track = track(rate, channels)
        }
        track?.write(frame.pcm, 0, frame.pcm.size, AudioTrack.WRITE_BLOCKING)
      }
      track?.release()
    }

  fun play(frame: Played) {
    while (!queue.offer(frame)) queue.poll()
  }

  private fun track(
    rate: Int,
    channels: Int,
  ): AudioTrack? {
    val mask = if (channels == 2) AudioFormat.CHANNEL_OUT_STEREO else AudioFormat.CHANNEL_OUT_MONO
    val min = AudioTrack.getMinBufferSize(rate, mask, AudioFormat.ENCODING_PCM_16BIT)
    return try {
      AudioTrack
        .Builder()
        .setAudioAttributes(
          AudioAttributes
            .Builder()
            .setUsage(AudioAttributes.USAGE_VOICE_COMMUNICATION)
            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
            .build(),
        ).setAudioFormat(
          AudioFormat
            .Builder()
            .setSampleRate(rate)
            .setChannelMask(mask)
            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
            .build(),
        ).setBufferSizeInBytes(maxOf(min, rate / 50 * channels * 2 * 3))
        .setTransferMode(AudioTrack.MODE_STREAM)
        .build()
        .also { it.play() }
    } catch (e: UnsupportedOperationException) {
      Log.w(TAG, "no speaker for $rate Hz, $channels channels", e)
      null
    }
  }

  fun outputs(): List<String> =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      audio.availableCommunicationDevices.mapNotNull { outputOf(it.type) }.distinct()
    } else {
      listOf(EARPIECE, SPEAKER)
    }

  fun output(): String =
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      audio.communicationDevice?.let { outputOf(it.type) } ?: EARPIECE
    } else {
      @Suppress("DEPRECATION")
      if (audio.isSpeakerphoneOn) SPEAKER else EARPIECE
    }

  fun setOutput(output: String) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      val device = audio.availableCommunicationDevices.firstOrNull { outputOf(it.type) == output }
      if (device != null) audio.setCommunicationDevice(device) else audio.clearCommunicationDevice()
    } else {
      @Suppress("DEPRECATION")
      audio.isSpeakerphoneOn = output == SPEAKER
    }
  }

  fun close() {
    running = false
    recorder?.join()
    player.join()
    effects.forEach { it.release() }
    record?.release()
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
      audio.clearCommunicationDevice()
    } else {
      @Suppress("DEPRECATION")
      audio.isSpeakerphoneOn = false
    }
    audio.mode = AudioManager.MODE_NORMAL
  }
}

/** Rotate a plane of `width` by `height` bytes, rows `row` bytes apart, clockwise by `degrees` into `out`. */
private fun rotatePlane(
  data: ByteArray,
  width: Int,
  height: Int,
  row: Int,
  degrees: Int,
  out: ByteArray,
) {
  when (degrees) {
    90 -> for (y in 0 until height) for (x in 0 until width) out[x * height + (height - 1 - y)] = data[y * row + x]
    180 -> for (y in 0 until height) for (x in 0 until width) out[(height - 1 - y) * width + (width - 1 - x)] = data[y * row + x]
    270 -> for (y in 0 until height) for (x in 0 until width) out[(width - 1 - x) * height + y] = data[y * row + x]
    else -> for (y in 0 until height) System.arraycopy(data, y * row, out, y * width, width)
  }
}

/** A Camera2 camera for calls. It gives upright I420 frames, at most 15 a second. */
private class Camera(
  private val context: Context,
  private val front: Boolean,
  private val sensor: Int,
  private val frame: (VideoFrame) -> Unit,
) {
  private val thread = HandlerThread("camera").apply { start() }
  private val handler = Handler(thread.looper)
  private val executor = Executor { handler.post(it) }
  private var reader: ImageReader? = null
  private var camera: CameraDevice? = null
  private var session: CameraCaptureSession? = null
  private var last = 0L

  @Volatile private var closed = false

  /** The planes as read, reused for each frame. Only used on the camera thread. */
  private val planes = arrayOfNulls<ByteArray>(3)
  private val packed = arrayOfNulls<ByteArray>(3)

  fun start(
    manager: CameraManager,
    id: String,
    width: Int,
    height: Int,
    fps: Range<Int>?,
  ) {
    val reader = ImageReader.newInstance(width, height, ImageFormat.YUV_420_888, 3)
    this.reader = reader
    reader.setOnImageAvailableListener({ r ->
      r.acquireLatestImage()?.use {
        val now = System.currentTimeMillis()
        if (!closed && now - last >= FRAME_MS) {
          last = now
          frame(convert(it))
        }
      }
    }, handler)
    try {
      manager.openCamera(
        id,
        executor,
        object : CameraDevice.StateCallback() {
          override fun onOpened(device: CameraDevice) {
            if (closed) {
              device.close()
              return
            }
            camera = device
            capture(device, reader, fps)
          }

          override fun onDisconnected(device: CameraDevice) = device.close()

          override fun onError(
            device: CameraDevice,
            error: Int,
          ) {
            Log.w(TAG, "camera error $error")
            device.close()
          }
        },
      )
    } catch (e: SecurityException) {
      Log.w(TAG, "no camera", e)
    }
  }

  private fun capture(
    device: CameraDevice,
    reader: ImageReader,
    fps: Range<Int>?,
  ) {
    val request =
      device.createCaptureRequest(CameraDevice.TEMPLATE_RECORD).apply {
        addTarget(reader.surface)
        if (fps != null) set(CaptureRequest.CONTROL_AE_TARGET_FPS_RANGE, fps)
      }
    device.createCaptureSession(
      SessionConfiguration(
        SessionConfiguration.SESSION_REGULAR,
        listOf(OutputConfiguration(reader.surface)),
        executor,
        object : CameraCaptureSession.StateCallback() {
          override fun onConfigured(s: CameraCaptureSession) {
            if (closed) return
            session = s
            s.setRepeatingRequest(request.build(), null, handler)
          }

          override fun onConfigureFailed(s: CameraCaptureSession) {
            Log.w(TAG, "camera session failed")
          }
        },
      ),
    )
  }

  /** Get the clockwise rotation in degrees that makes camera images upright. It depends on how the phone is held. */
  private fun rotation(): Int {
    val display = context.getSystemService(DisplayManager::class.java).getDisplay(Display.DEFAULT_DISPLAY)
    val screen = (display?.rotation ?: 0) * 90
    return if (front) (sensor + screen) % 360 else (sensor - screen + 360) % 360
  }

  /** Convert a camera image to an upright frame. */
  private fun convert(image: Image): VideoFrame {
    val width = image.width and 1.inv()
    val height = image.height and 1.inv()
    val degrees = rotation()
    val turned = degrees == 90 || degrees == 270
    val out = arrayOfNulls<ByteArray>(3)
    image.planes.forEachIndexed { i, plane ->
      val w = if (i == 0) width else width / 2
      val h = if (i == 0) height else height / 2
      val buffer = plane.buffer
      val row = plane.rowStride
      val data = planes[i]?.takeIf { it.size >= row * h } ?: ByteArray(row * h).also { planes[i] = it }
      buffer.get(data, 0, minOf(buffer.remaining(), data.size))
      val target = ByteArray(w * h)
      if (plane.pixelStride == 1) {
        rotatePlane(data, w, h, row, degrees, target)
      } else {
        // Chroma samples of interleaved planes are `pixelStride` bytes apart. Pack them first.
        val step = plane.pixelStride
        val tight = packed[i]?.takeIf { it.size == w * h } ?: ByteArray(w * h).also { packed[i] = it }
        for (j in 0 until h) {
          for (k in 0 until w) tight[j * w + k] = data[j * row + k * step]
        }
        rotatePlane(tight, w, h, w, degrees, target)
      }
      out[i] = target
    }
    return VideoFrame(
      (if (turned) height else width).toDouble(),
      (if (turned) width else height).toDouble(),
      buffer(out[0]!!),
      buffer(out[1]!!),
      buffer(out[2]!!),
    )
  }

  fun close() {
    closed = true
    // Close the camera after the camera thread is done with the last image.
    handler.post {
      session?.close()
      camera?.close()
      reader?.close()
    }
    thread.quitSafely()
  }

  companion object {
    fun open(
      context: Context,
      front: Boolean,
      frame: (VideoFrame) -> Unit,
    ): Camera? {
      if (ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) != PackageManager.PERMISSION_GRANTED) return null
      val manager = context.getSystemService(CameraManager::class.java)
      val wanted = if (front) CameraCharacteristics.LENS_FACING_FRONT else CameraCharacteristics.LENS_FACING_BACK
      val ids = manager.cameraIdList.toList()
      val id =
        ids.firstOrNull { manager.getCameraCharacteristics(it).get(CameraCharacteristics.LENS_FACING) == wanted }
          ?: ids.firstOrNull()
          ?: return null
      val characteristics = manager.getCameraCharacteristics(id)
      val facing = characteristics.get(CameraCharacteristics.LENS_FACING)
      val sizes =
        characteristics
          .get(CameraCharacteristics.SCALER_STREAM_CONFIGURATION_MAP)
          ?.getOutputSizes(ImageFormat.YUV_420_888)
          .orEmpty()
      // Pick the size closest to 640x480, preferring 4:3.
      val size =
        sizes.minByOrNull { s ->
          abs(s.width * s.height - VIDEO_WIDTH * VIDEO_HEIGHT) +
            if (s.width * 3 == s.height * 4) 0 else VIDEO_WIDTH * VIDEO_HEIGHT
        } ?: return null
      // At most 30 fps. Prefer a wide range, as it lets auto-exposure lower the frame rate in the dark.
      val fps =
        characteristics
          .get(CameraCharacteristics.CONTROL_AE_AVAILABLE_TARGET_FPS_RANGES)
          ?.filter { it.upper <= MAX_FPS }
          ?.maxWithOrNull(compareBy<Range<Int>> { it.upper }.thenBy { -it.lower })
      val camera = Camera(context, facing == CameraCharacteristics.LENS_FACING_FRONT, characteristics.get(CameraCharacteristics.SENSOR_ORIENTATION) ?: 0, frame)
      camera.start(manager, id, size.width, size.height, fps)
      return camera
    }
  }
}

private fun buffer(bytes: ByteArray): ArrayBuffer {
  val out = ArrayBuffer.allocate(bytes.size)
  out.getBuffer(false).put(bytes)
  return out
}

class HybridMedia : HybridMediaSpec() {
  private val context get() = MediaModule.context
  private var sound: Sound? = null
  private var camera: Camera? = null

  override var onAudio: Callback<(pcm: ArrayBuffer) -> Unit>? = null
  override var onVideo: Callback<(frame: VideoFrame) -> Unit>? = null

  override fun requestPermissions(video: Boolean): Promise<Boolean> {
    val promise = Promise<Boolean>()
    val wanted = listOfNotNull(Manifest.permission.RECORD_AUDIO, if (video) Manifest.permission.CAMERA else null)
    val missing = wanted.filter { ContextCompat.checkSelfPermission(context, it) != PackageManager.PERMISSION_GRANTED }
    val activity = MediaModule.activity.get()
    if (missing.isEmpty() || activity == null) {
      promise.resolve(missing.isEmpty())
      return promise
    }
    activity.runOnUiThread {
      val key = "media.${requests.incrementAndGet()}"
      lateinit var launcher: androidx.activity.result.ActivityResultLauncher<Array<String>>
      launcher =
        activity.activityResultRegistry.register(key, ActivityResultContracts.RequestMultiplePermissions()) {
          launcher.unregister()
          promise.resolve(it[Manifest.permission.RECORD_AUDIO] != false &&
            ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
        }
      launcher.launch(missing.toTypedArray())
    }
    return promise
  }

  override fun startAudio() {
    if (sound != null) return
    sound =
      Sound(context) { pcm ->
        val bytes = ByteBuffer.allocateDirect(pcm.size * 2).order(ByteOrder.nativeOrder())
        bytes.asShortBuffer().put(pcm)
        val out = ArrayBuffer.allocate(pcm.size * 2)
        out.getBuffer(false).put(bytes)
        onAudio?.invoke(out)
      }
  }

  override fun stopAudio() {
    sound?.close()
    sound = null
  }

  override fun setMicrophone(on: Boolean) {
    sound?.microphone = on
  }

  override fun play(
    pcm: ArrayBuffer,
    channels: Double,
    rate: Double,
  ) {
    val shorts = pcm.getBuffer(false).duplicate().order(ByteOrder.nativeOrder()).asShortBuffer()
    val samples = ShortArray(shorts.remaining())
    shorts.get(samples)
    sound?.play(Played(samples, channels.toInt(), rate.toInt()))
  }

  override fun startCamera(front: Boolean): Boolean {
    stopCamera()
    camera = Camera.open(context, front) { onVideo?.invoke(it) }
    return camera != null
  }

  override fun stopCamera() {
    camera?.close()
    camera = null
  }

  override val outputs: Array<String>
    get() = (sound?.outputs() ?: emptyList()).toTypedArray()

  override var output: String
    get() = sound?.output() ?: EARPIECE
    set(value) {
      sound?.setOutput(value)
    }

  override fun toRgba(frame: VideoFrame): ArrayBuffer {
    val width = frame.width.toInt()
    val height = frame.height.toInt()
    val y = frame.y.getBuffer(false)
    val u = frame.u.getBuffer(false)
    val v = frame.v.getBuffer(false)
    val half = (width + 1) / 2
    val out = ArrayBuffer.allocate(width * height * 4)
    val rgba = out.getBuffer(false)
    for (row in 0 until height) {
      for (col in 0 until width) {
        val yy = (y.get(row * width + col).toInt() and 0xff) - 16
        val c = (row / 2) * half + col / 2
        val uu = (u.get(c).toInt() and 0xff) - 128
        val vv = (v.get(c).toInt() and 0xff) - 128
        val l = 1192 * maxOf(yy, 0)
        val r = (l + 1634 * vv) shr 10
        val g = (l - 833 * vv - 400 * uu) shr 10
        val b = (l + 2066 * uu) shr 10
        val at = (row * width + col) * 4
        rgba.put(at, r.coerceIn(0, 255).toByte())
        rgba.put(at + 1, g.coerceIn(0, 255).toByte())
        rgba.put(at + 2, b.coerceIn(0, 255).toByte())
        rgba.put(at + 3, 0xff.toByte())
      }
    }
    return out
  }

  companion object : HybridMediaSpec.Companion {
    private val requests = AtomicInteger()

    override fun constructor() = HybridMedia()
  }
}
