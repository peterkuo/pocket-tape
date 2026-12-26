'use strict';

// Pocket Tape — Braun-inspired local cassette voice memo recorder.
// Zero upload, zero external runtime deps, strictly offline-safe.

const el = id => document.getElementById(id);
const LANG_KEY = 'pocket-tape.language';
const PREFS_KEY = 'pocket-tape.prefs';
const MORE_APPS_URL = 'https://peterkuo.github.io/webApps/';

// Safe preference persistence (never touches anything outside getItem/setItem/removeItem).
function readStorage(key) {
  try { return localStorage.getItem(key); } catch { return null; }
}
function writeStorage(key, value) {
  try { localStorage.setItem(key, value); } catch {}
}
function deleteStorage(key) {
  try { localStorage.removeItem(key); } catch {}
}

function loadPrefs() {
  const defaults = { schemaVersion: 1, keySound: true, speed: 1 };
  const raw = readStorage(PREFS_KEY);
  if (!raw) return defaults;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return defaults;
    const speed = [0.75, 1, 1.25].includes(parsed.speed) ? parsed.speed : 1;
    const keySound = typeof parsed.keySound === 'boolean' ? parsed.keySound : true;
    return { schemaVersion: 1, keySound, speed };
  } catch {
    return defaults;
  }
}
function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}

const prefs = loadPrefs();
let choice = matchLanguage(new URLSearchParams(location.search).get('lang'));
if (!choice) choice = matchLanguage(readStorage(LANG_KEY));

// Global error escape hatch (never leaves a frozen blank page).
function showErrorBanner() {
  const banner = el('errorBanner');
  if (banner) banner.hidden = false;
}
window.addEventListener('error', showErrorBanner);
window.addEventListener('unhandledrejection', showErrorBanner);

// Populate header version & R042 external link safely (no literal href attr in offline HTML).
el('version').textContent = RELEASE;
const moreApps = el('moreApps');
if (moreApps) moreApps.setAttribute('href', MORE_APPS_URL);

// Language selector setup.
const language = el('language');
language.add(new Option('', 'auto'));
for (const [code, dict] of Object.entries(messages)) language.add(new Option(dict.name, code));

function currentLang() {
  return choice || detectLanguage(navigator.languages, navigator.language);
}
function tr(key, vars) {
  const dict = messages[currentLang()] || messages.en;
  let text = dict[key] ?? messages.en[key] ?? key;
  if (vars) {
    for (const [k, v] of Object.entries(vars)) text = text.replaceAll('{' + k + '}', String(v));
  }
  return text;
}

// Tape deck state machine.
// mode: 'idle' | 'recording' | 'playing' | 'paused'
let mode = 'idle';
let memoBlob = null;
let memoMime = '';
let memoExt = 'webm';
let memoUrl = null;
let wavBlob = null;
let wavReadyPromise = null;
let isDemo = false;
let durationSec = 0;
let playheadSec = 0;
let recStartPerf = 0;
let marks = []; // [{ id, t }]
let nextMarkId = 1;
let mediaStream = null;
let recorder = null;
let recChunks = [];
let audioCtx = null;
let recAnalyser = null;
let recSourceNode = null;
let recMeterData = null;
let playAnalyser = null;
let playMediaSource = null;
let playMeterData = null;
let rafId = 0;
let lastFramePerf = 0;
let leftAngleDeg = 0;
let rightAngleDeg = 0;
let noticeKey = 'noticeIdle';
let noticeTone = '';
let noticeVars = null;
let toastTimer = 0;
let suspendTimer = 0;
let pendingConfirm = null;
let isScrubbing = false;
let hasExported = false;
let discardOnStop = false;

// Cassette reel geometry constants (viewBox 0 0 360 156).
// Real area conservation: rL^2 + rR^2 = rMax^2 + rMin^2 = const.
const REEL_CX_L = 108;
const REEL_CX_R = 252;
const REEL_CY = 88;
const REEL_HUB_R = 20.5;
const REEL_MAX_R = 47;
const AREA_SPAN = REEL_MAX_R * REEL_MAX_R - REEL_HUB_R * REEL_HUB_R;
const LINEAR_TAPE_PX_PER_SEC = 58; // visual linear tape speed at 1x

const player = el('player');
const vuBars = [...document.querySelectorAll('#vuStrip span')];

// Exposed for site.js manual update safety check.
function isSafeToReload() {
  return mode === 'idle' && !memoBlob;
}

// Formatting helpers (epsilon guards IEEE-754 truncation like 2.4 -> 00:02.3).
function fmtTime(sec, tenths = true) {
  const s = Math.max(0, Number.isFinite(sec) ? sec : 0);
  if (tenths) {
    const totalTenths = Math.floor(s * 10 + 1e-6);
    const mins = Math.floor(totalTenths / 600);
    const whole = Math.floor((totalTenths % 600) / 10);
    const t = totalTenths % 10;
    return String(mins).padStart(2, '0') + ':' + String(whole).padStart(2, '0') + '.' + t;
  }
  const totalSec = Math.floor(s + 1e-6);
  const mins = Math.floor(totalSec / 60);
  return String(mins).padStart(2, '0') + ':' + String(totalSec % 60).padStart(2, '0');
}

