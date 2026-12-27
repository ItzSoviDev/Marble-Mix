import * as THREE from 'three';

export interface PbrTextureSet {
  map?: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

export interface WallTextureSet {
  map: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
}

function makeRng(seedStart: number): () => number {
  let seed = seedStart >>> 0 || 1;
  return () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

/**
 * Computes a tileable tangent-space Sobel normal map directly from a grayscale height canvas.
 */
function heightCanvasToNormalTexture(
  heightCanvas: HTMLCanvasElement,
  strength: number,
  repeatX: number,
  repeatY: number,
  maxAniso: number
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d')!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const outCanvas = document.createElement('canvas');
  outCanvas.width = w;
  outCanvas.height = h;
  const outCtx = outCanvas.getContext('2d')!;
  const out = outCtx.createImageData(w, h);
  const dst = out.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % w) + w) % w;
    const wy = ((y % h) + h) % h;
    return src[(wy * w + wx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sample(x - 1, y - 1);
      const t = sample(x, y - 1);
      const tr = sample(x + 1, y - 1);
      const l = sample(x - 1, y);
      const r = sample(x + 1, y);
      const bl = sample(x - 1, y + 1);
      const b = sample(x, y + 1);
      const br = sample(x + 1, y + 1);

      const dx = (tr + 2 * r + br - (tl + 2 * l + bl)) * strength;
      const dy = (bl + 2 * b + br - (tl + 2 * t + tr)) * strength;
      const nz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + nz * nz);

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((-dx * invLen * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * invLen * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }
  outCtx.putImageData(out, 0, 0);

  const tex = new THREE.CanvasTexture(outCanvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Generates high-detail architectural Venetian micro-cement / slate studio wall textures
 * with subtle trowel clouds, mineral speckle grain, and recessed beveled panel seam grooves.
 */
export function createWallGrainTextures(maxAniso: number): WallTextureSet {
  const size = 768;
  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const aCtx = albedoCanvas.getContext('2d')!;

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d', { willReadFrequently: true })!;

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d')!;

  // Base moody architectural micro-cement tone (tinted by song palette via material.color)
  aCtx.fillStyle = '#737d8c';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);

  const rand = makeRng(1337);

  // Broad plaster trowel clouds for authentic organic wall variation
  for (let i = 0; i < 85; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 55 + rand() * 145;
    const light = rand() > 0.48;
    const grad = aCtx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    grad.addColorStop(0, light ? 'rgba(255,255,255,0.068)' : 'rgba(18,24,34,0.085)');
    grad.addColorStop(1, 'rgba(128,128,128,0)');
    aCtx.fillStyle = grad;
    aCtx.beginPath();
    aCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    aCtx.fill();

    const rGrad = rCtx.createRadialGradient(cx, cy, 4, cx, cy, rad);
    rGrad.addColorStop(0, light ? 'rgba(172,172,172,0.18)' : 'rgba(245,245,245,0.16)');
    rGrad.addColorStop(1, 'rgba(207,207,207,0)');
    rCtx.fillStyle = rGrad;
    rCtx.beginPath();
    rCtx.arc(cx, cy, rad, 0, Math.PI * 2);
    rCtx.fill();

    const bGrad = bCtx.createRadialGradient(cx, cy, 4, cx, cy, rad * 0.75);
    bGrad.addColorStop(0, light ? 'rgba(168,168,168,0.16)' : 'rgba(92,92,92,0.16)');
    bGrad.addColorStop(1, 'rgba(128,128,128,0)');
    bCtx.fillStyle = bGrad;
    bCtx.beginPath();
    bCtx.arc(cx, cy, rad * 0.75, 0, Math.PI * 2);
    bCtx.fill();
  }

  // Fine mineral plaster micro-grain
  const aImg = aCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);
  for (let i = 0; i < size * size; i++) {
    const n = (rand() - 0.5) * 18;
    const idx = i * 4;
    aImg.data[idx] = Math.max(0, Math.min(255, aImg.data[idx] + n * 0.55));
    aImg.data[idx + 1] = Math.max(0, Math.min(255, aImg.data[idx + 1] + n * 0.55));
    aImg.data[idx + 2] = Math.max(0, Math.min(255, aImg.data[idx + 2] + n * 0.6));

    const bn = (rand() - 0.5) * 32;
    bImg.data[idx] = Math.max(0, Math.min(255, bImg.data[idx] + bn));
    bImg.data[idx + 1] = bImg.data[idx];
    bImg.data[idx + 2] = bImg.data[idx];

    const rn = (rand() - 0.5) * 28;
    rImg.data[idx] = Math.max(145, Math.min(250, rImg.data[idx] + rn));
    rImg.data[idx + 1] = rImg.data[idx];
    rImg.data[idx + 2] = rImg.data[idx];
  }
  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Curved trowel skim-coat arcs for authentic micro-cement light catching (world-space slab joints added cleanly in shader)
  for (let i = 0; i < 48; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 46 + rand() * 115;
    const a0 = rand() * Math.PI * 2;
    const a1 = a0 + 0.6 + rand() * 1.1;
    aCtx.strokeStyle = rand() > 0.5 ? 'rgba(255,255,255,0.036)' : 'rgba(10,14,22,0.048)';
    aCtx.lineWidth = 2 + rand() * 7;
    aCtx.beginPath();
    aCtx.arc(cx, cy, rad, a0, a1);
    aCtx.stroke();

    bCtx.strokeStyle = rand() > 0.5 ? 'rgba(182,182,182,0.20)' : 'rgba(80,80,80,0.20)';
    bCtx.lineWidth = 2 + rand() * 6;
    bCtx.beginPath();
    bCtx.arc(cx, cy, rad, a0, a1);
    bCtx.stroke();
  }

  const map = new THREE.CanvasTexture(albedoCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(5.5, 6.0);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bumpCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(5.5, 6.0);
  bumpMap.anisotropy = maxAniso;

  const normalMap = heightCanvasToNormalTexture(bumpCanvas, 1.15, 5.5, 6.0, maxAniso);

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(5.5, 6.0);
  roughnessMap.anisotropy = maxAniso;

  return { map, bumpMap, normalMap, roughnessMap };
}

/**
 * Generates a baked warm-to-shadow or sky-to-slate vertical cove gradient texture
 * for realistic interior lighting falloff inside wall shadowbox alcoves.
 */
export function createAlcoveBackdropTexture(
  topHex: string,
  bottomHex: string,
  glowHex: string
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 0, 192);
  grad.addColorStop(0, topHex);
  grad.addColorStop(1, bottomHex);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 192);

  // Overhead diffused cove light pool
  const glow = ctx.createRadialGradient(128, 12, 8, 128, 38, 150);
  glow.addColorStop(0, glowHex);
  glow.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, 256, 192);

