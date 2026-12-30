import React, { useState, useRef, useEffect, useCallback, useMemo } from 'react';
import { View, Text, Pressable, StyleSheet, ScrollView, Platform, PanResponder, Image as RNImage } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useRouter, useLocalSearchParams } from 'expo-router';
import { MaterialIcons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import * as Sharing from 'expo-sharing';
import * as FileSystem from 'expo-file-system';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import { Skia, ImageFormat, AlphaType, ColorType } from '@shopify/react-native-skia';
import { colors, spacing, borderRadius } from '@/constants/theme';
import { diagLog } from '@/services/diagnostics';
import { useLanguage } from '@/hooks/useLanguage';
import { useAlert } from '@/template';
import { DragSlider } from '@/components/common/DragSlider';
import { addPhotoToSet, addPhotoSet, savePhotoPreset, deletePhotoPreset, usePhotoStore } from '@/services/photoStore';

interface Tool {
  id: string;
  labelKey: string;
  icon: keyof typeof MaterialIcons.glyphMap;
  min: number;
  max: number;
  default: number;
}

const TOOLS: Tool[] = [
  { id: 'brightness', labelKey: 'photo.toolBrightness', icon: 'brightness-6', min: -100, max: 100, default: 0 },
  { id: 'contrast', labelKey: 'photo.toolContrast', icon: 'contrast', min: -100, max: 100, default: 0 },
  { id: 'saturation', labelKey: 'photo.toolSaturation', icon: 'palette', min: -100, max: 100, default: 0 },
  { id: 'sharpen', labelKey: 'photo.toolSharpen', icon: 'blur-off', min: 0, max: 100, default: 0 },
  { id: 'denoise', labelKey: 'photo.toolDenoise', icon: 'auto-fix-high', min: 0, max: 100, default: 0 },
];

const FILTERS = ['normal', 'mono', 'sepia', 'vivid', 'cool', 'warm', 'noir'];

// Фильтры — это честная замена коррекций целиком: пиксели реально меняются,
// а шаг попадает в историю (undo/redo работает).
const PRESETS: Record<string, Record<string, number>> = {
  normal: {},
  mono: {},
  sepia: {},
  vivid: { contrast: 12 },
  cool: {},
  warm: {},
  noir: {},
};

const NEUTRAL: Record<string, number> = { brightness: 0, contrast: 0, saturation: 0, sharpen: 0, denoise: 0 };

const FALLBACK_URI = 'https://images.unsplash.com/photo-1502685104226-ee32379fefbe?w=800';

type Bitmap = { data: Uint8Array; width: number; height: number };

interface FaceBox {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  confidence: number;
  source: 'auto' | 'manual';
  rot: number;
}

interface Snapshot {
  adjustments: Record<string, number>;
  filter: string;
  rotation: number;
  flipH: boolean;
}

// ---- base64 ----
const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
const B64_REV: Record<string, number> = (() => {
  const m: Record<string, number> = {};
  for (let i = 0; i < B64_CHARS.length; i++) m[B64_CHARS[i]] = i;
  return m;
})();

function bytesToBase64(bytes: Uint8Array): string {
  const chunks: string[] = [];
  const len = bytes.length;
  let i = 0;
  for (; i + 2 < len; i += 3) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8) | bytes[i + 2];
    chunks.push(B64_CHARS[(n >> 18) & 63], B64_CHARS[(n >> 12) & 63], B64_CHARS[(n >> 6) & 63], B64_CHARS[n & 63]);
  }
  if (len - i === 1) {
    const n = bytes[i] << 16;
    chunks.push(B64_CHARS[(n >> 18) & 63], B64_CHARS[(n >> 12) & 63], '==');
  } else if (len - i === 2) {
    const n = (bytes[i] << 16) | (bytes[i + 1] << 8);
    chunks.push(B64_CHARS[(n >> 18) & 63], B64_CHARS[(n >> 12) & 63], B64_CHARS[(n >> 6) & 63], '=');
  }
  return chunks.join('');
}

function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let o = 0;
  let buf = 0;
  let bits = 0;
  for (let i = 0; i < clean.length; i++) {
    buf = (buf << 6) | B64_REV[clean[i]];
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      out[o++] = (buf >> bits) & 0xff;
    }
  }
  return out.subarray(0, o);
}

// ---- пиксельные операции ----
function clamp8(v: number) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function resizeBitmap(src: Bitmap, maxSide: number): Bitmap {
  const scale = Math.min(1, maxSide / Math.max(src.width, src.height));
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const sy = Math.min(src.height - 1, Math.floor((y + 0.5) / scale - 0.5));
    for (let x = 0; x < w; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x + 0.5) / scale - 0.5));
      const si = (sy * src.width + sx) * 4;
      const di = (y * w + x) * 4;
      out[di] = src.data[si];
      out[di + 1] = src.data[si + 1];
      out[di + 2] = src.data[si + 2];
      out[di + 3] = 255;
    }
  }
  return { data: out, width: w, height: h };
}

// Честные цветовые эффекты фильтров: сепия, моно, нуар, хроматика, холод, тепло
function applyColorFilter(src: Bitmap, filter: string): Bitmap {
  if (!filter || filter === 'normal') return src;
  const { data, width, height } = src;
  const out = new Uint8Array(data.length);
  const n = width * height;
  for (let i = 0; i < n; i++) {
    const di = i * 4;
    const r0 = data[di];
    const g0 = data[di + 1];
    const b0 = data[di + 2];
    const luma = 0.299 * r0 + 0.587 * g0 + 0.114 * b0;
    let r: number;
    let g: number;
    let b: number;
    if (filter === 'mono') {
      r = luma; g = luma; b = luma;
    } else if (filter === 'noir') {
      r = (luma - 128) * 1.35 + 118;
      g = r; b = r;
    } else if (filter === 'sepia') {
      r = luma * 1.08 + 14;
      g = luma * 0.96 + 5;
      b = luma * 0.72;
    } else if (filter === 'cool') {
      r = r0 * 0.93;
      g = g0 * 0.99;
      b = b0 * 1.1 + 8;
    } else if (filter === 'warm') {
      r = r0 * 1.07 + 8;
      g = g0 * 1.01;
      b = b0 * 0.9;
    } else if (filter === 'vivid') {
      r = luma + (r0 - luma) * 1.4;
      g = luma + (g0 - luma) * 1.4;
      b = luma + (b0 - luma) * 1.4;
    } else {
      r = r0; g = g0; b = b0;
    }
    out[di] = clamp8(r);
    out[di + 1] = clamp8(g);
    out[di + 2] = clamp8(b);
    out[di + 3] = data[di + 3] || 255;
  }
  return { data: out, width, height };
}

function applyAdjustments(src: Bitmap, adj: Record<string, number>): Bitmap {
  const { data, width, height } = src;
  const out = new Uint8Array(data.length);
  const brightness = (adj.brightness || 0) * 1.28;
  const contrast = 1 + (adj.contrast || 0) / 100;
  const saturation = 1 + (adj.saturation || 0) / 100;
  const n = width * height;
  const hasTone = brightness !== 0 || contrast !== 1 || saturation !== 1;
  if (hasTone) {
    for (let i = 0; i < n; i++) {
      const di = i * 4;
      let r = data[di] + brightness;
      let g = data[di + 1] + brightness;
      let b = data[di + 2] + brightness;
      r = (r - 128) * contrast + 128;
      g = (g - 128) * contrast + 128;
      b = (b - 128) * contrast + 128;
      if (saturation !== 1) {
        const luma = 0.299 * r + 0.587 * g + 0.114 * b;
        r = luma + (r - luma) * saturation;
        g = luma + (g - luma) * saturation;
        b = luma + (b - luma) * saturation;
      }
      out[di] = clamp8(r);
      out[di + 1] = clamp8(g);
      out[di + 2] = clamp8(b);
      out[di + 3] = 255;
    }
  } else {
    out.set(data);
  }
  return { data: out, width, height };
}

function blur3(src: Bitmap): Bitmap {
  const { data, width, height } = src;
  const out = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - 1);
    const y1 = Math.min(height - 1, y + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - 1);
      const x1 = Math.min(width - 1, x + 1);
      let r = 0;
      let g = 0;
      let b = 0;
      let cnt = 0;
      for (let yy = y0; yy <= y1; yy++) {
        const row = yy * width;
        for (let xx = x0; xx <= x1; xx++) {
          const di = (row + xx) * 4;
          r += data[di];
          g += data[di + 1];
          b += data[di + 2];
          cnt++;
        }
      }
      const di = (y * width + x) * 4;
      out[di] = r / cnt;
      out[di + 1] = g / cnt;
      out[di + 2] = b / cnt;
      out[di + 3] = 255;
    }
  }
  return { data: out, width, height };
}

function mixInto(dst: Bitmap, blur: Bitmap, k: number): Bitmap {
  const out = new Uint8Array(dst.data.length);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = clamp8(dst.data[i] + (blur.data[i] - dst.data[i]) * k);
    out[i + 1] = clamp8(dst.data[i + 1] + (blur.data[i + 1] - dst.data[i + 1]) * k);
    out[i + 2] = clamp8(dst.data[i + 2] + (blur.data[i + 2] - dst.data[i + 2]) * k);
    out[i + 3] = 255;
  }
  return { data: out, width: dst.width, height: dst.height };
}