function fileStamp() {
  const d = new Date();
  const pad = n => String(n).padStart(2, '0');
  return 'pocket-tape-' + d.getFullYear() + pad(d.getMonth() + 1) + pad(d.getDate()) +
    '-' + pad(d.getHours()) + pad(d.getMinutes()) + pad(d.getSeconds());
}

function showToast(text) {
  const node = el('toast');
  node.textContent = text;
  node.hidden = false;
  if (typeof node.showPopover === 'function') {
    try {
      if (node.matches(':popover-open')) node.hidePopover();
      node.showPopover();
    } catch {}
  }
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    if (typeof node.hidePopover === 'function') {
      try { if (node.matches(':popover-open')) node.hidePopover(); } catch {}
    }
    node.hidden = true;
  }, 1900);
}

function setNotice(key, tone = '', vars = null) {
  noticeKey = key;
  noticeTone = tone;
  noticeVars = vars;
  const node = el('notice');
  node.textContent = tr(key, vars);
  node.className = 'notice' + (tone ? ' is-' + tone : '');
}

// Web Audio mechanical key-click synthesis (zero silent keep-alive; suspends when idle).
function ensureAudioCtx() {
  clearTimeout(suspendTimer);
  if (audioCtx && audioCtx.state !== 'closed') {
    if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {});
    return audioCtx;
  }
  const Ctx = window.AudioContext || window.webkitAudioContext;
  if (!Ctx) return null;
  try {
    audioCtx = new Ctx();
    return audioCtx;
  } catch {
    return null;
  }
}

function suspendIdleAudio() {
  if (mode !== 'idle') return;
  clearTimeout(suspendTimer);
  suspendTimer = setTimeout(() => {
    if (mode === 'idle' && audioCtx && audioCtx.state === 'running') {
      audioCtx.suspend().catch(() => {});
    }
  }, 140);
}

function playMechanicalClick(kind = 'play') {
  if (!prefs.keySound) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    const profiles = {
      rec:    { thudStart: 155, thudEnd: 52,  dur: 0.052, noiseHz: 650,  vol: 0.24, snap: true },
      play:   { thudStart: 190, thudEnd: 68,  dur: 0.042, noiseHz: 950,  vol: 0.20, snap: true },
      stop:   { thudStart: 250, thudEnd: 92,  dur: 0.036, noiseHz: 1450, vol: 0.21, snap: true },
      mark:   { thudStart: 420, thudEnd: 170, dur: 0.022, noiseHz: 2200, vol: mode === 'recording' ? 0.08 : 0.16, snap: false },
      clear:  { thudStart: 135, thudEnd: 46,  dur: 0.058, noiseHz: 520,  vol: 0.20, snap: true },
      detent: { thudStart: 560, thudEnd: 260, dur: 0.016, noiseHz: 2800, vol: 0.11, snap: false }
    };
    const p = profiles[kind] || profiles.play;

    // 1. Short springy body thud
    const osc = ctx.createOscillator();
    const oscGain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(p.thudStart, now);
    osc.frequency.exponentialRampToValueAtTime(p.thudEnd, now + p.dur);
    oscGain.gain.setValueAtTime(0.0001, now);
    oscGain.gain.linearRampToValueAtTime(p.vol, now + 0.003);
    oscGain.gain.exponentialRampToValueAtTime(0.0001, now + p.dur + 0.012);
    osc.connect(oscGain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + p.dur + 0.02);

    // 2. Band-passed noise transient (dull plastic/aluminum clack)
    const bufLen = Math.max(1, Math.floor(ctx.sampleRate * 0.022));
    const buf = ctx.createBuffer(1, bufLen, ctx.sampleRate);
    const ch = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      ch[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.22));
    }
    const noise = ctx.createBufferSource();
    noise.buffer = buf;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(p.noiseHz, now);
    filter.Q.setValueAtTime(2.1, now);
    const nGain = ctx.createGain();
    nGain.gain.setValueAtTime(p.vol * 0.85, now);
    nGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.024);
    noise.connect(filter).connect(nGain).connect(ctx.destination);
    noise.start(now);

    // 3. Optional secondary latch snap (classic cassette key double-click)
    if (p.snap) {
      const snapOsc = ctx.createOscillator();
      const snapGain = ctx.createGain();
      const t2 = now + 0.024;
      snapOsc.type = 'square';
      snapOsc.frequency.setValueAtTime(1650, t2);
      snapOsc.frequency.exponentialRampToValueAtTime(420, t2 + 0.009);
      snapGain.gain.setValueAtTime(p.vol * 0.12, t2);
      snapGain.gain.exponentialRampToValueAtTime(0.0001, t2 + 0.011);
      snapOsc.connect(snapGain).connect(ctx.destination);
      snapOsc.start(t2);
      snapOsc.stop(t2 + 0.013);
    }
  } catch {
    // Non-fatal: audio output unavailable.
  }
}

// Compute reel radii preserving total tape area.
function spoolFraction() {
  if (mode === 'recording') {
    const cap = Math.max(180, durationSec * 1.15);
    return Math.min(0.95, 0.06 + (durationSec / cap) * 0.89);
  }
  if (memoBlob && durationSec > 0) {
    return 0.08 + Math.max(0, Math.min(1, playheadSec / durationSec)) * 0.84;
  }
  return 0.08;
}

