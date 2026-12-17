import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import {
  CameraPreset,
  PhysicsSnapshot,
  PlantTelemetry,
  SensorNodeTelemetry,
  SimulationState,
  SoilTypeId,
} from '../types/classroom';
import {
  computePlantTelemetry,
  computeProbeReadings,
  SENSOR_NODE_SPECS,
} from '../data/agronomyData';
import { createInitialPhysics, SOIL_PROFILES } from '../simulation/soilPhysics';
import {
  buildBotanicalRootsInstanced,
  buildSoilClastsInstancedMesh,
  createSoilTexturesForType,
  SoilTextureSet,
} from './soilProfile3D';
import {
  AtmosphereParticleRig,
  attachBedWetRingShader,
  attachFoliageSubsurfaceShader,
  attachSoilHeatmapShader,
  BedWetUniforms,
  buildAtmosphereParticles,
  buildFarmLandscape,
  buildFluxArrowsRig,
  buildPollinatorBees,
  buildRealisticTreesInstanced,
  createLobedPepperGeometry,
  createOrganicStemGeometry,
  createPillowRoofSlopeGeometry,
  createProbeOledDisplay,
  createRibbedTomatoGeometry,
  createSerratedTomatoLeafGeometry,
  createStarCalyxGeometry,
  createTrussPeduncleGeometry,
  FluxArrowsRig,
  FoliageSubsurfaceUniforms,
  PollinatorBee,
  ProbeOledHandle,
  SoilHeatmapUniforms,
  WindUniforms,
} from './worldAndBotany3D';
import {
  createConcreteMaps,
  createContactShadowTexture,
  createDetailedTomatoLeafTexture,
  createGalvanizedSteelMaps,
  createOutdoorEnvironmentMap,
  createPolyfilmNormalMap,
  createRaisedBedSoilMaps,
  createSilverMulchMaps,
  createWovenWeedMatMaps,
} from './pbrMaterials';

// Pre-allocated math helpers (zero GC in render loop)
const _vec3A = new THREE.Vector3();
const _sph = new THREE.Spherical();
const _colorTmp = new THREE.Color();
const _dummyObj = new THREE.Object3D();

// Default camera spherical angles matching ORBIT: 36° / 24°
const DEFAULT_YAW_RAD = 0.628; // ~36 deg
const DEFAULT_PITCH_RAD = 0.42; // ~24 deg
const DEFAULT_DISTANCE = 8.15;
const DEFAULT_TARGET = new THREE.Vector3(0, 0.35, 0);

// Expanded 4-bed × 6-plant (24-plant) commercial polyhouse dimensions
const BED_XS = [-2.25, -1.05, 1.05, 2.25] as const;
const PLANT_ZS = [-1.85, -1.11, -0.37, 0.37, 1.11, 1.85] as const;
const SLAB_W = 6.2;
const SLAB_D = 4.7;
const POLY_W = 3.32;
const POLY_D = 2.45;
const POLY_H = 1.48;
const POLY_RIDGE = 2.52;

function isSoftwareWebGLContext(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  try {
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) ?? '');
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return false;
  }
}

function createGridFloorTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#141b17';
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = '#1f2b24';
  ctx.lineWidth = 1;
  const minor = size / 8;
  for (let i = 0; i <= 8; i++) {
    const p = i * minor;
    ctx.beginPath();
    ctx.moveTo(p, 0);
    ctx.lineTo(p, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, p);
    ctx.lineTo(size, p);
    ctx.stroke();
  }

  ctx.strokeStyle = '#2e3d34';
  ctx.lineWidth = 2;
  ctx.strokeRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = anisotropy;
  return tex;
}

function createSoilTexture(
  baseHex: string,
  speckHexA: string,
  speckHexB: string,
  anisotropy: number,
): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  let seed = 1337;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 0.8 + rand() * 2.4;
    ctx.fillStyle = rand() > 0.5 ? speckHexA : speckHexB;
    ctx.globalAlpha = 0.18 + rand() * 0.25;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1.5);
  tex.anisotropy = anisotropy;
  return tex;
}

function createInsectNetTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = 'rgba(203, 213, 225, 0.55)';
  ctx.lineWidth = 1.2;
  const step = 8;
  for (let i = 0; i <= size; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, i);
    ctx.lineTo(size, i);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(16, 6);
  tex.anisotropy = anisotropy;
  return tex;
}

function createLeafTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#e2f5ea';
  ctx.fillRect(0, 0, size, size);

  // Midrib & lateral veins
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.32)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size);
  ctx.lineTo(size * 0.5, 0);
  ctx.stroke();

  ctx.lineWidth = 1.2;
  for (let y = 16; y < size - 8; y += 18) {
    ctx.beginPath();
    ctx.moveTo(size * 0.5, y);
    ctx.lineTo(size * 0.12, y - 12);
    ctx.moveTo(size * 0.5, y);
    ctx.lineTo(size * 0.88, y - 12);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  return tex;
}

function createCoolingPadTexture(anisotropy: number): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#3c2e24';
  ctx.fillRect(0, 0, size, size);
  ctx.strokeStyle = '#5c4636';
  ctx.lineWidth = 2;
  for (let i = -size; i < size * 2; i += 10) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + size, size);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(i + size, 0);
    ctx.lineTo(i, size);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 2);
  tex.anisotropy = anisotropy;
  return tex;
}

function createBotanicalLeafGeometry(
  width: number,
  length: number,
  arch = 0.022,
  cup = 0.012,
): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.bezierCurveTo(width * 0.58, length * 0.18, width * 0.66, length * 0.62, 0, length);
  shape.bezierCurveTo(-width * 0.66, length * 0.62, -width * 0.58, length * 0.18, 0, 0);

  const geo = new THREE.ShapeGeometry(shape, 5);
  // Rotate so leaf grows outward along +Z in local space, lying mostly horizontal
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    // z goes from 0 (base) to -length (tip) after rotateX(-PI/2)
    const t = Math.min(1, Math.max(0, -z / Math.max(0.001, length)));
    const wNorm = Math.min(1, Math.abs(x) / Math.max(0.001, width * 0.5));
    // Natural midrib arch + edge cupping
    const y = Math.sin(t * Math.PI) * arch - t * t * arch * 0.85 + wNorm * wNorm * cup;
    pos.setY(i, y);
  }
  geo.computeVertexNormals();
  return geo;
}

interface DropletItem {
  mesh: THREE.Mesh;
  ripple: THREE.Mesh;
  rippleMat: THREE.MeshBasicMaterial;
  bx: number;
  pz: number;
  phaseOffset: number;
}

interface PlantItem {
  id: string;
  bedIndex: number;
  slotIndex: number;
  group: THREE.Group;
  hitMesh: THREE.Mesh;
  phaseOffset: number;
  baseScale: number;
  foliageGroup: THREE.Group;
  leaves: Array<{ mesh: THREE.Mesh; baseRotX: number }>;
  flowersGroup?: THREE.Group;
  fruitsGroup?: THREE.Group;
  trellisTwine?: THREE.Mesh;
  cropKind: 'tomato' | 'lettuce' | 'pepper';
}

interface SensorItem {
  id: string;
  label: string;
  zone: string;
  group: THREE.Group;
  beacon: THREE.Mesh;
  hitMesh: THREE.Mesh;
  basePos: readonly [number, number, number];
  subRod: THREE.Mesh;
  oled: ProbeOledHandle;
  depthCm: number;
}

export interface AgriSceneCallbacks {
  onOrbitChange?: (yawDeg: number, pitchDeg: number) => void;
  onUserOrbitStart?: () => void;
  onSensorSelect?: (sensor: SensorNodeTelemetry | null) => void;
  onPlantSelect?: (plant: PlantTelemetry | null) => void;
  onContextError?: () => void;
}

export class AgriSceneManager {
  private container: HTMLElement;
  private callbacks: AgriSceneCallbacks;
  private isSoftwareGl: boolean;
  private renderer: THREE.WebGLRenderer;
  private composer: EffectComposer | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private outputPass: OutputPass | null = null;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private controls: OrbitControls;
  private clock: THREE.Clock;
  private raycaster = new THREE.Raycaster();
  private pointer = new THREE.Vector2();

  private frameId = 0;
  private disposed = false;
  private simState: SimulationState;
  private physics: PhysicsSnapshot;
  private simAnimTime = 0;
  private currentSoilTotalDepth = 0.53;
  private prevModelId: string | null = null;

  // Camera transition state
  private camAnimating = false;
  private camTargetPos = new THREE.Vector3();
  private camTargetLook = new THREE.Vector3().copy(DEFAULT_TARGET);

  // Scene groups & meshes
  private rootGroup = new THREE.Group();
  private floorMesh!: THREE.Mesh;
  private soilGroup = new THREE.Group();
  private topsoilMesh!: THREE.Mesh;
  private loamMesh!: THREE.Mesh;
  private subsoilMesh!: THREE.Mesh;
  private bedrockMesh!: THREE.Mesh;
  private soilTopCap!: THREE.Mesh;
  private soilEdgeLines!: THREE.LineSegments;
  private horizonSeamTop!: THREE.LineLoop;
  private horizonSeamMid!: THREE.LineLoop;
  private horizonSeamBot!: THREE.LineLoop;
  private seamTopMat!: THREE.LineBasicMaterial;
  private seamMidMat!: THREE.LineBasicMaterial;
  private seamBotMat!: THREE.LineBasicMaterial;
  private waterTableMesh!: THREE.Mesh;
  private waterTableMat!: THREE.MeshPhysicalMaterial;
  private depthMarkersGroup = new THREE.Group();
  private rulerPlate!: THREE.Mesh;
  private plaqueTop!: THREE.Mesh;
  private plaqueLoam!: THREE.Mesh;
  private plaqueSub!: THREE.Mesh;
  private plaqueBedrock!: THREE.Mesh;
  private soilClastsMesh!: THREE.InstancedMesh;
  private soilClastsBase: Array<{
    x: number;
    normY: number;
    z: number;
    sx: number;
    sy: number;
    sz: number;
    rot: number;
  }> = [];
  private drainPipesGroup = new THREE.Group();
  private drainWaterMat!: THREE.MeshPhysicalMaterial;
  private soilTextureCache: Partial<Record<SoilTypeId, SoilTextureSet>> = {};
  private activeSoilTextureType: SoilTypeId | null = null;
  private maxAniso = 1;
  private lastClastsDepth = -1;
  private cisternSightMesh!: THREE.Mesh;
  private pvLedMat!: THREE.MeshBasicMaterial;

  private moisturePlumesGroup = new THREE.Group();
  private moisturePlumes: THREE.Mesh[] = [];
  private moistureCorePlumes: THREE.Mesh[] = [];
  private plumeCoreMat!: THREE.MeshPhysicalMaterial;
  private infiltrationGroup = new THREE.Group();
  private infiltrationDrops: Array<{ mesh: THREE.Mesh; phaseOffset: number; bx: number; pz: number }> = [];
  private infiltrationMat!: THREE.MeshBasicMaterial;
  private leachingGroup = new THREE.Group();
  private leachingDrops: Array<{ mesh: THREE.Mesh; phaseOffset: number; bx: number; pz: number }> = [];
  private leachingMat!: THREE.MeshBasicMaterial;

  // Atmospheric sky dome, celestial orb, volumetric beams, and lighting rig
  private skyMat!: THREE.ShaderMaterial;
  private celestialOrb!: THREE.Mesh;
  private celestialMat!: THREE.MeshBasicMaterial;
  private sunBeamsGroup = new THREE.Group();
  private sunBeamMat!: THREE.MeshBasicMaterial;
  private ledConesGroup = new THREE.Group();
  private ledConeMat!: THREE.MeshBasicMaterial;
  private anemometerRotor!: THREE.Group;
  private windVaneRotor!: THREE.Group;
  private hemiLight!: THREE.HemisphereLight;
  private keyLight!: THREE.DirectionalLight;
  private fillLight!: THREE.DirectionalLight;
  private rimLight!: THREE.PointLight;
  private growSpotLight!: THREE.PointLight;
  private rainLines!: THREE.LineSegments;
  private rainPositions!: Float32Array;
  private rainSeeds!: Float32Array;

  // Model-specific assemblies
  private raisedBedsGroup = new THREE.Group();
  private nftChannelsGroup = new THREE.Group();
  private nftWaterMat!: THREE.MeshPhysicalMaterial;
  private furrowBedsGroup = new THREE.Group();
  private dripPipesGroup = new THREE.Group();
  private droplets: DropletItem[] = [];

  private tomatoPlantsGroup = new THREE.Group();
  private lettucePlantsGroup = new THREE.Group();
  private pepperPlantsGroup = new THREE.Group();
  private animatedPlants: PlantItem[] = [];
  private foliageMat!: THREE.MeshPhysicalMaterial;
  private crownMat!: THREE.MeshPhysicalMaterial;
  private lowerLeafMat!: THREE.MeshPhysicalMaterial;
  private foliageSssUniforms: FoliageSubsurfaceUniforms | null = null;
  private crownSssUniforms: FoliageSubsurfaceUniforms | null = null;
  private lowerLeafSssUniforms: FoliageSubsurfaceUniforms | null = null;
  private envMaps: {
    day: THREE.Texture | null;
    golden: THREE.Texture | null;
    night: THREE.Texture | null;
  } = { day: null, golden: null, night: null };
  private activeEnvPhase: 'day' | 'golden' | 'night' = 'day';
  private tomatoFruitMat!: THREE.MeshPhysicalMaterial;
  private tomatoTrussMats: THREE.MeshPhysicalMaterial[] = [];
  private pepperFruitMat!: THREE.MeshPhysicalMaterial;
  private flowerMat!: THREE.MeshStandardMaterial;
  private bedWetUniforms!: BedWetUniforms;
  private grassWindUniform: WindUniforms | null = null;
  private treeWindUniform: WindUniforms | null = null;
  private pollinatorsGroup = new THREE.Group();
  private pollinatorBees: PollinatorBee[] = [];
  private nftBubblesGroup = new THREE.Group();
  private nftBubbles: Array<{ mesh: THREE.Mesh; bx: number; phase: number }> = [];

  private rootsGroup = new THREE.Group();
  private rootsMesh!: THREE.InstancedMesh;
  private rootsMat!: THREE.MeshStandardMaterial;
  private polyhouseGroup = new THREE.Group();
  private glazingMat!: THREE.MeshPhysicalMaterial;
  private atmosphereRig!: AtmosphereParticleRig;
  private padWaterGroup = new THREE.Group();
  private padWaterDrops: Array<{ mesh: THREE.Mesh; px: number; phase: number }> = [];
  private ridgeVentFlap!: THREE.Group;
  private shadeNetMesh!: THREE.Mesh;
  private fanBlades: THREE.Group[] = [];
  private hafFanBlades: THREE.Group[] = [];
  private fanLouvers: THREE.Mesh[] = [];
  private sideCurtains: THREE.Mesh[] = [];
  private sideCrankBars: THREE.Mesh[] = [];
  private foggerGroup = new THREE.Group();
  private foggerDrops: Array<{ mesh: THREE.Mesh; bx: number; pz: number; phase: number }> = [];
  private airflowGroup = new THREE.Group();
  private airflowStreams: Array<{ mesh: THREE.Mesh; bx: number; phase: number; y: number }> = [];
  private ventPlumesGroup = new THREE.Group();
  private ventPlumes: Array<{ mesh: THREE.Mesh; bz: number; phase: number }> = [];
  private growLightsGroup = new THREE.Group();
  private growStripMat!: THREE.MeshStandardMaterial;
  private trellisWiresGroup = new THREE.Group();
  private fertigationGroup = new THREE.Group();
  private co2StatusMat!: THREE.MeshStandardMaterial;

  private sensorsGroup = new THREE.Group();
  private sensors: SensorItem[] = [];
  private sensorSelectRing!: THREE.Mesh;
  private plantSelectRing!: THREE.Mesh;
  private hoverRing!: THREE.Mesh;
  private hoveredSensorId: string | null = null;
  private hoveredPlantId: string | null = null;
  private selectedSensorId: string | null = null;
  private selectedPlantId: string | null = null;
  private prevSoilTransparent: boolean | null = null;

  // Shared reactive materials & soil heatmap uniforms
  private topsoilMat!: THREE.MeshStandardMaterial;
  private loamMat!: THREE.MeshStandardMaterial;
  private subsoilMat!: THREE.MeshStandardMaterial;
  private topsoilShaderUniforms!: SoilHeatmapUniforms;
  private loamShaderUniforms!: SoilHeatmapUniforms;
  private subsoilShaderUniforms!: SoilHeatmapUniforms;
  private fluxRig!: FluxArrowsRig;
  private bedrockMat!: THREE.MeshStandardMaterial;
  private soilTopCapMat!: THREE.MeshStandardMaterial;
  private soilEdgeMat!: THREE.LineBasicMaterial;
  private plumeMat!: THREE.MeshPhysicalMaterial;
  private bedMat!: THREE.MeshStandardMaterial;
  private bedTrimMat!: THREE.LineBasicMaterial;

  private disposables: Array<{ dispose: () => void }> = [];
  private resizeObserver: ResizeObserver;
  private pointerDownPos = { x: 0, y: 0 };
  private lastHoverCheck = 0;

  constructor(
    container: HTMLElement,
    initialState: SimulationState,
    initialPhysics?: PhysicsSnapshot,
    callbacks: AgriSceneCallbacks = {},
  ) {
    this.container = container;
    this.simState = { ...initialState };
    this.physics =
      initialPhysics ?? createInitialPhysics(initialState.soilType, initialState.modelId);
    this.callbacks = callbacks;
    this.clock = new THREE.Clock();

    const width = Math.max(container.clientWidth, 320);
    const height = Math.max(container.clientHeight, 240);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    const gl = this.renderer.getContext();
    this.isSoftwareGl = isSoftwareWebGLContext(gl);

    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    this.renderer.setPixelRatio(
      this.isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2),
    );
    this.renderer.setSize(width, height);
    this.renderer.domElement.style.display = 'block';
    this.renderer.shadowMap.enabled = !this.isSoftwareGl;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(this.renderer.domElement);

