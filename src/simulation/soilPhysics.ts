import {
  DripMode,
  FarmModelId,
  HealthState,
  PhysicsSnapshot,
  SimulationState,
  SoilHydraulicProfile,
  SoilTypeId,
} from '../types/classroom';
import {
  CULTIVATION_PLANS,
  computePhotosynthesisUmol,
  computePolyhouseClimate,
  evaluateCropGrowth,
  parseStageTargetEc,
  parseStageTargetPh,
} from './cropCultivation';

export const SOIL_PROFILES: Record<SoilTypeId, SoilHydraulicProfile> = {
  'sandy-loam': {
    id: 'sandy-loam',
    name: 'Sandy Loam',
    pwpPct: 10,
    fcPct: 22,
    satPct: 43,
    thetaR: 6.5,
    thetaS: 43,
    vgAlphaCmInv: 0.075,
    vgN: 1.89,
    kSatCmHr: 4.2,
    lateralSpread: 0.72,
    sandPct: 68,
    siltPct: 20,
    clayPct: 12,
    bulkDensityGCm3: 1.48,
    horizonRatios: [0.22, 0.34, 0.44],
    description: 'Coarse macropores drain rapidly vertically; requires pulsed low-flow drip.',
  },
  'silty-loam': {
    id: 'silty-loam',
    name: 'Silty Loam',
    pwpPct: 15,
    fcPct: 31,
    satPct: 48,
    thetaR: 8.5,
    thetaS: 48,
    vgAlphaCmInv: 0.02,
    vgN: 1.41,
    kSatCmHr: 1.6,
    lateralSpread: 1.0,
    sandPct: 26,
    siltPct: 54,
    clayPct: 20,
    bulkDensityGCm3: 1.32,
    horizonRatios: [0.26, 0.38, 0.36],
    description: 'Balanced capillary retention and aeration; ideal root-zone wetting bulb.',
  },
  'clay-loam': {
    id: 'clay-loam',
    name: 'Clay Loam',
    pwpPct: 21,
    fcPct: 38,
    satPct: 50,
    thetaR: 11.5,
    thetaS: 50,
    vgAlphaCmInv: 0.019,
    vgN: 1.31,
    kSatCmHr: 0.45,
    lateralSpread: 1.38,
    sandPct: 28,
    siltPct: 34,
    clayPct: 38,
    bulkDensityGCm3: 1.26,
    horizonRatios: [0.21, 0.31, 0.48],
    description: 'High water-holding capacity and wide lateral spread, slower vertical drainage.',
  },
};

function computeEnergyAndCistern(
  solarWm2: number,
  climate: PhysicsSnapshot['climate'],
  irrigationActive: boolean,
  appliedLiters: number,
  rainHarvestLiters = 0,
): { solarKw: number; powerDrawKw: number; cisternLevelPct: number } {
  // 18 m2 monocrystalline microgrid PV array @ 19.5% system efficiency
  const solarKw = Number(((solarWm2 * 18 * 0.195) / 1000).toFixed(2));
  const fanKw = climate.fansActive ? 0.75 : 0;
  const hafKw = climate.hafActive ? 0.14 : 0;
  const fogKw = climate.foggerActive ? 0.32 : 0;
  const ledKw = climate.growLightActive ? 1.1 : 0;
  const pumpKw = irrigationActive ? 0.24 : 0;
  const baseSensorsKw = 0.08;
  const powerDrawKw = Number((baseSensorsKw + fanKw + hafKw + fogKw + ledKw + pumpKw).toFixed(2));
  // 2,500 L exterior rainwater catchment tank drawn by irrigation and refilled by roof rain runoff
  const cisternLevelPct = Number(
    Math.max(8, Math.min(100, 92 + ((rainHarvestLiters - appliedLiters) / 2500) * 100)).toFixed(
      1,
    ),
  );
  return { solarKw, powerDrawKw, cisternLevelPct };
}

export function computeAutoTriggerVwc(
  profile: SoilHydraulicProfile,
  madPct: number,
  modelId: FarmModelId,
): number {
  const clampedMad = Math.max(25, Math.min(90, madPct));
  if (modelId === 'hydroponic-nft') {
    return Number((30 + (41.5 - 30) * (clampedMad / 100)).toFixed(1));
  }
  return Number((profile.pwpPct + (profile.fcPct - profile.pwpPct) * (clampedMad / 100)).toFixed(1));
}

export function computeActiveFertigationEc(
  state: Pick<SimulationState, 'fertigationMode' | 'targetEc'>,
  stageEcMid: number,
): number {
  if (state.fertigationMode === 'flush') return 0.35;
  if (state.fertigationMode === 'feed') {
    return Number(Math.max(0.8, Math.min(3.2, state.targetEc)).toFixed(2));
  }
  return Number(stageEcMid.toFixed(2));
}

export function buildSoilRetentionCurvePoints(
  soilType: SoilTypeId,
): Array<{ kpaAbs: number; vwcPct: number }> {
  const profile = SOIL_PROFILES[soilType];
  const m = 1 - 1 / profile.vgN;
  const steps = 24;
  const minLog = Math.log10(0.8);
  const maxLog = Math.log10(220);
  const points: Array<{ kpaAbs: number; vwcPct: number }> = [];
  for (let i = 0; i < steps; i++) {
    const kpaAbs = Math.pow(10, minLog + ((maxLog - minLog) * i) / (steps - 1));
    const hCm = kpaAbs / 0.0980665;
    const se = Math.pow(1 + Math.pow(profile.vgAlphaCmInv * hCm, profile.vgN), -m);
    const vwcPct = Number((profile.thetaR + (profile.thetaS - profile.thetaR) * se).toFixed(1));
    points.push({ kpaAbs: Number(kpaAbs.toFixed(2)), vwcPct });
  }
  return points;
}

