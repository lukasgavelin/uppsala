import * as THREE from 'three/webgpu';

// Seeded deterministic PRNG (Mulberry32)
export function createRng(seed = 1337) {
  let a = seed >>> 0;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Fast tileable 2D value noise grid for seamless procedural textures
function buildTileableNoiseTable(size, seed) {
  const rng = createRng(seed);
  const table = new Float32Array(size * size);
  for (let i = 0; i < table.length; i++) table[i] = rng();
  return { size, table };
}

function sampleTileableNoise(nt, x, y) {
  const s = nt.size;
  const fx = ((x % s) + s) % s;
  const fy = ((y % s) + s) % s;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = (x0 + 1) % s;
  const y1 = (y0 + 1) % s;
  const tx = fx - x0;
  const ty = fy - y0;
  const sx = tx * tx * (3 - 2 * tx);
  const sy = ty * ty * (3 - 2 * ty);
  const t = nt.table;
  const a = t[y0 * s + x0];
  const b = t[y0 * s + x1];
  const c = t[y1 * s + x0];
  const d = t[y1 * s + x1];
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
}

function fbmTileable(nt, u, v, baseFreq, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let freq = baseFreq;
  for (let o = 0; o < octaves; o++) {
    sum += amp * sampleTileableNoise(nt, u * freq, v * freq);
    norm += amp;
    amp *= 0.5;
    freq *= 2;
  }
  return sum / norm;
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v | 0;
}

function heightToNormalData(heightBuf, w, h, strength = 3.2) {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) {
    const ym = (y - 1 + h) % h;
    const yp = (y + 1) % h;
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const tl = heightBuf[ym * w + xm];
      const t = heightBuf[ym * w + x];
      const tr = heightBuf[ym * w + xp];
      const l = heightBuf[y * w + xm];
      const r = heightBuf[y * w + xp];
      const bl = heightBuf[yp * w + xm];
      const b = heightBuf[yp * w + x];
      const br = heightBuf[yp * w + xp];

      const dx = tr + 2 * r + br - (tl + 2 * l + bl);
      const dy = bl + 2 * b + br - (tl + 2 * t + tr);

      let nx = -dx * strength;
      let ny = dy * strength;
      let nz = 1.0;
      const invLen = 1.0 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      data[idx] = clampByte((nx * 0.5 + 0.5) * 255);
      data[idx + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      data[idx + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }
  return data;
}

function makeCanvasFromRGBA(rgba, w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const img = new ImageData(rgba, w, h);
  ctx.putImageData(img, 0, 0);
  return c;
}

function makeGrayCanvas(buf, w, h) {
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) {
    const g = clampByte(buf[i] * 255);
    const j = i * 4;
    rgba[j] = g;
    rgba[j + 1] = g;
    rgba[j + 2] = g;
    rgba[j + 3] = 255;
  }
  return makeCanvasFromRGBA(rgba, w, h);
}

function configureTexture(tex, repeatX, repeatY, isColor, anisotropy) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function nextFrame() {
  return new Promise((resolve) => requestAnimationFrame(resolve));
}

// ---------- Texture Generators ----------

function genCobblestone(w, h) {
  const cols = 16;
  const rows = 16;
  const rng = createRng(9012);
  const nt = buildTileableNoiseTable(64, 412);

  // Jittered Voronoi stone centers on [0..cols) x [0..rows)
  const ptsU = new Float32Array(cols * rows);
  const ptsV = new Float32Array(cols * rows);
  const tone = new Float32Array(cols * rows);
  const warmth = new Float32Array(cols * rows);
  const polish = new Float32Array(cols * rows);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const idx = r * cols + c;
      const rowOffset = (r % 2) * 0.42;
      ptsU[idx] = ((c + rowOffset + 0.18 + rng() * 0.64) % cols) / cols;
      ptsV[idx] = (r + 0.18 + rng() * 0.64) / rows;
      tone[idx] = 0.36 + rng() * 0.34;
      warmth[idx] = rng();
      polish[idx] = rng();
    }
  }

  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    const gr = Math.floor(v * rows);
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const gc = Math.floor(u * cols);

      let d1 = 999;
      let d2 = 999;
      let bestIdx = 0;

      for (let dr = -1; dr <= 1; dr++) {
        const rr = (gr + dr + rows) % rows;
        for (let dc = -1; dc <= 1; dc++) {
          const cc = (gc + dc + cols) % cols;
          const idx = rr * cols + cc;
          let du = ptsU[idx] - u;
          let dv = ptsV[idx] - v;
          if (du > 0.5) du -= 1;
          if (du < -0.5) du += 1;
          if (dv > 0.5) dv -= 1;
          if (dv < -0.5) dv += 1;
          const dist = Math.hypot(du * cols, dv * rows);
          if (dist < d1) {
            d2 = d1;
            d1 = dist;
            bestIdx = idx;
          } else if (dist < d2) {
            d2 = dist;
          }
        }
      }

      // Edge distance (0 at boundary, ~0.45 at stone center)
      const edge = d2 - d1;
      const nMicro = fbmTileable(nt, u, v, 24, 3);
      const nSpeck = sampleTileableNoise(nt, u * 56, v * 56);
      const jitterEdge = edge + (nMicro - 0.5) * 0.065;

      const idxP = py * w + px;
      const idx4 = idxP * 4;

      // Mortar gap width ~ 0.11
      const stoneMask = Math.max(0, Math.min(1, (jitterEdge - 0.085) / 0.13));
      const dome = Math.pow(stoneMask, 0.55) * (0.78 + 0.22 * nMicro);
      height[idxP] = dome;

      if (stoneMask <= 0.02) {
        // Dark mortar with dry summer dust and rare subtle crevice moss tint
        const dust = 0.29 + nMicro * 0.11;
        const mossHint = nMicro > 0.68 ? 0.04 : 0;
        albedo[idx4] = clampByte((dust - mossHint * 0.4) * 255);
        albedo[idx4 + 1] = clampByte((dust + mossHint * 0.5 - 0.01) * 255);
        albedo[idx4 + 2] = clampByte((dust - 0.03) * 255);
        albedo[idx4 + 3] = 255;
        rough[idxP] = 0.96;
      } else {
        const base = tone[bestIdx];
        const wrm = warmth[bestIdx];
        const speck = (nSpeck - 0.5) * 0.15 + (nMicro - 0.5) * 0.09;
        // Bohus pink granite vs Uppsala grey/warm granite
        let rCol = base + (wrm > 0.55 ? 0.08 : 0.01) + speck;
        let gCol = base + (wrm > 0.55 ? 0.02 : 0.01) + speck;
        let bCol = base + (wrm > 0.55 ? -0.02 : 0.02) + speck;
        // Blend edge toward dusty mortar
        const edgeFade = 0.68 + 0.32 * stoneMask;
        rCol *= edgeFade;
        gCol *= edgeFade;
        bCol *= edgeFade;
        albedo[idx4] = clampByte(rCol * 255);
        albedo[idx4 + 1] = clampByte(gCol * 255);
        albedo[idx4 + 2] = clampByte(bCol * 255);
        albedo[idx4 + 3] = 255;
        // Polished tops catch golden hour evening sheen!
        const topPolish = 0.42 + polish[bestIdx] * 0.28 + (1 - stoneMask) * 0.34;
        rough[idxP] = Math.min(0.95, Math.max(0.42, topPolish + (nMicro - 0.5) * 0.12));
      }
    }
  }

  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, 3.8), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

