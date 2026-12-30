package expo.modules.spectraipcm

import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaCodec
import android.media.MediaExtractor
import android.media.MediaFormat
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
          header[0] = 0x52; header[1] = 0x49; header[2] = 0x46; header[3] = 0x46
          putIntLE(header, 4, 36 + totalBytes)
          header[8] = 0x57; header[9] = 0x41; header[10] = 0x56; header[11] = 0x45
          header[12] = 0x66; header[13] = 0x6D; header[14] = 0x74; header[15] = 0x20
          putIntLE(header, 16, 16)
          putShortLE(header, 20, 1) // PCM
          putShortLE(header, 22, 1) // mono
          putIntLE(header, 24, sampleRate)
          putIntLE(header, 28, sampleRate * 2)
          putShortLE(header, 32, 2) // block align
          putShortLE(header, 34, 16) // bits
          header[36] = 0x64; header[37] = 0x61; header[38] = 0x74; header[39] = 0x61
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

  // Декодер аудиофайлов (m4a/AAC и др.) в WAV 16 бит моно: спектр, эффекты и очистка
  // работают с любым файлом. Возвращает WAV в cacheDir + уровни 10 Гц.
  private fun writeWavFile(bytes: ByteArray, sampleRate: Int): File? {
    val ctx = appContext.reactContext ?: return null
    return try {
      val file = File(ctx.cacheDir, "spectrai_dec_${System.currentTimeMillis()}.wav")
      FileOutputStream(file).use { fos ->
        val header = ByteArray(44)
        header[0] = 0x52; header[1] = 0x49; header[2] = 0x46; header[3] = 0x46
        putIntLE(header, 4, 36 + bytes.size)
        header[8] = 0x57; header[9] = 0x41; header[10] = 0x56; header[11] = 0x45
        header[12] = 0x66; header[13] = 0x6D; header[14] = 0x74; header[15] = 0x20
        putIntLE(header, 16, 16)
        putShortLE(header, 20, 1)
        putShortLE(header, 22, 1)
        putIntLE(header, 24, sampleRate)
        putIntLE(header, 28, sampleRate * 2)
        putShortLE(header, 32, 2)
        putShortLE(header, 34, 16)
        header[36] = 0x64; header[37] = 0x61; header[38] = 0x74; header[39] = 0x61
        putIntLE(header, 40, bytes.size)
        fos.write(header)
        fos.write(bytes)
      }
      file
    } catch (_: Exception) { null }
  }

  private fun decodeToWavInternal(uri: String, maxDurationSec: Int): Map<String, Any?> {
    val ctx = appContext.reactContext
    val empty = mapOf<String, Any?>("uri" to null, "durationSec" to 0.0, "sampleRate" to 0, "levels" to emptyList<Double>())
    if (ctx == null) return empty
    val extractor = MediaExtractor()
    val mono = java.io.ByteArrayOutputStream()
    var sampleRate = 44100
    var channels = 1
    try {
      try {
        extractor.setDataSource(uri)
      } catch (_: Exception) {
        extractor.setDataSource(ctx, android.net.Uri.parse(uri))
      }
      var trackIdx = -1
      var fmt: MediaFormat? = null
      for (i in 0 until extractor.trackCount) {
        val f = extractor.getTrackFormat(i)
        val mime = f.getString(MediaFormat.KEY_MIME)
        if (mime != null && mime.startsWith("audio/")) { trackIdx = i; fmt = f; break }
      }
      if (trackIdx < 0 || fmt == null) { extractor.release(); return empty }
      sampleRate = if (fmt.containsKey(MediaFormat.KEY_SAMPLE_RATE)) fmt.getInteger(MediaFormat.KEY_SAMPLE_RATE) else 44100
      channels = if (fmt.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) fmt.getInteger(MediaFormat.KEY_CHANNEL_COUNT) else 1
      extractor.selectTrack(trackIdx)
      val mime = fmt.getString(MediaFormat.KEY_MIME) ?: "audio/mpeg"
      val dec = MediaCodec.createDecoderByType(mime)
      dec.configure(fmt, null, null, 0)
      dec.start()
      val info = MediaCodec.BufferInfo()
      var inputDone = false
      var outputDone = false
      var retries = 0
      val maxBytes = sampleRate.toLong() * 2L * maxDurationSec
      val startedAt = System.currentTimeMillis()
      while (!outputDone) {
        if (!inputDone) {
          val inIdx = dec.dequeueInputBuffer(10000)
          if (inIdx >= 0) {
            val ib = dec.getInputBuffer(inIdx)
            val n = if (ib != null) extractor.readSampleData(ib, 0) else -1
            if (n < 0) {
              dec.queueInputBuffer(inIdx, 0, 0, 0, MediaCodec.BUFFER_FLAG_END_OF_STREAM)
              inputDone = true
            } else {
              dec.queueInputBuffer(inIdx, 0, n, extractor.sampleTime, 0)
              extractor.advance()
            }
          }
        }
        val outIdx = dec.dequeueOutputBuffer(info, 10000)
        if (outIdx >= 0) {
          retries = 0
          val ob = dec.getOutputBuffer(outIdx)
          if (ob != null && info.size > 0) {
            ob.position(info.offset)
            ob.limit(info.offset + info.size)
            val of = dec.outputFormat
            val pcmEnc = if (of.containsKey(MediaFormat.KEY_PCM_ENCODING)) of.getInteger(MediaFormat.KEY_PCM_ENCODING) else AudioFormat.ENCODING_PCM_16BIT
            if (pcmEnc == AudioFormat.ENCODING_PCM_FLOAT) {
              val fb = ob.order(java.nio.ByteOrder.LITTLE_ENDIAN).asFloatBuffer()
              val samples = fb.remaining() / channels
              val sb = java.nio.ByteBuffer.allocate(samples * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN)
              for (s in 0 until samples) {
                var sum = 0f
                for (c in 0 until channels) sum += fb.get()
                val v = ((sum / channels) * 32768f).toInt().coerceIn(-32768, 32767)
                sb.putShort(v.toShort())
              }
              mono.write(sb.array())
            } else if (pcmEnc == AudioFormat.ENCODING_PCM_16BIT) {
              ob.order(java.nio.ByteOrder.LITTLE_ENDIAN)
              val samples = ob.remaining() / 2 / channels
              val sb = java.nio.ByteBuffer.allocate(samples * 2).order(java.nio.ByteOrder.LITTLE_ENDIAN)
              for (s in 0 until samples) {
                if (channels == 1) {
                  sb.putShort(ob.getShort())
                } else {
                  var sum = 0
                  for (c in 0 until channels) sum += ob.getShort().toInt()
                  sb.putShort((sum / channels).coerceIn(-32768, 32767).toShort())
                }
              }
              mono.write(sb.array())
            }
          }
          dec.releaseOutputBuffer(outIdx, false)
          if (info.flags and MediaCodec.BUFFER_FLAG_END_OF_STREAM != 0) outputDone = true
        } else if (outIdx == MediaCodec.INFO_OUTPUT_FORMAT_CHANGED) {
          val of = dec.outputFormat
          if (of.containsKey(MediaFormat.KEY_SAMPLE_RATE)) sampleRate = of.getInteger(MediaFormat.KEY_SAMPLE_RATE)
          if (of.containsKey(MediaFormat.KEY_CHANNEL_COUNT)) channels = of.getInteger(MediaFormat.KEY_CHANNEL_COUNT)
        } else if (inputDone) {
          retries++
          if (retries > 120) outputDone = true
        }
        if (mono.size() >= maxBytes) outputDone = true
        if (System.currentTimeMillis() - startedAt > 25000) outputDone = true
      }
      dec.stop()
      dec.release()
    } catch (e: Exception) {
      mono.reset()
    } finally {
      try { extractor.release() } catch (_: Exception) {}
    }
    val bytes = mono.toByteArray()
    val totalSamples = bytes.size / 2
    val durSec = if (sampleRate > 0) totalSamples.toDouble() / sampleRate else 0.0
    if (totalSamples < sampleRate / 4) {
      return mapOf("uri" to null, "durationSec" to durSec, "sampleRate" to sampleRate, "levels" to emptyList<Double>())
    }
    val levels = mutableListOf<Double>()
    val per = (sampleRate / 10).coerceAtLeast(1)
    var i = 0
    while (i < totalSamples) {
      val end = minOf(i + per, totalSamples)
      var acc = 0.0
      var cnt = 0
      while (i < end) {
        val v = (((bytes[i * 2].toInt() and 0xFF) or ((bytes[i * 2 + 1].toInt() and 0xFF) shl 8)).toShort()).toDouble() / 32768.0
        acc += v * v
        cnt++
        i++
      }
      val rms = kotlin.math.sqrt(acc / cnt)
      val db = if (rms > 0.0) 20.0 * kotlin.math.log10(rms) else -60.0
      levels.add(Math.max(0.0, Math.min(1.0, (db + 55.0) / 55.0)))
    }
    val file = writeWavFile(bytes, sampleRate)
    return mapOf(
      "uri" to (file?.let { "file://" + it.absolutePath }),
      "durationSec" to durSec,
      "sampleRate" to sampleRate,
      "levels" to levels
    )
  }

  override fun definition() = ModuleDefinition {
    Name("SpectraiPcm")

    AsyncFunction("decodeToWav") { uri: String, maxDurationSec: Int ->
      decodeToWavInternal(uri, maxDurationSec)
    }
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