export function refillCistern(prev: PhysicsSnapshot): PhysicsSnapshot {
  const nextRainHarvest = Number(
    Math.max(prev.rainHarvestLiters ?? 0, prev.appliedLiters + 100).toFixed(2),
  );
  const energy = computeEnergyAndCistern(
    prev.climate.solarWm2,
    prev.climate,
    prev.irrigationActive,
    prev.appliedLiters,
    nextRainHarvest,
  );
  return {
    ...prev,
    rainHarvestLiters: nextRainHarvest,
    cisternLevelPct: energy.cisternLevelPct,
  };
}

function computeEffectiveSaturation(vwcPct: number, profile: SoilHydraulicProfile): number {
  return Math.max(
    0.03,
    Math.min(0.996, (vwcPct - profile.thetaR) / Math.max(1, profile.thetaS - profile.thetaR)),
  );
}

/**
 * van Genuchten soil-water retention equation: h(Theta) = -(1/alpha) * (Theta^(-1/m) - 1)^(1/n)
 */
export function computeMatricPotentialKpa(
  vwcPct: number,
  profile: SoilHydraulicProfile,
): number {
  const se = computeEffectiveSaturation(vwcPct, profile);
  const m = 1 - 1 / profile.vgN;
  const hCm = -(1 / profile.vgAlphaCmInv) * Math.pow(Math.pow(se, -1 / m) - 1, 1 / profile.vgN);
  const kpa = hCm * 0.0980665;
  return Number(Math.max(-220, Math.min(-0.8, kpa)).toFixed(1));
}

/**
 * Mualem unsaturated hydraulic conductivity K(Theta) in mm/hr.
 */
function computeMualemConductivityMmHr(vwcPct: number, profile: SoilHydraulicProfile): number {
  const se = computeEffectiveSaturation(vwcPct, profile);
  const m = 1 - 1 / profile.vgN;
  const term = 1 - Math.pow(1 - Math.pow(se, 1 / m), m);
  return profile.kSatCmHr * 10 * Math.sqrt(se) * term * term;
}

function computeRootOxygenPct(
  vwcPct: number,
  profile: SoilHydraulicProfile,
  modelId: FarmModelId,
  irrigationActive: boolean,
): number {
  if (modelId === 'hydroponic-nft') {
    return irrigationActive ? 94 : 62;
  }
  const airPorosity = Math.max(0.5, profile.thetaS - vwcPct);
  // Healthy root aeration needs >= ~12% air-filled porosity
  const norm = airPorosity / Math.max(1, profile.thetaS - profile.fcPct * 0.85);
  return Number(Math.max(24, Math.min(99, 28 + Math.min(1.05, norm) * 68)).toFixed(0));
}

function classifyCalciumFlow(
  ecDsM: number,
  maxTargetEc: number,
  vpdKpa: number,
  rhPct: number,
  etMmHr: number,
): PhysicsSnapshot['calciumStatus'] {
  if (ecDsM > maxTargetEc + 0.35) return 'High Salt';
  if (rhPct >= 86 || vpdKpa < 0.45 || etMmHr < 0.06) return 'Low Ca Flow';
  return 'Optimal';
}

export function classifySoilHealth(
  loamVwc: number,
  profile: SoilHydraulicProfile,
  drainageMmHr: number,
  modelId: FarmModelId = 'polyhouse-drip',
): HealthState {
  if (modelId === 'hydroponic-nft') {
    if (loamVwc < 28) return 'DRY STRESS';
    return 'OPTIMAL';
  }
  const madThreshold = profile.pwpPct + (profile.fcPct - profile.pwpPct) * 0.48;
  if (loamVwc > profile.fcPct + 3.5 || drainageMmHr > 1.2) {
    return 'OVER-SATURATED';
  }
  if (loamVwc < madThreshold) {
    return 'DRY STRESS';
  }
  return 'OPTIMAL';
}

export function resolveAutoValve(
  dripMode: DripMode,
  prevActive: boolean,
  loamVwc: number,
  matricKpa: number,
  drainageMmHr: number,
  profile: SoilHydraulicProfile,
  modelId: FarmModelId,
  autoMadPct = 50,
  prevPulsePhase: PhysicsSnapshot['pulsePhase'] = 'steady',
): boolean {
  if (dripMode === 'on') return true;
  if (dripMode === 'off') return false;

  const triggerVwc = computeAutoTriggerVwc(profile, autoMadPct, modelId);
  const wasCalling = prevActive || prevPulsePhase === 'pulse-soak';

  if (modelId === 'hydroponic-nft') {
    if (!wasCalling && loamVwc <= triggerVwc) return true;
    if (wasCalling && loamVwc >= 42.5) return false;
    return wasCalling;
  }

  if (!wasCalling && (matricKpa <= -28 || loamVwc <= triggerVwc)) {
    return true;
  }
  if (wasCalling && (loamVwc >= profile.fcPct - 0.3 || drainageMmHr > 0.45)) {
    return false;
  }
  return wasCalling;
}

export function resolvePulseIrrigation(
  baseWantWater: boolean,
  pulseEnabled: boolean,
  simHours: number,
): { irrigationActive: boolean; pulsePhase: PhysicsSnapshot['pulsePhase'] } {
  if (!baseWantWater) {
    return { irrigationActive: false, pulsePhase: 'steady' };
  }
  if (!pulseEnabled) {
    return { irrigationActive: true, pulsePhase: 'steady' };
  }
  const cycleMin = (((simHours * 60) % 30) + 30) % 30;
  if (cycleMin < 10) {
    return { irrigationActive: true, pulsePhase: 'pulse-on' };
  }
  return { irrigationActive: false, pulsePhase: 'pulse-soak' };
}

function estimateBiomass(modelId: FarmModelId, dat: number): number {
  const calendar = CULTIVATION_PLANS[modelId];
  const progress = Math.max(0, Math.min(1, dat / calendar.cycleDays));
  // Sigmoid harvest biomass accumulation starting after flowering onset (~35% cycle)
  const fruitFrac = Math.max(0, (progress - 0.3) / 0.7);
  return Number((calendar.targetYieldKgSqM * Math.pow(fruitFrac, 1.35)).toFixed(2));
}