function genPavingStone(w, h) {
  const cols = 8;
  const rows = 14;
  const rng = createRng(5521);
  const nt = buildTileableNoiseTable(64, 719);
  const cellTone = new Float32Array(cols * rows);
  for (let i = 0; i < cellTone.length; i++) cellTone[i] = 0.48 + (rng() - 0.5) * 0.14;

  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    const vr = v * rows;
    const r = Math.floor(vr);
    const fy = vr - r;
    const rowShift = (r % 2) * 0.5;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const uc = (u * cols + rowShift) % cols;
      const c = Math.floor(uc);
      const fx = uc - c;

      const idxP = py * w + px;
      const idx4 = idxP * 4;
      const n1 = fbmTileable(nt, u, v, 20, 3);
      const n2 = sampleTileableNoise(nt, u * 64, v * 64);

      const ex = Math.min(fx, 1 - fx);
      const ey = Math.min(fy, 1 - fy);
      const bevelX = Math.min(1, Math.max(0, (ex - 0.025) / 0.055));
      const bevelY = Math.min(1, Math.max(0, (ey - 0.04) / 0.07));
      const mask = bevelX * bevelY;

      height[idxP] = mask * (0.85 + n1 * 0.15);
      const t = cellTone[(r % rows) * cols + (c % cols)];
      const grain = (n1 - 0.5) * 0.09 + (n2 - 0.5) * 0.07;
      const col = mask > 0.05 ? t + grain : 0.25 + n1 * 0.06;

      albedo[idx4] = clampByte((col + 0.015) * 255);
      albedo[idx4 + 1] = clampByte(col * 255);
      albedo[idx4 + 2] = clampByte((col - 0.01) * 255);
      albedo[idx4 + 3] = 255;

      rough[idxP] = mask > 0.1 ? 0.56 + (n1 - 0.5) * 0.18 : 0.94;
    }
  }

  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, 2.6), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

function genGraniteQuay(w, h, wetBand = false) {
  const cols = 4;
  const rows = 6;
  const rng = createRng(3318);
  const nt = buildTileableNoiseTable(64, 319);
  const cellTone = new Float32Array(cols * rows);
  for (let i = 0; i < cellTone.length; i++) cellTone[i] = 0.45 + (rng() - 0.5) * 0.14;

  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    const vr = v * rows;
    const r = Math.floor(vr);
    const fy = vr - r;
    const rowShift = (r % 2) * 0.5;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const uc = (u * cols + rowShift) % cols;
      const c = Math.floor(uc);
      const fx = uc - c;

      const idxP = py * w + px;
      const idx4 = idxP * 4;
      const n1 = fbmTileable(nt, u, v, 14, 4);
      const nChisel = sampleTileableNoise(nt, u * 48, v * 16);

      const ex = Math.min(fx, 1 - fx);
      const ey = Math.min(fy, 1 - fy);
      const mask = Math.min(1, Math.max(0, (ex - 0.018) / 0.04)) * Math.min(1, Math.max(0, (ey - 0.025) / 0.05));

      height[idxP] = mask * (0.76 + 0.16 * n1 + 0.08 * nChisel);
      const base = cellTone[(r % rows) * cols + (c % cols)] + (n1 - 0.5) * 0.12 + (nChisel - 0.5) * 0.06;

      let rc = base + 0.02;
      let gc = base + 0.005;
      let bc = base - 0.015;
      let rg = mask > 0.1 ? 0.68 + (n1 - 0.5) * 0.16 : 0.95;

      if (wetBand && v > 0.58) {
        const wetT = Math.min(1, (v - 0.58) / 0.25);
        rc *= 1 - 0.42 * wetT;
        gc *= 1 - 0.34 * wetT;
        bc *= 1 - 0.38 * wetT;
        rg = rg * (1 - wetT) + 0.26 * wetT;
      }

      if (mask <= 0.06) {
        rc *= 0.52;
        gc *= 0.52;
        bc *= 0.52;
      }

      albedo[idx4] = clampByte(rc * 255);
      albedo[idx4 + 1] = clampByte(gc * 255);
      albedo[idx4 + 2] = clampByte(bc * 255);
      albedo[idx4 + 3] = 255;
      rough[idxP] = rg;
    }
  }

  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, 3.0), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

function genPlaster(w, h, hexColor, seed) {
  const col = new THREE.Color(hexColor);
  const nt = buildTileableNoiseTable(64, seed);
  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const idxP = py * w + px;
      const idx4 = idxP * 4;

      const macro = fbmTileable(nt, u, v, 6, 3);
      const grain = fbmTileable(nt, u, v, 28, 3);
      const pit = sampleTileableNoise(nt, u * 64, v * 64);

      const hVal = 0.55 + (macro - 0.5) * 0.14 + (grain - 0.5) * 0.26 + (pit - 0.5) * 0.15;
      height[idxP] = Math.max(0, Math.min(1, hVal));

      const mod = 0.94 + (macro - 0.5) * 0.09 + (grain - 0.5) * 0.07 + (pit - 0.5) * 0.04;
      albedo[idx4] = clampByte(col.r * mod * 255);
      albedo[idx4 + 1] = clampByte(col.g * mod * 255);
      albedo[idx4 + 2] = clampByte(col.b * mod * 255);
      albedo[idx4 + 3] = 255;

      rough[idxP] = Math.min(0.98, Math.max(0.76, 0.87 + (macro - 0.5) * 0.12 + (pit - 0.5) * 0.06));
    }
  }

  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, 2.0), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