function renderReels(frac) {
  const f = Math.max(0.04, Math.min(0.96, frac));
  const rL = Math.sqrt(REEL_HUB_R * REEL_HUB_R + (1 - f) * AREA_SPAN);
  const rR = Math.sqrt(REEL_HUB_R * REEL_HUB_R + f * AREA_SPAN);

  el('tapeLeft').setAttribute('r', rL.toFixed(2));
  el('tapeLeftRing').setAttribute('r', (REEL_HUB_R + (rL - REEL_HUB_R) * 0.62).toFixed(2));
  el('tapeRight').setAttribute('r', rR.toFixed(2));
  el('tapeRightRing').setAttribute('r', (REEL_HUB_R + (rR - REEL_HUB_R) * 0.62).toFixed(2));

  // Connect lower outer edges of both tape packs cleanly to the guide rollers.
  const lx = (REEL_CX_L - rL * 0.92).toFixed(1);
  const ly = (REEL_CY + rL * 0.39).toFixed(1);
  const rx = (REEL_CX_R + rR * 0.92).toFixed(1);
  const ry = (REEL_CY + rR * 0.39).toFixed(1);
  el('tapePath').setAttribute('d', `M ${lx} ${ly} L 122 134 L 238 134 L ${rx} ${ry}`);

  el('hubLeft').setAttribute('transform', `translate(${REEL_CX_L} ${REEL_CY}) rotate(${leftAngleDeg.toFixed(2)})`);
  el('hubRight').setAttribute('transform', `translate(${REEL_CX_R} ${REEL_CY}) rotate(${rightAngleDeg.toFixed(2)})`);

  return { rL, rR };
}

function updateMeter(level) {
  const clamped = Math.max(0, Math.min(1, level));
  const litCount = Math.round(clamped * vuBars.length);
  for (let i = 0; i < vuBars.length; i++) {
    const bar = vuBars[i];
    if (i < litCount) {
      bar.className = i >= 10 ? 'lit-hot' : i >= 7 ? 'lit-warm' : 'lit';
    } else {
      bar.className = '';
    }
  }
}

function sampleLevel(analyser, data) {
  if (!analyser || !data) return 0;
  try {
    analyser.getByteTimeDomainData(data);
    let sumSq = 0;
    for (let i = 0; i < data.length; i++) {
      const v = (data[i] - 128) / 128;
      sumSq += v * v;
    }
    const rms = Math.sqrt(sumSq / data.length);
    return Math.min(1, rms * 3.4);
  } catch {
    return 0;
  }
}

function updateTimelineUI() {
  const track = el('timeline');
  let pct = 0;
  if (mode === 'recording') {
    const cap = Math.max(180, durationSec * 1.15);
    pct = Math.min(100, (durationSec / cap) * 100);
  } else if (durationSec > 0) {
    pct = Math.max(0, Math.min(100, (playheadSec / durationSec) * 100));
  }
  el('timelineFill').style.width = pct.toFixed(2) + '%';
  el('timelineHead').style.left = pct.toFixed(2) + '%';
  track.setAttribute('aria-valuenow', String(Math.round(pct)));
  track.classList.toggle('is-rec', mode === 'recording');

  const container = el('timelineMarks');
  container.replaceChildren();
  const denom = mode === 'recording' ? Math.max(180, durationSec * 1.15) : durationSec;
  if (denom > 0) {
    for (const m of marks) {
      const pin = document.createElement('span');
      pin.className = 'timeline-pin';
      pin.style.left = Math.max(0, Math.min(100, (m.t / denom) * 100)).toFixed(2) + '%';
      container.append(pin);
    }
  }
}

function renderMarks() {
  el('marksCount').textContent = String(marks.length);
  el('btnCopyMarks').disabled = marks.length === 0;
  const list = el('marksList');
  list.replaceChildren();
  if (marks.length === 0) {
    const empty = document.createElement('p');
    empty.id = 'marksEmpty';
    empty.className = 'marks-empty';
    empty.dataset.text = 'marksEmpty';
    empty.textContent = tr('marksEmpty');
    list.append(empty);
    if (!memoBlob && mode === 'idle') {
      const demoBtn = document.createElement('button');
      demoBtn.id = 'btnDemoInline';
      demoBtn.type = 'button';
      demoBtn.className = 'demo-inline-btn';
      demoBtn.dataset.text = 'loadDemo';
      demoBtn.textContent = tr('loadDemo');
      demoBtn.onclick = loadDemo;
      list.append(demoBtn);
    }
    return;
  }
  const sorted = [...marks].sort((a, b) => a.t - b.t);
  sorted.forEach((mark, idx) => {
    const chip = document.createElement('div');
    chip.className = 'mark-chip';

    const jump = document.createElement('button');
    jump.type = 'button';
    jump.className = 'mark-jump';
    jump.dir = 'ltr';
    const num = document.createElement('strong');
    num.textContent = String(idx + 1).padStart(2, '0');
    jump.append(num, fmtTime(mark.t, true));
    jump.onclick = () => {
      seekTo(mark.t);
      if (memoBlob && (mode === 'idle' || mode === 'paused')) togglePlay();
    };

    const del = document.createElement('button');
    del.type = 'button';
    del.className = 'mark-del';
    del.textContent = '×';
    del.setAttribute('aria-label', tr('ariaDeleteMark') + ' ' + fmtTime(mark.t, true));
    del.onclick = () => {
      playMechanicalClick('detent');
      marks = marks.filter(item => item.id !== mark.id);
      renderMarks();
      updateTimelineUI();
    };

    chip.append(jump, del);
    list.append(chip);
  });
}