export function createInitialPhysics(
  soilType: SoilTypeId,
  modelId: FarmModelId,
  dripMode: DripMode = 'on',
  initialDat?: number,
  initialState?: SimulationState,
): PhysicsSnapshot {
  const profile = SOIL_PROFILES[soilType];
  const isNft = modelId === 'hydroponic-nft';
  const startDat = initialDat ?? (isNft ? 18 : 28);
  const growth = evaluateCropGrowth(modelId, startDat);
  const stageEc = parseStageTargetEc(growth.stage.targetEc);

  const initialLoam = isNft ? 40.5 : Number((profile.fcPct - 2.2).toFixed(1));
  const initialTop = isNft
    ? 41.5
    : Number(Math.min(profile.satPct - 2, initialLoam + 1.8).toFixed(1));
  const initialSub = isNft
    ? 39.0
    : Number(Math.max(profile.pwpPct + 4, initialLoam - 4.5).toFixed(1));
  const matricKpa = isNft ? -4.5 : computeMatricPotentialKpa(initialLoam, profile);
  const irrigationActive = dripMode !== 'off';

  const effectiveState: SimulationState = initialState
    ? { ...initialState, soilType, modelId, dripMode }
    : {
        mode: 'polyhouse',
        flow: 2.4,
        depth: 30,
        soilType,
        dripMode,
        pulseIrrigation: false,
        autoMadPct: 50,
        fertigationMode: 'auto',
        targetEc: 1.8,
        climateMode: 'diurnal',
        seasonId: 'summer',
        weatherId: 'clear',
        climateProfileId: 'balanced',
        solarHourOffset: 9.5,
        autoClimate: true,
        ventOverride: false,
        shadeOverride: false,
        fanOverride: false,
        foggerOverride: false,
        growLightOverride: false,
        hafOverride: false,
        co2Override: false,
        isPlaying: true,
        simSpeed: 1,
        showSensors: true,
        showRoots: true,
        modelId,
      };
  const baseWantWater = dripMode !== 'off';
  const pulseRes = resolvePulseIrrigation(baseWantWater, effectiveState.pulseIrrigation, 0);
  const autoTriggerVwc = computeAutoTriggerVwc(profile, effectiveState.autoMadPct, modelId);
  const activeTargetEc = computeActiveFertigationEc(effectiveState, stageEc.mid);
  const climate = computePolyhouseClimate(effectiveState, growth.lai, pulseRes.irrigationActive, 0);
  const etMmHr = computeEtMmHr(effectiveState, growth.activeKc, climate.vpdKpa, climate.parUmol);
  const emittersApprox = isNft ? 5.0 : modelId === 'open-furrow' ? 2.8 : 3.6;
  const infiltrationMmHr = pulseRes.irrigationActive
    ? Number((effectiveState.flow * emittersApprox * (isNft ? 0.45 : 0.55)).toFixed(2))
    : 0;
  const topEc = Number(Math.max(0.65, stageEc.mid - 0.08).toFixed(2));
  const loamEc = stageEc.mid;
  const subEc = Number(Math.min(3.2, stageEc.mid + 0.14).toFixed(2));
  const stagePh = parseStageTargetPh(growth.stage.targetPh);
  const energy = computeEnergyAndCistern(climate.solarWm2, climate, pulseRes.irrigationActive, 0, 0);
  const rootOxygenPct = computeRootOxygenPct(initialLoam, profile, modelId, pulseRes.irrigationActive);
  const photosynthesisUmol = computePhotosynthesisUmol(
    modelId,
    climate.parUmol,
    climate.co2Ppm,
    climate.tempC,
    climate.vpdKpa,
    growth.lai,
    1.0,
  );
  const calciumStatus = classifyCalciumFlow(
    loamEc,
    stageEc.max,
    climate.vpdKpa,
    climate.rhPct,
    etMmHr,
  );
  const tBaseC = isNft ? 4.5 : 10.0;
  const avgDailyGdd = Math.max(4, Math.min(20, climate.tempC - tBaseC));
  const initialGdd = Number((startDat * avgDailyGdd).toFixed(1));
  const initDrain = isNft ? 0 : 0.06;

  return {
    simHours: 0,
    daysAfterTransplant: startDat,
    gddAccum: initialGdd,
    rainHarvestLiters: 0,
    cropStage: growth.stage.id,
    cropStageLabel: growth.stage.name,
    growthProgress: growth.growthProgress,
    activeKc: growth.activeKc,
    activeRootDepthCm: growth.activeRootDepthCm,
    lai: growth.lai,
    biomassKgSqM: estimateBiomass(modelId, startDat),
    climate,
    irrigationActive: pulseRes.irrigationActive,
    pulsePhase: pulseRes.pulsePhase,
    activeTargetEc,
    autoTriggerVwc,
    topsoilVwc: initialTop,
    loamVwc: initialLoam,
    subsoilVwc: initialSub,
    matricKpa,
    ecDsM: loamEc,
    topsoilEc: topEc,
    loamEc,
    subsoilEc: subEc,
    infiltrationMmHr,
    etMmHr,
    drainageMmHr: initDrain,
    appliedLiters: 0,
    leachedLiters: 0,
    leachedNitrateG: 0,
    efficiencyPct: isNft ? 99 : 98,
    solarKw: energy.solarKw,
    powerDrawKw: energy.powerDrawKw,
    cisternLevelPct: energy.cisternLevelPct,
    rootOxygenPct,
    rootPh: stagePh.mid,
    photosynthesisUmol,
    calciumStatus,
    healthState: classifySoilHealth(initialLoam, profile, initDrain, modelId),
    history: [
      {
        t: 0,
        top: initialTop,
        loam: initialLoam,
        sub: initialSub,
        infil: infiltrationMmHr,
        et: etMmHr,
        drain: initDrain,
        ec: loamEc,
        photo: photosynthesisUmol,
        par: climate.parUmol,
        dli: climate.dliMolSqM,
        nitrateG: 0,
      },
    ],
    climateHistory: [
      {
        t: 0,
        solarHour: climate.solarHour,
        tempC: climate.tempC,
        outsideTempC: climate.outsideTempC,
        rhPct: climate.rhPct,
        vpdKpa: climate.vpdKpa,
        parUmol: climate.parUmol,
      },
    ],
  };
}