  // Subtle corner vignette for recessed shadowbox depth
  const vig = ctx.createRadialGradient(128, 96, 62, 128, 96, 175);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(4,7,14,0.58)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, 256, 192);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a soft elliptical light-spill wash decal cast onto the concrete wall
 * by alcove LED coves and overhead studio track-light cans.
 */
export function createLightWashTexture(
  innerColor: string,
  midColor: string
): THREE.CanvasTexture {
  const size = 192;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size * 0.44,
    size * 0.04,
    size / 2,
    size * 0.5,
    size * 0.5
  );
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.45, midColor);
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a subtle diagonal studio-window specular sheen texture for museum glass fronts.
 */
export function createGlassReflectionTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 192;
  const ctx = canvas.getContext('2d')!;
  const g1 = ctx.createLinearGradient(0, 0, 256, 192);
  g1.addColorStop(0, 'rgba(255,255,255,0.0)');
  g1.addColorStop(0.24, 'rgba(218,232,245,0.09)');
  g1.addColorStop(0.32, 'rgba(255,255,255,0.02)');
  g1.addColorStop(0.44, 'rgba(255,255,255,0.0)');
  g1.addColorStop(0.68, 'rgba(210,224,238,0.05)');
  g1.addColorStop(0.76, 'rgba(255,255,255,0.0)');
  ctx.fillStyle = g1;
  ctx.fillRect(0, 0, 256, 192);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a subtle radial cinema-lens vignette texture rendered over the camera view
 * so both live playback and exported video share natural studio edge falloff.
 */
export function createLensVignetteTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.28,
    size / 2,
    size / 2,
    size * 0.72
  );
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(0.62, 'rgba(6,9,15,0.14)');
  grad.addColorStop(1, 'rgba(4,6,12,0.52)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates an optical glass shadow + focused refracted caustic crescent decal
 * projected onto the studio wall behind the rolling crystal marble.
 */
export function createMarbleCausticTexture(): THREE.CanvasTexture {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Grounded soft optical glass-dome shadow
  const shadow = ctx.createRadialGradient(
    size * 0.46,
    size * 0.46,
    size * 0.04,
    size * 0.46,
    size * 0.46,
    size * 0.44
  );
  shadow.addColorStop(0, 'rgba(3, 6, 12, 0.70)');
  shadow.addColorStop(0.42, 'rgba(5, 9, 16, 0.38)');
  shadow.addColorStop(0.76, 'rgba(8, 12, 18, 0.12)');
  shadow.addColorStop(1, 'rgba(8, 12, 18, 0)');
  ctx.fillStyle = shadow;
  ctx.fillRect(0, 0, size, size);

  // Sharp concentrated spherical-lens focal caustic hotspot + chromatic dispersion halo
  const caustic = ctx.createRadialGradient(
    size * 0.56,
    size * 0.55,
    size * 0.004,
    size * 0.56,
    size * 0.55,
    size * 0.165
  );
  caustic.addColorStop(0, 'rgba(255, 252, 245, 0.85)');
  caustic.addColorStop(0.18, 'rgba(210, 236, 255, 0.48)');
  caustic.addColorStop(0.46, 'rgba(255, 212, 160, 0.16)');
  caustic.addColorStop(0.78, 'rgba(130, 200, 255, 0.05)');
  caustic.addColorStop(1, 'rgba(130, 210, 255, 0)');
  ctx.fillStyle = caustic;
  ctx.fillRect(0, 0, size, size);

  // Subtle curved outer caustic arc
  ctx.strokeStyle = 'rgba(235, 245, 255, 0.22)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(size * 0.51, size * 0.51, size * 0.15, 0.2, 1.35);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates high-resolution 512px micro-stippled vulcanized elastomer textures
 * with concentric CNC grip rings and tactile matte rubber grain.
 */
export function createRubberPadTextures(maxAniso: number): PbrTextureSet {
  const size = 512;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d', { willReadFrequently: true })!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  aCtx.fillStyle = '#252a32';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);

  const rand = makeRng(8821);
  const aImg = aCtx.getImageData(0, 0, size, size);
  const bImg = bCtx.getImageData(0, 0, size, size);
  const rImg = rCtx.getImageData(0, 0, size, size);
  const half = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const dx = x - half;
      const dy = y - half;
      const dist = Math.hypot(dx, dy);
      // Concentric machined acoustic rubber micro-grooves + fine elastomer grain
      const groove = Math.sin(dist * 0.48) * 14.0;
      const fine = (rand() - 0.5) * 30;
      const wear = Math.max(0, 1 - dist / (size * 0.34));

      aImg.data[idx] = Math.max(0, Math.min(255, 37 + fine * 0.36 + groove * 0.25 + wear * 10));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, 42 + fine * 0.36 + groove * 0.25 + wear * 11));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, 50 + fine * 0.38 + groove * 0.25 + wear * 12));

      const bv = Math.max(16, Math.min(240, 128 + fine * 2.0 + groove * 2.2));
      bImg.data[idx] = bv;
      bImg.data[idx + 1] = bv;
      bImg.data[idx + 2] = bv;

      // Center strike area slightly smoother (burnished matte rubber sheen)
      const rv = Math.max(145, Math.min(244, 218 - fine * 0.6 - wear * 28 - groove * 0.55));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
    }
  }
  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  // Subtle recessed molded bezel seams
  for (const rad of [64, 138, 206]) {
    bCtx.strokeStyle = 'rgba(42,42,42,0.52)';
    bCtx.lineWidth = 3.5;
    bCtx.beginPath();
    bCtx.arc(half, half, rad, 0, Math.PI * 2);
    bCtx.stroke();
    aCtx.strokeStyle = 'rgba(12,15,20,0.45)';
    aCtx.lineWidth = 2;
    aCtx.beginPath();
    aCtx.arc(half, half, rad, 0, Math.PI * 2);
    aCtx.stroke();
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAniso;

  const normalMap = heightCanvasToNormalTexture(bCanvas, 1.85, 1, 1, maxAniso);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAniso;

  return { map, bumpMap, normalMap, roughnessMap };
}