function renderTransportUI() {
  const hasMemo = Boolean(memoBlob);
  const dot = el('statusDot');
  const label = el('statusLabel');

  dot.className = 'status-dot';
  if (mode === 'recording') {
    dot.classList.add('is-rec');
    label.textContent = tr('statusRec');
  } else if (mode === 'playing') {
    dot.classList.add('is-play');
    label.textContent = tr('statusPlay');
  } else if (mode === 'paused') {
    dot.classList.add('is-pause');
    label.textContent = tr('statusPause');
  } else {
    label.textContent = tr('statusReady');
  }

  el('sourceBadge').hidden = !isDemo || !hasMemo;
  el('timeElapsed').textContent = fmtTime(mode === 'recording' ? durationSec : playheadSec, true);
  el('timeTotal').textContent = fmtTime(durationSec, false);

  const btnRec = el('btnRec');
  const btnPlay = el('btnPlay');
  const btnStop = el('btnStop');
  const btnMark = el('btnMark');
  const btnReset = el('btnReset');

  btnRec.classList.toggle('is-latched', mode === 'recording');
  btnRec.setAttribute('aria-pressed', String(mode === 'recording'));
  btnRec.disabled = mode === 'recording';

  const isPlaying = mode === 'playing';
  btnPlay.classList.toggle('is-latched', isPlaying);
  btnPlay.setAttribute('aria-pressed', String(isPlaying));
  btnPlay.setAttribute('aria-label', tr(isPlaying ? 'ariaPause' : 'ariaPlay'));
  btnPlay.disabled = !hasMemo || mode === 'recording';
  el('iconPlay').hidden = isPlaying;
  el('iconPause').hidden = !isPlaying;

  btnStop.disabled = mode === 'idle';
  btnMark.disabled = mode === 'idle';
  btnReset.disabled = !hasMemo && mode === 'idle';

  el('btnWav').disabled = !hasMemo || mode === 'recording';
  const hideNative = !hasMemo || mode === 'recording' || memoExt === 'wav';
  el('btnWebm').hidden = hideNative;
  el('btnWebm').disabled = hideNative;
  el('webmLabel').textContent = memoExt === 'mp4' ? 'M4A' : memoExt === 'ogg' ? 'OGG' : 'WebM';

  for (const b of document.querySelectorAll('.seg-btn')) {
    const sp = Number(b.dataset.speed);
    b.setAttribute('aria-pressed', String(sp === prefs.speed));
  }

  updateTimelineUI();
  renderReels(spoolFraction());
}

// Animation loop (strictly stopped when idle or page hidden).
function stopLoop() {
  if (rafId) {
    cancelAnimationFrame(rafId);
    rafId = 0;
  }
  updateMeter(0);
}

function tick(now) {
  if (document.hidden || (mode !== 'recording' && mode !== 'playing')) {
    stopLoop();
    return;
  }
  const dt = lastFramePerf ? Math.min(0.1, (now - lastFramePerf) / 1000) : 0.016;
  lastFramePerf = now;

  let speedMult = 1;
  if (mode === 'recording') {
    durationSec = Math.max(durationSec, (now - recStartPerf) / 1000);
    playheadSec = durationSec;
    updateMeter(sampleLevel(recAnalyser, recMeterData));
  } else if (mode === 'playing') {
    if (!isScrubbing && Number.isFinite(player.currentTime)) {
      playheadSec = Math.min(durationSec || player.currentTime, player.currentTime);
    }
    speedMult = prefs.speed;
    const lvl = playAnalyser
      ? sampleLevel(playAnalyser, playMeterData)
      : (0.28 + Math.abs(Math.sin(now * 0.011)) * 0.25);
    updateMeter(lvl);
  }

  const frac = spoolFraction();
  const rL = Math.sqrt(REEL_HUB_R * REEL_HUB_R + (1 - frac) * AREA_SPAN);
  const rR = Math.sqrt(REEL_HUB_R * REEL_HUB_R + frac * AREA_SPAN);
  // Angular velocity is inversely proportional to instantaneous tape pack radius.
  const ds = LINEAR_TAPE_PX_PER_SEC * speedMult * dt;
  const radToDeg = 180 / Math.PI;
  leftAngleDeg = (leftAngleDeg - (ds / rL) * radToDeg) % 360;
  rightAngleDeg = (rightAngleDeg - (ds / rR) * radToDeg) % 360;
  renderReels(frac);

  el('timeElapsed').textContent = fmtTime(mode === 'recording' ? durationSec : playheadSec, true);
  el('timeTotal').textContent = fmtTime(durationSec, false);
  updateTimelineUI();

  rafId = requestAnimationFrame(tick);
}

function startLoop() {
  if (rafId || document.hidden) return;
  lastFramePerf = performance.now();
  rafId = requestAnimationFrame(tick);
}

document.addEventListener('visibilitychange', () => {
  if (document.hidden) {
    stopLoop();
  } else if (mode === 'recording' || mode === 'playing') {
    startLoop();
  }
});