export function rebasePhysicsForSoil(
  prev: PhysicsSnapshot,
  nextSoil: SoilTypeId,
  modelId: FarmModelId,
): PhysicsSnapshot {
  if (modelId === 'hydroponic-nft') return prev;
  const profile = SOIL_PROFILES[nextSoil];
  const clampVwc = (v: number) =>
    Number(Math.max(profile.pwpPct * 0.78, Math.min(profile.satPct, v)).toFixed(1));

  const top = clampVwc(prev.topsoilVwc);
  const loam = clampVwc(prev.loamVwc);
  const sub = clampVwc(prev.subsoilVwc);
  const matricKpa = computeMatricPotentialKpa(loam, profile);

  return {
    ...prev,
    topsoilVwc: top,
    loamVwc: loam,
    subsoilVwc: sub,
    matricKpa,
    autoTriggerVwc: computeAutoTriggerVwc(profile, 50, modelId),
    healthState: classifySoilHealth(loam, profile, prev.drainageMmHr, modelId),
    history: prev.history.map((pt) => ({
      ...pt,
      top: clampVwc(pt.top),
      loam: clampVwc(pt.loam),
      sub: clampVwc(pt.sub),
    })),
  };
}

function computeEtMmHr(
  state: SimulationState,
  activeKc: number,
  vpdKpa: number,
  parUmol: number,
): number {
  const radNorm = Math.min(1.15, parUmol / 1150);
  const exposureMultiplier =
    state.modelId === 'open-furrow' ? 1.18 : state.modelId === 'hydroponic-nft' ? 1.06 : 1.0;
  // FAO-56 Penman-Monteith radiation term + VPD aerodynamic term
  const baseEt0 = (0.14 + radNorm * 0.62) * exposureMultiplier;
  const vpdFactor = Math.max(0.68, Math.min(1.48, 0.7 + vpdKpa * 0.36));
  return Number((baseEt0 * activeKc * vpdFactor).toFixed(2));
}

export function syncInstantFluxes(
  prev: PhysicsSnapshot,
  state: SimulationState,
  emittersPerSqM: number,
): PhysicsSnapshot {
  const profile = SOIL_PROFILES[state.soilType];
  const isNft = state.modelId === 'hydroponic-nft';
  const baseWantWater = resolveAutoValve(
    state.dripMode,
    prev.irrigationActive,
    prev.loamVwc,
    prev.matricKpa,
    prev.drainageMmHr,
    profile,
    state.modelId,
    state.autoMadPct,
    prev.pulsePhase,
  );
  const pulseRes = resolvePulseIrrigation(baseWantWater, state.pulseIrrigation, prev.simHours);
  const irrigationActive = pulseRes.irrigationActive;
  const autoTriggerVwc = computeAutoTriggerVwc(profile, state.autoMadPct, state.modelId);
  const climate = computePolyhouseClimate(state, prev.lai, irrigationActive, prev.simHours);
  const infiltrationMmHr = irrigationActive
    ? Number((state.flow * emittersPerSqM * (isNft ? 0.45 : 0.55)).toFixed(2))
    : 0;
  const etMmHr = computeEtMmHr(state, prev.activeKc, climate.vpdKpa, climate.parUmol);
  const energy = computeEnergyAndCistern(
    climate.solarWm2,
    climate,
    irrigationActive,
    prev.appliedLiters,
    prev.rainHarvestLiters ?? 0,
  );
  const stagePh = parseStageTargetPh(
    (CULTIVATION_PLANS[state.modelId].stages.find((s) => s.id === prev.cropStage) ??
      CULTIVATION_PLANS[state.modelId].stages[0]).targetPh,
  );
  const stageEc = parseStageTargetEc(
    (CULTIVATION_PLANS[state.modelId].stages.find((s) => s.id === prev.cropStage) ??
      CULTIVATION_PLANS[state.modelId].stages[0]).targetEc,
  );
  const activeTargetEc = computeActiveFertigationEc(state, stageEc.mid);
  const rootOxygenPct = computeRootOxygenPct(prev.loamVwc, profile, state.modelId, irrigationActive);
  const photosynthesisUmol = computePhotosynthesisUmol(
    state.modelId,
    climate.parUmol,
    climate.co2Ppm,
    climate.tempC,
    climate.vpdKpa,
    prev.lai,
    prev.healthState === 'OPTIMAL' ? 1.0 : 0.65,
  );
  const calciumStatus = classifyCalciumFlow(
    prev.ecDsM,
    stageEc.max,
    climate.vpdKpa,
    climate.rhPct,
    etMmHr,
  );

  return {
    ...prev,
    climate,
    irrigationActive,
    pulsePhase: pulseRes.pulsePhase,
    activeTargetEc,
    autoTriggerVwc,
    infiltrationMmHr,
    etMmHr,
    solarKw: energy.solarKw,
    powerDrawKw: energy.powerDrawKw,
    cisternLevelPct: energy.cisternLevelPct,
    rootOxygenPct,
    rootPh: prev.rootPh ?? stagePh.mid,
    photosynthesisUmol,
    calciumStatus,
  };
}