function unsharpInto(src: Bitmap, blur: Bitmap, k: number): Bitmap {
  const out = new Uint8Array(src.data.length);
  for (let i = 0; i < out.length; i += 4) {
    out[i] = clamp8(src.data[i] + (src.data[i] - blur.data[i]) * k);
    out[i + 1] = clamp8(src.data[i + 1] + (src.data[i + 1] - blur.data[i + 1]) * k);
    out[i + 2] = clamp8(src.data[i + 2] + (src.data[i + 2] - blur.data[i + 2]) * k);
    out[i + 3] = 255;
  }
  return { data: out, width: src.width, height: src.height };
}

function applyDetail(src: Bitmap, sharpen: number, denoise: number): Bitmap {
  let cur = src;
  const d = denoise / 100;
  if (d > 0.001) {
    const bl = blur3(cur);
    cur = mixInto(cur, bl, d * 0.6);
  }
  const s = sharpen / 100;
  if (s > 0.001) {
    const bl = blur3(cur);
    cur = unsharpInto(cur, bl, s * 1.4);
  }
  return cur;
}

function rotateBitmap(src: Bitmap, deg: number): Bitmap {
  const steps = ((((deg % 360) + 360) % 360) / 90) | 0;
  let cur = src;
  for (let step = 0; step < steps; step++) {
    const { data, width, height } = cur;
    const out = new Uint8Array(data.length);
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const si = (y * width + x) * 4;
        const di = (x * height + (height - 1 - y)) * 4;
        out[di] = data[si];
        out[di + 1] = data[si + 1];
        out[di + 2] = data[si + 2];
        out[di + 3] = 255;
      }
    }
    cur = { data: out, width: height, height: width };
  }
  return cur;
}

function flipBitmap(src: Bitmap): Bitmap {
  const { data, width, height } = src;
  const out = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const si = (y * width + x) * 4;
      const di = (y * width + (width - 1 - x)) * 4;
      out[di] = data[si];
      out[di + 1] = data[si + 1];
      out[di + 2] = data[si + 2];
      out[di + 3] = 255;
    }
  }
  return { data: out, width, height };
}

function cropBitmap(src: Bitmap, cx: number, cy: number, cw: number, ch: number): Bitmap {
  const x0 = Math.max(0, Math.min(src.width - 1, cx));
  const y0 = Math.max(0, Math.min(src.height - 1, cy));
  const w = Math.max(1, Math.min(src.width - x0, cw));
  const h = Math.max(1, Math.min(src.height - y0, ch));
  const out = new Uint8Array(w * h * 4);
  for (let y = 0; y < h; y++) {
    const srcStart = ((y0 + y) * src.width + x0) * 4;
    out.set(src.data.subarray(srcStart, srcStart + w * 4), y * w * 4);
  }
  return { data: out, width: w, height: h };
}

// Временная диагностика (убрать после устранения пустого превью):
// показывает сигнатуру JPEG, среднюю яркость пикселей и тайминги стадий.
function bytesToHexPrefix(bytes: Uint8Array, n: number): string {
  let s = '';
  const m = Math.min(n, bytes.length);
  for (let i = 0; i < m; i++) s += (bytes[i] & 0xff).toString(16).padStart(2, '0');
  return s;
}
function bitmapAvg(bmp: Bitmap): string {
  const data = bmp.data;
  let r = 0, g = 0, b = 0, n = 0;
  let mn = 255, mx = 0;
  const step = Math.max(4, Math.floor((data.length / 4) / 2000)) * 4;
  for (let i = 0; i + 2 < data.length; i += step) {
    r += data[i]; g += data[i + 1]; b += data[i + 2]; n++;
    if (data[i] < mn) mn = data[i];
    if (data[i] > mx) mx = data[i];
  }
  return n ? `avg:${Math.round(r / n)},${Math.round(g / n)},${Math.round(b / n)}/spr:${mx - mn}` : 'empty';
}

// Авто-коррекция по гистограмме люмы: подбирает яркость и контраст
// по тем же формулам, по которым работает рендер (b*1.28, k=1+c/100).
function autoToneValues(bmp: Bitmap): { brightness: number; contrast: number } | null {
  const data = bmp.data;
  const count_total = data.length / 4;
  if (count_total < 16) return null;
  const hist = new Uint32Array(256);
  const step = Math.max(4, Math.floor(count_total / 20000)) * 4;
  let counted = 0;
  for (let i = 0; i + 2 < data.length; i += step) {
    const l = (0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2]) | 0;
    hist[l]++;
    counted++;
  }
  if (!counted) return null;
  const pct = (p: number) => {
    const target = Math.round(counted * p);
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= target) return v;
    }
    return 255;
  };
  const lo = pct(0.02);
  const hi = pct(0.98);
  const mid = pct(0.5);
  const shift = 128 - mid;
  const brightness = Math.max(-100, Math.min(100, Math.round(shift / 1.28)));
  const effShift = brightness * 1.28;
  const span = hi - lo;
  if (span < 8) return { brightness, contrast: 0 };
  const kHi = hi + effShift > 128 ? 127 / (hi + effShift - 128) : 2;
  const kLo = lo + effShift < 128 ? -120 / (lo + effShift - 128) : 2;
  let k = Math.min(kHi, kLo);
  k = Math.max(1, Math.min(2, k));
  const contrast = Math.round((k - 1) * 100);
  return { brightness, contrast };
}

async function encodeBitmapJpeg(bmp: Bitmap, quality: number): Promise<Uint8Array> {
  const skData = Skia.Data.fromBytes(bmp.data);
  const image = Skia.Image.MakeImage(
    { width: bmp.width, height: bmp.height, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul },
    skData,
    bmp.width * 4
  );
  if (!image) throw new Error('skia-makeimage');
  const bytes = image.encodeToBytes(ImageFormat.JPEG, quality);
  if (!bytes || bytes.length === 0) throw new Error('skia-encode');
  return bytes;
}

// Нативное декодирование файла в пиксели RGBA — быстро и без капризов Hermes.
async function decodeImageToBitmap(uri: string): Promise<Bitmap> {
  const data = await Skia.Data.fromURI(uri);
  const image = Skia.Image.MakeImageFromEncoded(data);
  if (!image) throw new Error('skia-decode');
  const info = image.getImageInfo();
  const w = info.width, h = info.height;
  if (!w || !h) throw new Error('skia-dims');
  const pixels = image.readPixels(0, 0, { width: w, height: h, colorType: ColorType.RGBA_8888, alphaType: AlphaType.Unpremul });
  if (!pixels) throw new Error('skia-pixels');
  const arr = pixels instanceof Uint8Array ? pixels : new Uint8Array(pixels);
  if (arr.length < w * h * 4) throw new Error('skia-short');
  return { data: arr, width: w, height: h };
}

async function writeJpegFile(fileUri: string, bmp: Bitmap, quality: number) {
  const raw = await encodeBitmapJpeg(bmp, quality);
  await FileSystem.writeAsStringAsync(fileUri, bytesToBase64(raw), {
    encoding: FileSystem.EncodingType.Base64,
  });
}