// Pure JS 16-bit PCM RIFF/WAVE encoder (mono or stereo).
function encodeWavFromBuffer(buffer) {
  const numChannels = Math.min(2, buffer.numberOfChannels || 1);
  const sampleRate = buffer.sampleRate;
  const numFrames = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = numChannels * bytesPerSample;
  const dataSize = numFrames * blockAlign;
  const out = new ArrayBuffer(44 + dataSize);
  const view = new DataView(out);

  const writeStr = (off, s) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const channels = [];
  for (let c = 0; c < numChannels; c++) channels.push(buffer.getChannelData(c));
  let offset = 44;
  for (let i = 0; i < numFrames; i++) {
    for (let c = 0; c < numChannels; c++) {
      const sample = Math.max(-1, Math.min(1, channels[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([out], { type: 'audio/wav' });
}

async function prepareWavBlob(blob) {
  if (!blob) return null;
  if (blob.type === 'audio/wav') return blob;
  const ctx = ensureAudioCtx();
  if (!ctx || typeof ctx.decodeAudioData !== 'function') return null;
  try {
    const ab = await blob.arrayBuffer();
    const audioBuffer = await ctx.decodeAudioData(ab.slice(0));
    if (audioBuffer && Number.isFinite(audioBuffer.duration) && audioBuffer.duration > 0) {
      durationSec = audioBuffer.duration;
    }
    return encodeWavFromBuffer(audioBuffer);
  } catch {
    return null;
  }
}

function releaseMediaStream() {
  if (recSourceNode) {
    try { recSourceNode.disconnect(); } catch {}
    recSourceNode = null;
  }
  recAnalyser = null;
  if (mediaStream) {
    for (const track of mediaStream.getTracks()) {
      try { track.stop(); } catch {}
    }
    mediaStream = null;
  }
}

function revokeMemoUrl() {
  if (memoUrl) {
    try { URL.revokeObjectURL(memoUrl); } catch {}
    memoUrl = null;
  }
}

function loadMemoBlob(blob, mime, ext, demoFlag = false) {
  revokeMemoUrl();
  memoBlob = blob;
  memoMime = mime;
  memoExt = ext;
  isDemo = demoFlag;
  hasExported = false;
  wavBlob = blob.type === 'audio/wav' ? blob : null;
  wavReadyPromise = null;
  memoUrl = URL.createObjectURL(blob);
  player.setAttribute('src', memoUrl);
  applyPlaybackRate();
}

function applyPlaybackRate() {
  player.playbackRate = prefs.speed;
  if ('preservesPitch' in player) player.preservesPitch = true;
  if ('webkitPreservesPitch' in player) player.webkitPreservesPitch = true;
  if ('mozPreservesPitch' in player) player.mozPreservesPitch = true;
}

function pickRecorderMime() {
  if (typeof MediaRecorder === 'undefined') return '';
  const candidates = [
    'audio/webm;codecs=opus',
    'audio/webm',
    'audio/mp4',
    'audio/ogg;codecs=opus'
  ];
  for (const type of candidates) {
    if (typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(type)) {
      return type;
    }
  }
  return '';
}

function extFromMime(mime) {
  if (!mime) return 'webm';
  if (mime.includes('mp4')) return 'mp4';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('wav')) return 'wav';
  return 'webm';
}

function clearMemoImmediate() {
  stopLoop();
  discardOnStop = true;
  if (recorder) {
    recorder.ondataavailable = null;
    recorder.onstop = null;
    if (recorder.state !== 'inactive') {
      try { recorder.stop(); } catch {}
    }
  }
  recorder = null;
  recChunks = [];
  releaseMediaStream();
  try {
    player.pause();
    player.removeAttribute('src');
    player.load();
  } catch {}
  revokeMemoUrl();
  memoBlob = null;
  wavBlob = null;
  wavReadyPromise = null;
  memoMime = '';
  memoExt = 'webm';
  isDemo = false;
  hasExported = false;
  durationSec = 0;
  playheadSec = 0;
  marks = [];
  mode = 'idle';
  setNotice('noticeCleared');
  renderMarks();
  renderTransportUI();
  suspendIdleAudio();
}

// Confirmation modal helper (prevents accidental loss of unsaved memo).
function askConfirm({ titleKey, bodyKey, actionKey, showExport = true }, onConfirm) {
  pendingConfirm = onConfirm;
  el('confirmTitle').textContent = tr(titleKey);
  el('confirmBody').textContent = tr(bodyKey);
  el('confirmProceed').textContent = tr(actionKey);
  const expBtn = el('confirmExport');
  expBtn.textContent = tr('saveFirst');
  expBtn.classList.remove('is-done');
  expBtn.disabled = false;
  expBtn.hidden = !showExport || !memoBlob;
  el('confirmDialog').showModal();
}

async function startRecording() {
  playMechanicalClick('rec');
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function' ||
      typeof MediaRecorder === 'undefined') {
    setNotice('noticeMicUnsupported', 'warn');
    return;
  }

  let stream;
  try {
    // Wait briefly so the initial mechanical latch click doesn't bleed heavily into the mic.
    await new Promise(resolve => setTimeout(resolve, 65));
    stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: true, noiseSuppression: true }
    });
  } catch {
    setNotice('noticeMicDenied', 'warn');
    return;
  }

  clearMemoImmediate();
  discardOnStop = false;
  mediaStream = stream;
  recChunks = [];
  const mime = pickRecorderMime();
  try {
    recorder = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
  } catch {
    try {
      recorder = new MediaRecorder(stream);
    } catch {
      releaseMediaStream();
      setNotice('noticeMicUnsupported', 'warn');
      return;
    }
  }

  // Live microphone level meter via AnalyserNode.
  const ctx = ensureAudioCtx();
  if (ctx) {
    try {
      recSourceNode = ctx.createMediaStreamSource(stream);
      recAnalyser = ctx.createAnalyser();
      recAnalyser.fftSize = 256;
      recMeterData = new Uint8Array(recAnalyser.frequencyBinCount);
      recSourceNode.connect(recAnalyser);
    } catch {
      recAnalyser = null;
    }
  }

  recorder.ondataavailable = e => {
    if (e.data && e.data.size > 0) recChunks.push(e.data);
  };
  recorder.onstop = () => {
    if (discardOnStop) {
      recChunks = [];
      releaseMediaStream();
      recorder = null;
      return;
    }
    const finalMime = recorder?.mimeType || mime || 'audio/webm';
    const finalExt = extFromMime(finalMime);
    const blob = new Blob(recChunks, { type: finalMime });
    recChunks = [];
    releaseMediaStream();
    recorder = null;
    if (blob.size > 0) {
      loadMemoBlob(blob, finalMime, finalExt, false);
      playheadSec = 0;
      setNotice('noticeSaved', 'warn');
    } else {
      setNotice('noticeIdle');
    }
    mode = 'idle';
    stopLoop();
    renderMarks();
    renderTransportUI();
    suspendIdleAudio();
  };

  mode = 'recording';
  durationSec = 0;
  playheadSec = 0;
  recStartPerf = performance.now();
  try {
    recorder.start(250);
  } catch {
    releaseMediaStream();
    recorder = null;
    mode = 'idle';
    setNotice('noticeMicUnsupported', 'warn');
    renderMarks();
    renderTransportUI();
    return;
  }
  setNotice('noticeRecording', 'warn');
  renderMarks();
  renderTransportUI();
  startLoop();
}

