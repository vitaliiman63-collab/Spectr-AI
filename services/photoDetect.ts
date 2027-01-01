import * as FileSystem from 'expo-file-system';
import * as ImageManipulator from 'expo-image-manipulator';
import { Asset } from 'expo-asset';
import { InferenceSession, Tensor } from 'onnxruntime-react-native';
import * as jpeg from 'jpeg-js';
import { Buffer } from 'buffer';
import { diagLog } from '@/services/diagnostics';

// UltraFace RFB-320: настоящая детекция лиц (лицензия MIT, Linzaer).
// Вход 1x3x240x320 (RGB, (pixel-127)/128), выход scores [1,4420,2] и boxes [1,4420,4].
// Экспорт модели: боксы уже в corner-form и нормализованы к 320x240,
// поэтому постобработка — только порог и NMS (как в ONNX Model Zoo).

const INPUT_W = 320;
const INPUT_H = 240;
const NUM_ANCHORS = 4420;
const SCORE_THRESHOLD = 0.7;
const IOU_THRESHOLD = 0.3;

export interface FaceBox {
  x: number; // левый край, доля ширины исходного кадра (0..1)
  y: number;
  w: number;
  h: number;
  score: number; // уверенность 0..1
}

interface Candidate {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  score: number;
}

let sessionPromise: Promise<InferenceSession | null> | null = null;

async function getSession(): Promise<InferenceSession | null> {
  if (!sessionPromise) {
    sessionPromise = (async () => {
      try {
        const asset = Asset.fromModule(require('../assets/models/ultraface-rfb-320.onnx'));
        await asset.downloadAsync();
        const srcUri = (asset.localUri || asset.uri) as string;
        const dir = FileSystem.cacheDirectory || 'file://';
        const dst = dir + 'spectrai_ultraface_rfb320.onnx';
        // ONNX Runtime на Android требует реальный файл на диске: копируем ассет в кеш
        const content = await FileSystem.readAsStringAsync(srcUri, { encoding: FileSystem.EncodingType.Base64 });
        await FileSystem.writeAsStringAsync(dst, content, { encoding: FileSystem.EncodingType.Base64 });
        const session = await InferenceSession.create(dst);
        diagLog('ai', 'ultraface ready inputs:' + session.inputNames.join('+'));
        return session;
      } catch (e) {
        diagLog('ai', 'ultraface init fail:' + (e instanceof Error ? e.message.slice(0, 100) : 'unknown'), 'error');
        return null;
      }
    })();
  }
  return sessionPromise;
}

function suppressOverlaps(sorted: Candidate[]): Candidate[] {
  const picked: Candidate[] = [];
  while (sorted.length > 0) {
    const current = sorted.shift() as Candidate;
    picked.push(current);
    if (picked.length >= 50) break;
    const rest: Candidate[] = [];
    for (const b of sorted) {
      const ix = Math.max(0, Math.min(current.x2, b.x2) - Math.max(current.x1, b.x1));
      const iy = Math.max(0, Math.min(current.y2, b.y2) - Math.max(current.y1, b.y1));
      const inter = ix * iy;
      const area1 = (current.x2 - current.x1) * (current.y2 - current.y1);
      const area2 = (b.x2 - b.x1) * (b.y2 - b.y1);
      const iou = inter / (area1 + area2 - inter + 1e-5);
      if (iou > IOU_THRESHOLD) continue;
      rest.push(b);
    }
    sorted.length = 0;
    sorted.push(...rest);
  }
  return picked;
}

export async function detectFacesInUri(uri: string): Promise<FaceBox[]> {
  const session = await getSession();
  if (!session) throw new Error('photoDetect-init-failed');
  const t0 = Date.now();

  const small = await ImageManipulator.manipulateAsync(
    uri,
    [{ resize: { width: INPUT_W, height: INPUT_H } }],
    { compress: 0.8, format: ImageManipulator.SaveFormat.JPEG },
  );
  const b64 = await FileSystem.readAsStringAsync(small.uri, { encoding: FileSystem.EncodingType.Base64 });
  const bytes = new Uint8Array(Buffer.from(b64, 'base64'));
  const raw = jpeg.decode(bytes, { useTArray: true });

  const npix = INPUT_W * INPUT_H;
  const input = new Float32Array(3 * npix);
  for (let i = 0; i < npix; i++) {
    input[i] = (raw.data[i * 4] - 127) / 128;
    input[npix + i] = (raw.data[i * 4 + 1] - 127) / 128;
    input[npix * 2 + i] = (raw.data[i * 4 + 2] - 127) / 128;
  }

  const feeds: Record<string, Tensor> = {
    input: new Tensor('float32', input, [1, 3, INPUT_H, INPUT_W]),
  };
  const res = await session.run(feeds);
  const scores = res.scores.data as Float32Array;
  const boxes = res.boxes.data as Float32Array;

  const cands: Candidate[] = [];
  for (let i = 0; i < NUM_ANCHORS; i++) {
    const s = scores[i * 2 + 1];
    if (s > SCORE_THRESHOLD) {
      cands.push({
        x1: boxes[i * 4],
        y1: boxes[i * 4 + 1],
        x2: boxes[i * 4 + 2],
        y2: boxes[i * 4 + 3],
        score: s,
      });
    }
  }

  const sorted = [...cands].sort((a, b) => b.score - a.score).slice(0, 200);
  const faces: FaceBox[] = suppressOverlaps(sorted).map((b) => {
    const x1 = Math.max(0, b.x1);
    const y1 = Math.max(0, b.y1);
    const x2 = Math.min(1, b.x2);
    const y2 = Math.min(1, b.y2);
    return { x: x1, y: y1, w: Math.max(0, x2 - x1), h: Math.max(0, y2 - y1), score: b.score };
  });

  diagLog('ai', 'photoDetect ' + faces.length + ' faces ' + (Date.now() - t0) + 'ms');
  return faces;
}