function genBrick(w, h, baseHex = 0x9b4b38, seed = 4201) {
  const baseCol = new THREE.Color(baseHex);
  const cols = 8;
  const rows = 20;
  const rng = createRng(seed);
  const nt = buildTileableNoiseTable(64, seed + 19);
  const brickShift = new Float32Array(cols * rows);
  const brickHue = new Float32Array(cols * rows);
  for (let i = 0; i < brickShift.length; i++) {
    brickShift[i] = (rng() - 0.5) * 0.24;
    brickHue[i] = (rng() - 0.5) * 0.1;
  }

  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    const vr = v * rows;
    const r = Math.floor(vr);
    const fy = vr - r;
    const shift = (r % 2) * 0.5;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const uc = (u * cols + shift) % cols;
      const c = Math.floor(uc);
      const fx = uc - c;

      const idxP = py * w + px;
      const idx4 = idxP * 4;
      const n1 = fbmTileable(nt, u, v, 24, 3);
      const grit = sampleTileableNoise(nt, u * 64, v * 64);

      const mx = Math.min(fx, 1 - fx);
      const my = Math.min(fy, 1 - fy);
      const mask = Math.min(1, Math.max(0, (mx - 0.03) / 0.04)) * Math.min(1, Math.max(0, (my - 0.08) / 0.09));

      height[idxP] = mask * (0.72 + 0.18 * n1 + 0.1 * grit) + (1 - mask) * 0.2;

      if (mask < 0.15) {
        // Sandy lime mortar
        const m = 0.64 + (n1 - 0.5) * 0.12 + (grit - 0.5) * 0.08;
        albedo[idx4] = clampByte(m * 255);
        albedo[idx4 + 1] = clampByte((m - 0.02) * 255);
        albedo[idx4 + 2] = clampByte((m - 0.06) * 255);
        albedo[idx4 + 3] = 255;
        rough[idxP] = 0.95;
      } else {
        const bi = (r % rows) * cols + (c % cols);
        const mod = 1.0 + brickShift[bi] + (n1 - 0.5) * 0.14 + (grit - 0.5) * 0.07;
        const rc = baseCol.r * mod + brickHue[bi];
        const gc = baseCol.g * mod - brickHue[bi] * 0.3;
        const bc = baseCol.b * mod - brickHue[bi] * 0.5;
        albedo[idx4] = clampByte(rc * 255);
        albedo[idx4 + 1] = clampByte(gc * 255);
        albedo[idx4 + 2] = clampByte(bc * 255);
        albedo[idx4 + 3] = 255;
        rough[idxP] = 0.8 + (n1 - 0.5) * 0.14;
      }
    }
  }

  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, 3.0), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

function genSheetMetalRoof(w, h) {
  const seams = 12;
  const nt = buildTileableNoiseTable(64, 8112);
  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    // Cross-sheet horizontal lock seam every 0.5 V
    const hSeam = Math.exp(-Math.pow(((v * 2) % 1 - 0.5) * 32, 2));
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const idxP = py * w + px;
      const idx4 = idxP * 4;
      const us = (u * seams) % 1;
      const distSeam = Math.min(us, 1 - us);
      // Standing seam raised rib
      const rib = Math.exp(-Math.pow(distSeam * 28, 2));
      const oilCanning = Math.sin(us * Math.PI) * 0.08;
      const n1 = fbmTileable(nt, u, v, 10, 3);

      height[idxP] = Math.min(1, 0.25 + rib * 0.72 + hSeam * 0.2 + oilCanning + (n1 - 0.5) * 0.06);

      // Dark slate-charcoal painted sheet metal with slight highlight along seam edges
      const base = 0.15 + (n1 - 0.5) * 0.03 + rib * 0.06;
      albedo[idx4] = clampByte(base * 255);
      albedo[idx4 + 1] = clampByte((base + 0.008) * 255);
      albedo[idx4 + 2] = clampByte((base + 0.018) * 255);
      albedo[idx4 + 3] = 255;

      rough[idxP] = Math.max(0.28, Math.min(0.75, 0.48 - rib * 0.14 + (n1 - 0.5) * 0.14));
    }
  }

  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, 3.6), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

function genWood(w, h, dark = false) {
  const planks = 6;
  const rng = createRng(dark ? 6611 : 6612);
  const nt = buildTileableNoiseTable(64, dark ? 711 : 712);
  const plankShift = new Float32Array(planks);
  for (let i = 0; i < planks; i++) plankShift[i] = (rng() - 0.5) * 0.14;

  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  const baseR = dark ? 0.38 : 0.52;
  const baseG = dark ? 0.23 : 0.36;
  const baseB = dark ? 0.13 : 0.23;

  for (let py = 0; py < h; py++) {
    const v = py / h;
    const vp = v * planks;
    const p = Math.floor(vp) % planks;
    const fy = vp - Math.floor(vp);
    const ey = Math.min(fy, 1 - fy);
    const gap = Math.min(1, Math.max(0, (ey - 0.025) / 0.035));
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const idxP = py * w + px;
      const idx4 = idxP * 4;

      const grainBase = fbmTileable(nt, u * 0.25 + p * 0.31, v * 3.5, 8, 3);
      const rings = Math.sin((v * 26 + grainBase * 7.5) * Math.PI) * 0.5 + 0.5;
      const fiber = sampleTileableNoise(nt, u * 16, v * 64);

      height[idxP] = gap * (0.72 + rings * 0.18 + fiber * 0.1);
      const tone = (0.88 + plankShift[p] + (rings - 0.5) * 0.16 + (fiber - 0.5) * 0.08) * (0.35 + 0.65 * gap);

      albedo[idx4] = clampByte(baseR * tone * 255);
      albedo[idx4 + 1] = clampByte(baseG * tone * 255);
      albedo[idx4 + 2] = clampByte(baseB * tone * 255);
      albedo[idx4 + 3] = 255;

      rough[idxP] = gap < 0.2 ? 0.92 : (dark ? 0.42 : 0.66) + (rings - 0.5) * 0.12;
    }
  }

  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, 2.4), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

function genMicroSurface(w, h, hexColor, roughBase, roughVar, bumpScale, seed, streakY = 1) {
  const col = new THREE.Color(hexColor);
  const nt = buildTileableNoiseTable(64, seed);
  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const idxP = py * w + px;
      const idx4 = idxP * 4;
      const n1 = fbmTileable(nt, u, v * streakY, 16, 3);
      const n2 = sampleTileableNoise(nt, u * 48, v * 48 * streakY);
      height[idxP] = 0.5 + (n1 - 0.5) * 0.35 + (n2 - 0.5) * 0.2;
      const mod = 0.93 + (n1 - 0.5) * 0.14 + (n2 - 0.5) * 0.06;
      albedo[idx4] = clampByte(col.r * mod * 255);
      albedo[idx4 + 1] = clampByte(col.g * mod * 255);
      albedo[idx4 + 2] = clampByte(col.b * mod * 255);
      albedo[idx4 + 3] = 255;
      rough[idxP] = Math.min(0.98, Math.max(0.15, roughBase + (n1 - 0.5) * roughVar));
    }
  }

  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, bumpScale), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