function stopTransport() {
  playMechanicalClick('stop');
  if (mode === 'recording') {
    stopLoop();
    if (recorder && recorder.state !== 'inactive') {
      try { recorder.stop(); } catch {}
    } else {
      releaseMediaStream();
      mode = 'idle';
      renderTransportUI();
    }
    return;
  }
  if (mode === 'playing' || mode === 'paused') {
    stopLoop();
    try { player.pause(); player.currentTime = 0; } catch {}
    playheadSec = 0;
    mode = 'idle';
    renderTransportUI();
    suspendIdleAudio();
  }
}

function togglePlay() {
  if (!memoBlob || mode === 'recording') return;
  if (mode === 'playing') {
    playMechanicalClick('stop');
    stopLoop();
    try { player.pause(); } catch {}
    playheadSec = Number.isFinite(player.currentTime) ? player.currentTime : playheadSec;
    mode = 'paused';
    renderTransportUI();
    return;
  }

  playMechanicalClick('play');
  if (durationSec > 0 && playheadSec >= durationSec - 0.08) {
    playheadSec = 0;
    try { player.currentTime = 0; } catch {}
  }
  applyPlaybackRate();
  ensurePlayAnalyser();
  player.play().then(() => {
    mode = 'playing';
    renderTransportUI();
    startLoop();
  }).catch(() => {
    mode = 'paused';
    renderTransportUI();
  });
}

function ensurePlayAnalyser() {
  if (playMediaSource) return;
  const ctx = ensureAudioCtx();
  if (!ctx) return;
  try {
    playMediaSource = ctx.createMediaElementSource(player);
    playAnalyser = ctx.createAnalyser();
    playAnalyser.fftSize = 256;
    playMeterData = new Uint8Array(playAnalyser.frequencyBinCount);
    playMediaSource.connect(playAnalyser);
    playAnalyser.connect(ctx.destination);
  } catch {
    playAnalyser = null;
  }
}

player.addEventListener('loadedmetadata', () => {
  if (Number.isFinite(player.duration) && player.duration > 0) {
    durationSec = player.duration;
    renderTransportUI();
  }
});
player.addEventListener('ended', () => {
  stopLoop();
  playheadSec = 0;
  try { player.currentTime = 0; } catch {}
  mode = 'idle';
  renderTransportUI();
});

function seekTo(sec) {
  if (!memoBlob || mode === 'recording') return;
  const clamped = Math.max(0, Math.min(durationSec || sec, sec));
  playheadSec = clamped;
  try { player.currentTime = clamped; } catch {}
  renderTransportUI();
}

function addMark() {
  if (mode === 'idle') return;
  playMechanicalClick('mark');
  const t = mode === 'recording' ? Math.max(0, (performance.now() - recStartPerf) / 1000) : playheadSec;
  marks.push({ id: nextMarkId++, t });
  const idx = marks.length;
  showToast(tr('markAdded', { n: idx, t: fmtTime(t, true) }));
  renderMarks();
  updateTimelineUI();
}

function triggerDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.setAttribute('href', url);
  a.setAttribute('download', filename);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => { try { URL.revokeObjectURL(url); } catch {} }, 1500);
  hasExported = true;
  setNotice('noticeExported', 'ok', { file: filename });
  showToast(filename);
}

