import * as THREE from 'three';

export interface SoilHeatmapUniforms {
  uWet: { value: number };
  uSpread: { value: number };
  uModeHeatmap: { value: number };
  uWaterTable: { value: number };
  uSalinity: { value: number };
  uTime: { value: number };
}

/**
 * Extends a soil horizon MeshStandardMaterial with a physical spatial moisture wetting-bulb
 * shader, wavy pedological horizon transition shading, high-EC salt efflorescence, and
 * scientific moisture heatmap isolines across the exposed 3D cutaway faces.
 */
export function attachSoilHeatmapShader(
  mat: THREE.MeshStandardMaterial,
  horizonKey: 'topsoil' | 'loam' | 'subsoil',
): SoilHeatmapUniforms {
  const uniforms: SoilHeatmapUniforms = {
    uWet: { value: 0.45 },
    uSpread: { value: 1.0 },
    uModeHeatmap: { value: 0.0 },
    uWaterTable: { value: 0.0 },
    uSalinity: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  mat.customProgramCacheKey = () => `soil-heatmap-pbr-${horizonKey}-v2`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader =
      `varying vec3 vSoilWorldPos;\nvarying float vSoilNormY;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vSoilNormY = clamp(position.y + 0.5, 0.0, 1.0);
         vSoilWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader =
      `varying vec3 vSoilWorldPos;
       varying float vSoilNormY;
       uniform float uWet;
       uniform float uSpread;
       uniform float uModeHeatmap;
       uniform float uWaterTable;
       uniform float uSalinity;
       uniform float uTime;
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // Organic wavy pedological boundary perturbation across cutaway face
         float wave = sin(vSoilWorldPos.x * 2.8 + vSoilWorldPos.z * 2.1) * 0.08 +
                      cos(vSoilWorldPos.x * 5.7 - vSoilWorldPos.z * 4.3) * 0.04;
         float ny = clamp(vSoilNormY + wave, 0.0, 1.0);

         // Lateral distance to nearest drip row (x = +/-1.05, +/-2.25) & emitter (z spacing 0.74)
         float absX = abs(vSoilWorldPos.x);
         float distX = min(abs(absX - 1.05), abs(absX - 2.25));
         float zWrapped = abs(mod(vSoilWorldPos.z + 2.22, 0.74) - 0.37);
         float spreadNorm = max(0.55, uSpread);
         float radial = length(vec2(distX / spreadNorm, zWrapped / (0.85 + 0.25 * spreadNorm)));
         float bulb = exp(-radial * radial * 4.4);

         float horizonBias = ${
           horizonKey === 'topsoil'
             ? 'mix(0.76, 1.18, ny)'
             : horizonKey === 'loam'
               ? 'mix(0.84, 1.14, bulb)'
               : 'mix(0.72, 1.16, 1.0 - ny)'
         };
         float localWet = clamp(uWet * (0.58 + 0.62 * bulb) * horizonBias, 0.0, 1.0);

         ${
           horizonKey === 'subsoil'
             ? `float wtBand = smoothstep(uWaterTable + 0.14, max(0.0, uWaterTable - 0.04), ny) * step(0.05, uWaterTable);
                localWet = max(localWet, wtBand * 0.96);`
             : ''
         }

         if (uModeHeatmap < 0.5) {
           // Physical wet soil albedo darkening + natural horizon boundary humus gradient
           float wetDarken = mix(1.06, 0.52, localWet);
           float horizonBlend = smoothstep(0.0, 0.18, ny) * smoothstep(1.0, 0.82, ny);
           diffuseColor.rgb *= wetDarken * mix(0.88, 1.03, horizonBlend);

           // High-EC mineral salt crusting on dry upper rim
           ${
             horizonKey === 'topsoil'
               ? `float saltPattern = fract(sin(dot(floor(vSoilWorldPos.xz * 48.0), vec2(12.9898, 78.233))) * 43758.5453);
                  float saltMask = step(0.72, saltPattern) * uSalinity * (1.0 - bulb) * smoothstep(0.65, 0.98, ny);
                  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.84, 0.82, 0.76), saltMask * 0.58);`
               : ''
           }
         } else {
           // Calibrated engineering finite-element moisture heatmap (amber dry -> teal moist -> cyan saturated)
           vec3 dryCol = vec3(0.72, 0.36, 0.12);
           vec3 optCol = vec3(0.07, 0.56, 0.50);
           vec3 satCol = vec3(0.20, 0.72, 0.92);
           vec3 heatCol = localWet < 0.52
             ? mix(dryCol, optCol, localWet / 0.52)
             : mix(optCol, satCol, (localWet - 0.52) / 0.48);

           float contourPhase = fract(localWet * 5.0 - uTime * 0.14);
           float isoline = smoothstep(0.06, 0.0, abs(contourPhase - 0.5));
           heatCol += vec3(0.28, 0.86, 0.82) * isoline * (0.24 + 0.30 * localWet);

           diffuseColor.rgb = mix(diffuseColor.rgb * 0.46, heatCol, 0.70);
         }
        `,
      );
  };

  return uniforms;
}

export interface FoliageSubsurfaceUniforms {
  uSunDir: { value: THREE.Vector3 };
  uSubsurfaceStrength: { value: number };
  uChlorosis: { value: number };
}

/**
 * Extends foliage MeshPhysicalMaterials with realistic backlit chlorophyll subsurface
 * forward-scattering and physiological chlorosis response under hypoxic or Ca-flow stress.
 */
export function attachFoliageSubsurfaceShader(
  mat: THREE.MeshPhysicalMaterial,
  variantKey: 'main' | 'crown' | 'lower',
): FoliageSubsurfaceUniforms {
  const uniforms: FoliageSubsurfaceUniforms = {
    uSunDir: { value: new THREE.Vector3(0.45, 0.8, 0.4) },
    uSubsurfaceStrength: { value: 0.75 },
    uChlorosis: { value: 0.0 },
  };

  mat.customProgramCacheKey = () => `foliage-sss-pbr-${variantKey}-v1`;
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader =
      `varying vec3 vLeafWorldNormal;\n` +
      shader.vertexShader.replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
         vLeafWorldNormal = normalize(mat3(modelMatrix) * objectNormal);`,
      );

    shader.fragmentShader =
      `varying vec3 vLeafWorldNormal;
       uniform vec3 uSunDir;
       uniform float uSubsurfaceStrength;
       uniform float uChlorosis;
      ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           float chlorosisAmt = clamp(uChlorosis * ${variantKey === 'lower' ? '1.15' : variantKey === 'crown' ? '0.78' : '0.95'}, 0.0, 0.68);
           diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.60, 0.58, 0.24), chlorosisAmt);`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
             float sunAlign = dot(normalize(vLeafWorldNormal), normalize(uSunDir));
             float backScatter = pow(clamp(-sunAlign * 0.65 + 0.35, 0.0, 1.0), 1.65);
             float rimWrap = pow(clamp(1.0 - abs(sunAlign), 0.0, 1.0), 1.8) * 0.35;
             vec3 sssGlow = diffuseColor.rgb * vec3(0.56, 0.88, 0.28) * (backScatter + rimWrap) * uSubsurfaceStrength;
             reflectedLight.directDiffuse += sssGlow;
           }
           #include <opaque_fragment>`,
        );
  };

  return uniforms;
}

