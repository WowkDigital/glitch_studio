import { LABELS, DEFAULTS, PRESETS, FX_LIST, FX_MAP, PARAM_DEFS } from './config.js';
import { applyFx, mulberry32 } from './effects.js';
import { renderChain, renderParams } from './ui.js';
import { TransactionManager } from './history.js';
import { animationFrameKey, renderAnimationFrame } from './animation.js';
import { createExportCanvas, resizeExportSource } from './export-image.js';
import { CHAT_PRESETS, EXPORT_RESOLUTIONS, fitExportSize, formatFileSize } from './export-settings.js';

// Configuration
const MAX_PREVIEW_RES = 800;
const MAX_PREVIEW_CACHE_BYTES = 32 * 1024 * 1024;

// State
let accentColor = '#00fff9';
let animating = false;
let animFrame = null;
let animFrameCount = -1;
let lastRenderTime = null;
let originalImageData = null;
let previewImageData = null;
let previewFrame = null;
let effectChain = [];
const frameCache = new Map();
let frameCacheBytes = 0;
let historyManager = null;
let livePreviewsEnabled = true;
let libraryPreviewUpdate = null;
let exporting = false;
let exportProgressTimeout = null;

const originalCanvas = document.getElementById('original-canvas');
const mainCanvas = document.getElementById('main-canvas');
const octx = originalCanvas.getContext('2d', { willReadFrequently: true });
const ctx = mainCanvas.getContext('2d', { willReadFrequently: true });

const chainListContainer = document.getElementById('chain-list');
const paramsContainer = document.getElementById('params-container');
const speedInput = document.getElementById('anim-speed');
const exportResolution = document.getElementById('export-resolution');
const exportPreset = document.getElementById('export-preset');
const exportFormat = document.getElementById('gif-format');
const exportFps = document.getElementById('export-fps');
const exportDuration = document.getElementById('gif-duration');

// Initialization
export function init() {
  historyManager = new TransactionManager(
    { effectChain, accentColor },
    (state) => {
      effectChain = state.effectChain;
      accentColor = state.accentColor;
      syncAccentUI(accentColor);
      clearFrameCache();
      updateChainUI();
      applyChain();
      if (livePreviewsEnabled) updateLibraryPreviews();
      updateURL();
    }
  );

  updateChainUI();
  updateSpeedDisplay();
  setupEventListeners();
  setupExportControls();
  setupDropZone();
  loadDefaultImage();
  toggleLivePreviews(true);
  
  // Try to load state from URL after a short delay (to ensure image is loaded if possible)
  setTimeout(loadStateFromURL, 100);
}

function updateURL() {
  try {
    const compactChain = effectChain.map(item => {
      const fxIdx = FX_MAP[item.id];
      const defs = PARAM_DEFS[item.id] || [];
      const vals = defs.map(d => item.params[d.k]);
      return [fxIdx, vals];
    });
    const state = { v: 2, a: accentColor, c: compactChain };
    const b64 = btoa(JSON.stringify(state));
    window.history.replaceState(null, '', '#' + b64);
  } catch (e) { console.error('URL Update failed', e); }
}

function loadStateFromURL() {
  const hash = window.location.hash.substring(1);
  if (!hash) return;
  try {
    const state = JSON.parse(atob(hash));
    
    // Support for NEW compact format (v2)
    if (state.v === 2 && state.c) {
      effectChain = state.c.map(item => {
        const id = FX_LIST[item[0]];
        const vals = item[1];
        const defs = PARAM_DEFS[id] || [];
        const params = { ...DEFAULTS[id] };
        defs.forEach((d, i) => { if (vals[i] !== undefined) params[d.k] = vals[i]; });
        return { id, label: LABELS[id] || id, params };
      });
    } 
    // Fallback for OLD format (v1)
    else if (state.c) {
      effectChain = state.c.map(item => ({
        id: item.i,
        label: LABELS[item.i] || item.i,
        params: { ...DEFAULTS[item.i], ...item.p }
      }));
    }

    if (state.a) {
      accentColor = state.a;
      syncAccentUI(accentColor);
    }
    
    historyManager.push({ effectChain, accentColor });
    clearFrameCache();
    updateChainUI();
    applyChain();
    if (livePreviewsEnabled) updateLibraryPreviews();
  } catch (e) {
    console.error('Failed to load state from URL', e);
  }
}

