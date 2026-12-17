import * as THREE from 'three';
import { SoilTypeId } from '../types/classroom';

export interface SoilTextureSet {
  topsoilMap: THREE.CanvasTexture;
  loamMap: THREE.CanvasTexture;
  subsoilMap: THREE.CanvasTexture;
  bedrockMap: THREE.CanvasTexture;
  bumpMap: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
  rulerLabelMap: THREE.CanvasTexture;
  horizonPlaqueMaps: {
    topsoil: THREE.CanvasTexture;
    loam: THREE.CanvasTexture;
    subsoil: THREE.CanvasTexture;
    bedrock: THREE.CanvasTexture;
  };
  disposables: Array<{ dispose: () => void }>;
}

function mulberry32(seedInit: number) {
  let a = seedInit >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildHorizonTexture(
  kind: 'topsoil' | 'loam' | 'subsoil' | 'bedrock',
  soilType: SoilTypeId,
  anisotropy: number,
): THREE.CanvasTexture {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(
    kind.charCodeAt(0) * 911 + soilType.charCodeAt(0) * 131,
  );

  // Calibrated pedological palettes per soil texture class & horizon
  const palettes: Record<
    SoilTypeId,
    Record<'topsoil' | 'loam' | 'subsoil', { base: string; a: string; b: string; pore: string }>
  > = {
    'sandy-loam': {
      topsoil: { base: '#5a4332', a: '#7c5d43', b: '#3d2c20', pore: '#231811' },
      loam: { base: '#8a6948', a: '#b08b64', b: '#694d33', pore: '#3a2a1c' },
      subsoil: { base: '#9e8061', a: '#bfa17f', b: '#785f47', pore: '#4d3b2b' },
    },
    'silty-loam': {
      topsoil: { base: '#362419', a: '#4f3728', b: '#22150d', pore: '#120b07' },
      loam: { base: '#623d28', a: '#7f5238', b: '#472a1b', pore: '#29170f' },
      subsoil: { base: '#57483c', a: '#705e4e', b: '#3e332a', pore: '#261f19' },
    },
    'clay-loam': {
      topsoil: { base: '#3d2c22', a: '#543c2e', b: '#271b14', pore: '#170f0b' },
      loam: { base: '#6d3e29', a: '#874f36', b: '#4f2b1c', pore: '#311a10' },
      subsoil: { base: '#5d4338', a: '#755649', b: '#463128', pore: '#2a1d17' },
    },
  };

  if (kind === 'bedrock') {
    ctx.fillStyle = '#313734';
    ctx.fillRect(0, 0, w, h);
    // Stratified fractured parent material (saprolite / fractured basalt)
    for (let y = 0; y < h; y += 14) {
      ctx.fillStyle = y % 28 === 0 ? 'rgba(72, 82, 77, 0.45)' : 'rgba(28, 33, 31, 0.45)';
      ctx.fillRect(0, y, w, 6 + rand() * 5);
    }
    ctx.strokeStyle = 'rgba(15, 20, 18, 0.72)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 34; i++) {
      const sx = rand() * w;
      const sy = rand() * h;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + (rand() - 0.5) * 90, sy + (rand() - 0.3) * 45);
      ctx.stroke();
    }
    for (let i = 0; i < 380; i++) {
      ctx.fillStyle = rand() > 0.5 ? 'rgba(140,155,148,0.22)' : 'rgba(20,24,22,0.3)';
      ctx.fillRect(rand() * w, rand() * h, 2 + rand() * 4, 2 + rand() * 3);
    }
  } else {
    const pal = palettes[soilType][kind];
    ctx.fillStyle = pal.base;
    ctx.fillRect(0, 0, w, h);

    // Subtle sedimentary stratification bands
    for (let y = 0; y < h; y += 8) {
      ctx.fillStyle = rand() > 0.5 ? pal.a : pal.b;
      ctx.globalAlpha = 0.08 + rand() * 0.1;
      ctx.fillRect(0, y, w, 3 + rand() * 6);
    }
    ctx.globalAlpha = 1;

    // Clay prismatic vertical cracks vs Sandy quartz grains vs Silty crumb peds
    if (soilType === 'clay-loam' && kind !== 'topsoil') {
      ctx.strokeStyle = pal.pore;
      ctx.lineWidth = 1.6;
      ctx.globalAlpha = 0.38;
      for (let x = 18; x < w; x += 34 + rand() * 24) {
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x + (rand() - 0.5) * 14, h * 0.5);
        ctx.lineTo(x + (rand() - 0.5) * 18, h);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    const grainCount = soilType === 'sandy-loam' ? 2200 : soilType === 'silty-loam' ? 1600 : 1200;
    for (let i = 0; i < grainCount; i++) {
      const x = rand() * w;
      const y = rand() * h;
      const r =
        soilType === 'sandy-loam'
          ? 1.1 + rand() * 3.1
          : soilType === 'silty-loam'
            ? 0.9 + rand() * 2.4
            : 0.7 + rand() * 1.9;
      const roll = rand();
      ctx.fillStyle = roll > 0.72 ? pal.pore : roll > 0.36 ? pal.a : pal.b;
      ctx.globalAlpha = roll > 0.72 ? 0.34 : 0.22 + rand() * 0.28;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }

    // Quartz / mineral flecks (strongest in sandy & subsoil)
    if (soilType === 'sandy-loam' || kind === 'subsoil') {
      const flecks = soilType === 'sandy-loam' ? 320 : 140;
      for (let i = 0; i < flecks; i++) {
        ctx.fillStyle = 'rgba(235, 224, 200, 0.36)';
        ctx.beginPath();
        ctx.arc(rand() * w, rand() * h, 0.7 + rand() * 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Organic root-channel striations & humus inclusions in Topsoil
    if (kind === 'topsoil') {
      ctx.strokeStyle = 'rgba(24, 16, 10, 0.45)';
      ctx.lineWidth = 1.4;
      for (let i = 0; i < 42; i++) {
        const rx = rand() * w;
        const ry = rand() * h;
        ctx.beginPath();
        ctx.moveTo(rx, ry);
        ctx.quadraticCurveTo(
          rx + (rand() - 0.5) * 18,
          ry + 12,
          rx + (rand() - 0.5) * 24,
          ry + 24,
        );
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  tex.anisotropy = anisotropy;
  return tex;
}

function buildSoilBumpMap(anisotropy: number): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(4242);

  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1800; i++) {
    const v = Math.floor(40 + rand() * 185);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, 0.8 + rand() * 3.0, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(c);
  // Linear space for bump/height data
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 1.5);
  tex.anisotropy = anisotropy;
  return tex;
}

function buildSoilPbrMaps(
  soilType: SoilTypeId,
  anisotropy: number,
): { normalMap: THREE.DataTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const rand = mulberry32(6101 + soilType.charCodeAt(0) * 19);

  ctx.fillStyle = soilType === 'clay-loam' ? '#bababa' : '#dcdcdc';
  ctx.fillRect(0, 0, size, size);

  const count = soilType === 'sandy-loam' ? 2400 : soilType === 'silty-loam' ? 1800 : 1200;
  for (let i = 0; i < count; i++) {
    const v = Math.floor(110 + rand() * 135);
    const r = soilType === 'sandy-loam' ? 1.1 + rand() * 2.8 : 0.8 + rand() * 2.2;
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Clay desiccation micro-cracks in roughness & normal relief
  if (soilType === 'clay-loam') {
    ctx.strokeStyle = '#383838';
    ctx.lineWidth = 2;
    for (let x = 16; x < size; x += 36) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + (rand() - 0.5) * 16, size * 0.5);
      ctx.lineTo(x + (rand() - 0.5) * 20, size);
      ctx.stroke();
    }
  }

  const img = ctx.getImageData(0, 0, size, size).data;
  const rgba = new Uint8Array(size * size * 4);
  const strength = soilType === 'sandy-loam' ? 2.6 : soilType === 'silty-loam' ? 2.0 : 1.7;
  for (let y = 0; y < size; y++) {
    const yp = (y - 1 + size) % size;
    const yn = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xp = (x - 1 + size) % size;
      const xn = (x + 1) % size;
      const hL = img[(y * size + xp) * 4] / 255;
      const hR = img[(y * size + xn) * 4] / 255;
      const hD = img[(yp * size + x) * 4] / 255;
      const hU = img[(yn * size + x) * 4] / 255;
      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1);
      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      rgba[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      rgba[idx + 2] = Math.round((invLen * 0.5 + 0.5) * 255);
      rgba[idx + 3] = 255;
    }
  }

  const normalMap = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  normalMap.wrapS = THREE.RepeatWrapping;
  normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.repeat.set(4, 1.5);
  normalMap.anisotropy = anisotropy;
  normalMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(c);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(4, 1.5);
  roughnessMap.anisotropy = anisotropy;

  return { normalMap, roughnessMap };
}

function buildDepthRulerTexture(anisotropy: number): THREE.CanvasTexture {
  const w = 160;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#111815';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = '#33443a';
  ctx.lineWidth = 3;
  ctx.strokeRect(1.5, 1.5, w - 3, h - 3);

  const marks = ['0 cm', '15 cm', '30 cm', '45 cm', '60 cm'];
  ctx.font = 'bold 26px "Source Code Pro", monospace';
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'right';

  marks.forEach((label, idx) => {
    const y = 26 + (idx / 4) * (h - 52);
    ctx.strokeStyle = '#5eead4';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w - 28, y);
    ctx.lineTo(w - 4, y);
    ctx.stroke();

    ctx.fillStyle = idx === 2 ? '#5eead4' : '#d1fae5';
    ctx.fillText(label, w - 36, y);
  });

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function buildHorizonPlaqueTexture(
  code: string,
  title: string,
  depthText: string,
  accentHex: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const w = 320;
  const h = 88;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#111815';
  ctx.fillRect(0, 0, w, h);

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 3;
  ctx.strokeRect(2, 2, w - 4, h - 4);

  ctx.fillStyle = accentHex;
  ctx.fillRect(2, 2, 10, h - 4);

  ctx.fillStyle = accentHex;
  ctx.font = 'bold 22px "Source Code Pro", monospace';
  ctx.fillText(code, 22, 30);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 18px "Source Code Pro", monospace';
  ctx.textAlign = 'right';
  ctx.fillText(depthText, w - 16, 30);

  ctx.textAlign = 'left';
  ctx.fillStyle = '#ecfdf5';
  ctx.font = 'bold 24px "Commissioner", sans-serif';
  ctx.fillText(title, 22, 65);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export function createSoilTexturesForType(
  soilType: SoilTypeId,
  anisotropy: number,
): SoilTextureSet {
  const topsoilMap = buildHorizonTexture('topsoil', soilType, anisotropy);
  const loamMap = buildHorizonTexture('loam', soilType, anisotropy);
  const subsoilMap = buildHorizonTexture('subsoil', soilType, anisotropy);
  const bedrockMap = buildHorizonTexture('bedrock', soilType, anisotropy);
  const bumpMap = buildSoilBumpMap(anisotropy);
  const { normalMap, roughnessMap } = buildSoilPbrMaps(soilType, anisotropy);
  const rulerLabelMap = buildDepthRulerTexture(anisotropy);

  const metaBySoil: Record<
    SoilTypeId,
    { top: string; loam: string; sub: string; rock: string }
  > = {
    'sandy-loam': {
      top: '0–13 cm · 68% Sand',
      loam: '13–34 cm · Ksat 4.2 cm/h',
      sub: '34–60 cm · Fast Drain',
      rock: '60+ cm · 1.48 g/cm³',
    },
    'silty-loam': {
      top: '0–16 cm · 54% Silt',
      loam: '16–39 cm · Ksat 1.6 cm/h',
      sub: '39–60 cm · Balanced',
      rock: '60+ cm · 1.32 g/cm³',
    },
    'clay-loam': {
      top: '0–13 cm · 38% Clay',
      loam: '13–31 cm · Ksat 0.45',
      sub: '31–60 cm · Perched Zone',
      rock: '60+ cm · 1.26 g/cm³',
    },
  };
  const meta = metaBySoil[soilType];

  const horizonPlaqueMaps = {
    topsoil: buildHorizonPlaqueTexture('O/Ap', 'Topsoil & Humus', meta.top, '#5eead4', anisotropy),
    loam: buildHorizonPlaqueTexture('B1', 'Active Root Zone', meta.loam, '#38bdf8', anisotropy),
    subsoil: buildHorizonPlaqueTexture('B2', 'Subsoil & Drain', meta.sub, '#fb923c', anisotropy),
    bedrock: buildHorizonPlaqueTexture('C/R', 'Parent Rock & Tile', meta.rock, '#94a3b8', anisotropy),
  };

  return {
    topsoilMap,
    loamMap,
    subsoilMap,
    bedrockMap,
    bumpMap,
    normalMap,
    roughnessMap,
    rulerLabelMap,
    horizonPlaqueMaps,
    disposables: [
      topsoilMap,
      loamMap,
      subsoilMap,
      bedrockMap,
      bumpMap,
      normalMap,
      roughnessMap,
      rulerLabelMap,
      horizonPlaqueMaps.topsoil,
      horizonPlaqueMaps.loam,
      horizonPlaqueMaps.subsoil,
      horizonPlaqueMaps.bedrock,
    ],
  };
}

/**
 * Generates realistic 3D subsurface mineral clasts (pebbles/aggregates) embedded along the
 * cutaway cross-section faces and inside the subsoil horizon using a single InstancedMesh.
 */
export function buildSoilClastsInstancedMesh(
  slabW: number,
  slabD: number,
): {
  mesh: THREE.InstancedMesh;
  baseCoords: Array<{ x: number; normY: number; z: number; sx: number; sy: number; sz: number; rot: number }>;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
} {
  const geo = new THREE.DodecahedronGeometry(0.026, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.08,
  });

  const count = 160;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;

  const rand = mulberry32(8088);
  const baseCoords: Array<{
    x: number;
    normY: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rot: number;
  }> = [];

  const dummy = new THREE.Object3D();
  const color = new THREE.Color();

  for (let i = 0; i < count; i++) {
    // Concentrate clasts near the front/side cutaway walls and deeper horizons
    const onFront = i % 3 !== 0;
    const x = onFront
      ? (rand() - 0.5) * (slabW - 0.12)
      : (rand() > 0.5 ? 1 : -1) * (slabW * 0.5 - 0.025);
    const z = onFront
      ? (rand() > 0.5 ? 1 : -1) * (slabD * 0.5 - 0.025)
      : (rand() - 0.5) * (slabD - 0.12);
    // normY in [0.12, 0.96] below ground surface
    const normY = 0.12 + Math.pow(rand(), 0.72) * 0.84;
    const sBase = 0.55 + rand() * 0.95;
    const sx = sBase * (0.85 + rand() * 0.45);
    const sy = sBase * (0.65 + rand() * 0.35);
    const sz = sBase * (0.85 + rand() * 0.45);
    const rot = rand() * Math.PI * 2;

    baseCoords.push({ x, normY, z, sx, sy, sz, rot });

    dummy.position.set(x, -normY * 0.5, z);
    dummy.rotation.set(rot, rot * 0.7, rot * 0.4);
    dummy.scale.set(sx, sy, sz);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);

    // Humus-dark clasts near top, mineral quartz/basalt gravel deeper
    if (normY < 0.32) {
      color.setHSL(0.08, 0.25, 0.22 + rand() * 0.1);
    } else if (normY < 0.65) {
      color.setHSL(0.09, 0.22, 0.34 + rand() * 0.14);
    } else {
      color.setHSL(0.1, 0.08, 0.42 + rand() * 0.18);
    }
    mesh.setColorAt(i, color);
  }

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();

  return { mesh, baseCoords, geometry: geo, material: mat };
}

/**
 * Generates 3D tapered branching root systems (primary taproot + secondary & tertiary lateral roots)
 * packed into a single InstancedMesh for realistic below-ground architecture at 60 FPS.
 */
export function buildBotanicalRootsInstanced(
  bedXs: readonly number[],
  plantZs: readonly number[],
): {
  mesh: THREE.InstancedMesh;
  geometry: THREE.BufferGeometry;
  material: THREE.MeshStandardMaterial;
} {
  // Tapered cylinder pivoted at top (y=0 down to y=-1)
  const geo = new THREE.CylinderGeometry(0.004, 0.011, 1.0, 6);
  // Flip so thicker crown is at y=0, fine tip at y=-1
  geo.rotateX(Math.PI);
  geo.translate(0, -0.5, 0);

  const mat = new THREE.MeshStandardMaterial({
    color: 0xd9f2e6,
    emissive: 0x134e4a,
    emissiveIntensity: 0.2,
    roughness: 0.62,
    metalness: 0.04,
  });

  // Per plant: 1 main taproot + 6 lateral branches + 6 fine rootlets = 13 segments * 24 plants = 312
  const segmentsPerPlant = 13;
  const count = bedXs.length * plantZs.length * segmentsPerPlant;
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  mesh.frustumCulled = false;

  const dummy = new THREE.Object3D();
  const up = new THREE.Vector3(0, -1, 0);
  const dir = new THREE.Vector3();
  const start = new THREE.Vector3();
  const end = new THREE.Vector3();
  const color = new THREE.Color();

  let idx = 0;
  bedXs.forEach((bx, rIdx) => {
    plantZs.forEach((pz, cIdx) => {
      const rand = mulberry32(101 + rIdx * 37 + cIdx * 13);

      // 1. Central vertical taproot (down to -0.44 normalized depth)
      start.set(bx, 0.01, pz);
      end.set(bx + (rand() - 0.5) * 0.02, -0.42, pz + (rand() - 0.5) * 0.02);
      dir.copy(end).sub(start);
      const tapLen = dir.length();
      dummy.position.copy(start);
      dummy.quaternion.setFromUnitVectors(up, dir.normalize());
      dummy.scale.set(1.3, tapLen, 1.3);
      dummy.updateMatrix();
      mesh.setMatrixAt(idx, dummy.matrix);
      mesh.setColorAt(idx, color.setHex(0xe2f5ea));
      idx++;

      // 2. 6 primary lateral roots radiating across topsoil & root zone
      for (let b = 0; b < 6; b++) {
        const depthStart = -0.04 - b * 0.052;
        const angle = (b / 6) * Math.PI * 2 + rIdx * 0.8 + cIdx * 0.5;
        const reach = 0.1 + (b % 2) * 0.06 + rand() * 0.04;
        const drop = 0.08 + rand() * 0.07;

        start.set(bx, depthStart, pz);
        end.set(
          bx + Math.cos(angle) * reach,
          depthStart - drop,
          pz + Math.sin(angle) * reach,
        );
        dir.copy(end).sub(start);
        const len = dir.length();
        dummy.position.copy(start);
        dummy.quaternion.setFromUnitVectors(up, dir.normalize());
        dummy.scale.set(0.75, len, 0.75);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        mesh.setColorAt(idx, color.setHex(0x99f6e4));
        idx++;

        // 3. Tertiary capillary sinker from lateral tip
        const subEndX = end.x + Math.cos(angle + 0.35) * 0.055;
        const subEndZ = end.z + Math.sin(angle + 0.35) * 0.055;
        const subEndY = Math.max(-0.46, end.y - (0.08 + rand() * 0.07));
        start.copy(end);
        end.set(subEndX, subEndY, subEndZ);
        dir.copy(end).sub(start);
        const subLen = dir.length();
        dummy.position.copy(start);
        dummy.quaternion.setFromUnitVectors(up, dir.normalize());
        dummy.scale.set(0.45, subLen, 0.45);
        dummy.updateMatrix();
        mesh.setMatrixAt(idx, dummy.matrix);
        mesh.setColorAt(idx, color.setHex(0x5eead4));
        idx++;
      }
    });
  });

  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.computeBoundingSphere();

  return { mesh, geometry: geo, material: mat };
}
