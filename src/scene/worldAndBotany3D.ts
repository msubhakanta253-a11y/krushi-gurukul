import * as THREE from 'three';

export interface SoilHeatmapUniforms {
  uWet: { value: number };
  uSpread: { value: number };
  uModeHeatmap: { value: number };
  uWaterTable: { value: number };
  uTime: { value: number };
}

/**
 * Extends a soil horizon MeshStandardMaterial with a physical spatial moisture wetting-bulb
 * shader + scientific moisture heatmap isolines across the exposed 3D cutaway faces.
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
    uTime: { value: 0.0 },
  };

  mat.customProgramCacheKey = () => `soil-heatmap-${horizonKey}-v1`;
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
       uniform float uTime;
      ` +
      shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
         // Compute lateral distance to nearest drip row (x = +/-1.05, +/-2.25) & emitter (z spacing 0.74)
         float absX = abs(vSoilWorldPos.x);
         float distX = min(abs(absX - 1.05), abs(absX - 2.25));
         float zWrapped = abs(mod(vSoilWorldPos.z + 2.22, 0.74) - 0.37);
         float spreadNorm = max(0.55, uSpread);
         float radial = length(vec2(distX / spreadNorm, zWrapped / (0.85 + 0.25 * spreadNorm)));
         float bulb = exp(-radial * radial * 4.4);

         // Horizon-calibrated local moisture field
         float horizonBias = ${
           horizonKey === 'topsoil'
             ? 'mix(0.75, 1.18, vSoilNormY)'
             : horizonKey === 'loam'
               ? 'mix(0.85, 1.12, bulb)'
               : 'mix(0.72, 1.15, 1.0 - vSoilNormY)'
         };
         float localWet = clamp(uWet * (0.58 + 0.62 * bulb) * horizonBias, 0.0, 1.0);

         ${
           horizonKey === 'subsoil'
             ? `float wtBand = smoothstep(uWaterTable + 0.14, max(0.0, uWaterTable - 0.04), vSoilNormY) * step(0.05, uWaterTable);
                localWet = max(localWet, wtBand * 0.96);`
             : ''
         }

         if (uModeHeatmap < 0.5) {
           // Natural soil wetting-bulb darkening & slight sheen contrast
           float wetDarken = mix(1.06, 0.56, localWet);
           diffuseColor.rgb *= wetDarken;
         } else {
           // Scientific finite-element moisture heatmap (amber dry -> teal moist -> cyan saturated)
           vec3 dryCol = vec3(0.74, 0.34, 0.10);
           vec3 optCol = vec3(0.06, 0.58, 0.52);
           vec3 satCol = vec3(0.22, 0.76, 0.96);
           vec3 heatCol = localWet < 0.52
             ? mix(dryCol, optCol, localWet / 0.52)
             : mix(optCol, satCol, (localWet - 0.52) / 0.48);

           // Animated capillary equipotential isoline contours
           float contourPhase = fract(localWet * 5.0 - uTime * 0.18);
           float isoline = smoothstep(0.07, 0.0, abs(contourPhase - 0.5));
           heatCol += vec3(0.32, 0.92, 0.86) * isoline * (0.28 + 0.35 * localWet);

           diffuseColor.rgb = mix(diffuseColor.rgb * 0.42, heatCol, 0.72);
         }
        `,
      );
  };

  return uniforms;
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
 * Builds a crisp mini OLED readout screen mounted on a 3D soil sensor probe head.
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

      ctx.fillStyle = isSelected ? '#0b2924' : '#0b1411';
      ctx.fillRect(0, 0, 256, 128);

      ctx.strokeStyle = isSelected ? '#5eead4' : '#2dd4bf';
      ctx.lineWidth = isSelected ? 6 : 4;
      ctx.strokeRect(3, 3, 250, 122);

      ctx.fillStyle = '#94a3b8';
      ctx.font = 'bold 24px "Source Code Pro", monospace';
      ctx.textAlign = 'left';
      ctx.fillText(`${id} · ${depthCm}cm`, 16, 34);

      ctx.fillStyle = '#5eead4';
      ctx.font = 'bold 42px "Source Code Pro", monospace';
      ctx.fillText(`${vwcPct.toFixed(1)}%`, 16, 82);

      ctx.fillStyle = '#fb923c';
      ctx.font = 'bold 22px "Source Code Pro", monospace';
      ctx.fillText(`EC ${ecDsM.toFixed(1)}  ${tempC.toFixed(0)}°C`, 16, 114);

      texture.needsUpdate = true;
    },
  };

  return handle;
}

/**
 * Generates an heirloom-ribbed tomato fruit geometry (with subtle 5-lobe longitudinal ridges).
 */
