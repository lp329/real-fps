import * as THREE from 'three';

// Deterministic PRNG for repeatable photorealistic procedural PBR textures
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hash2D(ix: number, iy: number, seed: number): number {
  let h = (ix * 374761393 + iy * 668265263 + seed * 1442695041) | 0;
  h = (h ^ (h >> 13)) * 1274126177;
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function valueNoiseTileable(x: number, y: number, period: number, seed: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const x0 = ((xi % period) + period) % period;
  const x1 = (x0 + 1) % period;
  const y0 = ((yi % period) + period) % period;
  const y1 = (y0 + 1) % period;

  const a = hash2D(x0, y0, seed);
  const b = hash2D(x1, y0, seed);
  const c = hash2D(x0, y1, seed);
  const d = hash2D(x1, y1, seed);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbmTileable(u: number, v: number, baseFreq: number, octaves: number, seed: number): number {
  let sum = 0;
  let amp = 0.5;
  let freq = baseFreq;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += valueNoiseTileable(u * freq, v * freq, freq, seed + i * 31) * amp;
    norm += amp;
    freq *= 2;
    amp *= 0.5;
  }
  return sum / norm;
}

function makeCanvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  return [canvas, ctx];
}

// Converts a grayscale height buffer [0..1] into a tangent-space RGB normal map CanvasTexture
function heightToNormalTexture(
  height: Float32Array,
  size: number,
  strength: number,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(size);
  const img = ctx.createImageData(size, size);
  const d = img.data;

  const sample = (x: number, y: number): number => {
    const wx = ((x % size) + size) % size;
    const wy = ((y % size) + size) % size;
    return height[wy * size + wx];
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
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
      const dz = 1.0;
      const len = Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      d[idx] = Math.round(((-dx / len) * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round(((-dy / len) * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round(((dz / len) * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  return tex;
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  isColor: boolean,
  anisotropy: number,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  if (isColor) {
    tex.colorSpace = THREE.SRGBColorSpace;
  }
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

export interface MaterialLibrary {
  asphalt: THREE.MeshStandardMaterial;
  desertGround: THREE.MeshStandardMaterial;
  concrete: THREE.MeshStandardMaterial;
  barrier: THREE.MeshStandardMaterial;
  containerOlive: THREE.MeshStandardMaterial;
  containerRust: THREE.MeshStandardMaterial;
  woodCrate: THREE.MeshStandardMaterial;
  sandbag: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  steelGalv: THREE.MeshStandardMaterial;
  gunMetal: THREE.MeshPhysicalMaterial;
  gunBolt: THREE.MeshPhysicalMaterial;
  gunCamo: THREE.MeshStandardMaterial;
  gunPolymer: THREE.MeshStandardMaterial;
  gunBrass: THREE.MeshPhysicalMaterial;
  opticGlass: THREE.MeshPhysicalMaterial;
  drumRed: THREE.MeshStandardMaterial;
  drumOlive: THREE.MeshStandardMaterial;
  drumHazard: THREE.MeshStandardMaterial;
  targetPaper: THREE.MeshStandardMaterial;
  targetArmor: THREE.MeshStandardMaterial;
  targetHead: THREE.MeshStandardMaterial;
  coneOrange: THREE.MeshStandardMaterial;
  muzzleFlashTex: THREE.CanvasTexture;
  smokeTex: THREE.CanvasTexture;
  bulletHoleTex: THREE.CanvasTexture;
  contactShadowTex: THREE.CanvasTexture;
  skyTex: THREE.CanvasTexture;
  wetConcrete: THREE.MeshPhysicalMaterial;
  bunkerWall: THREE.MeshStandardMaterial;
  blastDoor: THREE.MeshStandardMaterial;
  pipeIndustrial: THREE.MeshStandardMaterial;
  cableDark: THREE.MeshStandardMaterial;
  lightShaftTex: THREE.CanvasTexture;
  dustTex: THREE.CanvasTexture;
  makeWarningSignTex: (title: string, subtitle: string, accent: string) => THREE.CanvasTexture;
  makeRangeMarkerTex: (text: string) => THREE.CanvasTexture;
  dispose: () => void;
}

export function createMaterialLibrary(renderer: THREE.WebGLRenderer, isSoftwareGl: boolean): MaterialLibrary {
  const maxAniso = isSoftwareGl ? 1 : Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const texSize = isSoftwareGl ? 256 : 512;
  const textures: THREE.Texture[] = [];
  const materials: THREE.Material[] = [];

  const track = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };

  // 1. Weathered Asphalt / Tarmac (albedo + normal + roughness)
  const buildAsphalt = () => {
    const s = texSize;
    const [cC, cCtx] = makeCanvas(s);
    const [rC, rCtx] = makeCanvas(s);
    const cImg = cCtx.createImageData(s, s);
    const rImg = rCtx.createImageData(s, s);
    const h = new Float32Array(s * s);
    const rand = mulberry32(101);

    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const macro = fbmTileable(u, v, 4, 4, 17);
        const micro = fbmTileable(u, v, 24, 3, 53);
        const grit = (rand() - 0.5) * 0.22;

        // Subtle expansion joint seams
        const seamX = Math.min(u, 1 - u);
        const seamY = Math.min(v, 1 - v);
        const isSeam = seamX < 0.008 || seamY < 0.008;
        const seamFactor = isSeam ? 0.55 : 1.0;

        // Slight oil patch smoothing
        const oilPatch = Math.max(0, macro - 0.56) * 2.2;

        const base = (36 + macro * 22 + micro * 16 + grit * 42) * seamFactor;
        const dust = Math.max(0, 0.45 - macro) * 20;
        const idx = (y * s + x) * 4;
        cImg.data[idx] = Math.min(255, Math.max(0, base + dust * 1.1 - oilPatch * 14));
        cImg.data[idx + 1] = Math.min(255, Math.max(0, base + dust * 0.85 - oilPatch * 12));
        cImg.data[idx + 2] = Math.min(255, Math.max(0, base + dust * 0.55 - oilPatch * 9));
        cImg.data[idx + 3] = 255;

        const rough = Math.min(255, Math.max(78, 212 - oilPatch * 110 + grit * 32));
        rImg.data[idx] = rough;
        rImg.data[idx + 1] = rough;
        rImg.data[idx + 2] = rough;
        rImg.data[idx + 3] = 255;

        h[y * s + x] = (micro * 0.72 + grit * 0.35 + macro * 0.25) * (isSeam ? 0.15 : 1);
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    cCtx.strokeStyle = 'rgba(18,20,22,0.58)';
    cCtx.lineWidth = 1.4;
    cCtx.beginPath();
    cCtx.moveTo(s * 0.2, s * 0.15);
    cCtx.lineTo(s * 0.34, s * 0.28);
    cCtx.lineTo(s * 0.31, s * 0.46);
    cCtx.stroke();

    const map = track(finalizeTexture(cC, true, maxAniso, 10, 12));
    const roughnessMap = track(finalizeTexture(rC, false, maxAniso, 10, 12));
    const normalMap = track(heightToNormalTexture(h, s, 2.8, maxAniso, 10, 12));
    return trackMat(new THREE.MeshStandardMaterial({ map, roughnessMap, normalMap, normalScale: new THREE.Vector2(1.15, 1.15), roughness: 0.88, metalness: 0.08 }));
  };

  // 2. Arid Proving Ground Terrain beyond walls
  const buildDesertGround = () => {
    const s = texSize;
    const [cC, cCtx] = makeCanvas(s);
    const cImg = cCtx.createImageData(s, s);
    const h = new Float32Array(s * s);
    const rand = mulberry32(202);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const n1 = fbmTileable(u, v, 4, 4, 71);
        const n2 = fbmTileable(u, v, 18, 3, 97);
        const pebble = (rand() - 0.5) * 0.25;
        const idx = (y * s + x) * 4;
        const val = 0.58 + n1 * 0.36 + n2 * 0.16 + pebble * 0.22;
        cImg.data[idx] = Math.min(255, Math.max(0, 118 * val));
        cImg.data[idx + 1] = Math.min(255, Math.max(0, 96 * val));
        cImg.data[idx + 2] = Math.min(255, Math.max(0, 72 * val));
        cImg.data[idx + 3] = 255;
        h[y * s + x] = n1 * 0.5 + n2 * 0.35 + pebble * 0.3;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    const map = track(finalizeTexture(cC, true, maxAniso, 28, 28));
    const normalMap = track(heightToNormalTexture(h, s, 2.3, maxAniso, 28, 28));
    return trackMat(new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.96, metalness: 0.0 }));
  };

  // 3. Poured Architectural Concrete with heavy weathering & rain streaks
  const buildConcrete = (isBarrier = false) => {
    const s = texSize;
    const [cC, cCtx] = makeCanvas(s);
    const [rC, rCtx] = makeCanvas(s);
    const cImg = cCtx.createImageData(s, s);
    const rImg = rCtx.createImageData(s, s);
    const h = new Float32Array(s * s);
    const rand = mulberry32(isBarrier ? 309 : 303);

    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const n1 = fbmTileable(u, v, 5, 4, 19);
        const n2 = fbmTileable(u, v, 20, 3, 41);
        const streak = fbmTileable(u, v * 0.16, 12, 3, 83);
        const pit = rand() > 0.982 ? -0.52 : (rand() - 0.5) * 0.14;

        const baseDirt = Math.pow(Math.max(0, v - 0.42) / 0.58, 1.45) * 0.52;
        const panelSeam = Math.abs((u * 2) % 1 - 0.5) > 0.491 || Math.abs((v * 2) % 1 - 0.5) > 0.491;
        const seamMult = panelSeam ? 0.62 : 1.0;

        const base = (isBarrier ? 116 : 102) + (n1 - 0.5) * 46 + (n2 - 0.5) * 24 - (streak - 0.42) * 44 + pit * 44;
        const tone = base * (1 - baseDirt) * seamMult;
        const idx = (y * s + x) * 4;
        cImg.data[idx] = Math.min(255, Math.max(0, tone + 2));
        cImg.data[idx + 1] = Math.min(255, Math.max(0, tone + 1));
        cImg.data[idx + 2] = Math.min(255, Math.max(0, tone - 3));
        cImg.data[idx + 3] = 255;

        const rough = Math.min(255, Math.max(145, 220 + (n1 - 0.5) * 44 - pit * 35));
        rImg.data[idx] = rough;
        rImg.data[idx + 1] = rough;
        rImg.data[idx + 2] = rough;
        rImg.data[idx + 3] = 255;

        h[y * s + x] = (n1 * 0.48 + n2 * 0.4 + pit * 0.48) * (panelSeam ? 0.2 : 1);
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    // Formwork tie holes
    cCtx.fillStyle = 'rgba(40,40,42,0.75)';
    for (const px of [0.16, 0.34, 0.66, 0.84]) {
      for (const py of [0.25, 0.75]) {
        cCtx.beginPath();
        cCtx.arc(px * s, py * s, s * 0.011, 0, Math.PI * 2);
        cCtx.fill();
      }
    }

    // Subtle hazard chevron stripes on Jersey barriers
    if (isBarrier) {
      cCtx.fillStyle = 'rgba(205, 162, 42, 0.78)';
      cCtx.fillRect(0, s * 0.08, s, s * 0.09);
      cCtx.fillStyle = 'rgba(28, 30, 32, 0.82)';
      for (let i = -2; i < 14; i++) {
        cCtx.beginPath();
        const x0 = i * (s / 10);
        cCtx.moveTo(x0, s * 0.08);
        cCtx.lineTo(x0 + s * 0.05, s * 0.08);
        cCtx.lineTo(x0 + s * 0.01, s * 0.17);
        cCtx.lineTo(x0 - s * 0.04, s * 0.17);
        cCtx.closePath();
        cCtx.fill();
      }
    }

    const repX = isBarrier ? 1 : 2;
    const map = track(finalizeTexture(cC, true, maxAniso, repX, 1));
    const roughnessMap = track(finalizeTexture(rC, false, maxAniso, repX, 1));
    const normalMap = track(heightToNormalTexture(h, s, 2.4, maxAniso, repX, 1));
    return trackMat(new THREE.MeshStandardMaterial({ map, roughnessMap, normalMap, normalScale: new THREE.Vector2(1.0, 1.0), roughness: 0.9, metalness: 0.04 }));
  };

  // 4. Corrugated Shipping Container Steel
  const buildContainer = (rgb: [number, number, number], code: string, seed: number) => {
    const s = texSize;
    const [cC, cCtx] = makeCanvas(s);
    const [rC, rCtx] = makeCanvas(s);
    const cImg = cCtx.createImageData(s, s);
    const rImg = rCtx.createImageData(s, s);
    const h = new Float32Array(s * s);
    const ribs = 16;

    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const rib = Math.sin(u * Math.PI * 2 * ribs) * 0.5 + 0.5;
        const ribSlope = Math.pow(rib, 0.75);
        const grime = fbmTileable(u, v, 6, 4, seed);
        const rust = Math.max(0, grime - 0.62) * 2.5;
        const edgeWear = v < 0.06 || v > 0.94 ? 0.25 : 0;

        const shade = 0.78 + ribSlope * 0.28;
        const bottomDirt = Math.pow(Math.max(0, v - 0.65) / 0.35, 1.6) * 0.3;

        let r = rgb[0] * shade * (1 - bottomDirt);
        let g = rgb[1] * shade * (1 - bottomDirt);
        let b = rgb[2] * shade * (1 - bottomDirt);

        // Blend warm iron oxide rust patches
        const rustAmt = Math.min(0.82, rust + edgeWear * grime);
        r = r * (1 - rustAmt) + 128 * rustAmt;
        g = g * (1 - rustAmt) + 64 * rustAmt;
        b = b * (1 - rustAmt) + 38 * rustAmt;

        const idx = (y * s + x) * 4;
        cImg.data[idx] = Math.min(255, Math.max(0, r));
        cImg.data[idx + 1] = Math.min(255, Math.max(0, g));
        cImg.data[idx + 2] = Math.min(255, Math.max(0, b));
        cImg.data[idx + 3] = 255;

        // Painted surface slightly glossy (140), rust matte (230)
        const rough = Math.min(255, Math.max(105, 142 + rustAmt * 95 + grime * 22));
        rImg.data[idx] = rough;
        rImg.data[idx + 1] = rough;
        rImg.data[idx + 2] = rough;
        rImg.data[idx + 3] = 255;

        h[y * s + x] = ribSlope * 0.85 + grime * 0.15;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);

    // Top/bottom structural steel beams
    cCtx.fillStyle = `rgb(${Math.round(rgb[0] * 0.68)}, ${Math.round(rgb[1] * 0.68)}, ${Math.round(rgb[2] * 0.68)})`;
    cCtx.fillRect(0, 0, s, s * 0.06);
    cCtx.fillRect(0, s * 0.94, s, s * 0.06);

    // Stencil markings
    cCtx.fillStyle = 'rgba(235, 232, 220, 0.72)';
    cCtx.font = `700 ${Math.round(s * 0.065)}px monospace`;
    cCtx.fillText(code, s * 0.08, s * 0.24);
    cCtx.font = `600 ${Math.round(s * 0.036)}px monospace`;
    cCtx.fillText('MAX GROSS 30,480 KG', s * 0.08, s * 0.30);

    const map = track(finalizeTexture(cC, true, maxAniso, 1, 1));
    const roughnessMap = track(finalizeTexture(rC, false, maxAniso, 1, 1));
    const normalMap = track(heightToNormalTexture(h, s, 4.2, maxAniso, 1, 1));
    return trackMat(new THREE.MeshStandardMaterial({ map, roughnessMap, normalMap, normalScale: new THREE.Vector2(1.25, 1.25), roughness: 0.78, metalness: 0.45 }));
  };

  // 5. Military Wood Ammo Crate
  const buildWoodCrate = () => {
    const s = texSize;
    const [cC, cCtx] = makeCanvas(s);
    const cImg = cCtx.createImageData(s, s);
    const h = new Float32Array(s * s);
    const planks = 6;

    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const plankIdx = Math.floor(v * planks);
        const plankLocal = (v * planks) % 1;
        const gap = plankLocal < 0.035 || plankLocal > 0.965;
        const grain = fbmTileable(u * 0.4, v * 3.5 + plankIdx * 0.17, 10, 4, 311);
        const rings = Math.sin((grain * 9 + v * 28) * Math.PI) * 0.5 + 0.5;
        const tint = (plankIdx % 2 === 0 ? 1.0 : 0.91) * (gap ? 0.38 : 1.0);

        const idx = (y * s + x) * 4;
        const base = (0.64 + rings * 0.28) * tint;
        cImg.data[idx] = Math.min(255, Math.max(0, 124 * base));
        cImg.data[idx + 1] = Math.min(255, Math.max(0, 94 * base));
        cImg.data[idx + 2] = Math.min(255, Math.max(0, 62 * base));
        cImg.data[idx + 3] = 255;

        h[y * s + x] = gap ? 0.05 : 0.65 + rings * 0.25 + grain * 0.1;
      }
    }
    cCtx.putImageData(cImg, 0, 0);

    // Outer frame battens
    cCtx.strokeStyle = 'rgba(116, 88, 54, 0.95)';
    cCtx.lineWidth = s * 0.09;
    cCtx.strokeRect(s * 0.045, s * 0.045, s * 0.91, s * 0.91);

    // Diagonal brace
    cCtx.beginPath();
    cCtx.moveTo(s * 0.08, s * 0.08);
    cCtx.lineTo(s * 0.92, s * 0.92);
    cCtx.lineWidth = s * 0.065;
    cCtx.strokeStyle = 'rgba(128, 98, 60, 0.9)';
    cCtx.stroke();

    // Iron corner brackets & stencil
    cCtx.fillStyle = 'rgba(42, 46, 48, 0.9)';
    const b = s * 0.075;
    cCtx.fillRect(0, 0, b, b);
    cCtx.fillRect(s - b, 0, b, b);
    cCtx.fillRect(0, s - b, b, b);
    cCtx.fillRect(s - b, s - b, b, b);

    cCtx.fillStyle = 'rgba(32, 30, 26, 0.72)';
    cCtx.font = `700 ${Math.round(s * 0.085)}px monospace`;
    cCtx.fillText('5.56 NATO', s * 0.21, s * 0.34);
    cCtx.font = `600 ${Math.round(s * 0.055)}px monospace`;
    cCtx.fillText('LOT KR-482', s * 0.24, s * 0.74);

    const map = track(finalizeTexture(cC, true, maxAniso, 1, 1));
    const normalMap = track(heightToNormalTexture(h, s, 2.5, maxAniso, 1, 1));
    return trackMat(new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.86, metalness: 0.04 }));
  };

  // 6. Woven Burlap Sandbag
  const buildSandbag = () => {
    const s = texSize;
    const [cC, cCtx] = makeCanvas(s);
    const cImg = cCtx.createImageData(s, s);
    const h = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const weaveX = Math.sin(u * Math.PI * 64) * 0.5 + 0.5;
        const weaveY = Math.sin(v * Math.PI * 64) * 0.5 + 0.5;
        const weave = (weaveX * 0.5 + weaveY * 0.5) * 0.3 + 0.7;
        const dirt = fbmTileable(u, v, 6, 3, 513);
        const shade = weave * (0.68 + dirt * 0.36);
        const idx = (y * s + x) * 4;
        cImg.data[idx] = Math.min(255, Math.max(0, 118 * shade));
        cImg.data[idx + 1] = Math.min(255, Math.max(0, 100 * shade));
        cImg.data[idx + 2] = Math.min(255, Math.max(0, 74 * shade));
        cImg.data[idx + 3] = 255;
        h[y * s + x] = weaveX * 0.45 + weaveY * 0.45 + dirt * 0.2;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    const map = track(finalizeTexture(cC, true, maxAniso, 1, 1));
    const normalMap = track(heightToNormalTexture(h, s, 3.0, maxAniso, 1, 1));
    return trackMat(new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.96, metalness: 0.0 }));
  };

  // 7. Brushed Gunmetal (for weapon receiver, barrel, rails)
  const buildGunMetal = (baseTone: number, roughness: number, metalness: number) => {
    const s = 256;
    const [cC, cCtx] = makeCanvas(s);
    const [rC, rCtx] = makeCanvas(s);
    const cImg = cCtx.createImageData(s, s);
    const rImg = rCtx.createImageData(s, s);
    const h = new Float32Array(s * s);
    const rand = mulberry32(baseTone * 13);

    for (let y = 0; y < s; y++) {
      const streak = (rand() - 0.5) * 14;
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const n = fbmTileable(u, v, 8, 3, 701);
        const micro = (rand() - 0.5) * 5;
        const val = Math.min(255, Math.max(12, baseTone + streak * 0.55 + (n - 0.5) * 18 + micro));
        const idx = (y * s + x) * 4;
        cImg.data[idx] = val;
        cImg.data[idx + 1] = val + 2;
        cImg.data[idx + 2] = val + 6;
        cImg.data[idx + 3] = 255;

        const rVal = Math.min(255, Math.max(40, roughness * 255 + (n - 0.5) * 38 + streak));
        rImg.data[idx] = rVal;
        rImg.data[idx + 1] = rVal;
        rImg.data[idx + 2] = rVal;
        rImg.data[idx + 3] = 255;

        h[y * s + x] = 0.5 + streak * 0.015 + micro * 0.01 + n * 0.25;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    const map = track(finalizeTexture(cC, true, maxAniso, 1, 1));
    const roughnessMap = track(finalizeTexture(rC, false, maxAniso, 1, 1));
    const normalMap = track(heightToNormalTexture(h, s, 1.4, maxAniso, 1, 1));
    return trackMat(
      new THREE.MeshPhysicalMaterial({
        map,
        roughnessMap,
        normalMap,
        normalScale: new THREE.Vector2(0.45, 0.45),
        metalness,
        roughness: 1.0,
        anisotropy: isSoftwareGl ? 0 : 0.75,
        clearcoat: 0.14,
        clearcoatRoughness: 0.45,
      })
    );
  };

  // 8. Tactical Multicam Polymer (for rifle handguard/stock accents)
  const buildGunCamo = () => {
    const s = 256;
    const [cC, cCtx] = makeCanvas(s);
    cCtx.fillStyle = '#4f4a3c';
    cCtx.fillRect(0, 0, s, s);
    const rand = mulberry32(808);
    const swatches = ['#34352a', '#6b634b', '#877d5f', '#262821', '#5a503a'];
    for (let i = 0; i < 65; i++) {
      cCtx.fillStyle = swatches[i % swatches.length];
      cCtx.beginPath();
      const cx = rand() * s;
      const cy = rand() * s;
      const rx = 12 + rand() * 34;
      const ry = 8 + rand() * 20;
      cCtx.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
      cCtx.fill();
    }
    const h = new Float32Array(s * s);
    for (let i = 0; i < h.length; i++) h[i] = 0.45 + rand() * 0.25;
    const map = track(finalizeTexture(cC, true, maxAniso, 1, 1));
    const normalMap = track(heightToNormalTexture(h, s, 1.1, maxAniso, 1, 1));
    return trackMat(new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.72, metalness: 0.08 }));
  };

  // 9. Painted Oil Drum with hazard stripe & rust
  const buildDrum = (baseColor: string, bandColor: string, seed: number) => {
    const s = 256;
    const [cC, cCtx] = makeCanvas(s);
    cCtx.fillStyle = baseColor;
    cCtx.fillRect(0, 0, s, s);
    cCtx.fillStyle = bandColor;
    cCtx.fillRect(0, s * 0.36, s, s * 0.24);
    const rand = mulberry32(seed);
    for (let i = 0; i < 180; i++) {
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(92,48,24,0.28)' : 'rgba(20,20,20,0.18)';
      cCtx.fillRect(rand() * s, rand() * s, 4 + rand() * 14, 2 + rand() * 6);
    }
    // Chime / rib shadow lines
    cCtx.fillStyle = 'rgba(0,0,0,0.28)';
    cCtx.fillRect(0, s * 0.32, s, 5);
    cCtx.fillRect(0, s * 0.64, s, 5);

    const map = track(finalizeTexture(cC, true, maxAniso, 1, 1));
    return trackMat(new THREE.MeshStandardMaterial({ map, roughness: 0.56, metalness: 0.58 }));
  };

  // 10. Ballistic Silhouette Target Texture
  const buildTargetPaper = () => {
    const s = 512;
    const [cC, cCtx] = makeCanvas(s);
    cCtx.fillStyle = '#d7ccb2';
    cCtx.fillRect(0, 0, s, s);

    // Subtle paper grain
    const rand = mulberry32(909);
    for (let i = 0; i < 1600; i++) {
      cCtx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.035)' : 'rgba(255,255,255,0.04)';
      cCtx.fillRect(rand() * s, rand() * s, 3, 3);
    }

    // Center silhouette rings
    const cx = s * 0.5;
    const cy = s * 0.46;
    cCtx.strokeStyle = '#1f2326';
    cCtx.fillStyle = '#25292d';
    cCtx.fillRect(s * 0.14, s * 0.12, s * 0.72, s * 0.76);

    cCtx.lineWidth = 4;
    cCtx.strokeStyle = '#e2d7bc';
    cCtx.strokeRect(s * 0.22, s * 0.2, s * 0.56, s * 0.58);

    // High-visibility A-zone bullseye
    cCtx.beginPath();
    cCtx.arc(cx, cy, s * 0.2, 0, Math.PI * 2);
    cCtx.strokeStyle = '#e4d8bd';
    cCtx.stroke();

    cCtx.beginPath();
    cCtx.arc(cx, cy, s * 0.11, 0, Math.PI * 2);
    cCtx.fillStyle = '#b9382c';
    cCtx.fill();

    cCtx.beginPath();
    cCtx.arc(cx, cy, s * 0.045, 0, Math.PI * 2);
    cCtx.fillStyle = '#f2e8cf';
    cCtx.fill();

    cCtx.fillStyle = '#f2e8cf';
    cCtx.font = '700 28px monospace';
    cCtx.fillText('A', cx - 9, cy + 9);
    cCtx.fillText('C', cx - 9, s * 0.29);

    const map = track(finalizeTexture(cC, true, maxAniso, 1, 1));
    return trackMat(new THREE.MeshStandardMaterial({ map, roughness: 0.9, metalness: 0.05 }));
  };

  // 11. FX Textures (muzzle flash, smoke puff, bullet hole, contact shadow, sky dome)
  const buildMuzzleFlashTex = () => {
    const s = 256;
    const [c, ctx] = makeCanvas(s);
    ctx.clearRect(0, 0, s, s);
    const cx = s / 2;
    const cy = s / 2;

    const grad = ctx.createRadialGradient(cx, cy, 4, cx, cy, s * 0.48);
    grad.addColorStop(0, 'rgba(255, 255, 240, 1)');
    grad.addColorStop(0.22, 'rgba(255, 210, 95, 0.95)');
    grad.addColorStop(0.55, 'rgba(255, 112, 20, 0.48)');
    grad.addColorStop(1, 'rgba(255, 60, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, s, s);

    // Sharp multi-lobed spikes
    ctx.save();
    ctx.translate(cx, cy);
    for (let i = 0; i < 6; i++) {
      ctx.rotate(Math.PI / 3 + (i % 2) * 0.14);
      const sg = ctx.createLinearGradient(0, 0, s * 0.48, 0);
      sg.addColorStop(0, 'rgba(255, 255, 230, 0.95)');
      sg.addColorStop(0.5, 'rgba(255, 175, 50, 0.65)');
      sg.addColorStop(1, 'rgba(255, 80, 0, 0)');
      ctx.fillStyle = sg;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(s * (0.38 + (i % 2) * 0.1), 0);
      ctx.lineTo(0, 14);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    const tex = track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const buildSmokeTex = () => {
    const s = 128;
    const [c, ctx] = makeCanvas(s);
    const g = ctx.createRadialGradient(s / 2, s / 2, 4, s / 2, s / 2, s / 2);
    g.addColorStop(0, 'rgba(215, 212, 204, 0.72)');
    g.addColorStop(0.5, 'rgba(170, 168, 160, 0.36)');
    g.addColorStop(1, 'rgba(140, 140, 136, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    const tex = track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const buildBulletHoleTex = () => {
    const s = 64;
    const [c, ctx] = makeCanvas(s);
    const g = ctx.createRadialGradient(32, 32, 3, 32, 32, 28);
    g.addColorStop(0, 'rgba(8, 8, 8, 0.96)');
    g.addColorStop(0.28, 'rgba(26, 24, 22, 0.85)');
    g.addColorStop(0.65, 'rgba(92, 88, 80, 0.35)');
    g.addColorStop(1, 'rgba(92, 88, 80, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    const tex = track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  const buildContactShadowTex = () => {
    const s = 128;
    const [c, ctx] = makeCanvas(s);
    const g = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
    g.addColorStop(0, 'rgba(10, 12, 14, 0.65)');
    g.addColorStop(0.55, 'rgba(10, 12, 14, 0.25)');
    g.addColorStop(1, 'rgba(10, 12, 14, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    return track(new THREE.CanvasTexture(c));
  };

  const buildSkyTex = () => {
    const w = 1024;
    const h = 512;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;

    // Deep cinematic golden-hour teal-and-orange sunset sky
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0.0, '#132236');
    grad.addColorStop(0.24, '#24415b');
    grad.addColorStop(0.41, '#4c6878');
    grad.addColorStop(0.48, '#b57b4a');
    grad.addColorStop(0.53, '#e09a58');
    grad.addColorStop(0.62, '#5c4b3a');
    grad.addColorStop(1.0, '#2a241f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Dramatic warm-lit low twilight clouds
    const rand = mulberry32(4242);
    for (let i = 0; i < 68; i++) {
      const cx = rand() * w;
      const cy = h * (0.14 + rand() * 0.32);
      const rw = 44 + rand() * 155;
      const rh = 6 + rand() * 16;
      const cg = ctx.createRadialGradient(cx, cy, 4, cx, cy, rw);
      const warm = cy > h * 0.33;
      cg.addColorStop(0, warm ? 'rgba(255, 192, 128, 0.24)' : 'rgba(130, 162, 188, 0.16)');
      cg.addColorStop(1, 'rgba(255, 190, 120, 0)');
      ctx.fillStyle = cg;
      ctx.beginPath();
      ctx.ellipse(cx, cy, rw, rh, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Low golden-hour sun glow
    const sx = w * 0.68;
    const sy = h * 0.43;
    const sg = ctx.createRadialGradient(sx, sy, 6, sx, sy, 160);
    sg.addColorStop(0, 'rgba(255, 240, 200, 0.98)');
    sg.addColorStop(0.16, 'rgba(255, 176, 86, 0.72)');
    sg.addColorStop(0.52, 'rgba(214, 112, 42, 0.2)');
    sg.addColorStop(1, 'rgba(180, 90, 32, 0)');
    ctx.fillStyle = sg;
    ctx.fillRect(0, 0, w, h);

    const tex = track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.mapping = THREE.EquirectangularReflectionMapping;
    return tex;
  };

  const makeRangeMarkerTex = (text: string): THREE.CanvasTexture => {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.clearRect(0, 0, 256, 128);
    ctx.fillStyle = 'rgba(232, 214, 152, 0.72)';
    ctx.fillRect(8, 12, 240, 10);
    ctx.font = '700 68px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 76);
    const tex = track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };

  // Underground damp reflective concrete floor (glossy puddles catch fluorescent & red beacon reflections!)
  const buildWetConcrete = () => {
    const s = texSize;
    const [cC, cCtx] = makeCanvas(s);
    const [rC, rCtx] = makeCanvas(s);
    const [ccC, ccCtx] = makeCanvas(s);
    const cImg = cCtx.createImageData(s, s);
    const rImg = rCtx.createImageData(s, s);
    const ccImg = ccCtx.createImageData(s, s);
    const h = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const n = fbmTileable(u, v, 8, 4, 809);
        const puddleRaw = fbmTileable(u, v, 4, 3, 911);
        const puddle = Math.max(0, Math.min(1, (puddleRaw - 0.46) * 5.2));
        const gridX = x % (s / 2) < 3 ? 1 : 0;
        const gridY = y % (s / 2) < 3 ? 1 : 0;
        const joint = gridX || gridY;
        const dampDark = 1 - puddle * 0.48;
        const oilSheen = puddle > 0.65 ? Math.sin(u * 18 + v * 12) * 3.5 : 0;
        const shade = (joint ? 0.38 : 0.72 + n * 0.34) * dampDark;
        const idx = (y * s + x) * 4;
        cImg.data[idx] = Math.min(255, Math.max(0, Math.round(50 * shade + oilSheen)));
        cImg.data[idx + 1] = Math.min(255, Math.max(0, Math.round(56 * shade + oilSheen * 0.5)));
        cImg.data[idx + 2] = Math.min(255, Math.max(0, Math.round(64 * shade - oilSheen * 0.4)));
        cImg.data[idx + 3] = 255;

        // Sharp puddle specular contrast: puddles ~0.07 glossy, dry slabs ~0.9 matte
        const rough = joint ? 240 : Math.round((0.9 - puddle * 0.82 + (n - 0.5) * 0.06) * 255);
        rImg.data[idx] = rImg.data[idx + 1] = rImg.data[idx + 2] = Math.max(18, Math.min(250, rough));
        rImg.data[idx + 3] = 255;

        // Clearcoat map isolates shiny standing water film on puddles only
        const ccVal = joint ? 0 : Math.round(puddle * 255);
        ccImg.data[idx] = ccImg.data[idx + 1] = ccImg.data[idx + 2] = ccVal;
        ccImg.data[idx + 3] = 255;

        h[y * s + x] = joint ? 0.08 : (1 - puddle) * (0.58 + n * 0.34) + puddle * 0.49;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    rCtx.putImageData(rImg, 0, 0);
    ccCtx.putImageData(ccImg, 0, 0);
    const map = track(finalizeTexture(cC, true, maxAniso, 12, 16));
    const roughnessMap = track(finalizeTexture(rC, false, maxAniso, 12, 16));
    const clearcoatMap = track(finalizeTexture(ccC, false, maxAniso, 12, 16));
    const normalMap = track(heightToNormalTexture(h, s, 2.3, maxAniso, 12, 16));
    return trackMat(
      new THREE.MeshPhysicalMaterial({
        map,
        roughnessMap,
        clearcoat: isSoftwareGl ? 0.45 : 0.9,
        clearcoatMap,
        clearcoatRoughness: 0.08,
        normalMap,
        normalScale: new THREE.Vector2(0.85, 0.85),
        roughness: 1.0,
        metalness: 0.14,
      })
    );
  };

  // Underground poured concrete bulkhead wall with seepage streaks & military hazard band
  const buildBunkerWall = () => {
    const s = texSize;
    const [cC, cCtx] = makeCanvas(s);
    const cImg = cCtx.createImageData(s, s);
    const h = new Float32Array(s * s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const n = fbmTileable(u, v, 8, 4, 1201);
        const drip = fbmTileable(u * 4, v * 0.4, 8, 3, 1207);
        const bottomGrime = Math.pow(v, 2.4) * 0.45;
        const seam = x % (s / 4) < 2 || y % (s / 4) < 2 ? 0.65 : 1.0;
        const shade = (0.72 + n * 0.25 - drip * 0.18 - bottomGrime) * seam;
        const idx = (y * s + x) * 4;
        cImg.data[idx] = Math.min(255, Math.max(0, 74 * shade));
        cImg.data[idx + 1] = Math.min(255, Math.max(0, 80 * shade));
        cImg.data[idx + 2] = Math.min(255, Math.max(0, 84 * shade));
        cImg.data[idx + 3] = 255;
        h[y * s + x] = seam * (0.62 + n * 0.24 - drip * 0.08);
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    // Low yellow/black weathered industrial hazard dado stripe
    const sy = Math.round(s * 0.72);
    const sh = Math.round(s * 0.055);
    cCtx.fillStyle = 'rgba(186, 134, 34, 0.58)';
    cCtx.fillRect(0, sy, s, sh);
    cCtx.fillStyle = 'rgba(18, 22, 26, 0.65)';
    for (let x = -s; x < s * 2; x += Math.round(s * 0.09)) {
      cCtx.beginPath();
      cCtx.moveTo(x, sy + sh);
      cCtx.lineTo(x + sh * 0.6, sy);
      cCtx.lineTo(x + sh * 1.1, sy);
      cCtx.lineTo(x + sh * 0.5, sy + sh);
      cCtx.closePath();
      cCtx.fill();
    }
    const map = track(finalizeTexture(cC, true, maxAniso, 3, 1));
    const normalMap = track(heightToNormalTexture(h, s, 2.2, maxAniso, 3, 1));
    return trackMat(new THREE.MeshStandardMaterial({ map, normalMap, roughness: 0.88, metalness: 0.08 }));
  };

  // Reinforced armored military blast door
  const buildBlastDoor = () => {
    const s = texSize;
    const [cC, cCtx] = makeCanvas(s);
    cCtx.fillStyle = '#2d3339';
    cCtx.fillRect(0, 0, s, s);
    cCtx.strokeStyle = '#1b2024';
    cCtx.lineWidth = s * 0.04;
    cCtx.strokeRect(s * 0.04, s * 0.04, s * 0.92, s * 0.92);
    cCtx.fillStyle = '#3c434a';
    cCtx.fillRect(s * 0.12, s * 0.14, s * 0.76, s * 0.28);
    cCtx.fillRect(s * 0.12, s * 0.52, s * 0.76, s * 0.34);
    // Hazard diagonal stripe bottom
    const sy = s * 0.82;
    cCtx.fillStyle = 'rgba(217, 152, 30, 0.78)';
    cCtx.fillRect(s * 0.06, sy, s * 0.88, s * 0.1);
    cCtx.fillStyle = 'rgba(20, 22, 24, 0.8)';
    for (let x = 0; x < s; x += s * 0.12) {
      cCtx.beginPath();
      cCtx.moveTo(x, sy + s * 0.1);
      cCtx.lineTo(x + s * 0.06, sy);
      cCtx.lineTo(x + s * 0.11, sy);
      cCtx.lineTo(x + s * 0.05, sy + s * 0.1);
      cCtx.closePath();
      cCtx.fill();
    }
    cCtx.fillStyle = 'rgba(220, 228, 234, 0.65)';
    cCtx.font = `700 ${Math.round(s * 0.1)}px monospace`;
    cCtx.textAlign = 'center';
    cCtx.fillText('SECTOR 03', s * 0.5, s * 0.31);
    const map = track(finalizeTexture(cC, true, maxAniso, 1, 1));
    return trackMat(new THREE.MeshStandardMaterial({ map, roughness: 0.44, metalness: 0.78 }));
  };

  // Soft vertical-fade texture for cinematic volumetric skylight beams
  const buildLightShaftTex = () => {
    const w = 128;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;
    const vGrad = ctx.createLinearGradient(0, 0, 0, h);
    vGrad.addColorStop(0.0, 'rgba(255, 224, 178, 0.0)');
    vGrad.addColorStop(0.14, 'rgba(255, 214, 156, 0.72)');
    vGrad.addColorStop(0.55, 'rgba(255, 198, 134, 0.34)');
    vGrad.addColorStop(1.0, 'rgba(255, 190, 120, 0.0)');
    ctx.fillStyle = vGrad;
    ctx.fillRect(0, 0, w, h);

    // Subtle vertical light streaks for dusty grating ray breakup
    const rand = mulberry32(7731);
    for (let i = 0; i < 18; i++) {
      const x = rand() * w;
      const rw = 4 + rand() * 14;
      ctx.fillStyle = `rgba(255, 240, 210, ${0.06 + rand() * 0.14})`;
      ctx.fillRect(x, 0, rw, h);
    }

    const tex = track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    return tex;
  };

  // Soft circular bokeh dot for floating volumetric dust motes
  const buildDustTex = () => {
    const s = 64;
    const [c, ctx] = makeCanvas(s);
    const g = ctx.createRadialGradient(32, 32, 2, 32, 32, 30);
    g.addColorStop(0, 'rgba(255, 244, 224, 0.95)');
    g.addColorStop(0.45, 'rgba(220, 232, 245, 0.42)');
    g.addColorStop(1, 'rgba(180, 200, 220, 0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, s, s);
    const tex = track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  };

  // Weathered industrial pipe with grime bands
  const buildPipeIndustrial = () => {
    const s = 256;
    const [cC, cCtx] = makeCanvas(s);
    const cImg = cCtx.createImageData(s, s);
    for (let y = 0; y < s; y++) {
      for (let x = 0; x < s; x++) {
        const u = x / s;
        const v = y / s;
        const grime = fbmTileable(u, v, 6, 3, 619);
        const rust = Math.max(0, grime - 0.56) * 2.2;
        const r = 68 * (1 - rust) + 124 * rust;
        const g = 76 * (1 - rust) + 64 * rust;
        const b = 82 * (1 - rust) + 38 * rust;
        const idx = (y * s + x) * 4;
        cImg.data[idx] = Math.min(255, r);
        cImg.data[idx + 1] = Math.min(255, g);
        cImg.data[idx + 2] = Math.min(255, b);
        cImg.data[idx + 3] = 255;
      }
    }
    cCtx.putImageData(cImg, 0, 0);
    const map = track(finalizeTexture(cC, true, maxAniso, 3, 1));
    return trackMat(new THREE.MeshStandardMaterial({ map, roughness: 0.46, metalness: 0.72 }));
  };

  // Weathered military bunker warning sign generator
  const makeWarningSignTex = (title: string, subtitle: string, accent: string): THREE.CanvasTexture => {
    const w = 512;
    const h = 256;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    const ctx = c.getContext('2d')!;

    ctx.fillStyle = '#1d2329';
    ctx.fillRect(0, 0, w, h);

    // Subtle grime scuffs
    const rand = mulberry32(title.length * 131 + 17);
    for (let i = 0; i < 45; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(0,0,0,0.22)' : 'rgba(130,96,60,0.14)';
      ctx.fillRect(rand() * w, rand() * h, 14 + rand() * 54, 4 + rand() * 14);
    }

    // Accent hazard header bar
    ctx.fillStyle = accent;
    ctx.fillRect(14, 14, w - 28, 54);
    ctx.fillStyle = 'rgba(14,18,22,0.88)';
    for (let x = -20; x < w; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 68);
      ctx.lineTo(x + 22, 14);
      ctx.lineTo(x + 36, 14);
      ctx.lineTo(x + 14, 68);
      ctx.closePath();
      ctx.fill();
    }

    // Inner metal border
    ctx.strokeStyle = 'rgba(220,226,232,0.35)';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, w - 28, h - 28);

    // Crisp stencil lettering
    ctx.fillStyle = '#e5ebf0';
    ctx.font = '700 58px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(title, w * 0.5, 134);

    ctx.fillStyle = accent;
    ctx.font = '600 26px "JetBrains Mono", monospace';
    ctx.fillText(subtitle, w * 0.5, 198);

    // Corner rivet bolts
    ctx.fillStyle = '#6c7782';
    for (const [rx, ry] of [
      [28, 28],
      [w - 28, 28],
      [28, h - 28],
      [w - 28, h - 28],
    ]) {
      ctx.beginPath();
      ctx.arc(rx, ry, 6, 0, Math.PI * 2);
      ctx.fill();
    }

    const tex = track(new THREE.CanvasTexture(c));
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = maxAniso;
    return tex;
  };

  return {
    asphalt: buildAsphalt(),
    desertGround: buildDesertGround(),
    concrete: buildConcrete(false),
    barrier: buildConcrete(true),
    wetConcrete: buildWetConcrete(),
    bunkerWall: buildBunkerWall(),
    blastDoor: buildBlastDoor(),
    pipeIndustrial: buildPipeIndustrial(),
    cableDark: trackMat(new THREE.MeshStandardMaterial({ color: 0x161a1f, roughness: 0.78, metalness: 0.25 })),
    containerOlive: buildContainer([48, 56, 40], 'USAR 482190', 401),
    containerRust: buildContainer([92, 46, 34], 'KILN 709142', 402),
    woodCrate: buildWoodCrate(),
    sandbag: buildSandbag(),
    steelDark: trackMat(new THREE.MeshStandardMaterial({ color: 0x30363b, roughness: 0.42, metalness: 0.85 })),
    steelGalv: trackMat(new THREE.MeshStandardMaterial({ color: 0x8d959b, roughness: 0.36, metalness: 0.88 })),
    gunMetal: buildGunMetal(42, 0.32, 0.9),
    gunBolt: buildGunMetal(168, 0.2, 0.96),
    gunCamo: buildGunCamo(),
    gunPolymer: trackMat(new THREE.MeshStandardMaterial({ color: 0x24272a, roughness: 0.74, metalness: 0.08 })),
    gunBrass: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0xd9a846,
        metalness: 0.95,
        roughness: 0.24,
        clearcoat: 0.25,
      })
    ),
    opticGlass: trackMat(
      new THREE.MeshPhysicalMaterial({
        color: 0x90d4ff,
        metalness: 0.1,
        roughness: 0.06,
        transparent: true,
        opacity: isSoftwareGl ? 0.28 : 0.24,
        depthWrite: false,
        clearcoat: 1.0,
      })
    ),
    drumRed: buildDrum('#8f3026', '#d6d0be', 601),
    drumOlive: buildDrum('#4f5a3e', '#d6a536', 602),
    drumHazard: buildDrum('#3c4044', '#c9972c', 603),
    targetPaper: buildTargetPaper(),
    targetArmor: trackMat(new THREE.MeshStandardMaterial({ color: 0x2c3238, roughness: 0.52, metalness: 0.55 })),
    targetHead: trackMat(new THREE.MeshStandardMaterial({ color: 0x3a4036, roughness: 0.58, metalness: 0.35 })),
    coneOrange: trackMat(new THREE.MeshStandardMaterial({ color: 0xd95820, roughness: 0.55, metalness: 0.02 })),
    muzzleFlashTex: buildMuzzleFlashTex(),
    smokeTex: buildSmokeTex(),
    bulletHoleTex: buildBulletHoleTex(),
    contactShadowTex: buildContactShadowTex(),
    skyTex: buildSkyTex(),
    lightShaftTex: buildLightShaftTex(),
    dustTex: buildDustTex(),
    makeWarningSignTex,
    makeRangeMarkerTex,
    dispose: () => {
      textures.forEach((t) => t.dispose());
      materials.forEach((m) => m.dispose());
    },
  };
}