function genAwningStripe(w, h) {
  const nt = buildTileableNoiseTable(64, 5151);
  const stripes = 6;
  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const idxP = py * w + px;
      const idx4 = idxP * 4;
      const weave =
        Math.sin(u * 140 * Math.PI) * Math.sin(v * 140 * Math.PI) * 0.18 +
        (fbmTileable(nt, u, v, 12, 2) - 0.5) * 0.12;
      const isCream = ((u * stripes) % 1) < 0.46;
      const shade = isCream ? 0.95 : 0.62;
      height[idxP] = 0.5 + weave;
      albedo[idx4] = clampByte((shade + weave * 0.08) * 255);
      albedo[idx4 + 1] = clampByte((shade + weave * 0.08) * 255);
      albedo[idx4 + 2] = clampByte((shade * 0.97 + weave * 0.08) * 255);
      albedo[idx4 + 3] = 255;
      rough[idxP] = 0.86 + weave * 0.08;
    }
  }

  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, 1.8), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

function genBark(w, h) {
  const nt = buildTileableNoiseTable(64, 9912);
  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const idxP = py * w + px;
      const idx4 = idxP * 4;
      const ridge = fbmTileable(nt, u * 2.5, v * 0.35, 10, 4);
      const fine = sampleTileableNoise(nt, u * 48, v * 20);
      const fissure = Math.pow(Math.abs(ridge - 0.45) * 2.0, 0.7);
      height[idxP] = Math.min(1, fissure * 0.8 + fine * 0.2);

      const t = 0.2 + fissure * 0.18 + (fine - 0.5) * 0.06;
      albedo[idx4] = clampByte((t + 0.03) * 255);
      albedo[idx4 + 1] = clampByte((t + 0.015) * 255);
      albedo[idx4 + 2] = clampByte((t - 0.02) * 255);
      albedo[idx4 + 3] = 255;
      rough[idxP] = 0.86 + (1 - fissure) * 0.1;
    }
  }

  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, 4.2), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

// High-summer linden/chestnut leaf sprig alpha-cutout card (airy organic twigs, 30+ small leaves)
function genFoliageCluster(size, kind = 'linden') {
  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const ctx = albedoC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d');
  rCtx.fillStyle = '#808080';
  rCtx.fillRect(0, 0, size, size);

  const rng = createRng(kind === 'linden' ? 7711 : 7722);

  // Forked slender twigs so outer silhouette stays light and organic
  ctx.strokeStyle = '#4e412e';
  ctx.lineWidth = size * 0.011;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.92);
  ctx.quadraticCurveTo(size * 0.48, size * 0.55, size * 0.51, size * 0.14);
  ctx.moveTo(size * 0.49, size * 0.65);
  ctx.quadraticCurveTo(size * 0.34, size * 0.52, size * 0.22, size * 0.38);
  ctx.moveTo(size * 0.5, size * 0.55);
  ctx.quadraticCurveTo(size * 0.66, size * 0.44, size * 0.78, size * 0.31);
  ctx.stroke();

  const drawHeartLeaf = (cx, cy, r, ang, isGoldenAccent) => {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ang);
    const g = ctx.createLinearGradient(0, -r, 0, r);
    const hue = isGoldenAccent ? 76 + rng() * 10 : 94 + (rng() - 0.5) * 18;
    const sat = isGoldenAccent ? 56 + rng() * 12 : 44 + rng() * 16;
    const l1 = `hsl(${hue}, ${sat}%, ${isGoldenAccent ? 42 + rng() * 10 : 28 + rng() * 12}%)`;
    const l2 = `hsl(${hue - 6}, ${sat + 4}%, ${isGoldenAccent ? 54 + rng() * 8 : 39 + rng() * 11}%)`;
    g.addColorStop(0, l2);
    g.addColorStop(1, l1);
    ctx.fillStyle = g;

    ctx.beginPath();
    ctx.moveTo(0, r * 0.85);
    ctx.bezierCurveTo(r * 0.92, r * 0.52, r * 0.86, -r * 0.45, 0, -r * 1.0);
    ctx.bezierCurveTo(-r * 0.86, -r * 0.45, -r * 0.92, r * 0.52, 0, r * 0.85);
    ctx.closePath();
    ctx.fill();

    // Leaf midrib vein
    ctx.strokeStyle = 'rgba(182, 212, 112, 0.42)';
    ctx.lineWidth = Math.max(1, r * 0.055);
    ctx.beginPath();
    ctx.moveTo(0, r * 0.75);
    ctx.lineTo(0, -r * 0.82);
    ctx.stroke();
    ctx.restore();

    bCtx.save();
    bCtx.translate(cx, cy);
    bCtx.rotate(ang);
    const bv = 135 + Math.floor(rng() * 60);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.beginPath();
    bCtx.ellipse(0, 0, r * 0.68, r * 0.9, 0, 0, Math.PI * 2);
    bCtx.fill();
    bCtx.restore();

    rCtx.save();
    rCtx.translate(cx, cy);
    rCtx.rotate(ang);
    const rv = 105 + Math.floor(rng() * 50);
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.beginPath();
    rCtx.ellipse(0, 0, r * 0.68, r * 0.9, 0, 0, Math.PI * 2);
    rCtx.fill();
    rCtx.restore();
  };

  const count = kind === 'linden' ? 32 : 36;
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rng() * 0.45;
    const rad = (0.07 + Math.pow(rng(), 0.72) * 0.31) * size;
    const cx = size * 0.5 + Math.cos(a) * rad;
    const cy = size * 0.48 + Math.sin(a) * rad;
    const r = size * (0.058 + rng() * 0.036) * (kind === 'chestnut' ? 1.12 : 1.0);
    const ang = a + Math.PI * 0.5 + (rng() - 0.5) * 0.9;
    drawHeartLeaf(cx, cy, r, ang, rng() < 0.18);
  }

  return { albedo: albedoC, bump: bumpC, roughness: roughC };
}