async function exportWav() {
  if (!memoBlob || mode === 'recording') return false;
  playMechanicalClick('detent');
  const btn = el('btnWav');
  btn.setAttribute('aria-busy', 'true');
  btn.disabled = true;
  try {
    let out = wavBlob;
    if (!out) {
      if (!wavReadyPromise) wavReadyPromise = prepareWavBlob(memoBlob);
      out = await wavReadyPromise;
    }
    if (!out) {
      if (memoBlob) {
        triggerDownload(memoBlob, fileStamp() + '.' + memoExt);
        return true;
      }
      setNotice('noticeWavError', 'warn');
      showToast(tr('noticeWavError'));
      return false;
    }
    wavBlob = out;
    triggerDownload(out, fileStamp() + '.wav');
    return true;
  } finally {
    btn.removeAttribute('aria-busy');
    renderTransportUI();
  }
}

function exportNative() {
  if (!memoBlob || mode === 'recording') return;
  playMechanicalClick('detent');
  triggerDownload(memoBlob, fileStamp() + '.' + memoExt);
}

// Synthetic 12s Braun-inspired demo memo (chime cadence + voice-range warm chords + 3 marks).
function buildDemoMemo() {
  const sr = 22050;
  const dur = 12.0;
  const len = Math.floor(sr * dur);
  const buf = {
    sampleRate: sr,
    numberOfChannels: 1,
    length: len,
    getChannelData: () => data
  };
  const data = new Float32Array(len);
  const phrases = [
    { start: 0.35, len: 1.7, freqs: [220, 330, 440] },
    { start: 2.40, len: 2.6, freqs: [261.63, 329.63, 392] },
    { start: 6.10, len: 2.4, freqs: [293.66, 369.99, 440] },
    { start: 9.50, len: 1.9, freqs: [246.94, 329.63, 493.88] }
  ];
  for (const ph of phrases) {
    const i0 = Math.floor(ph.start * sr);
    const i1 = Math.min(len, Math.floor((ph.start + ph.len) * sr));
    for (let i = i0; i < i1; i++) {
      const t = (i - i0) / sr;
      const env = Math.min(1, t / 0.04) * Math.exp(-t / (ph.len * 0.65));
      const cadence = 0.65 + 0.35 * Math.sin(2 * Math.PI * 3.4 * t);
      let s = 0;
      for (const f of ph.freqs) s += Math.sin(2 * Math.PI * f * t);
      data[i] += (s / ph.freqs.length) * 0.34 * env * cadence;
    }
  }
  return encodeWavFromBuffer(buf);
}

function loadDemo() {
  playMechanicalClick('play');
  clearMemoImmediate();
  const blob = buildDemoMemo();
  durationSec = 12.0;
  playheadSec = 0;
  marks = [
    { id: nextMarkId++, t: 2.4 },
    { id: nextMarkId++, t: 6.1 },
    { id: nextMarkId++, t: 9.5 }
  ];
  loadMemoBlob(blob, 'audio/wav', 'wav', true);
  setNotice('noticeDemo', 'ok');
  renderMarks();
  renderTransportUI();
  const help = el('helpDialog');
  if (help.open) help.close();
}

// Clipboard helper with fallback.
async function copyText(text) {
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {}
  try {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.setAttribute('readonly', '');
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.append(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  } catch {
    return false;
  }
}

// Wire transport & controls.
el('btnRec').onclick = () => {
  if (memoBlob) {
    askConfirm({
      titleKey: 'confirmOverwriteTitle',
      bodyKey: 'confirmOverwriteBody',
      actionKey: 'confirmOverwriteAction',
      showExport: true
    }, () => startRecording());
  } else {
    startRecording();
  }
};
el('btnPlay').onclick = togglePlay;
el('btnStop').onclick = stopTransport;
el('btnMark').onclick = addMark;
el('btnReset').onclick = () => {
  if (!memoBlob && mode === 'idle') return;
  playMechanicalClick('clear');
  if (mode === 'recording' || memoBlob) {
    askConfirm({
      titleKey: 'confirmClearTitle',
      bodyKey: 'confirmClearBody',
      actionKey: 'confirmClearAction',
      showExport: mode !== 'recording' && Boolean(memoBlob)
    }, () => clearMemoImmediate());
  } else {
    clearMemoImmediate();
  }
};

el('speed075').onclick = () => setSpeed(0.75);
el('speed100').onclick = () => setSpeed(1);
el('speed125').onclick = () => setSpeed(1.25);

function setSpeed(val) {
  if (![0.75, 1, 1.25].includes(val)) return;
  playMechanicalClick('detent');
  prefs.speed = val;
  savePrefs();
  applyPlaybackRate();
  renderTransportUI();
}

el('btnWav').onclick = exportWav;
el('btnWebm').onclick = exportNative;

el('btnCopyMarks').onclick = async () => {
  if (!marks.length) return;
  playMechanicalClick('detent');
  const text = [...marks].sort((a, b) => a.t - b.t)
    .map((m, i) => String(i + 1).padStart(2, '0') + ' ' + fmtTime(m.t, true))
    .join('\n');
  const ok = await copyText(text);
  showToast(ok ? tr('copied') : text);
};

// Timeline click / drag scrubbing + keyboard arrows.
const timeline = el('timeline');
function scrubFromEvent(e) {
  if (!memoBlob || mode === 'recording' || durationSec <= 0) return;
  const rect = timeline.getBoundingClientRect();
  if (rect.width <= 0) return;
  const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  seekTo(frac * durationSec);
}
timeline.addEventListener('pointerdown', e => {
  if (!memoBlob || mode === 'recording') return;
  isScrubbing = true;
  try { timeline.setPointerCapture(e.pointerId); } catch {}
  scrubFromEvent(e);
});
timeline.addEventListener('pointermove', e => {
  if (!isScrubbing) return;
  scrubFromEvent(e);
});
timeline.addEventListener('pointerup', () => { isScrubbing = false; });
timeline.addEventListener('pointercancel', () => { isScrubbing = false; });
timeline.addEventListener('keydown', e => {
  if (!memoBlob || mode === 'recording') return;
  if (e.key === 'ArrowRight') { e.preventDefault(); seekTo(playheadSec + 2); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); seekTo(playheadSec - 2); }
});

