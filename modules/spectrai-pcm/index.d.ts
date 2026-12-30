export interface SpectraiPcmStopResult {
  uri: string | null;
  durationSec: number;
  sampleRate: number;
  levels: number[];
}
export interface SpectraiPcmDecodeResult {
  uri: string | null;
  durationSec: number;
  sampleRate: number;
  levels: number[];
}
declare const SpectraiPcm: {
  start(sampleRate: number): boolean;
  stop(): SpectraiPcmStopResult;
  getLevel(): number;
  decodeToWav(uri: string, maxDurationSec: number): Promise<SpectraiPcmDecodeResult>;
};
export default SpectraiPcm;