export function setCropDay(
  prev: PhysicsSnapshot,
  state: SimulationState,
  targetDat: number,
  emittersPerSqM: number,
): PhysicsSnapshot {
  const calendar = CULTIVATION_PLANS[state.modelId];
  const clampedDat = Number(Math.max(0, Math.min(calendar.cycleDays, targetDat)).toFixed(1));
  const growth = evaluateCropGrowth(state.modelId, clampedDat);
  const climate = computePolyhouseClimate(
    state,
    growth.lai,
    prev.irrigationActive,
    prev.simHours,
  );
  const etMmHr = computeEtMmHr(state, growth.activeKc, climate.vpdKpa, climate.parUmol);
  const isNft = state.modelId === 'hydroponic-nft';
  const infiltrationMmHr = prev.irrigationActive
    ? Number((state.flow * emittersPerSqM * (isNft ? 0.45 : 0.55)).toFixed(2))
    : 0;

  const stageEc = parseStageTargetEc(growth.stage.targetEc);
  const stagePh = parseStageTargetPh(growth.stage.targetPh);
  const topEc = Number(Math.max(0.65, stageEc.mid - 0.08).toFixed(2));
  const loamEc = stageEc.mid;
  const subEc = Number(Math.min(3.2, stageEc.mid + 0.14).toFixed(2));
  const energy = computeEnergyAndCistern(
    climate.solarWm2,
    climate,
    prev.irrigationActive,
    prev.appliedLiters,
    prev.rainHarvestLiters ?? 0,
  );
  const tBaseC = isNft ? 4.5 : 10.0;
  const nominalDailyGdd = Math.max(4, Math.min(20, climate.tempC - tBaseC));
  const updatedGdd = Number((clampedDat * nominalDailyGdd).toFixed(1));
  const profile = SOIL_PROFILES[state.soilType];
  const rootOxygenPct = computeRootOxygenPct(
    prev.loamVwc,
    profile,
    state.modelId,
    prev.irrigationActive,
  );
  const photosynthesisUmol = computePhotosynthesisUmol(
    state.modelId,
    climate.parUmol,
    climate.co2Ppm,
    climate.tempC,
    climate.vpdKpa,
    growth.lai,
    prev.healthState === 'OPTIMAL' ? 1.0 : 0.65,
  );
  const calciumStatus = classifyCalciumFlow(
    loamEc,
    stageEc.max,
    climate.vpdKpa,
    climate.rhPct,
    etMmHr,
  );

  return {
    ...prev,
    daysAfterTransplant: clampedDat,
    gddAccum: updatedGdd,
    cropStage: growth.stage.id,
    cropStageLabel: growth.stage.name,
    growthProgress: growth.growthProgress,
    activeKc: growth.activeKc,
    activeRootDepthCm: growth.activeRootDepthCm,
    lai: growth.lai,
    biomassKgSqM: estimateBiomass(state.modelId, clampedDat),
    activeTargetEc: computeActiveFertigationEc(state, stageEc.mid),
    autoTriggerVwc: computeAutoTriggerVwc(profile, state.autoMadPct, state.modelId),
    ecDsM: loamEc,
    topsoilEc: topEc,
    loamEc,
    subsoilEc: subEc,
    climate,
    infiltrationMmHr,
    etMmHr,
    solarKw: energy.solarKw,
    powerDrawKw: energy.powerDrawKw,
    cisternLevelPct: energy.cisternLevelPct,
    rootOxygenPct,
    rootPh: stagePh.mid,
    photosynthesisUmol,
    calciumStatus,
  };
}

/**
 * Advances soil-water balance, crop phenology (DAT, Kc, LAI, root depth), and microclimate.
 */