    this.renderer.domElement.addEventListener('webglcontextlost', this.handleContextLost);

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x131a16);
    this.scene.fog = new THREE.FogExp2(0x131a16, 0.011);

    // Outdoor sky & ground bounce IBL environment (only on hardware contexts supporting half-float render targets)
    const hasHalfFloatFbo =
      !this.isSoftwareGl &&
      (this.renderer.extensions.has('EXT_color_buffer_float') ||
        this.renderer.extensions.has('EXT_color_buffer_half_float'));

    if (hasHalfFloatFbo) {
      try {
        const dayEnv = createOutdoorEnvironmentMap(this.renderer, this.disposables, 'day');
        const goldenEnv = createOutdoorEnvironmentMap(this.renderer, this.disposables, 'golden');
        const nightEnv = createOutdoorEnvironmentMap(this.renderer, this.disposables, 'night');
        if (dayEnv) {
          this.envMaps = { day: dayEnv, golden: goldenEnv ?? dayEnv, night: nightEnv ?? dayEnv };
          this.scene.environment = dayEnv;
          this.scene.environmentIntensity = 0.82;
        } else {
          const pmremGenerator = new THREE.PMREMGenerator(this.renderer);
          const roomEnv = new RoomEnvironment();
          const envTex = pmremGenerator.fromScene(roomEnv, 0.04).texture;
          this.envMaps = { day: envTex, golden: envTex, night: envTex };
          this.scene.environment = envTex;
          this.scene.environmentIntensity = 0.72;
          this.disposables.push(envTex);
          roomEnv.dispose();
          pmremGenerator.dispose();
        }
      } catch {
        this.scene.environment = null;
      }
    }

    this.camera = new THREE.PerspectiveCamera(42, width / height, 0.1, 130);
    this.setCameraFromAngles(DEFAULT_YAW_RAD, DEFAULT_PITCH_RAD, DEFAULT_DISTANCE);

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.target.copy(DEFAULT_TARGET);
    this.controls.enableDamping = !this.isSoftwareGl;
    this.controls.dampingFactor = 0.07;
    this.controls.minDistance = 1.4;
    this.controls.maxDistance = 15.5;
    this.controls.minPolarAngle = 0.08;
    this.controls.maxPolarAngle = Math.PI * 0.56;
    this.controls.enablePan = true;
    this.controls.update();

    this.controls.addEventListener('start', () => {
      this.camAnimating = false;
      this.callbacks.onUserOrbitStart?.();
    });
    this.controls.addEventListener('change', this.emitOrbitMetrics);

    this.setupLighting();

    const maxAniso = this.renderer.capabilities.getMaxAnisotropy();
    this.maxAniso = maxAniso;
    this.scene.add(this.rootGroup);
    this.buildAtmosphereSky();
    this.buildFloor(maxAniso);
    this.buildSoilCutaway(maxAniso);
    this.buildMoisturePlumes();
    this.buildBedPresetsAndDrip(maxAniso);
    this.buildCropAssemblies(maxAniso);
    this.buildRootMesh();
    this.buildPolyhouseStructure(maxAniso);
    this.buildStationProps(maxAniso);
    this.buildSensorNodes(maxAniso);

    this.applySimulationState(this.simState);
    this.emitOrbitMetrics();

    this.initVerifiedComposer(width, height);

    const dom = this.renderer.domElement;
    dom.addEventListener('pointerdown', this.handlePointerDown);
    dom.addEventListener('pointerup', this.handlePointerUp);
    dom.addEventListener('pointermove', this.handlePointerMove);
    dom.addEventListener('pointerleave', this.handlePointerLeave);

    this.resizeObserver = new ResizeObserver(() => this.refreshLayout());
    this.resizeObserver.observe(container);

    this.tick();
  }

  private disableComposer() {
    this.bloomPass?.dispose();
    this.outputPass?.dispose();
    this.composer?.dispose();
    this.bloomPass = null;
    this.outputPass = null;
    this.composer = null;
    this.renderer.setRenderTarget(null);
  }

  private initVerifiedComposer(width: number, height: number) {
    const canHalfFloatFbo =
      !this.isSoftwareGl &&
      this.renderer.capabilities.isWebGL2 &&
      (this.renderer.extensions.has('EXT_color_buffer_float') ||
        this.renderer.extensions.has('EXT_color_buffer_half_float'));

    if (!canHalfFloatFbo) return;

    try {
      const composer = new EffectComposer(this.renderer);
      composer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      composer.setSize(width, height);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const bloomPass = new UnrealBloomPass(
        new THREE.Vector2(Math.max(1, Math.floor(width / 2)), Math.max(1, Math.floor(height / 2))),
        0.09,
        0.25,
        0.97,
      );
      const outputPass = new OutputPass();
      composer.addPass(bloomPass);
      composer.addPass(outputPass);

      this.composer = composer;
      this.bloomPass = bloomPass;
      this.outputPass = outputPass;

      // Render one verification frame and check GL errors + non-black pixels
      const gl = this.renderer.getContext();
      while (gl.getError() !== gl.NO_ERROR) {
        // Clear any prior GL error flags
      }
      composer.render();
      const glErr = gl.getError();

      const drawW = this.renderer.domElement.width;
      const drawH = this.renderer.domElement.height;
      const centerPx = new Uint8Array(4);
      const skyPx = new Uint8Array(4);
      gl.readPixels(
        Math.max(0, Math.floor(drawW * 0.5)),
        Math.max(0, Math.floor(drawH * 0.5)),
        1,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        centerPx,
      );
      gl.readPixels(
        Math.max(0, Math.min(drawW - 1, 8)),
        Math.max(0, drawH - 9),
        1,
        1,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        skyPx,
      );

      const centerLuma = centerPx[0] + centerPx[1] + centerPx[2];
      const skyLuma = skyPx[0] + skyPx[1] + skyPx[2];
      if (glErr !== gl.NO_ERROR || (centerLuma === 0 && skyLuma === 0)) {
        this.disableComposer();
        this.renderer.render(this.scene, this.camera);
      }
    } catch {
      this.disableComposer();
      this.renderer.render(this.scene, this.camera);
    }
  }

  private handleContextLost = (e: Event) => {
    e.preventDefault();
    this.callbacks.onContextError?.();
  };

  private setCameraFromAngles(yaw: number, pitch: number, distance: number) {
    const phi = Math.max(0.06, Math.PI / 2 - pitch);
    _sph.set(distance, phi, yaw);
    _vec3A.setFromSpherical(_sph).add(DEFAULT_TARGET);
    this.camera.position.copy(_vec3A);
    this.camera.lookAt(DEFAULT_TARGET);
  }

  private emitOrbitMetrics = () => {
    if (!this.callbacks.onOrbitChange) return;
    _vec3A.copy(this.camera.position).sub(this.controls.target);
    _sph.setFromVector3(_vec3A);
    const rawYaw = Math.round(THREE.MathUtils.radToDeg(_sph.theta));
    const yawDeg = ((rawYaw % 360) + 360) % 360;
    const pitchDeg = Math.round(THREE.MathUtils.radToDeg(Math.PI / 2 - _sph.phi));
    this.callbacks.onOrbitChange(yawDeg, pitchDeg);
  };

  private setupLighting() {
    this.hemiLight = new THREE.HemisphereLight(0xa8d8d0, 0x2a2118, 0.68);
    this.scene.add(this.hemiLight);

    const key = new THREE.DirectionalLight(0xfff3de, 1.95);
    key.position.set(5.5, 8.2, 5.2);
    if (!this.isSoftwareGl) {
      key.castShadow = true;
      key.shadow.mapSize.set(2048, 2048);
      key.shadow.radius = 2.6;
      key.shadow.camera.near = 1;
      key.shadow.camera.far = 26;
      const d = 6.6;
      key.shadow.camera.left = -d;
      key.shadow.camera.right = d;
      key.shadow.camera.top = d;
      key.shadow.camera.bottom = -d;
      key.shadow.bias = -0.00045;
      key.shadow.normalBias = 0.022;
    }
    this.keyLight = key;
    this.scene.add(key);

    this.fillLight = new THREE.DirectionalLight(0x82c4bd, 0.48);
    this.fillLight.position.set(-6.0, 4.0, -4.5);
    this.scene.add(this.fillLight);

    this.rimLight = new THREE.PointLight(0xffb56b, 1.1, 14, 1.5);
    this.rimLight.position.set(0, 3.0, -3.5);
    this.scene.add(this.rimLight);

    this.growSpotLight = new THREE.PointLight(0xf472b6, 0, 10, 1.4);
    this.growSpotLight.position.set(0, 1.38, 0);
    this.scene.add(this.growSpotLight);
  }

  private buildAtmosphereSky() {
    const skyGeo = new THREE.SphereGeometry(56, 36, 22);
    this.skyMat = new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uZenithColor: { value: new THREE.Color(0x0b171b) },
        uHorizonColor: { value: new THREE.Color(0x16241f) },
        uSunDir: { value: new THREE.Vector3(0.4, 0.7, 0.5).normalize() },
        uSunStrength: { value: 0.8 },
        uStarStrength: { value: 0.2 },
        uCloudCover: { value: 0.14 },
        uRainDim: { value: 0.0 },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldPos;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        varying vec3 vWorldPos;
        uniform vec3 uZenithColor;
        uniform vec3 uHorizonColor;
        uniform vec3 uSunDir;
        uniform float uSunStrength;
        uniform float uStarStrength;
        uniform float uCloudCover;
        uniform float uRainDim;
        uniform float uTime;

        float hash(vec3 p) {
          p = fract(p * 0.3183099 + 0.1);
          p *= 17.0;
          return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
        }

        float hash2(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise2(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash2(i), hash2(i + vec2(1.0, 0.0)), u.x),
            mix(hash2(i + vec2(0.0, 1.0)), hash2(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 4; i++) {
            v += a * noise2(p);
            p *= 2.05;
            a *= 0.5;
          }
          return v;
        }

        void main() {
          vec3 dir = normalize(vWorldPos);
          float h = clamp(dir.y, 0.0, 1.0);
          vec3 col = mix(uHorizonColor, uZenithColor, pow(max(h, 1e-4), 0.58));

          float sunVis = (1.0 - smoothstep(0.45, 0.92, uCloudCover) * 0.85) * uSunStrength;
          float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
          vec3 haloCol = mix(vec3(1.0, 0.56, 0.26), vec3(1.0, 0.94, 0.78), clamp(uSunDir.y * 1.4, 0.0, 1.0));
          col += haloCol * pow(max(sunDot, 1e-4), 7.0) * 0.36 * sunVis;
          col += vec3(1.0, 0.96, 0.86) * pow(max(sunDot, 1e-4), 130.0) * 0.95 * sunVis;

          // Drifting cirrus -> cumulus/storm overcast layers modulated by uCloudCover & uRainDim
          if (dir.y > 0.02) {
            vec2 cloudUv = dir.xz / (dir.y + 0.16) * 1.15 + vec2(uTime * 0.016, uTime * 0.006);
            float cloud = fbm(cloudUv);
            float lowThreshold = mix(0.56, 0.18, clamp(uCloudCover, 0.0, 1.0));
            float highThreshold = mix(0.84, 0.56, clamp(uCloudCover, 0.0, 1.0));
            float cloudMask = smoothstep(lowThreshold, highThreshold, cloud) * smoothstep(0.02, 0.2, dir.y);
            vec3 brightCloud = mix(uHorizonColor * 1.25, haloCol * 0.9 + vec3(0.32), 0.35 + 0.65 * uSunStrength);
            vec3 stormCloud = mix(vec3(0.16, 0.21, 0.23), vec3(0.28, 0.34, 0.37), 0.4 + 0.6 * uSunStrength);
            vec3 cloudCol = mix(brightCloud, stormCloud, clamp(uRainDim * 0.85 + (uCloudCover - 0.5) * 0.5, 0.0, 1.0));
            float cloudAlpha = mix(0.28 + 0.22 * uSunStrength, 0.92, clamp((uCloudCover - 0.2) * 1.15, 0.0, 1.0));
            col = mix(col, cloudCol, cloudMask * cloudAlpha);
          }

          float clearSky = 1.0 - clamp(uCloudCover * 1.1, 0.0, 1.0);
          if (uStarStrength > 0.02 && clearSky > 0.05 && dir.y > 0.06) {
            float s = hash(floor(dir * 210.0));
            if (s > 0.9945) {
              float twinkle = 0.65 + 0.35 * sin(uTime * 1.8 + s * 40.0);
              col += vec3(0.75, 0.92, 0.96) * uStarStrength * clearSky * twinkle * smoothstep(0.06, 0.35, dir.y);
            }
          }

          gl_FragColor = vec4(max(col, vec3(0.0)), 1.0);
        }
      `,
    });
    const skyDome = new THREE.Mesh(skyGeo, this.skyMat);
    this.scene.add(skyDome);

    // 3D Valley Rainfall Streaks (toggled dynamically by live weather precipitation)
    const rainCount = 320;
    this.rainPositions = new Float32Array(rainCount * 6);
    this.rainSeeds = new Float32Array(rainCount * 4);
    for (let i = 0; i < rainCount; i++) {
      const rx = (Math.sin(i * 12.9898) * 0.5 + ((i * 37) % 100) / 100 - 0.5) * 20;
      const ry = (((i * 53) % 100) / 100) * 10.0 - 0.5;
      const rz = (Math.cos(i * 78.233) * 0.5 + ((i * 71) % 100) / 100 - 0.5) * 20;
      this.rainSeeds[i * 4] = rx;
      this.rainSeeds[i * 4 + 1] = ry;
      this.rainSeeds[i * 4 + 2] = rz;
      this.rainSeeds[i * 4 + 3] = 0.78 + ((i * 17) % 10) * 0.04;
      this.rainPositions[i * 6] = rx;
      this.rainPositions[i * 6 + 1] = ry;
      this.rainPositions[i * 6 + 2] = rz;
      this.rainPositions[i * 6 + 3] = rx - 0.05;
      this.rainPositions[i * 6 + 4] = ry - 0.34;
      this.rainPositions[i * 6 + 5] = rz;
    }
    const rainGeo = new THREE.BufferGeometry();
    rainGeo.setAttribute('position', new THREE.BufferAttribute(this.rainPositions, 3));
    const rainMat = new THREE.LineBasicMaterial({
      color: 0xa5f3fc,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(rainGeo, rainMat);
    this.rainLines.visible = false;
    this.rainLines.frustumCulled = false;
    this.scene.add(this.rainLines);
    this.disposables.push(skyGeo, this.skyMat, rainGeo, rainMat);

    // Distant low-poly agricultural valley horizon ridge
    const ridgeGeo = new THREE.CylinderGeometry(36, 40, 3.6, 72, 2, true);
    const ridgePos = ridgeGeo.attributes.position;
    for (let i = 0; i < ridgePos.count; i++) {
      const y = ridgePos.getY(i);
      if (y > 0) {
        const x = ridgePos.getX(i);
        const z = ridgePos.getZ(i);
        const ang = Math.atan2(z, x);
        const hMod = Math.sin(ang * 5) * 1.15 + Math.cos(ang * 11 + 0.7) * 0.65 + Math.sin(ang * 19) * 0.28;
        ridgePos.setY(i, y + hMod);
      }
    }
    ridgeGeo.computeVertexNormals();
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0x16241d,
      roughness: 0.95,
      metalness: 0.02,
      side: THREE.BackSide,
    });
    const ridgeMesh = new THREE.Mesh(ridgeGeo, ridgeMat);
    ridgeMesh.position.y = -0.35;
    this.scene.add(ridgeMesh);

    const orbGeo = new THREE.SphereGeometry(0.72, 20, 16);
    this.celestialMat = new THREE.MeshBasicMaterial({
      color: 0xffe4a0,
      fog: false,
    });
    this.celestialOrb = new THREE.Mesh(orbGeo, this.celestialMat);
    this.scene.add(this.celestialOrb);

    // Volumetric solar light shafts streaming down into polyhouse bays
    this.sunBeamMat = new THREE.MeshBasicMaterial({
      color: 0xffe8b6,
      transparent: true,
      opacity: 0.055,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const beamGeo = new THREE.ConeGeometry(1.15, 4.4, 16, 1, true);
    [-1.65, 1.65].forEach((bx) => {
      const beam = new THREE.Mesh(beamGeo, this.sunBeamMat);
      beam.position.set(bx, 1.45, 0);
      this.sunBeamsGroup.add(beam);
    });
    this.scene.add(this.sunBeamsGroup);

    this.disposables.push(
      skyGeo,
      this.skyMat,
      ridgeGeo,
      ridgeMat,
      orbGeo,
      this.celestialMat,
      beamGeo,
      this.sunBeamMat,
    );
  }

  private buildFloor(anisotropy: number) {
    const landscape = buildFarmLandscape(anisotropy, SLAB_W, SLAB_D, this.disposables);
    this.grassWindUniform = landscape.windUniform;
    this.rootGroup.add(landscape.group);

    // Exterior drainage gravel yard pad immediately around the polyhouse
    const gravelGeo = new THREE.PlaneGeometry(POLY_W * 2 + 1.6, POLY_D * 2 + 1.6);
    const gravelMat = new THREE.MeshStandardMaterial({
      color: 0x1b241e,
      roughness: 0.95,
      metalness: 0.04,
    });
    const gravelPad = new THREE.Mesh(gravelGeo, gravelMat);
    gravelPad.rotation.x = -Math.PI / 2;
    gravelPad.position.y = -0.012;
    gravelPad.receiveShadow = true;
    this.rootGroup.add(gravelPad);

    // Crushed stone perimeter drainage swale strips beneath both polyhouse rainwater gutters
    const swaleGeo = new THREE.BoxGeometry(0.32, 0.018, POLY_D * 2 + 0.36);
    const swaleMat = new THREE.MeshStandardMaterial({
      color: 0x2f3832,
      roughness: 0.96,
      metalness: 0.06,
    });
    [-POLY_W - 0.17, POLY_W + 0.17].forEach((sx) => {
      const swale = new THREE.Mesh(swaleGeo, swaleMat);
      swale.position.set(sx, -0.004, 0);
      swale.receiveShadow = true;
      this.rootGroup.add(swale);
    });

    // Soft ambient contact shadow anchoring the exterior meteorological mast base
    const mastShadowTex = createContactShadowTexture(anisotropy, this.disposables);
    const mastShadowGeo = new THREE.PlaneGeometry(0.42, 0.42);
    const mastShadowMat = new THREE.MeshBasicMaterial({
      map: mastShadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const mastShadow = new THREE.Mesh(mastShadowGeo, mastShadowMat);
    mastShadow.rotation.x = -Math.PI / 2;
    mastShadow.position.set(POLY_W + 0.56, 0.003, POLY_D - 0.12);
    this.rootGroup.add(mastShadow);

    this.disposables.push(gravelGeo, gravelMat, swaleGeo, swaleMat, mastShadowGeo, mastShadowMat);
  }

  private getSoilTextures(soilType: SoilTypeId): SoilTextureSet {
    let cached = this.soilTextureCache[soilType];
    if (!cached) {
      cached = createSoilTexturesForType(soilType, this.maxAniso);
      this.soilTextureCache[soilType] = cached;
      this.disposables.push(...cached.disposables);
    }
    return cached;
  }

  private buildSoilCutaway(anisotropy: number) {
    const w = SLAB_W;
    const d = SLAB_D;

    const texSet = this.getSoilTextures(this.simState.soilType);
    this.activeSoilTextureType = this.simState.soilType;

    this.topsoilMat = new THREE.MeshStandardMaterial({
      map: texSet.topsoilMap,
      normalMap: texSet.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: texSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    });
    this.loamMat = new THREE.MeshStandardMaterial({
      map: texSet.loamMap,
      normalMap: texSet.normalMap,
      normalScale: new THREE.Vector2(0.95, 0.95),
      roughnessMap: texSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    });
    this.subsoilMat = new THREE.MeshStandardMaterial({
      map: texSet.subsoilMap,
      normalMap: texSet.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: texSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.03,
    });
    this.topsoilShaderUniforms = attachSoilHeatmapShader(this.topsoilMat, 'topsoil');
    this.loamShaderUniforms = attachSoilHeatmapShader(this.loamMat, 'loam');
    this.subsoilShaderUniforms = attachSoilHeatmapShader(this.subsoilMat, 'subsoil');
    this.bedrockMat = new THREE.MeshStandardMaterial({
      map: texSet.bedrockMap,
      normalMap: texSet.normalMap,
      normalScale: new THREE.Vector2(1.2, 1.2),
      roughnessMap: texSet.roughnessMap,
      roughness: 1.0,
      metalness: 0.05,
    });
    this.soilTopCapMat = new THREE.MeshStandardMaterial({
      color: 0x26211c,
      roughness: 0.92,
      metalness: 0.02,
    });

    const unitBox = new THREE.BoxGeometry(w, 1, d, 20, 4, 16);
    const boxPos = unitBox.attributes.position;
    for (let i = 0; i < boxPos.count; i++) {
      const vx = boxPos.getX(i);
      const vy = boxPos.getY(i);
      const vz = boxPos.getZ(i);
      // Natural rough-hewn soil granulation along vertical cutaway walls without breaking seam heights
      if (Math.abs(vy) < 0.48 && (Math.abs(vx) > w * 0.48 || Math.abs(vz) > d * 0.48)) {
        const n = Math.sin(vx * 3.8 + vy * 14.0 + vz * 3.1) * 0.011 + Math.cos(vx * 7.2 - vz * 6.4) * 0.006;
        boxPos.setX(i, vx + Math.sign(vx) * n);
        boxPos.setZ(i, vz + Math.sign(vz) * n);
      }
    }
    unitBox.computeVertexNormals();
    this.subsoilMesh = new THREE.Mesh(unitBox, this.subsoilMat);
    this.loamMesh = new THREE.Mesh(unitBox, this.loamMat);
    this.topsoilMesh = new THREE.Mesh(unitBox, this.topsoilMat);

    const bedrockGeo = new THREE.BoxGeometry(w + 0.06, 0.09, d + 0.06);
    this.bedrockMesh = new THREE.Mesh(bedrockGeo, this.bedrockMat);

    // Clickable scientific horizons mapped to depth probes S-01 / S-02 / S-03
    this.topsoilMesh.userData.horizonSensorId = 'S-01';
    this.loamMesh.userData.horizonSensorId = 'S-02';
    this.subsoilMesh.userData.horizonSensorId = 'S-03';

    this.subsoilMesh.receiveShadow = true;
    this.loamMesh.receiveShadow = true;
    this.topsoilMesh.receiveShadow = true;
    this.bedrockMesh.receiveShadow = true;
    this.topsoilMesh.renderOrder = 3;
    this.loamMesh.renderOrder = 3;
    this.subsoilMesh.renderOrder = 3;

    const capGeo = new THREE.PlaneGeometry(w, d);
    this.soilTopCap = new THREE.Mesh(capGeo, this.soilTopCapMat);
    this.soilTopCap.rotation.x = -Math.PI / 2;
    this.soilTopCap.position.y = 0.002;
    this.soilTopCap.receiveShadow = true;

    const frameGeo = new THREE.BoxGeometry(w + 0.014, 1, d + 0.014);
    const edgesGeo = new THREE.EdgesGeometry(frameGeo);
    this.soilEdgeMat = new THREE.LineBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.55,
    });
    this.soilEdgeLines = new THREE.LineSegments(edgesGeo, this.soilEdgeMat);

    // Horizon boundary seam rings around cutaway perimeter
    const seamPts = [
      new THREE.Vector3(-w / 2 - 0.01, 0, -d / 2 - 0.01),
      new THREE.Vector3(w / 2 + 0.01, 0, -d / 2 - 0.01),
      new THREE.Vector3(w / 2 + 0.01, 0, d / 2 + 0.01),
      new THREE.Vector3(-w / 2 - 0.01, 0, d / 2 + 0.01),
    ];
    const seamGeo = new THREE.BufferGeometry().setFromPoints(seamPts);
    this.seamTopMat = new THREE.LineBasicMaterial({ color: 0x5eead4, transparent: true, opacity: 0.72 });
    this.seamMidMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 });
    this.seamBotMat = new THREE.LineBasicMaterial({ color: 0xfb923c, transparent: true, opacity: 0.65 });
    this.horizonSeamTop = new THREE.LineLoop(seamGeo, this.seamTopMat);
    this.horizonSeamMid = new THREE.LineLoop(seamGeo, this.seamMidMat);
    this.horizonSeamBot = new THREE.LineLoop(seamGeo, this.seamBotMat);

    // 3D perched water table / capillary saturation sheet rising inside B2 Subsoil
    const waterTableGeo = new THREE.PlaneGeometry(w - 0.04, d - 0.04);
    this.waterTableMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      transparent: true,
      opacity: 0.34,
      roughness: 0.14,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.waterTableMesh = new THREE.Mesh(waterTableGeo, this.waterTableMat);
    this.waterTableMesh.rotation.x = -Math.PI / 2;
    this.waterTableMesh.renderOrder = 2;
    this.waterTableMesh.visible = false;

    // Perforated subsurface French drain tile pipes seated at bottom of subsoil
    const drainPipeGeo = new THREE.CylinderGeometry(0.055, 0.055, d + 0.14, 16, 1, true);
    const drainPipeMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.45,
      metalness: 0.35,
      side: THREE.DoubleSide,
    });
    const drainWaterGeo = new THREE.CylinderGeometry(0.036, 0.036, d + 0.12, 12);
    this.drainWaterMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      emissive: 0x0284c7,
      emissiveIntensity: 0.45,
      roughness: 0.15,
      transparent: true,
      opacity: 0.72,
    });
    const drainCollarGeo = new THREE.TorusGeometry(0.06, 0.012, 8, 16);
    [-1.65, 1.65].forEach((dx) => {
      const pipe = new THREE.Mesh(drainPipeGeo, drainPipeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(dx, 0, 0);
      const water = new THREE.Mesh(drainWaterGeo, this.drainWaterMat);
      water.rotation.x = Math.PI / 2;
      water.position.set(dx, -0.012, 0);
      const collarF = new THREE.Mesh(drainCollarGeo, drainPipeMat);
      collarF.position.set(dx, 0, d / 2 + 0.06);
      this.drainPipesGroup.add(pipe, water, collarF);
    });

    // 3D mineral pebbles, gravel clasts, and organic aggregates inside cutaway
    const clasts = buildSoilClastsInstancedMesh(w, d);
    this.soilClastsMesh = clasts.mesh;
    this.soilClastsBase = clasts.baseCoords;

    // Calibrated Depth Scale Plate + 3D Scientific Horizon Plaques (front-left cutaway edge)
    const rulerGeo = new THREE.PlaneGeometry(0.24, 1.0);
    const rulerMat = new THREE.MeshBasicMaterial({
      map: texSet.rulerLabelMap,
      side: THREE.DoubleSide,
    });
    this.rulerPlate = new THREE.Mesh(rulerGeo, rulerMat);
    this.rulerPlate.position.set(-w / 2 - 0.15, -0.5, d / 2 + 0.01);

    const plaqueGeo = new THREE.PlaneGeometry(0.56, 0.155);
    const makePlaque = (map: THREE.CanvasTexture) => {
      const mat = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide });
      this.disposables.push(mat);
      return new THREE.Mesh(plaqueGeo, mat);
    };
    this.plaqueTop = makePlaque(texSet.horizonPlaqueMaps.topsoil);
    this.plaqueLoam = makePlaque(texSet.horizonPlaqueMaps.loam);
    this.plaqueSub = makePlaque(texSet.horizonPlaqueMaps.subsoil);
    this.plaqueBedrock = makePlaque(texSet.horizonPlaqueMaps.bedrock);

    [this.plaqueTop, this.plaqueLoam, this.plaqueSub, this.plaqueBedrock].forEach((plaque) => {
      plaque.position.set(-w / 2 + 0.34, -0.1, d / 2 + 0.015);
      plaque.renderOrder = 5;
      this.depthMarkersGroup.add(plaque);
    });
    this.depthMarkersGroup.add(this.rulerPlate);

    this.soilGroup.add(
      this.bedrockMesh,
      this.subsoilMesh,
      this.loamMesh,
      this.topsoilMesh,
      this.soilTopCap,
      this.soilEdgeLines,
      this.horizonSeamTop,
      this.horizonSeamMid,
      this.horizonSeamBot,
      this.waterTableMesh,
      this.drainPipesGroup,
      this.soilClastsMesh,
      this.depthMarkersGroup,
    );

    this.rootGroup.add(this.soilGroup);
    this.fluxRig = buildFluxArrowsRig(BED_XS, SLAB_W, SLAB_D, this.disposables);
    this.rootGroup.add(this.fluxRig.root);
    void anisotropy;
    this.disposables.push(
      waterTableGeo,
      this.waterTableMat,
      this.seamTopMat,
      this.seamMidMat,
      this.seamBotMat,
      this.topsoilMat,
      this.loamMat,
      this.subsoilMat,
      this.bedrockMat,
      this.soilTopCapMat,
      unitBox,
      bedrockGeo,
      capGeo,
      frameGeo,
      edgesGeo,
      this.soilEdgeMat,
      seamGeo,
      drainPipeGeo,
      drainPipeMat,
      drainWaterGeo,
      this.drainWaterMat,
      drainCollarGeo,
      clasts.geometry,
      clasts.material,
      rulerGeo,
      rulerMat,
      plaqueGeo,
    );
  }

  private buildMoisturePlumes() {
    // Outer capillary fringe wetting bulb
    this.plumeMat = new THREE.MeshPhysicalMaterial({
      color: 0x0d9488,
      emissive: 0x115e59,
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.32,
      roughness: 0.25,
      metalness: 0.0,
      depthWrite: false,
    });
    // Inner high-saturation drip core directly beneath emitter
    this.plumeCoreMat = new THREE.MeshPhysicalMaterial({
      color: 0x5eead4,
      emissive: 0x2dd4bf,
      emissiveIntensity: 0.72,
      transparent: true,
      opacity: 0.48,
      roughness: 0.14,
      metalness: 0.0,
      depthWrite: false,
    });

    const plumeGeo = new THREE.SphereGeometry(0.27, 18, 14);
    const coreGeo = new THREE.SphereGeometry(0.14, 14, 12);
    BED_XS.forEach((bx) => {
      PLANT_ZS.forEach((pz) => {
        const plume = new THREE.Mesh(plumeGeo, this.plumeMat);
        plume.position.set(bx, -0.16, pz);
        plume.scale.set(1.0, 0.72, 1.0);
        plume.renderOrder = 2;
        this.moisturePlumes.push(plume);
        this.moisturePlumesGroup.add(plume);

        const core = new THREE.Mesh(coreGeo, this.plumeCoreMat);
        core.position.set(bx, -0.11, pz);
        core.scale.set(0.9, 0.78, 0.9);
        core.renderOrder = 2;
        this.moistureCorePlumes.push(core);
        this.moisturePlumesGroup.add(core);
      });
    });

    this.rootGroup.add(this.moisturePlumesGroup);
    this.disposables.push(plumeGeo, coreGeo, this.plumeMat, this.plumeCoreMat);

    // Animated subsurface capillary infiltration particles descending through topsoil & root zone
    this.infiltrationMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.78,
    });
    const infGeo = new THREE.SphereGeometry(0.015, 7, 7);
    BED_XS.forEach((bx, bIdx) => {
      PLANT_ZS.forEach((pz, idx) => {
        const drop = new THREE.Mesh(infGeo, this.infiltrationMat);
        drop.position.set(bx, -0.06, pz);
        this.infiltrationGroup.add(drop);
        this.infiltrationDrops.push({
          mesh: drop,
          phaseOffset: (idx * 0.19 + bIdx * 0.27) % 1,
          bx,
          pz,
        });
      });
    });
    this.rootGroup.add(this.infiltrationGroup);
    this.disposables.push(this.infiltrationMat, infGeo);

    // Subsurface deep percolation / nitrate leaching drops below soil horizon into French drain
    this.leachingMat = new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      transparent: true,
      opacity: 0.78,
    });
    const leachGeo = new THREE.SphereGeometry(0.02, 8, 8);
    BED_XS.forEach((bx, bIdx) => {
      PLANT_ZS.forEach((pz, idx) => {
        const drop = new THREE.Mesh(leachGeo, this.leachingMat);
        drop.position.set(bx, -0.65, pz);
        this.leachingGroup.add(drop);
        this.leachingDrops.push({
          mesh: drop,
          phaseOffset: (idx * 0.23 + bIdx * 0.31) % 1,
          bx,
          pz,
        });
      });
    });
    this.leachingGroup.visible = false;
    this.rootGroup.add(this.leachingGroup);
    this.disposables.push(this.leachingMat, leachGeo);
  }

  private buildBedPresetsAndDrip(anisotropy: number) {
    const bedPbr = createRaisedBedSoilMaps(anisotropy, this.disposables);
    const mulchPbr = createSilverMulchMaps(anisotropy, this.disposables);
    const shadowTex = createContactShadowTexture(anisotropy, this.disposables);
    const contactShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.48,
      depthWrite: false,
    });
    const bedShadowGeo = new THREE.PlaneGeometry(1.06, 4.66);

    // 1. Standard Raised Beds (Unit 03 — 4.32m rich cocopeat-enriched greenhouse beds)
    const shape = new THREE.Shape();
    shape.moveTo(-0.36, 0);
    shape.lineTo(0.36, 0);
    shape.lineTo(0.28, 0.075);
    shape.lineTo(-0.28, 0.075);
    shape.closePath();

    const bedGeo = new THREE.ExtrudeGeometry(shape, {
      depth: 4.32,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 2,
    });
    bedGeo.center();

    this.bedMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: bedPbr.map,
      normalMap: bedPbr.normalMap,
      normalScale: new THREE.Vector2(1.05, 1.05),
      roughnessMap: bedPbr.roughnessMap,
      roughness: 1.0,
      metalness: 0.02,
    });
    this.bedWetUniforms = attachBedWetRingShader(this.bedMat);
    this.bedTrimMat = new THREE.LineBasicMaterial({
      color: 0x4b5563,
      transparent: true,
      opacity: 0.42,
    });
    const trimGeo = new THREE.BufferGeometry().setFromPoints([
      new THREE.Vector3(-0.36, 0.012, -2.18),
      new THREE.Vector3(0.36, 0.012, -2.18),
      new THREE.Vector3(0.36, 0.012, 2.18),
      new THREE.Vector3(-0.36, 0.012, 2.18),
    ]);

    // 2. Hydroponic NFT Trough Geometry (Unit 04 — 4 gullies + sump reservoir)
    const nftChannelGeo = new THREE.BoxGeometry(0.36, 0.095, 4.38);
    const nftChannelMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.28,
      metalness: 0.12,
    });
    const nftWaterGeo = new THREE.BoxGeometry(0.28, 0.025, 4.3);
    this.nftWaterMat = new THREE.MeshPhysicalMaterial({
      color: 0x5eead4,
      emissive: 0x0d9488,
      emissiveIntensity: 0.35,
      roughness: 0.12,
      transparent: true,
      opacity: 0.78,
    });
    const nftStandGeo = new THREE.BoxGeometry(0.05, 0.16, 0.05);
    const nftStandMat = new THREE.MeshStandardMaterial({
      color: 0x64748b,
      roughness: 0.38,
      metalness: 0.78,
    });
    const nftBenchGeo = new THREE.BoxGeometry(6.0, 0.04, 4.58);
    const nftBenchMat = new THREE.MeshStandardMaterial({
      color: 0x262e29,
      roughness: 0.52,
      metalness: 0.58,
    });
    const nftBench = new THREE.Mesh(nftBenchGeo, nftBenchMat);
    nftBench.position.set(0, -0.02, 0);
    nftBench.receiveShadow = true;
    this.nftChannelsGroup.add(nftBench);

    // 3. Silver-Black Mulched Furrow Beds (Unit 05)
    const furrowShape = new THREE.Shape();
    furrowShape.moveTo(-0.43, 0);
    furrowShape.lineTo(0.43, 0);
    furrowShape.lineTo(0.31, 0.115);
    furrowShape.lineTo(-0.31, 0.115);
    furrowShape.closePath();
    const furrowGeo = new THREE.ExtrudeGeometry(furrowShape, {
      depth: 4.36,
      bevelEnabled: true,
      bevelThickness: 0.018,
      bevelSize: 0.018,
      bevelSegments: 2,
    });
    furrowGeo.center();
    const furrowMulchMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: mulchPbr.map,
      normalMap: mulchPbr.normalMap,
      normalScale: new THREE.Vector2(1.15, 1.15),
      roughnessMap: mulchPbr.roughnessMap,
      roughness: 0.88,
      metalness: 0.62,
    });

    // Molded black LDPE planting collars around each crop crown
    const plantCollarGeo = new THREE.CylinderGeometry(0.056, 0.068, 0.018, 14, 1, true);
    const plantCollarMat = new THREE.MeshStandardMaterial({
      color: 0x161918,
      roughness: 0.58,
      metalness: 0.15,
      side: THREE.DoubleSide,
    });

    // Shared Commercial Drip Irrigation Components (HDPE lateral lines & emitters)
    const pipeMat = new THREE.MeshStandardMaterial({
      color: 0xc26328,
      roughness: 0.44,
      metalness: 0.12,
    });
    const collarMat = new THREE.MeshStandardMaterial({
      color: 0x181c1a,
      roughness: 0.48,
      metalness: 0.25,
    });
    const dropMat = new THREE.MeshPhysicalMaterial({
      color: 0x99f6e4,
      emissive: 0x0f766e,
      emissiveIntensity: 0.25,
      roughness: 0.08,
      metalness: 0.05,
      transparent: true,
      opacity: 0.85,
    });
    const rippleBaseMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.48,
      side: THREE.DoubleSide,
      depthWrite: false,
    });

    const pipeGeo = new THREE.CylinderGeometry(0.015, 0.015, 4.34, 12);
    const collarGeo = new THREE.CylinderGeometry(0.023, 0.023, 0.036, 12);
    const stakeGeo = new THREE.CylinderGeometry(0.009, 0.009, 0.16, 8);
    const dropGeo = new THREE.SphereGeometry(0.018, 10, 10);
    const rippleGeo = new THREE.RingGeometry(0.024, 0.038, 18);

    BED_XS.forEach((bx, bIdx) => {
      // Soft ambient contact shadow anchoring each bed above the woven weed-mat
      const bedShadow = new THREE.Mesh(bedShadowGeo, contactShadowMat);
      bedShadow.rotation.x = -Math.PI / 2;
      bedShadow.position.set(bx, 0.005, 0);
      this.raisedBedsGroup.add(bedShadow);

      // Polyhouse Raised Bed
      const bed = new THREE.Mesh(bedGeo, this.bedMat);
      bed.position.set(bx, 0.045, 0);
      bed.castShadow = true;
      bed.receiveShadow = true;
      this.raisedBedsGroup.add(bed);

      const trim = new THREE.LineLoop(trimGeo, this.bedTrimMat);
      trim.position.set(bx, 0, 0);
      this.raisedBedsGroup.add(trim);

      // NFT Channel & Nutrient Flow
      const trough = new THREE.Mesh(nftChannelGeo, nftChannelMat);
      trough.position.set(bx, 0.11, 0);
      trough.castShadow = true;
      trough.receiveShadow = true;
      this.nftChannelsGroup.add(trough);

      const water = new THREE.Mesh(nftWaterGeo, this.nftWaterMat);
      water.position.set(bx, 0.152, 0);
      this.nftChannelsGroup.add(water);

      [-1.75, 0, 1.75].forEach((sz) => {
        const leg = new THREE.Mesh(nftStandGeo, nftStandMat);
        leg.position.set(bx, 0.04, sz);
        this.nftChannelsGroup.add(leg);
      });

      // Silver-Black Mulched Furrow Bed
      const furrow = new THREE.Mesh(furrowGeo, furrowMulchMat);
      furrow.position.set(bx, 0.058, 0);
      furrow.castShadow = true;
      furrow.receiveShadow = true;
      this.furrowBedsGroup.add(furrow);

      // Lateral Drip Line
      const pipe = new THREE.Mesh(pipeGeo, pipeMat);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(bx, 0.17, 0);
      pipe.castShadow = true;
      this.dripPipesGroup.add(pipe);

      [-2.14, 2.14].forEach((sz) => {
        const stake = new THREE.Mesh(stakeGeo, collarMat);
        stake.position.set(bx, 0.09, sz);
        this.dripPipesGroup.add(stake);
      });

      // Emitters & independent falling droplets + plant collars
      PLANT_ZS.forEach((pz, idx) => {
        const raisedCollar = new THREE.Mesh(plantCollarGeo, plantCollarMat);
        raisedCollar.position.set(bx, 0.088, pz);
        this.raisedBedsGroup.add(raisedCollar);

        const furrowCollar = new THREE.Mesh(plantCollarGeo, plantCollarMat);
        furrowCollar.position.set(bx, 0.118, pz);
        this.furrowBedsGroup.add(furrowCollar);

        const collar = new THREE.Mesh(collarGeo, collarMat);
        collar.rotation.x = Math.PI / 2;
        collar.position.set(bx, 0.17, pz);
        this.dripPipesGroup.add(collar);

        const droplet = new THREE.Mesh(dropGeo, dropMat);
        droplet.position.set(bx, 0.15, pz);
        this.dripPipesGroup.add(droplet);

        const rippleMat = rippleBaseMat.clone();
        const ripple = new THREE.Mesh(rippleGeo, rippleMat);
        ripple.rotation.x = -Math.PI / 2;
        ripple.position.set(bx, 0.088, pz);
        this.dripPipesGroup.add(ripple);
        this.disposables.push(rippleMat);

        this.droplets.push({
          mesh: droplet,
          ripple,
          rippleMat,
          bx,
          pz,
          phaseOffset: (idx * 0.21 + bIdx * 0.19) % 1,
        });
      });
    });

    const manifoldGeo = new THREE.CylinderGeometry(0.024, 0.024, 4.72, 14);
    const manifold = new THREE.Mesh(manifoldGeo, pipeMat);
    manifold.rotation.z = Math.PI / 2;
    manifold.position.set(0, 0.17, -2.2);
    this.dripPipesGroup.add(manifold);
    this.disposables.push(contactShadowMat, bedShadowGeo, plantCollarGeo, plantCollarMat);

    // NFT Closed-Loop Nutrient Sump Reservoir, Pump & Return Manifold (Unit 04 at foot end z = +2.48)
    const sumpBodyGeo = new THREE.BoxGeometry(1.12, 0.24, 0.42);
    const sumpBodyMat = new THREE.MeshStandardMaterial({
      color: 0x16221d,
      roughness: 0.42,
      metalness: 0.45,
    });
    const sumpBody = new THREE.Mesh(sumpBodyGeo, sumpBodyMat);
    sumpBody.position.set(0, 0.12, 2.5);
    sumpBody.castShadow = true;
    sumpBody.receiveShadow = true;

    const sumpLidGeo = new THREE.BoxGeometry(1.16, 0.03, 0.46);
    const sumpLidMat = new THREE.MeshStandardMaterial({
      color: 0x2a3b33,
      roughness: 0.38,
      metalness: 0.55,
    });
    const sumpLid = new THREE.Mesh(sumpLidGeo, sumpLidMat);
    sumpLid.position.set(0, 0.25, 2.5);

    const sumpWindowGeo = new THREE.BoxGeometry(0.74, 0.12, 0.02);
    const sumpWindow = new THREE.Mesh(sumpWindowGeo, this.nftWaterMat);
    sumpWindow.position.set(0, 0.12, 2.71);

    const sumpHeaderGeo = new THREE.CylinderGeometry(0.026, 0.026, 4.68, 12);
    const sumpHeader = new THREE.Mesh(sumpHeaderGeo, nftStandMat);
    sumpHeader.rotation.z = Math.PI / 2;
    sumpHeader.position.set(0, 0.075, 2.26);

    const sumpDownspoutGeo = new THREE.CylinderGeometry(0.022, 0.022, 0.24, 10);
    const sumpDownspout = new THREE.Mesh(sumpDownspoutGeo, pipeMat);
    sumpDownspout.rotation.x = Math.PI / 2;
    sumpDownspout.position.set(0, 0.14, 2.34);

    const pumpHousingGeo = new THREE.CylinderGeometry(0.075, 0.085, 0.18, 14);
    const pumpHousing = new THREE.Mesh(pumpHousingGeo, pipeMat);
    pumpHousing.position.set(-0.42, 0.34, 2.5);

    const nftBubbleGeo = new THREE.SphereGeometry(0.012, 6, 6);
    const nftBubbleMat = new THREE.MeshBasicMaterial({
      color: 0x99f6e4,
      transparent: true,
      opacity: 0.78,
    });
    BED_XS.forEach((bx, bIdx) => {
      for (let nb = 0; nb < 4; nb++) {
        const bMesh = new THREE.Mesh(nftBubbleGeo, nftBubbleMat);
        bMesh.position.set(bx, 0.168, -1.8 + nb * 1.1);
        this.nftBubblesGroup.add(bMesh);
        this.nftBubbles.push({
          mesh: bMesh,
          bx,
          phase: (bIdx * 0.23 + nb * 0.25) % 1,
        });
      }
    });

    this.nftChannelsGroup.add(
      sumpBody,
      sumpLid,
      sumpWindow,
      sumpHeader,
      sumpDownspout,
      pumpHousing,
      this.nftBubblesGroup,
    );
    this.disposables.push(nftBubbleGeo, nftBubbleMat);

    this.rootGroup.add(
      this.raisedBedsGroup,
      this.nftChannelsGroup,
      this.furrowBedsGroup,
      this.dripPipesGroup,
    );
    this.disposables.push(
      bedGeo,
      this.bedMat,
      this.bedTrimMat,
      trimGeo,
      nftChannelGeo,
      nftChannelMat,
      nftWaterGeo,
      this.nftWaterMat,
      nftStandGeo,
      nftStandMat,
      nftBenchGeo,
      nftBenchMat,
      sumpBodyGeo,
      sumpBodyMat,
      sumpLidGeo,
      sumpLidMat,
      sumpWindowGeo,
      sumpHeaderGeo,
      sumpDownspoutGeo,
      pumpHousingGeo,
      furrowGeo,
      furrowMulchMat,
      pipeMat,
      collarMat,
      dropMat,
      rippleBaseMat,
      pipeGeo,
      collarGeo,
      stakeGeo,
      dropGeo,
      rippleGeo,
      manifoldGeo,
    );
  }

  private buildCropAssemblies(anisotropy: number) {
    const leafTex = createDetailedTomatoLeafTexture(anisotropy, this.disposables);
    const stemMat = new THREE.MeshStandardMaterial({
      color: 0x3a6f3f,
      roughness: 0.78,
      metalness: 0.02,
    });
    this.foliageMat = new THREE.MeshPhysicalMaterial({
      color: 0x2e854d,
      map: leafTex,
      roughness: 0.54,
      metalness: 0.02,
      sheen: 0.34,
      sheenRoughness: 0.56,
      sheenColor: new THREE.Color(0x98d48a),
      side: THREE.DoubleSide,
    });
    this.crownMat = new THREE.MeshPhysicalMaterial({
      color: 0x4ba86a,
      map: leafTex,
      roughness: 0.46,
      metalness: 0.02,
      sheen: 0.38,
      sheenRoughness: 0.52,
      sheenColor: new THREE.Color(0xb2e69c),
      side: THREE.DoubleSide,
    });
    this.lowerLeafMat = new THREE.MeshPhysicalMaterial({
      color: 0x6f7c3c,
      map: leafTex,
      roughness: 0.64,
      metalness: 0.02,
      sheen: 0.22,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0xa6b368),
      side: THREE.DoubleSide,
    });
    this.foliageSssUniforms = attachFoliageSubsurfaceShader(this.foliageMat, 'main');
    this.crownSssUniforms = attachFoliageSubsurfaceShader(this.crownMat, 'crown');
    this.lowerLeafSssUniforms = attachFoliageSubsurfaceShader(this.lowerLeafMat, 'lower');
    const crownMat = this.crownMat;
    this.flowerMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      emissive: 0x713f12,
      emissiveIntensity: 0.12,
      roughness: 0.45,
      side: THREE.DoubleSide,
    });
    const whiteFlowerMat = new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x1e293b,
      emissiveIntensity: 0.08,
      roughness: 0.42,
      side: THREE.DoubleSide,
    });
    this.tomatoFruitMat = new THREE.MeshPhysicalMaterial({
      color: 0xdc2626,
      roughness: 0.18,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16,
    });
    this.tomatoTrussMats = [0, 1, 2, 3].map(
      () =>
        new THREE.MeshPhysicalMaterial({
          color: 0x4d7c3f,
          roughness: 0.2,
          metalness: 0.02,
          clearcoat: 0.84,
          clearcoatRoughness: 0.16,
        }),
    );
    this.pepperFruitMat = new THREE.MeshPhysicalMaterial({
      color: 0xc22020,
      roughness: 0.18,
      metalness: 0.02,
      clearcoat: 0.85,
      clearcoatRoughness: 0.16,
    });
    const twineMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.88,
    });
    const clipMat = new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.42,
      metalness: 0.08,
    });
    const hookMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.35,
      metalness: 0.82,
    });
    const calyxMat = new THREE.MeshStandardMaterial({
      color: 0x1e5c2e,
      roughness: 0.65,
      side: THREE.DoubleSide,
    });
    const stamenMat = new THREE.MeshStandardMaterial({
      color: 0xd97706,
      roughness: 0.48,
    });

    const organicStemGeos = [
      createOrganicStemGeometry(0.6, 1.0),
      createOrganicStemGeometry(0.64, -0.85),
      createOrganicStemGeometry(0.56, 0.72),
    ];
    const stemGeo = new THREE.CylinderGeometry(0.01, 0.017, 0.44, 8);
    const branchGeo = new THREE.CylinderGeometry(0.004, 0.007, 0.15, 6);
    const tomatoLeafGeo = createSerratedTomatoLeafGeometry(0.086, 0.142, 0.026, 0.011);
    const tomatoLeafletGeo = createSerratedTomatoLeafGeometry(0.052, 0.092, 0.016, 0.008);
    const peduncleGeo = createTrussPeduncleGeometry();
    const rosetteLeafGeo = createBotanicalLeafGeometry(0.11, 0.145, 0.02, 0.022);
    const pepperLeafGeo = createBotanicalLeafGeometry(0.082, 0.13, 0.02, 0.014);
    const petalGeo = createBotanicalLeafGeometry(0.016, 0.028, 0.004, 0.002);
    const stamenGeo = new THREE.SphereGeometry(0.007, 6, 6);
    const tomatoGeo = createRibbedTomatoGeometry();
    const calyxGeo = createStarCalyxGeometry();
    const pepperGeo = createLobedPepperGeometry();
    const twineGeo = new THREE.CylinderGeometry(0.0024, 0.0024, 1.88, 5);
    const stemClipGeo = new THREE.TorusGeometry(0.017, 0.0032, 6, 10);
    const tomahookGeo = new THREE.BoxGeometry(0.055, 0.018, 0.016);

    const plantHitGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.56, 8);
    const plantHitMat = new THREE.MeshBasicMaterial({ visible: false });
    const plantRingGeo = new THREE.RingGeometry(0.115, 0.15, 24);
    const plantRingMat = new THREE.MeshBasicMaterial({
      color: 0xfb923c,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9,
    });
    this.plantSelectRing = new THREE.Mesh(plantRingGeo, plantRingMat);
    this.plantSelectRing.rotation.x = -Math.PI / 2;
    this.plantSelectRing.visible = false;
    this.rootGroup.add(this.plantSelectRing);

    const hoverRingGeo = new THREE.RingGeometry(0.14, 0.165, 24);
    const hoverRingMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.65,
    });
    this.hoverRing = new THREE.Mesh(hoverRingGeo, hoverRingMat);
    this.hoverRing.rotation.x = -Math.PI / 2;
    this.hoverRing.visible = false;
    this.rootGroup.add(this.hoverRing);

    BED_XS.forEach((bx, rIdx) => {
      PLANT_ZS.forEach((pz, cIdx) => {
        const bedIndex = rIdx + 1;
        const slotIndex = cIdx + 1;
        const plantId = `P-B${bedIndex}-S${slotIndex}`;
        const phaseOffset = rIdx * 1.15 + cIdx * 0.75;
        const baseScale = 0.86 + ((rIdx * 5 + cIdx * 3) % 5) * 0.065;

        // 1. Indeterminate Greenhouse Tomato Plant (Unit 03)
        const tomato = new THREE.Group();
        tomato.position.set(bx, 0.08, pz);
        tomato.rotation.set(
          ((rIdx % 2) - 0.5) * 0.035,
          rIdx * 0.65 + cIdx * 1.15,
          ((cIdx % 2) - 0.5) * 0.03,
        );
        const tomatoHit = new THREE.Mesh(plantHitGeo, plantHitMat);
        tomatoHit.position.y = 0.28;
        tomatoHit.userData.plantId = plantId;
        tomato.add(tomatoHit);

        // Vertical trellising twine + overhead Tomahook high-wire spool + snap-on stem clips
        const trellisTwine = new THREE.Mesh(twineGeo, twineMat);
        trellisTwine.position.set(0, 0.94, 0);
        const hook = new THREE.Mesh(tomahookGeo, hookMat);
        hook.position.set(0, 1.86, 0);
        tomato.add(trellisTwine, hook);

        [0.16, 0.34, 0.5].forEach((cy) => {
          const clip = new THREE.Mesh(stemClipGeo, clipMat);
          clip.rotation.x = Math.PI / 2;
          clip.position.set(0, cy, 0);
          tomato.add(clip);
        });

        const tomatoFoliage = new THREE.Group();
        const tomatoLeaves: Array<{ mesh: THREE.Mesh; baseRotX: number }> = [];
        const stemVariant = organicStemGeos[(rIdx + cIdx) % organicStemGeos.length];
        const stem = new THREE.Mesh(stemVariant, stemMat);
        stem.castShadow = true;
        tomatoFoliage.add(stem);

        // Small lateral auxiliary sucker shoot emerging from lower leaf axil
        const suckerShoot = new THREE.Mesh(branchGeo, stemMat);
        const suckerAng = rIdx * 1.2 + cIdx * 0.7;
        suckerShoot.position.set(Math.cos(suckerAng) * 0.025, 0.22, Math.sin(suckerAng) * 0.025);
        suckerShoot.rotation.z = -Math.cos(suckerAng) * 0.45;
        suckerShoot.rotation.x = Math.sin(suckerAng) * 0.45;
        suckerShoot.scale.set(0.72, 0.65, 0.72);
        tomatoFoliage.add(suckerShoot);

        // Compound pinnate leaves arranged on golden-angle spiral (137.5° phyllotaxis; pruned lower stem below 0.15m)
        [0.155, 0.23, 0.31, 0.4, 0.48, 0.55].forEach((hy, tIdx) => {
          const angle = tIdx * 2.39996 + rIdx * 0.85 + cIdx * 0.55;
          const petiole = new THREE.Mesh(branchGeo, stemMat);
          petiole.position.set(
            Math.cos(angle) * 0.052,
            hy + 0.018,
            Math.sin(angle) * 0.052,
          );
          petiole.rotation.z = -Math.cos(angle) * 0.84;
          petiole.rotation.x = Math.sin(angle) * 0.84;
          tomatoFoliage.add(petiole);

          const leafMat =
            tIdx === 0 ? this.lowerLeafMat : tIdx >= 4 ? crownMat : this.foliageMat;
          const leafScale = tIdx >= 4 ? 0.78 : tIdx === 0 ? 0.9 : 1.05;

          const terminalLeaf = new THREE.Mesh(tomatoLeafGeo, leafMat);
          terminalLeaf.position.set(
            Math.cos(angle) * 0.105,
            hy + 0.04,
            Math.sin(angle) * 0.105,
          );
          terminalLeaf.rotation.y = Math.atan2(-Math.cos(angle), -Math.sin(angle));
          terminalLeaf.rotation.x = tIdx === 0 ? 0.24 : 0.18;
          terminalLeaf.scale.setScalar(leafScale);
          terminalLeaf.castShadow = true;
          tomatoFoliage.add(terminalLeaf);
          tomatoLeaves.push({ mesh: terminalLeaf, baseRotX: tIdx === 0 ? 0.24 : 0.18 });

          // Two pairs of serrated lateral leaflets along the rachis
          [0.068, 0.092].forEach((rDist, pairIdx) => {
            [-1, 1].forEach((side) => {
              const sideLeaf = new THREE.Mesh(tomatoLeafletGeo, leafMat);
              const perp = angle + side * (0.76 - pairIdx * 0.12);
              sideLeaf.position.set(
                Math.cos(angle) * rDist + Math.cos(perp) * 0.028,
                hy + 0.032 - pairIdx * 0.004,
                Math.sin(angle) * rDist + Math.sin(perp) * 0.028,
              );
              sideLeaf.rotation.y = Math.atan2(-Math.cos(perp), -Math.sin(perp));
              sideLeaf.rotation.x = 0.08;
              sideLeaf.scale.setScalar(leafScale * (pairIdx === 0 ? 0.94 : 0.76));
              sideLeaf.castShadow = true;
              tomatoFoliage.add(sideLeaf);
              tomatoLeaves.push({ mesh: sideLeaf, baseRotX: 0.08 });
            });
          });
        });

        const crownLeaf = new THREE.Mesh(tomatoLeafletGeo, crownMat);
        crownLeaf.position.set(0, 0.59, 0);
        crownLeaf.rotation.x = -0.35;
        tomatoFoliage.add(crownLeaf);
        tomatoLeaves.push({ mesh: crownLeaf, baseRotX: -0.35 });

        // Reflexed yellow tomato flower trusses with anther cones
        const tFlowers = new THREE.Group();
        [0.31, 0.44].forEach((fy, fIdx) => {
          const fa = fIdx * 2.3 + rIdx;
          const cluster = new THREE.Group();
          cluster.position.set(Math.cos(fa) * 0.065, fy, Math.sin(fa) * 0.065);
          for (let p = 0; p < 5; p++) {
            const petal = new THREE.Mesh(petalGeo, this.flowerMat);
            petal.rotation.y = (p / 5) * Math.PI * 2;
            petal.rotation.x = -0.28;
            cluster.add(petal);
          }
          const stamen = new THREE.Mesh(stamenGeo, stamenMat);
          stamen.position.y = 0.006;
          cluster.add(stamen);
          tFlowers.add(cluster);
        });
        tomatoFoliage.add(tFlowers);

        // Curved peduncle trusses carrying 4 sequentially ripening tomatoes (crimson base -> green tip)
        const tFruits = new THREE.Group();
        const trussGroup = new THREE.Group();
        trussGroup.position.set(0, 0.25, 0);
        trussGroup.rotation.y = cIdx * 0.95 + rIdx * 1.4;
        const peduncle = new THREE.Mesh(peduncleGeo, stemMat);
        trussGroup.add(peduncle);

        const trussStops: Array<[number, number, number, number]> = [
          [0.036, -0.015, 0.01, 1.12],
          [0.062, -0.028, 0.026, 0.96],
          [0.084, -0.045, 0.016, 0.82],
          [0.104, -0.062, 0.028, 0.68],
        ];
        trussStops.forEach(([fx, fy, fz, fScale], fStopIdx) => {
          const fruitMat = this.tomatoTrussMats[fStopIdx] ?? this.tomatoFruitMat;
          const fruit = new THREE.Mesh(tomatoGeo, fruitMat);
          fruit.position.set(fx, fy, fz);
          fruit.scale.setScalar(fScale);
          fruit.castShadow = true;
          const calyx = new THREE.Mesh(calyxGeo, calyxMat);
          calyx.position.set(fx, fy + 0.021 * fScale, fz);
          calyx.scale.setScalar(fScale);
          trussGroup.add(fruit, calyx);
        });
        tFruits.add(trussGroup);
        tomatoFoliage.add(tFruits);

        tomato.add(tomatoFoliage);

        this.tomatoPlantsGroup.add(tomato);
        this.animatedPlants.push({
          id: plantId,
          bedIndex,
          slotIndex,
          group: tomato,
          hitMesh: tomatoHit,
          phaseOffset,
          baseScale,
          foliageGroup: tomatoFoliage,
          leaves: tomatoLeaves,
          flowersGroup: tFlowers,
          fruitsGroup: tFruits,
          trellisTwine,
          cropKind: 'tomato',
        });

        // 2. Hydroponic Butterhead Lettuce Rosette (Unit 04)
        const lettuce = new THREE.Group();
        lettuce.position.set(bx, 0.16, pz);
        const lettuceHit = new THREE.Mesh(plantHitGeo, plantHitMat);
        lettuceHit.position.y = 0.14;
        lettuceHit.scale.set(0.9, 0.6, 0.9);
        lettuceHit.userData.plantId = plantId;
        lettuce.add(lettuceHit);
        const lettuceFoliage = new THREE.Group();
        const lettuceLeaves: Array<{ mesh: THREE.Mesh; baseRotX: number }> = [];

        for (let i = 0; i < 8; i++) {
          const a = (i / 8) * Math.PI * 2 + rIdx * 0.3;
          const rLeaf = new THREE.Mesh(rosetteLeafGeo, this.foliageMat);
          const rx = -0.24 - (i % 2) * 0.15;
          rLeaf.position.set(Math.cos(a) * 0.028, 0.022 + (i % 2) * 0.015, Math.sin(a) * 0.028);
          rLeaf.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
          rLeaf.rotation.x = rx;
          rLeaf.castShadow = true;
          lettuceFoliage.add(rLeaf);
          lettuceLeaves.push({ mesh: rLeaf, baseRotX: rx });
        }
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2 + 0.4;
          const innerLeaf = new THREE.Mesh(rosetteLeafGeo, crownMat);
          innerLeaf.position.set(Math.cos(a) * 0.014, 0.045, Math.sin(a) * 0.014);
          innerLeaf.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
          innerLeaf.rotation.x = -0.58;
          innerLeaf.scale.set(0.68, 0.85, 0.68);
          lettuceFoliage.add(innerLeaf);
          lettuceLeaves.push({ mesh: innerLeaf, baseRotX: -0.58 });
        }
        lettuce.add(lettuceFoliage);
        this.lettucePlantsGroup.add(lettuce);
        this.animatedPlants.push({
          id: plantId,
          bedIndex,
          slotIndex,
          group: lettuce,
          hitMesh: lettuceHit,
          phaseOffset,
          baseScale,
          foliageGroup: lettuceFoliage,
          leaves: lettuceLeaves,
          cropKind: 'lettuce',
        });

        // 3. Mulched Bell Pepper Plant (Unit 05)
        const pepper = new THREE.Group();
        pepper.position.set(bx, 0.11, pz);
        const pepperHit = new THREE.Mesh(plantHitGeo, plantHitMat);
        pepperHit.position.y = 0.2;
        pepperHit.userData.plantId = plantId;
        pepper.add(pepperHit);
        const pepperFoliage = new THREE.Group();
        const pepperLeaves: Array<{ mesh: THREE.Mesh; baseRotX: number }> = [];

        const pStem = new THREE.Mesh(stemGeo, stemMat);
        pStem.scale.set(1.12, 0.72, 1.12);
        pStem.position.y = 0.18;
        pStem.castShadow = true;
        pepperFoliage.add(pStem);

        [0.14, 0.22, 0.29, 0.34].forEach((hy, tIdx) => {
          const a = tIdx * 1.9 + cIdx * 0.6;
          const pLeaf = new THREE.Mesh(pepperLeafGeo, tIdx >= 2 ? crownMat : this.foliageMat);
          pLeaf.position.set(Math.cos(a) * 0.035, hy, Math.sin(a) * 0.035);
          pLeaf.rotation.y = Math.atan2(-Math.cos(a), -Math.sin(a));
          pLeaf.rotation.x = 0.12;
          pLeaf.castShadow = true;
          pepperFoliage.add(pLeaf);
          pepperLeaves.push({ mesh: pLeaf, baseRotX: 0.12 });
        });

        const pFlowers = new THREE.Group();
        const pfCluster = new THREE.Group();
        pfCluster.position.set(0.042, 0.26, 0.032);
        for (let p = 0; p < 5; p++) {
          const petal = new THREE.Mesh(petalGeo, whiteFlowerMat);
          petal.rotation.y = (p / 5) * Math.PI * 2;
          petal.rotation.x = -0.22;
          pfCluster.add(petal);
        }
        const pStamen = new THREE.Mesh(stamenGeo, stamenMat);
        pStamen.position.y = 0.005;
        pfCluster.add(pStamen);
        pFlowers.add(pfCluster);
        pepperFoliage.add(pFlowers);

        const pFruits = new THREE.Group();
        const podA = new THREE.Mesh(pepperGeo, this.pepperFruitMat);
        podA.position.set(-0.04, 0.18, 0.035);
        podA.castShadow = true;
        const calyxPA = new THREE.Mesh(calyxGeo, calyxMat);
        calyxPA.position.set(-0.04, 0.212, 0.035);
        const podB = new THREE.Mesh(pepperGeo, this.pepperFruitMat);
        podB.position.set(0.036, 0.16, -0.03);
        podB.scale.setScalar(0.85);
        podB.castShadow = true;
        const calyxPB = new THREE.Mesh(calyxGeo, calyxMat);
        calyxPB.position.set(0.036, 0.187, -0.03);
        calyxPB.scale.setScalar(0.85);
        pFruits.add(podA, calyxPA, podB, calyxPB);
        pepperFoliage.add(pFruits);

        pepper.add(pepperFoliage);

        this.pepperPlantsGroup.add(pepper);
        this.animatedPlants.push({
          id: plantId,
          bedIndex,
          slotIndex,
          group: pepper,
          hitMesh: pepperHit,
          phaseOffset,
          baseScale,
          foliageGroup: pepperFoliage,
          leaves: pepperLeaves,
          flowersGroup: pFlowers,
          fruitsGroup: pFruits,
          cropKind: 'pepper',
        });
      });
    });

    const beesBuilt = buildPollinatorBees(BED_XS, this.disposables);
    this.pollinatorsGroup = beesBuilt.group;
    this.pollinatorBees = beesBuilt.bees;
    this.rootGroup.add(this.pollinatorsGroup);

    this.rootGroup.add(
      this.tomatoPlantsGroup,
      this.lettucePlantsGroup,
      this.pepperPlantsGroup,
    );
    this.disposables.push(
      stemMat,
      this.foliageMat,
      crownMat,
      this.lowerLeafMat,
      this.flowerMat,
      whiteFlowerMat,
      calyxMat,
      stamenMat,
      this.tomatoFruitMat,
      ...this.tomatoTrussMats,
      this.pepperFruitMat,
      twineMat,
      clipMat,
      hookMat,
      ...organicStemGeos,
      stemGeo,
      branchGeo,
      tomatoLeafGeo,
      tomatoLeafletGeo,
      peduncleGeo,
      rosetteLeafGeo,
      pepperLeafGeo,
      petalGeo,
      stamenGeo,
      tomatoGeo,
      calyxGeo,
      pepperGeo,
      twineGeo,
      stemClipGeo,
      tomahookGeo,
      plantHitGeo,
      plantHitMat,
      plantRingGeo,
      plantRingMat,
      hoverRingGeo,
      hoverRingMat,
    );
  }

  private buildRootMesh() {
    const built = buildBotanicalRootsInstanced(BED_XS, PLANT_ZS);
    this.rootsMesh = built.mesh;
    this.rootsMat = built.material;
    this.rootsMesh.renderOrder = 2;
    this.rootsGroup.add(this.rootsMesh);
    this.rootGroup.add(this.rootsGroup);
    this.disposables.push(built.geometry, built.material);
  }

  private buildPolyhouseStructure(anisotropy: number) {
    const pw = POLY_W;
    const pd = POLY_D;
    const ph = POLY_H;
    const ridge = POLY_RIDGE;

    const galvMaps = createGalvanizedSteelMaps(anisotropy, this.disposables);
    const walkwayMaps = createConcreteMaps(anisotropy, 1, 6, this.disposables);
    const polyfilmNormal = createPolyfilmNormalMap(anisotropy, this.disposables);
    const shadowTex = createContactShadowTexture(anisotropy, this.disposables);

    const frameMat = new THREE.MeshStandardMaterial({
      color: 0xd0d8e0,
      map: galvMaps.map,
      normalMap: galvMaps.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      roughnessMap: galvMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.88,
    });
    const ridgeMat = new THREE.MeshStandardMaterial({
      color: 0x9aa6b2,
      map: galvMaps.map,
      normalMap: galvMaps.normalMap,
      roughnessMap: galvMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.85,
    });
    const brassMat = new THREE.MeshStandardMaterial({
      color: 0xc29243,
      roughness: 0.34,
      metalness: 0.86,
    });
    const basePlateMat = new THREE.MeshStandardMaterial({
      color: 0x475569,
      roughness: 0.48,
      metalness: 0.82,
    });
    const walkwayMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: walkwayMaps.map,
      normalMap: walkwayMaps.normalMap,
      normalScale: new THREE.Vector2(0.75, 0.75),
      roughnessMap: walkwayMaps.roughnessMap,
      roughness: 1.0,
      metalness: 0.04,
    });
    this.glazingMat = new THREE.MeshPhysicalMaterial({
      color: 0xd8ebe8,
      normalMap: polyfilmNormal,
      normalScale: new THREE.Vector2(0.32, 0.32),
      transparent: true,
      opacity: 0.13,
      roughness: 0.16,
      metalness: 0.02,
      ior: 1.48,
      clearcoat: 0.85,
      clearcoatRoughness: 0.12,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const glazingMat = this.glazingMat;

    const netTex = createInsectNetTexture(anisotropy);
    const insectNetMat = new THREE.MeshBasicMaterial({
      map: netTex,
      transparent: true,
      opacity: 0.58,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const apronMat = new THREE.MeshStandardMaterial({
      color: 0x26322b,
      roughness: 0.58,
      metalness: 0.55,
      side: THREE.DoubleSide,
    });
    const shadeMat = new THREE.MeshStandardMaterial({
      color: 0xdbeafe,
      roughness: 0.35,
      metalness: 0.72,
      transparent: true,
      opacity: 0.38,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const wireMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.25,
      metalness: 0.9,
    });
    const tankMat = new THREE.MeshPhysicalMaterial({
      color: 0x0f6b64,
      transparent: true,
      opacity: 0.82,
      roughness: 0.26,
      metalness: 0.06,
    });
    const tankBMat = new THREE.MeshPhysicalMaterial({
      color: 0xa1510b,
      transparent: true,
      opacity: 0.82,
      roughness: 0.26,
      metalness: 0.06,
    });
    const housingMat = new THREE.MeshStandardMaterial({
      color: 0x2a352f,
      roughness: 0.42,
      metalness: 0.75,
    });
    const bladeMat = new THREE.MeshStandardMaterial({
      color: 0xd97736,
      roughness: 0.34,
      metalness: 0.72,
    });
    const fogMat = new THREE.MeshBasicMaterial({
      color: 0xd1fae5,
      transparent: true,
      opacity: 0.34,
      depthWrite: false,
    });
    const airflowMat = new THREE.MeshBasicMaterial({
      color: 0x99f6e4,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
    });
    const ventPlumeMat = new THREE.MeshBasicMaterial({
      color: 0xfde68a,
      transparent: true,
      opacity: 0.22,
      depthWrite: false,
    });
    this.growStripMat = new THREE.MeshStandardMaterial({
      color: 0xf472b6,
      emissive: 0xec4899,
      emissiveIntensity: 0.0,
      roughness: 0.3,
    });
    const stickyTrapMat = new THREE.MeshStandardMaterial({
      color: 0xfacc15,
      roughness: 0.42,
      metalness: 0.05,
      side: THREE.DoubleSide,
    });

    const addBeam = (a: THREE.Vector3, b: THREE.Vector3, radius: number, mat: THREE.Material) => {
      const dist = a.distanceTo(b);
      const geo = new THREE.CylinderGeometry(radius, radius, dist, 8);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.copy(a).add(b).multiplyScalar(0.5);
      mesh.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        b.clone().sub(a).normalize(),
      );
      mesh.castShadow = radius >= 0.015;
      this.polyhouseGroup.add(mesh);
      this.disposables.push(geo);
    };

    // Woven polypropylene commercial weed-mat groundcover inside polyhouse bays
    const weedMaps = createWovenWeedMatMaps(anisotropy, this.disposables);
    const weedMatMaterial = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: weedMaps.map,
      normalMap: weedMaps.normalMap,
      normalScale: new THREE.Vector2(0.85, 0.85),
      roughnessMap: weedMaps.roughnessMap,
      roughness: 0.92,
      metalness: 0.05,
    });
    const weedMatGeo = new THREE.PlaneGeometry(pw * 1.98, pd * 1.98);
    const weedMatMesh = new THREE.Mesh(weedMatGeo, weedMatMaterial);
    weedMatMesh.rotation.x = -Math.PI / 2;
    weedMatMesh.position.set(0, 0.0035, 0);
    weedMatMesh.receiveShadow = true;
    this.polyhouseGroup.add(weedMatMesh);
    this.disposables.push(weedMatMaterial, weedMatGeo);

    // Central Brushed Concrete Walkway Aisle
    const aisleGeo = new THREE.BoxGeometry(0.76, 0.025, pd * 1.98);
    const aisleMesh = new THREE.Mesh(aisleGeo, walkwayMat);
    aisleMesh.position.set(0, 0.013, 0);
    aisleMesh.receiveShadow = true;
    this.polyhouseGroup.add(aisleMesh);

    // Perimeter Steel Foundation Curb Baseboard flanking polyhouse footprint
    const sideCurbGeo = new THREE.BoxGeometry(0.04, 0.09, pd * 2);
    const rearCurbGeo = new THREE.BoxGeometry(pw * 2, 0.09, 0.04);
    const frontWingCurbGeo = new THREE.BoxGeometry(pw - 0.66, 0.09, 0.04);
    [-pw, pw].forEach((cx) => {
      const sideCurb = new THREE.Mesh(sideCurbGeo, basePlateMat);
      sideCurb.position.set(cx, 0.045, 0);
      sideCurb.castShadow = true;
      sideCurb.receiveShadow = true;
      this.polyhouseGroup.add(sideCurb);
    });
    const rearCurb = new THREE.Mesh(rearCurbGeo, basePlateMat);
    rearCurb.position.set(0, 0.045, -pd);
    this.polyhouseGroup.add(rearCurb);
    [-1, 1].forEach((s) => {
      const wingCurb = new THREE.Mesh(frontWingCurbGeo, basePlateMat);
      wingCurb.position.set(s * (0.66 + (pw - 0.66) * 0.5), 0.045, pd);
      this.polyhouseGroup.add(wingCurb);
    });
    this.disposables.push(sideCurbGeo, rearCurbGeo, frontWingCurbGeo);

    // 1. 4-Bay Galvanized Gothic Arch Trusses + Anchor Bolted Baseplates + Gussets + Wind Cross-Bracing
    const plateGeo = new THREE.BoxGeometry(0.14, 0.028, 0.14);
    const postShadowGeo = new THREE.PlaneGeometry(0.32, 0.32);
    const postShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const boltGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.024, 6);
    const gussetGeo = new THREE.CylinderGeometry(0.036, 0.036, 0.095, 10);
    const zBays = [-pd, -pd * 0.33, pd * 0.33, pd];

    zBays.forEach((bz) => {
      [-pw, pw].forEach((bx) => {
        const postShadow = new THREE.Mesh(postShadowGeo, postShadowMat);
        postShadow.rotation.x = -Math.PI / 2;
        postShadow.position.set(bx, 0.004, bz);
        this.polyhouseGroup.add(postShadow);

        const plate = new THREE.Mesh(plateGeo, basePlateMat);
        plate.position.set(bx, 0.014, bz);
        this.polyhouseGroup.add(plate);
        // 4 corner anchor bolts per baseplate
        [-0.045, 0.045].forEach((ox) => {
          [-0.045, 0.045].forEach((oz) => {
            const bolt = new THREE.Mesh(boltGeo, wireMat);
            bolt.position.set(bx + ox, 0.03, bz + oz);
            this.polyhouseGroup.add(bolt);
          });
        });

        addBeam(new THREE.Vector3(bx, 0, bz), new THREE.Vector3(bx, ph, bz), 0.028, frameMat);

        // Eave knee gusset sleeve collar
        const eaveCollar = new THREE.Mesh(gussetGeo, basePlateMat);
        eaveCollar.position.set(bx, ph, bz);
        this.polyhouseGroup.add(eaveCollar);
      });

      const archCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(-pw, ph, bz),
        new THREE.Vector3(-pw * 0.64, ph + 0.56, bz),
        new THREE.Vector3(-0.24, ridge - 0.08, bz),
        new THREE.Vector3(0, ridge, bz),
        new THREE.Vector3(0.24, ridge - 0.08, bz),
        new THREE.Vector3(pw * 0.64, ph + 0.56, bz),
        new THREE.Vector3(pw, ph, bz),
      ]);
      const archGeo = new THREE.TubeGeometry(archCurve, 28, 0.022, 8, false);
      const archMesh = new THREE.Mesh(archGeo, frameMat);
      archMesh.castShadow = true;
      this.polyhouseGroup.add(archMesh);
      this.disposables.push(archGeo);

      addBeam(new THREE.Vector3(-pw, ph, bz), new THREE.Vector3(pw, ph, bz), 0.016, frameMat);
      addBeam(new THREE.Vector3(0, ph, bz), new THREE.Vector3(0, ridge, bz), 0.013, frameMat);
      // Diagonal truss knee struts
      addBeam(new THREE.Vector3(-pw * 0.72, ph, bz), new THREE.Vector3(-pw * 0.56, ph + 0.58, bz), 0.011, frameMat);
      addBeam(new THREE.Vector3(pw * 0.72, ph, bz), new THREE.Vector3(pw * 0.56, ph + 0.58, bz), 0.011, frameMat);
    });

    // Diagonal wind cross-bracing tie rods on end bays + animated roll-up curtain crank tubes
    const crankTubeGeo = new THREE.CylinderGeometry(0.013, 0.013, pd * 2, 8);
    crankTubeGeo.rotateX(Math.PI / 2);
    [-pw, pw].forEach((bx) => {
      addBeam(new THREE.Vector3(bx, 0.22, -pd), new THREE.Vector3(bx, ph, -pd * 0.33), 0.008, wireMat);
      addBeam(new THREE.Vector3(bx, ph, -pd), new THREE.Vector3(bx, 0.22, -pd * 0.33), 0.008, wireMat);
      addBeam(new THREE.Vector3(bx, 0.22, pd * 0.33), new THREE.Vector3(bx, ph, pd), 0.008, wireMat);
      addBeam(new THREE.Vector3(bx, ph, pd * 0.33), new THREE.Vector3(bx, 0.22, pd), 0.008, wireMat);

      const crankBar = new THREE.Mesh(crankTubeGeo, wireMat);
      crankBar.position.set(bx + (bx > 0 ? 0.032 : -0.032), 0.26, 0);
      this.polyhouseGroup.add(crankBar);
      this.sideCrankBars.push(crankBar);
    });

    // Longitudinal gutters, purlins & ridge spine
    addBeam(new THREE.Vector3(-pw, ph, -pd), new THREE.Vector3(-pw, ph, pd), 0.024, frameMat);
    addBeam(new THREE.Vector3(pw, ph, -pd), new THREE.Vector3(pw, ph, pd), 0.024, frameMat);
    addBeam(new THREE.Vector3(-pw * 0.58, ph + 0.58, -pd), new THREE.Vector3(-pw * 0.58, ph + 0.58, pd), 0.015, frameMat);
    addBeam(new THREE.Vector3(pw * 0.58, ph + 0.58, -pd), new THREE.Vector3(pw * 0.58, ph + 0.58, pd), 0.015, frameMat);
    addBeam(new THREE.Vector3(0, ridge, -pd), new THREE.Vector3(0, ridge, pd), 0.027, ridgeMat);

    // 2. Pillowed Curved Double-Layer UV Polyfilm Roof Glazing (inter-bay droop + tension normal map)
    const buildRoofSlope = (sideSign: -1 | 1) => {
      const geo = createPillowRoofSlopeGeometry(sideSign, pw, ph, ridge, pd);
      const mesh = new THREE.Mesh(geo, glazingMat);
      this.polyhouseGroup.add(mesh);
      this.disposables.push(geo);
    };
    buildRoofSlope(-1);
    buildRoofSlope(1);

    // 3. Animated Top Ridge Vent Flap + Rack-and-Pinion Struts + Thermal Convection Plumes
    this.ridgeVentFlap = new THREE.Group();
    this.ridgeVentFlap.position.set(0, ridge, 0);
    const ventPanelGeo = new THREE.BoxGeometry(0.56, 0.014, pd * 1.97);
    const ventPanel = new THREE.Mesh(ventPanelGeo, glazingMat);
    ventPanel.position.set(0.27, 0.01, 0);
    const ventFrameGeo = new THREE.EdgesGeometry(ventPanelGeo);
    const ventEdges = new THREE.LineSegments(ventFrameGeo, ridgeMat);
    ventEdges.position.copy(ventPanel.position);
    const ventStrutGeo = new THREE.CylinderGeometry(0.008, 0.008, 0.24, 6);
    [-1.4, 0, 1.4].forEach((vz) => {
      const strut = new THREE.Mesh(ventStrutGeo, basePlateMat);
      strut.position.set(0.35, -0.1, vz);
      strut.rotation.z = 0.22;
      this.ridgeVentFlap.add(strut);
    });
    this.ridgeVentFlap.add(ventPanel, ventEdges);
    this.polyhouseGroup.add(this.ridgeVentFlap);

    const plumeGeo = new THREE.CylinderGeometry(0.014, 0.036, 0.26, 8);
    [-1.4, -0.45, 0.45, 1.4].forEach((vz, idx) => {
      const vp = new THREE.Mesh(plumeGeo, ventPlumeMat);
      vp.position.set(0.18, ridge + 0.14, vz);
      this.ventPlumesGroup.add(vp);
      this.ventPlumes.push({ mesh: vp, bz: vz, phase: idx * 0.25 });
    });
    this.polyhouseGroup.add(this.ventPlumesGroup);

    // 4. 40-Mesh Anti-Insect Side Screens + Roll-Up Polyfilm Side Curtains + Galvanized Apron
    const sideNetGeo = new THREE.PlaneGeometry(pd * 2, ph - 0.22);
    const apronGeo = new THREE.PlaneGeometry(pd * 2, 0.22);
    const curtainSpan = ph - 0.26;
    const sideCurtainGeo = new THREE.PlaneGeometry(pd * 2, curtainSpan);
    // Shift geometry pivot to top eave so vertical scaling rolls cleanly upward from bottom
    sideCurtainGeo.translate(0, -curtainSpan / 2, 0);
    [-1, 1].forEach((sideSign) => {
      const net = new THREE.Mesh(sideNetGeo, insectNetMat);
      net.position.set(sideSign * pw, 0.22 + (ph - 0.22) / 2, 0);
      net.rotation.y = Math.PI / 2;
      this.polyhouseGroup.add(net);

      const curtain = new THREE.Mesh(sideCurtainGeo, glazingMat);
      curtain.position.set(sideSign * (pw + (sideSign > 0 ? 0.018 : -0.018)), ph - 0.02, 0);
      curtain.rotation.y = Math.PI / 2;
      this.polyhouseGroup.add(curtain);
      this.sideCurtains.push(curtain);

      const apron = new THREE.Mesh(apronGeo, apronMat);
      apron.position.set(sideSign * pw, 0.11, 0);
      apron.rotation.y = Math.PI / 2;
      this.polyhouseGroup.add(apron);
    });

    // 5. Animated Retractable Aluminet Shade Net
    const shadeGeo = new THREE.PlaneGeometry(pw * 1.94, pd * 1.94);
    shadeGeo.rotateX(-Math.PI / 2);
    shadeGeo.translate(0, 0, pd * 0.97);
    this.shadeNetMesh = new THREE.Mesh(shadeGeo, shadeMat);
    this.shadeNetMesh.position.set(0, ph + 0.03, -pd * 0.97);
    this.polyhouseGroup.add(this.shadeNetMesh);

    // 6. Twin Rear Exhaust Fans with Gravity Backdraft Louver Slats (z = -pd)
    const shroudGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.12, 20, 1, true);
    const fanFrameGeo = new THREE.BoxGeometry(0.72, 0.72, 0.08);
    const hubGeo = new THREE.CylinderGeometry(0.06, 0.06, 0.09, 12);
    const bladeGeo = new THREE.BoxGeometry(0.055, 0.22, 0.01);
    const louverGeo = new THREE.BoxGeometry(0.64, 0.082, 0.01);
    louverGeo.translate(0, -0.041, 0); // hinge at top edge so louver swings outward when fan runs

    [-1.65, 1.65].forEach((fx) => {
      const fanGroup = new THREE.Group();
      fanGroup.position.set(fx, 0.95, -pd);
      const fanBox = new THREE.Mesh(fanFrameGeo, housingMat);
      fanBox.position.z = -0.02;
      const shroud = new THREE.Mesh(shroudGeo, housingMat);
      shroud.rotation.x = Math.PI / 2;
      fanGroup.add(fanBox, shroud);

      const impeller = new THREE.Group();
      const hub = new THREE.Mesh(hubGeo, housingMat);
      hub.rotation.x = Math.PI / 2;
      impeller.add(hub);

      for (let b = 0; b < 5; b++) {
        const blade = new THREE.Mesh(bladeGeo, bladeMat);
        const angle = (b / 5) * Math.PI * 2;
        blade.position.set(Math.cos(angle) * 0.14, Math.sin(angle) * 0.14, 0);
        blade.rotation.z = angle + Math.PI / 2;
        blade.rotation.y = 0.28;
        impeller.add(blade);
      }
      fanGroup.add(impeller);

      // 6 hinged exterior discharge louver slats
      for (let l = 0; l < 6; l++) {
        const louver = new THREE.Mesh(louverGeo, frameMat);
        louver.position.set(0, 0.27 - l * 0.105, -0.068);
        fanGroup.add(louver);
        this.fanLouvers.push(louver);
      }

      this.fanBlades.push(impeller);
      this.polyhouseGroup.add(fanGroup);
    });
    this.disposables.push(
      postShadowGeo,
      postShadowMat,
      crankTubeGeo,
      sideCurtainGeo,
      fanFrameGeo,
      louverGeo,
    );

    // 6b. Overhead Horizontal Airflow (HAF) Stirring Fans suspended beneath center aisle purlins
    const hafDrumGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.14, 16, 1, true);
    const hafBladeGeo = new THREE.BoxGeometry(0.032, 0.12, 0.008);
    const hafHubGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.05, 10);
    const hafMountGeo = new THREE.CylinderGeometry(0.01, 0.01, 0.28, 6);
    [-1.12, 1.12].forEach((hz, hIdx) => {
      const hafGroup = new THREE.Group();
      hafGroup.position.set(0, ph + 0.14, hz);
      hafGroup.rotation.x = 0.18;
      if (hIdx === 1) hafGroup.rotation.y = Math.PI;
      const mount = new THREE.Mesh(hafMountGeo, frameMat);
      mount.position.set(0, 0.18, 0);
      const drum = new THREE.Mesh(hafDrumGeo, housingMat);
      drum.rotation.x = Math.PI / 2;
      const hafRotor = new THREE.Group();
      const hub = new THREE.Mesh(hafHubGeo, housingMat);
      hub.rotation.x = Math.PI / 2;
      hafRotor.add(hub);
      for (let b = 0; b < 4; b++) {
        const ang = (b / 4) * Math.PI * 2;
        const bl = new THREE.Mesh(hafBladeGeo, bladeMat);
        bl.position.set(Math.cos(ang) * 0.075, Math.sin(ang) * 0.075, 0);
        bl.rotation.z = ang + Math.PI / 2;
        bl.rotation.y = 0.34;
        hafRotor.add(bl);
      }
      hafGroup.add(mount, drum, hafRotor);
      this.hafFanBlades.push(hafRotor);
      this.polyhouseGroup.add(hafGroup);
    });
    this.disposables.push(hafDrumGeo, hafBladeGeo, hafHubGeo, hafMountGeo);

    // Pad-to-Fan Evaporative Airflow Streamlines
    const streamGeo = new THREE.BoxGeometry(0.018, 0.018, 0.56);
    BED_XS.forEach((bx, bIdx) => {
      [0, 1].forEach((lane) => {
        const sm = new THREE.Mesh(streamGeo, airflowMat);
        const y = 0.52 + lane * 0.42;
        sm.position.set(bx, y, 0);
        this.airflowGroup.add(sm);
        this.airflowStreams.push({
          mesh: sm,
          bx,
          phase: (bIdx * 0.23 + lane * 0.5) % 1,
          y,
        });
      });
    });
    this.polyhouseGroup.add(this.airflowGroup);

    // 7. Overhead Trellis Wires + Horticultural LED Grow Light Bars + PAR Cones + Yellow Sticky IPM Traps
    const wireGeo = new THREE.CylinderGeometry(0.0055, 0.0055, pd * 1.94, 6);
    const ledHousingGeo = new THREE.BoxGeometry(0.09, 0.032, pd * 1.65);
    const ledStripGeo = new THREE.BoxGeometry(0.055, 0.012, pd * 1.62);
    const ledConeGeo = new THREE.CylinderGeometry(0.06, 0.42, 1.15, 10, 1, true);
    this.ledConeMat = new THREE.MeshBasicMaterial({
      color: 0xf472b6,
      transparent: true,
      opacity: 0.065,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    });
    const trapGeo = new THREE.BoxGeometry(0.11, 0.16, 0.006);

    BED_XS.forEach((bx, idx) => {
      const wire = new THREE.Mesh(wireGeo, wireMat);
      wire.rotation.x = Math.PI / 2;
      wire.position.set(bx, 1.94, 0);
      this.trellisWiresGroup.add(wire);

      const ledHousing = new THREE.Mesh(ledHousingGeo, housingMat);
      ledHousing.position.set(bx, ph - 0.02, 0);
      const ledStrip = new THREE.Mesh(ledStripGeo, this.growStripMat);
      ledStrip.position.set(bx, ph - 0.04, 0);
      this.growLightsGroup.add(ledHousing, ledStrip);

      const ledCone = new THREE.Mesh(ledConeGeo, this.ledConeMat);
      ledCone.position.set(bx, ph - 0.62, 0);
      ledCone.scale.set(1, 1, 2.8);
      this.ledConesGroup.add(ledCone);

      const trap = new THREE.Mesh(trapGeo, stickyTrapMat);
      trap.position.set(bx + (idx % 2 === 0 ? 0.18 : -0.18), 1.18, idx % 2 === 0 ? -0.75 : 0.75);
      trap.rotation.y = 0.4;
      this.polyhouseGroup.add(trap);
    });
    this.polyhouseGroup.add(this.trellisWiresGroup);
    this.polyhouseGroup.add(this.growLightsGroup);
    this.polyhouseGroup.add(this.ledConesGroup);

    // 8. High-Pressure Cooling Fogger Lines + Mist Particles
    const fogPipeGeo = new THREE.CylinderGeometry(0.009, 0.009, pd * 1.9, 8);
    const nozzleGeo = new THREE.CylinderGeometry(0.013, 0.008, 0.028, 8);
    const mistGeo = new THREE.SphereGeometry(0.016, 6, 6);
    [-1.65, 1.65].forEach((fx) => {
      const fPipe = new THREE.Mesh(fogPipeGeo, wireMat);
      fPipe.rotation.x = Math.PI / 2;
      fPipe.position.set(fx, ph - 0.05, 0);
      this.polyhouseGroup.add(fPipe);

      [-1.65, -0.55, 0.55, 1.65].forEach((fz, idx) => {
        const nozzle = new THREE.Mesh(nozzleGeo, brassMat);
        nozzle.position.set(fx, ph - 0.068, fz);
        this.polyhouseGroup.add(nozzle);

        for (let m = 0; m < 3; m++) {
          const drop = new THREE.Mesh(mistGeo, fogMat);
          const ox = fx + (m - 1) * 0.06;
          const oz = fz + ((m % 2) - 0.5) * 0.05;
          drop.position.set(ox, ph - 0.12, oz);
          this.foggerGroup.add(drop);
          this.foggerDrops.push({
            mesh: drop,
            bx: ox,
            pz: oz,
            phase: (idx * 0.27 + m * 0.34 + (fx > 0 ? 0.15 : 0)) % 1,
          });
        }
      });
    });
    this.polyhouseGroup.add(this.foggerGroup);

    // 9. Commercial Pressurized Fertigation Skid: A/B Tanks with Bolted Lids, Solenoid Valve, Disc Filter, Venturi & Pressure Gauge
    const skidTrayGeo = new THREE.BoxGeometry(0.56, 0.024, 0.92);
    const skidShadowGeo = new THREE.PlaneGeometry(0.84, 1.24);
    const skidShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTex,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const tankGeo = new THREE.CylinderGeometry(0.18, 0.18, 0.48, 18);
    const tankCapGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.036, 12);
    const tankBandGeo = new THREE.TorusGeometry(0.182, 0.008, 6, 18);
    const filterGeo = new THREE.CylinderGeometry(0.055, 0.055, 0.2, 12);
    const solenoidGeo = new THREE.BoxGeometry(0.062, 0.078, 0.062);
    const feedGeo = new THREE.CylinderGeometry(0.016, 0.016, 0.85, 8);
    const venturiGeo = new THREE.CylinderGeometry(0.022, 0.042, 0.14, 12);
    const gaugeGeo = new THREE.CylinderGeometry(0.045, 0.045, 0.022, 16);
    const gaugeFaceMat = new THREE.MeshStandardMaterial({
      color: 0xe2e8f0,
      roughness: 0.22,
      metalness: 0.1,
    });
    const skidShadow = new THREE.Mesh(skidShadowGeo, skidShadowMat);
    skidShadow.rotation.x = -Math.PI / 2;
    skidShadow.position.set(-2.96, 0.004, -1.9);
    const skidTray = new THREE.Mesh(skidTrayGeo, basePlateMat);
    skidTray.position.set(-2.98, 0.012, -1.9);
    skidTray.receiveShadow = true;

    const tankA = new THREE.Mesh(tankGeo, tankMat);
    tankA.position.set(-2.98, 0.26, -2.12);
    tankA.castShadow = true;
    const capA = new THREE.Mesh(tankCapGeo, housingMat);
    capA.position.set(-2.98, 0.515, -2.12);
    const tankB = new THREE.Mesh(tankGeo, tankBMat);
    tankB.position.set(-2.98, 0.26, -1.68);
    tankB.castShadow = true;
    const capB = new THREE.Mesh(tankCapGeo, housingMat);
    capB.position.set(-2.98, 0.515, -1.68);

    [0.16, 0.36].forEach((by) => {
      [-2.12, -1.68].forEach((bz) => {
        const band = new THREE.Mesh(tankBandGeo, housingMat);
        band.rotation.x = Math.PI / 2;
        band.position.set(-2.98, by, bz);
        this.fertigationGroup.add(band);
      });
    });

    const filter = new THREE.Mesh(filterGeo, housingMat);
    filter.position.set(-2.65, 0.2, -2.18);
    const solenoid = new THREE.Mesh(solenoidGeo, brassMat);
    solenoid.position.set(-2.8, 0.19, -2.2);
    const feedPipe = new THREE.Mesh(feedGeo, wireMat);
    feedPipe.rotation.z = Math.PI / 2;
    feedPipe.position.set(-2.45, 0.17, -2.2);
    const venturi = new THREE.Mesh(venturiGeo, brassMat);
    venturi.rotation.z = Math.PI / 2;
    venturi.position.set(-2.42, 0.17, -2.2);
    const gauge = new THREE.Mesh(gaugeGeo, gaugeFaceMat);
    gauge.rotation.x = Math.PI / 2;
    gauge.position.set(-2.54, 0.27, -2.2);

    // CO2 Enrichment Pressurized Bottle + Regulator Solenoid + Canopy Dosing Status LED
    const co2TankGeo = new THREE.CylinderGeometry(0.085, 0.085, 0.62, 14);
    const co2TankMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.34,
      metalness: 0.72,
    });
    const co2Tank = new THREE.Mesh(co2TankGeo, co2TankMat);
    co2Tank.position.set(-2.98, 0.33, -1.24);
    co2Tank.castShadow = true;
    const co2Valve = new THREE.Mesh(solenoidGeo, brassMat);
    co2Valve.position.set(-2.98, 0.68, -1.24);
    this.co2StatusMat = new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x5eead4,
      emissiveIntensity: 0.1,
      roughness: 0.3,
    });
    const co2BeaconGeo = new THREE.SphereGeometry(0.024, 10, 8);
    const co2Beacon = new THREE.Mesh(co2BeaconGeo, this.co2StatusMat);
    co2Beacon.position.set(-2.92, 0.71, -1.24);

    this.fertigationGroup.add(
      skidShadow,
      skidTray,
      tankA,
      capA,
      tankB,
      capB,
      filter,
      solenoid,
      feedPipe,
      venturi,
      gauge,
      co2Tank,
      co2Valve,
      co2Beacon,
    );
    this.polyhouseGroup.add(this.fertigationGroup);
    this.disposables.push(
      brassMat,
      boltGeo,
      gussetGeo,
      ventStrutGeo,
      skidTrayGeo,
      skidShadowGeo,
      skidShadowMat,
      tankCapGeo,
      tankBandGeo,
      solenoidGeo,
      venturiGeo,
      gaugeGeo,
      gaugeFaceMat,
      co2TankGeo,
      co2TankMat,
      co2BeaconGeo,
      this.co2StatusMat,
    );

    // 10. Front Gable Door Frame + Twin Evaporative Cellulose Cooling Pads (z = +pd)
    const padTex = createCoolingPadTexture(anisotropy);
    const padMat = new THREE.MeshStandardMaterial({
      map: padTex,
      roughness: 0.78,
      metalness: 0.08,
    });
    const padGeo = new THREE.BoxGeometry(1.68, 0.72, 0.065);
    const padHeaderGeo = new THREE.BoxGeometry(1.74, 0.045, 0.09);
    const padWaterGeo = new THREE.BoxGeometry(0.02, 0.11, 0.02);
    const padWaterMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      transparent: true,
      opacity: 0.55,
    });
    [-1.85, 1.85].forEach((px, pIdx) => {
      const pad = new THREE.Mesh(padGeo, padMat);
      pad.position.set(px, 0.56, pd);
      const header = new THREE.Mesh(padHeaderGeo, housingMat);
      header.position.set(px, 0.94, pd);
      const trough = new THREE.Mesh(padHeaderGeo, housingMat);
      trough.position.set(px, 0.18, pd);
      this.polyhouseGroup.add(pad, header, trough);

      for (let dIdx = 0; dIdx < 4; dIdx++) {
        const dropX = px - 0.56 + dIdx * 0.37;
        const drop = new THREE.Mesh(padWaterGeo, padWaterMat);
        drop.position.set(dropX, 0.85, pd + 0.042);
        this.padWaterGroup.add(drop);
        this.padWaterDrops.push({
          mesh: drop,
          px: dropX,
          phase: (dIdx * 0.24 + pIdx * 0.37) % 1,
        });
      }
    });
    this.polyhouseGroup.add(this.padWaterGroup);
    this.disposables.push(padWaterGeo, padWaterMat);
    addBeam(new THREE.Vector3(-0.66, 0, pd), new THREE.Vector3(-0.66, 1.32, pd), 0.022, frameMat);
    addBeam(new THREE.Vector3(0.66, 0, pd), new THREE.Vector3(0.66, 1.32, pd), 0.022, frameMat);
    addBeam(new THREE.Vector3(-0.68, 1.32, pd), new THREE.Vector3(0.68, 1.32, pd), 0.022, frameMat);

    // Hinged Front Aluminum/Polyfilm Door Leaf (slightly ajar for walkthrough access)
    const doorPivot = new THREE.Group();
    doorPivot.position.set(-0.66, 0, pd);
    doorPivot.rotation.y = -0.28;
    const doorGlassGeo = new THREE.PlaneGeometry(0.64, 1.28);
    const doorGlass = new THREE.Mesh(doorGlassGeo, glazingMat);
    doorGlass.position.set(0.32, 0.66, 0);
    const doorStileV = new THREE.BoxGeometry(0.028, 1.3, 0.028);
    const doorRailH = new THREE.BoxGeometry(0.66, 0.028, 0.028);
    const stileL = new THREE.Mesh(doorStileV, ridgeMat);
    stileL.position.set(0.014, 0.65, 0);
    const stileR = new THREE.Mesh(doorStileV, ridgeMat);
    stileR.position.set(0.635, 0.65, 0);
    const railTop = new THREE.Mesh(doorRailH, ridgeMat);
    railTop.position.set(0.325, 1.29, 0);
    const railMid = new THREE.Mesh(doorRailH, ridgeMat);
    railMid.position.set(0.325, 0.56, 0);
    const railBot = new THREE.Mesh(doorRailH, ridgeMat);
    railBot.position.set(0.325, 0.02, 0);
    const handleGeo = new THREE.BoxGeometry(0.02, 0.11, 0.055);
    const doorHandle = new THREE.Mesh(handleGeo, housingMat);
    doorHandle.position.set(0.58, 0.64, 0.03);
    doorPivot.add(doorGlass, stileL, stileR, railTop, railMid, railBot, doorHandle);
    this.polyhouseGroup.add(doorPivot);
    this.disposables.push(doorGlassGeo, doorStileV, doorRailH, handleGeo);

    // 11. Commercial Meteorological Mast (Pyranometer + 5-Disc Louvered Stevenson Shield + Wind Vane + Rotating 3-Cup Anemometer)
    const mastGeo = new THREE.CylinderGeometry(0.022, 0.026, 2.05, 8);
    const mastMesh = new THREE.Mesh(mastGeo, frameMat);
    mastMesh.position.set(pw + 0.56, 1.02, pd - 0.12);
    mastMesh.castShadow = true;
    this.rootGroup.add(mastMesh);

    const shieldGeo = new THREE.CylinderGeometry(0.088, 0.102, 0.028, 14);
    const shieldMat = new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.42 });
    for (let disc = 0; disc < 5; disc++) {
      const plate = new THREE.Mesh(shieldGeo, shieldMat);
      plate.position.set(pw + 0.56, 1.44 + disc * 0.036, pd - 0.12);
      this.rootGroup.add(plate);
    }

    const crossArmGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.44, 6);
    const crossArm = new THREE.Mesh(crossArmGeo, frameMat);
    crossArm.rotation.z = Math.PI / 2;
    crossArm.position.set(pw + 0.56, 1.98, pd - 0.12);
    this.rootGroup.add(crossArm);

    const pyranGeo = new THREE.SphereGeometry(0.032, 12, 8);
    const pyranMat = new THREE.MeshPhysicalMaterial({ color: 0xe0f2fe, roughness: 0.12, clearcoat: 1.0 });
    const pyranMesh = new THREE.Mesh(pyranGeo, pyranMat);
    pyranMesh.position.set(pw + 0.36, 2.02, pd - 0.12);
    this.rootGroup.add(pyranMesh);

    // Directional wind vane tail fin
    this.windVaneRotor = new THREE.Group();
    this.windVaneRotor.position.set(pw + 0.56, 2.05, pd - 0.12);
    const vaneRodGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.18, 5);
    const vaneFinGeo = new THREE.BoxGeometry(0.006, 0.052, 0.08);
    const vaneRod = new THREE.Mesh(vaneRodGeo, wireMat);
    vaneRod.rotation.x = Math.PI / 2;
    const vaneFin = new THREE.Mesh(vaneFinGeo, bladeMat);
    vaneFin.position.set(0, 0.015, -0.075);
    this.windVaneRotor.add(vaneRod, vaneFin);
    this.rootGroup.add(this.windVaneRotor);

    this.anemometerRotor = new THREE.Group();
    this.anemometerRotor.position.set(pw + 0.76, 2.04, pd - 0.12);
    const cupArmGeo = new THREE.CylinderGeometry(0.005, 0.005, 0.12, 5);
    const cupGeo = new THREE.SphereGeometry(0.02, 8, 6);
    for (let c = 0; c < 3; c++) {
      const ca = (c / 3) * Math.PI * 2;
      const arm = new THREE.Mesh(cupArmGeo, frameMat);
      arm.rotation.z = Math.PI / 2;
      arm.rotation.y = ca;
      arm.position.set(Math.cos(ca) * 0.055, 0, Math.sin(ca) * 0.055);
      const cup = new THREE.Mesh(cupGeo, brassMat);
      cup.position.set(Math.cos(ca) * 0.11, 0, Math.sin(ca) * 0.11);
      this.anemometerRotor.add(arm, cup);
    }
    this.rootGroup.add(this.anemometerRotor);

    // Rainwater eaves gutters along both polyhouse sides
    const gutterGeo = new THREE.CylinderGeometry(0.036, 0.036, pd * 2.02, 10, 1, true, 0, Math.PI);
    [-pw - 0.03, pw + 0.03].forEach((gx) => {
      const gutter = new THREE.Mesh(gutterGeo, housingMat);
      gutter.rotation.x = Math.PI / 2;
      gutter.rotation.z = Math.PI;
      gutter.position.set(gx, ph - 0.02, 0);
      this.polyhouseGroup.add(gutter);
    });

    this.atmosphereRig = buildAtmosphereParticles(pw, pd, ph, anisotropy, this.disposables);
    this.polyhouseGroup.add(this.atmosphereRig.dustPoints, this.atmosphereRig.mistHazeGroup);
    this.fertigationGroup.add(this.atmosphereRig.tankBubblesGroup);

    this.rootGroup.add(this.polyhouseGroup);

    this.disposables.push(
      frameMat,
      ridgeMat,
      basePlateMat,
      walkwayMat,
      aisleGeo,
      glazingMat,
      netTex,
      insectNetMat,
      apronMat,
      shadeMat,
      wireMat,
      tankMat,
      tankBMat,
      housingMat,
      bladeMat,
      fogMat,
      airflowMat,
      ventPlumeMat,
      this.growStripMat,
      this.ledConeMat,
      ledConeGeo,
      stickyTrapMat,
      padTex,
      padMat,
      plateGeo,
      sideNetGeo,
      apronGeo,
      shadeGeo,
      shroudGeo,
      hubGeo,
      bladeGeo,
      streamGeo,
      plumeGeo,
      wireGeo,
      ledHousingGeo,
      ledStripGeo,
      trapGeo,
      fogPipeGeo,
      nozzleGeo,
      mistGeo,
      tankGeo,
      filterGeo,
      feedGeo,
      padGeo,
      padHeaderGeo,
      ventPanelGeo,
      ventFrameGeo,
      mastGeo,
      shieldGeo,
      shieldMat,
      crossArmGeo,
      pyranGeo,
      pyranMat,
      vaneRodGeo,
      vaneFinGeo,
      cupArmGeo,
      cupGeo,
      gutterGeo,
    );
  }

  private buildStationProps(anisotropy: number) {
    const propsGroup = new THREE.Group();

    // 1. Exterior Concrete Yard Curbs bordering the gravel pad
    const padHalfW = POLY_W + 0.8;
    const padHalfD = POLY_D + 0.8;
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x303c35,
      roughness: 0.85,
      metalness: 0.08,
    });
    const curbLongGeo = new THREE.BoxGeometry(padHalfW * 2 + 0.12, 0.05, 0.1);
    const curbSideGeo = new THREE.BoxGeometry(0.1, 0.05, padHalfD * 2);
    [-padHalfD, padHalfD].forEach((cz) => {
      const curb = new THREE.Mesh(curbLongGeo, curbMat);
      curb.position.set(0, 0.012, cz);
      curb.receiveShadow = true;
      propsGroup.add(curb);
    });
    [-padHalfW, padHalfW].forEach((cx) => {
      const curb = new THREE.Mesh(curbSideGeo, curbMat);
      curb.position.set(cx, 0.012, 0);
      curb.receiveShadow = true;
      propsGroup.add(curb);
    });

    // 2. Commercial Ribbed HDPE Rainwater Cistern, Manhole Hatch, Booster Pump & Gutter Downspout
    const cisternX = POLY_W + 0.82;
    const cisternZ = 0.85;
    const shadowTexProp = createContactShadowTexture(anisotropy, this.disposables);
    const propShadowMat = new THREE.MeshBasicMaterial({
      map: shadowTexProp,
      transparent: true,
      opacity: 0.45,
      depthWrite: false,
    });
    const cisternShadowGeo = new THREE.PlaneGeometry(1.15, 1.15);
    const cisternShadow = new THREE.Mesh(cisternShadowGeo, propShadowMat);
    cisternShadow.rotation.x = -Math.PI / 2;
    cisternShadow.position.set(cisternX, 0.004, cisternZ);
    propsGroup.add(cisternShadow);

    const plinthGeo = new THREE.CylinderGeometry(0.42, 0.45, 0.08, 18);
    const cisternGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.92, 20);
    const cisternMat = new THREE.MeshStandardMaterial({
      color: 0x164a46,
      roughness: 0.46,
      metalness: 0.14,
    });
    const cisternRibGeo = new THREE.TorusGeometry(0.365, 0.014, 8, 22);
    const hatchGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.04, 14);
    const boosterGeo = new THREE.CylinderGeometry(0.068, 0.072, 0.18, 12);
    const steelMat = new THREE.MeshStandardMaterial({
      color: 0x94a3b8,
      roughness: 0.32,
      metalness: 0.84,
    });
    const sightGeo = new THREE.CylinderGeometry(0.014, 0.014, 0.68, 8);
    const sightMat = new THREE.MeshPhysicalMaterial({
      color: 0x5eead4,
      emissive: 0x0d9488,
      emissiveIntensity: 0.28,
      roughness: 0.15,
    });

    const plinth = new THREE.Mesh(plinthGeo, curbMat);
    plinth.position.set(cisternX, 0.04, cisternZ);
    const cistern = new THREE.Mesh(cisternGeo, cisternMat);
    cistern.position.set(cisternX, 0.54, cisternZ);
    cistern.castShadow = true;
    cistern.receiveShadow = true;
    const hatch = new THREE.Mesh(hatchGeo, curbMat);
    hatch.position.set(cisternX, 1.02, cisternZ);
    const boosterPump = new THREE.Mesh(boosterGeo, steelMat);
    boosterPump.rotation.z = Math.PI / 2;
    boosterPump.position.set(cisternX - 0.36, 0.14, cisternZ + 0.34);
    propsGroup.add(plinth, cistern, hatch, boosterPump);

    [0.28, 0.54, 0.8].forEach((ry) => {
      const rib = new THREE.Mesh(cisternRibGeo, curbMat);
      rib.rotation.x = Math.PI / 2;
      rib.position.set(cisternX, ry, cisternZ);
      propsGroup.add(rib);
    });

    const sightTube = new THREE.Mesh(sightGeo, sightMat);
    sightTube.position.set(cisternX - 0.37, 0.54, cisternZ);
    this.cisternSightMesh = sightTube;
    propsGroup.add(sightTube);

    const downspoutCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(POLY_W + 0.03, POLY_H - 0.04, cisternZ),
      new THREE.Vector3(POLY_W + 0.35, POLY_H - 0.18, cisternZ),
      new THREE.Vector3(cisternX - 0.08, 1.02, cisternZ),
    ]);
    const downspoutGeo = new THREE.TubeGeometry(downspoutCurve, 12, 0.022, 8, false);
    const downspout = new THREE.Mesh(downspoutGeo, steelMat);
    propsGroup.add(downspout);

    // 3. Monocrystalline Solar PV Microgrid Array + DC Conduit & Finned NEMA-4X Inverter (exterior rear-right)
    const pvCanvas = document.createElement('canvas');
    pvCanvas.width = 256;
    pvCanvas.height = 128;
    const pCtx = pvCanvas.getContext('2d')!;
    pCtx.fillStyle = '#0c1f3a';
    pCtx.fillRect(0, 0, 256, 128);
    pCtx.strokeStyle = '#60a5fa';
    pCtx.lineWidth = 1.5;
    for (let x = 0; x <= 256; x += 32) {
      pCtx.beginPath();
      pCtx.moveTo(x, 0);
      pCtx.lineTo(x, 128);
      pCtx.stroke();
    }
    for (let y = 0; y <= 128; y += 32) {
      pCtx.beginPath();
      pCtx.moveTo(0, y);
      pCtx.lineTo(256, y);
      pCtx.stroke();
    }
    const pvTex = new THREE.CanvasTexture(pvCanvas);
    pvTex.colorSpace = THREE.SRGBColorSpace;
    pvTex.anisotropy = anisotropy;

    const pvGroup = new THREE.Group();
    pvGroup.position.set(POLY_W + 0.96, 0, -1.55);

    const pvShadow = new THREE.Mesh(cisternShadowGeo, propShadowMat);
    pvShadow.rotation.x = -Math.PI / 2;
    pvShadow.position.set(0, 0.004, 0);
    pvShadow.scale.set(1.1, 1.3, 1);
    pvGroup.add(pvShadow);

    const pvPostGeo = new THREE.CylinderGeometry(0.024, 0.028, 0.92, 8);
    [-0.35, 0.35].forEach((pz) => {
      const post = new THREE.Mesh(pvPostGeo, steelMat);
      post.position.set(0, 0.46, pz);
      post.castShadow = true;
      pvGroup.add(post);
    });

    const pvRack = new THREE.Group();
    pvRack.position.set(0, 0.94, 0);
    pvRack.rotation.z = -0.38;
    const pvPanelGeo = new THREE.BoxGeometry(0.92, 0.032, 1.24);
    const pvCellMat = new THREE.MeshStandardMaterial({
      map: pvTex,
      roughness: 0.18,
      metalness: 0.46,
    });
    const pvBorderGeo = new THREE.BoxGeometry(0.96, 0.026, 1.28);
    const pvRailGeo = new THREE.BoxGeometry(0.03, 0.03, 1.22);
    const pvPanel = new THREE.Mesh(pvPanelGeo, pvCellMat);
    pvPanel.position.y = 0.008;
    pvPanel.castShadow = true;
    const pvBorder = new THREE.Mesh(pvBorderGeo, steelMat);
    [-0.25, 0.25].forEach((rx) => {
      const rail = new THREE.Mesh(pvRailGeo, steelMat);
      rail.position.set(rx, -0.024, 0);
      pvRack.add(rail);
    });
    pvRack.add(pvBorder, pvPanel);
    pvGroup.add(pvRack);

    const inverterGeo = new THREE.BoxGeometry(0.18, 0.26, 0.12);
    const inverterMat = new THREE.MeshStandardMaterial({
      color: 0x334155,
      roughness: 0.45,
      metalness: 0.52,
    });
    const inverter = new THREE.Mesh(inverterGeo, inverterMat);
    inverter.position.set(-0.08, 0.56, 0);
    const conduitGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.34, 8);
    const conduit = new THREE.Mesh(conduitGeo, curbMat);
    conduit.position.set(-0.04, 0.78, 0);
    const statusLedGeo = new THREE.BoxGeometry(0.04, 0.018, 0.02);
    const statusLedMat = new THREE.MeshBasicMaterial({ color: 0x5eead4 });
    this.pvLedMat = statusLedMat;
    const statusLed = new THREE.Mesh(statusLedGeo, statusLedMat);
    statusLed.position.set(-0.17, 0.62, 0);
    pvGroup.add(inverter, conduit, statusLed);
    propsGroup.add(pvGroup);

    // 4. Multi-Branched Organic Shelterbelt Windbreak Trees (InstancedMesh outside gravel perimeter)
    const treeCoords: Array<[number, number, number]> = [
      [-5.6, -4.6, 1.05],
      [-3.8, -5.0, 1.18],
      [-1.8, -5.2, 0.95],
      [0.4, -5.2, 1.12],
      [2.6, -5.0, 1.0],
      [4.8, -4.7, 1.16],
      [-5.9, -2.4, 0.92],
      [-6.0, 0.2, 1.08],
      [-5.8, 2.7, 0.96],
      [5.9, -2.6, 1.02],
      [6.1, 0.1, 0.94],
      [5.8, 2.8, 1.1],
    ];
    const realisticTrees = buildRealisticTreesInstanced(treeCoords, this.disposables);
    this.treeWindUniform = realisticTrees.windUniform;
    propsGroup.add(realisticTrees.group);
    this.rootGroup.add(propsGroup);

    this.disposables.push(
      propShadowMat,
      cisternShadowGeo,
      hatchGeo,
      boosterGeo,
      pvRailGeo,
      conduitGeo,
      curbMat,
      curbLongGeo,
      curbSideGeo,
      plinthGeo,
      cisternGeo,
      cisternMat,
      cisternRibGeo,
      steelMat,
      sightGeo,
      sightMat,
      downspoutGeo,
      pvTex,
      pvPostGeo,
      pvPanelGeo,
      pvCellMat,
      pvBorderGeo,
      inverterGeo,
      inverterMat,
      statusLedGeo,
      statusLedMat,
    );
  }

  private buildSensorNodes(anisotropy: number) {
    const rodGeo = new THREE.CylinderGeometry(0.012, 0.01, 0.44, 10);
    const subRodGeo = new THREE.CylinderGeometry(0.01, 0.006, 1, 10);
    const collarGeo = new THREE.CylinderGeometry(0.032, 0.032, 0.035, 12);
    const headGeo = new THREE.BoxGeometry(0.11, 0.04, 0.09);
    const oledGeo = new THREE.PlaneGeometry(0.16, 0.08);
    const beaconGeo = new THREE.SphereGeometry(0.036, 12, 10);
    const hitGeo = new THREE.CylinderGeometry(0.14, 0.14, 0.56, 8);
    const cableCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.035, 0.44, 0),
      new THREE.Vector3(0.075, 0.34, 0.02),
      new THREE.Vector3(0.055, 0.16, -0.015),
      new THREE.Vector3(0.04, 0.02, 0),
    ]);
    const cableGeo = new THREE.TubeGeometry(cableCurve, 10, 0.0045, 5, false);

    const rodMat = new THREE.MeshStandardMaterial({
      color: 0xcbd5e1,
      roughness: 0.25,
      metalness: 0.85,
    });
    const subRodMat = new THREE.MeshStandardMaterial({
      color: 0x5eead4,
      emissive: 0x0d9488,
      emissiveIntensity: 0.35,
      roughness: 0.25,
      metalness: 0.8,
    });
    const headMat = new THREE.MeshStandardMaterial({
      color: 0x18201b,
      roughness: 0.42,
      metalness: 0.6,
    });
    const hitMat = new THREE.MeshBasicMaterial({ visible: false });

    const ringGeo = new THREE.RingGeometry(0.09, 0.13, 24);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x5eead4,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.85,
    });
    this.sensorSelectRing = new THREE.Mesh(ringGeo, ringMat);
    this.sensorSelectRing.rotation.x = -Math.PI / 2;
    this.sensorSelectRing.visible = false;
    this.sensorsGroup.add(this.sensorSelectRing);

    SENSOR_NODE_SPECS.forEach((s) => {
      const g = new THREE.Group();
      g.position.set(s.pos[0], s.pos[1], s.pos[2]);

      const rod = new THREE.Mesh(rodGeo, rodMat);
      rod.position.y = 0.22;
      g.add(rod);

      const cable = new THREE.Mesh(cableGeo, headMat);
      g.add(cable);

      const subRod = new THREE.Mesh(subRodGeo, subRodMat);
      subRod.renderOrder = 1;
      g.add(subRod);

      const collar = new THREE.Mesh(collarGeo, headMat);
      collar.position.y = 0.04;
      g.add(collar);

      const head = new THREE.Mesh(headGeo, headMat);
      head.position.y = 0.45;
      head.rotation.x = 0.22;
      g.add(head);

      const oled = createProbeOledDisplay(oledGeo, anisotropy);
      oled.mesh.position.set(0, 0.515, 0.045);
      oled.mesh.rotation.x = -0.34;
      g.add(oled.mesh);

      const beaconMat = new THREE.MeshStandardMaterial({
        color: 0xfb923c,
        emissive: 0xfb923c,
        emissiveIntensity: 0.9,
        roughness: 0.2,
        metalness: 0.1,
      });
      const beacon = new THREE.Mesh(beaconGeo, beaconMat);
      beacon.position.set(0, 0.49, -0.028);
      g.add(beacon);

      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.position.y = 0.28;
      hitMesh.userData.sensorId = s.id;
      g.add(hitMesh);

      this.sensorsGroup.add(g);
      this.sensors.push({
        id: s.id,
        label: s.label,
        zone: s.zone,
        group: g,
        beacon,
        hitMesh,
        basePos: s.pos,
        subRod,
        oled,
        depthCm: s.depthCm,
      });
      this.disposables.push(beaconMat, oled.texture, oled.material);
    });

    this.rootGroup.add(this.sensorsGroup);
    this.disposables.push(
      rodGeo,
      subRodGeo,
      collarGeo,
      headGeo,
      cableGeo,
      oledGeo,
      beaconGeo,
      hitGeo,
      rodMat,
      subRodMat,
      headMat,
      hitMat,
      ringGeo,
      ringMat,
    );
  }

  public updatePhysics(physics: PhysicsSnapshot, nextState: SimulationState) {
    this.physics = physics;
    this.simState = { ...nextState };
    this.applySimulationState(this.simState);
  }

  private applySimulationState(state: SimulationState) {
    const profile = SOIL_PROFILES[state.soilType];
    const sliceRatio = state.depth / 60;
    const totalDepth = 0.22 + sliceRatio * 0.62;
    this.currentSoilTotalDepth = totalDepth;
    const [rTop, rLoam, rSub] = profile.horizonRatios;
    const hSub = totalDepth * rSub;
    const hLoam = totalDepth * rLoam;
    const hTop = totalDepth * rTop;

    if (this.activeSoilTextureType !== state.soilType) {
      const texSet = this.getSoilTextures(state.soilType);
      this.topsoilMat.map = texSet.topsoilMap;
      this.topsoilMat.normalMap = texSet.normalMap;
      this.topsoilMat.roughnessMap = texSet.roughnessMap;
      this.loamMat.map = texSet.loamMap;
      this.loamMat.normalMap = texSet.normalMap;
      this.loamMat.roughnessMap = texSet.roughnessMap;
      this.subsoilMat.map = texSet.subsoilMap;
      this.subsoilMat.normalMap = texSet.normalMap;
      this.subsoilMat.roughnessMap = texSet.roughnessMap;
      this.bedrockMat.map = texSet.bedrockMap;
      this.bedrockMat.normalMap = texSet.normalMap;
      this.bedrockMat.roughnessMap = texSet.roughnessMap;
      this.topsoilMat.needsUpdate = true;
      this.loamMat.needsUpdate = true;
      this.subsoilMat.needsUpdate = true;
      this.bedrockMat.needsUpdate = true;

      (this.plaqueTop.material as THREE.MeshBasicMaterial).map = texSet.horizonPlaqueMaps.topsoil;
      (this.plaqueLoam.material as THREE.MeshBasicMaterial).map = texSet.horizonPlaqueMaps.loam;
      (this.plaqueSub.material as THREE.MeshBasicMaterial).map = texSet.horizonPlaqueMaps.subsoil;
      (this.plaqueBedrock.material as THREE.MeshBasicMaterial).map = texSet.horizonPlaqueMaps.bedrock;
      (this.plaqueTop.material as THREE.MeshBasicMaterial).needsUpdate = true;
      (this.plaqueLoam.material as THREE.MeshBasicMaterial).needsUpdate = true;
      (this.plaqueSub.material as THREE.MeshBasicMaterial).needsUpdate = true;
      (this.plaqueBedrock.material as THREE.MeshBasicMaterial).needsUpdate = true;
      this.activeSoilTextureType = state.soilType;
    }

    const isCutawayOrMoisture = state.mode === 'soil' || state.mode === 'moisture';
    const seamGap = isCutawayOrMoisture ? 0.005 : 0;

    this.topsoilMesh.scale.y = hTop - seamGap;
    this.topsoilMesh.position.y = -hTop / 2;

    this.loamMesh.scale.y = hLoam - seamGap;
    this.loamMesh.position.y = -hTop - hLoam / 2 - seamGap;

    this.subsoilMesh.scale.y = hSub - seamGap;
    this.subsoilMesh.position.y = -hTop - hLoam - hSub / 2 - seamGap * 2;

    const bedrockTopY = -totalDepth - seamGap * 2;
    this.bedrockMesh.position.y = bedrockTopY - 0.045;

    this.horizonSeamTop.position.y = -hTop - seamGap * 0.5;
    this.horizonSeamMid.position.y = -hTop - hLoam - seamGap * 1.5;
    this.horizonSeamBot.position.y = bedrockTopY;
    this.horizonSeamTop.visible = isCutawayOrMoisture;
    this.horizonSeamMid.visible = isCutawayOrMoisture;
    this.horizonSeamBot.visible = isCutawayOrMoisture;

    this.drainPipesGroup.position.y = -hTop - hLoam - hSub * 0.72 - seamGap * 2;

    this.soilEdgeLines.scale.y = totalDepth + seamGap * 2 + 0.09;
    this.soilEdgeLines.position.y = -(totalDepth + seamGap * 2 + 0.09) / 2;

    this.rulerPlate.scale.y = totalDepth;
    this.rulerPlate.position.y = -totalDepth / 2;

    this.plaqueTop.visible = isCutawayOrMoisture;
    this.plaqueLoam.visible = isCutawayOrMoisture;
    this.plaqueSub.visible = isCutawayOrMoisture;
    this.plaqueBedrock.visible = isCutawayOrMoisture;
    if (isCutawayOrMoisture) {
      this.plaqueTop.position.y = Math.max(-0.08, -hTop * 0.5);
      this.plaqueLoam.position.y = Math.min(this.plaqueTop.position.y - 0.14, -hTop - hLoam * 0.5);
      this.plaqueSub.position.y = Math.min(
        this.plaqueLoam.position.y - 0.14,
        -hTop - hLoam - hSub * 0.5,
      );
      this.plaqueBedrock.position.y = Math.min(
        this.plaqueSub.position.y - 0.14,
        bedrockTopY - 0.045,
      );
    }

    if (Math.abs(this.lastClastsDepth - totalDepth) > 0.0005) {
      this.lastClastsDepth = totalDepth;
      for (let i = 0; i < this.soilClastsBase.length; i++) {
        const c = this.soilClastsBase[i];
        _dummyObj.position.set(c.x, -c.normY * totalDepth, c.z);
        _dummyObj.rotation.set(c.rot, c.rot * 0.7, c.rot * 0.4);
        _dummyObj.scale.set(c.sx, c.sy, c.sz);
        _dummyObj.updateMatrix();
        this.soilClastsMesh.setMatrixAt(i, _dummyObj.matrix);
      }
      this.soilClastsMesh.instanceMatrix.needsUpdate = true;
    }

    const isNft = state.modelId === 'hydroponic-nft';
    this.soilGroup.visible = !isNft;
    this.moisturePlumesGroup.visible = !isNft;
    this.drainPipesGroup.visible = !isNft;
    this.raisedBedsGroup.visible = state.modelId === 'polyhouse-drip';
    this.tomatoPlantsGroup.visible = state.modelId === 'polyhouse-drip';

    this.nftChannelsGroup.visible = isNft;
    this.lettucePlantsGroup.visible = isNft;

    this.furrowBedsGroup.visible = state.modelId === 'open-furrow';
    this.pepperPlantsGroup.visible = state.modelId === 'open-furrow';
    if (isNft) {
      this.dripPipesGroup.position.set(0.105, 0.015, 0);
    } else if (state.modelId === 'open-furrow') {
      this.dripPipesGroup.position.set(0, 0.038, 0);
    } else {
      this.dripPipesGroup.position.set(0, 0, 0);
    }

    if (this.prevModelId !== state.modelId || !state.showSensors) {
      if (this.prevModelId !== state.modelId || this.hoveredSensorId) {
        this.hoveredSensorId = null;
        this.hoveredPlantId = null;
        this.hoverRing.visible = false;
        this.renderer.domElement.style.cursor = 'grab';
      }
      this.prevModelId = state.modelId;
    }

    const probeReadings = computeProbeReadings(this.physics, state);
    this.sensors.forEach((s, idx) => {
      if (isNft) {
        s.group.position.set(s.basePos[0] + 0.24, 0.08, s.basePos[2]);
        s.subRod.visible = false;
      } else {
        const ridgeY = state.modelId === 'open-furrow' ? 0.1 : 0.09;
        s.group.position.set(s.basePos[0], ridgeY, s.basePos[2]);
        const rodDepth = (s.depthCm / 60) * totalDepth;
        s.subRod.visible = isCutawayOrMoisture;
        s.subRod.scale.y = rodDepth;
        s.subRod.position.y = -ridgeY - rodDepth / 2;
      }
      const reading = probeReadings[idx];
      if (reading && state.showSensors) {
        s.oled.update(
          s.id,
          s.depthCm,
          reading.moisturePct,
          reading.ecDsM,
          reading.tempC,
          this.selectedSensorId === s.id,
        );
      }
    });

    // Real-time continuous diurnal solar elevation, sky dome, and greenhouse microclimate lighting
    const climate = this.physics.climate;
    const sunElevRad = THREE.MathUtils.degToRad(climate.solarElevationDeg);
    const sunHourNorm = ((climate.solarHour - 6) / 12) * Math.PI; // 0 at sunrise, PI at sunset
    const sunDayFactor = THREE.MathUtils.clamp(Math.sin(Math.max(0, Math.min(Math.PI, sunHourNorm))), 0, 1);
    const isDay = climate.solarElevationDeg > -2;
    const sunAzimuthX = -Math.cos(sunHourNorm);
    const sunY = Math.sin(sunElevRad);
    const sunZ = 0.42;

    if (isDay) {
      _vec3A.set(sunAzimuthX, Math.max(0.08, sunY), sunZ).normalize();
      this.celestialOrb.position.copy(_vec3A).multiplyScalar(28);
      this.keyLight.position.copy(_vec3A).multiplyScalar(12);
      const goldenFactor = Math.pow(1 - sunDayFactor, 1.8);
      this.keyLight.color.setRGB(1.0, 0.96 - goldenFactor * 0.24, 0.9 - goldenFactor * 0.46);
      this.celestialMat.color.setRGB(1.0, 0.94 - goldenFactor * 0.25, 0.72 - goldenFactor * 0.45);
    } else {
      // Cool nocturnal moon arc opposite sun
      _vec3A.set(-0.45, 0.62, -0.52).normalize();
      this.celestialOrb.position.copy(_vec3A).multiplyScalar(28);
      this.keyLight.position.set(4.5, 7.5, 4.2);
      this.keyLight.color.setHex(0xb8d4f4);
      this.celestialMat.color.setHex(0xdbeafe);
    }

    const cloudCoverFrac = THREE.MathUtils.clamp((climate.cloudCoverPct ?? 14) / 100, 0, 1);
    const isRaining = (climate.rainMmHr ?? 0) > 0;
    const weatherDim = 1 - cloudCoverFrac * (isRaining ? 0.56 : 0.36);
    const shadeFactor =
      climate.shadeActive && !climate.thermalBlanketActive ? 0.76 : 1.0;

    this.skyMat.uniforms.uSunDir.value.copy(_vec3A);
    this.skyMat.uniforms.uSunStrength.value = isDay ? 0.35 + sunDayFactor * 0.85 : 0.0;
    this.skyMat.uniforms.uStarStrength.value = isDay ? 0.0 : 0.85;
    this.skyMat.uniforms.uCloudCover.value = cloudCoverFrac;
    this.skyMat.uniforms.uRainDim.value = isRaining ? 1.0 : 0.0;

    // Sky horizon & zenith colors smoothly transition night -> dawn/dusk -> daylight -> storm grey
    const zenithNight = 0x0b1215;
    const zenithDay = 0x24557a;
    const horizonNight = 0x131b17;
    const horizonGolden = 0x9c6442;
    const horizonDay = 0x4f756d;
    const overcastTone = 0x2a3538;
    const twilightMix = isDay ? Math.pow(1 - sunDayFactor, 2.2) * (1 - cloudCoverFrac * 0.75) : 0;

    this.skyMat.uniforms.uZenithColor.value
      .setHex(zenithNight)
      .lerp(_colorTmp.setHex(zenithDay), sunDayFactor)
      .lerp(_colorTmp.setHex(overcastTone), cloudCoverFrac * (isRaining ? 0.72 : 0.42));
    this.skyMat.uniforms.uHorizonColor.value
      .setHex(horizonNight)
      .lerp(_colorTmp.setHex(horizonDay), sunDayFactor)
      .lerp(_colorTmp.setHex(horizonGolden), twilightMix * 0.65)
      .lerp(_colorTmp.setHex(overcastTone), cloudCoverFrac * (isRaining ? 0.75 : 0.45));

    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(this.skyMat.uniforms.uHorizonColor.value);
    }
    if (this.scene.background instanceof THREE.Color) {
      this.scene.background.copy(this.skyMat.uniforms.uHorizonColor.value);
    }

    this.hemiLight.intensity = (0.52 + sunDayFactor * 0.64) * shadeFactor * (0.85 + 0.15 * weatherDim);
    this.keyLight.intensity = (1.1 + sunDayFactor * 1.65) * shadeFactor * weatherDim;
    this.fillLight.intensity = (0.42 + sunDayFactor * 0.34) * (0.82 + 0.18 * weatherDim);
    this.rimLight.intensity = 1.05 - sunDayFactor * 0.45;

    if (this.rainLines) {
      this.rainLines.visible = isRaining;
    }
    if (this.co2StatusMat) {
      const dosingOn = Boolean(climate.co2DosingActive);
      const wasted = dosingOn && (climate.ventOpen || climate.fansActive);
      this.co2StatusMat.color.setHex(wasted ? 0xfb923c : 0x5eead4);
      this.co2StatusMat.emissive.setHex(wasted ? 0xfb923c : 0x5eead4);
      this.co2StatusMat.emissiveIntensity = dosingOn ? 1.85 : 0.08;
    }

    // Multi-phase outdoor sky IBL environment switching (Day / Golden Hour / Night)
    const nextEnvPhase: 'day' | 'golden' | 'night' = !isDay
      ? 'night'
      : sunDayFactor < 0.35
        ? 'golden'
        : 'day';
    if (nextEnvPhase !== this.activeEnvPhase && this.envMaps[nextEnvPhase]) {
      this.activeEnvPhase = nextEnvPhase;
      this.scene.environment = this.envMaps[nextEnvPhase];
    }
    if (this.scene.environment) {
      this.scene.environmentIntensity = (isDay ? 0.56 + sunDayFactor * 0.32 : 0.38) * shadeFactor * weatherDim;
    }

    this.growStripMat.emissiveIntensity = climate.growLightActive ? 2.1 : 0.0;
    this.growSpotLight.intensity = climate.growLightActive ? 1.65 : 0.0;
    this.ledConesGroup.visible = climate.growLightActive && state.mode === 'polyhouse' && state.modelId !== 'open-furrow';
    this.ledConeMat.opacity = climate.growLightActive ? 0.055 : 0.0;

    // Tilt volumetric solar beams opposite sun direction during clear daytime
    const showSunBeams =
      isDay &&
      sunDayFactor > 0.14 &&
      !climate.shadeActive &&
      cloudCoverFrac < 0.65 &&
      state.mode === 'polyhouse';
    this.sunBeamsGroup.visible = showSunBeams;
    if (showSunBeams) {
      this.sunBeamsGroup.rotation.z = THREE.MathUtils.clamp(-sunAzimuthX * 0.34, -0.35, 0.35);
      this.sunBeamMat.opacity = (0.01 + sunDayFactor * 0.024) * (1 - cloudCoverFrac * 0.7);
    }

    this.rootsGroup.visible = state.showRoots;
    if (isNft) {
      this.rootsGroup.position.y = 0.152;
      this.rootsGroup.scale.y = 0.14 + this.physics.growthProgress * 0.1;
    } else {
      const rootRatio = THREE.MathUtils.clamp(this.physics.activeRootDepthCm / 55, 0.25, 1.08);
      const maxFit = totalDepth * 1.45;
      this.rootsGroup.position.y = 0;
      this.rootsGroup.scale.y = Math.min(maxFit, (0.38 + sliceRatio * 0.78) * rootRatio);
    }

    this.sensorsGroup.visible = state.showSensors;

    const showPolyhouse =
      state.mode === 'polyhouse' && state.modelId !== 'open-furrow';
    this.polyhouseGroup.visible = showPolyhouse;
    this.trellisWiresGroup.visible = showPolyhouse && state.modelId === 'polyhouse-drip';
    this.foggerGroup.visible = showPolyhouse && climate.foggerActive;
    this.airflowGroup.visible = showPolyhouse && climate.fansActive;
    this.padWaterGroup.visible = showPolyhouse && climate.fansActive;
    this.ventPlumesGroup.visible = showPolyhouse && climate.ventOpen;
    this.nftWaterMat.emissiveIntensity = this.physics.irrigationActive ? 0.52 : 0.18;
    this.nftBubblesGroup.visible = isNft && this.physics.irrigationActive;

    // Atmospheric dust motes, volumetric fogger mist & fertigation A/B micro-bubbles
    if (this.atmosphereRig) {
      this.atmosphereRig.dustPoints.visible = showSunBeams;
      this.atmosphereRig.mistHazeGroup.visible = showPolyhouse && climate.foggerActive;
      this.atmosphereRig.tankBubblesGroup.visible = showPolyhouse && this.physics.irrigationActive;
    }

    // Polyfilm roof condensation micro-beading & optical fogging driven by mechanistic condensationGhr
    const condFrac = THREE.MathUtils.clamp((climate.condensationGhr ?? 0) / 14, 0, 1);
    this.glazingMat.opacity = 0.13 + condFrac * 0.14;
    this.glazingMat.roughness = 0.16 + condFrac * 0.22;
    this.glazingMat.clearcoatRoughness = 0.14 - condFrac * 0.06;
    this.foliageMat.roughness =
      climate.foggerActive || climate.rhPct >= 82 || condFrac > 0.3 || (isRaining && state.modelId === 'open-furrow')
        ? 0.22
        : 0.56;

    // Exterior Rainwater Cistern sight-gauge & Solar PV Inverter status LED
    if (this.cisternSightMesh) {
      const levelFrac = THREE.MathUtils.clamp(this.physics.cisternLevelPct / 100, 0.08, 1.0);
      this.cisternSightMesh.scale.y = levelFrac;
      this.cisternSightMesh.position.y = 0.2 + 0.34 * levelFrac;
    }
    if (this.pvLedMat) {
      this.pvLedMat.color.setHex(
        this.physics.solarKw >= this.physics.powerDrawKw ? 0x5eead4 : 0xfb923c,
      );
    }

    const soilOpacity = state.mode === 'moisture' ? 0.3 : state.mode === 'soil' ? 0.42 : 1.0;
    const transparentChanged = this.prevSoilTransparent !== isCutawayOrMoisture;

    [this.topsoilMat, this.loamMat, this.subsoilMat].forEach((mat) => {
      mat.opacity = soilOpacity;
      if (transparentChanged) {
        mat.transparent = isCutawayOrMoisture;
        mat.depthWrite = !isCutawayOrMoisture;
        mat.needsUpdate = true;
      }
    });

    this.soilTopCapMat.opacity = isCutawayOrMoisture ? 0.45 : 1.0;
    if (transparentChanged) {
      this.soilTopCapMat.transparent = isCutawayOrMoisture;
      this.soilTopCapMat.depthWrite = !isCutawayOrMoisture;
      this.soilTopCapMat.needsUpdate = true;
      this.prevSoilTransparent = isCutawayOrMoisture;
    }

    // Real simulated wetness per horizon (0 = PWP, 1 = Saturation)
    const topWet = THREE.MathUtils.clamp(
      (this.physics.topsoilVwc - profile.pwpPct) / (profile.satPct - profile.pwpPct),
      0,
      1,
    );
    const loamWet = THREE.MathUtils.clamp(
      (this.physics.loamVwc - profile.pwpPct) / (profile.satPct - profile.pwpPct),
      0,
      1,
    );
    const subWet = THREE.MathUtils.clamp(
      (this.physics.subsoilVwc - profile.pwpPct) / (profile.satPct - profile.pwpPct),
      0,
      1,
    );

    if (state.mode === 'moisture') {
      this.topsoilMat.color.setRGB(0.06, 0.25 + topWet * 0.3, 0.28 + topWet * 0.25);
      this.loamMat.color.setRGB(0.05, 0.2 + loamWet * 0.28, 0.24 + loamWet * 0.26);
      this.subsoilMat.color.setRGB(0.08, 0.14 + subWet * 0.2, 0.18 + subWet * 0.22);
      this.bedrockMat.color.setHex(0x64748b);
      this.soilTopCapMat.color.setHex(0x115e59);
      this.soilEdgeMat.color.setHex(0x5eead4);
      this.soilEdgeMat.opacity = 0.88;
      this.plumeMat.opacity = 0.28 + loamWet * 0.46;
      this.plumeMat.emissiveIntensity = 0.45 + loamWet * 0.65;
      this.plumeCoreMat.opacity = 0.42 + topWet * 0.45;
      this.plumeCoreMat.emissiveIntensity = 0.68 + topWet * 0.55;
    } else {
      // Wet soil darkens naturally compared to dry soil
      this.topsoilMat.color.setScalar(1.05 - topWet * 0.38);
      this.loamMat.color.setScalar(1.05 - loamWet * 0.35);
      this.subsoilMat.color.setScalar(1.02 - subWet * 0.3);
      this.bedrockMat.color.setScalar(0.96 - subWet * 0.16);
      this.soilTopCapMat.color.setHex(0x23382d);
      this.soilEdgeMat.color.setHex(state.mode === 'soil' ? 0xa7c4b5 : 0x5eead4);
      this.soilEdgeMat.opacity = state.mode === 'soil' ? 0.65 : 0.42;
      this.plumeMat.opacity = (state.mode === 'soil' ? 0.18 : 0.1) + loamWet * 0.28;
      this.plumeMat.emissiveIntensity = 0.22 + loamWet * 0.25;
      this.plumeCoreMat.opacity = (state.mode === 'soil' ? 0.34 : 0.18) + topWet * 0.32;
      this.plumeCoreMat.emissiveIntensity = 0.42 + topWet * 0.35;
    }

    // Wetting bulb shape reflects soil hydraulic anisotropy (Sandy = deep/narrow, Clay = wide/shallow)
    const plumeScaleXZ = (0.45 + loamWet * 0.72) * profile.lateralSpread;
    const plumeScaleY =
      (0.32 + (loamWet * 0.55 + subWet * 0.35)) / Math.sqrt(profile.lateralSpread) *
      (0.65 + sliceRatio * 0.55);
    this.moisturePlumes.forEach((plume) => {
      plume.scale.set(plumeScaleXZ, plumeScaleY, plumeScaleXZ);
      plume.position.y = -Math.min(totalDepth * 0.48, 0.07 + plumeScaleY * 0.21);
    });
    this.moistureCorePlumes.forEach((core) => {
      core.scale.set(plumeScaleXZ * 0.86, plumeScaleY * 0.9, plumeScaleXZ * 0.86);
      core.position.y = -Math.min(totalDepth * 0.36, 0.05 + plumeScaleY * 0.13);
    });

    // Perched saturation water table inside B2 Subsoil when subsoil climbs above Field Capacity
    const perchedFrac = THREE.MathUtils.clamp(
      (this.physics.subsoilVwc - profile.fcPct * 0.9) /
        Math.max(1, profile.satPct - profile.fcPct * 0.9),
      0,
      1,
    );
    this.waterTableMesh.visible = !isNft && isCutawayOrMoisture && perchedFrac > 0.06;
    if (this.waterTableMesh.visible) {
      this.waterTableMesh.position.y = bedrockTopY + 0.02 + perchedFrac * (hSub * 0.82);
      this.waterTableMat.opacity = 0.16 + perchedFrac * 0.36;
      this.waterTableMat.emissiveIntensity = 0.25 + perchedFrac * 0.6;
    }

    // Update spatial moisture heatmap, salt-crust efflorescence & wetting-bulb shader uniforms
    const heatmapActive = state.mode === 'moisture' ? 1.0 : 0.0;
    const ecSaltFrac =
      THREE.MathUtils.clamp((this.physics.topsoilEc - 2.1) / 1.5, 0, 1) * (1 - topWet);
    this.topsoilShaderUniforms.uWet.value = topWet;
    this.topsoilShaderUniforms.uSpread.value = profile.lateralSpread;
    this.topsoilShaderUniforms.uModeHeatmap.value = heatmapActive;
    this.topsoilShaderUniforms.uSalinity.value = ecSaltFrac;

    this.loamShaderUniforms.uWet.value = loamWet;
    this.loamShaderUniforms.uSpread.value = profile.lateralSpread;
    this.loamShaderUniforms.uModeHeatmap.value = heatmapActive;

    this.subsoilShaderUniforms.uWet.value = subWet;
    this.subsoilShaderUniforms.uSpread.value = profile.lateralSpread;
    this.subsoilShaderUniforms.uModeHeatmap.value = heatmapActive;
    this.subsoilShaderUniforms.uWaterTable.value = this.waterTableMesh.visible ? perchedFrac * 0.82 : 0.0;

    if (this.bedWetUniforms) {
      this.bedWetUniforms.uWet.value = topWet;
      this.bedWetUniforms.uIrrig.value = this.physics.irrigationActive ? 1.0 : 0.0;
    }

    // 3D Hydrological Flux Arrows (Transpiration ET, Soil Infiltration, Drain Outflow shown in cutaway/moisture views)
    if (this.fluxRig) {
      this.fluxRig.transpirationGroup.visible =
        this.physics.etMmHr > 0.05 && (isCutawayOrMoisture || isNft);
      this.fluxRig.transpirationMat.opacity = THREE.MathUtils.clamp(
        0.24 + this.physics.etMmHr * 0.75,
        0.2,
        0.82,
      );
      this.fluxRig.infiltrationGroup.visible =
        !isNft && this.physics.irrigationActive && isCutawayOrMoisture;
      this.fluxRig.drainageGroup.visible =
        !isNft && this.physics.drainageMmHr > 0.2 && isCutawayOrMoisture;
      this.fluxRig.drainageMat.opacity = THREE.MathUtils.clamp(
        0.3 + this.physics.drainageMmHr * 0.42,
        0.25,
        0.92,
      );
    }

    // Subsurface capillary infiltration droplets & French drain discharge
    this.infiltrationGroup.visible =
      !isNft && this.physics.irrigationActive && (topWet > 0.08 || isCutawayOrMoisture);
    this.drainWaterMat.opacity =
      0.28 + THREE.MathUtils.clamp(this.physics.drainageMmHr / 2.2, 0, 0.62);
    this.drainWaterMat.emissiveIntensity =
      0.22 + THREE.MathUtils.clamp(this.physics.drainageMmHr / 1.8, 0, 0.82);

    // Botanical root tint responds gently to moisture stress
    if (this.rootsMat) {
      if (this.physics.healthState === 'DRY STRESS') {
        this.rootsMat.color.setHex(0xc8b58a);
      } else if (this.physics.healthState === 'OVER-SATURATED') {
        this.rootsMat.color.setHex(0x99f6e4);
      } else {
        this.rootsMat.color.setHex(0xd9f2e6);
      }
    }

    // Subsurface deep percolation droplets appear when real drainage > 0.35 mm/hr
    this.leachingGroup.visible = !isNft && this.physics.drainageMmHr > 0.35;
    this.leachingMat.opacity = THREE.MathUtils.clamp(
      (this.physics.drainageMmHr - 0.25) / 2.2,
      0.25,
      0.88,
    );

    // Crop physiological foliage color response + phenological growth stage scaling
    if (this.physics.healthState === 'DRY STRESS') {
      _colorTmp.setHex(0x88925a);
      this.crownMat.color.setHex(0x9ea86a);
      this.lowerLeafMat.color.setHex(0x9c8b44);
    } else if (this.physics.healthState === 'OVER-SATURATED') {
      _colorTmp.setHex(0x28786d);
      this.crownMat.color.setHex(0x3a9486);
      this.lowerLeafMat.color.setHex(0x526b5c);
    } else {
      _colorTmp.setHex(0x2e854d);
      this.crownMat.color.setHex(0x4ba86a);
      this.lowerLeafMat.color.setHex(0x6f7c3c);
    }
    this.foliageMat.color.copy(_colorTmp);
    const crownGloss = climate.foggerActive || climate.rhPct >= 82 ? 0.22 : 0.46;
    this.crownMat.roughness = crownGloss;

    // Update leaf backlit subsurface scattering & physiological chlorosis shader uniforms
    const chlorosisStress = THREE.MathUtils.clamp(
      (this.physics.healthState === 'DRY STRESS' ? 0.32 : 0) +
        (this.physics.rootOxygenPct < 55 ? ((55 - this.physics.rootOxygenPct) / 55) * 0.48 : 0) +
        (this.physics.calciumStatus !== 'Optimal' ? 0.18 : 0),
      0,
      0.7,
    );
    const sssStrength = (isDay ? 0.22 + sunDayFactor * 0.72 : 0.08) * shadeFactor;
    [this.foliageSssUniforms, this.crownSssUniforms, this.lowerLeafSssUniforms].forEach((u) => {
      if (!u) return;
      u.uSunDir.value.copy(_vec3A);
      u.uSubsurfaceStrength.value = sssStrength;
      u.uChlorosis.value = chlorosisStress;
    });

    const gp = this.physics.growthProgress;
    // Per-fruit sequential truss ripening: basal tomato turns crimson while middle is breaker amber and tip stays green
    this.tomatoTrussMats.forEach((tMat, stopIdx) => {
      const threshold = 0.50 + stopIdx * 0.075;
      const localRipen = THREE.MathUtils.clamp((gp - threshold) / 0.22, 0, 1);
      if (localRipen < 0.5) {
        tMat.color.setHex(0x4d7c3f).lerp(_colorTmp.setHex(0xf59e0b), localRipen * 2);
      } else {
        tMat.color.setHex(0xf59e0b).lerp(_colorTmp.setHex(0xdc2626), (localRipen - 0.5) * 2);
      }
    });
    const fruitRipen = THREE.MathUtils.clamp((gp - 0.62) / 0.32, 0, 1);
    if (fruitRipen < 0.5) {
      this.tomatoFruitMat.color.setHex(0x4d7c3f).lerp(_colorTmp.setHex(0xf59e0b), fruitRipen * 2);
      this.pepperFruitMat.color.setHex(0x3f7a44).lerp(_colorTmp.setHex(0xeab308), fruitRipen * 2);
    } else {
      this.tomatoFruitMat.color.setHex(0xf59e0b).lerp(_colorTmp.setHex(0xef4444), (fruitRipen - 0.5) * 2);
      this.pepperFruitMat.color.setHex(0xeab308).lerp(_colorTmp.setHex(0xdc2626), (fruitRipen - 0.5) * 2);
    }

    const flowerVis = gp >= 0.25 && gp <= 0.78;
    const flowerScale = flowerVis
      ? Math.sin(THREE.MathUtils.clamp((gp - 0.25) / 0.53, 0, 1) * Math.PI) * 1.15
      : 0;
    const fruitVis = gp >= 0.42;
    const fruitScale = fruitVis ? THREE.MathUtils.clamp((gp - 0.42) / 0.45, 0.2, 1.1) : 0;

    if (this.pollinatorsGroup) {
      this.pollinatorsGroup.visible =
        flowerVis && isDay && state.modelId !== 'hydroponic-nft';
    }

    for (let i = 0; i < this.animatedPlants.length; i++) {
      const p = this.animatedPlants[i];
      const growthScale = (0.3 + gp * 0.78) * p.baseScale;
      p.foliageGroup.scale.setScalar(growthScale);
      if (p.trellisTwine) {
        p.trellisTwine.visible = showPolyhouse && p.cropKind === 'tomato';
      }
      if (p.flowersGroup) {
        p.flowersGroup.visible = flowerVis;
        p.flowersGroup.scale.setScalar(Math.max(0.01, flowerScale));
      }
      if (p.fruitsGroup) {
        p.fruitsGroup.visible = fruitVis;
        p.fruitsGroup.scale.setScalar(Math.max(0.01, fruitScale));
      }
    }

    if (this.selectedSensorId) {
      const found = this.sensors.find((s) => s.id === this.selectedSensorId);
      if (found && state.showSensors) {
        this.sensorSelectRing.visible = true;
        this.sensorSelectRing.position.set(
          found.group.position.x,
          found.group.position.y + 0.04,
          found.group.position.z,
        );
        this.callbacks.onSensorSelect?.(this.computeSensorReading(found));
      } else {
        this.selectedSensorId = null;
        this.sensorSelectRing.visible = false;
        this.callbacks.onSensorSelect?.(null);
      }
    } else {
      this.sensorSelectRing.visible = false;
    }

    if (this.selectedPlantId) {
      const activeKind =
        state.modelId === 'hydroponic-nft'
          ? 'lettuce'
          : state.modelId === 'open-furrow'
            ? 'pepper'
            : 'tomato';
      const plant = this.animatedPlants.find(
        (p) => p.id === this.selectedPlantId && p.cropKind === activeKind,
      );
      if (plant) {
        this.plantSelectRing.visible = true;
        this.plantSelectRing.position.set(
          plant.group.position.x,
          plant.group.position.y + 0.025,
          plant.group.position.z,
        );
        this.callbacks.onPlantSelect?.(this.computePlantReading(plant));
      } else {
        this.selectedPlantId = null;
        this.plantSelectRing.visible = false;
        this.callbacks.onPlantSelect?.(null);
      }
    } else {
      this.plantSelectRing.visible = false;
    }
  }

  private computeSensorReading(sensor: SensorItem): SensorNodeTelemetry {
    const all = computeProbeReadings(this.physics, this.simState);
    return all.find((p) => p.id === sensor.id) ?? all[0];
  }

  private computePlantReading(plant: PlantItem): PlantTelemetry {
    return computePlantTelemetry(
      plant.bedIndex,
      plant.slotIndex,
      this.physics,
      this.simState,
    );
  }

  public zoomIn() {
    this.startDistanceZoom(0.82);
  }

  public zoomOut() {
    this.startDistanceZoom(1.22);
  }

  private startDistanceZoom(factor: number) {
    _vec3A.copy(this.camera.position).sub(this.controls.target);
    const currentDist = _vec3A.length();
    const targetDist = THREE.MathUtils.clamp(
      currentDist * factor,
      this.controls.minDistance,
      this.controls.maxDistance,
    );
    _vec3A.normalize().multiplyScalar(targetDist).add(this.controls.target);
    this.camTargetPos.copy(_vec3A);
    this.camTargetLook.copy(this.controls.target);
    this.camAnimating = true;
  }

  public setCameraPreset(preset: CameraPreset) {
    if (preset === 'isometric') {
      this.resetCamera();
      return;
    }
    if (preset === 'interior') {
      this.camTargetLook.set(0, 0.72, -1.35);
      this.camTargetPos.set(0, 1.08, 2.22);
      this.camAnimating = true;
      return;
    }
    if (preset === 'profile') {
      const phi = Math.PI / 2 - 0.08;
      _sph.set(8.0, phi, 0.12);
      this.camTargetLook.set(0, 0.06, 0);
      this.camTargetPos.setFromSpherical(_sph).add(this.camTargetLook);
      this.camAnimating = true;
      return;
    }
    // topdown
    const phi = 0.12;
    _sph.set(8.8, phi, 0.0);
    this.camTargetLook.set(0, 0.05, 0);
    this.camTargetPos.setFromSpherical(_sph).add(this.camTargetLook);
    this.camAnimating = true;
  }

  public resetCamera() {
    const phi = Math.PI / 2 - DEFAULT_PITCH_RAD;
    _sph.set(DEFAULT_DISTANCE, phi, DEFAULT_YAW_RAD);
    this.camTargetLook.copy(DEFAULT_TARGET);
    this.camTargetPos.setFromSpherical(_sph).add(DEFAULT_TARGET);
    this.camAnimating = true;
  }

  public clearSelectedSensor() {
    this.selectedSensorId = null;
    this.sensorSelectRing.visible = false;
  }

  public clearSelectedPlant() {
    this.selectedPlantId = null;
    this.plantSelectRing.visible = false;
  }

  public selectSensorById(id: string) {
    const sensor = this.sensors.find((s) => s.id === id);
    if (!sensor || !this.simState.showSensors) return;
    this.clearSelectedPlant();
    this.callbacks.onPlantSelect?.(null);
    this.selectedSensorId = id;
    this.sensorSelectRing.visible = true;
    this.sensorSelectRing.position.set(
      sensor.group.position.x,
      sensor.group.position.y + 0.04,
      sensor.group.position.z,
    );
    this.callbacks.onSensorSelect?.(this.computeSensorReading(sensor));
  }

  public focusActiveSelection() {
    if (this.selectedSensorId) {
      const s = this.sensors.find((item) => item.id === this.selectedSensorId);
      if (s) {
        const yaw = s.group.position.x >= 0 ? -0.58 : 0.58;
        this.camTargetLook.set(s.group.position.x, s.group.position.y + 0.18, s.group.position.z);
        _sph.set(3.05, Math.PI / 2 - 0.45, yaw);
        this.camTargetPos.setFromSpherical(_sph).add(this.camTargetLook);
        this.camAnimating = true;
        return;
      }
    }
    if (this.selectedPlantId) {
      const activeKind =
        this.simState.modelId === 'hydroponic-nft'
          ? 'lettuce'
          : this.simState.modelId === 'open-furrow'
            ? 'pepper'
            : 'tomato';
      const p = this.animatedPlants.find(
        (item) => item.id === this.selectedPlantId && item.cropKind === activeKind,
      );
      if (p) {
        const lookY = activeKind === 'lettuce' ? 0.12 : activeKind === 'pepper' ? 0.24 : 0.36;
        const focusDist = activeKind === 'lettuce' ? 2.3 : 2.8;
        const yaw = p.group.position.x >= 0 ? -0.56 : 0.56;
        this.camTargetLook.set(p.group.position.x, p.group.position.y + lookY, p.group.position.z);
        _sph.set(focusDist, Math.PI / 2 - 0.4, yaw);
        this.camTargetPos.setFromSpherical(_sph).add(this.camTargetLook);
        this.camAnimating = true;
      }
    }
  }

  public stepPlantSelection(dir: -1 | 1) {
    const activeKind =
      this.simState.modelId === 'hydroponic-nft'
        ? 'lettuce'
        : this.simState.modelId === 'open-furrow'
          ? 'pepper'
          : 'tomato';
    const pool = this.animatedPlants.filter((p) => p.cropKind === activeKind);
    if (pool.length === 0) return;
    const curIdx = this.selectedPlantId
      ? pool.findIndex((p) => p.id === this.selectedPlantId)
      : -1;
    const nextIdx =
      curIdx < 0 ? 0 : (curIdx + dir + pool.length) % pool.length;
    const nextPlant = pool[nextIdx];
    this.clearSelectedSensor();
    this.callbacks.onSensorSelect?.(null);
    this.selectedPlantId = nextPlant.id;
    this.plantSelectRing.visible = true;
    this.plantSelectRing.position.set(
      nextPlant.group.position.x,
      nextPlant.group.position.y + 0.025,
      nextPlant.group.position.z,
    );
    this.callbacks.onPlantSelect?.(this.computePlantReading(nextPlant));
  }

  private getActiveHitMeshes(): THREE.Mesh[] {
    const activeKind =
      this.simState.modelId === 'hydroponic-nft'
        ? 'lettuce'
        : this.simState.modelId === 'open-furrow'
          ? 'pepper'
          : 'tomato';
    const hits: THREE.Mesh[] = [];
    if (this.simState.showSensors) {
      for (let i = 0; i < this.sensors.length; i++) {
        hits.push(this.sensors[i].hitMesh);
      }
    }
    for (let i = 0; i < this.animatedPlants.length; i++) {
      if (this.animatedPlants[i].cropKind === activeKind) {
        hits.push(this.animatedPlants[i].hitMesh);
      }
    }
    const isCutawayOrMoisture =
      this.simState.mode === 'soil' || this.simState.mode === 'moisture';
    if (
      this.simState.showSensors &&
      this.simState.modelId !== 'hydroponic-nft' &&
      isCutawayOrMoisture
    ) {
      hits.push(this.topsoilMesh, this.loamMesh, this.subsoilMesh);
    }
    return hits;
  }

  private updatePointer(e: PointerEvent) {
    const rect = this.renderer.domElement.getBoundingClientRect();
    this.pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    this.pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
  }

  private handlePointerDown = (e: PointerEvent) => {
    this.pointerDownPos = { x: e.clientX, y: e.clientY };
  };

  private handlePointerMove = (e: PointerEvent) => {
    const now = performance.now();
    if (now - this.lastHoverCheck < 50) return;
    this.lastHoverCheck = now;

    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.getActiveHitMeshes(), false);

    const hitObj = hits.length > 0 ? hits[0].object : null;
    const nextSensor = hitObj
      ? ((hitObj.userData.sensorId as string) ??
          (hitObj.userData.horizonSensorId as string) ??
          null)
      : null;
    const nextPlant = hitObj && !nextSensor ? ((hitObj.userData.plantId as string) ?? null) : null;
    if (nextSensor !== this.hoveredSensorId || nextPlant !== this.hoveredPlantId) {
      this.hoveredSensorId = nextSensor;
      this.hoveredPlantId = nextPlant;
      this.renderer.domElement.style.cursor = nextSensor || nextPlant ? 'pointer' : 'grab';

      if (nextSensor) {
        const s = this.sensors.find((item) => item.id === nextSensor);
        if (s) {
          this.hoverRing.visible = true;
          this.hoverRing.position.set(s.group.position.x, s.group.position.y + 0.045, s.group.position.z);
        }
      } else if (nextPlant) {
        const activeKind =
          this.simState.modelId === 'hydroponic-nft'
            ? 'lettuce'
            : this.simState.modelId === 'open-furrow'
              ? 'pepper'
              : 'tomato';
        const p = this.animatedPlants.find((item) => item.id === nextPlant && item.cropKind === activeKind);
        if (p) {
          this.hoverRing.visible = true;
          this.hoverRing.position.set(p.group.position.x, p.group.position.y + 0.03, p.group.position.z);
        }
      } else {
        this.hoverRing.visible = false;
      }
    }
  };

  private handlePointerLeave = () => {
    this.hoveredSensorId = null;
    this.hoveredPlantId = null;
    this.hoverRing.visible = false;
    this.renderer.domElement.style.cursor = 'grab';
  };

  private handlePointerUp = (e: PointerEvent) => {
    const dx = e.clientX - this.pointerDownPos.x;
    const dy = e.clientY - this.pointerDownPos.y;
    if (Math.hypot(dx, dy) > 6) return;

    this.updatePointer(e);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const hits = this.raycaster.intersectObjects(this.getActiveHitMeshes(), false);

    if (hits.length > 0) {
      const hitObj = hits[0].object;
      const sensorId =
        (hitObj.userData.sensorId as string | undefined) ??
        (hitObj.userData.horizonSensorId as string | undefined);
      if (sensorId) {
        const sensor = this.sensors.find((s) => s.id === sensorId);
        if (sensor) {
          this.clearSelectedPlant();
          this.callbacks.onPlantSelect?.(null);
          this.selectedSensorId = this.selectedSensorId === sensorId ? null : sensorId;
          if (this.selectedSensorId) {
            this.sensorSelectRing.visible = true;
            this.sensorSelectRing.position.set(
              sensor.group.position.x,
              sensor.group.position.y + 0.04,
              sensor.group.position.z,
            );
            this.callbacks.onSensorSelect?.(this.computeSensorReading(sensor));
          } else {
            this.sensorSelectRing.visible = false;
            this.callbacks.onSensorSelect?.(null);
          }
        }
        return;
      }

      const plantId = hitObj.userData.plantId as string | undefined;
      if (plantId) {
        const activeKind =
          this.simState.modelId === 'hydroponic-nft'
            ? 'lettuce'
            : this.simState.modelId === 'open-furrow'
              ? 'pepper'
              : 'tomato';
        const plant = this.animatedPlants.find(
          (p) => p.id === plantId && p.cropKind === activeKind,
        );
        if (plant) {
          this.clearSelectedSensor();
          this.callbacks.onSensorSelect?.(null);
          this.selectedPlantId = this.selectedPlantId === plantId ? null : plantId;
          if (this.selectedPlantId) {
            this.plantSelectRing.visible = true;
            this.plantSelectRing.position.set(
              plant.group.position.x,
              plant.group.position.y + 0.025,
              plant.group.position.z,
            );
            this.callbacks.onPlantSelect?.(this.computePlantReading(plant));
          } else {
            this.plantSelectRing.visible = false;
            this.callbacks.onPlantSelect?.(null);
          }
        }
      }
    }
  };

  public refreshLayout() {
    if (this.disposed) return;
    const w = this.container.clientWidth;
    const h = this.container.clientHeight;
    if (w < 10 || h < 10) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    if (this.composer) {
      this.composer.setSize(w, h);
    }
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, Math.floor(w / 2)), Math.max(1, Math.floor(h / 2)));
    }
  }

  private afterDraw(cb: () => void) {
    const gl = this.renderer.getContext() as WebGL2RenderingContext;
    if (!gl || typeof gl.fenceSync !== 'function') {
      this.frameId = window.setTimeout(cb, 80);
      return;
    }
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    gl.flush();
    const poll = () => {
      if (this.disposed || gl.isContextLost()) {
        if (sync) gl.deleteSync(sync);
        return;
      }
      const state = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
      if (state === gl.UNSIGNALED) {
        this.frameId = window.setTimeout(poll, 5);
      } else {
        if (sync) gl.deleteSync(sync);
        this.frameId = window.setTimeout(cb, 80);
      }
    };
    this.frameId = window.setTimeout(poll, 5);
  }

  private tick = () => {
    if (this.disposed) return;

    const delta = Math.min(this.clock.getDelta(), 0.1);

    if (this.camAnimating) {
      const lambda = 7.5;
      this.camera.position.x = THREE.MathUtils.damp(this.camera.position.x, this.camTargetPos.x, lambda, delta);
      this.camera.position.y = THREE.MathUtils.damp(this.camera.position.y, this.camTargetPos.y, lambda, delta);
      this.camera.position.z = THREE.MathUtils.damp(this.camera.position.z, this.camTargetPos.z, lambda, delta);
      this.controls.target.x = THREE.MathUtils.damp(this.controls.target.x, this.camTargetLook.x, lambda, delta);
      this.controls.target.y = THREE.MathUtils.damp(this.controls.target.y, this.camTargetLook.y, lambda, delta);
      this.controls.target.z = THREE.MathUtils.damp(this.controls.target.z, this.camTargetLook.z, lambda, delta);

      if (this.camera.position.distanceToSquared(this.camTargetPos) < 0.0004) {
        this.camera.position.copy(this.camTargetPos);
        this.controls.target.copy(this.camTargetLook);
        this.camAnimating = false;
      }
      this.emitOrbitMetrics();
    }

    this.controls.update();

    if (this.simState.isPlaying) {
      this.simAnimTime += delta * (0.7 + this.simState.simSpeed * 0.12);
    }
    const elapsed = this.simAnimTime;
    this.skyMat.uniforms.uTime.value = elapsed;
    this.topsoilShaderUniforms.uTime.value = elapsed;
    this.loamShaderUniforms.uTime.value = elapsed;
    this.subsoilShaderUniforms.uTime.value = elapsed;
    if (this.bedWetUniforms) this.bedWetUniforms.uTime.value = elapsed;
    const windMsNow = this.physics.climate.windMs ?? 2.2;
    const windFactor = THREE.MathUtils.clamp(windMsNow / 2.2, 0.5, 3.0);
    if (this.grassWindUniform) {
      this.grassWindUniform.uTime.value = elapsed;
      this.grassWindUniform.uWindFactor.value = windFactor;
    }
    if (this.treeWindUniform) {
      this.treeWindUniform.uTime.value = elapsed;
      this.treeWindUniform.uWindFactor.value = windFactor;
    }
    if (this.rainLines?.visible && this.simState.isPlaying) {
      const rp = this.rainPositions;
      const rs = this.rainSeeds;
      const count = rp.length / 6;
      const slantX = windMsNow * 0.022;
      for (let i = 0; i < count; i++) {
        const dropPhase = (elapsed * 1.45 * rs[i * 4 + 3] + (i * 0.037)) % 1;
        const y = 8.5 - dropPhase * 9.8;
        const x = rs[i * 4] - dropPhase * windMsNow * 0.36;
        const z = rs[i * 4 + 2];
        rp[i * 6] = x;
        rp[i * 6 + 1] = y;
        rp[i * 6 + 2] = z;
        rp[i * 6 + 3] = x - slantX;
        rp[i * 6 + 4] = y - 0.36;
        rp[i * 6 + 5] = z;
      }
      (this.rainLines.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
    }

    // Independent per-droplet animation & per-ripple opacity pulse (synced to live physics valve)
    const flowSpeed = 0.65 + (this.simState.flow / 2.4) * 0.9;
    const dropTargetY =
      this.simState.modelId === 'hydroponic-nft'
        ? 0.14
        : this.simState.modelId === 'open-furrow'
          ? 0.074
          : 0.082;
    const showDrops = this.physics.irrigationActive;
    for (let i = 0; i < this.droplets.length; i++) {
      const item = this.droplets[i];
      item.mesh.visible = showDrops;
      item.ripple.visible = showDrops;
      if (!showDrops) continue;

      const t = (elapsed * flowSpeed + item.phaseOffset) % 1;
      item.mesh.position.y = 0.165 - t * (0.165 - dropTargetY);
      const dropScale = t < 0.18 ? 0.5 + (t / 0.18) * 0.6 : 1.0;
      item.mesh.scale.setScalar(dropScale);

      item.ripple.position.y = dropTargetY + 0.004;
      const rippleT = (t + 0.08) % 1;
      const rScale = 0.6 + rippleT * 2.1;
      item.ripple.scale.set(rScale, rScale, 1);
      item.rippleMat.opacity = Math.max(0, 0.58 * (1 - rippleT));
    }

    // Subsurface capillary infiltration droplets descending through wetting bulb
    if (this.infiltrationGroup.visible) {
      const infSpeed = 0.42 + (this.simState.flow / 2.4) * 0.55;
      const infMaxDepth = Math.min(this.currentSoilTotalDepth * 0.72, 0.48);
      for (let i = 0; i < this.infiltrationDrops.length; i++) {
        const inf = this.infiltrationDrops[i];
        const it = (elapsed * infSpeed + inf.phaseOffset) % 1;
        inf.mesh.position.y = -0.04 - it * infMaxDepth;
        const spread = Math.sin(it * Math.PI) * 0.055;
        inf.mesh.position.x = inf.bx + Math.cos(inf.phaseOffset * 18) * spread;
        inf.mesh.position.z = inf.pz + Math.sin(inf.phaseOffset * 18) * spread;
        inf.mesh.scale.setScalar(1.05 - it * 0.5);
      }
    }

    // Subsurface deep percolation droplets beneath soil block when draining
    if (this.leachingGroup.visible) {
      const drainSpeed = 0.5 + this.physics.drainageMmHr * 0.35;
      const topY = -this.currentSoilTotalDepth;
      for (let i = 0; i < this.leachingDrops.length; i++) {
        const ld = this.leachingDrops[i];
        const lt = (elapsed * drainSpeed + ld.phaseOffset) % 1;
        ld.mesh.position.y = topY - lt * 0.24;
        ld.mesh.scale.setScalar(1 - lt * 0.45);
      }
    }

    // Polyhouse climate actuator animations (ridge vent, roll-up side curtains, shade net, exhaust fans & louvers)
    if (this.polyhouseGroup.visible) {
      const climate = this.physics.climate;
      const targetVentAngle = climate.ventOpen ? -0.44 : 0;
      this.ridgeVentFlap.rotation.z = THREE.MathUtils.damp(
        this.ridgeVentFlap.rotation.z,
        targetVentAngle,
        5,
        delta,
      );

      // Roll-up side polyfilm curtains + crank tubes lift cleanly when ridge/side vents open
      const targetCurtainScale = climate.ventOpen ? 0.28 : 0.94;
      const targetCrankY = POLY_H - 0.02 - targetCurtainScale * (POLY_H - 0.26);
      for (let i = 0; i < this.sideCurtains.length; i++) {
        this.sideCurtains[i].scale.y = THREE.MathUtils.damp(
          this.sideCurtains[i].scale.y,
          targetCurtainScale,
          4.5,
          delta,
        );
      }
      for (let i = 0; i < this.sideCrankBars.length; i++) {
        this.sideCrankBars[i].position.y = THREE.MathUtils.damp(
          this.sideCrankBars[i].position.y,
          targetCrankY,
          4.5,
          delta,
        );
      }

      const targetShadeScale = climate.shadeActive ? 1.0 : 0.06;
      this.shadeNetMesh.scale.z = THREE.MathUtils.damp(
        this.shadeNetMesh.scale.z,
        targetShadeScale,
        4.5,
        delta,
      );

      // Gravity backdraft louvers swing open under exhaust airflow when fans are active
      const targetLouverRot = climate.fansActive ? 1.05 : 0.0;
      for (let i = 0; i < this.fanLouvers.length; i++) {
        this.fanLouvers[i].rotation.x = THREE.MathUtils.damp(
          this.fanLouvers[i].rotation.x,
          targetLouverRot,
          7.5,
          delta,
        );
      }

      if (climate.fansActive && this.simState.isPlaying) {
        const fanSpin = delta * 12;
        for (let i = 0; i < this.fanBlades.length; i++) {
          this.fanBlades[i].rotation.z += fanSpin;
        }
      }
      if (climate.hafActive && this.simState.isPlaying) {
        const hafSpin = delta * 15;
        for (let i = 0; i < this.hafFanBlades.length; i++) {
          this.hafFanBlades[i].rotation.z += hafSpin;
        }
      }

      if (this.airflowGroup.visible) {
        for (let i = 0; i < this.airflowStreams.length; i++) {
          const st = this.airflowStreams[i];
          const at = (elapsed * 0.85 + st.phase) % 1;
          st.mesh.position.z = POLY_D * 0.9 - at * (POLY_D * 1.8);
          st.mesh.position.y = st.y + Math.sin(at * Math.PI) * 0.14;
          st.mesh.scale.z = 0.6 + Math.sin(at * Math.PI) * 0.65;
        }
      }

      if (this.ventPlumesGroup.visible) {
        for (let i = 0; i < this.ventPlumes.length; i++) {
          const vp = this.ventPlumes[i];
          const vt = (elapsed * 0.75 + vp.phase) % 1;
          vp.mesh.position.y = POLY_RIDGE + 0.04 + vt * 0.48;
          vp.mesh.position.x = 0.2 + vt * 0.16;
          vp.mesh.scale.setScalar(1 - vt * 0.55);
        }
      }

      if (this.padWaterGroup.visible) {
        for (let i = 0; i < this.padWaterDrops.length; i++) {
          const pdDrop = this.padWaterDrops[i];
          const pt = (elapsed * 1.15 + pdDrop.phase) % 1;
          pdDrop.mesh.position.y = 0.88 - pt * 0.64;
          pdDrop.mesh.scale.y = 0.7 + Math.sin(pt * Math.PI) * 0.55;
        }
      }

      if (this.foggerGroup.visible) {
        for (let i = 0; i < this.foggerDrops.length; i++) {
          const fd = this.foggerDrops[i];
          const ft = (elapsed * 1.4 + fd.phase) % 1;
          fd.mesh.position.y = POLY_H - 0.08 - ft * 0.76;
          fd.mesh.position.x = fd.bx + Math.sin(ft * 6 + fd.phase * 10) * 0.025;
          fd.mesh.scale.setScalar(1 - ft * 0.45);
        }
      }
    }

    // Atmospheric dust motes, mist cloud puffs, fertigation & NFT nutrient micro-bubbles
    if (this.atmosphereRig) {
      if (this.atmosphereRig.dustPoints.visible) {
        const dp = this.atmosphereRig.dustPositions;
        const ds = this.atmosphereRig.dustSeeds;
        for (let i = 0; i < dp.length; i += 3) {
          dp[i] = ds[i] + Math.sin(elapsed * 0.45 + i * 0.37) * 0.16;
          dp[i + 1] = ds[i + 1] + Math.sin(elapsed * 0.6 + i * 0.53) * 0.12;
          dp[i + 2] = ds[i + 2] + Math.cos(elapsed * 0.4 + i * 0.29) * 0.16;
        }
        (this.atmosphereRig.dustPoints.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;
      }
      if (this.atmosphereRig.mistHazeGroup.visible) {
        for (let i = 0; i < this.atmosphereRig.mistPuffs.length; i++) {
          const mp = this.atmosphereRig.mistPuffs[i];
          mp.mesh.position.x = mp.baseX + Math.sin(elapsed * 0.35 + mp.phase * 6) * 0.22;
          mp.mesh.position.y = mp.baseY + Math.cos(elapsed * 0.48 + mp.phase * 5) * 0.08;
        }
      }
      if (this.atmosphereRig.tankBubblesGroup.visible) {
        for (let i = 0; i < this.atmosphereRig.tankBubbles.length; i++) {
          const tb = this.atmosphereRig.tankBubbles[i];
          const bt = (elapsed * 0.95 + tb.phase) % 1;
          tb.mesh.position.y = tb.baseY + bt * tb.spanY;
          tb.mesh.scale.setScalar(0.65 + Math.sin(bt * Math.PI) * 0.55);
        }
      }
    }
    if (this.nftBubblesGroup.visible) {
      for (let i = 0; i < this.nftBubbles.length; i++) {
        const nb = this.nftBubbles[i];
        const nt = (elapsed * 0.32 + nb.phase) % 1;
        nb.mesh.position.z = -2.0 + nt * 4.0;
        nb.mesh.position.x = nb.bx + Math.sin(elapsed * 3.5 + i) * 0.04;
      }
    }

    // 3D Hydrological Flux Arrows (Transpiration, Infiltration, Drainage)
    if (this.fluxRig) {
      if (this.fluxRig.transpirationGroup.visible) {
        const etSpeed = 0.35 + Math.min(1.2, this.physics.etMmHr * 1.4);
        const canopyTop =
          this.simState.modelId === 'hydroponic-nft'
            ? 0.46
            : 0.42 + this.physics.growthProgress * 0.38;
        for (let i = 0; i < this.fluxRig.transpirationArrows.length; i++) {
          const a = this.fluxRig.transpirationArrows[i];
          const at = (elapsed * etSpeed + a.phase) % 1;
          a.group.position.y = canopyTop + at * 0.36;
          a.group.scale.setScalar(0.75 + Math.sin(at * Math.PI) * 0.35);
        }
      }
      if (this.fluxRig.infiltrationGroup.visible) {
        const infS = 0.55 + (this.simState.flow / 2.4) * 0.45;
        for (let i = 0; i < this.fluxRig.infiltrationArrows.length; i++) {
          const a = this.fluxRig.infiltrationArrows[i];
          const at = (elapsed * infS + a.phase) % 1;
          a.group.position.y = -0.06 - at * Math.min(0.32, this.currentSoilTotalDepth * 0.55);
        }
      }
      if (this.fluxRig.drainageGroup.visible) {
        const dSpeed = 0.5 + this.physics.drainageMmHr * 0.35;
        const drainY = this.drainPipesGroup.position.y;
        for (let i = 0; i < this.fluxRig.drainageArrows.length; i++) {
          const a = this.fluxRig.drainageArrows[i];
          const at = (elapsed * dSpeed + a.phase) % 1;
          a.group.position.y = drainY;
          a.group.position.z = a.bz + at * 0.26;
        }
      }
    }

    // Pollinator Bumblebees hovering over flower trusses
    if (this.pollinatorsGroup?.visible) {
      for (let i = 0; i < this.pollinatorBees.length; i++) {
        const b = this.pollinatorBees[i];
        const t = elapsed * b.speed + b.phase;
        const nx = b.centerX + Math.cos(t) * b.radius;
        const nz = b.centerZ + Math.sin(t * 1.4) * b.radius * 0.85;
        const ny = b.baseY + Math.sin(t * 2.3) * 0.07;
        b.group.position.set(nx, ny, nz);
        b.group.rotation.y = Math.atan2(-Math.sin(t), Math.cos(t * 1.4) * 1.4);
        const flap = Math.sin(elapsed * 42 + b.phase) * 0.65;
        b.wingL.rotation.z = flap;
        b.wingR.rotation.z = -flap;
      }
    }

    const isDryStress = this.physics.healthState === 'DRY STRESS';
    const leafDroop = isDryStress ? 0.26 : 0;
    const wiltTilt = isDryStress ? 0.05 : 0;
    const fanFlutter = this.physics.climate.fansActive ? 1.85 : 1.0;
    for (let i = 0; i < this.animatedPlants.length; i++) {
      const p = this.animatedPlants[i];
      if (!p.group.parent?.visible) continue;
      p.foliageGroup.rotation.z = Math.sin(elapsed * 1.4 * fanFlutter + p.phaseOffset) * 0.02 + wiltTilt;
      p.foliageGroup.rotation.x = Math.cos(elapsed * 1.1 * fanFlutter + p.phaseOffset) * 0.015;
      for (let l = 0; l < p.leaves.length; l++) {
        const lf = p.leaves[l];
        lf.mesh.rotation.x =
          lf.baseRotX +
          leafDroop +
          Math.sin(elapsed * 2.2 * fanFlutter + p.phaseOffset + l * 0.7) * 0.04;
      }
    }

    // Highlight soil horizon seams dynamically when inspecting S-01 / S-02 / S-03
    const activeHorizonSensor = this.hoveredSensorId ?? this.selectedSensorId;
    this.seamTopMat.opacity = activeHorizonSensor === 'S-01' ? 1.0 : 0.62;
    this.seamMidMat.opacity = activeHorizonSensor === 'S-02' ? 1.0 : 0.58;
    this.seamBotMat.opacity = activeHorizonSensor === 'S-03' ? 1.0 : 0.58;

    for (let i = 0; i < this.sensors.length; i++) {
      const s = this.sensors[i];
      const mat = s.beacon.material as THREE.MeshStandardMaterial;
      const isSelected = s.id === this.selectedSensorId;
      const isHovered = s.id === this.hoveredSensorId;
      if (isSelected) {
        mat.color.setHex(0x5eead4);
        mat.emissive.setHex(0x5eead4);
        mat.emissiveIntensity = 1.6;
        s.beacon.scale.setScalar(1.32);
      } else if (isHovered) {
        mat.color.setHex(0xfb923c);
        mat.emissive.setHex(0xfb923c);
        mat.emissiveIntensity = 1.4;
        s.beacon.scale.setScalar(1.2);
      } else {
        mat.color.setHex(0xfb923c);
        mat.emissive.setHex(0xfb923c);
        mat.emissiveIntensity = 0.85;
        s.beacon.scale.setScalar(1.0);
      }
    }

    if (this.simState.isPlaying && this.anemometerRotor) {
      const windSpeed = this.physics.climate.windMs ?? 2.2;
      const windSpin = delta * (1.2 + windSpeed * 1.9);
      this.anemometerRotor.rotation.y += windSpin;
    }
    if (this.simState.isPlaying && this.windVaneRotor) {
      const gustFreq = 0.45 + (this.physics.climate.windMs ?? 2.2) * 0.14;
      this.windVaneRotor.rotation.y = Math.sin(elapsed * gustFreq) * 0.34 + 0.35;
    }

    if (this.container.clientWidth >= 10 && this.container.clientHeight >= 10) {
      if (this.composer && !this.isSoftwareGl) {
        try {
          this.composer.render();
        } catch {
          this.disableComposer();
          this.renderer.render(this.scene, this.camera);
        }
      } else {
        this.renderer.render(this.scene, this.camera);
      }
    }

    if (this.isSoftwareGl) {
      this.afterDraw(this.tick);
    } else {
      this.frameId = requestAnimationFrame(this.tick);
    }
  };

  public dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.frameId);
    clearTimeout(this.frameId);
    this.resizeObserver.disconnect();

    const dom = this.renderer.domElement;
    dom.removeEventListener('pointerdown', this.handlePointerDown);
    dom.removeEventListener('pointerup', this.handlePointerUp);
    dom.removeEventListener('pointermove', this.handlePointerMove);
    dom.removeEventListener('pointerleave', this.handlePointerLeave);
    dom.removeEventListener('webglcontextlost', this.handleContextLost);

    this.controls.dispose();
    this.disableComposer();
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
    if (dom.parentNode === this.container) {
      this.container.removeChild(dom);
    }
  }
}
