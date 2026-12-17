export type ViewMode = 'polyhouse' | 'soil' | 'moisture';

export type NavSection = 'labs' | 'plan' | 'guide' | 'models';

export type FarmModelId = 'polyhouse-drip' | 'hydroponic-nft' | 'open-furrow';

export type SoilTypeId = 'sandy-loam' | 'silty-loam' | 'clay-loam';

export type DripMode = 'on' | 'auto' | 'off';

export type ClimateMode = 'diurnal' | 'night' | 'midday';

export type SeasonId = 'spring' | 'summer' | 'winter';

export type CameraPreset = 'isometric' | 'profile' | 'topdown';

export type HealthState = 'OPTIMAL' | 'OVER-SATURATED' | 'DRY STRESS';

export type CropStageId =
  | 'seedling'
  | 'vegetative'
  | 'flowering'
  | 'fruiting'
  | 'harvest';

export interface CultivationStagePlan {
  id: CropStageId;
  name: string;
  startDat: number;
  endDat: number;
  kc: number;
  targetEc: string;
  targetPh: string;
  npkRatio: string;
  targetVpd: string;
  irrigationSchedule: string;
  canopyManagement: string;
  ipmProtocol: string;
}

export interface PolyhouseClimateState {
  solarHour: number; // 0..24 local solar clock
  solarElevationDeg: number; // -90..89 degrees above horizon
  solarWm2: number; // outside global shortwave irradiance
  outsideTempC: number;
  outsideRhPct: number;
  dewPointC: number;
  tempC: number;
  rhPct: number;
  vpdKpa: number;
  parUmol: number;
  co2Ppm: number;
  ventOpen: boolean;
  shadeActive: boolean;
  fansActive: boolean;
  foggerActive: boolean;
  growLightActive: boolean;
}

export interface SoilHydraulicProfile {
  id: SoilTypeId;
  name: string;
  pwpPct: number; // Permanent Wilting Point (% VWC)
  fcPct: number; // Field Capacity (% VWC)
  satPct: number; // Saturation (% VWC)
  kSatCmHr: number; // Saturated hydraulic conductivity (cm/hr)
  lateralSpread: number; // Ratio of horizontal to vertical wetting bulb spread
  sandPct: number;
  siltPct: number;
  clayPct: number;
  bulkDensityGCm3: number;
  horizonRatios: readonly [number, number, number]; // O/Ap, B1, B2 thickness shares
  description: string;
}

export interface SimulationState {
  mode: ViewMode;
  flow: number; // L/H per emitter (0.5 - 5.0)
  depth: number; // Visual cutaway slice depth in CM (15 - 60)
  soilType: SoilTypeId;
  dripMode: DripMode;
  climateMode: ClimateMode;
  seasonId: SeasonId;
  solarHourOffset: number; // Starting clock hour (0..24) when in diurnal mode
  autoClimate: boolean;
  ventOverride: boolean;
  shadeOverride: boolean;
  fanOverride: boolean;
  foggerOverride: boolean;
  growLightOverride: boolean;
  isPlaying: boolean;
  simSpeed: 1 | 5 | 20;
  showSensors: boolean;
  showRoots: boolean;
  modelId: FarmModelId;
}

export interface HistoryPoint {
  t: number; // sim hours
  top: number;
  loam: number;
  sub: number;
}

export interface ClimateHistoryPoint {
  t: number; // sim hours
  solarHour: number;
  tempC: number;
  outsideTempC: number;
  rhPct: number;
  vpdKpa: number;
  parUmol: number;
}

export interface PhysicsSnapshot {
  simHours: number;
  daysAfterTransplant: number;
  cropStage: CropStageId;
  cropStageLabel: string;
  growthProgress: number; // 0..1 across full crop cycle
  activeKc: number;
  activeRootDepthCm: number;
  lai: number; // Leaf Area Index
  biomassKgSqM: number; // Accumulated fresh yield / biomass estimate
  climate: PolyhouseClimateState;
  irrigationActive: boolean;
  topsoilVwc: number; // % VWC (0-15 cm)
  loamVwc: number; // % VWC (15-36 cm)
  subsoilVwc: number; // % VWC (36-60 cm)
  matricKpa: number; // Tensiometer matric potential (negative kPa)
  ecDsM: number; // Root-zone bulk EC (dS/m)
  topsoilEc: number; // Surface EC (0-15 cm, dS/m)
  loamEc: number; // Root-zone EC (15-36 cm, dS/m)
  subsoilEc: number; // Deep horizon EC (36-60 cm, dS/m)
  infiltrationMmHr: number;
  etMmHr: number;
  drainageMmHr: number;
  appliedLiters: number;
  leachedLiters: number;
  leachedNitrateG: number;
  efficiencyPct: number;
  solarKw: number;
  powerDrawKw: number;
  cisternLevelPct: number;
  healthState: HealthState;
  history: HistoryPoint[];
  climateHistory: ClimateHistoryPoint[];
}

export interface ComparisonBaseline {
  label: string;
  soilName: string;
  dripMode: DripMode;
  efficiencyPct: number;
  drainageMmHr: number;
  leachedNitrateG: number;
  biomassKgSqM: number;
  loamVwc: number;
}

export interface SensorNodeTelemetry {
  id: string;
  label: string;
  zone: string;
  depthCm: number;
  moisturePct: number;
  matricKpa: number;
  ecDsM: number;
  tempC: number;
}

export interface PlantTelemetry {
  id: string;
  bedIndex: number; // 1..4
  slotIndex: number; // 1..6 (1 = exhaust fan side, 6 = cooling pad side)
  cropName: string;
  stageLabel: string;
  growthPct: number;
  heightCm: number;
  leafTranspirationGhr: number;
  stomatalConductanceMmol: number;
  qualityMetricLabel: string;
  qualityMetricValue: string;
  turgorStatus: 'Turgid' | 'Mild Stress' | 'Saturated';
}

export interface QAMessage {
  id: string;
  author: string;
  timestamp: string;
  body: string;
  pinned?: boolean;
  isUser?: boolean;
  isAdvisor?: boolean;
}

export interface FarmModelPreset {
  id: FarmModelId;
  unitCode: string;
  title: string;
  cropType: string;
  cycleDays: number;
  cropKc: number;
  rootDepthCm: number;
  emitterSpacing: string;
  emittersPerSqM: number;
  defaultFlow: number;
  defaultDepth: number;
  defaultSoilType: SoilTypeId;
  defaultMode: ViewMode;
  mediaPrep: string;
  targetYieldKgSqM: number;
  description: string;
}