export function stepSoilPhysics(
  prev: PhysicsSnapshot,
  state: SimulationState,
  realDtSeconds: number,
  emittersPerSqM: number,
): PhysicsSnapshot {
  if (!state.isPlaying || realDtSeconds <= 0) {
    return prev;
  }

  const profile = SOIL_PROFILES[state.soilType];
  const calendar = CULTIVATION_PLANS[state.modelId];
  const simHoursDelta = (realDtSeconds * state.simSpeed) / 30;
  const subSteps = 4;
  const dtHr = simHoursDelta / subSteps;

  const isNft = state.modelId === 'hydroponic-nft';
  const prevClimate = prev.climate;
  const tBaseC = isNft ? 4.5 : 10.0;
  const prevEffTemp = Math.max(tBaseC, Math.min(30, prevClimate.tempC));
  const dailyGddRate = prevEffTemp - tBaseC;
  const nominalDailyGdd = isNft ? 15.5 : 14.5;
  const thermalDevPace = Math.max(
    0.55,
    Math.min(1.4, 0.5 + (dailyGddRate / nominalDailyGdd) * 0.4 + (prevClimate.dliMolSqM / 20) * 0.14),
  );
  const gddGain = dailyGddRate * (simHoursDelta / 24);
  const nextGddAccum = Number(((prev.gddAccum ?? 0) + gddGain).toFixed(1));

  const nextDat = Math.min(
    calendar.cycleDays,
    prev.daysAfterTransplant + (simHoursDelta / 24) * thermalDevPace,
  );
  const growth = evaluateCropGrowth(state.modelId, nextDat);

  const stageEc = parseStageTargetEc(growth.stage.targetEc);
  const activeTargetEc = computeActiveFertigationEc(state, stageEc.mid);
  const autoTriggerVwc = computeAutoTriggerVwc(profile, state.autoMadPct, state.modelId);

  const baseWantWater = resolveAutoValve(
    state.dripMode,
    prev.irrigationActive,
    prev.loamVwc,
    prev.matricKpa,
    prev.drainageMmHr,
    profile,
    state.modelId,
    state.autoMadPct,
    prev.pulsePhase,
  );
  const nextHours = prev.simHours + simHoursDelta;
  const pulseRes = resolvePulseIrrigation(baseWantWater, state.pulseIrrigation, nextHours);
  const irrigationActive = pulseRes.irrigationActive;
  const climate = computePolyhouseClimate(
    state,
    growth.lai,
    irrigationActive,
    nextHours,
    prev.climate.tempC,
    simHoursDelta,
  );
  const etMmHr = computeEtMmHr(state, growth.activeKc, climate.vpdKpa, climate.parUmol);
  // Polyhouse 36 m2 roof channels rainfall (85% runoff recovery) into exterior tank
  const rainCatchL =
    state.modelId !== 'open-furrow' && climate.rainMmHr > 0
      ? climate.rainMmHr * 36 * 0.85 * simHoursDelta
      : 0;
  const nextRainHarvestL = Number(((prev.rainHarvestLiters ?? 0) + rainCatchL).toFixed(2));

  const bedAreaSqM = 10.8;
  const activeEmitters = 24;
  const totalFlowLitersHr = irrigationActive ? state.flow * activeEmitters : 0;

  const stagePh = parseStageTargetPh(growth.stage.targetPh);
  const vpdStressFactor =
    climate.vpdKpa > 1.45 ? 0.72 : climate.vpdKpa < 0.5 ? 0.85 : 1.0;

  if (isNft) {
    const supplyMmHr = irrigationActive ? state.flow * emittersPerSqM * 0.45 : 0;
    let film = prev.topsoilVwc;
    let rootMat = prev.loamVwc;
    let sump = prev.subsoilVwc;
    let ec = prev.ecDsM;
    let appliedL = prev.appliedLiters;

    for (let s = 0; s < subSteps; s++) {
      const targetRoot = irrigationActive ? 41.5 : 22.0;
      rootMat += (targetRoot - rootMat) * 0.14 * dtHr - (etMmHr / 140) * 100 * dtHr;
      rootMat = Math.max(18, Math.min(44, rootMat));
      film = Math.max(20, Math.min(45, rootMat + (irrigationActive ? 1.5 : -2.0)));
      sump = Math.max(22, Math.min(43, sump + ((supplyMmHr - etMmHr) / 300) * 100 * dtHr));
      const fertPull = irrigationActive ? (activeTargetEc - ec) * 0.24 : 0;
      ec = Math.max(0.45, Math.min(3.4, ec + (fertPull + etMmHr * 0.014) * dtHr));
      appliedL += (irrigationActive ? etMmHr * bedAreaSqM : 0) * dtHr;
    }

    const filmEc = Number(Math.max(0.4, ec - 0.04).toFixed(2));
    const rootEc = Number(ec.toFixed(2));
    const sumpEc = Number(Math.min(3.5, ec + 0.06).toFixed(2));

    const healthState = classifySoilHealth(rootMat, profile, 0, state.modelId);
    const rootOxygenPct = computeRootOxygenPct(rootMat, profile, state.modelId, irrigationActive);
    const oxygenPenalty = rootOxygenPct < 55 ? 0.65 : 1.0;
    const stressFactor = (healthState === 'OPTIMAL' ? 1 : 0.4) * vpdStressFactor * oxygenPenalty;
    const photosynthesisUmol = computePhotosynthesisUmol(
      state.modelId,
      climate.parUmol,
      climate.co2Ppm,
      climate.tempC,
      climate.vpdKpa,
      growth.lai,
      stressFactor,
    );
    const assimRatio = Math.max(0, photosynthesisUmol / 18);
    const biomassGain =
      (simHoursDelta / 24 / calendar.cycleDays) *
      calendar.targetYieldKgSqM *
      1.35 *
      assimRatio *
      (growth.growthProgress > 0.2 ? 1 : 0.25);

    const lastPt = prev.history[prev.history.length - 1];
    let history = prev.history;
    let climateHistory = prev.climateHistory;
    if (!lastPt || nextHours - lastPt.t >= 0.12) {
      history = [
        ...prev.history.slice(-47),
        {
          t: Number(nextHours.toFixed(2)),
          top: Number(film.toFixed(1)),
          loam: Number(rootMat.toFixed(1)),
          sub: Number(sump.toFixed(1)),
          infil: Number(supplyMmHr.toFixed(2)),
          et: etMmHr,
          drain: 0,
          ec: rootEc,
          photo: photosynthesisUmol,
          par: climate.parUmol,
          dli: climate.dliMolSqM,
          nitrateG: 0,
        },
      ];
      climateHistory = [
        ...prev.climateHistory.slice(-47),
        {
          t: Number(nextHours.toFixed(2)),
          solarHour: climate.solarHour,
          tempC: climate.tempC,
          outsideTempC: climate.outsideTempC,
          rhPct: climate.rhPct,
          vpdKpa: climate.vpdKpa,
          parUmol: climate.parUmol,
        },
      ];
    }

    const rootPh = Number(
      (
        (prev.rootPh ?? stagePh.mid) +
        ((stagePh.mid - (prev.rootPh ?? stagePh.mid)) * 0.2 + (rootEc - stageEc.mid) * 0.03) *
          simHoursDelta
      ).toFixed(2),
    );
    const calciumStatus = classifyCalciumFlow(
      rootEc,
      stageEc.max,
      climate.vpdKpa,
      climate.rhPct,
      etMmHr,
    );
    const nftEnergy = computeEnergyAndCistern(
      climate.solarWm2,
      climate,
      irrigationActive,
      appliedL,
      nextRainHarvestL,
    );

    return {
      simHours: nextHours,
      daysAfterTransplant: Number(nextDat.toFixed(2)),
      gddAccum: nextGddAccum,
      rainHarvestLiters: nextRainHarvestL,
      cropStage: growth.stage.id,
      cropStageLabel: growth.stage.name,
      growthProgress: growth.growthProgress,
      activeKc: growth.activeKc,
      activeRootDepthCm: growth.activeRootDepthCm,
      lai: growth.lai,
      biomassKgSqM: Number(
        Math.min(calendar.targetYieldKgSqM, prev.biomassKgSqM + biomassGain).toFixed(2),
      ),
      climate,
      irrigationActive,
      pulsePhase: pulseRes.pulsePhase,
      activeTargetEc,
      autoTriggerVwc,
      topsoilVwc: Number(film.toFixed(1)),
      loamVwc: Number(rootMat.toFixed(1)),
      subsoilVwc: Number(sump.toFixed(1)),
      matricKpa: Number((-3.5 - Math.max(0, 42 - rootMat) * 1.4).toFixed(1)),
      ecDsM: rootEc,
      topsoilEc: filmEc,
      loamEc: rootEc,
      subsoilEc: sumpEc,
      infiltrationMmHr: Number(supplyMmHr.toFixed(2)),
      etMmHr,
      drainageMmHr: 0,
      appliedLiters: Number(appliedL.toFixed(2)),
      leachedLiters: 0,
      leachedNitrateG: 0,
      efficiencyPct: 99,
      solarKw: nftEnergy.solarKw,
      powerDrawKw: nftEnergy.powerDrawKw,
      cisternLevelPct: nftEnergy.cisternLevelPct,
      rootOxygenPct,
      rootPh,
      photosynthesisUmol,
      calciumStatus,
      healthState,
      history,
      climateHistory,
    };
  }

  const openRainInfilMmHr = state.modelId === 'open-furrow' ? climate.rainMmHr * 0.35 : 0;
  const rawInfiltrationMmHr =
    (irrigationActive ? state.flow * emittersPerSqM * 0.55 : 0) + openRainInfilMmHr;
  const surfaceEvapMultiplier = state.modelId === 'open-furrow' ? 0.3 : 1.0;
  // Physical coupling of inspected soil slice depth (15-60 cm) to active rooting reservoir capacity
  const depthScale = Math.max(0.45, Math.min(1.0, state.depth / 45));

  let top = prev.topsoilVwc;
  let loam = prev.loamVwc;
  let sub = prev.subsoilVwc;
  let topEc = prev.topsoilEc ?? prev.ecDsM;
  let loamEc = prev.loamEc ?? prev.ecDsM;
  let subEc = prev.subsoilEc ?? prev.ecDsM;
  let appliedL = prev.appliedLiters;
  let leachedL = prev.leachedLiters;
  let leachedNitrateG = prev.leachedNitrateG;
  let lastDrainMmHr = prev.drainageMmHr;

  const dTop = Math.max(70, 150 * depthScale);
  const dLoam = Math.max(95, 200 * depthScale);
  const dSub = Math.max(120, 250 * depthScale);

  for (let s = 0; s < subSteps; s++) {
    const topEtFactor = Math.max(
      0,
      Math.min(1, (top - profile.pwpPct) / (profile.fcPct - profile.pwpPct)),
    );
    const topEt = etMmHr * 0.36 * surfaceEvapMultiplier * topEtFactor;

    // Mualem conductivity + van Genuchten capillary head gradient (including upward capillary wicking)
    const kTopLoam = computeMualemConductivityMmHr((top + loam) * 0.5, profile);
    const hTopKpa = computeMatricPotentialKpa(top, profile);
    const hLoamKpa = computeMatricPotentialKpa(loam, profile);
    const dhTopLoam = hTopKpa - hLoamKpa; // > 0 means topsoil wetter than loam -> downward capillary pull
    const gravTopLoam =
      kTopLoam * 0.72 +
      Math.max(0, top - profile.fcPct) * 0.22 * (profile.kSatCmHr / 1.6);
    const qTopToLoam = Math.max(-0.45, gravTopLoam + Math.min(2.2, Math.max(-0.45, dhTopLoam * 0.035)));

    const dTopMm = (rawInfiltrationMmHr - topEt - qTopToLoam) * dtHr;
    top = Math.max(profile.thetaR + 1.5, Math.min(profile.thetaS, top + (dTopMm / dTop) * 100));

    // Hypoxic root stress slows transpiration uptake when subsoil/root zone approaches saturation
    const loamAirPorosity = Math.max(0.5, profile.thetaS - loam);
    const o2UptakeFactor = Math.min(1.0, 0.55 + loamAirPorosity / 12);
    const loamEtFactor =
      Math.max(0, Math.min(1, (loam - profile.pwpPct) / (profile.fcPct - profile.pwpPct))) *
      o2UptakeFactor;
    const loamEt = etMmHr * 0.64 * loamEtFactor;

    const kLoamSub = computeMualemConductivityMmHr((loam + sub) * 0.5, profile);
    const hSubKpa = computeMatricPotentialKpa(sub, profile);
    const dhLoamSub = hLoamKpa - hSubKpa;
    const gravLoamSub =
      kLoamSub * 0.62 +
      Math.max(0, loam - profile.fcPct) * 0.2 * (profile.kSatCmHr / 1.6);
    const qLoamToSub = Math.max(-0.35, gravLoamSub + Math.min(1.8, Math.max(-0.35, dhLoamSub * 0.028)));

    const dLoamMm = (qTopToLoam - loamEt - qLoamToSub) * dtHr;
    loam = Math.max(profile.thetaR + 1.8, Math.min(profile.thetaS, loam + (dLoamMm / dLoam) * 100));

    const kSub = computeMualemConductivityMmHr(sub, profile);
    const subExcess = Math.max(
      0,
      (sub - profile.fcPct) / Math.max(1, profile.satPct - profile.fcPct),
    );
    const qDeepDrain = Math.max(0, kSub * 0.55 + profile.kSatCmHr * 2.2 * Math.pow(subExcess, 1.55));
    lastDrainMmHr = qDeepDrain;

    const dSubMm = (qLoamToSub - qDeepDrain) * dtHr;
    sub = Math.max(profile.thetaR + 2.0, Math.min(profile.thetaS, sub + (dSubMm / dSub) * 100));

    const stepAppliedL = totalFlowLitersHr * dtHr;
    const stepDrainL = qDeepDrain * bedAreaSqM * dtHr;
    appliedL += stepAppliedL;
    leachedL += stepDrainL;

    // 3-horizon advective salinity transport & evapoconcentration driven by Feed/Auto/Flush EC
    const fertigationEc = activeTargetEc;
    const ecMixRate = state.fertigationMode === 'flush' ? 24 : 32;
    const topIn = (rawInfiltrationMmHr / ecMixRate) * (fertigationEc - topEc) * dtHr;
    const topConc = (topEt / 52) * topEc * dtHr;
    const topOut = (Math.max(0, qTopToLoam) / 38) * Math.max(0, topEc - 0.35) * dtHr;
    topEc = Math.max(0.35, Math.min(3.5, topEc + topIn + topConc - topOut));

    const loamIn = (Math.max(0, qTopToLoam) / 42) * (topEc - loamEc) * dtHr;
    const loamConc = (loamEt / 65) * loamEc * dtHr;
    const loamOut = (Math.max(0, qLoamToSub) / 44) * Math.max(0, loamEc - 0.4) * dtHr;
    loamEc = Math.max(0.4, Math.min(3.6, loamEc + loamIn + loamConc - loamOut));

    const subIn = (Math.max(0, qLoamToSub) / 52) * (loamEc - subEc) * dtHr;
    const subOut = (qDeepDrain / 26) * Math.max(0, subEc - 0.45) * dtHr;
    subEc = Math.max(0.45, Math.min(3.9, subEc + subIn - subOut));

    leachedNitrateG += stepDrainL * (subEc * 0.42);
  }

  const matricKpa = computeMatricPotentialKpa(loam, profile);
  const efficiencyPct =
    appliedL > 0.05
      ? Math.max(25, Math.min(99, Math.round(((appliedL - leachedL) / appliedL) * 100)))
      : 98;

  const healthState = classifySoilHealth(loam, profile, lastDrainMmHr, state.modelId);
  const rootOxygenPct = computeRootOxygenPct(loam, profile, state.modelId, irrigationActive);
  const oxygenPenalty = rootOxygenPct < 55 ? 0.68 : 1.0;
  const stressFactor =
    (healthState === 'OPTIMAL' ? 1 : healthState === 'OVER-SATURATED' ? 0.65 : 0.35) *
    vpdStressFactor *
    oxygenPenalty;
  const photosynthesisUmol = computePhotosynthesisUmol(
    state.modelId,
    climate.parUmol,
    climate.co2Ppm,
    climate.tempC,
    climate.vpdKpa,
    growth.lai,
    stressFactor,
  );
  const assimRatio = Math.max(0, photosynthesisUmol / 20);
  const biomassGain =
    (simHoursDelta / 24 / calendar.cycleDays) *
    calendar.targetYieldKgSqM *
    1.38 *
    assimRatio *
    (growth.growthProgress > 0.2 ? 1 : 0.25);

  const lastPt = prev.history[prev.history.length - 1];
  let history = prev.history;
  let climateHistory = prev.climateHistory;
  if (!lastPt || nextHours - lastPt.t >= 0.12) {
    history = [
      ...prev.history.slice(-47),
      {
        t: Number(nextHours.toFixed(2)),
        top: Number(top.toFixed(1)),
        loam: Number(loam.toFixed(1)),
        sub: Number(sub.toFixed(1)),
        infil: Number(rawInfiltrationMmHr.toFixed(2)),
        et: etMmHr,
        drain: Number(lastDrainMmHr.toFixed(2)),
        ec: Number(loamEc.toFixed(2)),
        photo: photosynthesisUmol,
        par: climate.parUmol,
        dli: climate.dliMolSqM,
        nitrateG: Number(leachedNitrateG.toFixed(2)),
      },
    ];
    climateHistory = [
      ...prev.climateHistory.slice(-47),
      {
        t: Number(nextHours.toFixed(2)),
        solarHour: climate.solarHour,
        tempC: climate.tempC,
        outsideTempC: climate.outsideTempC,
        rhPct: climate.rhPct,
        vpdKpa: climate.vpdKpa,
        parUmol: climate.parUmol,
      },
    ];
  }

  const rootPh = Number(
    Math.max(
      5.2,
      Math.min(
        7.3,
        (prev.rootPh ?? stagePh.mid) +
          ((stagePh.mid - (prev.rootPh ?? stagePh.mid)) * 0.14 +
            (loamEc - stageEc.mid) * 0.025 +
            (lastDrainMmHr > 0.6 ? -0.02 : 0)) *
            simHoursDelta,
      ),
    ).toFixed(2),
  );
  const calciumStatus = classifyCalciumFlow(
    loamEc,
    stageEc.max,
    climate.vpdKpa,
    climate.rhPct,
    etMmHr,
  );

  const energy = computeEnergyAndCistern(
    climate.solarWm2,
    climate,
    irrigationActive,
    appliedL,
    nextRainHarvestL,
  );

  return {
    simHours: nextHours,
    daysAfterTransplant: Number(nextDat.toFixed(2)),
    gddAccum: nextGddAccum,
    rainHarvestLiters: nextRainHarvestL,
    cropStage: growth.stage.id,
    cropStageLabel: growth.stage.name,
    growthProgress: growth.growthProgress,
    activeKc: growth.activeKc,
    activeRootDepthCm: growth.activeRootDepthCm,
    lai: growth.lai,
    biomassKgSqM: Number(
      Math.min(calendar.targetYieldKgSqM, prev.biomassKgSqM + biomassGain).toFixed(2),
    ),
    climate,
    irrigationActive,
    pulsePhase: pulseRes.pulsePhase,
    activeTargetEc,
    autoTriggerVwc,
    topsoilVwc: Number(top.toFixed(1)),
    loamVwc: Number(loam.toFixed(1)),
    subsoilVwc: Number(sub.toFixed(1)),
    matricKpa,
    ecDsM: Number(loamEc.toFixed(2)),
    topsoilEc: Number(topEc.toFixed(2)),
    loamEc: Number(loamEc.toFixed(2)),
    subsoilEc: Number(subEc.toFixed(2)),
    infiltrationMmHr: Number(rawInfiltrationMmHr.toFixed(2)),
    etMmHr,
    drainageMmHr: Number(lastDrainMmHr.toFixed(2)),
    appliedLiters: Number(appliedL.toFixed(2)),
    leachedLiters: Number(leachedL.toFixed(2)),
    leachedNitrateG: Number(leachedNitrateG.toFixed(2)),
    efficiencyPct,
    solarKw: energy.solarKw,
    powerDrawKw: energy.powerDrawKw,
    cisternLevelPct: energy.cisternLevelPct,
    rootOxygenPct,
    rootPh,
    photosynthesisUmol,
    calciumStatus,
    healthState,
    history,
    climateHistory,
  };
}
