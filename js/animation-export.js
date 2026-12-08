import { renderAnimationFrame } from './animation.js';
import { createExportCanvas, resizeExportSource } from './export-image.js';
import { chatBitrate, fitExportSize, formatFileSize } from './export-settings.js';

const MAX_GIF_FPS = 50;
const GIF_WORKER_BUFFER_BUDGET = 32 * 1024 * 1024;
const MAX_ZIP_SIZE = 0xffffffff;

export async function exportAnimation(job, report) {
  const { format, duration, fps } = job;
  const total = duration * fps;
  const size = fitExportSize(job.source, job.resolution);
  const source = resizeExportSource(job.source, size);
  const resizedJob = { ...job, source };
  switch (format) {
    case 'mp4':
    case 'webm':
      return exportVideo(resizedJob, total, report);
    case 'frames':
      return exportZip(resizedJob, total, report);
    case 'gif':
      return exportGif(resizedJob, report);
    default:
      throw new Error('Unsupported animation format.');
  }
}

function render(job, index, image) {
  renderAnimationFrame(job.source, image, job.chain, job.accent, job.mode, index);
}

function canvasRenderer(job, width = job.source.width, height = job.source.height) {
  const { source } = job;
  const canvas = createExportCanvas(width, height);
  const context = canvas.getContext('2d');
  let base = source;

  if (width < source.width || height < source.height) {
    const scale = Math.min(width / source.width, height / source.height);
    const scaledWidth = Math.max(1, Math.round(source.width * scale));
    const scaledHeight = Math.max(1, Math.round(source.height * scale));
    base = resizeExportSource(source, { width: scaledWidth, height: scaledHeight });
  }

  const frame = context.createImageData(base.width, base.height);
  const renderJob = { ...job, source: base };
  return {
    canvas,
    draw(index) {
      render(renderJob, index, frame);
      context.putImageData(frame, 0, 0);
    },
  };
}

async function exportVideo(job, total, report) {
  const { source, fps, format, preset, duration } = job;
  const mp4 = format === 'mp4';
  const label = format.toUpperCase();
  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error(`${label} encoding is unavailable in this browser. Try GIF or PNG frames.`);
  }

  const { BufferTarget, CanvasSource, Mp4OutputFormat, Output, WebMOutputFormat, canEncodeVideo } =
    await import('./vendor/mediabunny.mjs');
  const bitrate = preset ? chatBitrate(preset, duration) : mp4 ? 8_000_000 : 12_000_000;
  const codecs = mp4 ? ['avc'] : ['vp9', 'vp8'];
  const longest = Math.max(source.width, source.height);
  const limits = [longest, ...[2560, 1920, 1280, 640].filter(limit => limit < longest)];
  const even = size => 2 * Math.ceil(size / 2);
  let config;

  for (const limit of limits) {
    const width = even(Math.ceil(source.width * limit / longest));
    const height = even(Math.ceil(source.height * limit / longest));
    for (const codec of codecs) {
      if (await canEncodeVideo(codec, { width, height, bitrate, frameRate: fps })) {
        config = { codec, width, height };
        break;
      }
    }
    if (config) break;
  }
  if (!config) {
    throw new Error(`${label} is unavailable at ${fps} FPS in this browser. Try another export format.`);
  }

  const { width, height, codec } = config;
  const { canvas, draw } = canvasRenderer(job, width, height);
  const size = `${width}×${height}`;

  let buffer = await encode(bitrate);
  if (preset && buffer.byteLength > preset.limitMb * 1_000_000) {
    const limitBytes = preset.limitMb * 1_000_000;
    const retryBitrate = Math.max(1, Math.floor(bitrate * limitBytes / buffer.byteLength * 0.85));
    report(0, `COMPRESSING TO FIT ${preset.limitMb} MB...`);
    await yieldToPage();
    buffer = await encode(retryBitrate);
    if (buffer.byteLength > limitBytes) {
      throw new Error(`The video is ${formatFileSize(buffer.byteLength)}. Choose a lower resolution or shorten it to fit ${preset.limitMb} MB.`);
    }
  }

  return { blob: new Blob([buffer], { type: `video/${format}` }), extension: format, detail: size };

  async function encode(passBitrate) {
    const target = new BufferTarget();
    const output = new Output({
      target,
      format: mp4 ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat(),
    });
    let encodedFrames = 0;
    const video = new CanvasSource(canvas, {
      codec,
      bitrate: passBitrate,
      latencyMode: 'quality',
      onEncodedPacket: () => { encodedFrames++; },
    });
    output.addVideoTrack(video, { frameRate: fps });

    try {
      await output.start();
      for (let index = 0; index < total; index++) {
        draw(index);
        await video.add(index / fps, 1 / fps);
        report((index + 1) / total * 0.95, `ENCODING ${label} · ${size} · ${index + 1}/${total}`);
        if (index % 4 === 0) await yieldToPage();
      }
      await output.finalize();
      if (encodedFrames !== total || !target.buffer?.byteLength) {
        throw new Error(`${label} encoder produced ${encodedFrames} of ${total} frames.`);
      }
      return target.buffer;
    } catch (error) {
      if (output.state !== 'finalized') {
        await output.cancel().catch(cleanupError => console.warn('Video export cleanup failed', cleanupError));
      }
      throw error;
    }
  }
}

