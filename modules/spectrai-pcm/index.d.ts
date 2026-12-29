export interface SpectraiPcmStopResult {
  uri: string | null;
  durationSec: number;
  sampleRate: number;
  levels: number[];
}
declare const SpectraiPcm: {
  start(sampleRate: number): boolean;
  stop(): SpectraiPcmStopResult;
  getLevel(): number;
};
export default SpectraiPcm;
