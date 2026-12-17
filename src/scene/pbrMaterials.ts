import * as THREE from 'three';

export interface PbrTextureBundle {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
}

function seededRand(seedInit: number) {
  let a = seedInit >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Converts a scalar height buffer (0..255 grayscale) into a Tangent-Space RGB normal map DataTexture.
 */
function buildNormalMapFromHeight(
  heightData: Float32Array,
  size: number,
  strength: number,
  repeatX: number,
  repeatY: number,
  anisotropy: number,
): THREE.DataTexture {
  const rgba = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    const yPrev = (y - 1 + size) % size;
    const yNext = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xPrev = (x - 1 + size) % size;
      const xNext = (x + 1) % size;

      const hL = heightData[y * size + xPrev];
      const hR = heightData[y * size + xNext];
      const hD = heightData[yPrev * size + x];
      const hU = heightData[yNext * size + x];

      const dx = (hL - hR) * strength;
      const dy = (hD - hU) * strength;
      const dz = 1.0;
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * size + x) * 4;
      rgba[idx] = Math.round((dx * invLen * 0.5 + 0.5) * 255);
      rgba[idx + 1] = Math.round((dy * invLen * 0.5 + 0.5) * 255);
      rgba[idx + 2] = Math.round((dz * invLen * 0.5 + 0.5) * 255);
      rgba[idx + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(rgba, size, size, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Generates hot-dip galvanized steel zinc-spangle albedo, normal, and roughness maps.
 */
export function createGalvanizedSteelMaps(
  anisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): PbrTextureBundle {
  const size = 256;
  const rand = seededRand(4411);

  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d')!;

  aCtx.fillStyle = '#adb7c2';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#5c5c5c';
  rCtx.fillRect(0, 0, size, size);

  const height = new Float32Array(size * size);

  // Crystallized zinc spangle polygons + light oxidation variation
  for (let i = 0; i < 420; i++) {
    const cx = rand() * size;
    const cy = rand() * size;
    const rad = 5 + rand() * 14;
    const shade = 152 + Math.floor(rand() * 58);
    const roughV = 62 + Math.floor(rand() * 76);

    aCtx.fillStyle = `rgb(${shade}, ${shade + 4}, ${shade + 9})`;
    aCtx.globalAlpha = 0.42;
    rCtx.fillStyle = `rgb(${roughV}, ${roughV}, ${roughV})`;
    rCtx.globalAlpha = 0.48;

    const sides = 5 + Math.floor(rand() * 3);
    const rot = rand() * Math.PI * 2;
    for (const ctx of [aCtx, rCtx]) {
      ctx.beginPath();
      for (let s = 0; s < sides; s++) {
        const ang = rot + (s / sides) * Math.PI * 2;
        const rMod = rad * (0.7 + rand() * 0.45);
        const px = cx + Math.cos(ang) * rMod;
        const py = cy + Math.sin(ang) * rMod;
        if (s === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
    }
  }
  aCtx.globalAlpha = 1;
  rCtx.globalAlpha = 1;

  // Fine extruded pipe draw-lines
  aCtx.strokeStyle = 'rgba(235, 242, 248, 0.14)';
  aCtx.lineWidth = 1;
  for (let y = 0; y < size; y += 6) {
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(size, y);
    aCtx.stroke();
  }

  const img = aCtx.getImageData(0, 0, size, size).data;
  for (let i = 0; i < size * size; i++) {
    height[i] = img[i * 4] / 255;
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 4);
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 4);
  roughnessMap.anisotropy = anisotropy;

  const normalMap = buildNormalMapFromHeight(height, size, 1.35, 2, 4, anisotropy);

  disposables.push(map, roughnessMap, normalMap);
  return { map, normalMap, roughnessMap };
}

/**
 * Generates brushed commercial concrete walkway / apron maps with subtle trowel grain & expansion seams.
 */
export function createConcreteMaps(
  anisotropy: number,
  repeatX: number,
  repeatY: number,
  disposables: Array<{ dispose: () => void }>,
): PbrTextureBundle {
  const size = 256;
  const rand = seededRand(7723);

  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d')!;

  aCtx.fillStyle = '#606863';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#cfcfcf';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 1900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.7 + rand() * 2.5;
    const v = 78 + Math.floor(rand() * 52);
    aCtx.fillStyle = `rgba(${v}, ${v + 3}, ${v + 1}, 0.28)`;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();

    const rv = 175 + Math.floor(rand() * 70);
    rCtx.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.25)`;
    rCtx.fillRect(x, y, r * 1.4, r * 1.4);
  }

  // Expansion control joint line
  aCtx.strokeStyle = 'rgba(28, 34, 31, 0.55)';
  aCtx.lineWidth = 3;
  aCtx.strokeRect(1.5, 1.5, size - 3, size - 3);

  const img = aCtx.getImageData(0, 0, size, size).data;
  const height = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    height[i] = img[i * 4] / 255;
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(repeatX, repeatY);
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(repeatX, repeatY);
  roughnessMap.anisotropy = anisotropy;

  const normalMap = buildNormalMapFromHeight(height, size, 1.9, repeatX, repeatY, anisotropy);
  disposables.push(map, roughnessMap, normalMap);
  return { map, normalMap, roughnessMap };
}

/**
 * Generates tensioned double-layer UV polyethylene glazing normal & subtle specular variation map.
 */
export function createPolyfilmNormalMap(
  anisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.DataTexture {
  const size = 256;
  const height = new Float32Array(size * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const u = (x / size) * Math.PI * 2;
      const v = (y / size) * Math.PI * 2;
      // Subtle pillow tension curves + micro plastic sheen
      height[y * size + x] =
        0.5 +
        0.22 * Math.sin(u * 2.0 + Math.cos(v) * 0.6) +
        0.14 * Math.cos(v * 3.0) +
        0.05 * Math.sin(u * 7.0 + v * 5.0);
    }
  }
  const normalMap = buildNormalMapFromHeight(height, size, 0.7, 3, 2, anisotropy);
  disposables.push(normalMap);
  return normalMap;
}

/**
 * Generates crinkled silver-black 30-micron agricultural mulch film PBR maps.
 */
export function createSilverMulchMaps(
  anisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): PbrTextureBundle {
  const size = 256;
  const rand = seededRand(3019);

  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d')!;

  aCtx.fillStyle = '#3f4749';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#555555';
  rCtx.fillRect(0, 0, size, size);

  const height = new Float32Array(size * size);
  for (let i = 0; i < 280; i++) {
    const x1 = rand() * size;
    const y1 = rand() * size;
    const x2 = x1 + (rand() - 0.5) * 65;
    const y2 = y1 + (rand() - 0.5) * 28;
    aCtx.strokeStyle = rand() > 0.5 ? 'rgba(130, 142, 148, 0.25)' : 'rgba(26, 30, 32, 0.35)';
    aCtx.lineWidth = 1.5 + rand() * 2;
    aCtx.beginPath();
    aCtx.moveTo(x1, y1);
    aCtx.lineTo(x2, y2);
    aCtx.stroke();
  }

  const img = aCtx.getImageData(0, 0, size, size).data;
  for (let i = 0; i < size * size; i++) {
    height[i] = img[i * 4] / 255;
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 6);
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 6);
  roughnessMap.anisotropy = anisotropy;

  const normalMap = buildNormalMapFromHeight(height, size, 2.1, 2, 6, anisotropy);
  disposables.push(map, roughnessMap, normalMap);
  return { map, normalMap, roughnessMap };
}

/**
 * Generates dark cocopeat-enriched raised bed substrate PBR maps (granular clumps & organic fibers).
 */
export function createRaisedBedSoilMaps(
  anisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): PbrTextureBundle {
  const size = 256;
  const rand = seededRand(5152);

  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d')!;

  aCtx.fillStyle = '#38271c';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 2400; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 3.1;
    const pick = rand();
    aCtx.fillStyle = pick > 0.65 ? '#543b2a' : pick > 0.25 ? '#2b1c13' : '#73573f';
    aCtx.globalAlpha = 0.42;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();

    const rv = 185 + Math.floor(rand() * 65);
    rCtx.fillStyle = `rgba(${rv}, ${rv}, ${rv}, 0.35)`;
    rCtx.fillRect(x, y, r, r);
  }
  aCtx.globalAlpha = 1;

  // Perlite / cocopeat fiber specks for authentic commercial greenhouse potting mix
  for (let i = 0; i < 160; i++) {
    aCtx.fillStyle = 'rgba(218, 212, 198, 0.45)';
    aCtx.fillRect(rand() * size, rand() * size, 1.5, 1.5);
  }

  const img = aCtx.getImageData(0, 0, size, size).data;
  const height = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    height[i] = img[i * 4] / 255;
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 6);
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 6);
  roughnessMap.anisotropy = anisotropy;

  const normalMap = buildNormalMapFromHeight(height, size, 2.4, 2, 6, anisotropy);
  disposables.push(map, roughnessMap, normalMap);
  return { map, normalMap, roughnessMap };
}

/**
 * Generates radial soft contact shadow plane texture so equipment and beds sit physically grounded.
 */
export function createContactShadowTexture(
  anisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(4, 7, 5, 0.62)');
  g.addColorStop(0.55, 'rgba(4, 7, 5, 0.28)');
  g.addColorStop(1, 'rgba(4, 7, 5, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = anisotropy;
  disposables.push(tex);
  return tex;
}

/**
 * Generates detailed serrated tomato leaflet texture with midrib & lateral veins + subtle stomatal sheen.
 */
export function createDetailedTomatoLeafTexture(
  anisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  const grad = ctx.createLinearGradient(0, size, 0, 0);
  grad.addColorStop(0, '#c8ead6');
  grad.addColorStop(0.6, '#def5e6');
  grad.addColorStop(1, '#eafaf0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  // Midrib vein
  ctx.strokeStyle = 'rgba(246, 255, 244, 0.55)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size);
  ctx.lineTo(size * 0.5, 4);
  ctx.stroke();

  // Secondary pinnate lateral veins
  ctx.strokeStyle = 'rgba(235, 248, 238, 0.36)';
  ctx.lineWidth = 2;
  for (let y = 26; y < size - 16; y += 22) {
    ctx.beginPath();
    ctx.moveTo(size * 0.5, y);
    ctx.quadraticCurveTo(size * 0.3, y - 6, size * 0.1, y - 22);
    ctx.moveTo(size * 0.5, y);
    ctx.quadraticCurveTo(size * 0.7, y - 6, size * 0.9, y - 22);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  disposables.push(tex);
  return tex;
}

/**
 * Generates black woven polypropylene agricultural weed-mat floor PBR maps (cross-weave grid + subtle dirt wear).
 */
export function createWovenWeedMatMaps(
  anisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): PbrTextureBundle {
  const size = 256;
  const rand = seededRand(8831);

  const albedoC = document.createElement('canvas');
  albedoC.width = size;
  albedoC.height = size;
  const aCtx = albedoC.getContext('2d')!;

  const roughC = document.createElement('canvas');
  roughC.width = size;
  roughC.height = size;
  const rCtx = roughC.getContext('2d')!;

  aCtx.fillStyle = '#181d1a';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#9a9a9a';
  rCtx.fillRect(0, 0, size, size);

  // Woven polypropylene ribbon threads
  const step = 8;
  for (let p = 0; p < size; p += step) {
    aCtx.fillStyle = p % 16 === 0 ? 'rgba(42, 49, 45, 0.55)' : 'rgba(18, 22, 20, 0.55)';
    aCtx.fillRect(p, 0, 3, size);
    aCtx.fillRect(0, p, size, 3);

    rCtx.fillStyle = p % 16 === 0 ? '#787878' : '#b2b2b2';
    rCtx.fillRect(p, 0, 3, size);
    rCtx.fillRect(0, p, size, 3);
  }

  // Subtle green marker guide lines woven every 128px (commercial greenhouse spacing lines)
  aCtx.fillStyle = 'rgba(46, 118, 72, 0.42)';
  aCtx.fillRect(126, 0, 3, size);

  // Fine mineral dust & peat speckles across mat
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 2.4;
    aCtx.fillStyle = rand() > 0.4 ? 'rgba(54, 44, 34, 0.25)' : 'rgba(38, 42, 40, 0.28)';
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, Math.PI * 2);
    aCtx.fill();
  }

  const img = aCtx.getImageData(0, 0, size, size).data;
  const height = new Float32Array(size * size);
  for (let i = 0; i < size * size; i++) {
    height[i] = img[i * 4] / 255;
  }

  const map = new THREE.CanvasTexture(albedoC);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(9, 7);
  map.anisotropy = anisotropy;

  const roughnessMap = new THREE.CanvasTexture(roughC);
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(9, 7);
  roughnessMap.anisotropy = anisotropy;

  const normalMap = buildNormalMapFromHeight(height, size, 1.45, 9, 7, anisotropy);
  disposables.push(map, roughnessMap, normalMap);
  return { map, normalMap, roughnessMap };
}

/**
 * Generates an outdoor agricultural sky + ground bounce PMREM environment map so steel arches,
 * wet tomato leaves, and polyfilm reflect natural sky gradients and warm sunlight rather than indoor boxes.
 */
export function createOutdoorEnvironmentMap(
  renderer: THREE.WebGLRenderer,
  disposables: Array<{ dispose: () => void }>,
  mode: 'day' | 'golden' | 'night' = 'day',
): THREE.Texture | null {
  try {
    const envScene = new THREE.Scene();

    const palette =
      mode === 'golden'
        ? {
            zenith: new THREE.Vector3(0.22, 0.36, 0.56),
            horizon: new THREE.Vector3(0.76, 0.52, 0.34),
            ground: new THREE.Vector3(0.14, 0.14, 0.1),
            sunDir: new THREE.Vector3(0.78, 0.24, 0.42).normalize(),
            sunCol: new THREE.Vector3(1.0, 0.72, 0.42),
            sunPow: 28.0,
            sunGain: 2.1,
            haloGain: 0.42,
          }
        : mode === 'night'
          ? {
              zenith: new THREE.Vector3(0.03, 0.06, 0.1),
              horizon: new THREE.Vector3(0.07, 0.11, 0.12),
              ground: new THREE.Vector3(0.04, 0.06, 0.05),
              sunDir: new THREE.Vector3(-0.45, 0.62, -0.52).normalize(),
              sunCol: new THREE.Vector3(0.72, 0.85, 1.0),
              sunPow: 42.0,
              sunGain: 0.9,
              haloGain: 0.12,
            }
          : {
              zenith: new THREE.Vector3(0.28, 0.54, 0.82),
              horizon: new THREE.Vector3(0.76, 0.84, 0.82),
              ground: new THREE.Vector3(0.16, 0.22, 0.14),
              sunDir: new THREE.Vector3(0.55, 0.68, 0.48).normalize(),
              sunCol: new THREE.Vector3(1.0, 0.94, 0.8),
              sunPow: 36.0,
              sunGain: 2.4,
              haloGain: 0.35,
            };

    const domeGeo = new THREE.SphereGeometry(20, 32, 16);
    const domeMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      uniforms: {
        uZenith: { value: palette.zenith },
        uHorizon: { value: palette.horizon },
        uGround: { value: palette.ground },
        uSunDir: { value: palette.sunDir },
        uSunCol: { value: palette.sunCol },
        uSunPow: { value: palette.sunPow },
        uSunGain: { value: palette.sunGain },
        uHaloGain: { value: palette.haloGain },
      },
      vertexShader: `
        varying vec3 vDir;
        void main() {
          vDir = normalize(position);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        varying vec3 vDir;
        uniform vec3 uZenith;
        uniform vec3 uHorizon;
        uniform vec3 uGround;
        uniform vec3 uSunDir;
        uniform vec3 uSunCol;
        uniform float uSunPow;
        uniform float uSunGain;
        uniform float uHaloGain;
        void main() {
          float y = vDir.y;
          vec3 col = y >= 0.0
            ? mix(uHorizon, uZenith, pow(clamp(y, 0.0, 1.0), 0.55))
            : mix(uHorizon * 0.65, uGround, smoothstep(0.0, -0.35, y));

          float s = max(dot(normalize(vDir), normalize(uSunDir)), 0.0);
          col += uSunCol * pow(s, uSunPow) * uSunGain;
          col += uSunCol * pow(s, 5.0) * uHaloGain;
          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });
    const dome = new THREE.Mesh(domeGeo, domeMat);
    envScene.add(dome);

    const pmrem = new THREE.PMREMGenerator(renderer);
    const envRT = pmrem.fromScene(envScene, 0.02);
    const envTex = envRT.texture;
    disposables.push(envTex);

    domeGeo.dispose();
    domeMat.dispose();
    pmrem.dispose();
    return envTex;
  } catch {
    return null;
  }
}