export interface BedWetUniforms {
  uWet: { value: number };
  uIrrig: { value: number };
  uTime: { value: number };
}

export interface WindUniforms {
  uTime: { value: number };
  uWindFactor: { value: number };
}

/**
 * Extends the raised-bed cocopeat MeshStandardMaterial with real-time localized dark/glistening
 * wetting rings around every drip emitter (x = +/-1.05, +/-2.25; z pitch = 0.74m).
 */
export function attachBedWetRingShader(mat: THREE.MeshStandardMaterial): BedWetUniforms {
  const uniforms: BedWetUniforms = {
    uWet: { value: 0.45 },
    uIrrig: { value: 0.0 },
    uTime: { value: 0.0 },
  };

  mat.customProgramCacheKey = () => 'raised-bed-wet-rings-v1';
  mat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);

    shader.vertexShader =
      `varying vec3 vBedWorldPos;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vBedWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );

    shader.fragmentShader =
      `varying vec3 vBedWorldPos;
       uniform float uWet;
       uniform float uIrrig;
       uniform float uTime;
      ` +
      shader.fragmentShader
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
           {
             float absX = abs(vBedWorldPos.x);
             float dx = min(abs(absX - 1.05), abs(absX - 2.25));
             float dz = abs(mod(vBedWorldPos.z + 2.22, 0.74) - 0.37);
             float wobble = sin(vBedWorldPos.x * 24.0 + vBedWorldPos.z * 19.0) * 0.014;
             float rad = length(vec2(dx, dz)) + wobble;
             float wetRadius = mix(0.08, 0.25, clamp(uWet, 0.0, 1.0)) + uIrrig * 0.04;
             float wetRing = 1.0 - smoothstep(wetRadius * 0.32, wetRadius, rad);
             float edgeBand = smoothstep(wetRadius * 0.68, wetRadius * 0.88, rad) *
                              (1.0 - smoothstep(wetRadius * 0.88, wetRadius * 1.1, rad));
             float topSurface = step(0.04, vBedWorldPos.y);
             float darkFactor = mix(1.04, 0.40, wetRing * topSurface * (0.42 + 0.58 * uWet));
             diffuseColor.rgb *= darkFactor;
             diffuseColor.rgb *= (1.0 - edgeBand * topSurface * 0.14 * uWet);
           }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
           {
             float absX = abs(vBedWorldPos.x);
             float dx = min(abs(absX - 1.05), abs(absX - 2.25));
             float dz = abs(mod(vBedWorldPos.z + 2.22, 0.74) - 0.37);
             float wobble = sin(vBedWorldPos.x * 24.0 + vBedWorldPos.z * 19.0) * 0.014;
             float rad = length(vec2(dx, dz)) + wobble;
             float wetRadius = mix(0.08, 0.25, clamp(uWet, 0.0, 1.0)) + uIrrig * 0.04;
             float wetRing = 1.0 - smoothstep(wetRadius * 0.32, wetRadius, rad);
             float pulse = 1.0 + 0.08 * sin(uTime * 2.5 - rad * 18.0) * uIrrig;
             float wetGloss = clamp(wetRing * step(0.04, vBedWorldPos.y) * (0.32 * uWet + 0.52 * uIrrig) * pulse, 0.0, 0.88);
             roughnessFactor = mix(roughnessFactor, 0.16, wetGloss);
           }`,
        );
  };

  return uniforms;
}

/**
 * Generates tensioned UV polyfilm roof slope geometry with gentle natural inter-bay pillowing
 * between structural arch trusses while remaining flush across purlins & arch hoops.
 */
