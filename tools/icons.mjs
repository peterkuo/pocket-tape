// Generate Dieter Rams Braun-inspired cassette recorder icons (180, 192, 512).
// Pure Node built-in zlib, zero external dependencies.
import { deflateSync, crc32 } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';

function u32(n) {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n >>> 0);
  return b;
}

function chunk(type, data) {
  const input = Buffer.concat([Buffer.from(type), data]);
  return Buffer.concat([u32(data.length), input, u32(crc32(input))]);
}

function mix(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    a[0] + (b[0] - a[0]) * k,
    a[1] + (b[1] - a[1]) * k,
    a[2] + (b[2] - a[2]) * k
  ];
}

function roundedBoxDist(x, y, cx, cy, hw, hh, r) {
  const dx = Math.abs(x - cx) - hw + r;
  const dy = Math.abs(y - cy) - hh + r;
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
}

// Palette: matte warm bone chassis, smoked charcoal window, anodized aluminum hubs, Braun vermilion REC dot
const BG = [233, 231, 224];
const BG_SHADE = [214, 211, 203];
const BORDER = [189, 185, 176];
const WINDOW_BG = [34, 36, 38];
const WINDOW_TOP = [48, 51, 54];
const WINDOW_EDGE = [19, 20, 21];
const TAPE_OXIDE = [58, 43, 36];
const TAPE_EDGE = [86, 66, 56];
const HUB = [226, 224, 217];
const HUB_HOLE = [26, 28, 30];
const LABEL = [242, 239, 232];
const LABEL_STRIPE = [200, 75, 40];
const DOT_SPEAKER = [92, 91, 86];
const REC = [200, 75, 40];
const REC_HI = [220, 102, 66];
const KEY_DARK = [46, 48, 50];
const KEY_LIGHT = [218, 215, 207];

function sample(u, v) {
  // Subtle vertical aluminum tone
  let col = mix(BG, BG_SHADE, Math.max(0, Math.min(1, (v - 0.1) * 0.6)));

  // Soft outer rim bevel for icon depth
  const bodyD = roundedBoxDist(u, v, 0.5, 0.5, 0.45, 0.45, 0.12);
  if (bodyD > 0) {
    col = mix(col, BORDER, Math.min(1, bodyD * 18));
  } else if (bodyD > -0.025) {
    col = mix(col, [248, 247, 243], (0.025 + bodyD) / 0.025 * 0.45);
  }

  // Speaker dot matrix (top left: 5x3)
  for (let row = 0; row < 3; row++) {
    for (let cx = 0; cx < 5; cx++) {
      const px = 0.17 + cx * 0.055;
      const py = 0.16 + row * 0.055;
      const d = Math.hypot(u - px, v - py);
      if (d < 0.017) col = mix(DOT_SPEAKER, col, Math.max(0, (d - 0.011) / 0.006));
    }
  }

  // Iconic Braun vermilion REC LED + ring (top right)
  const recD = Math.hypot(u - 0.78, v - 0.215);
  if (recD < 0.088) {
    col = mix(BORDER, col, Math.max(0, (recD - 0.08) / 0.008));
  }
  if (recD < 0.068) {
    const recCol = mix(REC_HI, REC, Math.max(0, (v - 0.16) / 0.11));
    col = mix(recCol, BORDER, Math.max(0, (recD - 0.06) / 0.008));
  }

  // Recessed smoked cassette window
  const winD = roundedBoxDist(u, v, 0.5, 0.53, 0.34, 0.19, 0.04);
  if (winD < 0.014) {
    if (winD > 0) {
      col = mix(BORDER, col, Math.min(1, winD / 0.014));
    } else {
      let wc = mix(WINDOW_TOP, WINDOW_BG, Math.max(0, (v - 0.34) / 0.38));
      // Inner top bevel shadow
      if (winD > -0.018) wc = mix(WINDOW_EDGE, wc, (-winD) / 0.018);

      // Subtle label band across top of cassette
      if (v > 0.385 && v < 0.43 && u > 0.21 && u < 0.79) {
        wc = mix(LABEL, WINDOW_BG, 0.08);
        if (v > 0.415) wc = LABEL_STRIPE;
      }

      // Magnetic tape spools (left fuller than right — iconic cassette ratio!)
      const lcx = 0.355, rcx = 0.645, cy = 0.565;
      const dL = Math.hypot(u - lcx, v - cy);
      const dR = Math.hypot(u - rcx, v - cy);

      if (dL < 0.118) {
        wc = mix(TAPE_OXIDE, TAPE_EDGE, Math.sin((dL * 240)) * 0.2 + 0.3);
      }
      if (dR < 0.088) {
        wc = mix(TAPE_OXIDE, TAPE_EDGE, Math.sin((dR * 240)) * 0.2 + 0.3);
      }

      // Tape hubs (silver ring + dark spindle hole + 6 notches)
      for (const [hx, hd] of [[lcx, dL], [rcx, dR]]) {
        if (hd < 0.056 && hd >= 0.032) {
          wc = mix(HUB, wc, Math.max(0, (hd - 0.051) / 0.005));
          const ang = Math.atan2(v - cy, u - hx);
          const spoke = Math.cos(ang * 6);
          if (hd < 0.044 && spoke > 0.45) wc = HUB_HOLE;
        } else if (hd < 0.032) {
          wc = HUB_HOLE;
        }
      }

      // Subtle tape head bridge below reels
      const bridgeD = roundedBoxDist(u, v, 0.5, 0.695, 0.17, 0.025, 0.01);
      if (bridgeD < 0) wc = [58, 61, 64];

      col = mix(wc, col, Math.max(0, (winD + 0.004) / 0.004));
    }
  }

  // Three tactile mechanical transport keys at bottom
  const keys = [
    { cx: 0.26, col: REC },
    { cx: 0.50, col: KEY_DARK },
    { cx: 0.74, col: KEY_LIGHT }
  ];
  for (const k of keys) {
    const kd = roundedBoxDist(u, v, k.cx, 0.825, 0.095, 0.052, 0.018);
    if (kd < 0.008) {
      if (kd > 0) col = mix(BORDER, col, kd / 0.008);
      else col = k.col;
    }
  }

  return col;
}

mkdirSync('icons', { recursive: true });
for (const n of [180, 192, 512]) {
  const data = Buffer.alloc((n * 3 + 1) * n);
  const ss = n <= 192 ? 2 : 1; // 2x supersampling for crisp small icons
  for (let y = 0; y < n; y++) {
    const rowOff = y * (n * 3 + 1);
    data[rowOff] = 0;
    for (let x = 0; x < n; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (x + (sx + 0.5) / ss) / n;
          const v = (y + (sy + 0.5) / ss) / n;
          const c = sample(u, v);
          r += c[0]; g += c[1]; b += c[2];
        }
      }
      const denom = ss * ss;
      const off = rowOff + 1 + x * 3;
      data[off] = Math.round(r / denom);
      data[off + 1] = Math.round(g / denom);
      data[off + 2] = Math.round(b / denom);
    }
  }
  const png = Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk('IHDR', Buffer.concat([u32(n), u32(n), Buffer.from([8, 2, 0, 0, 0])])),
    chunk('IDAT', deflateSync(data, { level: 9 })),
    chunk('IEND', Buffer.alloc(0))
  ]);
  writeFileSync('icons/app-' + n + '.png', png);
}
console.log('Generated pocket-tape icons: 180, 192, 512');