function genCheckeredTile(w, h) {
  const tiles = 8;
  const nt = buildTileableNoiseTable(64, 5409);
  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    const vt = v * tiles;
    const ty = Math.floor(vt);
    const fy = vt - ty;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const ut = u * tiles;
      const tx = Math.floor(ut);
      const fx = ut - tx;

      const idxP = py * w + px;
      const idx4 = idxP * 4;
      const ex = Math.min(fx, 1 - fx);
      const ey = Math.min(fy, 1 - fy);
      const edge = Math.min(ex, ey);
      const groutMask = Math.min(1, Math.max(0, (edge - 0.024) / 0.025));

      const n1 = fbmTileable(nt, u, v, 16, 3);
      const n2 = sampleTileableNoise(nt, u * 48, v * 48);
      height[idxP] = 0.25 + groutMask * (0.7 + (n1 - 0.5) * 0.06);

      if (groutMask < 0.15) {
        const g = 0.34 + (n1 - 0.5) * 0.06;
        albedo[idx4] = clampByte(g * 255);
        albedo[idx4 + 1] = clampByte((g - 0.01) * 255);
        albedo[idx4 + 2] = clampByte((g - 0.03) * 255);
        albedo[idx4 + 3] = 255;
        rough[idxP] = 0.88;
      } else {
        const isDark = (tx + ty) % 2 === 0;
        const vein = (n1 - 0.5) * 0.08 + (n2 - 0.5) * 0.04;
        const rc = (isDark ? 0.21 : 0.88) + vein;
        const gc = (isDark ? 0.22 : 0.84) + vein;
        const bc = (isDark ? 0.23 : 0.74) + vein;
        albedo[idx4] = clampByte(rc * 255);
        albedo[idx4 + 1] = clampByte(gc * 255);
        albedo[idx4 + 2] = clampByte(bc * 255);
        albedo[idx4 + 3] = 255;
        // Glossy ceramic floor catches warm light from clerestory lantern & pendant globes
        rough[idxP] = Math.min(0.45, Math.max(0.18, 0.24 + (1 - groutMask) * 0.22 + (n1 - 0.5) * 0.06));
      }
    }
  }

  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, 2.5), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

function genBikeSpokes(size = 256) {
  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const ctx = albedoC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d');
  rCtx.fillStyle = '#606060';
  rCtx.fillRect(0, 0, size, size);

  const c = size * 0.5;
  const rimR = size * 0.46;
  const hubR = size * 0.075;

  // Outer silver-grey inner rim ring
  ctx.strokeStyle = '#9aa0a6';
  ctx.lineWidth = size * 0.032;
  ctx.beginPath();
  ctx.arc(c, c, rimR, 0, Math.PI * 2);
  ctx.stroke();

  // 18 tangential crossing wire spokes
  ctx.strokeStyle = '#b9bfc4';
  ctx.lineWidth = Math.max(1.3, size * 0.0085);
  const spokeCount = 18;
  for (let i = 0; i < spokeCount; i++) {
    const a1 = (i / spokeCount) * Math.PI * 2;
    const a2 = a1 + (i % 2 === 0 ? 0.34 : -0.34);
    ctx.beginPath();
    ctx.moveTo(c + Math.cos(a1) * hubR * 0.78, c + Math.sin(a1) * hubR * 0.78);
    ctx.lineTo(c + Math.cos(a2) * rimR, c + Math.sin(a2) * rimR);
    ctx.stroke();
  }

  // Central steel hub flange
  ctx.fillStyle = '#7b828a';
  ctx.beginPath();
  ctx.arc(c, c, hubR, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#3c4045';
  ctx.beginPath();
  ctx.arc(c, c, hubR * 0.4, 0, Math.PI * 2);
  ctx.fill();

  return { albedo: albedoC, bump: bumpC, roughness: roughC };
}

function genDistantFacade(w = 256, h = 256) {
  const albedoC = document.createElement('canvas');
  albedoC.width = w;
  albedoC.height = h;
  const ctx = albedoC.getContext('2d');

  const emissiveC = document.createElement('canvas');
  emissiveC.width = w;
  emissiveC.height = h;
  const eCtx = emissiveC.getContext('2d');
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  const bumpC = document.createElement('canvas');
  bumpC.width = w;
  bumpC.height = h;
  const bCtx = bumpC.getContext('2d');
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, w, h);

  const roughC = document.createElement('canvas');
  roughC.width = w;
  roughC.height = h;
  const rCtx = roughC.getContext('2d');
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, w, h);

  const rng = createRng(5190);
  // Neutral muted Nordic masonry base (tinted per-instance via instanceColor)
  ctx.fillStyle = '#cfc3b2';
  ctx.fillRect(0, 0, w, h);

  // Subtle horizontal floor band lines
  const rows = 4;
  const cols = 6;
  ctx.fillStyle = 'rgba(70, 62, 54, 0.18)';
  for (let r = 0; r < rows; r++) {
    ctx.fillRect(0, (r / rows) * h, w, h * 0.025);
  }

  // Dark window dots + ~26% warm lit evening windows
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const wx = ((c + 0.28) / cols) * w;
      const wy = ((r + 0.25) / rows) * h;
      const ww = (0.44 / cols) * w;
      const wh = (0.54 / rows) * h;
      const lit = rng() < 0.26;
      ctx.fillStyle = lit ? '#e2b56e' : '#2a313a';
      ctx.fillRect(wx, wy, ww, wh);
      bCtx.fillStyle = '#505050';
      bCtx.fillRect(wx, wy, ww, wh);
      rCtx.fillStyle = '#404040';
      rCtx.fillRect(wx, wy, ww, wh);
      if (lit) {
        eCtx.fillStyle = rng() < 0.5 ? '#ffbe6b' : '#ffd592';
        eCtx.fillRect(wx + 1, wy + 1, Math.max(2, ww - 2), Math.max(2, wh - 2));
      }
    }
  }

  return { albedo: albedoC, bump: bumpC, roughness: roughC, emissive: emissiveC };
}

