import assert from 'node:assert/strict';
import test from 'node:test';
import { chatBitrate, CHAT_PRESETS, fitExportSize, formatFileSize } from '../js/export-settings.js';

test('resolution fits the selected box in landscape, portrait and square orientation', () => {
  assert.deepEqual(fitExportSize({ width: 1920, height: 1080 }, '720p'), { width: 1280, height: 720 });
  assert.deepEqual(fitExportSize({ width: 1080, height: 1920 }, '720p'), { width: 720, height: 1280 });
  assert.deepEqual(fitExportSize({ width: 1000, height: 1000 }, '480p'), { width: 480, height: 480 });
});

test('original, small and narrow images keep valid, unscaled dimensions when possible', () => {
  const image = { width: 321, height: 199 };
  assert.deepEqual(fitExportSize(image, '1080p'), image);
  assert.deepEqual(fitExportSize({ width: 3000, height: 1600 }, 'original'), { width: 3000, height: 1600 });
  assert.deepEqual(fitExportSize({ width: 1, height: 3000 }, '480p'), { width: 1, height: 854 });
});

test('chat bitrate reserves space for the container and stays within the preset ceiling', () => {
  for (const preset of CHAT_PRESETS.values()) {
    assert.ok(chatBitrate(preset, preset.duration) <= preset.bitrate);
    assert.ok(chatBitrate(preset, 10) * 10 / 8 < preset.limitMb * 1_000_000);
  }
  assert.equal(chatBitrate({ bitrate: 8_000_000, limitMb: 5 }, 10), 3_600_000);
  assert.equal(formatFileSize(1_500_000), '1.50 MB');
});
