import assert from 'node:assert/strict';
import test from 'node:test';
import { animationFrameKey, renderAnimationFrame } from '../js/animation.js';

const source = { width: 1, height: 1, data: Uint8ClampedArray.of(10, 20, 30, 255) };
const chain = Array.from({ length: 7 }, () => ({ id: 'invert', params: { amount: 100 } }));

function frame(mode, index, effects = chain.slice(0, 2)) {
  const target = { data: new Uint8ClampedArray(source.data.length) };
  renderAnimationFrame(source, target, effects, '#ffffff', mode, index);
  return [...target.data];
}

test('one frame renderer applies the requested animation mode', () => {
  assert.deepEqual(frame('loop', 0), [10, 20, 30, 255]);
  assert.deepEqual(frame('chain', 0), [245, 235, 225, 255]);
  assert.deepEqual(frame('chain', 1), frame('loop', 0));
  assert.notDeepEqual(frame('sweep', 0, chain.slice(0, 1)), frame('loop', 0, chain.slice(0, 1)));
  assert.deepEqual([...source.data], [10, 20, 30, 255]);
});

test('chain step stays in order across the 120-frame animation cycle', () => {
  assert.notEqual(animationFrameKey(0, 'chain', chain.length), animationFrameKey(120, 'chain', chain.length));
  assert.deepEqual(frame('chain', 120, chain), frame('chain', 1, chain));
  assert.equal(animationFrameKey(0, 'loop', chain.length), animationFrameKey(120, 'loop', chain.length));
});