function genGrassAndFlowers(size, withFlowers = false) {
  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const ctx = albedoC.getContext('2d');

  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d');
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d');
  rCtx.fillStyle = '#a0a0a0';
  rCtx.fillRect(0, 0, size, size);

  const rng = createRng(withFlowers ? 8821 : 8822);
  const blades = withFlowers ? 26 : 34;

  for (let i = 0; i < blades; i++) {
    const bx = size * (0.18 + rng() * 0.64);
    const tipX = bx + (rng() - 0.5) * size * 0.36;
    const tipY = size * (0.12 + rng() * 0.42);
    const bw = size * (0.028 + rng() * 0.02);
    const hue = 92 + rng() * 24;
    const light = 26 + rng() * 18;
    ctx.fillStyle = `hsl(${hue}, 52%, ${light}%)`;
    ctx.beginPath();
    ctx.moveTo(bx - bw, size);
    ctx.quadraticCurveTo((bx + tipX) * 0.5, size * 0.58, tipX, tipY);
    ctx.quadraticCurveTo((bx + tipX) * 0.5 + bw * 0.5, size * 0.58, bx + bw, size);
    ctx.closePath();
    ctx.fill();
  }

  if (withFlowers) {
    const cols = ['#d13842', '#d95b7a', '#de6c49', '#ddd6c7', '#dfb84b'];
    for (let i = 0; i < 16; i++) {
      const fx = size * (0.18 + rng() * 0.64);
      const fy = size * (0.16 + rng() * 0.46);
      const fr = size * (0.045 + rng() * 0.045);
      ctx.fillStyle = cols[i % cols.length];
      for (let p = 0; p < 5; p++) {
        const a = (p / 5) * Math.PI * 2 + rng() * 0.3;
        ctx.beginPath();
        ctx.arc(fx + Math.cos(a) * fr * 0.55, fy + Math.sin(a) * fr * 0.55, fr * 0.48, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.fillStyle = '#f9c74f';
      ctx.beginPath();
      ctx.arc(fx, fy, fr * 0.25, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return { albedo: albedoC, bump: bumpC, roughness: roughC };
}

function genSummerLitter(size) {
  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const ctx = albedoC.getContext('2d');
  const bumpC = document.createElement('canvas');
  bumpC.width = size;
  bumpC.height = size;
  const bCtx = bumpC.getContext('2d');
  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);
  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d');
  rCtx.fillStyle = '#a8a8a8';
  rCtx.fillRect(0, 0, size, size);

  const rng = createRng(9321);
  // Fresh pale green-gold linden bracts ("lindblomsfjäll") and a couple tiny summer leaves
  for (let i = 0; i < 6; i++) {
    const cx = size * (0.2 + rng() * 0.6);
    const cy = size * (0.2 + rng() * 0.6);
    const r = size * (0.1 + rng() * 0.08);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rng() * Math.PI * 2);
    ctx.fillStyle = i < 4 ? `hsl(${76 + rng() * 14}, 48%, ${64 + rng() * 10}%)` : `hsl(${98 + rng() * 12}, 48%, ${40 + rng() * 8}%)`;
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.38, r * 1.1, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  return { albedo: albedoC, bump: bumpC, roughness: roughC };
}

// Clean bright cartoon foliage wash so puffy cloud crowns stay clean white on top & receive grey strokes below
function genCartoonFoliage(w = 256, h = 256) {
  const nt = buildTileableNoiseTable(32, 7744);
  const albedo = new Uint8ClampedArray(w * h * 4);
  const height = new Float32Array(w * h);
  const rough = new Float32Array(w * h);

  for (let py = 0; py < h; py++) {
    const v = py / h;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const idxP = py * w + px;
      const idx4 = idxP * 4;
      const blob = fbmTileable(nt, u, v, 6, 2);
      height[idxP] = 0.5 + (blob - 0.5) * 0.14;
      const t = 0.91 + (blob - 0.5) * 0.12;
      albedo[idx4] = clampByte(t * 255);
      albedo[idx4 + 1] = clampByte(t * 255);
      albedo[idx4 + 2] = clampByte(t * 255);
      albedo[idx4 + 3] = 255;
      rough[idxP] = 0.92;
    }
  }
  return {
    albedo: makeCanvasFromRGBA(albedo, w, h),
    normal: makeCanvasFromRGBA(heightToNormalData(height, w, h, 0.5), w, h),
    bump: makeGrayCanvas(height, w, h),
    roughness: makeGrayCanvas(rough, w, h),
  };
}

function genWaterNormal(w, h) {
  const nt = buildTileableNoiseTable(64, 1207);
  const height = new Float32Array(w * h);
  for (let py = 0; py < h; py++) {
    const v = py / h;
    for (let px = 0; px < w; px++) {
      const u = px / w;
      const n1 = fbmTileable(nt, u, v, 4, 3);
      const n2 = fbmTileable(nt, u * 1.5 + 0.3, v * 1.5, 8, 2);
      const wave = Math.sin((u * 4 + v * 2) * Math.PI * 2) * 0.1 + Math.sin((u * 2 - v * 5) * Math.PI * 2) * 0.08;
      height[py * w + px] = n1 * 0.55 + n2 * 0.25 + wave;
    }
  }
  return makeCanvasFromRGBA(heightToNormalData(height, w, h, 2.3), w, h);
}

// ---------- Material Factory & Cache ----------

export async function createTextureLibrary(settings, onProgress) {
  const heroRes = settings.textureRes || 1024;
  const propRes = Math.min(512, heroRes);
  const maxAniso = settings.anisotropy || 8;

  const sets = {};
  const tasks = [
    ['cobblestone', () => genCobblestone(heroRes, heroRes)],
    ['pavingStone', () => genPavingStone(heroRes, heroRes)],
    ['graniteQuay', () => genGraniteQuay(heroRes, heroRes, false)],
    ['graniteQuayWet', () => genGraniteQuay(propRes, propRes, true)],
    ['plasterOchre', () => genPlaster(heroRes, heroRes, 0xdfc080, 1001)],
    ['plasterTerracotta', () => genPlaster(heroRes, heroRes, 0xc98a73, 1002)],
    ['plasterCream', () => genPlaster(heroRes, heroRes, 0xe4d5b6, 1003)],
    ['plasterPaleYellow', () => genPlaster(heroRes, heroRes, 0xe6cf92, 1004)],
    ['brickRed', () => genBrick(heroRes, heroRes, 0x9b4b38, 4201)],
    ['brickCathedral', () => genBrick(propRes, propRes, 0x7c372b, 4202)],
    ['sheetMetalRoof', () => genSheetMetalRoof(heroRes, heroRes)],
    ['granitePlinth', () => genGraniteQuay(propRes, propRes, false)],
    ['castIron', () => genMicroSurface(propRes, propRes, 0x1c2024, 0.42, 0.14, 2.2, 3001)],
    ['woodWeathered', () => genWood(propRes, propRes, false)],
    ['woodVarnished', () => genWood(propRes, propRes, true)],
    ['paintedMetal', () => genMicroSurface(propRes, propRes, 0xf2f0ec, 0.38, 0.12, 1.4, 3002)],
    ['fabric', () => genMicroSurface(propRes, propRes, 0xe8e5de, 0.85, 0.1, 2.2, 3003, 2)],
    ['awningStripe', () => genAwningStripe(propRes, propRes)],
    ['terracottaPot', () => genMicroSurface(propRes, propRes, 0xb86a4a, 0.84, 0.12, 2.4, 3004)],
    ['bark', () => genBark(propRes, propRes)],
    ['asphalt', () => genMicroSurface(propRes, propRes, 0x313438, 0.88, 0.14, 3.0, 3005)],
    ['lindenCluster', () => genFoliageCluster(512, 'linden')],
    ['chestnutCluster', () => genFoliageCluster(512, 'chestnut')],
    ['cartoonFoliage', () => genCartoonFoliage(256, 256)],
    ['checkeredTile', () => genCheckeredTile(Math.min(1024, heroRes), Math.min(1024, heroRes))],
    ['bikeSpokes', () => genBikeSpokes(256)],
    ['distantFacade', () => genDistantFacade(256, 256)],
    ['grassTuft', () => genGrassAndFlowers(256, false)],
    ['summerFlowers', () => genGrassAndFlowers(256, true)],
    ['summerLitter', () => genSummerLitter(256)],
  ];

  function toMonochromeCanvas(srcCanvas, minVal = 0.45, maxVal = 0.94, contrastPow = 1.0) {
    const w = srcCanvas.width;
    const h = srcCanvas.height;
    const out = document.createElement('canvas');
    out.width = w;
    out.height = h;
    const sCtx = srcCanvas.getContext('2d');
    const dCtx = out.getContext('2d');
    const img = sCtx.getImageData(0, 0, w, h);
    const d = img.data;
    const span = maxVal - minVal;
    for (let i = 0; i < d.length; i += 4) {
      let lum = (0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]) / 255;
      if (contrastPow !== 1.0) lum = Math.pow(Math.max(0, Math.min(1, lum)), contrastPow);
      const g = clampByte((minVal + span * lum) * 255);
      d[i] = g;
      d[i + 1] = g;
      d[i + 2] = g;
    }
    dCtx.putImageData(img, 0, 0);
    return out;
  }

  const LIGHT_PLASTER_TYPES = new Set([
    'plasterOchre',
    'plasterTerracotta',
    'plasterCream',
    'plasterPaleYellow',
    'distantFacade',
    'cartoonFoliage',
  ]);
  const DARK_ACCENT_TYPES = new Set(['castIron', 'asphalt', 'graniteQuayWet']);
  const FOLIAGE_SPRITE_TYPES = new Set([
    'lindenCluster',
    'chestnutCluster',
    'bikeSpokes',
    'grassTuft',
    'summerFlowers',
    'summerLitter',
  ]);

  for (let i = 0; i < tasks.length; i++) {
    const [key, fn] = tasks[i];
    if (onProgress) onProgress(i / tasks.length, `Genererar textur: ${key}…`);
    const pack = fn();
    let range = [0.68, 0.95, 0.9];
    if (LIGHT_PLASTER_TYPES.has(key)) range = [0.89, 0.99, 0.85];
    else if (key === 'cobblestone' || key === 'pavingStone') range = [0.92, 0.995, 0.72];
    else if (key === 'graniteQuay' || key === 'granitePlinth') range = [0.78, 0.95, 0.9];
    else if (key === 'sheetMetalRoof') range = [0.28, 0.56, 1.0];
    else if (key === 'checkeredTile') range = [0.18, 0.96, 1.15];
    else if (DARK_ACCENT_TYPES.has(key)) range = [0.16, 0.42, 1.0];
    else if (FOLIAGE_SPRITE_TYPES.has(key)) range = [0.58, 0.94, 0.95];

    pack.albedo = toMonochromeCanvas(pack.albedo, range[0], range[1], range[2]);
    if (pack.emissive) {
      pack.emissive = toMonochromeCanvas(pack.emissive, 0.0, 0.94, 1.0);
    }
    sets[key] = pack;
    // Yield periodically so browser remains responsive during generation
    if (i % 2 === 1) await nextFrame();
  }

  const waterNormalCanvas = genWaterNormal(512, 512);
  const waterNormalTex = configureTexture(new THREE.CanvasTexture(waterNormalCanvas), 1, 1, false, maxAniso);

  const matCache = new Map();

  function makeMat(type, opts = {}) {
    const rx = opts.repeatX ?? opts.repeat ?? 1;
    const ry = opts.repeatY ?? opts.repeat ?? 1;
    const colorHex = opts.color !== undefined ? new THREE.Color(opts.color).getHexString() : 'default';
    const cacheKey = `${type}|${rx}|${ry}|${colorHex}|${opts.alphaTest || 0}|${opts.side || 0}|${opts.bumpScale || ''}`;
    if (!opts.unique && matCache.has(cacheKey)) {
      return matCache.get(cacheKey);
    }

    const pack = sets[type];
    if (!pack) {
      throw new Error(`Unknown procedural material type: ${type}`);
    }

    const map = configureTexture(new THREE.CanvasTexture(pack.albedo), rx, ry, true, maxAniso);
    const roughnessMap = configureTexture(new THREE.CanvasTexture(pack.roughness), rx, ry, false, maxAniso);

    let normalMapTex = null;
    if (pack.normal) {
      normalMapTex = configureTexture(new THREE.CanvasTexture(pack.normal), rx, ry, false, maxAniso);
    }
    const bumpMap = pack.bump
      ? configureTexture(new THREE.CanvasTexture(pack.bump), rx, ry, false, maxAniso)
      : null;

    // Matte Lambertian tonal response sharing standard NodeMaterial shader programs
    const matParams = {
      map,
      roughnessMap,
      roughness: 0.92,
      metalness: 0.0,
    };

    const ns =
      opts.normalScale ??
      (type === 'cobblestone' ||
      type === 'pavingStone' ||
      type === 'fabric' ||
      LIGHT_PLASTER_TYPES.has(type)
        ? 0.002
        : type === 'graniteQuay' || type === 'granitePlinth'
        ? 0.02
        : type === 'checkeredTile'
        ? 0.08
        : 0.06);
    if (normalMapTex) {
      matParams.normalMap = normalMapTex;
      matParams.normalScale = new THREE.Vector2(ns, ns);
    }
    if (bumpMap) {
      matParams.bumpMap = bumpMap;
      matParams.bumpScale =
        opts.bumpScale ??
        (type === 'cobblestone' ||
        type === 'pavingStone' ||
        type === 'fabric' ||
        LIGHT_PLASTER_TYPES.has(type)
          ? 0.0002
          : normalMapTex
          ? 0.0008
          : 0.003);
    }
    if (opts.color !== undefined) {
      const c = new THREE.Color(opts.color);
      const cl = 0.35 + 0.65 * (0.299 * c.r + 0.587 * c.g + 0.114 * c.b);
      matParams.color = new THREE.Color(cl, cl, cl);
    }
    if (opts.alphaTest) {
      matParams.alphaTest = opts.alphaTest;
    }
    if (opts.side !== undefined) {
      matParams.side = opts.side;
    }
    if (pack.emissive) {
      matParams.emissiveMap = configureTexture(new THREE.CanvasTexture(pack.emissive), rx, ry, true, maxAniso);
      matParams.emissive = new THREE.Color(0xfaf9f5);
      matParams.emissiveIntensity = opts.emissiveIntensity ?? 0.85;
    }

    const mat = new THREE.MeshStandardNodeMaterial(matParams);

    if (!opts.unique) {
      matCache.set(cacheKey, mat);
    }
    return mat;
  }

  // Sobel edges and depth cavity AO already anchor building bases & reveals; keep shared shader cache intact
  function applyFacadeWeathering(mat, _baseY = 0.14) {
    return mat;
  }

  // Monochrome procedural corkboard + flyers for public noticeboard ("anslagstavla")
  function makeNoticeboardMat() {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 384;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#9d764d';
    ctx.fillRect(0, 0, 512, 384);
    const rng = createRng(8081);
    for (let i = 0; i < 400; i++) {
      ctx.fillStyle = rng() < 0.5 ? 'rgba(65,42,20,0.16)' : 'rgba(220,185,140,0.12)';
      ctx.fillRect(rng() * 512, rng() * 384, 4, 3);
    }
    const flyers = [
      { x: 24, y: 26, w: 120, h: 150, bg: '#f4eee0', hd: '#2e5942', title: 'SOMMARKONSERT' },
      { x: 164, y: 20, w: 136, h: 160, bg: '#efe4b8', hd: '#8f342c', title: 'FYRISÅNS VÄNNER' },
      { x: 320, y: 34, w: 160, h: 130, bg: '#e8eef2', hd: '#223d5a', title: 'UPPSALA LOPPIS' },
      { x: 42, y: 200, w: 150, h: 145, bg: '#f7f1e3', hd: '#583f2a', title: 'KÖRREP ONSDAG' },
      { x: 215, y: 205, w: 130, h: 140, bg: '#f2e8dc', hd: '#993b32', title: 'KATT BORTSPR.' },
      { x: 365, y: 185, w: 120, h: 165, bg: '#eef2e6', hd: '#3a5d34', title: 'CYKELAUKTION' },
    ];
    for (const fl of flyers) {
      ctx.save();
      ctx.translate(fl.x + fl.w * 0.5, fl.y + fl.h * 0.5);
      ctx.rotate((rng() - 0.5) * 0.08);
      ctx.fillStyle = 'rgba(0,0,0,0.2)';
      ctx.fillRect(-fl.w * 0.5 + 3, -fl.h * 0.5 + 4, fl.w, fl.h);
      ctx.fillStyle = fl.bg;
      ctx.fillRect(-fl.w * 0.5, -fl.h * 0.5, fl.w, fl.h);
      ctx.fillStyle = fl.hd;
      ctx.fillRect(-fl.w * 0.5, -fl.h * 0.5, fl.w, 26);
      ctx.fillStyle = '#fff9ef';
      ctx.font = 'bold 12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(fl.title, 0, -fl.h * 0.5 + 17);
      ctx.fillStyle = '#555';
      for (let ln = 0; ln < 5; ln++) {
        ctx.fillRect(-fl.w * 0.38, -fl.h * 0.5 + 42 + ln * 16, fl.w * (0.55 + rng() * 0.22), 4);
      }
      ctx.fillStyle = '#c83e37';
      ctx.beginPath();
      ctx.arc(0, -fl.h * 0.5 + 7, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    const monoNb = toMonochromeCanvas(c, 0.16, 0.95);
    const map = configureTexture(new THREE.CanvasTexture(monoNb), 1, 1, true, maxAniso);
    const pack = sets.woodWeathered;
    const bumpMap = configureTexture(new THREE.CanvasTexture(pack.bump), 1, 1, false, maxAniso);
    const roughnessMap = configureTexture(new THREE.CanvasTexture(pack.roughness), 1, 1, false, maxAniso);
    return new THREE.MeshStandardNodeMaterial({
      map,
      bumpMap,
      bumpScale: 0.008,
      roughnessMap,
      roughness: 0.9,
      metalness: 0.0,
    });
  }

  // Dedicated monochrome glass & emissive builders (tagged allowUntextured per AGENTS.md)
  function makeGlassMat(opts = {}) {
    const mat = new THREE.MeshStandardNodeMaterial({
      color: 0x2e2e2e,
      roughness: 0.65,
      metalness: 0.0,
      transparent: opts.transparent ?? false,
      opacity: opts.opacity ?? 1.0,
      side: opts.side ?? THREE.FrontSide,
    });
    mat.userData.allowUntextured = true;
    return mat;
  }

  function makeEmissiveMat(_colorHex, intensity = 1.6) {
    const mat = new THREE.MeshStandardNodeMaterial({
      color: 0xfaf9f5,
      emissive: new THREE.Color(0xfaf9f5),
      emissiveIntensity: Math.max(1.4, intensity * 1.6),
      roughness: 0.45,
      metalness: 0.0,
    });
    mat.userData.allowUntextured = true;
    return mat;
  }

  // Bold cartoon hand-lettered marker signboard ("UPPSALA SALUHALL", "UPPLANDSMUSEET", etc.)
  function makeSignMat(text, _bgHex = '#faf9f5', _fgHex = '#050505', _borderHex = '#050505') {
    const c = document.createElement('canvas');
    c.width = 512;
    c.height = 128;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fcfbf7';
    ctx.fillRect(0, 0, 512, 128);

    // Loose double hand-drawn marker frame
    ctx.strokeStyle = '#050505';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(10, 12);
    ctx.lineTo(500, 9);
    ctx.lineTo(503, 118);
    ctx.lineTo(12, 115);
    ctx.closePath();
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.strokeRect(16, 15, 480, 96);

    ctx.fillStyle = '#050505';
    ctx.font = 'bold 50px "Comic Sans MS", "Trebuchet MS", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 256, 66);

    const monoSign = toMonochromeCanvas(c, 0.01, 0.99, 1.0);
    const bumpC = document.createElement('canvas');
    bumpC.width = 512;
    bumpC.height = 128;
    const bCtx = bumpC.getContext('2d');
    bCtx.filter = 'invert(1)';
    bCtx.drawImage(monoSign, 0, 0);
    const map = configureTexture(new THREE.CanvasTexture(monoSign), 1, 1, true, maxAniso);
    const bumpMap = configureTexture(new THREE.CanvasTexture(bumpC), 1, 1, false, maxAniso);
    const pack = sets.paintedMetal;
    const roughnessMap = configureTexture(new THREE.CanvasTexture(pack.roughness), 1, 1, false, maxAniso);
    return new THREE.MeshStandardNodeMaterial({
      map,
      bumpMap,
      bumpScale: 0.04,
      roughnessMap,
      roughness: 0.88,
      metalness: 0.0,
    });
  }

  function syncSettings(_s) {
    // Tonal materials require no runtime uniform switches
  }

  if (onProgress) onProgress(1.0, 'Texturer klara.');

  return {
    makeMat,
    makeGlassMat,
    makeEmissiveMat,
    makeSignMat,
    makeNoticeboardMat,
    applyFacadeWeathering,
    syncSettings,
    waterNormalTex,
  };
}
