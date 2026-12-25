/** Graphics budget. Starts from a device guess and steps down if frames run long. */
export interface Quality {
  name: 'high' | 'medium' | 'low';
  pixelRatio: number;
  furShells: number;
  bloom: boolean;
  auroraSteps: number;
  shadowSize: number;
  trees: number;
  terrainStep: number;
  snow: number;
}
const dpr = typeof devicePixelRatio === 'number' ? devicePixelRatio : 1;
export const LEVELS: Record<Quality['name'], Quality> = {
  high: { name: 'high', auroraSteps: 44, pixelRatio: Math.min(dpr, 1.75), furShells: 16, bloom: true, shadowSize: 2048, trees: 3000, terrainStep: 1, snow: 64000 },
  medium: { name: 'medium', auroraSteps: 28, pixelRatio: Math.min(dpr, 1.25), furShells: 10, bloom: true, shadowSize: 1024, trees: 2000, terrainStep: 1.25, snow: 34000 },
  low: { name: 'low', auroraSteps: 18, pixelRatio: Math.min(dpr, 1), furShells: 7, bloom: false, shadowSize: 1024, trees: 1300, terrainStep: 1.6, snow: 14000 },
};
export const isTouch = () => matchMedia('(pointer: coarse)').matches || new URLSearchParams(location.search).has('touch');
export function pickQuality(): Quality {
  const forced = new URLSearchParams(location.search).get('q') as Quality['name'] | null;
  if (forced && LEVELS[forced]) return LEVELS[forced];
  return isTouch() ? LEVELS.medium : LEVELS.high;
}