// ---- поиск лиц (эвристика по оттенку кожи + связные компоненты) ----
// Честно приблизительный: находит пятна оттенка кожи и отбирает по форме.
// Лучше работает на крупных лицах при ровном свете.
function detectFaces(bmp: Bitmap): FaceBox[] {
  const { data, width, height } = bmp;
  const total = width * height;
  const mask = new Uint8Array(total);
  let skinCount = 0;
  for (let i = 0; i < total; i++) {
    const di = i * 4;
    const r = data[di];
    const g = data[di + 1];
    const b = data[di + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    if (r > 95 && g > 40 && b > 20 && max - min > 15 && Math.abs(r - g) > 15 && r > g && r > b) {
      mask[i] = 1;
      skinCount++;
    }
  }
  if (skinCount < total * 0.002) return [];
  const visited = new Uint8Array(total);
  const stack = new Int32Array(total);
  const found: { x: number; y: number; w: number; h: number; confidence: number }[] = [];
  const minCount = Math.max(50, total * 0.003);
  for (let seed = 0; seed < total; seed++) {
    if (!mask[seed] || visited[seed]) continue;
    let sp = 0;
    stack[sp++] = seed;
    visited[seed] = 1;
    let count = 0;
    let x0 = width;
    let x1 = 0;
    let y0 = height;
    let y1 = 0;
    while (sp > 0) {
      const p = stack[--sp];
      const px = p % width;
      const py = (p - px) / width;
      count++;
      if (px < x0) x0 = px;
      if (px > x1) x1 = px;
      if (py < y0) y0 = py;
      if (py > y1) y1 = py;
      if (px > 0) {
        const q = p - 1;
        if (mask[q] && !visited[q]) {
          visited[q] = 1;
          stack[sp++] = q;
        }
      }
      if (px < width - 1) {
        const q = p + 1;
        if (mask[q] && !visited[q]) {
          visited[q] = 1;
          stack[sp++] = q;
        }
      }
      if (py > 0) {
        const q = p - width;
        if (mask[q] && !visited[q]) {
          visited[q] = 1;
          stack[sp++] = q;
        }
      }
      if (py < height - 1) {
        const q = p + width;
        if (mask[q] && !visited[q]) {
          visited[q] = 1;
          stack[sp++] = q;
        }
      }
    }
    const w = x1 - x0 + 1;
    const h = y1 - y0 + 1;
    if (count < minCount || w < 10 || h < 10) continue;
    const fill = count / (w * h);
    const aspect = h / w;
    const areaFrac = (w * h) / total;
    if (fill < 0.28) continue;
    if (aspect < 0.5 || aspect > 2.3) continue;
    if (areaFrac > 0.5) continue;
    const confidence = Math.max(0.3, Math.min(0.95, fill * 1.4));
    const ex = w * 0.12;
    const ey = h * 0.12;
    const fx0 = Math.max(0, x0 - ex);
    const fy0 = Math.max(0, y0 - ey);
    const fx1 = Math.min(width - 1, x1 + ex);
    const fy1 = Math.min(height - 1, y1 + ey);
    found.push({
      x: fx0 / width,
      y: fy0 / height,
      w: (fx1 - fx0 + 1) / width,
      h: (fy1 - fy0 + 1) / height,
      confidence,
    });
  }
  found.sort((a, b) => b.w * b.h - a.w * a.h);
  return found.slice(0, 12).map((f, i) => ({
    id: `face_${Date.now()}_${i}`,
    x: f.x,
    y: f.y,
    w: f.w,
    h: f.h,
    confidence: f.confidence,
    source: 'auto' as const,
    rot: 0,
  }));
}

export default function PhotoEditorScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { t } = useLanguage();
  const { showAlert } = useAlert();
  const params = useLocalSearchParams<{ source?: string; uri?: string; frameNum?: string; frameId?: string }>();
  const { presets } = usePhotoStore();

  const [adjustments, setAdjustments] = useState<Record<string, number>>({ ...NEUTRAL });
  const [selectedFilter, setSelectedFilter] = useState<string>('normal');
  const [rotation, setRotation] = useState(0);
  const [flipH, setFlipH] = useState(false);
  const [activeTool, setActiveTool] = useState<string>('brightness');
  const [panel, setPanel] = useState<'sliders' | 'faces'>('sliders');
  const [busy, setBusy] = useState(true);
  const [pixelOk, setPixelOk] = useState(false);
  const [saving, setSaving] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [faces, setFaces] = useState<FaceBox[]>([]);
  const [activeFaceId, setActiveFaceId] = useState<string | null>(null);
  const [previewUri, setPreviewUri] = useState<string>('');
  const [renderError, setRenderError] = useState<string | null>(null);
  const encSeqRef = useRef(0);
  const [imgAspect, setImgAspect] = useState(0.75);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [histTick, setHistTick] = useState(0);
  const [drawRect, setDrawRect] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);

  const currentUri = params.uri || '';
  // Кадр пришёл только что из камеры (с номером) — заголовок и подсказки другие
  const isNew = params.frameNum != null && params.frameNum !== '';
  const currentTool = TOOLS.find((tool) => tool.id === activeTool);

  const baseRef = useRef<Bitmap | null>(null);
  const previewBaseRef = useRef<Bitmap | null>(null);
  const processedRef = useRef<Bitmap | null>(null);
  const adjRef = useRef(adjustments);
  adjRef.current = adjustments;
  const filterRef = useRef(selectedFilter);
  filterRef.current = selectedFilter;
  const rotRef = useRef(rotation);
  rotRef.current = rotation;
  const flipRef = useRef(flipH);
  flipRef.current = flipH;
  const panelRef = useRef(panel);
  panelRef.current = panel;
  const drawRectRef = useRef(drawRect);
  drawRectRef.current = drawRect;
  const faceIdRef = useRef(1);
  const prevPreviewUriRef = useRef<string>('');
  const renderErrShownRef = useRef(false);
  const renderTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hiResTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hiResCapRef = useRef(2400);
  const lastZoomLogRef = useRef('');
  const [zoom, setZoom] = useState({ scale: 1, x: 0, y: 0 });
  const [originalUri, setOriginalUri] = useState('');
  const [originalHold, setOriginalHold] = useState(false);
  const origHoldTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const originalHoldRef = useRef(false);
  const holdStartRef = useRef<{ x: number; y: number } | null>(null);
  const prevOriginalUriRef = useRef<string>('');
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const pinchRef = useRef<{ dist: number; scale: number; cx: number; cy: number; ox: number; oy: number } | null>(null);
  const panLastRef = useRef<{ x: number; y: number } | null>(null);
  const offsetRef = useRef({ x: 0, y: 0 });
  const tapRef = useRef({ time: 0, x: 0, y: 0 });
  const aliveRef = useRef(true);
  const histRef = useRef<{ states: Snapshot[]; idx: number }>({ states: [], idx: -1 });
  const faceThumbsRef = useRef<Map<string, string>>(new Map());

  // ---- загрузка и подготовка битмапов ----
    // ---- зум превью: пинч двумя пальцами, пан одним, двойной тап — сброс/увеличение ----
  const resetZoom = useCallback(() => {
    setZoom({ scale: 1, x: 0, y: 0 });
    pinchRef.current = null;
    panLastRef.current = null;
  }, []);

  // Клампинг: при увеличении картинка не выезжает за рамки области превью
  const clampZoom = useCallback((z: { scale: number; x: number; y: number }) => {
    if (!box.w || !box.h || !imgAspect) return z;
    const rot = ((rotRef.current % 360) + 360) % 360;
    const aspect = rot === 90 || rot === 270 ? 1 / imgAspect : imgAspect;
    const s = z.scale;
    const fitW = aspect >= box.w / box.h ? box.w : box.h * aspect;
    const fitH = aspect >= box.w / box.h ? box.w / aspect : box.h;
    const maxX = s * fitW >= box.w ? (s * fitW - box.w) / 2 : 0;
    const maxY = s * fitH >= box.h ? (s * fitH - box.h) / 2 : 0;
    return {
      scale: z.scale,
      x: Math.max(-maxX, Math.min(maxX, z.x)),
      y: Math.max(-maxY, Math.min(maxY, z.y)),
    };
  }, [box.w, box.h, imgAspect]);
  // PanResponder создаётся один раз и захватывает замыкание первого рендера,
  // где box/imgAspect ещё пустые — поэтому кламп через ref с актуальной версией.
  const clampZoomRef = useRef<(z: { scale: number; x: number; y: number }) => { scale: number; x: number; y: number }>(
    (z) => z
  );
  clampZoomRef.current = clampZoom;

  const zoomResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => panelRef.current === 'sliders',
      onMoveShouldSetPanResponder: (e) =>
        panelRef.current === 'sliders' &&
        (e.nativeEvent.touches.length > 1 || zoomRef.current.scale > 1),
      onPanResponderGrant: (e) => {
        if (panelRef.current !== 'sliders') return;
        offsetRef.current = { x: e.nativeEvent.pageX - e.nativeEvent.locationX, y: e.nativeEvent.pageY - e.nativeEvent.locationY };
        const touches = e.nativeEvent.touches;
        if (touches.length === 1) {
          if (origHoldTimerRef.current) clearTimeout(origHoldTimerRef.current);
          holdStartRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
          origHoldTimerRef.current = setTimeout(() => {
            originalHoldRef.current = true;
            setOriginalHold(true);
          }, 180);
        }
        if (touches.length > 1) {
          if (origHoldTimerRef.current) { clearTimeout(origHoldTimerRef.current); origHoldTimerRef.current = null; holdStartRef.current = null; }
          if (hiResTimerRef.current) { clearTimeout(hiResTimerRef.current); hiResTimerRef.current = null; }
          const a = touches[0];
          const b = touches[1];
          const dist = Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
          const z = zoomRef.current;
          pinchRef.current = {
            dist,
            scale: z.scale,
            cx: (a.pageX + b.pageX) / 2 - offsetRef.current.x,
            cy: (a.pageY + b.pageY) / 2 - offsetRef.current.y,
            ox: z.x,
            oy: z.y,
          };
        }
      },
      onPanResponderMove: (e) => {
        if (panelRef.current !== 'sliders') return;
        const touches = e.nativeEvent.touches;
        const hs = holdStartRef.current;
        if (origHoldTimerRef.current && hs) {
          if (Math.hypot(e.nativeEvent.pageX - hs.x, e.nativeEvent.pageY - hs.y) > 10) {
            clearTimeout(origHoldTimerRef.current);
            origHoldTimerRef.current = null;
            holdStartRef.current = null;
          }
        } else if (originalHoldRef.current) {
          originalHoldRef.current = false;
          setOriginalHold(false);
        }
        if (touches.length > 1) {
          if (!pinchRef.current) {
            // На Android, если первый палец был положен до захвата, grant со вторым пальцем
            // не приходит — инициализируем пинч прямо здесь.
            const z0 = zoomRef.current;
            const d0 = Math.max(20, Math.hypot(touches[1].pageX - touches[0].pageX, touches[1].pageY - touches[0].pageY));
            pinchRef.current = {
              dist: d0,
              scale: z0.scale,
              cx: (touches[0].pageX + touches[1].pageX) / 2 - offsetRef.current.x,
              cy: (touches[0].pageY + touches[1].pageY) / 2 - offsetRef.current.y,
              ox: z0.x,
              oy: z0.y,
            };
          }
          const p = pinchRef.current;
          if (!p) return;
          const a = touches[0];
          const b = touches[1];
          const dist = Math.hypot(b.pageX - a.pageX, b.pageY - a.pageY);
          const scale = Math.max(1, Math.min(16, p.scale * (dist / Math.max(20, p.dist))));
          const cx = (a.pageX + b.pageX) / 2 - offsetRef.current.x;
          const cy = (a.pageY + b.pageY) / 2 - offsetRef.current.y;
          const k = scale / p.scale;
          setZoom(clampZoomRef.current({ scale, x: cx - (p.cx - p.ox) * k, y: cy - (p.cy - p.oy) * k }));
        } else if (zoomRef.current.scale > 1) {
          const last = panLastRef.current;
          if (last) {
            const z = zoomRef.current;
            setZoom(clampZoomRef.current({ ...z, x: z.x + (e.nativeEvent.pageX - last.x), y: z.y + (e.nativeEvent.pageY - last.y) }));
          }
          panLastRef.current = { x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
        }
      },
      onPanResponderRelease: (e) => {
        pinchRef.current = null;
        panLastRef.current = null;
        if (zoomRef.current.scale > 1.02) {
          if (hiResTimerRef.current) clearTimeout(hiResTimerRef.current);
          hiResTimerRef.current = setTimeout(() => { hiResTimerRef.current = null; void renderPreviewNow(true); }, 400);
        }
        if (origHoldTimerRef.current) {
          clearTimeout(origHoldTimerRef.current);
          origHoldTimerRef.current = null;
        }
        originalHoldRef.current = false;
        holdStartRef.current = null;
        setOriginalHold(false);
        const zoomLog = `zoom s:${zoomRef.current.scale.toFixed(2)} x:${Math.round(zoomRef.current.x)} y:${Math.round(zoomRef.current.y)}`;
        if (zoomLog !== lastZoomLogRef.current) {
          lastZoomLogRef.current = zoomLog;
          diagLog('photo', zoomLog);
        }
        if (zoomRef.current.scale <= 1.02) {
          setZoom({ scale: 1, x: 0, y: 0 });
          const now = Date.now();
          const lt = tapRef.current;
          if (now - lt.time < 320 && Math.hypot(e.nativeEvent.pageX - lt.x, e.nativeEvent.pageY - lt.y) < 28) {
            setZoom(clampZoomRef.current({ scale: 3, x: 0, y: 0 }));
            tapRef.current = { time: 0, x: 0, y: 0 };
          } else {
            tapRef.current = { time: now, x: e.nativeEvent.pageX, y: e.nativeEvent.pageY };
          }
        }
      },
    })
  ).current;