function setupEventListeners() {
  window.addToChain = (id, append = true) => {
    if (!append) effectChain = [];
    effectChain.push({ id, params: JSON.parse(JSON.stringify(DEFAULTS[id] || {})), label: LABELS[id] });
    historyManager.push({ effectChain, accentColor });
    clearFrameCache();
    updateChainUI();
    if (!animating) applyChain();
    if (livePreviewsEnabled) updateLibraryPreviews();
    updateURL();
  };

  window.clearChain = () => {
    effectChain = [];
    historyManager.push({ effectChain, accentColor });
    clearFrameCache();
    updateChainUI();
    applyChain(); // Clear visual state too
    if (livePreviewsEnabled) updateLibraryPreviews();
    updateURL();
  };

  window.applyPreset = (name) => {
    const preset = PRESETS[name];
    if (!preset) return;
    effectChain = preset.chain.map(c => ({ ...c, label: LABELS[c.id], params: { ...DEFAULTS[c.id], ...c.params } }));
    accentColor = preset.accent;
    historyManager.push({ effectChain, accentColor });
    syncAccentUI(accentColor);
    clearFrameCache();
    updateChainUI();
    applyChain();
    if (livePreviewsEnabled) updateLibraryPreviews();
    updateURL();
  };

  window.selAccent = (el, color) => {
    accentColor = color;
    historyManager.push({ effectChain, accentColor });
    syncAccentUI(color);
    clearFrameCache();
    if (!animating) applyChain();
    updateURL();
  };

  window.loadFile = (input) => {
    const file = input.files[0]; if (!file) return;
    const reader = new FileReader();
    reader.onload = e => {
      const img = new Image();
      img.onload = () => {
        processLoadedImage(img, file.name);
      };
      img.src = e.target.result;
    };
    reader.readAsDataURL(file);
  };

  window.loadStockImage = (path) => {
    const img = new Image();
    img.onload = () => processLoadedImage(img, path);
    img.src = path;
  };

  window.resetImage = () => {
    if (!previewImageData) return;
    stopAnimate();
    window.clearChain();
  };
  window.clearImage = () => {
    stopAnimate();
    originalImageData = null;
    updateExportDimensions();
    previewImageData = null;
    previewFrame = null;
    originalCanvas.width = 0;
    mainCanvas.width = 0;
    clearFrameCache();
    document.getElementById('drop-ph').style.display = '';
    document.getElementById('cwrap').style.display = 'none';
    document.getElementById('toolbar').style.display = 'none';
    document.getElementById('info-bar').textContent = '';
    document.getElementById('file-input').value = '';
  };

  window.undo = () => historyManager.undo();
  window.redo = () => historyManager.redo();

  // Keyboard shortcuts
  window.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey) {
      if (e.key === 'z') {
        e.preventDefault();
        if (e.shiftKey) window.redo();
        else window.undo();
      } else if (e.key === 'y') {
        e.preventDefault();
        window.redo();
      }
    }
  });

  window.applyChain = () => applyChain();
  window.toggleAnimate = () => { if (animating) stopAnimate(); else if (!exporting) startAnimate(); };
  window.updateSpeedDisplay = () => {
    lastRenderTime = null;
    updateSpeedDisplay();
  };
  document.querySelectorAll('input[name=anim-mode]').forEach(input => {
    input.addEventListener('change', () => {
      clearFrameCache();
      lastRenderTime = null;
      animFrameCount = -1;
    });
  });
  window.downloadStatic = () => downloadStatic();
  window.startAnimExport = () => startAnimExport();
  window.copyLink = () => {
    const url = window.location.href;
    const btn = document.querySelector('button[onclick="copyLink()"]');
    const oldText = btn.textContent;

    const success = () => {
      btn.textContent = '✓ COPIED';
      setTimeout(() => btn.textContent = oldText, 2000);
    };

    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(success).catch(() => fallbackCopy(url, success));
    } else {
      fallbackCopy(url, success);
    }
  };

  function fallbackCopy(text, cb) {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed'; ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand('copy');
      if (cb) cb();
    } catch (err) {
      console.error('Fallback copy failed', err);
    }
    document.body.removeChild(ta);
  }

  window.toggleLivePreviews = (enabled) => {
    livePreviewsEnabled = enabled;
    const fxGrid = document.getElementById('effects-grid');
    if (fxGrid) fxGrid.classList.toggle('live-mode', enabled);
    const pGrid = document.getElementById('preset-grid');
    if (pGrid) pGrid.classList.toggle('live-mode', enabled);
    
    document.querySelectorAll('.ecard').forEach(el => el.classList.toggle('has-preview', enabled));
    document.querySelectorAll('.pcard').forEach(el => el.classList.toggle('has-preview', enabled));
    
    if (enabled) updateLibraryPreviews();
  };

  window.switchTab = (tab) => {
    const isMobile = window.innerWidth <= 1024;
    
    // Panels
    document.getElementById('panel-library').classList.toggle('active', tab === 'library');
    document.getElementById('panel-settings').classList.toggle('active', tab === 'settings');
    
    // In vertical layout, we don't hide the canvas panel, but we might want to scroll to content
    if (isMobile) {
      if (tab === 'canvas') {
        document.querySelector('.app').scrollTo({ top: 0, behavior: 'smooth' });
      } else {
        // Scroll to the start of the panel
        const panel = document.getElementById(`panel-${tab}`);
        if (panel) {
          const caHeight = document.getElementById('panel-canvas').offsetHeight;
          document.querySelector('.app').scrollTo({ top: caHeight, behavior: 'smooth' });
        }
      }
    }

    // Tabs
    document.getElementById('tab-library').classList.toggle('active', tab === 'library');
    document.getElementById('tab-canvas').classList.toggle('active', tab === 'canvas');
    document.getElementById('tab-settings').classList.toggle('active', tab === 'settings');
  };
}

