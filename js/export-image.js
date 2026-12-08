export function createExportCanvas(width, height) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function resizeExportSource(source, { width, height }) {
  if (width === source.width && height === source.height) return source;

  const original = createExportCanvas(source.width, source.height);
  original.getContext('2d').putImageData(source, 0, 0);
  const canvas = createExportCanvas(width, height);
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(original, 0, 0, width, height);
  return ctx.getImageData(0, 0, width, height);
}
