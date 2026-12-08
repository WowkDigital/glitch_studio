export const EXPORT_RESOLUTIONS = new Map([
  ['480p', [854, 480]],
  ['720p', [1280, 720]],
  ['1080p', [1920, 1080]],
  ['1440p', [2560, 1440]],
]);

export const CHAT_PRESETS = new Map([
  ['quick', { label: 'Quick Chat', resolution: '480p', fps: 15, duration: 4, limitMb: 5, bitrate: 1_000_000 }],
  ['hd', { label: 'Chat HD', resolution: '720p', fps: 24, duration: 6, limitMb: 9, bitrate: 2_500_000 }],
  ['full-hd', { label: 'Chat Full HD', resolution: '1080p', fps: 30, duration: 8, limitMb: 18, bitrate: 5_500_000 }],
]);

export function fitExportSize({ width, height }, resolution) {
  const bounds = EXPORT_RESOLUTIONS.get(resolution);
  if (!bounds) return { width, height };

  const [long, short] = bounds;
  const [maxWidth, maxHeight] = width >= height ? [long, short] : [short, long];
  const scale = Math.min(1, maxWidth / width, maxHeight / height);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function formatFileSize(bytes) {
  return bytes < 1_000_000 ? `${Math.ceil(bytes / 1000)} KB` : `${(bytes / 1_000_000).toFixed(2)} MB`;
}

export function chatBitrate({ bitrate, limitMb }, duration) {
  return Math.min(bitrate, Math.floor(limitMb * 1_000_000 * 8 * 0.9 / duration));
}