/**
 * Generates organic micro-leaf bump grain so botanical bonsai clusters catch real micro-shadows.
 */
export function createFoliageBumpTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#707070';
  ctx.fillRect(0, 0, size, size);
  const rand = makeRng(5563);
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.5 + rand() * 3.8;
    const v = Math.round(55 + rand() * 175);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * 0.65, rand() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  return tex;
}

/**
 * Generates oiled American walnut wood-grain albedo, bump, and roughness textures
 * for shelves, acoustic wall slats, and mitered alcove frames.
 */
export function createWalnutWoodTextures(maxAniso: number): WallTextureSet {
  const size = 512;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d', { willReadFrequently: true })!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  aCtx.fillStyle = '#5c3921';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#9e9e9e';
  rCtx.fillRect(0, 0, size, size);

  const rand = makeRng(4099);
  for (let y = 0; y < size; y++) {
    const wave = Math.sin(y * 0.055) * 18 + Math.sin(y * 0.019) * 34;
    const tone = Math.sin((y + wave) * 0.16) * 20 + Math.sin(y * 0.42) * 5 + (rand() - 0.5) * 9;
    const r = Math.max(36, Math.min(155, 98 + tone));
    const g = Math.max(22, Math.min(106, 62 + tone * 0.66));
    const b = Math.max(14, Math.min(72, 38 + tone * 0.42));
    aCtx.fillStyle = `rgb(${Math.round(r)},${Math.round(g)},${Math.round(b)})`;
    aCtx.fillRect(0, y, size, 1);

    const bv = Math.max(55, Math.min(200, 128 + tone * 1.45));
    bCtx.fillStyle = `rgb(${Math.round(bv)},${Math.round(bv)},${Math.round(bv)})`;
    bCtx.fillRect(0, y, size, 1);

    const rv = Math.max(95, Math.min(205, 146 - tone * 0.95));
    rCtx.fillStyle = `rgb(${Math.round(rv)},${Math.round(rv)},${Math.round(rv)})`;
    rCtx.fillRect(0, y, size, 1);
  }

  // Fine dark oiled walnut open-grain pore vessels
  for (let i = 0; i < 380; i++) {
    const py = rand() * size;
    const px = rand() * size;
    const len = 24 + rand() * 96;
    aCtx.fillStyle = `rgba(22, 11, 5, ${0.18 + rand() * 0.24})`;
    aCtx.fillRect(px, py, len, 1);
    bCtx.fillStyle = 'rgba(32,32,32,0.52)';
    bCtx.fillRect(px, py, len, 1);
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAniso;

  const normalMap = heightCanvasToNormalTexture(bCanvas, 1.05, 1, 1, maxAniso);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAniso;

  return { map, bumpMap, normalMap, roughnessMap };
}

/**
 * Generates directional brushed-aluminum / titanium micro-grain textures for precision machined hardware.
 */
export function createBrushedMetalTextures(maxAniso: number): PbrTextureSet {
  const size = 256;
  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d', { willReadFrequently: true })!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#555555';
  rCtx.fillRect(0, 0, size, size);

  const rand = makeRng(7919);
  for (let y = 0; y < size; y++) {
    const shade = 112 + rand() * 34;
    bCtx.fillStyle = `rgb(${Math.round(shade)},${Math.round(shade)},${Math.round(shade)})`;
    bCtx.fillRect(0, y, size, 1);

    const rough = 52 + rand() * 44;
    rCtx.fillStyle = `rgb(${Math.round(rough)},${Math.round(rough)},${Math.round(rough)})`;
    rCtx.fillRect(0, y, size, 1);
  }

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.anisotropy = maxAniso;

  const normalMap = heightCanvasToNormalTexture(bCanvas, 1.8, 1, 1, maxAniso);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = maxAniso;

  return { bumpMap, normalMap, roughnessMap };
}

/**
 * Generates fine woven studio acoustic speaker mesh / fabric textures.
 */
export function createAcousticMeshTextures(maxAniso: number): WallTextureSet {
  const size = 128;
  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d', { willReadFrequently: true })!;

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;

  aCtx.fillStyle = '#181e28';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#383838';
  bCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#d8d8d8';
  rCtx.fillRect(0, 0, size, size);

  for (let y = 0; y < size; y += 4) {
    for (let x = 0; x < size; x += 4) {
      const stagger = (y / 4) % 2 === 0 ? 0 : 2;
      aCtx.fillStyle = '#2d3748';
      aCtx.fillRect((x + stagger) % size, y, 2, 2);
      bCtx.fillStyle = '#b4b4b4';
      bCtx.fillRect((x + stagger) % size, y, 2, 2);
      rCtx.fillStyle = '#8c8c8c';
      rCtx.fillRect((x + stagger) % size, y, 2, 2);
    }
  }

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(3, 3);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(3, 3);
  bumpMap.anisotropy = maxAniso;

  const normalMap = heightCanvasToNormalTexture(bCanvas, 3.0, 3, 3, maxAniso);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(3, 3);
  roughnessMap.anisotropy = maxAniso;

  return { map, bumpMap, normalMap, roughnessMap };
}

/**
 * Generates a soft radial ambient occlusion contact-shadow disc placed flush on the wall
 * behind every mounting flange, rail pin, and alcove box so objects feel bolted in place.
 */
export function createContactAoTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createRadialGradient(
    size / 2,
    size / 2,
    size * 0.08,
    size / 2,
    size / 2,
    size * 0.5
  );
  grad.addColorStop(0, 'rgba(6, 9, 15, 0.72)');
  grad.addColorStop(0.45, 'rgba(8, 12, 20, 0.34)');
  grad.addColorStop(0.8, 'rgba(10, 14, 22, 0.09)');
  grad.addColorStop(1, 'rgba(10, 14, 22, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a realistic soft rectangular drop-shadow texture for protruding wall shadowboxes,
 * walnut shelves, and frames — gives authentic depth even when dynamic shadow maps are disabled.
 */
export function createBoxDropShadowTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);

  // Layered gaussian-like soft shadow passes mimicking a diffuse gallery softbox key light
  const passes: [number, number, string][] = [
    [28, 36, 'rgba(3, 5, 10, 0.28)'],
    [38, 22, 'rgba(4, 6, 12, 0.34)'],
    [48, 12, 'rgba(5, 8, 14, 0.42)'],
  ];
  for (const [inset, blur, color] of passes) {
    ctx.save();
    ctx.fillStyle = color;
    ctx.filter = `blur(${blur * 0.45}px)`;
    ctx.fillRect(inset, inset, size - inset * 2, size - inset * 2);
    ctx.restore();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a continuous horizontal linear soft drop-shadow ribbon cast beneath architectural rails
 * and cantilevered shelves so they appear bolted physically off the wall.
 */
export function createTrackShadowTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 64;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;
  const grad = ctx.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, 'rgba(4, 6, 12, 0.0)');
  grad.addColorStop(0.22, 'rgba(4, 6, 12, 0.48)');
  grad.addColorStop(0.45, 'rgba(4, 6, 12, 0.26)');
  grad.addColorStop(0.75, 'rgba(4, 6, 12, 0.08)');
  grad.addColorStop(1, 'rgba(4, 6, 12, 0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Generates a subtle warm-slate studio corkboard texture for the blueprint alcove.
 */
export function createCorkTexture(maxAniso: number): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  // Deep tactile warm-charcoal studio acoustic pinboard linen
  ctx.fillStyle = '#2e343e';
  ctx.fillRect(0, 0, size, size);
  const rand = makeRng(2903);
  const img = ctx.getImageData(0, 0, size, size);
  const d = img.data;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const weave = ((x & 1) === (y & 1) ? 4 : -4) + (Math.sin(y * 1.57) * 2 + Math.cos(x * 1.57) * 2);
      const grain = (rand() - 0.5) * 14;
      d[idx] = Math.max(0, Math.min(255, 46 + weave + grain * 0.9));
      d[idx + 1] = Math.max(0, Math.min(255, 52 + weave + grain * 0.9));
      d[idx + 2] = Math.max(0, Math.min(255, 62 + weave + grain));
    }
  }
  ctx.putImageData(img, 0, 0);

  // Subtle recessed inner vignette + warm overhead gallery picture-light wash
  const topWash = ctx.createRadialGradient(size * 0.5, size * 0.04, 6, size * 0.5, size * 0.22, size * 0.72);
  topWash.addColorStop(0, 'rgba(255,222,175,0.16)');
  topWash.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = topWash;
  ctx.fillRect(0, 0, size, size);

  const vig = ctx.createRadialGradient(size / 2, size / 2, size * 0.22, size / 2, size / 2, size * 0.74);
  vig.addColorStop(0, 'rgba(255,255,255,0.03)');
  vig.addColorStop(1, 'rgba(6,8,12,0.42)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Generates the signature amber/rust/cream swirling ribbon texture (retained for optional reuse).
 */
export function createMarbleSwirlTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, 0, 256, 128);
  grad.addColorStop(0.0, '#7c230c');
  grad.addColorStop(0.25, '#d96026');
  grad.addColorStop(0.45, '#fff0d8');
  grad.addColorStop(0.65, '#c44214');
  grad.addColorStop(0.85, '#f2a154');
  grad.addColorStop(1.0, '#6a1a07');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);

  for (let i = -2; i < 8; i++) {
    ctx.beginPath();
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255, 246, 232, 0.72)' : 'rgba(92, 18, 6, 0.65)';
    ctx.lineWidth = 10;
    ctx.moveTo(i * 42, 0);
    ctx.bezierCurveTo(i * 42 + 24, 42, i * 42 - 18, 86, i * 42 + 28, 128);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Generates a razor-sharp 1024x704 archival cotton drafting vellum engineering plate
 * with optical cross-section hatching, dimension arrows, millimeter grid, and aged fibers.
 */
