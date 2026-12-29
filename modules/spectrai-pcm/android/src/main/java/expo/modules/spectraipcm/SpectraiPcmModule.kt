package expo.modules.spectraipcm

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.File
import java.io.FileOutputStream
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.concurrent.atomic.AtomicBoolean

// Нативная запись PCM с микрофона (AudioRecord): без сжатия, без expo-audio.
// JS получает сырые отсчёты WAV + уровни (0..1, 10 Гц) — на них строится
// настоящая волна и будущая очистка звука (шумоподавление в JS).
class SpectraiPcmModule : Module() {
  private var recorder: AudioRecord? = null
  private var readThread: Thread? = null
  private var buffer: ByteBuffer? = null
  private var totalSamples = 0
  private var sampleRate = 44100
  private var maxSamples = 44100 * 30
  private var running = AtomicBoolean(false)
  private var levelBlocks = mutableListOf<Float>()
  private var blockAcc = 0.0
  private var blockCount = 0

  private fun stopInternal(): Map<String, Any?> {
    val wasRunning = running.getAndSet(false)
    readThread?.let { t ->
      try { t.join(1200) } catch (_: InterruptedException) {}
    }
    readThread = null
    val rec = recorder
    try { rec?.stop() } catch (_: Exception) {}
    try { rec?.release() } catch (_: Exception) {}
    recorder = null

    val durSec = totalSamples.toDouble() / sampleRate
    if (!wasRunning || totalSamples == 0) {
      return mapOf("uri" to null, "durationSec" to durSec, "sampleRate" to sampleRate, "levels" to emptyList<Double>())
    }
    val ctx = appContext.reactContext
    val bb = buffer
    var uri: String? = null
    if (ctx != null && bb != null) {
      try {
        val file = File(ctx.cacheDir, "spectrai_pcm_${System.currentTimeMillis()}.wav")
        val totalBytes = totalSamples * 2
        FileOutputStream(file).use { fos ->
          val header = ByteArray(44)
          header[0] = 'R'.code.toByte().code.toByte(); header[1] = 'I'.code.toByte().code.toByte(); header[2] = 'F'.code.toByte().code.toByte(); header[3] = 'F'.code.toByte().code.toByte()
          putIntLE(header, 4, 36 + totalBytes)
          header[8] = 'W'.code.toByte().code.toByte(); header[9] = 'A'.code.toByte().code.toByte(); header[10] = 'V'.code.toByte().code.toByte(); header[11] = 'E'.code.toByte().code.toByte()
          header[12] = 'f'.code.toByte().code.toByte(); header[13] = 'm'.code.toByte().code.toByte(); header[14] = 't'.code.toByte().code.toByte(); header[15] = ' '.code.toByte().code.toByte()
          putIntLE(header, 16, 16)
          putShortLE(header, 20, 1) // PCM
          putShortLE(header, 22, 1) // mono
          putIntLE(header, 24, sampleRate)
          putIntLE(header, 28, sampleRate * 2)
          putShortLE(header, 32, 2) // block align
          putShortLE(header, 34, 16) // bits
          header[36] = 'd'.code.toByte().code.toByte(); header[37] = 'a'.code.toByte().code.toByte(); header[38] = 't'.code.toByte().code.toByte(); header[39] = 'a'.code.toByte().code.toByte()
          putIntLE(header, 40, totalBytes)
          fos.write(header)
          fos.write(bb.array(), 0, totalBytes)
        }
        uri = "file://" + file.absolutePath
      } catch (_: Exception) {}
    }
    return mapOf(
      "uri" to uri,
      "durationSec" to durSec,
      "sampleRate" to sampleRate,
      "levels" to levelBlocks.map { it.toDouble() }
    )
  }

  private fun putIntLE(arr: ByteArray, off: Int, v: Int) {
    arr[off] = (v and 0xFF).toByte(); arr[off + 1] = ((v shr 8) and 0xFF).toByte()
    arr[off + 2] = ((v shr 16) and 0xFF).toByte(); arr[off + 3] = ((v shr 24) and 0xFF).toByte()
  }
  private fun putShortLE(arr: ByteArray, off: Int, v: Int) {
    arr[off] = (v and 0xFF).toByte(); arr[off + 1] = ((v shr 8) and 0xFF).toByte()
  }

  override fun definition() = ModuleDefinition {
    Name("SpectraiPcm")

    Function("start") { rate: Int ->
      stopInternal()
      sampleRate = rate
      maxSamples = rate * 30 // жёсткий лимит: 30 секунд
      val minBuf = AudioRecord.getMinBufferSize(rate, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
      if (minBuf <= 0) return@Function false
      val rec = AudioRecord(
        MediaRecorder.AudioSource.MIC, rate,
        AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT,
        maxOf(minBuf, rate * 4)
      )
      if (rec.state != AudioRecord.STATE_INITIALIZED) {
        rec.release()
        return@Function false
      }
      buffer = ByteBuffer.allocate(rate * 2 * 31).also { it.order(ByteOrder.LITTLE_ENDIAN) }
      totalSamples = 0
      levelBlocks = mutableListOf()
      blockAcc = 0.0
      blockCount = 0
      recorder = rec
      rec.startRecording()
      running.set(true)
      val readBuf = ShortArray(2048)
      readThread = Thread {
        while (running.get() && totalSamples < maxSamples) {
          val n = try { rec.read(readBuf, 0, readBuf.size) } catch (_: Exception) { break }
          if (n <= 0) continue
          val bb = buffer
          if (bb != null && totalSamples + n <= bb.capacity() / 2) {
            for (i in 0 until n) {
              val s = readBuf[i]
              bb.putShort(s)
              val v = s.toDouble() / 32768.0
              blockAcc += v * v
            }
          }
          totalSamples += n
          blockCount += n
          if (blockCount >= rate / 10) {
            val rms = kotlin.math.sqrt(blockAcc / blockCount)
            val db = if (rms > 0.0) 20.0 * kotlin.math.log10(rms) else -60.0
            levelBlocks.add(Math.max(0.0, Math.min(1.0, (db + 55.0) / 55.0)).toFloat())
            blockAcc = 0.0
            blockCount = 0
          }
        }
      }.also { it.start() }
      true
    }

    Function("getLevel") { -> levelBlocks.lastOrNull() ?: 0f }

    Function("stop") { -> stopInternal() }
  }
}