useEffect(() => {
    aliveRef.current = true;
    let cancelled = false;
    histRef.current = { states: [], idx: -1 };
    setFaces([]);
    faceThumbsRef.current = new Map();
    resetZoom();
    renderErrShownRef.current = false;
    setRenderError(null);
    (async () => {
      try {
        diagLog('photo', `open:${currentUri.slice(-48)}`);
        if (Platform.OS === 'web' || !currentUri || !/^file:/.test(currentUri)) {
          setPixelOk(false);
          setBusy(false);
          return;
        }
        // Нативный ресайз оригинала до рабочей копии (expo-image-manipulator).
        // Раньше оригинал декодировался в JS (jpeg-js) — на слабых телефонах
        // это занимало до 30 секунд и вызывало нехватку памяти.
        let workUri = currentUri;
        try {
          const size: { w: number; h: number } = await new Promise((resolve, reject) => {
            RNImage.getSize(currentUri, (w, h) => resolve({ w, h }), reject);
          });
          const maxSide = Math.max(size.w, size.h);
          if (Number.isFinite(maxSide) && maxSide > 2400) {
            const k = 2400 / maxSide;
            const rendered = await ImageManipulator.manipulate(currentUri)
              .resize({ width: Math.max(1, Math.round(size.w * k)), height: Math.max(1, Math.round(size.h * k)) })
              .renderAsync();
            const saved = await rendered.saveAsync({ compress: 0.92, format: SaveFormat.JPEG });
            workUri = saved.uri;
          }
        } catch (sizeErr) {
          // не удалось узнать размеры или выполнить ресайз — читаем оригинал как есть
        }
        const tLoad = Date.now();
        if (!cancelled) {
          // Нативный файл валиден: показываем его как превью сразу,
          // а тяжёлое декодирование в JS продолжается фоном.
          setPixelOk(true);
          setRenderError(null);
          setBusy(false);
          setPreviewUri(workUri);
        }
        const decoded = await decodeImageToBitmap(workUri);
        const tDecode = Date.now();
        if (!decoded || !decoded.data || decoded.data.length === 0) throw new Error('decode');
        let big: Bitmap = decoded;
        const avgRaw = bitmapAvg(big);
        if (Math.max(big.width, big.height) > 2400) big = resizeBitmap(big, 2400);
        const tResize = Date.now();
        diagLog('photo', `dec:${tDecode - tLoad}ms rsz:${tResize - tDecode}ms ${big.width}x${big.height} raw:${avgRaw}`);
        if (cancelled) return;
        baseRef.current = big;
        previewBaseRef.current = resizeBitmap(big, 420);
        setImgAspect(big.width / big.height);
        // Файл-оригинал для режима «До/После» (удержание пальцем)
        try {
          const stamp = Date.now().toString(36);
          const origUri = `${FileSystem.cacheDirectory}spectrai_orig_${stamp}.jpg`;
          await writeJpegFile(origUri, big, 90);
          const prevOrig = prevOriginalUriRef.current;
          prevOriginalUriRef.current = origUri;
          setOriginalUri(origUri);
          if (prevOrig) {
            void FileSystem.deleteAsync(prevOrig, { idempotent: true }).catch(() => {});
          }
        } catch {
          // не удалось сохранить оригинал — режим «До/После» просто не включится
        }
        setPixelOk(true);
        setRenderError(null);
        setBusy(false);
        renderPreviewNow();
        commitSnapshot();
      } catch (e) {
        if (!cancelled) {
          setPixelOk(false);
          setBusy(false);
          if (Platform.OS !== 'web') {
            const reason = e instanceof Error ? e.message.slice(0, 120) : 'decode';
            diagLog('photo', `loadFail:${reason}`, 'error');
            setRenderError(t('photo.loadFail', { reason }));
          }
        }
      }
    })();
    return () => {
      cancelled = true;
      aliveRef.current = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentUri]);

  // ---- рендер превью (живой отклик, ~420px) ----
  const renderPreviewNow = useCallback(async (hiRes?: boolean) => {
    const base = (hiRes && baseRef.current) || previewBaseRef.current;
    if (!base) return;
    try {
      let bmp = applyAdjustments(base, adjRef.current);
      bmp = applyDetail(bmp, adjRef.current.sharpen || 0, adjRef.current.denoise || 0);
      bmp = applyColorFilter(bmp, filterRef.current);
      processedRef.current = bmp;
      if (rotRef.current) bmp = rotateBitmap(bmp, rotRef.current);
      if (flipRef.current) bmp = flipBitmap(bmp);
      if (hiRes && box.w && box.h) {
        // hi-res рендерим только столько, сколько реально видно на экране при текущем зуме
        // (cap 2400 остаётся потолком; на слабых телефонах cap адаптивно снижается)
        const target = Math.max(900, Math.min(hiResCapRef.current, Math.round(Math.max(box.w, box.h) * zoomRef.current.scale * 2.2)));
        if (Math.max(bmp.width, bmp.height) > target) bmp = resizeBitmap(bmp, target);
      }
      const tEnc = Date.now();
      const raw = await encodeBitmapJpeg(bmp, 82);
      const tEncEnd = Date.now();
      if (hiRes && tEncEnd - tEnc > 2000 && hiResCapRef.current > 1200) {
        // телефон кодирует дольше 2с — снижаем потолок hi-res на 20% до разумного предела
        hiResCapRef.current = Math.max(1200, Math.round(hiResCapRef.current * 0.8));
        diagLog('photo', `hiResCap:${hiResCapRef.current}`);
      }
      const okSig = raw.length >= 3 && raw[0] === 0xff && raw[1] === 0xd8 && raw[2] === 0xff;
      const avg = bitmapAvg(bmp);
      const a = adjRef.current;
      // Уникальное имя на каждый рендер: expo-image кэширует по uri, и файл
      // с постоянным именем показывает СТАРЫЙ кадр при новом открытии редактора
      // (баг "сначала кофе, потом 22:30:51").
      const stamp = `${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
      const fileUri = `${FileSystem.cacheDirectory}spectrai_preview_${stamp}.jpg`;
      FileSystem.writeAsStringAsync(fileUri, bytesToBase64(raw), { encoding: FileSystem.EncodingType.Base64 })
        .then(async () => {
          if (!aliveRef.current) return;
          let sizeTxt = '?';
          try {
            const info = await FileSystem.getInfoAsync(fileUri);
            sizeTxt = info.exists ? `${Math.round((info.size || 0) / 1024)}KB` : 'missing';
          } catch { sizeTxt = 'err'; }
          diagLog('photo', `#${++encSeqRef.current} br:${a.brightness ?? 0} ct:${a.contrast ?? 0} sat:${a.saturation ?? 0} enc:${tEncEnd - tEnc}ms jpg:${okSig ? 'ok' : 'BAD'} sig:${bytesToHexPrefix(raw, 6)} size:${sizeTxt} ${avg}`);
          const prevUri = prevPreviewUriRef.current;
          prevPreviewUriRef.current = fileUri;
          setPreviewUri(fileUri);
          if (prevUri) {
            const doomed = prevUri;
            setTimeout(() => { void FileSystem.deleteAsync(doomed, { idempotent: true }).catch(() => {}); }, 1500);
          }
        })
        .catch((e: unknown) => {
          if (!aliveRef.current || renderErrShownRef.current) return;
          renderErrShownRef.current = true;
          diagLog('photo', `previewFail:write`, 'error');
          setRenderError(t('photo.previewFail', { reason: (e && (e as Error).message) || 'write' }));
        });
    } catch (e) {
      if (!aliveRef.current || renderErrShownRef.current) return;
      renderErrShownRef.current = true;
      const reason = e instanceof Error ? e.message.slice(0, 120) : 'render';
      diagLog('photo', `previewFail:${reason}`, 'error');
      setRenderError(t('photo.previewFail', { reason }));
    }
  }, []);

  const schedulePreview = useCallback(() => {
    if (!pixelOk) return;
    if (renderTimerRef.current) clearTimeout(renderTimerRef.current);
    renderTimerRef.current = setTimeout(renderPreviewNow, 120);
  }, [pixelOk, renderPreviewNow]);

  useEffect(() => {
    schedulePreview();
  }, [adjustments, selectedFilter, rotation, flipH, schedulePreview]);

  useEffect(
    () => () => {
      if (renderTimerRef.current) clearTimeout(renderTimerRef.current);
      if (hiResTimerRef.current) clearTimeout(hiResTimerRef.current);
    },
    []
  );

  // ---- история undo/redo ----
  const takeSnapshot = useCallback(
    (): Snapshot => ({
      adjustments: { ...adjRef.current },
      filter: filterRef.current,
      rotation: rotRef.current,
      flipH: flipRef.current,
    }),
    []
  );

  const commitSnapshot = useCallback(() => {
    const h = histRef.current;
    h.states = h.states.slice(0, h.idx + 1);
    h.states.push(takeSnapshot());
    if (h.states.length > 60) h.states.shift();
    h.idx = h.states.length - 1;
    setHistTick((x) => x + 1);
  }, [takeSnapshot]);

  const applySnapshot = useCallback((s: Snapshot) => {
    const adj = { ...NEUTRAL, ...s.adjustments };
    adjRef.current = adj;
    filterRef.current = s.filter;
    rotRef.current = s.rotation;
    flipRef.current = s.flipH;
    setAdjustments(adj);
    setSelectedFilter(s.filter);
    setRotation(s.rotation);
    setFlipH(s.flipH);
  }, []);

  const canUndo = histRef.current.idx > 0;
  const canRedo = histRef.current.idx < histRef.current.states.length - 1;

  const handleUndo = () => {
    const h = histRef.current;
    if (h.idx <= 0) return;
    h.idx -= 1;
    applySnapshot(h.states[h.idx]);
    setHistTick((x) => x + 1);
  };

  const handleRedo = () => {
    const h = histRef.current;
    if (h.idx >= h.states.length - 1) return;
    h.idx += 1;
    applySnapshot(h.states[h.idx]);
    setHistTick((x) => x + 1);
  };

  // ---- действия ----
  const setToolValue = (id: string, v: number) => {
    setAdjustments((prev) => {
      const next = { ...prev, [id]: v };
      adjRef.current = next;
      return next;
    });
  };

  // Авто одним касанием: по гистограмме люмы подбираем яркость/контраст
  const handleAuto = () => {
    const bmp = previewBaseRef.current || baseRef.current;
    if (!bmp) return;
    const vals = autoToneValues(bmp);
    if (!vals) return;
    const next = { ...adjRef.current, brightness: vals.brightness, contrast: vals.contrast };
    adjRef.current = next;
    setAdjustments(next);
    commitSnapshot();
    diagLog('photo', `auto br:${vals.brightness} ct:${vals.contrast}`);
  };

  const applyPresetFilter = (filter: string) => {
    const adj = { ...NEUTRAL, ...(PRESETS[filter] || {}) };
    adjRef.current = adj;
    filterRef.current = filter;
    setAdjustments(adj);
    setSelectedFilter(filter);
    commitSnapshot();
  };

  const handleRotate = () => {
    resetZoom();
    const nr = (rotRef.current + 90) % 360;
    rotRef.current = nr;
    setRotation(nr);
    commitSnapshot();
  };

  const handleFlip = () => {
    resetZoom();
    const nf = !flipRef.current;
    flipRef.current = nf;
    setFlipH(nf);
    commitSnapshot();
  };

  const handleReset = () => {
    resetZoom();
    adjRef.current = { ...NEUTRAL };
    filterRef.current = 'normal';
    rotRef.current = 0;
    flipRef.current = false;
    setAdjustments({ ...NEUTRAL });
    setSelectedFilter('normal');
    setRotation(0);
    setFlipH(false);
    commitSnapshot();
  };

  // ---- сохранённые коррекции ----
  const handleSavePreset = () => {
    savePhotoPreset(adjRef.current, filterRef.current);
    showAlert(t('photo.myPresets'), t('photo.presetApplied'));
  };

  const applyUserPreset = (p: { adjustments: Record<string, number>; filter: string }) => {
    const adj = { ...NEUTRAL, ...p.adjustments };
    adjRef.current = adj;
    filterRef.current = p.filter;
    setAdjustments(adj);
    setSelectedFilter(p.filter);
    commitSnapshot();
  };

  const removeUserPreset = (id: string) => {
    deletePhotoPreset(id);
  };

  // ---- геометрия превью (contentFit="contain") ----
  const disp = useMemo(() => {
    const cw = box.w;
    const ch = box.h;
    if (!cw || !ch || !pixelOk) return null;
    const finalAspect = rotation % 180 === 0 ? imgAspect : 1 / imgAspect;
    let dw = cw;
    let dh = cw / finalAspect;
    if (dh > ch) {
      dh = ch;
      dw = ch * finalAspect;
    }
    return { left: (cw - dw) / 2, top: (ch - dh) / 2, w: dw, h: dh };
  }, [box, imgAspect, rotation, pixelOk]);

  const mapFaceToDisplay = (f: FaceBox) => {
    let x0 = f.x;
    let y0 = f.y;
    let x1 = f.x + f.w;
    let y1 = f.y + f.h;
    if (rotation === 90) {
      const nx0 = 1 - y1;
      const ny0 = x0;
      const nx1 = 1 - y0;
      const ny1 = x1;
      x0 = nx0;
      y0 = ny0;
      x1 = nx1;
      y1 = ny1;
    } else if (rotation === 180) {
      const nx0 = 1 - x1;
      const ny0 = 1 - y1;
      const nx1 = 1 - x0;
      const ny1 = 1 - y0;
      x0 = nx0;
      y0 = ny0;
      x1 = nx1;
      y1 = ny1;
    } else if (rotation === 270) {
      const nx0 = y0;
      const ny0 = 1 - x1;
      const nx1 = y1;
      const ny1 = 1 - x0;
      x0 = nx0;
      y0 = ny0;
      x1 = nx1;
      y1 = ny1;
    }
    if (flipH) {
      const fx0 = 1 - x1;
      const fx1 = 1 - x0;
      x0 = fx0;
      x1 = fx1;
    }
    return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
  };

  const unmapDisplayRect = (X0: number, Y0: number, X1: number, Y1: number) => {
    let x0 = X0;
    let y0 = Y0;
    let x1 = X1;
    let y1 = Y1;
    if (flipH) {
      const a = 1 - x1;
      const b = 1 - x0;
      x0 = a;
      x1 = b;
    }
    if (rotation === 90) {
      const nx0 = y0;
      const nx1 = y1;
      const ny0 = 1 - x1;
      const ny1 = 1 - x0;
      x0 = nx0;
      x1 = nx1;
      y0 = ny0;
      y1 = ny1;
    } else if (rotation === 180) {
      const nx0 = 1 - x1;
      const nx1 = 1 - x0;
      const ny0 = 1 - y1;
      const ny1 = 1 - y0;
      x0 = nx0;
      x1 = nx1;
      y0 = ny0;
      y1 = ny1;
    } else if (rotation === 270) {
      const nx0 = 1 - y1;
      const nx1 = 1 - y0;
      const ny0 = x0;
      const ny1 = x1;
      x0 = nx0;
      x1 = nx1;
      y0 = ny0;
      y1 = ny1;
    }
    return [x0, y0, x1, y1];
  };

  const unmapDisplayRectRef = useRef(unmapDisplayRect);
  unmapDisplayRectRef.current = unmapDisplayRect;

  // ---- ручное выделение лица пальцем ----
  const overlayRef = useRef<View>(null);
  const overlayPosRef = useRef({ x: 0, y: 0, w: 0, h: 0 });
  const drawStartRef = useRef<{ x: number; y: number } | null>(null);

  const calibrateOverlay = () => {
    overlayRef.current?.measureInWindow((x, y, w, h) => {
      if (typeof x === 'number' && Number.isFinite(x)) overlayPosRef.current.x = x;
      if (typeof y === 'number' && Number.isFinite(y)) overlayPosRef.current.y = y;
      if (typeof w === 'number' && w > 0) overlayPosRef.current.w = w;
      if (typeof h === 'number' && h > 0) overlayPosRef.current.h = h;
    });
  };

  const toDisplayNorm = (pageX: number, pageY: number) => {
    const p = overlayPosRef.current;
    if (p.w <= 0 || p.h <= 0) return null;
    return {
      x: Math.max(0, Math.min(1, (pageX - p.x) / p.w)),
      y: Math.max(0, Math.min(1, (pageY - p.y) / p.h)),
    };
  };

  const drawResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => panelRef.current === 'faces',
      onMoveShouldSetPanResponder: () => panelRef.current === 'faces',
      onPanResponderGrant: (e) => {
        if (panelRef.current !== 'faces') return;
        calibrateOverlay();
        const n = toDisplayNorm(e.nativeEvent.pageX, e.nativeEvent.pageY);
        if (!n) return;
        drawStartRef.current = n;
        setDrawRect({ x0: n.x, y0: n.y, x1: n.x, y1: n.y });
      },
      onPanResponderMove: (e) => {
        const s = drawStartRef.current;
        if (!s) return;
        const n = toDisplayNorm(e.nativeEvent.pageX, e.nativeEvent.pageY);
        if (!n) return;
        setDrawRect({
          x0: Math.min(s.x, n.x),
          y0: Math.min(s.y, n.y),
          x1: Math.max(s.x, n.x),
          y1: Math.max(s.y, n.y),
        });
      },
      onPanResponderRelease: () => {
        const s = drawStartRef.current;
        const cur = drawRectRef.current;
        drawStartRef.current = null;
        setDrawRect(null);
        if (!s || !cur) return;
        const rx0 = Math.min(cur.x0, cur.x1);
        const ry0 = Math.min(cur.y0, cur.y1);
        const rx1 = Math.max(cur.x0, cur.x1);
        const ry1 = Math.max(cur.y0, cur.y1);
        if (rx1 - rx0 < 0.05 || ry1 - ry0 < 0.05) return;
        const mapped = unmapDisplayRectRef.current(rx0, ry0, rx1, ry1);
        const fx = Math.max(0, Math.min(1, mapped[0]));
        const fy = Math.max(0, Math.min(1, mapped[1]));
        const fw = Math.max(0.03, Math.min(1 - fx, mapped[2] - mapped[0]));
        const fh = Math.max(0.03, Math.min(1 - fy, mapped[3] - mapped[1]));
        if (fw < 0.04 || fh < 0.04) return;
        const face: FaceBox = {
          id: `face_${Date.now()}_${faceIdRef.current++}`,
          x: fx,
          y: fy,
          w: fw,
          h: fh,
          confidence: 1,
          source: 'manual',
          rot: 0,
        };
        setFaces((prev) => [...prev, face]);
        setActiveFaceId(face.id);
      },
    })
  ).current;

  // ---- миниатюры лиц (кроп из обработанного превью) ----
  useEffect(() => {
    if (!pixelOk) return;
    const bmp = processedRef.current;
    if (!bmp) return;
    let cancelled = false;
    (async () => {
      for (const f of faces) {
        if (faceThumbsRef.current.has(f.id)) continue;
        try {
          const cx = Math.round(f.x * bmp.width);
          const cy = Math.round(f.y * bmp.height);
          const cw = Math.max(8, Math.round(f.w * bmp.width));
          const ch = Math.max(8, Math.round(f.h * bmp.height));
          let crop = cropBitmap(bmp, cx, cy, cw, ch);
          if (f.rot) crop = rotateBitmap(crop, f.rot);
          const fileUri = `${FileSystem.cacheDirectory}spectrai_face_${f.id}.jpg`;
          await writeJpegFile(fileUri, crop, 84);
          if (cancelled) return;
          faceThumbsRef.current.set(f.id, fileUri);
          setHistTick((x) => x + 1);
        } catch {}
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [faces, pixelOk]);

  // ---- действия с лицами ----
  const rotateFace = (id: string) => {
    setFaces((prev) => prev.map((f) => (f.id === id ? { ...f, rot: (f.rot + 90) % 360 } : f)));
    faceThumbsRef.current.delete(id);
  };

  const removeFace = (id: string) => {
    setFaces((prev) => prev.filter((f) => f.id !== id));
    faceThumbsRef.current.delete(id);
    if (activeFaceId === id) setActiveFaceId(null);
  };

  const handleAutoDetect = async () => {
    if (!pixelOk) {
      showAlert(t('common.error'), t('photo.pixelUnavailable'));
      return;
    }
    const bmp = processedRef.current;
    if (!bmp) return;
    setDetecting(true);
    await new Promise((res) => setTimeout(res, 30));
    try {
      const found = detectFaces(bmp);
      setFaces((prev) => [...prev.filter((f) => f.source === 'manual'), ...found]);
      faceThumbsRef.current = new Map(faceThumbsRef.current);
      if (found.length === 0) showAlert(t('common.error'), t('photo.noFacesFound'));
    } catch {}
    setDetecting(false);
  };

  const saveFace = async (f: FaceBox) => {
    const base = baseRef.current;
    if (!pixelOk || !base) {
      showAlert(t('common.error'), t('photo.pixelUnavailable'));
      return;
    }
    try {
      const cx = Math.round(f.x * base.width);
      const cy = Math.round(f.y * base.height);
      const cw = Math.max(8, Math.round(f.w * base.width));
      const ch = Math.max(8, Math.round(f.h * base.height));
      let crop = cropBitmap(base, cx, cy, cw, ch);
      crop = applyAdjustments(crop, adjRef.current);
      crop = applyColorFilter(crop, filterRef.current);
      if (f.rot) crop = rotateBitmap(crop, f.rot);
      const dir = `${FileSystem.documentDirectory}spectrai_faces`;
      try {
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      } catch {}
      const fileUri = `${dir}face_${Date.now()}.jpg`;
      await writeJpegFile(fileUri, crop, 90);
      addPhotoToSet('set_faces', fileUri, t('photo.facesSetTitle'), 'faces');
      showAlert(t('photo.faceSavedTitle'), t('photo.faceSavedMsg'));
    } catch (e) {
      const reason = e instanceof Error ? e.message.slice(0, 120) : 'cut';
      showAlert(t('common.error'), t('photo.faceCutFail', { reason }));
    }
  };

  // ---- сохранение результата ----
  const handleSave = async () => {
    if (saving) return;
    const base = baseRef.current;
    if (!pixelOk || !base) {
      showAlert(t('common.error'), t('photo.pixelUnavailable'));
      return;
    }
    setSaving(true);
    try {
      let bmp = applyAdjustments(base, adjRef.current);
      bmp = applyDetail(bmp, adjRef.current.sharpen || 0, adjRef.current.denoise || 0);
      bmp = applyColorFilter(bmp, filterRef.current);
      if (rotRef.current) bmp = rotateBitmap(bmp, rotRef.current);
      if (flipRef.current) bmp = flipBitmap(bmp);
      const dir = `${FileSystem.documentDirectory}spectrai_edited`;
      try {
        await FileSystem.makeDirectoryAsync(dir, { intermediates: true });
      } catch {}
      const fileUri = `${dir}edited_${Date.now()}.jpg`;
      await writeJpegFile(fileUri, bmp, 88);
      // Каждое сохранение — отдельная карточка в библиотеке (как просил владелец)
      const now = new Date();
      const hhmm = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;
      addPhotoSet({ title: `${t('photo.editedSetTitle')} · ${hhmm}`, uris: [fileUri], category: 'edited' });
      showAlert(t('photo.savedToLibTitle'), t('photo.savedToLibMsg'), [
        { text: t('common.ok'), onPress: () => router.back() },
      ]);
    } catch {
      showAlert(t('common.error'), t('photo.editSavedMsg'));
    }
    setSaving(false);
  };

  const handleShare = async () => {
    if (!pixelOk || !baseRef.current) return;
    try {
      let shareBmp = applyAdjustments(baseRef.current, adjRef.current);
      shareBmp = applyDetail(shareBmp, adjRef.current.sharpen || 0, adjRef.current.denoise || 0);
      shareBmp = applyColorFilter(shareBmp, filterRef.current);
      if (rotRef.current) shareBmp = rotateBitmap(shareBmp, rotRef.current);
      if (flipRef.current) shareBmp = flipBitmap(shareBmp);
      const shareUri = `${FileSystem.cacheDirectory}spectrai_share_${Date.now()}.jpg`;
      await writeJpegFile(shareUri, shareBmp, 88);
      await Sharing.shareAsync(shareUri, { mimeType: 'image/jpeg', dialogTitle: t('photo.editorTitle') });
    } catch {
      try {
        const info = TOOLS.map((tool) => `${tool.id}=${adjustments[tool.id] ?? 0}`).join(', ');
        const fileUri = `${FileSystem.cacheDirectory}spectrai_frame_info_${Date.now()}.txt`;
        await FileSystem.writeAsStringAsync(
          fileUri,
          `SpectrAI frame ${params.frameNum || ''}\nfilter: ${selectedFilter}\n${info}\nrotation: ${rotation}\nflip: ${flipH ? 'H' : 'none'}`,
          { encoding: FileSystem.EncodingType.UTF8 }
        );
        await Sharing.shareAsync(fileUri);
      } catch {}
    }
  };

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      {/* Шапка */}
      <View style={styles.header}>
        <Pressable style={styles.iconBtn} onPress={() => router.back()}>
          <MaterialIcons name="arrow-back" size={22} color="#C9D1D9" />
        </Pressable>
        <View style={styles.headerInfo}>
          <Text style={styles.headerTitle} numberOfLines={1}>
            {t('photo.editorTitle')}
          </Text>
          <Text style={styles.headerSub}>
            {isNew ? t('photo.capturedFrame', { n: params.frameNum }) : t('photo.editingExisting')}
          </Text>
        </View>
        <Pressable style={[styles.iconBtn, !canUndo && styles.iconBtnDisabled]} onPress={handleUndo} disabled={!canUndo}>
          <MaterialIcons name="undo" size={20} color={canUndo ? '#C9D1D9' : '#3D444D'} />
        </Pressable>
        <Pressable style={[styles.iconBtn, !canRedo && styles.iconBtnDisabled]} onPress={handleRedo} disabled={!canRedo}>
          <MaterialIcons name="redo" size={20} color={canRedo ? '#C9D1D9' : '#3D444D'} />
        </Pressable>
        <Pressable style={styles.iconBtn} onPress={handleShare}>
          <MaterialIcons name="ios-share" size={20} color="#C9D1D9" />
        </Pressable>
        <Pressable style={styles.headerSaveBtn} onPress={handleSave} disabled={saving}>
          <Text style={styles.headerSaveText}>{t('photo.saveEdits')}</Text>
        </Pressable>
      </View>

      {/* Превью */}
      <View
        style={styles.previewWrap}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          const h = e.nativeEvent.layout.height;
          setBox({ w, h });
          if (w && h && (zoomRef.current.x || zoomRef.current.y)) {
            setZoom(clampZoom(zoomRef.current));
          }
        }}
      >
        <View
          style={[styles.zoomArea, { transform: [{ translateX: zoom.x }, { translateY: zoom.y }, { scale: zoom.scale }] }]}
          {...zoomResponder.panHandlers}
        >
        {pixelOk && previewUri ? (
          <>
            <Image
              source={{ uri: previewUri }}
              style={styles.image}
              contentFit="contain"
              transition={80}
              onError={(e) => {
                const msg = ((e && (e as { nativeEvent?: { error?: string } }).nativeEvent?.error) || 'load').slice(0, 60);
                diagLog('photo', `imgERR:${msg}`, 'error');
              }}
            />
            {/* Оригинал для «До/После»: всегда смонтирован, декодируется заранее —
                переключение мгновенное, без фриза при смене source */}
            {originalUri ? (
              <Image
                source={{ uri: originalUri }}
                style={[styles.image, styles.imageOverlay, { opacity: originalHold ? 1 : 0 }]}
                contentFit="contain"
                transition={0}
                pointerEvents="none"
              />
            ) : null}
          </>
        ) : (
          <Image
            source={{ uri: currentUri || FALLBACK_URI }}
            style={styles.image}
            contentFit="cover"
            transition={150}
          />
        )}
          {panel === 'sliders' && originalHold && originalUri ? (
            <View style={styles.origBadge} pointerEvents="none">
              <Text style={styles.origBadgeText}>{t('photo.showOriginal')}</Text>
            </View>
          ) : null}
        </View>

        {panel === 'faces' && pixelOk && disp ? (
          <View ref={overlayRef} style={StyleSheet.absoluteFill} {...drawResponder.panHandlers}>
            {faces.map((f) => {
              const r = mapFaceToDisplay(f);
              const isActive = activeFaceId === f.id;
              return (
                <View
                  key={f.id}
                  style={[
                    styles.faceBox,
                    isActive && styles.faceBoxActive,
                    {
                      left: disp.left + r.x * disp.w,
                      top: disp.top + r.y * disp.h,
                      width: Math.max(2, r.w * disp.w),
                      height: Math.max(2, r.h * disp.h),
                      borderColor: f.source === 'auto' ? '#F0D030' : '#58A6FF',
                    },
                  ]}
                />
              );
            })}
            {drawRect ? (
              <View
                pointerEvents="none"
                style={[
                  styles.drawRectBox,
                  {
                    left: disp.left + Math.min(drawRect.x0, drawRect.x1) * disp.w,
                    top: disp.top + Math.min(drawRect.y0, drawRect.y1) * disp.h,
                    width: Math.abs(drawRect.x1 - drawRect.x0) * disp.w,
                    height: Math.abs(drawRect.y1 - drawRect.y0) * disp.h,
                  },
                ]}
              />
            ) : null}
          </View>
        ) : null}

        {pixelOk && !busy ? (
          <View style={styles.previewOverlay} pointerEvents="none">
            <View style={styles.previewBadge}>
              <MaterialIcons name="edit" size={10} color={colors.accentPrimary} />
              <Text style={styles.previewBadgeText}>{selectedFilter.toUpperCase()}</Text>
            </View>
          </View>
        ) : null}

        {busy ? (
          <View style={styles.busyOverlay} pointerEvents="none">
            <MaterialIcons name="hourglass-empty" size={26} color="#A371F7" />
            <Text style={styles.busyText}>{t('photo.preprocessing')}</Text>
          </View>
        ) : null}
      </View>

      {renderError ? (
        <Text style={styles.renderError}>
          {renderError}
        </Text>
      ) : null}

      {/* Сохранённые коррекции */}
      {presets.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          style={styles.presetRow}
          contentContainerStyle={styles.presetRowContent}
        >
          {presets.map((p) => (
            <Pressable
              key={p.id}
              style={[styles.filterChip, styles.userChip]}
              onPress={() => applyUserPreset(p)}
              onLongPress={() => removeUserPreset(p.id)}
            >
              <MaterialIcons name="tune" size={12} color="#A371F7" />
              <Text style={styles.filterChipText}>{t('photo.userPreset', { n: p.title })}</Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}

      {/* Фильтры */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filterRow}
        contentContainerStyle={styles.filterRowContent}
      >
        {FILTERS.map((filter) => {
          const isActive = selectedFilter === filter;
          return (
            <Pressable
              key={filter}
              style={[styles.filterChip, isActive && styles.filterChipActive]}
              onPress={() => applyPresetFilter(filter)}
            >
              <Text style={[styles.filterChipText, isActive && styles.filterChipTextActive]}>
                {t(`photo.filter_${filter}`)}
              </Text>
            </Pressable>
          );
        })}
      </ScrollView>

      {/* Инструменты */}
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.toolsRow}
        contentContainerStyle={styles.toolsRowContent}
      >
        {TOOLS.map((tool) => {
          const isActive = activeTool === tool.id;
          return (
            <Pressable
              key={tool.id}
              style={[styles.toolChip, isActive && styles.toolChipActive]}
              onPress={() => {
                setActiveTool(tool.id);
                setPanel('sliders');
              }}
            >
              <MaterialIcons
                name={tool.icon}
                size={16}
                color={isActive ? colors.background : colors.accentPrimary}
              />
              <Text style={[styles.toolChipText, isActive && { color: colors.background }]}>
                {t(tool.labelKey)}
              </Text>
            </Pressable>
          );
        })}
        <Pressable style={styles.toolChip} onPress={handleRotate}>
          <MaterialIcons name="rotate-right" size={16} color={colors.accentPrimary} />
          <Text style={styles.toolChipText}>{t('photo.toolRotate')}</Text>
        </Pressable>
        <Pressable style={[styles.toolChip, flipH && styles.toolChipActive]} onPress={handleFlip}>
          <MaterialIcons name="flip" size={16} color={flipH ? colors.background : colors.accentPrimary} />
          <Text style={[styles.toolChipText, flipH && { color: colors.background }]}>{t('photo.flip')}</Text>
        </Pressable>
        <Pressable
          style={[styles.toolChip, panel === 'faces' && styles.toolChipActive]}
          onPress={() => setPanel((p) => (p === 'faces' ? 'sliders' : 'faces'))}
        >
          <MaterialIcons name="face" size={16} color={panel === 'faces' ? colors.background : '#F0D030'} />
          <Text style={[styles.toolChipText, panel === 'faces' && { color: colors.background }]}>
            {t('photo.facesTab')}
          </Text>
        </Pressable>
      </ScrollView>

      {/* Панель: ползунок коррекции или лица */}
      <View style={styles.panelArea}>
        {panel === 'sliders' && currentTool ? (
          <View>
            <View style={styles.sliderHeader}>
              <Text style={styles.sliderLabel}>{t(currentTool.labelKey)}</Text>
              <Text style={styles.sliderValue}>
                {adjustments[currentTool.id] > 0 ? '+' : ''}
                {adjustments[currentTool.id] || 0}
              </Text>
            </View>
            <DragSlider
              value={adjustments[currentTool.id] || 0}
              min={currentTool.min}
              max={currentTool.max}
              color={colors.accentPrimary}
              onChange={(v) => setToolValue(currentTool.id, v)}
              onCommit={() => commitSnapshot()}
            />
            <View style={styles.autoRow}>
              <Pressable style={styles.autoBtn} onPress={handleAuto}>
                <MaterialIcons name="auto-fix-high" size={14} color={colors.accentPrimary} />
                <Text style={styles.autoBtnText}>{t('photo.autoBtn')}</Text>
              </Pressable>
              <Pressable style={styles.savePresetBtn} onPress={handleSavePreset}>
                <MaterialIcons name="bookmark-add" size={14} color="#A371F7" />
                <Text style={styles.savePresetBtnText}>{t('photo.savePresetBtn')}</Text>
              </Pressable>
            </View>
            <Text style={styles.panelHint}>{t('photo.zoomHint')}</Text>
          </View>
        ) : null}

        {panel === 'faces' ? (
          <ScrollView nestedScrollEnabled style={styles.panelScroll}>
            <View>
            <Text style={styles.panelHint}>{t('photo.facesPanelHint')}</Text>
            <View style={styles.facesActions}>
              <Pressable style={styles.detectBtn} onPress={handleAutoDetect} disabled={detecting}>
                <MaterialIcons name="auto-fix-high" size={14} color={colors.background} />
                <Text style={styles.detectBtnText}>
                  {detecting ? t('photo.detecting') : t('photo.autoDetectBtn')}
                </Text>
              </Pressable>
            </View>
            <Text style={styles.panelHint}>{t('photo.autoDetectHint')}</Text>
            {!pixelOk ? <Text style={styles.panelHint}>{t('photo.pixelUnavailable')}</Text> : null}
            {faces.length === 0 ? (
              <Text style={styles.panelHint}>{t('photo.manualSelectHint')}</Text>
            ) : (
              <View>
                {faces.map((f, idx) => {
                  const isActive = activeFaceId === f.id;
                  return (
                    <View key={f.id} style={[styles.faceCard, isActive && styles.faceCardActive]}>
                      <Pressable onPress={() => setActiveFaceId(isActive ? null : f.id)}>
                        {faceThumbsRef.current.get(f.id) ? (
                          <Image
                            source={{ uri: faceThumbsRef.current.get(f.id) as string }}
                            style={styles.faceThumb}
                            contentFit="cover"
                            transition={60}
                          />
                        ) : (
                          <View style={styles.faceThumb}>
                            <MaterialIcons name="face" size={18} color="#3D444D" />
                          </View>
                        )}
                      </Pressable>
                      <View style={styles.faceMeta}>
                        <Text style={styles.faceName}>
                          {t('photo.faceTitle', { n: idx + 1 })}
                          {f.source === 'auto' ? ` · ${Math.round(f.confidence * 100)}%` : ''}
                        </Text>
                        <Text style={styles.faceSource}>
                          {f.source === 'auto' ? t('photo.autoDetectBtn') : t('photo.manualFaceSource')}
                        </Text>
                      </View>
                      <Pressable style={styles.faceActionBtn} onPress={() => rotateFace(f.id)}>
                        <MaterialIcons name="rotate-right" size={16} color="#C9D1D9" />
                      </Pressable>
                      <Pressable style={styles.faceActionBtn} onPress={() => saveFace(f)}>
                        <MaterialIcons name="content-cut" size={16} color="#A371F7" />
                      </Pressable>
                      <Pressable style={styles.faceActionBtn} onPress={() => removeFace(f.id)}>
                        <MaterialIcons name="close" size={16} color="#F85149" />
                      </Pressable>
                    </View>
                  );
                })}
              </View>
            )}
            </View>
          </ScrollView>
        ) : null}
      </View>

      {/* Футер */}
      <View style={[styles.footer, { paddingBottom: insets.bottom + spacing.xs }]}>
        <Pressable style={styles.footerBtn} onPress={handleReset}>
          <MaterialIcons name="restart-alt" size={18} color="#C9D1D9" />
          <Text style={styles.footerBtnText}>{t('photo.resetEdits')}</Text>
        </Pressable>
        <Pressable style={styles.footerSaveBtn} onPress={handleSave} disabled={saving}>
          <MaterialIcons name="save" size={18} color={colors.background} />
          <Text style={styles.footerSaveText}>{t('photo.saveEdits')}</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs,
    gap: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  headerInfo: { flex: 1, marginRight: spacing.xs },
  headerTitle: { fontSize: 15, fontWeight: '700', color: colors.textPrimary },
  headerSub: { fontSize: 11, color: colors.textMuted },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: borderRadius.sm,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.surfaceElevated,
  },
  iconBtnDisabled: { opacity: 0.4 },
  headerSaveBtn: {
    backgroundColor: colors.accentPrimary,
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs + 2,
    borderRadius: borderRadius.sm,
  },
  headerSaveText: { color: colors.background, fontSize: 12, fontWeight: '700' },
  previewWrap: {
    backgroundColor: '#0A0E13',
    flex: 1,
    margin: spacing.sm,
    borderRadius: borderRadius.sm,
    overflow: 'hidden',
  },
  image: { width: '100%', height: '100%' },
  imageOverlay: { position: 'absolute', left: 0, top: 0 },
  busyOverlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  busyText: { marginTop: spacing.xs, color: '#C9D1D9', fontSize: 12 },
  previewOverlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-start',
    alignItems: 'flex-end',
  },
  previewBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: spacing.xs,
    marginRight: spacing.xs,
    paddingHorizontal: spacing.xs,
    paddingVertical: 2,
    borderRadius: borderRadius.xs,
    backgroundColor: 'rgba(0,0,0,0.55)',
  },
  previewBadgeText: { fontSize: 9, color: colors.accentPrimary, letterSpacing: 1 },
  faceBox: {
    position: 'absolute',
    borderWidth: 1.5,
    borderRadius: 4,
  },
  faceBoxActive: { borderWidth: 2.5, borderColor: colors.accentPrimary },
  drawRectBox: {
    position: 'absolute',
    borderWidth: 1.5,
    borderColor: '#58A6FF',
    backgroundColor: 'rgba(88,166,255,0.12)',
    borderRadius: 4,
  },
  presetRow: { maxHeight: 34 },
  presetRowContent: { paddingHorizontal: spacing.sm, gap: spacing.xs, alignItems: 'center' },
  userChip: { borderWidth: 1, borderColor: '#A371F7' },
  filterRow: { maxHeight: 40, marginTop: spacing.xs },
  filterRowContent: { paddingHorizontal: spacing.sm, gap: spacing.xs, alignItems: 'center' },
  filterChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: 16,
    backgroundColor: colors.surfaceElevated,
  },
  filterChipActive: { backgroundColor: colors.accentPrimary },
  filterChipText: { fontSize: 11, color: colors.textMuted },
  filterChipTextActive: { color: colors.background, fontWeight: '600' },
  toolsRow: { maxHeight: 44, marginTop: spacing.xs },
  toolsRowContent: { paddingHorizontal: spacing.sm, gap: spacing.xs, alignItems: 'center' },
  toolChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 7,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
  },
  toolChipActive: { backgroundColor: colors.accentPrimary },
  toolChipText: { fontSize: 11, color: colors.textMuted },
  panelArea: { paddingHorizontal: spacing.sm, maxHeight: 210 },
  sliderHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: spacing.xs,
  },
  sliderLabel: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  sliderValue: { fontSize: 12, fontWeight: '700', color: colors.accentPrimary },
  autoRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  autoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: 4,
    borderRadius: borderRadius.xs,
    borderWidth: 1,
    borderColor: colors.accentPrimary,
  },
  autoBtnText: { fontSize: 11, color: colors.accentPrimary, fontWeight: '600' },
  savePresetBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.xs + 2,
    paddingVertical: 4,
    borderRadius: borderRadius.xs,
    borderWidth: 1,
    borderColor: '#A371F7',
  },
  savePresetBtnText: { fontSize: 11, color: '#A371F7', fontWeight: '600' },
  panelHint: { fontSize: 11, color: colors.textMuted, marginTop: spacing.xs, lineHeight: 15 },
  origBadge: {
    position: 'absolute',
    top: spacing.xs,
    left: spacing.xs,
    backgroundColor: 'rgba(13, 17, 23, 0.78)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: borderRadius.xs,
  },
  origBadgeText: { fontSize: 11, color: colors.textPrimary, fontWeight: '600' },
  facesActions: {
    flexDirection: 'row',
    gap: spacing.xs,
    marginTop: spacing.xs,
  },
  detectBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 6,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.accentPrimary,
  },
  detectBtnText: { fontSize: 11, fontWeight: '700', color: colors.background },
  zoomArea: {
    backgroundColor: '#0A0E13', flex: 1 },
  panelScroll: { maxHeight: 230 },
  renderError: {
    color: '#F85149',
    fontSize: 11,
    lineHeight: 15,
    paddingHorizontal: spacing.sm,
    paddingBottom: spacing.xs,
  },
  faceList: { marginTop: spacing.xs },
  faceCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.xs,
    paddingVertical: 4,
    paddingHorizontal: spacing.xs,
    borderRadius: borderRadius.xs,
    backgroundColor: colors.surfaceElevated,
    marginBottom: 4,
  },
  faceCardActive: { borderWidth: 1, borderColor: colors.accentPrimary },
  faceThumb: {
    width: 42,
    height: 42,
    borderRadius: borderRadius.xs,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  faceMeta: { flex: 1 },
  faceName: { fontSize: 12, fontWeight: '700', color: colors.textPrimary },
  faceSource: { fontSize: 10, color: colors.textMuted },
  faceActionBtn: {
    width: 30,
    height: 30,
    borderRadius: borderRadius.xs,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  footer: {
    flexDirection: 'row',
    gap: spacing.xs,
    paddingHorizontal: spacing.sm,
    paddingTop: spacing.xs,
  },
  footerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: spacing.sm,
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.surfaceElevated,
  },
  footerBtnText: { fontSize: 12, color: colors.textPrimary },
  footerSaveBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    borderRadius: borderRadius.sm,
    backgroundColor: colors.accentPrimary,
  },
  footerSaveText: { fontSize: 12, fontWeight: '700', color: colors.background },
});