const libPreviewCanvas = document.createElement('canvas');
const libPX = libPreviewCanvas.getContext('2d', { willReadFrequently: true });

function updateLibraryPreviews() {
  if (!livePreviewsEnabled || !previewImageData) return;
  
  const w = mainCanvas.width, h = mainCanvas.height;
  const thumbScale = 120 / Math.max(w, h);
  const tw = Math.round(w * thumbScale), th = Math.round(h * thumbScale);

  if (libPreviewCanvas.width !== tw || libPreviewCanvas.height !== th) {
    libPreviewCanvas.width = tw; libPreviewCanvas.height = th;
  }

  // Effect Previews
  libPX.drawImage(mainCanvas, 0, 0, tw, th);
  const baseDataEffects = libPX.getImageData(0, 0, tw, th);

  document.querySelectorAll('.ecard').forEach(card => {
    const id = card.getAttribute('onclick').match(/'([^']+)'/)[1];
    let canvas = card.querySelector('.ecard-preview canvas');
    if (!canvas) {
      const wrapper = document.createElement('div');
      wrapper.className = 'ecard-preview';
      canvas = document.createElement('canvas');
      wrapper.appendChild(canvas);
      card.appendChild(wrapper);
    }
    
    if (canvas.width !== tw || canvas.height !== th) { canvas.width = tw; canvas.height = th; }
    const previewData = new ImageData(new Uint8ClampedArray(baseDataEffects.data), baseDataEffects.width, baseDataEffects.height);
    applyFx(previewData.data, previewData.width, previewData.height, id, DEFAULTS[id], mulberry32(12345), accentColor, 0);
    const pctx = canvas.getContext('2d', { willReadFrequently: true });
    pctx.putImageData(previewData, 0, 0);
  });

  // Preset Previews (Show what happens IF you apply the preset to ORIGINAL)
  const pbC = document.createElement('canvas'); pbC.width = tw; pbC.height = th;
  const pbX = pbC.getContext('2d');
  pbX.drawImage(originalCanvas, 0, 0, tw, th);
  const baseDataPresets = pbX.getImageData(0, 0, tw, th);

  document.querySelectorAll('.pcard').forEach(card => {
    const name = card.getAttribute('onclick').match(/'([^']+)'/)[1];
    const preset = PRESETS[name];
    if (!preset) return;

    let canvas = card.querySelector('.pcard-preview canvas');
    if (!canvas) {
      const wrapper = document.createElement('div');
      wrapper.className = 'pcard-preview';
      canvas = document.createElement('canvas');
      wrapper.appendChild(canvas);
      card.appendChild(wrapper);
    }
    
    if (canvas.width !== tw || canvas.height !== th) { canvas.width = tw; canvas.height = th; }
    const previewData = new ImageData(new Uint8ClampedArray(baseDataPresets.data), baseDataPresets.width, baseDataPresets.height);
    const rng = mulberry32(12345);
    preset.chain.forEach(item => {
      applyFx(previewData.data, previewData.width, previewData.height, item.id, item.params, rng, preset.accent, 0);
    });
    const pctx = canvas.getContext('2d', { willReadFrequently: true });
    pctx.putImageData(previewData, 0, 0);
  });
}

