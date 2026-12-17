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
  computePolyhouseClimate,
  evaluateCropGrowth,
  parseStageTargetEc,
} from './cropCultivation';

export const SOIL_PROFILES: Record<SoilTypeId, SoilHydraulicProfile> = {
  'sandy-loam': {
    id: 'sandy-loam',
    name: 'Sandy Loam',
    pwpPct: 10,
    fcPct: 22,
    satPct: 43,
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
): { solarKw: number; powerDrawKw: number; cisternLevelPct: number } {
  // 18 m2 monocrystalline microgrid PV array @ 19.5% system efficiency
  const solarKw = Number(((solarWm2 * 18 * 0.195) / 1000).toFixed(2));
  const fanKw = climate.fansActive ? 0.75 : 0;
  const fogKw = climate.foggerActive ? 0.32 : 0;
  const ledKw = climate.growLightActive ? 1.1 : 0;
  const pumpKw = irrigationActive ? 0.24 : 0;
  const baseSensorsKw = 0.08;
  const powerDrawKw = Number((baseSensorsKw + fanKw + fogKw + ledKw + pumpKw).toFixed(2));
  // 2,500 L exterior rainwater catchment tank drawn by irrigation volume
  const cisternLevelPct = Number(
    Math.max(8, Math.min(100, 92 - (appliedLiters / 2500) * 100)).toFixed(1),
  );
  return { solarKw, powerDrawKw, cisternLevelPct };
}

export function computeMatricPotentialKpa(
  vwcPct: number,
  profile: SoilHydraulicProfile,
): number {
  const effectiveSat = Math.max(
    0.04,
    Math.min(1.0, (vwcPct - profile.pwpPct * 0.7) / (profile.satPct - profile.pwpPct * 0.7)),
  );
  const rawKpa = -5 * Math.pow(effectiveSat, -2.35);
  return Number(Math.max(-180, Math.min(-2, rawKpa)).toFixed(1));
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
): boolean {
  if (dripMode === 'on') return true;
  if (dripMode === 'off') return false;

  if (modelId === 'hydroponic-nft') {
    if (!prevActive && loamVwc <= 36) return true;
    if (prevActive && loamVwc >= 42.5) return false;
    return prevActive;
  }

  const madThreshold = profile.pwpPct + (profile.fcPct - profile.pwpPct) * 0.5;
  if (!prevActive && (matricKpa <= -28 || loamVwc <= madThreshold)) {
    return true;
  }
  if (prevActive && (loamVwc >= profile.fcPct - 0.3 || drainageMmHr > 0.45)) {
    return false;
  }
  return prevActive;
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
        climateMode: 'diurnal',
        seasonId: 'summer',
        solarHourOffset: 9.5,
        autoClimate: true,
        ventOverride: false,
        shadeOverride: false,
        fanOverride: false,
        foggerOverride: false,
        growLightOverride: false,
        isPlaying: true,
        simSpeed: 1,
        showSensors: true,
        showRoots: true,
        modelId,
      };
  const climate = computePolyhouseClimate(effectiveState, growth.lai, irrigationActive, 0);
  const etMmHr = computeEtMmHr(effectiveState, growth.activeKc, climate.vpdKpa, climate.parUmol);
  const emittersApprox = isNft ? 5.0 : modelId === 'open-furrow' ? 2.8 : 3.6;
  const infiltrationMmHr = irrigationActive
    ? Number((effectiveState.flow * emittersApprox * (isNft ? 0.45 : 0.55)).toFixed(2))
    : 0;
  const topEc = Number(Math.max(0.65, stageEc.mid - 0.08).toFixed(2));
  const loamEc = stageEc.mid;
  const subEc = Number(Math.min(3.2, stageEc.mid + 0.14).toFixed(2));
  const energy = computeEnergyAndCistern(climate.solarWm2, climate, irrigationActive, 0);

  return {
    simHours: 0,
    daysAfterTransplant: startDat,
    cropStage: growth.stage.id,
    cropStageLabel: growth.stage.name,
    growthProgress: growth.growthProgress,
    activeKc: growth.activeKc,
    activeRootDepthCm: growth.activeRootDepthCm,
    lai: growth.lai,
    biomassKgSqM: estimateBiomass(modelId, startDat),
    climate,
    irrigationActive,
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
    drainageMmHr: isNft ? 0 : 0.06,
    appliedLiters: 0,
    leachedLiters: 0,
    leachedNitrateG: 0,
    efficiencyPct: isNft ? 99 : 98,
    solarKw: energy.solarKw,
    powerDrawKw: energy.powerDrawKw,
    cisternLevelPct: energy.cisternLevelPct,
    healthState: classifySoilHealth(initialLoam, profile, 0.06, modelId),
    history: [{ t: 0, top: initialTop, loam: initialLoam, sub: initialSub }],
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
  const irrigationActive = resolveAutoValve(
    state.dripMode,
    prev.irrigationActive,
    prev.loamVwc,
    prev.matricKpa,
    prev.drainageMmHr,
    profile,
    state.modelId,
  );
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
  );
  return {
    ...prev,
    climate,
    irrigationActive,
    infiltrationMmHr,
    etMmHr,
    solarKw: energy.solarKw,
    powerDrawKw: energy.powerDrawKw,
    cisternLevelPct: energy.cisternLevelPct,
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
  const topEc = Number(Math.max(0.65, stageEc.mid - 0.08).toFixed(2));
  const loamEc = stageEc.mid;
  const subEc = Number(Math.min(3.2, stageEc.mid + 0.14).toFixed(2));
  const energy = computeEnergyAndCistern(
    climate.solarWm2,
    climate,
    prev.irrigationActive,
    prev.appliedLiters,
  );

  return {
    ...prev,
    daysAfterTransplant: clampedDat,
    cropStage: growth.stage.id,
    cropStageLabel: growth.stage.name,
    growthProgress: growth.growthProgress,
    activeKc: growth.activeKc,
    activeRootDepthCm: growth.activeRootDepthCm,
    lai: growth.lai,
    biomassKgSqM: estimateBiomass(state.modelId, clampedDat),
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

  const nextDat = Math.min(
    calendar.cycleDays,
    prev.daysAfterTransplant + simHoursDelta / 24,
  );
  const growth = evaluateCropGrowth(state.modelId, nextDat);

  const isNft = state.modelId === 'hydroponic-nft';
  const irrigationActive = resolveAutoValve(
    state.dripMode,
    prev.irrigationActive,
    prev.loamVwc,
    prev.matricKpa,
    prev.drainageMmHr,
    profile,
    state.modelId,
  );

  const nextHours = prev.simHours + simHoursDelta;
  const climate = computePolyhouseClimate(
    state,
    growth.lai,
    irrigationActive,
    nextHours,
    prev.climate.tempC,
    simHoursDelta,
  );
  const etMmHr = computeEtMmHr(state, growth.activeKc, climate.vpdKpa, climate.parUmol);

  const bedAreaSqM = 10.8;
  const activeEmitters = 24;
  const totalFlowLitersHr = irrigationActive ? state.flow * activeEmitters : 0;

  const stageEc = parseStageTargetEc(growth.stage.targetEc);
  const vpdStressFactor =
    climate.vpdKpa > 1.45 ? 0.72 : climate.vpdKpa < 0.5 ? 0.85 : 1.0;
  const parFactor = Math.min(1.12, 0.38 + climate.parUmol / 920);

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
      const fertPull = irrigationActive ? (stageEc.mid - ec) * 0.12 : 0;
      ec = Math.max(0.8, Math.min(2.8, ec + (fertPull + etMmHr * 0.014) * dtHr));
      appliedL += (irrigationActive ? etMmHr * bedAreaSqM : 0) * dtHr;
    }

    const filmEc = Number(Math.max(0.65, ec - 0.04).toFixed(2));
    const rootEc = Number(ec.toFixed(2));
    const sumpEc = Number(Math.min(3.0, ec + 0.06).toFixed(2));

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

    const healthState = classifySoilHealth(rootMat, profile, 0, state.modelId);
    const stressFactor = (healthState === 'OPTIMAL' ? 1 : 0.4) * vpdStressFactor * parFactor;
    const biomassGain =
      (simHoursDelta / 24 / calendar.cycleDays) *
      calendar.targetYieldKgSqM *
      1.45 *
      stressFactor *
      (growth.growthProgress > 0.25 ? 1 : 0.2);

    const nftEnergy = computeEnergyAndCistern(climate.solarWm2, climate, irrigationActive, appliedL);

    return {
      simHours: nextHours,
      daysAfterTransplant: Number(nextDat.toFixed(2)),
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
      healthState,
      history,
      climateHistory,
    };
  }

  const rawInfiltrationMmHr = irrigationActive ? state.flow * emittersPerSqM * 0.55 : 0;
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
  const kSatMmHr = profile.kSatCmHr * 10;

  for (let s = 0; s < subSteps; s++) {
    const topEtFactor = Math.max(
      0,
      Math.min(1, (top - profile.pwpPct) / (profile.fcPct - profile.pwpPct)),
    );
    const topEt = etMmHr * 0.36 * surfaceEvapMultiplier * topEtFactor;

    const topExcess = Math.max(
      0,
      (top - profile.fcPct) / Math.max(1, profile.satPct - profile.fcPct),
    );
    const qTopToLoam =
      kSatMmHr * 0.35 * Math.pow(topExcess, 1.8) + (top > loam ? (top - loam) * 0.08 : 0);

    const dTopMm = (rawInfiltrationMmHr - topEt - qTopToLoam) * dtHr;
    top = Math.max(profile.pwpPct * 0.78, Math.min(profile.satPct, top + (dTopMm / dTop) * 100));

    const loamEtFactor = Math.max(
      0,
      Math.min(1, (loam - profile.pwpPct) / (profile.fcPct - profile.pwpPct)),
    );
    const loamEt = etMmHr * 0.64 * loamEtFactor;

    const loamExcess = Math.max(
      0,
      (loam - profile.fcPct) / Math.max(1, profile.satPct - profile.fcPct),
    );
    const qLoamToSub =
      kSatMmHr * 0.28 * Math.pow(loamExcess, 1.8) +
      (loam > sub + 2 ? (loam - sub - 2) * 0.04 : 0);

    const dLoamMm = (qTopToLoam - loamEt - qLoamToSub) * dtHr;
    loam = Math.max(profile.pwpPct * 0.78, Math.min(profile.satPct, loam + (dLoamMm / dLoam) * 100));

    const subExcess = Math.max(
      0,
      (sub - profile.fcPct) / Math.max(1, profile.satPct - profile.fcPct),
    );
    const qDeepDrain = kSatMmHr * 0.25 * Math.pow(subExcess, 1.8);
    lastDrainMmHr = qDeepDrain;

    const dSubMm = (qLoamToSub - qDeepDrain) * dtHr;
    sub = Math.max(profile.pwpPct * 0.78, Math.min(profile.satPct, sub + (dSubMm / dSub) * 100));

    const stepAppliedL = totalFlowLitersHr * dtHr;
    const stepDrainL = qDeepDrain * bedAreaSqM * dtHr;
    appliedL += stepAppliedL;
    leachedL += stepDrainL;

    // 3-horizon advective salinity transport & evapoconcentration
    const fertigationEc = stageEc.mid;
    const topIn = (rawInfiltrationMmHr / 40) * (fertigationEc - topEc) * dtHr;
    const topConc = (topEt / 52) * topEc * dtHr;
    const topOut = (qTopToLoam / 42) * Math.max(0, topEc - 0.5) * dtHr;
    topEc = Math.max(0.55, Math.min(3.5, topEc + topIn + topConc - topOut));

    const loamIn = (qTopToLoam / 48) * (topEc - loamEc) * dtHr;
    const loamConc = (loamEt / 65) * loamEc * dtHr;
    const loamOut = (qLoamToSub / 48) * Math.max(0, loamEc - 0.6) * dtHr;
    loamEc = Math.max(0.6, Math.min(3.6, loamEc + loamIn + loamConc - loamOut));

    const subIn = (qLoamToSub / 58) * (loamEc - subEc) * dtHr;
    const subOut = (qDeepDrain / 26) * Math.max(0, subEc - 0.65) * dtHr;
    subEc = Math.max(0.65, Math.min(3.9, subEc + subIn - subOut));

    leachedNitrateG += stepDrainL * (subEc * 0.42);
  }

  const matricKpa = computeMatricPotentialKpa(loam, profile);
  const efficiencyPct =
    appliedL > 0.05
      ? Math.max(25, Math.min(99, Math.round(((appliedL - leachedL) / appliedL) * 100)))
      : 98;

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

  const healthState = classifySoilHealth(loam, profile, lastDrainMmHr, state.modelId);
  const stressFactor =
    (healthState === 'OPTIMAL' ? 1 : healthState === 'OVER-SATURATED' ? 0.65 : 0.35) *
    vpdStressFactor *
    parFactor;
  const biomassGain =
    (simHoursDelta / 24 / calendar.cycleDays) *
    calendar.targetYieldKgSqM *
    1.45 *
    stressFactor *
    (growth.growthProgress > 0.25 ? 1 : 0.2);

  const energy = computeEnergyAndCistern(climate.solarWm2, climate, irrigationActive, appliedL);

  return {
    simHours: nextHours,
    daysAfterTransplant: Number(nextDat.toFixed(2)),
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
    healthState,
    history,
    climateHistory,
  };
}