async function exportZip(job, total, report) {
  const { Zip, ZipPassThrough } = await import('./vendor/fflate.mjs');
  const { canvas, draw } = canvasRenderer(job);
  const chunks = [];
  let bytes = 0;
  let failed;
  const zip = new Zip((error, chunk) => {
    if (error) { failed = error; return; }
    bytes += chunk.byteLength;
    if (bytes > MAX_ZIP_SIZE) {
      failed = new Error('The PNG archive exceeds 4 GB. Shorten the animation or use a video format.');
    } else {
      chunks.push(chunk);
    }
  });

  try {
    for (let index = 0; index < total; index++) {
      draw(index);
      const png = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
      if (!png) throw new Error(`Could not encode PNG frame ${index + 1}.`);
      const entry = new ZipPassThrough(`glitch-frame-${String(index).padStart(4, '0')}.png`);
      zip.add(entry);
      entry.push(new Uint8Array(await png.arrayBuffer()), true);
      if (failed) throw failed;
      report((index + 1) / total * 0.95, `WRITING PNG FRAMES · ${index + 1}/${total}`);
    }
    zip.end();
    if (failed) throw failed;
    return {
      blob: new Blob(chunks, { type: 'application/zip' }),
      extension: 'zip',
      detail: `${canvas.width}×${canvas.height}`,
    };
  } catch (error) {
    zip.terminate();
    throw error;
  }
}

async function exportGif(job, report) {
  const { source, fps, duration } = job;
  const { width, height } = source;
  // GIF uses centiseconds. At 50 FPS every delay is still at least two ticks.
  const gifFps = Math.min(fps, MAX_GIF_FPS);
  const total = duration * gifFps;
  const workerCount = Math.max(1, Math.min(4, total, Math.floor(GIF_WORKER_BUFFER_BUDGET / source.data.byteLength)));
  const workers = [];
  const frames = new Array(total);
  let next = 0;
  let completed = 0;

  const clock = index => Math.round(index * 100 / gifFps);
  async function encodeFrames(worker) {
    while (next < total) {
      const index = next++;
      const frame = new ImageData(width, height);
      render(job, Math.floor(index * fps / gifFps), frame);
      const delay = 10 * (clock(index + 1) - clock(index));
      frames[index] = await encodeGifFrame(worker, { index, last: index === total - 1, delay, width, height, data: frame.data });
      completed++;
      report(completed / total * 0.95, `ENCODING GIF · ${completed}/${total}`);
    }
  }

  try {
    for (let i = 0; i < workerCount; i++) {
      workers.push(new Worker(new URL('./vendor/gif.worker.js', import.meta.url)));
    }
    await Promise.all(workers.map(encodeFrames));
    return {
      blob: new Blob(frames.flat(), { type: 'image/gif' }),
      extension: 'gif',
      detail: `${width}×${height}` + (gifFps !== fps ? ` · ${gifFps} FPS` : ''),
    };
  } finally {
    workers.forEach(worker => worker.terminate());
  }
}

function encodeGifFrame(worker, frame) {
  return new Promise((resolve, reject) => {
    worker.onmessage = ({ data: { data, cursor } }) => {
      // The encoder sends pages of bytes. Only the last page can be partially filled.
      data[data.length - 1] = data.at(-1).subarray(0, cursor);
      resolve(data);
    };
    worker.onerror = event => reject(new Error(event.message || 'Could not load the GIF encoder.'));
    worker.onmessageerror = () => reject(new Error('Could not read the encoded GIF frame.'));
    worker.postMessage({
      ...frame, repeat: 0, quality: 6, transparent: null, dither: false, globalPalette: false, canTransfer: true,
    }, [frame.data.buffer]);
  });
}

function yieldToPage() {
  return new Promise(resolve => setTimeout(resolve, 0));
}