function processLoadedImage(img, name) {
  let w = img.width, h = img.height;
  const maxW = 3000, maxH = 3000;
  if (w > maxW) { h = h * maxW / w; w = maxW; } 
  if (h > maxH) { w = w * maxH / h; h = maxH; }
  w = Math.max(1, Math.round(w));
  h = Math.max(1, Math.round(h));

  originalCanvas.width = w; originalCanvas.height = h;
  octx.drawImage(img, 0, 0, w, h);
  originalImageData = octx.getImageData(0, 0, w, h);
  updateExportDimensions();

  // Preview scaling
  let pw = w, ph = h;
  if (pw > MAX_PREVIEW_RES) { ph = ph * MAX_PREVIEW_RES / pw; pw = MAX_PREVIEW_RES; }
  if (ph > MAX_PREVIEW_RES) { pw = pw * MAX_PREVIEW_RES / ph; ph = MAX_PREVIEW_RES; }
  pw = Math.max(1, Math.round(pw));
  ph = Math.max(1, Math.round(ph));

  mainCanvas.width = pw; mainCanvas.height = ph;
  const pctx = mainCanvas.getContext('2d', { willReadFrequently: true });
  pctx.drawImage(img, 0, 0, pw, ph);
  previewImageData = pctx.getImageData(0, 0, pw, ph);

  previewFrame = ctx.createImageData(pw, ph);
  clearFrameCache();

  document.getElementById('drop-ph').style.display = 'none';
  document.getElementById('cwrap').style.display = 'flex';
  document.getElementById('toolbar').style.display = 'flex';
  document.getElementById('info-bar').textContent = `${w}×${h}px [Preview: ${pw}×${ph}] · ${name}`;
  if (livePreviewsEnabled) setTimeout(updateLibraryPreviews, 100);
}

function loadDefaultImage() {
  const imgPath = 'images/WD_logo.png';
  const img = new Image();
  img.onload = () => {
    processLoadedImage(img, imgPath + ' (System Default)');
    window.applyPreset('corrupted');
    startAnimate();
  };
  img.onerror = () => console.warn('Default image not found.');
  img.src = imgPath;
}

function updateChainUI() {
  renderChain(effectChain, chainListContainer, {
    onRemove: (idx) => {
      effectChain.splice(idx, 1);
      historyManager.push({ effectChain, accentColor });
      clearFrameCache();
      updateChainUI();
      applyChain();
      if (livePreviewsEnabled) updateLibraryPreviews();
    },
    onReorder: (srcIdx, dstIdx) => {
      const [moved] = effectChain.splice(srcIdx, 1);
      const adjIdx = srcIdx < dstIdx ? dstIdx - 1 : dstIdx;
      effectChain.splice(adjIdx, 0, moved);
      historyManager.push({ effectChain, accentColor });
      clearFrameCache();
      updateChainUI();
      applyChain();
      if (livePreviewsEnabled) updateLibraryPreviews();
    }
  });
  renderParams(effectChain, paramsContainer, {
    onParamChange: (idx, key, val, isCommit) => {
      effectChain[idx].params[key] = val;
      clearFrameCache();
      if (isCommit) {
        historyManager.push({ effectChain, accentColor });
      }
      if (!animating) applyChain();
      if (livePreviewsEnabled && libraryPreviewUpdate === null) {
        libraryPreviewUpdate = requestAnimationFrame(() => {
          libraryPreviewUpdate = null;
          updateLibraryPreviews();
        });
      }
      updateURL();
    }
  });
}