export function createBlueprintTexture(maxAniso: number): THREE.CanvasTexture {
  const W = 1024;
  const H = 704;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;

  // Matte warm-cream archival cotton rag drafting vellum (zero digital white glare)
  const bg = ctx.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#d2c9b8');
  bg.addColorStop(0.55, '#c8beac');
  bg.addColorStop(1, '#b8ae9b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);

  // Subtle cotton rag paper fiber grain & tiny mineral inclusions
  const rand = makeRng(5197);
  for (let i = 0; i < 4200; i++) {
    const px = rand() * W;
    const py = rand() * H;
    ctx.fillStyle =
      rand() > 0.52 ? 'rgba(255,248,234,0.16)' : 'rgba(82,68,52,0.08)';
    ctx.fillRect(px, py, 1 + rand() * 3.5, 1 + rand() * 0.8);
  }

  // Aged paper edge vignette + soft top lip shadow
  const vig = ctx.createRadialGradient(W * 0.5, H * 0.5, 180, W * 0.5, H * 0.5, 620);
  vig.addColorStop(0, 'rgba(255,255,255,0)');
  vig.addColorStop(1, 'rgba(58,44,32,0.28)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, W, H);

  // Ultra-fine sepia-slate millimeter & centimeter grid
  ctx.strokeStyle = 'rgba(42, 48, 58, 0.08)';
  ctx.lineWidth = 1;
  for (let x = 24; x < W; x += 24) {
    ctx.beginPath();
    ctx.moveTo(x, 24);
    ctx.lineTo(x, H - 24);
    ctx.stroke();
  }
  for (let y = 24; y < H; y += 24) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(W - 24, y);
    ctx.stroke();
  }
  ctx.strokeStyle = 'rgba(42, 48, 58, 0.16)';
  ctx.lineWidth = 1.2;
  for (let x = 48; x < W; x += 96) {
    ctx.beginPath();
    ctx.moveTo(x, 24);
    ctx.lineTo(x, H - 24);
    ctx.stroke();
  }
  for (let y = 48; y < H; y += 96) {
    ctx.beginPath();
    ctx.moveTo(24, y);
    ctx.lineTo(W - 24, y);
    ctx.stroke();
  }

  // Technical border double-rule with corner registration ticks
  ctx.strokeStyle = 'rgba(32, 38, 46, 0.78)';
  ctx.lineWidth = 3.2;
  ctx.strokeRect(28, 28, W - 56, H - 56);
  ctx.lineWidth = 1.3;
  ctx.strokeRect(40, 40, W - 80, H - 80);

  // Header & engineering specification block
  ctx.fillStyle = '#1e242d';
  ctx.fillRect(62, 60, 446, 56);
  ctx.fillStyle = '#e6dfd0';
  ctx.font = 'bold 26px monospace';
  ctx.fillText('OPTICAL MARBLE · REV.05', 82, 97);

  ctx.strokeStyle = '#1e242d';
  ctx.lineWidth = 2.4;
  ctx.strokeRect(720, 60, 240, 112);
  ctx.beginPath();
  ctx.moveTo(720, 116);
  ctx.lineTo(960, 116);
  ctx.moveTo(840, 60);
  ctx.lineTo(840, 172);
  ctx.stroke();
  ctx.fillStyle = '#252c36';
  ctx.font = 'bold 17px monospace';
  ctx.fillText('SCALE', 736, 94);
  ctx.fillText('1:8.5', 858, 94);
  ctx.fillText('nD', 736, 150);
  ctx.fillText('1.540', 858, 150);

  // Detailed optical K9 crown-glass sphere cutaway diagram (left inset)
  const cx = 224;
  const cy = 338;
  const rad = 92;
  ctx.strokeStyle = '#1e242e';
  ctx.lineWidth = 3.0;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.stroke();

  // Subtle diagonal optical hatching inside upper crescent
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, rad - 8, 0, Math.PI * 2);
  ctx.clip();
  ctx.strokeStyle = 'rgba(42, 52, 64, 0.22)';
  ctx.lineWidth = 1.2;
  for (let d = -180; d < 180; d += 12) {
    ctx.beginPath();
    ctx.moveTo(cx + d - 60, cy - rad);
    ctx.lineTo(cx + d + 60, cy + rad);
    ctx.stroke();
  }
  // Curved internal swirl annotation
  ctx.strokeStyle = 'rgba(148, 70, 26, 0.78)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.bezierCurveTo(cx - 28, cy - 68, cx + 38, cy - 22, cx - 18, cy + 72);
  ctx.moveTo(cx + 4, cy - 72);
  ctx.bezierCurveTo(cx + 46, cy - 18, cx - 42, cy + 28, cx + 18, cy + 72);
  ctx.stroke();
  ctx.restore();

  // Dimension line & arrowheads below sphere
  ctx.strokeStyle = 'rgba(30, 36, 44, 0.65)';
  ctx.lineWidth = 1.6;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(cx - 118, cy);
  ctx.lineTo(cx + 118, cy);
  ctx.moveTo(cx, cy - 116);
  ctx.lineTo(cx, cy + 116);
  ctx.stroke();
  ctx.setLineDash([]);
  ctx.beginPath();
  ctx.moveTo(cx - rad, cy + 132);
  ctx.lineTo(cx + rad, cy + 132);
  ctx.moveTo(cx - rad, cy + 122);
  ctx.lineTo(cx - rad, cy + 142);
  ctx.moveTo(cx + rad, cy + 122);
  ctx.lineTo(cx + rad, cy + 142);
  ctx.stroke();
  ctx.fillStyle = '#222832';
  ctx.font = 'bold 18px monospace';
  ctx.fillText('Ø 38.00 ± 0.02 mm', cx - 88, cy + 160);

  // Refracted ray tracing inset lines entering sphere
  ctx.strokeStyle = 'rgba(26, 78, 128, 0.72)';
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(78, cy - 42);
  ctx.lineTo(cx - 82, cy - 42);
  ctx.lineTo(cx + 80, cy + 24);
  ctx.lineTo(cx + 142, cy + 62);
  ctx.stroke();

  // Ballistic acoustic pad elevation curve
  ctx.strokeStyle = '#1b2430';
  ctx.lineWidth = 3.6;
  ctx.setLineDash([12, 8]);
  ctx.beginPath();
  ctx.moveTo(390, 412);
  ctx.bezierCurveTo(476, 224, 588, 232, 680, 372);
  ctx.bezierCurveTo(762, 492, 832, 268, 938, 408);
  ctx.stroke();
  ctx.setLineDash([]);

  const pts: [number, number, string][] = [
    [452, 326, 'P-01'],
    [680, 372, 'P-02'],
    [840, 344, 'P-03'],
    [938, 408, 'P-04'],
  ];
  for (const [px, py, code] of pts) {
    ctx.fillStyle = '#1e242d';
    ctx.fillRect(px - 32, py - 8, 64, 16);
    ctx.fillStyle = '#9b6b36';
    ctx.fillRect(px - 28, py - 12, 56, 4);
    ctx.beginPath();
    ctx.arc(px, py - 42, 16, 0, Math.PI * 2);
    ctx.strokeStyle = '#8b5724';
    ctx.lineWidth = 2.6;
    ctx.stroke();
    ctx.fillStyle = '#262f3b';
    ctx.font = 'bold 14px monospace';
    ctx.fillText(code, px - 18, py + 32);
  }

  // Bottom engineering title strip
  ctx.strokeStyle = 'rgba(30, 36, 44, 0.52)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(56, 594);
  ctx.lineTo(W - 56, 594);
  ctx.stroke();
  ctx.fillStyle = '#252c36';
  ctx.font = 'bold 19px monospace';
  ctx.fillText('ACOUSTIC WALL & RAIL TOLERANCE ±0.05 mm', 66, 632);
  ctx.fillText('BOROSILICATE CROWN K9', 704, 632);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Generates the retro 3.5" floppy disk label texture with crisp studio print styling.
 */
export function createFloppyLabelTexture(maxAniso: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d')!;

  ctx.fillStyle = '#e6ddd0';
  ctx.fillRect(0, 0, 512, 512);

  // Subtle top paper band
  ctx.fillStyle = '#2563eb';
  ctx.fillRect(42, 38, 428, 32);

  // Inner illustration box
  ctx.fillStyle = '#0f172a';
  ctx.fillRect(42, 70, 428, 290);

  // Stylized optical crystal sphere emblem
  const grad = ctx.createRadialGradient(256, 215, 16, 256, 215, 118);
  grad.addColorStop(0, '#fff7ed');
  grad.addColorStop(0.28, '#ff8f40');
  grad.addColorStop(0.62, '#38bdf8');
  grad.addColorStop(1, '#0f172a');
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(256, 215, 98, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = 'rgba(255,255,255,0.45)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(256, 215, 98, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp studio window catchlight inside emblem
  ctx.fillStyle = 'rgba(255,255,255,0.78)';
  ctx.beginPath();
  ctx.arc(218, 178, 20, 0, Math.PI * 2);
  ctx.fill();

  // Ruled label lines & bold title
  ctx.strokeStyle = 'rgba(30,41,59,0.18)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(48, 444);
  ctx.lineTo(464, 444);
  ctx.moveTo(48, 476);
  ctx.lineTo(464, 476);
  ctx.stroke();

  ctx.fillStyle = '#1e293b';
  ctx.font = 'bold 44px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('MARBLE MIX', 256, 424);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Dynamic CRT computer monitor canvas texture showing current track info, phosphor glow,
 * stepped frequency bars, and subtle curved-tube glass vignette.
 */
export interface CrtScreenController {
  texture: THREE.CanvasTexture;
  update: (title: string, trackNum: number, totalTracks: number, beatPulse: number) => void;
}

export function createCrtScreenController(maxAniso: number): CrtScreenController {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 352;
  const ctx = canvas.getContext('2d')!;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = maxAniso;

  let lastTitle = '';
  let lastTrackNum = -1;
  let lastTotal = -1;
  let lastPulseBucket = -1;

  const draw = (
    title: string,
    trackNum: number,
    totalTracks: number,
    beatPulse: number
  ) => {
    const pulseBucket = Math.round(beatPulse * 10);
    if (
      title === lastTitle &&
      trackNum === lastTrackNum &&
      totalTracks === lastTotal &&
      pulseBucket === lastPulseBucket
    ) {
      return;
    }
    lastTitle = title;
    lastTrackNum = trackNum;
    lastTotal = totalTracks;
    lastPulseBucket = pulseBucket;

    // Deep curved phosphor CRT backdrop
    const bg = ctx.createRadialGradient(256, 168, 30, 256, 176, 300);
    bg.addColorStop(0, '#162235');
    bg.addColorStop(1, '#090d16');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, 512, 352);

    // Top title plaque
    ctx.strokeStyle = 'rgba(96, 165, 250, 0.82)';
    ctx.lineWidth = 3;
    ctx.strokeRect(36, 30, 440, 62);
    ctx.fillStyle = 'rgba(56, 189, 248, 0.1)';
    ctx.fillRect(36, 30, 440, 62);

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 27px monospace';
    ctx.textAlign = 'center';
    const cleanTitle = title.length > 20 ? `${title.slice(0, 18)}..` : title;
    ctx.fillText(cleanTitle.toUpperCase(), 256, 70);

    // Rising illuminated studio spectrum bars
    const barColors = ['#38bdf8', '#fb923c', '#f472b6', '#facc15', '#34d399', '#a78bfa'];
    for (let i = 0; i < 6; i++) {
      const bx = 58 + i * 68;
      const level = 0.25 + ((i * 37) % 10) * 0.05 + beatPulse * (i % 2 === 0 ? 0.55 : 0.35);
      const segs = Math.max(2, Math.min(8, Math.round(level * 8)));
      for (let s = 0; s < segs; s++) {
        const sy = 250 - s * 18;
        ctx.fillStyle = barColors[i];
        ctx.fillRect(bx, sy, 52, 11);
      }
      ctx.fillStyle = 'rgba(255,255,255,0.14)';
      ctx.fillRect(bx, 256, 52, 4);
    }

    // Bottom counter strip
    ctx.fillStyle = '#94a3b8';
    ctx.font = 'bold 20px monospace';
    ctx.fillText(`PISTA ${trackNum}/${totalTracks}  ·  SYNC`, 256, 312);

    // Subtle phosphor scanlines
    ctx.fillStyle = 'rgba(0,0,0,0.2)';
    for (let y = 0; y < 352; y += 4) {
      ctx.fillRect(0, y, 512, 1.5);
    }

    // Glass corner specular diagonal sheen
    const sheen = ctx.createLinearGradient(0, 0, 260, 260);
    sheen.addColorStop(0, 'rgba(255,255,255,0.09)');
    sheen.addColorStop(0.5, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(0, 0, 512, 352);

    texture.needsUpdate = true;
  };

  draw('MARBLE MIX 3D', 1, 1, 0.15);

  return { texture, update: draw };
}

/**
 * Deterministic tileable integer hash returning [0, 1].
 */
function hash2Periodic(ix: number, iy: number, period: number, seed: number): number {
  const x = ((ix % period) + period) % period;
  const y = ((iy % period) + period) % period;
  let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) >>> 0;
  n = Math.imul(n, 1274126177) >>> 0;
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

/**
 * Tileable smooth value noise on [0, period) × [0, period).
 */
function valueNoisePeriodic(x: number, y: number, period: number, seed: number): number {
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const tx = x - fx;
  const ty = y - fy;
  const ux = tx * tx * (3 - 2 * tx);
  const uy = ty * ty * (3 - 2 * ty);

  const v00 = hash2Periodic(fx, fy, period, seed);
  const v10 = hash2Periodic(fx + 1, fy, period, seed);
  const v01 = hash2Periodic(fx, fy + 1, period, seed);
  const v11 = hash2Periodic(fx + 1, fy + 1, period, seed);

  const a = v00 + (v10 - v00) * ux;
  const b = v01 + (v11 - v01) * ux;
  return a + (b - a) * uy;
}

/**
 * Seamless tileable fractal Brownian motion on normalized UV [0, 1] × [0, 1].
 */
function fbmPeriodic(
  u: number,
  v: number,
  basePeriod: number,
  octaves: number,
  seed: number
): number {
  let sum = 0;
  let amp = 0.5;
  let norm = 0;
  let period = basePeriod;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoisePeriodic(u * period, v * period, period, seed + i * 97) * amp;
    norm += amp;
    amp *= 0.5;
    period *= 2;
  }
  return sum / norm;
}

/**
 * Generates luxury Italian Calacatta Gold veined marble monumental slab textures
 * using seamless domain-warped periodic FBM with billowing taupe clouds, sharp slate veins,
 * and delicate antique-gold hairline fissures.
 */
export function createCalacattaMarbleTextures(maxAniso: number): WallTextureSet {
  const size = 768;
  const repeatX = 2.4;
  const repeatY = 2.6;

  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d', { willReadFrequently: true })!;
  const bImg = bCtx.createImageData(size, size);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const aD = aImg.data;
  const bD = bImg.data;
  const rD = rImg.data;

  const TWO_PI = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      // Seamless domain warp
      const warpA = fbmPeriodic(u, v, 3, 5, 101);
      const warpB = fbmPeriodic(u + 0.37, v + 0.61, 4, 5, 211);
      const fine = fbmPeriodic(u, v, 12, 3, 307);

      // Billowing mineral clouding (soft grey-taupe alabaster depth)
      const cloud = Math.max(0, Math.min(1, (warpA * 0.65 + warpB * 0.35 - 0.36) * 2.2));

      // Seamless periodic primary & secondary diagonal marble vein fields
      const phase1 = TWO_PI * (u + v) + (warpA - 0.5) * 6.2 + (warpB - 0.5) * 2.9;
      const sin1 = Math.abs(Math.sin(phase1));
      const veinPrimary = Math.pow(Math.max(0, 1 - sin1), 10.5);
      const veinHalo = Math.pow(Math.max(0, 1 - sin1), 2.6) * 0.36;

      const phase2 = TWO_PI * (u * 2 - v) + (warpB - 0.5) * 5.6 + (fine - 0.5) * 1.4;
      const sin2 = Math.abs(Math.sin(phase2));
      const veinSecondary = Math.pow(Math.max(0, 1 - sin2), 18.0) * 0.72;

      // Antique-gold mineral hairline along edges of the primary vein band
      const goldBand = Math.exp(-Math.pow((sin1 - 0.085) * 20.0, 2)) * (0.4 + 0.6 * warpB);
      const goldMask = Math.max(0, Math.min(1, goldBand * (0.45 + 0.55 * fine) * 0.85));

      const darkVein = Math.max(0, Math.min(1, veinPrimary * 0.78 + veinSecondary * 0.58 + veinHalo * 0.32));

      // Subtle warm ivory alabaster base (#eae4da → #d5cec2)
      let r = 234 - cloud * 18 + (fine - 0.5) * 8;
      let g = 228 - cloud * 19 + (fine - 0.5) * 8;
      let b = 219 - cloud * 17 + (fine - 0.5) * 8;

      // Blend rich cool charcoal-taupe slate veins
      r = r * (1 - darkVein) + 84 * darkVein;
      g = g * (1 - darkVein) + 86 * darkVein;
      b = b * (1 - darkVein) + 92 * darkVein;

      // Blend delicate antique gold hairline fissures
      r = r * (1 - goldMask) + 188 * goldMask;
      g = g * (1 - goldMask) + 148 * goldMask;
      b = b * (1 - goldMask) + 88 * goldMask;

      aD[idx] = Math.max(0, Math.min(255, Math.round(r)));
      aD[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      aD[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      aD[idx + 3] = 255;

      // Subtle natural stone micro-relief height
      const hVal = Math.max(
        40,
        Math.min(220, Math.round(134 - veinPrimary * 26 - veinSecondary * 18 + (fine - 0.5) * 20))
      );
      bD[idx] = bD[idx + 1] = bD[idx + 2] = hVal;
      bD[idx + 3] = 255;

      // Honed sheen variation: glossy alabaster, slightly softer mineral veins
      const rVal = Math.max(
        52,
        Math.min(185, Math.round(74 + cloud * 26 + darkVein * 68 + goldMask * 22 + (fine - 0.5) * 18))
      );
      rD[idx] = rD[idx + 1] = rD[idx + 2] = rVal;
      rD[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);
  bumpMap.anisotropy = maxAniso;

  const normalMap = heightCanvasToNormalTexture(bCanvas, 0.72, repeatX, repeatY, maxAniso);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.anisotropy = maxAniso;

  return { map, bumpMap, normalMap, roughnessMap };
}

/**
 * Generates dark volcanic honed basalt / Nero Marquina slate architectural wall panels
 * using seamless periodic FBM strata, fine natural stone grain, sparse hairline quartz veins,
 * and dark titanium slab reveals (no pixel grid dots or scanline artifacts).
 */
export function createObsidianBasaltTextures(maxAniso: number): WallTextureSet {
  const size = 768;
  const repeatX = 2.8;
  const repeatY = 3.0;

  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d', { willReadFrequently: true })!;
  const bImg = bCtx.createImageData(size, size);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const aD = aImg.data;
  const bD = bImg.data;
  const rD = rImg.data;

  const TWO_PI = Math.PI * 2;
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      const macro = fbmPeriodic(u, v, 3, 5, 419);
      const strata = fbmPeriodic(u * 0.5 + 0.19, v * 2.0, 4, 4, 521);
      const grain = fbmPeriodic(u, v, 16, 3, 613);
      const micro = hash2Periodic(x, y, size, 709) - 0.5;

      // Subtle cool volcanic basalt tonal depth (rich slate-charcoal, never flat pitch-black)
      const cloud = macro * 0.58 + strata * 0.42;

      // Delicate Nero-Marquina style hairline mineral fissures (never lightning-bright)
      const qPhase = TWO_PI * (u - v) + (macro - 0.5) * 6.8 + (strata - 0.5) * 2.2;
      const qSin = Math.abs(Math.sin(qPhase));
      const quartzVein = Math.pow(Math.max(0, 1 - qSin), 46.0) * (0.28 + 0.72 * grain);

      let r = 16 + cloud * 21 + (grain - 0.5) * 8 + micro * 4;
      let g = 21 + cloud * 24 + (grain - 0.5) * 9 + micro * 4;
      let b = 29 + cloud * 30 + (grain - 0.5) * 10 + micro * 5;

      // Subtle warm champagne-silver mineral filament (authentic honed basalt/obsidian)
      const veinAmt = quartzVein * 0.44;
      r = r * (1 - veinAmt) + 124 * veinAmt;
      g = g * (1 - veinAmt) + 128 * veinAmt;
      b = b * (1 - veinAmt) + 136 * veinAmt;

      aD[idx] = Math.max(0, Math.min(255, Math.round(r)));
      aD[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      aD[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      aD[idx + 3] = 255;

      // Smooth cleaved stone relief
      const hVal = Math.max(
        50,
        Math.min(215, Math.round(128 + (strata - 0.5) * 34 + (grain - 0.5) * 28 + micro * 10 - quartzVein * 14))
      );
      bD[idx] = bD[idx + 1] = bD[idx + 2] = hVal;
      bD[idx + 3] = 255;

      // Honed sheen contrast: satin ridges catch specular rim lights, deep slate stays velvety
      const rVal = Math.max(
        68,
        Math.min(205, Math.round(148 - cloud * 56 + (grain - 0.5) * 32 - quartzVein * 48))
      );
      rD[idx] = rD[idx + 1] = rD[idx + 2] = rVal;
      rD[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);
  bumpMap.anisotropy = maxAniso;

  const normalMap = heightCanvasToNormalTexture(bCanvas, 0.82, repeatX, repeatY, maxAniso);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.anisotropy = maxAniso;

  return { map, bumpMap, normalMap, roughnessMap };
}

/**
 * Generates warm sun-baked Mediterranean terracotta & travertine limewash plaster textures
 * using seamless multi-scale domain-warped FBM clouds and natural mineral chalk tooth
 * (sophisticated earthy sienna & parchment clay without cartoon strokes).
 */
export function createTerracottaPlasterTextures(maxAniso: number): WallTextureSet {
  const size = 768;
  const repeatX = 2.8;
  const repeatY = 3.0;

  const aCanvas = document.createElement('canvas');
  aCanvas.width = size;
  aCanvas.height = size;
  const aCtx = aCanvas.getContext('2d')!;
  const aImg = aCtx.createImageData(size, size);

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d', { willReadFrequently: true })!;
  const bImg = bCtx.createImageData(size, size);

  const rCanvas = document.createElement('canvas');
  rCanvas.width = size;
  rCanvas.height = size;
  const rCtx = rCanvas.getContext('2d')!;
  const rImg = rCtx.createImageData(size, size);

  const aD = aImg.data;
  const bD = bImg.data;
  const rD = rImg.data;

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;

      // Multi-scale domain-warped limewash brush clouds (no sharp geometric arcs)
      const w1 = fbmPeriodic(u, v, 3, 5, 811);
      const w2 = fbmPeriodic(u + (w1 - 0.5) * 0.18, v + (w1 - 0.5) * 0.14, 5, 4, 919);
      const mineral = fbmPeriodic(u, v, 16, 3, 1013);
      const sand = hash2Periodic(x, y, size, 1103) - 0.5;

      // Rich dusty Mediterranean clay-sienna palette with warm parchment bloom
      const wash = Math.max(0, Math.min(1, w1 * 0.52 + w2 * 0.48));
      const parchment = Math.max(0, Math.min(1, (wash - 0.54) * 2.4));
      const deepClay = Math.max(0, Math.min(1, (0.46 - wash) * 2.3));

      let r = 168 + (wash - 0.5) * 32 + parchment * 24 - deepClay * 34 + (mineral - 0.5) * 14 + sand * 7;
      let g = 114 + (wash - 0.5) * 26 + parchment * 26 - deepClay * 28 + (mineral - 0.5) * 11 + sand * 6;
      let b = 88 + (wash - 0.5) * 22 + parchment * 24 - deepClay * 24 + (mineral - 0.5) * 9 + sand * 5;

      aD[idx] = Math.max(0, Math.min(255, Math.round(r)));
      aD[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      aD[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
      aD[idx + 3] = 255;

      // Soft artisan lime plaster micro-undulation
      const hVal = Math.max(
        52,
        Math.min(208, Math.round(128 + (w2 - 0.5) * 42 + (mineral - 0.5) * 28 + sand * 14))
      );
      bD[idx] = bD[idx + 1] = bD[idx + 2] = hVal;
      bD[idx + 3] = 255;

      // Mostly velvety chalk-matte plaster with subtle burnished tadelakt high spots
      const rVal = Math.max(
        148,
        Math.min(242, Math.round(216 - parchment * 38 + deepClay * 14 + (mineral - 0.5) * 22))
      );
      rD[idx] = rD[idx + 1] = rD[idx + 2] = rVal;
      rD[idx + 3] = 255;
    }
  }

  aCtx.putImageData(aImg, 0, 0);
  bCtx.putImageData(bImg, 0, 0);
  rCtx.putImageData(rImg, 0, 0);

  const map = new THREE.CanvasTexture(aCanvas);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = maxAniso;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.wrapS = THREE.RepeatWrapping;
  bumpMap.wrapT = THREE.RepeatWrapping;
  bumpMap.repeat.set(repeatX, repeatY);
  bumpMap.anisotropy = maxAniso;

  const normalMap = heightCanvasToNormalTexture(bCanvas, 0.78, repeatX, repeatY, maxAniso);

  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.anisotropy = maxAniso;

  return { map, bumpMap, normalMap, roughnessMap };
}