export function createRibbedTomatoGeometry(): THREE.BufferGeometry {
  const geo = new THREE.SphereGeometry(0.025, 16, 12);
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
    const r = i % 2 === 0 ? 0.015 : 0.0055;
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
 * Generates a 4-lobed bell pepper geometry tapering nicely toward the blossom end.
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
  const bodyGeo = new THREE.SphereGeometry(0.013, 8, 8);
  bodyGeo.scale(0.85, 0.85, 1.45);
  const stripeGeo = new THREE.CylinderGeometry(0.0115, 0.0115, 0.01, 8);
  stripeGeo.rotateX(Math.PI / 2);
  const wingGeo = new THREE.PlaneGeometry(0.02, 0.011);
  wingGeo.translate(0.01, 0, 0);

  const yellowMat = new THREE.MeshStandardMaterial({
    color: 0xfacc15,
    emissive: 0x713f12,
    emissiveIntensity: 0.2,
    roughness: 0.45,
  });
  const blackMat = new THREE.MeshStandardMaterial({
    color: 0x18181b,
    roughness: 0.65,
  });
  const wingMat = new THREE.MeshBasicMaterial({
    color: 0xf8fafc,
    transparent: true,
    opacity: 0.62,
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
      head.position.z = 0.016;

      const wingL = new THREE.Mesh(wingGeo, wingMat);
      wingL.position.set(0.004, 0.01, 0);
      const wingR = new THREE.Mesh(wingGeo, wingMat);
      wingR.position.set(-0.004, 0.01, 0);
      wingR.rotation.y = Math.PI;

      beeGroup.add(body, stripe, head, wingL, wingR);
      group.add(beeGroup);

      bees.push({
        group: beeGroup,
        wingL,
        wingR,
        centerX: bx,
        centerZ: zAnchors[(bIdx + k) % zAnchors.length],
        baseY: 0.42 + k * 0.14,
        radius: 0.22 + (idx % 3) * 0.06,
        phase: idx * 1.17,
        speed: 1.3 + (idx % 3) * 0.25,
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
  const shaftGeo = new THREE.CylinderGeometry(0.011, 0.011, 0.17, 8);
  const headGeo = new THREE.ConeGeometry(0.028, 0.065, 10);

  const makeArrow = (mat: THREE.Material) => {
    const g = new THREE.Group();
    const shaft = new THREE.Mesh(shaftGeo, mat);
    shaft.position.y = -0.02;
    const head = new THREE.Mesh(headGeo, mat);
    head.position.y = 0.095;
    g.add(shaft, head);
    return g;
  };

  // 1. Transpiration Up-Arrows above canopy (ETc)
  const transpirationGroup = new THREE.Group();
  const transpirationMat = new THREE.MeshBasicMaterial({
    color: 0x5eead4,
    transparent: true,
    opacity: 0.56,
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
    opacity: 0.72,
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

  // 3. Subsurface French Drain Outflow Arrows (+Z emerging from drain pipe ends)
  const drainageGroup = new THREE.Group();
  const drainageMat = new THREE.MeshBasicMaterial({
    color: 0xfb923c,
    transparent: true,
    opacity: 0.78,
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

function createResearchFarmGroundTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 1024;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  // Base fertile meadow valley grass
  ctx.fillStyle = '#18261e';
  ctx.fillRect(0, 0, size, size);

  let seed = 9182;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  // Subtle organic turf & field blotches
  for (let i = 0; i < 420; i++) {
    ctx.fillStyle = rand() > 0.5 ? '#1f3126' : '#131f18';
    ctx.globalAlpha = 0.28 + rand() * 0.25;
    ctx.beginPath();
    ctx.arc(rand() * size, rand() * size, 12 + rand() * 38, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Exterior cultivated trial plots (left, right, and far rear zones in UV space)
  const drawTrialPlot = (x: number, y: number, w: number, h: number) => {
    ctx.fillStyle = '#241b15';
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = '#34271e';
    ctx.lineWidth = 4;
    ctx.strokeRect(x, y, w, h);
    // Furrow rows inside trial plot
    for (let fy = y + 12; fy < y + h - 8; fy += 18) {
      ctx.fillStyle = '#33251b';
      ctx.fillRect(x + 8, fy, w - 16, 7);
    }
  };
  drawTrialPlot(90, 120, 220, 250);
  drawTrialPlot(714, 120, 220, 250);
  drawTrialPlot(90, 620, 220, 240);
  drawTrialPlot(714, 620, 220, 240);

  // Gravel farm access road running along front/side station perimeter
  ctx.fillStyle = '#2b302c';
  ctx.fillRect(0, 770, size, 88);
  ctx.fillStyle = '#252926';
  ctx.fillRect(468, 560, 88, 220);

  // Pebble texture on gravel road
  for (let i = 0; i < 1600; i++) {
    ctx.fillStyle = rand() > 0.5 ? '#444c46' : '#1d211f';
    ctx.globalAlpha = 0.4;
    ctx.fillRect(rand() * size, 770 + rand() * 88, 2 + rand() * 3, 2 + rand() * 3);
  }
  ctx.globalAlpha = 1;

  // Concrete research pit apron centered under cutaway slab
  ctx.fillStyle = '#222b26';
  ctx.fillRect(390, 410, 244, 204);
  ctx.strokeStyle = '#3e5248';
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
): { group: THREE.Group; soilGroundMat: THREE.MeshStandardMaterial } {
  const group = new THREE.Group();
  const groundTex = createResearchFarmGroundTexture(anisotropy);

  const terrainGeo = new THREE.PlaneGeometry(52, 52, 24, 24);
  // Subtle outer valley berm elevation starting smoothly beyond radius 11m
  const tPos = terrainGeo.attributes.position;
  for (let i = 0; i < tPos.count; i++) {
    const vx = tPos.getX(i);
    const vy = tPos.getY(i);
    const r = Math.hypot(vx, vy);
    if (r > 11.0) {
      const lift = Math.min(1.6, Math.pow((r - 11.0) / 14.0, 1.4) * 1.45);
      const undulation = Math.sin(vx * 0.35) * Math.cos(vy * 0.32) * 0.24;
      tPos.setZ(i, lift + undulation);
    }
  }
  terrainGeo.computeVertexNormals();

  const soilGroundMat = new THREE.MeshStandardMaterial({
    map: groundTex,
    roughness: 0.94,
    metalness: 0.04,
  });
  const terrainMesh = new THREE.Mesh(terrainGeo, soilGroundMat);
  terrainMesh.rotation.x = -Math.PI / 2;
  terrainMesh.position.y = -1.24;
  terrainMesh.receiveShadow = true;
  group.add(terrainMesh);

  // Concrete pedestal plinth directly beneath the cutaway soil block
  const padGeo = new THREE.BoxGeometry(slabW + 0.56, 0.08, slabD + 0.56);
  const padMat = new THREE.MeshStandardMaterial({
    color: 0x26312b,
    roughness: 0.85,
    metalness: 0.08,
  });
  const padMesh = new THREE.Mesh(padGeo, padMat);
  padMesh.position.set(0, -1.2, 0);
  padMesh.receiveShadow = true;
  group.add(padMesh);

  // Exterior perimeter post-and-rail wooden station fence (radius ~9.8m)
  const postGeo = new THREE.CylinderGeometry(0.055, 0.065, 0.78, 6);
  postGeo.translate(0, 0.39, 0);
  const railGeo = new THREE.BoxGeometry(2.4, 0.05, 0.04);
  const woodMat = new THREE.MeshStandardMaterial({
    color: 0x5c4330,
    roughness: 0.9,
    metalness: 0.02,
  });

  const fencePositions: Array<[number, number, number]> = [];
  const fenceR = 9.8;
  const postsPerSide = 8;
  for (let i = 0; i < postsPerSide; i++) {
    const t = -fenceR + (i / (postsPerSide - 1)) * fenceR * 2;
    fencePositions.push([t, -fenceR, 0]);
    if (Math.abs(t) > 1.5) fencePositions.push([t, fenceR, 0]); // leave front driveway gate open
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

  // Low-poly exterior crop tufts seeded inside the 4 outer trial plots
  const tuftGeo = new THREE.ConeGeometry(0.14, 0.24, 6);
  tuftGeo.translate(0, 0.12, 0);
  const tuftMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.78,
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
        dummy.rotation.set(0, (r + c) * 0.6, 0);
        const s = 0.85 + ((r * 3 + c) % 4) * 0.12;
        dummy.scale.set(s, s, s);
        dummy.updateMatrix();
        tufts.setMatrixAt(tIdx, dummy.matrix);
        col.setHSL(0.38 + ((r + c) % 3) * 0.02, 0.44, 0.24 + (r % 2) * 0.04);
        tufts.setColorAt(tIdx, col);
        tIdx++;
      }
    }
  });
  tufts.instanceMatrix.needsUpdate = true;
  if (tufts.instanceColor) tufts.instanceColor.needsUpdate = true;
  tufts.computeBoundingSphere();
  group.add(tufts);

  disposables.push(
    groundTex,
    terrainGeo,
    soilGroundMat,
    padGeo,
    padMat,
    postGeo,
    railGeo,
    woodMat,
    tuftGeo,
    tuftMat,
  );
  return { group, soilGroundMat };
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

  // 1. Drifting Sunbeam Dust Motes inside Polyhouse
  const dustCount = 84;
  const dustPositions = new Float32Array(dustCount * 3);
  const dustSeeds = new Float32Array(dustCount * 3);
  for (let i = 0; i < dustCount; i++) {
    const x = ((i * 37) % 100) / 100 * (polyW * 1.6) - polyW * 0.8;
    const y = 0.25 + (((i * 53) % 100) / 100) * (polyH + 0.3);
    const z = ((i * 71) % 100) / 100 * (polyD * 1.7) - polyD * 0.85;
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
    size: 0.055,
    transparent: true,
    opacity: 0.42,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const dustPoints = new THREE.Points(dustGeo, dustMat);
  dustPoints.frustumCulled = false;

  // 2. Interior Volumetric Fogger Mist Cloud Puffs
  const mistHazeGroup = new THREE.Group();
  const mistGeo = new THREE.SphereGeometry(0.48, 10, 8);
  const mistMat = new THREE.MeshBasicMaterial({
    color: 0xd1fae5,
    transparent: true,
    opacity: 0.09,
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

  // 3. Effervescent Nutrient Micro-Bubbles in A/B Tanks & Sump
  const tankBubblesGroup = new THREE.Group();
  const bubbleGeo = new THREE.SphereGeometry(0.014, 6, 6);
  const bubbleMat = new THREE.MeshBasicMaterial({
    color: 0x99f6e4,
    transparent: true,
    opacity: 0.72,
  });
  const tankBubbles: AtmosphereParticleRig['tankBubbles'] = [];
  // Tank A (-2.98, -2.12), Tank B (-2.98, -1.68)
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