function clearFrameCache() {
  frameCache.clear();
  frameCacheBytes = 0;
}

function syncAccentUI(color) {
  document.querySelectorAll('.sw').forEach(s => {
    s.classList.remove('sel');
    if (s.style.backgroundColor === hexToRgb(color)) s.classList.add('sel');
  });
}

function hexToRgb(hex) {
  const r = parseInt(hex.slice(1, 3), 16), g = parseInt(hex.slice(3, 5), 16), b = parseInt(hex.slice(5, 7), 16);
  return `rgb(${r}, ${g}, ${b})`;
}

function setupDropZone() {
  const dp = document.getElementById('drop-ph');
  dp.addEventListener('dragover', e => { e.preventDefault(); dp.classList.add('drag-over'); });
  dp.addEventListener('dragleave', () => dp.classList.remove('drag-over'));
  dp.addEventListener('drop', e => {
    e.preventDefault(); dp.classList.remove('drag-over');
    const f = e.dataTransfer.files[0];
    if (f && f.type.startsWith('image/')) {
      const fi = document.getElementById('file-input');
      const dt = new DataTransfer(); dt.items.add(f); fi.files = dt.files;
      window.loadFile(fi);
    }
  });
}

function applyChain(seed) {
  if (!previewImageData) return;
  const w = mainCanvas.width, h = mainCanvas.height;
  const imgData = previewFrame;
  imgData.data.set(previewImageData.data);
  const rng = seed !== undefined ? mulberry32(seed) : Math.random;
  if (effectChain.length > 0) {
    effectChain.forEach(item => applyFx(imgData.data, w, h, item.id, item.params, rng, accentColor, 0));
  }
  ctx.putImageData(imgData, 0, 0);
}

function updateSpeedDisplay() {
  const fps = Number(speedInput.value);
  document.getElementById('anim-speed-val').textContent = fps;
  const label = fps <= 4 ? '— VERY SLOW' : fps <= 10 ? '— SLOW' : fps <= 20 ? '— MODERATE' : fps <= 35 ? '— FAST' : '— VERY FAST';
  document.getElementById('speed-display').textContent = fps + ' FPS ' + label;
}

function animationMode() {
  return document.querySelector('input[name=anim-mode]:checked').value;
}

function startAnimate() {
  if (!previewImageData) { alert('Upload image!'); return; }
  if (effectChain.length === 0) { alert('Add effects!'); return; }
  animating = true; animFrameCount = -1; lastRenderTime = null;
  document.getElementById('animate-btn').textContent = '■ STOP';
  document.getElementById('animate-btn').classList.add('running');
  
  function loop(ts) {
    if (!animating) return;
    const interval = 1000 / Number(speedInput.value);
    if (lastRenderTime === null) lastRenderTime = ts - interval;
    const steps = Math.floor((ts - lastRenderTime + 0.01) / interval);
    if (steps > 0) {
      lastRenderTime += steps * interval;
      animFrameCount += steps;
      const mode = animationMode();
      const key = animationFrameKey(animFrameCount, mode, effectChain.length);
      let frame = frameCache.get(key);
      if (!frame) {
        frame = previewFrame;
        renderAnimationFrame(previewImageData, frame, effectChain, accentColor, mode, animFrameCount);
        const bytes = frame.data.byteLength;
        if (frameCache.size < 120 && frameCacheBytes + bytes <= MAX_PREVIEW_CACHE_BYTES) {
          const cachedFrame = new ImageData(frame.data.slice(), frame.width, frame.height);
          frameCache.set(key, cachedFrame);
          frameCacheBytes += bytes;
        }
      }
      ctx.putImageData(frame, 0, 0);
    }
    animFrame = requestAnimationFrame(loop);
  }
  animFrame = requestAnimationFrame(loop);
}