export function createPillowRoofSlopeGeometry(
  sideSign: -1 | 1,
  pw: number,
  ph: number,
  ridge: number,
  pd: number,
): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(sideSign * pw, ph, 0),
    new THREE.Vector3(sideSign * pw * 0.64, ph + 0.56, 0),
    new THREE.Vector3(sideSign * 0.28, ridge - 0.08, 0),
  ]);
  const crossPts = curve.getPoints(14);
  const zSegs = 24;
  const cols = crossPts.length;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  for (let zi = 0; zi <= zSegs; zi++) {
    const v = zi / zSegs;
    const z = -pd + v * pd * 2;
    // 3 roof bays span [-1, -0.33], [-0.33, 0.33], [0.33, 1] in normalized Z
    const normBay = ((v * 3) % 1 + 1) % 1;
    const zPillow = Math.sin(normBay * Math.PI);

    for (let xi = 0; xi < cols; xi++) {
      const u = xi / (cols - 1);
      const uArchEnv = Math.sin(u * Math.PI);
      const sag = zPillow * uArchEnv * 0.026;
      const pt = crossPts[xi];
      positions.push(pt.x, pt.y - sag, z);
      uvs.push(u, v);
    }
  }

  for (let zi = 0; zi < zSegs; zi++) {
    for (let xi = 0; xi < cols - 1; xi++) {
      const a = zi * cols + xi;
      const b = a + 1;
      const c = a + cols;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

export interface ProbeOledHandle {
  mesh: THREE.Mesh;
  texture: THREE.CanvasTexture;
  material: THREE.MeshBasicMaterial;
  update: (
    id: string,
    depthCm: number,
    vwcPct: number,
    ecDsM: number,
    tempC: number,
    isSelected: boolean,
  ) => void;
  lastKey: string;
}

/**
 * Builds a crisp field OLED readout mounted on commercial SDI-12 soil probe housing.
 */
export function createProbeOledDisplay(
  geometry: THREE.PlaneGeometry,
  anisotropy: number,
): ProbeOledHandle {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d')!;

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = anisotropy;

  const material = new THREE.MeshBasicMaterial({
    map: texture,
    side: THREE.DoubleSide,
  });
  const mesh = new THREE.Mesh(geometry, material);

  const handle: ProbeOledHandle = {
    mesh,
    texture,
    material,
    lastKey: '',
    update(id, depthCm, vwcPct, ecDsM, tempC, isSelected) {
      const key = `${vwcPct.toFixed(1)}|${ecDsM.toFixed(1)}|${tempC.toFixed(0)}|${isSelected ? 1 : 0}`;
      if (key === handle.lastKey) return;
      handle.lastKey = key;

      ctx.fillStyle = isSelected ? '#0b2621' : '#0b1411';
      ctx.fillRect(0, 0, 256, 128);

      ctx.strokeStyle = isSelected ? '#5eead4' : '#2dd4bf';
      ctx.lineWidth = isSelected ? 6 : 4;
      ctx.strokeRect(3, 3, 250, 122);

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 23px "Source Code Pro", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${id} · ${depthCm}cm`, 16, 33);

      ctx.fillStyle = '#5eead4';
      ctx.font = 'bold 42px "Source Code Pro", monospace';
      ctx.fillText(`${vwcPct.toFixed(1)}%`, 16, 81);

      ctx.fillStyle = '#fb923c';
      ctx.font = 'bold 22px "Source Code Pro", monospace';
      ctx.fillText(`EC ${ecDsM.toFixed(1)}  ${tempC.toFixed(0)}°C`, 16, 114);

      texture.needsUpdate = true;
    },
  };

  return handle;
}

/**
 * Generates serrated Solanum lycopersicum (tomato) leaflet geometry with midrib arch and marginal teeth.
 */
export function createSerratedTomatoLeafGeometry(
  width: number,
  length: number,
  arch = 0.022,
  cup = 0.01,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  const steps = 10;
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const envelope = Math.sin(t * Math.PI) * Math.pow(1 - t * 0.45, 0.55);
    const tooth = i < steps && i % 2 === 1 ? 1.18 : 0.88;
    shape.lineTo(width * 0.52 * envelope * tooth, length * t);
  }
  for (let i = steps - 1; i >= 1; i--) {
    const t = i / steps;
    const envelope = Math.sin(t * Math.PI) * Math.pow(1 - t * 0.45, 0.55);
    const tooth = i % 2 === 1 ? 1.18 : 0.88;
    shape.lineTo(-width * 0.52 * envelope * tooth, length * t);
  }
  shape.closePath();

  const geo = new THREE.ShapeGeometry(shape, 2);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const t = Math.min(1, Math.max(0, -z / Math.max(0.001, length)));
    const wNorm = Math.min(1, Math.abs(x) / Math.max(0.001, width * 0.5));
    const y = Math.sin(t * Math.PI) * arch - t * t * arch * 0.92 + wNorm * wNorm * cup;
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates an organically curved indeterminate tomato main stem with gentle sinusoidal climb.
 */
export function createOrganicStemGeometry(height: number, bendScale: number): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.011 * bendScale, height * 0.25, -0.007 * bendScale),
    new THREE.Vector3(-0.009 * bendScale, height * 0.54, 0.01 * bendScale),
    new THREE.Vector3(0.008 * bendScale, height * 0.8, -0.006 * bendScale),
    new THREE.Vector3(0, height, 0),
  ]);
  const geo = new THREE.TubeGeometry(curve, 14, 0.0125, 7, false);
  // Subtle natural stem taper from crown to apical tip
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const t = Math.min(1, Math.max(0, y / Math.max(0.01, height)));
    const taper = 1.15 - t * 0.45;
    pos.setX(i, pos.getX(i) * taper);
    pos.setZ(i, pos.getZ(i) * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a curved tomato fruit truss peduncle branch arcing naturally under fruit weight.
 */
export function createTrussPeduncleGeometry(): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.035, 0.012, 0.01),
    new THREE.Vector3(0.072, -0.012, 0.022),
    new THREE.Vector3(0.105, -0.045, 0.028),
  ]);
  return new THREE.TubeGeometry(curve, 10, 0.0042, 6, false);
}

/**
 * Generates an heirloom-ribbed tomato fruit geometry (with subtle 5-lobe longitudinal ridges).
 */
export function createRibbedTomatoGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.026, 16, 12);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const rFactor = 1.0 + 0.08 * Math.cos(ang * 5.0);
    pos.setXYZ(i, x * 1.08 * rFactor, y * 0.86, z * 1.08 * rFactor);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Generates a 5-point green star calyx cap seated atop tomato fruits.
 */
export function createStarCalyxGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  const points = 5;
  for (let i = 0; i < points * 2; i++) {
    const ang = (i / (points * 2)) * Math.PI * 2;
    const r = i % 2 === 0 ? 0.016 : 0.0055;
    const px = Math.cos(ang) * r;
    const py = Math.sin(ang) * r;
    if (i === 0) shape.moveTo(px, py);
    else shape.lineTo(px, py);
  }
  shape.closePath();
  const geo = new THREE.ShapeGeometry(shape);
  geo.rotateX(-Math.PI / 2);
  return geo;
}

/**
 * Generates a 4-lobed bell pepper geometry tapering naturally toward the blossom end.
 */
export function createLobedPepperGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.023, 0.015, 0.062, 16, 4);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ang = Math.atan2(z, x);
    const lobe = 1.0 + 0.14 * Math.cos(ang * 4.0);
    const taper = y > 0.022 ? 0.88 : y < -0.022 ? 0.82 : 1.06;
    pos.setXYZ(i, x * lobe * taper, y, z * lobe * taper);
  }
  geo.computeVertexNormals();
  return geo;
}

export interface PollinatorBee {
  group: THREE.Group;
  wingL: THREE.Mesh;
  wingR: THREE.Mesh;
  centerX: number;
  centerZ: number;
  baseY: number;
  radius: number;
  phase: number;
  speed: number;
}

export function buildPollinatorBees(
  bedXs: readonly number[],
  disposables: Array<{ dispose: () => void }>,
): { group: THREE.Group; bees: PollinatorBee[] } {
  const group = new THREE.Group();
  const bodyGeo = new THREE.SphereGeometry(0.012, 8, 8);
  bodyGeo.scale(0.85, 0.85, 1.45);
  const stripeGeo = new THREE.CylinderGeometry(0.0105, 0.0105, 0.009, 8);
  stripeGeo.rotateX(Math.PI / 2);
  const wingGeo = new THREE.PlaneGeometry(0.018, 0.01);
  wingGeo.translate(0.009, 0, 0);

  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xeab308,
    roughness: 0.55,
  });
  const blackMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.65,
  });
  const wingMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.55,
    side: THREE.DoubleSide,
    depthWrite: false,
  });

  const bees: PollinatorBee[] = [];
  const zAnchors = [-1.1, 0.0, 1.1];
  let idx = 0;
  bedXs.forEach((bx, bIdx) => {
    for (let k = 0; k < 2; k++) {
      const beeGroup = new THREE.Group();
      const body = new THREE.Mesh(bodyGeo, yellowMat);
      const stripe = new THREE.Mesh(stripeGeo, blackMat);
      const head = new THREE.Mesh(bodyGeo, blackMat);
      head.scale.setScalar(0.55);
      head.position.z = 0.015;

      const wingL = new THREE.Mesh(wingGeo, wingMat);
      wingL.position.set(0.004, 0.009, 0);
      const wingR = new THREE.Mesh(wingGeo, wingMat);
      wingR.position.set(-0.004, 0.009, 0);
      wingR.rotation.y = Math.PI;

      beeGroup.add(body, stripe, head, wingL, wingR);
      group.add(beeGroup);

      bees.push({
        group: beeGroup,
        wingL,
        wingR,
        centerX: bx,
        centerZ: zAnchors[(bIdx + k) % zAnchors.length],
        baseY: 0.45 + k * 0.16,
        radius: 0.22 + (idx % 3) * 0.06,
        phase: idx * 1.17,
        speed: 1.25 + (idx % 3) * 0.22,
      });
      idx++;
    }
  });

  disposables.push(bodyGeo, stripeGeo, wingGeo, yellowMat, blackMat, wingMat);
  return { group, bees };
}

export interface FluxArrowItem {
  group: THREE.Group;
  bx: number;
  bz: number;
  baseY: number;
  phase: number;
}

export interface FluxArrowsRig {
  root: THREE.Group;
  transpirationGroup: THREE.Group;
  transpirationArrows: FluxArrowItem[];
  transpirationMat: THREE.MeshBasicMaterial;
  infiltrationGroup: THREE.Group;
  infiltrationArrows: FluxArrowItem[];
  infiltrationMat: THREE.MeshBasicMaterial;
  drainageGroup: THREE.Group;
  drainageArrows: FluxArrowItem[];
  drainageMat: THREE.MeshBasicMaterial;
}

export function buildFluxArrowsRig(
  bedXs: readonly number[],
  slabW: number,
  slabD: number,
  disposables: Array<{ dispose: () => void }>,
): FluxArrowsRig {
  const root = new THREE.Group();
  const shaftGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.16, 8);
  const headGeo = new THREE.ConeGeometry(0.025, 0.06, 10);

  const makeArrow = (mat: THREE.Material) => {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(shaftGeo, mat);
    shaft.position.y = -0.02;
    const head = new THREE.Mesh(headGeo, mat);
    head.position.y = 0.09;
    g.add(shaft, head);
    return g;
  };

  // 1. Transpiration Up-Arrows (shown cleanly during moisture/soil diagnostics)
  const transpirationGroup = new THREE.Group();
  const transpirationMat = new THREE.MeshBasicMaterial({
    color: 0x5eead4,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
  });
  const transpirationArrows: FluxArrowItem[] = [];
  bedXs.forEach((bx, bIdx) => {
    [-1.1, 0.0, 1.1].forEach((bz, zIdx) => {
      const g = makeArrow(transpirationMat);
      g.position.set(bx, 0.72, bz);
      transpirationGroup.add(g);
      transpirationArrows.push({
        group: g,
        bx,
        bz,
        baseY: 0.72,
        phase: (bIdx * 0.23 + zIdx * 0.34) % 1,
      });
    });
  });

  // 2. Soil Infiltration Down-Arrows along front cutaway perimeter
  const infiltrationGroup = new THREE.Group();
  const infiltrationMat = new THREE.MeshBasicMaterial({
    color: 0x38bdf8,
    transparent: true,
    opacity: 0.68,
    depthWrite: false,
  });
  const infiltrationArrows: FluxArrowItem[] = [];
  bedXs.forEach((bx, bIdx) => {
    const g = makeArrow(infiltrationMat);
    g.rotation.x = Math.PI;
    g.position.set(bx, -0.14, slabD * 0.5 + 0.08);
    infiltrationGroup.add(g);
    infiltrationArrows.push({
      group: g,
      bx,
      bz: slabD * 0.5 + 0.08,
      baseY: -0.12,
      phase: (bIdx * 0.27) % 1,
    });
  });

  // 3. Subsurface French Drain Outflow Arrows
  const drainageGroup = new THREE.Group();
  const drainageMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const drainageArrows: FluxArrowItem[] = [];
  [-1.65, 1.65].forEach((dx, dIdx) => {
    const g = makeArrow(drainageMat);
    g.rotation.x = Math.PI / 2;
    g.position.set(dx, -0.45, slabD * 0.5 + 0.24);
    drainageGroup.add(g);
    drainageArrows.push({
      group: g,
      bx: dx,
      bz: slabD * 0.5 + 0.18,
      baseY: 0,
      phase: dIdx * 0.5,
    });
  });

  void slabW;
  root.add(transpirationGroup, infiltrationGroup, drainageGroup);
  disposables.push(
    shaftGeo,
    headGeo,
    transpirationMat,
    infiltrationMat,
    drainageMat,
  );

  return {
    root,
    transpirationGroup,
    transpirationArrows,
    transpirationMat,
    infiltrationGroup,
    infiltrationArrows,
    infiltrationMat,
    drainageGroup,
    drainageArrows,
    drainageMat,
  };
}

/**
 * Generates realistic multi-branched irregular shelterbelt windbreak trees (no geometric spheres)
 * packed into two InstancedMeshes (wood trunks/limbs + layered organic leaf boughs).
 */
export function buildRealisticTreesInstanced(
  treeCoords: ReadonlyArray<readonly [number, number, number]>,
  disposables: Array<{ dispose: () => void }>,
): { group: THREE.Group; windUniform: WindUniforms } {
  const group = new THREE.Group();
  const windUniform: WindUniforms = { uTime: { value: 0 }, uWindFactor: { value: 1.0 } };

  // Tapered bark limb segment pivoted at bottom (0 -> 1)
  const limbGeo = new THREE.CylinderGeometry(0.038, 0.085, 1.0, 7);
  limbGeo.translate(0, 0.5, 0);
  const barkMat = new THREE.MeshStandardMaterial({
    color: 0x4b382a,
    roughness: 0.94,
    metalness: 0.02,
  });

  // Irregular ruffled bough cluster (displaced icosahedron)
  const boughGeo = new THREE.IcosahedronGeometry(0.42, 1);
  const bPos = boughGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    const z = bPos.getZ(i);
    const n = 1.0 + 0.22 * Math.sin(x * 7.2 + y * 5.4) + 0.16 * Math.cos(z * 6.8 - y * 4.1);
    bPos.setXYZ(i, x * n * 1.15, y * n * 0.78, z * n * 1.15);
  }
  boughGeo.computeVertexNormals();

  const foliageMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.86,
    metalness: 0.02,
  });
  foliageMat.customProgramCacheKey = () => 'tree-wind-sway-v2';
  foliageMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, windUniform);
    shader.vertexShader =
      `uniform float uTime;\nuniform float uWindFactor;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 tInstWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           tInstWp = instanceMatrix * tInstWp;
         #endif
         float swayAmt = max(0.0, position.y + 0.35);
         float windSpeed = 1.0 + (uWindFactor - 1.0) * 0.65;
         float tPhase = uTime * 1.35 * windSpeed + tInstWp.x * 0.65 + tInstWp.z * 0.55;
         transformed.x += sin(tPhase) * 0.042 * uWindFactor * swayAmt;
         transformed.z += cos(tPhase * 0.84) * 0.03 * uWindFactor * swayAmt;`,
      );
  };

  // Per tree: 1 main trunk + 3 structural limbs = 4 limb instances; 6 irregular bough puffs
  const limbsPerTree = 4;
  const puffsPerTree = 6;
  const limbsMesh = new THREE.InstancedMesh(limbGeo, barkMat, treeCoords.length * limbsPerTree);
  const canopyMesh = new THREE.InstancedMesh(boughGeo, foliageMat, treeCoords.length * puffsPerTree);
  limbsMesh.castShadow = true;
  limbsMesh.receiveShadow = true;
  canopyMesh.castShadow = true;
  canopyMesh.receiveShadow = true;

  const dummy = new THREE.Object3D();
  const col = new THREE.Color();
  let lIdx = 0;
  let cIdx = 0;

  treeCoords.forEach(([tx, tz, sc], idx) => {
    const yaw = idx * 1.37;
    // Main trunk
    dummy.position.set(tx, -1.24, tz);
    dummy.rotation.set((idx % 2 === 0 ? 1 : -1) * 0.04, yaw, 0.03);
    dummy.scale.set(sc * 1.25, sc * 1.25, sc * 1.25);
    dummy.updateMatrix();
    limbsMesh.setMatrixAt(lIdx++, dummy.matrix);

    // 3 angled secondary branches
    for (let b = 0; b < 3; b++) {
      const ba = yaw + (b / 3) * Math.PI * 2;
      dummy.position.set(tx, -1.24 + sc * 0.78, tz);
      dummy.rotation.set(Math.sin(ba) * 0.56, ba, -Math.cos(ba) * 0.56);
      dummy.scale.set(sc * 0.62, sc * 0.82, sc * 0.62);
      dummy.updateMatrix();
      limbsMesh.setMatrixAt(lIdx++, dummy.matrix);
    }

    // 6 asymmetrical layered canopy boughs
    const puffOffsets: Array<[number, number, number, number]> = [
      [0, 1.75, 0, 1.05],
      [0.38, 1.48, 0.22, 0.84],
      [-0.36, 1.45, -0.25, 0.88],
      [0.18, 1.56, -0.38, 0.78],
      [-0.24, 1.62, 0.34, 0.82],
      [0.05, 1.98, -0.06, 0.72],
    ];
    puffOffsets.forEach(([ox, oy, oz, pScale], pIdx) => {
      const cosY = Math.cos(yaw);
      const sinY = Math.sin(yaw);
      const rx = ox * cosY - oz * sinY;
      const rz = ox * sinY + oz * cosY;
      dummy.position.set(tx + rx * sc, -1.24 + oy * sc, tz + rz * sc);
      dummy.rotation.set(pIdx * 0.6, yaw + pIdx * 0.9, 0.15);
      dummy.scale.setScalar(sc * pScale);
      dummy.updateMatrix();
      canopyMesh.setMatrixAt(cIdx, dummy.matrix);
      col.setHSL(
        0.28 + ((idx + pIdx) % 4) * 0.02,
        0.34 + (pIdx % 2) * 0.06,
        0.19 + (pIdx % 3) * 0.045,
      );
      canopyMesh.setColorAt(cIdx, col);
      cIdx++;
    });
  });

  limbsMesh.instanceMatrix.needsUpdate = true;
  canopyMesh.instanceMatrix.needsUpdate = true;
  if (canopyMesh.instanceColor) canopyMesh.instanceColor.needsUpdate = true;
  limbsMesh.computeBoundingSphere();
  canopyMesh.computeBoundingSphere();

  group.add(limbsMesh, canopyMesh);
  disposables.push(limbGeo, barkMat, boughGeo, foliageMat);
  return { group, windUniform };
}

function createResearchFarmGroundTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Natural Mediterranean/subtropical agricultural valley grass & field loam
  ctx.fillStyle = '#243124';
  ctx.fillRect(0, 0, size, size);

  let seed = 9182;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 650; i++) {
    ctx.fillStyle = rand() > 0.5 ? '#2d3b29' : '#1b261c';
    ctx.globalAlpha = 0.3 + rand() * 0.25;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, 10 + rand() * 34, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Exterior cultivated trial plots (left, right, and rear plots)
  const drawTrialPlot = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = '#332419';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#473324';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, h);
    for (let fy = y + 12; fy < y + h - 8; fy += 18) {
      ctx.fillStyle = '#443123';
      ctx.fillRect(x + 8, fy, w - 16, 7);
    }
  };
  drawTrialPlot(90, 120, 220, 250);
  drawTrialPlot(714, 120, 220, 250);
  drawTrialPlot(90, 620, 220, 240);
  drawTrialPlot(714, 620, 220, 240);

  // Crushed limestone farm service access road
  ctx.fillStyle = '#4a4d47';
  ctx.fillRect(0, 770, size, 88);
  ctx.fillStyle = '#3f423d';
  ctx.fillRect(468, 560, 88, 220);

  for (let i = 0; i < 2200; i++) {
    ctx.fillStyle = rand() > 0.5 ? '#666b63' : '#2f322e';
    ctx.globalAlpha = 0.42;
    ctx.fillRect(rand() * size, 770 + rand() * 88, 2 + rand() * 3, 2 + rand() * 3);
  }
  ctx.globalAlpha = 1;

  // Concrete research trench apron centered beneath cutaway slab
  ctx.fillStyle = '#373e39';
  ctx.fillRect(390, 410, 244, 204);
  ctx.strokeStyle = '#57625a';
  ctx.lineWidth = 4;
  ctx.strokeRect(390, 410, 244, 204);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

/**
 * Builds the grounded exterior agricultural research station environment at y = -1.24
 * (below the cutaway trench base so it never occludes the soil horizon profile from low angles).
 */
export function buildFarmLandscape(
  anisotropy: number,
  slabW: number,
  slabD: number,
  disposables: Array<{ dispose: () => void }>,
): { group: THREE.Group; soilGroundMat: THREE.MeshStandardMaterial; windUniform: WindUniforms } {
  const group = new THREE.Group();
  const groundTex = createResearchFarmGroundTexture(anisotropy);
  const windUniform: WindUniforms = { uTime: { value: 0 }, uWindFactor: { value: 1.0 } };

  const terrainGeo = new THREE.PlaneGeometry(54, 54, 26, 26);
  const tPos = terrainGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const vx = tPos.getX(i);
    const vy = tPos.getY(i);
    const r = Math.hypot(vx, vy);
    if (r > 11.0) {
      const lift = Math.min(1.8, Math.pow((r - 11.0) / 14.0, 1.35) * 1.65);
      const undulation = Math.sin(vx * 0.35) * Math.cos(vy * 0.32) * 0.28;
      tPos.setZ(i, lift + undulation);
    }
  }
  terrainGeo.computeVertexNormals();

  const soilGroundMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    roughness: 0.94,
    metalness: 0.03,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, soilGroundMat);
  terrainMesh.rotation.x = -Math.PI / 2;
  terrainMesh.position.y = -1.24;
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // Crushed gravel drainage apron bordering the cutaway pedestal at y = -1.232
  const gravelApronGeo = new THREE.BoxGeometry(slabW + 1.3, 0.025, slabD + 1.3);
  const gravelApronMat = new THREE.MeshStandardMaterial({
    color: 0x3b403c,
    roughness: 0.96,
    metalness: 0.04,
  });
  const gravelApron = new THREE.Mesh(gravelApronGeo, gravelApronMat);
  gravelApron.position.set(0, -1.23, 0);
  gravelApron.receiveShadow = true;
  group.add(gravelApron);

  // Concrete pedestal plinth directly beneath the cutaway soil block
  const padGeo = new THREE.BoxGeometry(slabW + 0.56, 0.08, slabD + 0.56);
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x3b423d,
    roughness: 0.88,
    metalness: 0.05,
  });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.set(0, -1.2, 0);
  padMesh.receiveShadow = true;
  group.add(padMesh);

  // Exterior weathered timber post-and-rail station fence (radius ~9.8m)
  const postGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.78, 6);
  postGeo.translate(0, 0.39, 0);
  const railGeo = new THREE.BoxGeometry(2.4, 0.05, 0.04);
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x6b513b,
    roughness: 0.92,
    metalness: 0.02,
  });

  const fencePositions: Array<[number, number, number]> = [];
  const fenceR = 9.8;
  const postsPerSide = 8;
  for (let i = 0; i < postsPerSide; i++) {
    const t = -fenceR + (i / (postsPerSide - 1)) * fenceR * 2;
    fencePositions.push([t, -fenceR, 0]);
    if (Math.abs(t) > 1.5) fencePositions.push([t, fenceR, 0]);
    fencePositions.push([-fenceR, t, Math.PI / 2]);
    fencePositions.push([fenceR, t, Math.PI / 2]);
  }
  const fencePosts = new THREE.InstancedMesh(postGeo, woodMat, fencePositions.length);
  fencePosts.castShadow = true;
  fencePosts.receiveShadow = true;
  const dummy = new THREE.Object3D();
  fencePositions.forEach(([fx, fz], idx) => {
    dummy.position.set(fx, -1.24, fz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    fencePosts.setMatrixAt(idx, dummy.matrix);
  });
  fencePosts.instanceMatrix.needsUpdate = true;
  fencePosts.computeBoundingSphere();
  group.add(fencePosts);

  const railCoords: Array<[number, number, number]> = [];
  for (let i = -3; i <= 3; i++) {
    const pos = i * 2.55;
    railCoords.push([pos, -fenceR, 0]);
    if (Math.abs(pos) > 2.0) railCoords.push([pos, fenceR, 0]);
    railCoords.push([-fenceR, pos, Math.PI / 2]);
    railCoords.push([fenceR, pos, Math.PI / 2]);
  }
  const fenceRails = new THREE.InstancedMesh(railGeo, woodMat, railCoords.length * 2);
  let rIdx = 0;
  railCoords.forEach(([rx, rz, rotY]) => {
    [0.36, 0.64].forEach((ry) => {
      dummy.position.set(rx, -1.24 + ry, rz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.setScalar(1);
      dummy.updateMatrix();
      fenceRails.setMatrixAt(rIdx++, dummy.matrix);
    });
  });
  fenceRails.instanceMatrix.needsUpdate = true;
  fenceRails.computeBoundingSphere();
  group.add(fenceRails);

  // Exterior trial field leafy crop tufts seeded inside the 4 outer plots
  const tuftGeo = new THREE.IcosahedronGeometry(0.16, 0);
  tuftGeo.scale(1.2, 0.72, 1.2);
  tuftGeo.translate(0, 0.11, 0);
  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.85,
  });
  const plotCenters: Array<[number, number]> = [
    [-7.6, -7.2],
    [7.6, -7.2],
    [-7.6, 5.2],
    [7.6, 5.2],
  ];
  const tuftCount = plotCenters.length * 16;
  const tufts = new THREE.InstancedMesh(tuftGeo, tuftMat, tuftCount);
  const col = new THREE.Color();
  let tIdx = 0;
  plotCenters.forEach(([cx, cz]) => {
    for (let r = 0; r < 4; r++) {
      for (let c = 0; c < 4; c++) {
        dummy.position.set(cx + (c - 1.5) * 0.9, -1.24, cz + (r - 1.5) * 0.95);
        dummy.rotation.set(0, (r + c) * 0.8, 0);
        const s = 0.82 + ((r * 3 + c) % 4) * 0.14;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        tufts.setMatrixAt(tIdx, dummy.matrix);
        col.setHSL(0.32 + ((r + c) % 3) * 0.025, 0.38, 0.22 + (r % 2) * 0.04);
        tufts.setColorAt(tIdx, col);
        tIdx++;
      }
    }
  });
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  tufts.computeBoundingSphere();
  group.add(tufts);

  // GPU Wind-Swaying Instanced Grass Clumps around fence line, field perimeter & gravel apron
  const grassBladeGeo = new THREE.PlaneGeometry(0.055, 0.26, 1, 3);
  grassBladeGeo.translate(0, 0.13, 0);
  const gPos = grassBladeGeo.attributes.position;
  for (let i = 0; i < gPos.count; i++) {
    const gy = gPos.getY(i);
    const t = gy / 0.26;
    gPos.setX(i, gPos.getX(i) * (1.0 - t * 0.82));
    gPos.setZ(i, Math.pow(t, 2) * 0.065);
  }
  grassBladeGeo.computeVertexNormals();

  const grassMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.02,
    side: THREE.DoubleSide,
  });
  grassMat.customProgramCacheKey = () => 'grass-wind-sway-v2';
  grassMat.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, windUniform);
    shader.vertexShader =
      `uniform float uTime;\nuniform float uWindFactor;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 gInstWp = vec4(transformed, 1.0);
         #ifdef USE_INSTANCING
           gInstWp = instanceMatrix * gInstWp;
         #endif
         float tipFlex = clamp(position.y / 0.26, 0.0, 1.0);
         tipFlex *= tipFlex;
         float gWindSpeed = 1.0 + (uWindFactor - 1.0) * 0.72;
         float gPhase = uTime * 2.1 * gWindSpeed + gInstWp.x * 1.15 + gInstWp.z * 0.9;
         transformed.x += sin(gPhase) * 0.075 * uWindFactor * tipFlex;
         transformed.z += cos(gPhase * 0.78) * 0.045 * uWindFactor * tipFlex;`,
      );
  };

  let gSeed = 4099;
  const gRand = () => {
    gSeed = (gSeed * 16807) % 2147483647;
    return (gSeed - 1) / 2147483646;
  };
  const grassBladeCount = 640;
  const grassMesh = new THREE.InstancedMesh(grassBladeGeo, grassMat, grassBladeCount);
  grassMesh.receiveShadow = true;

  for (let i = 0; i < grassBladeCount; i++) {
    let gx = 0;
    let gz = 0;
    if (i < 220) {
      // Cluster tightly around timber fence perimeter
      const side = i % 4;
      const along = -fenceR + gRand() * fenceR * 2;
      const j = (gRand() - 0.5) * 0.85;
      if (side === 0) {
        gx = along;
        gz = -fenceR + j;
      } else if (side === 1) {
        gx = along;
        gz = fenceR + j;
      } else if (side === 2) {
        gx = -fenceR + j;
        gz = along;
      } else {
        gx = fenceR + j;
        gz = along;
      }
    } else if (i < 420) {
      // Rim around concrete cutaway plinth & gravel apron
      const angle = gRand() * Math.PI * 2;
      const rx = slabW * 0.5 + 0.72 + gRand() * 1.1;
      const rz = slabD * 0.5 + 0.72 + gRand() * 1.1;
      gx = Math.cos(angle) * rx;
      gz = Math.sin(angle) * rz;
    } else {
      // Scattered meadows & plot edges
      gx = (gRand() - 0.5) * 21;
      gz = (gRand() - 0.5) * 21;
      if (Math.abs(gx) < slabW * 0.55 && Math.abs(gz) < slabD * 0.55) {
        gx += gx >= 0 ? 4.4 : -4.4;
      }
    }
    dummy.position.set(gx, -1.24, gz);
    dummy.rotation.set((gRand() - 0.5) * 0.22, gRand() * Math.PI * 2, (gRand() - 0.5) * 0.16);
    const sc = 0.75 + gRand() * 0.75;
    dummy.scale.set(sc, sc * (0.85 + gRand() * 0.5), sc);
    dummy.updateMatrix();
    grassMesh.setMatrixAt(i, dummy.matrix);
    col.setHSL(0.25 + gRand() * 0.08, 0.38 + gRand() * 0.18, 0.2 + gRand() * 0.12);
    grassMesh.setColorAt(i, col);
  }
  grassMesh.instanceMatrix.needsUpdate = true;
  if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
  grassMesh.computeBoundingSphere();
  group.add(grassMesh);

  disposables.push(
    groundTex,
    terrainGeo,
    soilGroundMat,
    gravelApronGeo,
    gravelApronMat,
    padGeo,
    padMat,
    postGeo,
    railGeo,
    woodMat,
    tuftGeo,
    tuftMat,
    grassBladeGeo,
    grassMat,
  );
  return { group, soilGroundMat, windUniform };
}

function createSoftGlowSpriteTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 64;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)');
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.42)');
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

export interface AtmosphereParticleRig {
  dustPoints: THREE.Points;
  dustPositions: Float32Array;
  dustSeeds: Float32Array;
  dustMat: THREE.PointsMaterial;
  mistHazeGroup: THREE.Group;
  mistPuffs: Array<{ mesh: THREE.Mesh; baseX: number; baseY: number; baseZ: number; phase: number }>;
  mistMat: THREE.MeshBasicMaterial;
  tankBubblesGroup: THREE.Group;
  tankBubbles: Array<{ mesh: THREE.Mesh; x: number; z: number; baseY: number; phase: number; spanY: number }>;
  bubbleMat: THREE.MeshBasicMaterial;
}

export function buildAtmosphereParticles(
  polyW: number,
  polyD: number,
  polyH: number,
  anisotropy: number,
  disposables: Array<{ dispose: () => void }>,
): AtmosphereParticleRig {
  const spriteTex = createSoftGlowSpriteTexture(anisotropy);

  // 1. Subtle floating dust motes catching sunlight shafts inside greenhouse
  const dustCount = 72;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSeeds = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const x = (((i * 37) % 100) / 100) * (polyW * 1.6) - polyW * 0.8;
    const y = 0.28 + (((i * 53) % 100) / 100) * (polyH + 0.3);
    const z = (((i * 71) % 100) / 100) * (polyD * 1.7) - polyD * 0.85;
    dustPositions[i * 3] = x;
    dustPositions[i * 3 + 1] = y;
    dustPositions[i * 3 + 2] = z;
    dustSeeds[i * 3] = x;
    dustSeeds[i * 3 + 1] = y;
    dustSeeds[i * 3 + 2] = z;
  }
  const dustGeo = new THREE.BufferGeometry();
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPositions, 3));
  const dustMat = new THREE.PointsMaterial({
    color: 0xfef3c7,
    map: spriteTex,
    size: 0.036,
    transparent: true,
    opacity: 0.28,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;

  // 2. Interior Volumetric Fogger Mist Cloud Puffs
  const mistHazeGroup = new THREE.Group();
  const mistGeo = new THREE.SphereGeometry(0.48, 10, 8);
  const mistMat = new THREE.MeshBasicMaterial({
    color: 0xe2f3ed,
    transparent: true,
    opacity: 0.075,
    depthWrite: false,
  });
  const mistPuffs: AtmosphereParticleRig['mistPuffs'] = [];
  [-1.7, 0, 1.7].forEach((mx, i) => {
    [-1.1, 1.1].forEach((mz, j) => {
      const puff = new THREE.Mesh(mistGeo, mistMat);
      const baseY = 0.86 + ((i + j) % 2) * 0.22;
      puff.position.set(mx, baseY, mz);
      puff.scale.set(1.8, 0.55, 1.4);
      mistHazeGroup.add(puff);
      mistPuffs.push({
        mesh: puff,
        baseX: mx,
        baseY,
        baseZ: mz,
        phase: (i * 0.31 + j * 0.47) % 1,
      });
    });
  });

  // 3. Effervescent Nutrient Micro-Bubbles in A/B Tanks
  const tankBubblesGroup = new THREE.Group();
  const bubbleGeo = new THREE.SphereGeometry(0.012, 6, 6);
  const bubbleMat = new THREE.MeshBasicMaterial({
    color: 0x99f6e4,
    transparent: true,
    opacity: 0.65,
  });
  const tankBubbles: AtmosphereParticleRig['tankBubbles'] = [];
  [
    { x: -2.98, z: -2.12 },
    { x: -2.98, z: -1.68 },
  ].forEach((tPos, tIdx) => {
    for (let b = 0; b < 5; b++) {
      const m = new THREE.Mesh(bubbleGeo, bubbleMat);
      const ox = tPos.x + Math.cos(b * 1.4) * 0.08;
      const oz = tPos.z + Math.sin(b * 1.4) * 0.08;
      m.position.set(ox, 0.08, oz);
      tankBubblesGroup.add(m);
      tankBubbles.push({
        mesh: m,
        x: ox,
        z: oz,
        baseY: 0.06,
        spanY: 0.38,
        phase: (b * 0.2 + tIdx * 0.35) % 1,
      });
    }
  });

  disposables.push(
    spriteTex,
    dustGeo,
    dustMat,
    mistGeo,
    mistMat,
    bubbleGeo,
    bubbleMat,
  );

  return {
    dustPoints,
    dustPositions,
    dustSeeds,
    dustMat,
    mistHazeGroup,
    mistPuffs,
    mistMat,
    tankBubblesGroup,
    tankBubbles,
    bubbleMat,
  };
}