// Confirmation dialog wiring.
el('confirmCancel').onclick = () => {
  pendingConfirm = null;
  el('confirmDialog').close();
};
el('confirmExport').onclick = async () => {
  const btn = el('confirmExport');
  btn.disabled = true;
  const ok = await exportWav();
  btn.disabled = false;
  if (ok) {
    btn.textContent = '✓ ' + tr('saveFirst');
    btn.classList.add('is-done');
  }
};
el('confirmProceed').onclick = () => {
  const fn = pendingConfirm;
  pendingConfirm = null;
  el('confirmDialog').close();
  if (fn) fn();
};

// Help dialog, preferences & R053 Share button.
const helpDialog = el('helpDialog');
el('help').onclick = () => helpDialog.showModal();
el('toggleSound').checked = prefs.keySound;
el('toggleSound').onchange = e => {
  prefs.keySound = Boolean(e.target.checked);
  savePrefs();
  if (prefs.keySound) playMechanicalClick('detent');
};
el('btnDemo').onclick = loadDemo;
const demoInline = el('btnDemoInline');
if (demoInline) demoInline.onclick = loadDemo;

el('btnShare').onclick = async () => {
  const shareUrl = location.protocol === 'file:'
    ? 'https://peterkuo.github.io/pocket-tape/'
    : location.origin + location.pathname;
  const payload = { title: tr('shareTitle'), text: tr('shareText'), url: shareUrl };
  if (typeof navigator.share === 'function') {
    try {
      await navigator.share(payload);
      return;
    } catch (err) {
      if (err && err.name === 'AbortError') return;
    }
  }
  const ok = await copyText(shareUrl);
  showToast(ok ? tr('shareCopied') : shareUrl);
};

el('btnRecover').onclick = () => {
  deleteStorage(PREFS_KEY);
  try { history.go(0); } catch {}
};

// Desktop keyboard shortcuts (ignored when modals are open or inputs focused).
document.addEventListener('keydown', e => {
  if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
  if (helpDialog.open || el('confirmDialog').open) return;
  const tag = document.activeElement?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
  if (e.key === '?') { e.preventDefault(); helpDialog.showModal(); }
  else if (e.key === ' ' && tag !== 'BUTTON' && tag !== 'A' && memoBlob && mode !== 'recording') {
    e.preventDefault();
    togglePlay();
  } else if ((e.key === 'm' || e.key === 'M') && mode !== 'idle') {
    e.preventDefault();
    addMark();
  } else if (e.key === 'Escape' && (mode === 'playing' || mode === 'recording')) {
    stopTransport();
  }
});

// Guard against accidental tab close while recording or holding an unsaved take.
window.addEventListener('beforeunload', e => {
  if (mode === 'recording' || (memoBlob && !isDemo && !hasExported)) {
    e.preventDefault();
    e.returnValue = '';
  }
});

// Clean up microphone & AudioContext on page unload.
window.addEventListener('pagehide', () => {
  stopLoop();
  releaseMediaStream();
  if (audioCtx && audioCtx.state !== 'closed') {
    try { audioCtx.close(); } catch {}
  }
});

// Translation.
function translate() {
  const code = currentLang();
  const t = messages[code] || messages.en;
  document.documentElement.lang = code;
  document.documentElement.dir = code === 'ar' ? 'rtl' : 'ltr';
  document.title = t.appName;
  language.options[0].textContent = t.auto;
  language.value = choice || 'auto';
  for (const id of ['language', 'help', 'close']) el(id).setAttribute('aria-label', t[id]);
  el('btnRec').setAttribute('aria-label', t.ariaRec);
  el('btnStop').setAttribute('aria-label', t.ariaStop);
  el('btnMark').setAttribute('aria-label', t.ariaMark);
  el('btnReset').setAttribute('aria-label', t.ariaClear);
  el('timeline').setAttribute('aria-label', t.ariaTimeline);
  if (moreApps) moreApps.setAttribute('aria-label', t.moreAppsAria);
  for (const node of document.querySelectorAll('[data-text]')) {
    node.textContent = t[node.dataset.text] ?? messages.en[node.dataset.text] ?? '';
  }
  el('notice').textContent = tr(noticeKey, noticeVars);
  el('notice').className = 'notice' + (noticeTone ? ' is-' + noticeTone : '');
  renderMarks();
  renderTransportUI();
}

language.onchange = () => {
  choice = matchLanguage(language.value);
  if (choice) writeStorage(LANG_KEY, choice);
  else deleteStorage(LANG_KEY);
  if (location.protocol !== 'file:') {
    const url = new URL(location.href);
    url.searchParams.delete('lang');
    history.replaceState(null, '', url);
  }
  translate();
};

window.addEventListener('languagechange', () => { if (!choice) translate(); });

translate();