function stopAnimate() {
  animating = false;
  if (animFrame !== null) cancelAnimationFrame(animFrame);
  animFrame = null;
  document.getElementById('animate-btn').textContent = '⟳ ANIMATE';
  document.getElementById('animate-btn').classList.remove('running');
}

function setupExportControls() {
  for (const resolution of EXPORT_RESOLUTIONS.keys()) {
    exportResolution.add(new Option(resolution, resolution));
  }
  for (const [key, { label, limitMb }] of CHAT_PRESETS) {
    exportPreset.add(new Option(`${label} · max ${limitMb} MB`, key));
  }

  exportPreset.addEventListener('change', () => {
    const preset = CHAT_PRESETS.get(exportPreset.value);
    if (!preset) return;
    exportFormat.value = 'mp4';
    exportResolution.value = preset.resolution;
    exportFps.value = preset.fps;
    exportDuration.value = preset.duration;
    document.getElementById('gif-dur-val').textContent = preset.duration + 's';
    updateExportDimensions();
  });
  exportFormat.addEventListener('change', () => {
    if (exportFormat.value !== 'mp4') exportPreset.value = '';
  });
  exportResolution.addEventListener('change', updateExportDimensions);
}

function updateExportDimensions() {
  const output = document.getElementById('export-dimensions');
  if (!originalImageData) {
    output.value = '';
    return;
  }
  const { width, height } = fitExportSize(originalImageData, exportResolution.value);
  output.value = `${width}×${height}`;
}

async function downloadStatic() {
  if (!originalImageData) { alert('Upload image!'); return; }
  const fmt = document.getElementById('export-format').value;
  const q = parseInt(document.getElementById('export-quality').value) / 100;
  const size = fitExportSize(originalImageData, exportResolution.value);
  const base = resizeExportSource(originalImageData, size);
  const { width, height } = base;
  const canvas = createExportCanvas(width, height);
  const context = canvas.getContext('2d');
  const image = new ImageData(base.data.slice(), width, height);
  effectChain.forEach(item => applyFx(image.data, width, height, item.id, item.params, Math.random, accentColor, 0));
  context.putImageData(image, 0, 0);

  const blob = await new Promise(resolve => canvas.toBlob(resolve, `image/${fmt}`, q));
  if (!blob) { alert('Could not export image.'); return; }
  downloadBlob(blob, `glitch-${Date.now()}.${blob.type.split('/')[1]}`);
}

async function startAnimExport() {
  if (exporting) return;
  if (!originalImageData || !effectChain.length) { alert('Upload and add effects!'); return; }
  if (animating) stopAnimate();

  const job = {
    source: originalImageData,
    chain: structuredClone(effectChain),
    accent: accentColor,
    mode: animationMode(),
    fps: Number(exportFps.value || speedInput.value),
    duration: Number(exportDuration.value),
    format: exportFormat.value,
    resolution: exportResolution.value,
    preset: exportFormat.value === 'mp4' ? CHAT_PRESETS.get(exportPreset.value) : undefined,
  };
  const progress = document.getElementById('export-progress');
  const fill = document.getElementById('prog-fill');
  const text = document.getElementById('prog-text');
  const report = (fraction, message) => {
    fill.style.width = Math.round(fraction * 100) + '%';
    text.textContent = message;
  };

  exporting = true;
  clearTimeout(exportProgressTimeout);
  progress.style.display = 'block';
  report(0, 'PREPARING ANIMATION...');
  let hideAfter = 3000;

  try {
    const { exportAnimation } = await import('./animation-export.js');
    const { blob, extension, detail } = await exportAnimation(job, report);
    if (!blob.size) throw new Error('The exported file is empty.');
    downloadBlob(blob, 'glitch-' + Date.now() + '.' + extension);
    const label = extension.toUpperCase() + (detail ? ' · ' + detail : '');
    report(1, label + ' · ' + formatFileSize(blob.size) + ' READY — DOWNLOADING!');
  } catch (error) {
    console.error('Animation export failed', error);
    report(0, error.message || 'Animation export failed.');
    hideAfter = 8000;
  } finally {
    exporting = false;
    exportProgressTimeout = setTimeout(() => { progress.style.display = 'none'; }, hideAfter);
  }
}

function downloadBlob(blob, name) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.download = name;
  link.href = url;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
}
