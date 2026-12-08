import { applyFx, mulberry32 } from './effects.js';

export const ANIMATION_CYCLE = 120;

export function animationFrameKey(index, mode, chainLength) {
  const phase = index % ANIMATION_CYCLE;
  return mode === 'chain' && chainLength ? phase * chainLength + index % chainLength : phase;
}

export function renderAnimationFrame(source, target, chain, accent, mode, index) {
  const phase = index % ANIMATION_CYCLE;
  target.data.set(source.data);
  const rng = mulberry32(phase * 7919 % 99991);
  const count = mode === 'chain' && chain.length ? index % chain.length + 1 : chain.length;
  const sweep = mode === 'sweep' ? 0.05 + 0.95 * Math.abs(Math.sin(phase / ANIMATION_CYCLE * Math.PI)) : 1;

  for (let i = 0; i < count; i++) {
    const { id, params } = chain[i];
    const frameParams = mode === 'sweep'
      ? Object.fromEntries(Object.entries(params).map(([key, value]) => [key, value * sweep]))
      : params;
    applyFx(target.data, source.width, source.height, id, frameParams, rng, accent, phase);
  }
}
