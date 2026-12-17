import {
  ClimateProfileId,
  CropStageId,
  CultivationStagePlan,
  FarmModelId,
  PolyhouseClimateState,
  SimulationState,
  WeatherId,
} from '../types/classroom';

export interface CropCultivationCalendar {
  modelId: FarmModelId;
  cycleDays: number;
  maxRootDepthCm: number;
  maxLai: number;
  targetYieldKgSqM: number;
  stages: CultivationStagePlan[];
}

export const CULTIVATION_PLANS: Record<FarmModelId, CropCultivationCalendar> = {
  'polyhouse-drip': {
    modelId: 'polyhouse-drip',
    cycleDays: 95,
    maxRootDepthCm: 45,
    maxLai: 3.8,
    targetYieldKgSqM: 14.5,
    stages: [
      {
        id: 'seedling',
        name: 'Establishment',
        startDat: 0,
        endDat: 18,
        kc: 0.48,
        targetEc: '1.2–1.5 dS/m',
        targetPh: '6.0–6.3',
        npkRatio: '19:19:19 + Humic Starter',
        targetVpd: '0.6–0.9 kPa',
        irrigationSchedule: 'Light frequent pulses (1.6–2.0 L/hr) keeping topsoil moist.',
        canopyManagement: 'Transplant 22-day coco-plug seedlings at 45×45 cm raised-bed spacing.',
        ipmProtocol: 'Yellow sticky traps (10/100m²), Trichoderma root drench at Day 3.',
      },
      {
        id: 'vegetative',
        name: 'Vegetative & Trellis',
        startDat: 18,
        endDat: 35,
        kc: 0.82,
        targetEc: '1.6–1.9 dS/m',
        targetPh: '5.8–6.2',
        npkRatio: '20:10:10 + MgSO4',
        targetVpd: '0.8–1.1 kPa',
        irrigationSchedule: 'Auto pulse at -25 kPa; root depth expands from 18 to 32 cm.',
        canopyManagement: 'Train main stem onto vertical polypropylene trellis twine; pinch side suckers weekly.',
        ipmProtocol: 'Neem oil 1500 ppm preventive spray; monitor whitefly & leaf miner.',
      },
      {
        id: 'flowering',
        name: 'Flowering & Set',
        startDat: 35,
        endDat: 55,
        kc: 1.08,
        targetEc: '1.9–2.2 dS/m',
        targetPh: '5.8–6.2',
        npkRatio: '13:0:45 + Ca(NO3)2 + Boron',
        targetVpd: '0.9–1.2 kPa',
        irrigationSchedule: 'Maintain -15 to -28 kPa; avoid moisture shock to prevent blossom drop.',
        canopyManagement: 'Morning air circulation / truss vibration for 95%+ flower pollination.',
        ipmProtocol: 'Install pheromone traps for Tuta absoluta; scout flower trusses twice weekly.',
      },
      {
        id: 'fruiting',
        name: 'Fruit Bulking',
        startDat: 55,
        endDat: 78,
        kc: 1.15,
        targetEc: '2.1–2.5 dS/m',
        targetPh: '5.8–6.2',
        npkRatio: '0:0:50 + Calcium Nitrate',
        targetVpd: '0.9–1.3 kPa',
        irrigationSchedule: 'Peak water demand; pulse up to Field Capacity without leaching.',
        canopyManagement: 'De-leaf lower senescent leaves below ripening truss for airflow & light.',
        ipmProtocol: 'Maintain 40-mesh insect screen closed; use Trichogramma bio-control cards.',
      },
      {
        id: 'harvest',
        name: 'Ripening & Harvest',
        startDat: 78,
        endDat: 95,
        kc: 0.88,
        targetEc: '2.3–2.6 dS/m',
        targetPh: '6.0–6.3',
        npkRatio: 'Potassium Sulfate Finish',
        targetVpd: '1.0–1.3 kPa',
        irrigationSchedule: 'Controlled moderate deficit (-25 to -32 kPa) boosts fruit Brix & firmness.',
        canopyManagement: 'Pick clusters at breaker-to-pink maturity every 3 days; top apical shoot.',
        ipmProtocol: 'Zero-residue biocontrol only (Bacillus subtilis) during harvest window.',
      },
    ],
  },
  'hydroponic-nft': {
    modelId: 'hydroponic-nft',
    cycleDays: 42,
    maxRootDepthCm: 14,
    maxLai: 3.1,
    targetYieldKgSqM: 6.8,
    stages: [
      {
        id: 'seedling',
        name: 'Nursery Plug',
        startDat: 0,
        endDat: 10,
        kc: 0.55,
        targetEc: '0.9–1.2 dS/m',
        targetPh: '5.6–5.9',
        npkRatio: 'Half-Strength Hydro A+B',
        targetVpd: '0.6–0.8 kPa',
        irrigationSchedule: 'Gentle continuous film (1.5 L/min per gully) wetting rockwool/oasis cubes.',
        canopyManagement: 'Seat 14-day lettuce seedlings in net-cups with 20 cm staggered spacing.',
        ipmProtocol: 'Sanitize troughs with H2O2 prior to loading; maintain UV-filtered sump.',
      },
      {
        id: 'vegetative',
        name: 'Rosette Expansion',
        startDat: 10,
        endDat: 22,
        kc: 0.85,
        targetEc: '1.4–1.7 dS/m',
        targetPh: '5.6–6.0',
        npkRatio: 'Full Vegetative Hydro A+B (NO3-N rich)',
        targetVpd: '0.7–1.0 kPa',
        irrigationSchedule: 'Continuous 1:40 slope film ensuring dissolved oxygen > 6.5 mg/L.',
        canopyManagement: 'Monitor root mat color (bright white fibrous roots); avoid trough light leaks.',
        ipmProtocol: 'Deploy blue/yellow sticky cards near intake vents for thrips/aphids.',
      },
      {
        id: 'flowering',
        name: 'Heart Formation',
        startDat: 22,
        endDat: 31,
        kc: 0.98,
        targetEc: '1.6–1.9 dS/m',
        targetPh: '5.7–6.0',
        npkRatio: 'Balanced Ca-Mg + Chelated Fe',
        targetVpd: '0.8–1.0 kPa',
        irrigationSchedule: 'Activate cooling foggers & fans if midday temp exceeds 26°C to stop tipburn.',
        canopyManagement: 'Ensure boundary-layer airflow over inner heart leaves for Calcium transport.',
        ipmProtocol: 'Keep EC stable; dump & refresh sump solution every 14 days.',
      },
      {
        id: 'fruiting',
        name: 'Head Bulking',
        startDat: 31,
        endDat: 37,
        kc: 1.0,
        targetEc: '1.7–2.0 dS/m',
        targetPh: '5.7–6.0',
        npkRatio: 'Hydro Finish + Potassium Silicate',
        targetVpd: '0.8–1.1 kPa',
        irrigationSchedule: 'Keep sump temperature < 22°C; maintain continuous recirculation.',
        canopyManagement: 'Inspect outer wrapper leaves for crisp turgor and zero bolting.',
        ipmProtocol: 'Beneficial Beauveria bassiana mist if humidity stays high.',
      },
      {
        id: 'harvest',
        name: 'Crisp Harvest',
        startDat: 37,
        endDat: 42,
        kc: 0.92,
        targetEc: '1.2–1.4 dS/m',
        targetPh: '5.8–6.0',
        npkRatio: 'Low-Nitrate Flush (24–48h)',
        targetVpd: '0.8–1.0 kPa',
        irrigationSchedule: 'Lower EC 48h pre-harvest to reduce leaf nitrate and maximize sweetness.',
        canopyManagement: 'Harvest whole 240–280 g heads early morning with roots intact or trimmed.',
        ipmProtocol: 'Clean gullies immediately after harvest before next batch.',
      },
    ],
  },
  'open-furrow': {
    modelId: 'open-furrow',
    cycleDays: 105,
    maxRootDepthCm: 50,
    maxLai: 3.4,
    targetYieldKgSqM: 11.2,
    stages: [
      {
        id: 'seedling',
        name: 'Mulch Transplant',
        startDat: 0,
        endDat: 20,
        kc: 0.45,
        targetEc: '1.3–1.6 dS/m',
        targetPh: '6.0–6.5',
        npkRatio: '19:19:19 + Phosphorus Root Dip',
        targetVpd: '0.7–1.0 kPa',
        irrigationSchedule: 'Short pulses to form lateral capillary bulb under silver-black mulch.',
        canopyManagement: 'Transplant at 45×40 cm zig-zag spacing through 30-micron mulch holes.',
        ipmProtocol: 'Silver mulch surface repels thrips & aphids; drench base with Trichoderma.',
      },
      {
        id: 'vegetative',
        name: 'Branching & V-Frame',
        startDat: 20,
        endDat: 40,
        kc: 0.78,
        targetEc: '1.6–2.0 dS/m',
        targetPh: '6.0–6.4',
        npkRatio: '19:19:19 + Micronutrient Mix',
        targetVpd: '0.8–1.2 kPa',
        irrigationSchedule: 'Soil-moisture Auto pulsing keeps clay-loam aerated without waterlogging.',
        canopyManagement: 'Remove early crown buds ("king flowers") at primary fork to build strong frame.',
        ipmProtocol: 'Spray botanical neem + spinosad rotation if thrips curl young apical leaves.',
      },
      {
        id: 'flowering',
        name: 'Bloom & Pollination',
        startDat: 40,
        endDat: 62,
        kc: 1.0,
        targetEc: '1.9–2.2 dS/m',
        targetPh: '6.0–6.4',
        npkRatio: '12:61:0 + Ca(NO3)2 + Boron',
        targetVpd: '0.9–1.2 kPa',
        irrigationSchedule: 'Even clay-loam capillary moisture prevents blossom-end rot on setting pods.',
        canopyManagement: 'Train 2–3 main stems along horizontal support stakes.',
        ipmProtocol: 'Scout undersides of leaves for broad mites; release predatory mites if needed.',
      },
      {
        id: 'fruiting',
        name: 'Pod Expansion',
        startDat: 62,
        endDat: 86,
        kc: 1.05,
        targetEc: '2.0–2.4 dS/m',
        targetPh: '6.0–6.4',
        npkRatio: '13:0:45 + Mg + Ca',
        targetVpd: '0.9–1.3 kPa',
        irrigationSchedule: 'Mulch cuts evaporation by 70%; deeper 35–45 cm pulsing matches taproot.',
        canopyManagement: 'Support heavy fruit-laden branches; thin shaded interior shoots.',
        ipmProtocol: 'Spore traps / sticky cards for fruit borer moths.',
      },
      {
        id: 'harvest',
        name: 'Color Break & Pick',
        startDat: 86,
        endDat: 105,
        kc: 0.85,
        targetEc: '2.0–2.3 dS/m',
        targetPh: '6.0–6.4',
        npkRatio: '0:0:50 + Calcium Finish',
        targetVpd: '1.0–1.3 kPa',
        irrigationSchedule: 'Maintain steady Field Capacity to keep pepper walls glossy and crack-free.',
        canopyManagement: 'Harvest full-sized glossy green or red/amber bell peppers weekly.',
        ipmProtocol: 'Harvest clean pods promptly; remove overripe culls from ridges.',
      },
    ],
  },
};

export function evaluateCropGrowth(modelId: FarmModelId, daysAfterTransplant: number): {
  stage: CultivationStagePlan;
  growthProgress: number;
  activeKc: number;
  activeRootDepthCm: number;
  lai: number;
} {
  const calendar = CULTIVATION_PLANS[modelId];
  const dat = Math.max(0, Math.min(calendar.cycleDays, daysAfterTransplant));
  const stage =
    calendar.stages.find((s) => dat >= s.startDat && dat <= s.endDat) ??
    calendar.stages[calendar.stages.length - 1];

  const growthProgress = Math.max(0.05, Math.min(1, dat / calendar.cycleDays));
  // Smooth FAO-56 interpolation across current stage
  const stageSpan = Math.max(1, stage.endDat - stage.startDat);
  const stageFrac = Math.max(0, Math.min(1, (dat - stage.startDat) / stageSpan));
  const idx = calendar.stages.indexOf(stage);
  const nextStage = calendar.stages[Math.min(calendar.stages.length - 1, idx + 1)];
  const activeKc = Number((stage.kc + (nextStage.kc - stage.kc) * stageFrac * 0.6).toFixed(2));

  // Root depth expands rapidly during seedling->flowering, plateaus by fruiting
  const rootCurve = Math.min(1, Math.pow(dat / (calendar.cycleDays * 0.62), 0.72));
  const activeRootDepthCm = Number(
    (8 + (calendar.maxRootDepthCm - 8) * rootCurve).toFixed(1),
  );

  // Leaf Area Index rises sigmoidally with vegetative growth
  const laiCurve = Math.min(1, Math.pow(dat / (calendar.cycleDays * 0.68), 0.85));
  const lai = Number((0.25 + (calendar.maxLai - 0.25) * laiCurve).toFixed(2));

  return { stage, growthProgress, activeKc, activeRootDepthCm, lai };
}

export function parseStageTargetEc(targetEc: string): {
  min: number;
  max: number;
  mid: number;
} {
  const matches = targetEc.match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return { min: 1.4, max: 2.0, mid: 1.7 };
  const min = Number(matches[0]);
  const max = matches.length > 1 ? Number(matches[1]) : min;
  return {
    min,
    max,
    mid: Number(((min + max) / 2).toFixed(2)),
  };
}

export function classifyVpdStatus(vpdKpa: number): {
  label: 'Optimal' | 'High VPD' | 'Humid Risk';
  tone: 'optimal' | 'warn' | 'humid';
} {
  if (vpdKpa > 1.45) return { label: 'High VPD', tone: 'warn' };
  if (vpdKpa < 0.5) return { label: 'Humid Risk', tone: 'humid' };
  return { label: 'Optimal', tone: 'optimal' };
}

export function formatSolarClock(solarHour: number): string {
  const wrapped = ((solarHour % 24) + 24) % 24;
  const hh = Math.floor(wrapped);
  const mm = Math.floor((wrapped - hh) * 60);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}

function saturationVaporPressureKpa(tempC: number): number {
  return 0.6108 * Math.exp((17.27 * tempC) / (tempC + 237.3));
}

function dewPointFromVaporPressure(eaKpa: number): number {
  const safeEa = Math.max(0.25, eaKpa);
  const ln = Math.log(safeEa / 0.6108);
  return Number(((237.3 * ln) / (17.27 - ln)).toFixed(1));
}

const SEASON_PARAMS = {
  spring: { declinationDeg: 0, baseTempC: 23.8, ampTempC: 6.4, ambientDewC: 15.2, peakIrradiance: 760 },
  summer: { declinationDeg: 21.5, baseTempC: 27.5, ampTempC: 7.2, ambientDewC: 18.0, peakIrradiance: 850 },
  winter: { declinationDeg: -21.5, baseTempC: 18.6, ampTempC: 6.0, ambientDewC: 10.8, peakIrradiance: 620 },
} as const;

export const WEATHER_PARAMS: Record<
  WeatherId,
  {
    label: string;
    sunMult: number;
    outTempDelta: number;
    rhDelta: number;
    windMs: number;
    rainMmHr: number;
    cloudCoverPct: number;
  }
> = {
  clear: {
    label: 'Clear',
    sunMult: 1.0,
    outTempDelta: 0,
    rhDelta: 0,
    windMs: 2.2,
    rainMmHr: 0,
    cloudCoverPct: 14,
  },
  cloudy: {
    label: 'Cloudy',
    sunMult: 0.54,
    outTempDelta: -1.8,
    rhDelta: 12,
    windMs: 3.6,
    rainMmHr: 0,
    cloudCoverPct: 78,
  },
  rain: {
    label: 'Rain',
    sunMult: 0.28,
    outTempDelta: -4.0,
    rhDelta: 30,
    windMs: 5.8,
    rainMmHr: 18.5,
    cloudCoverPct: 96,
  },
  'hot-wind': {
    label: 'Hot Wind',
    sunMult: 1.06,
    outTempDelta: 4.6,
    rhDelta: -18,
    windMs: 7.8,
    rainMmHr: 0,
    cloudCoverPct: 10,
  },
};

export const CLIMATE_PROFILES: Record<
  ClimateProfileId,
  {
    label: string;
    ventTempC: number;
    ventRhPct: number;
    shadeWm2: number;
    fanTempC: number;
    fanWm2: number;
    fogTempC: number;
    fogRhPct: number;
    ledParMin: number;
    hafRhPct: number;
    nightBlanketBelowC: number;
    targetDliRange: readonly [number, number];
  }
> = {
  balanced: {
    label: 'Balanced',
    ventTempC: 24.5,
    ventRhPct: 84,
    shadeWm2: 500,
    fanTempC: 27.2,
    fanWm2: 460,
    fogTempC: 28.5,
    fogRhPct: 68,
    ledParMin: 240,
    hafRhPct: 70,
    nightBlanketBelowC: 17.5,
    targetDliRange: [18, 26],
  },
  propagation: {
    label: 'Propagate',
    ventTempC: 27.5,
    ventRhPct: 91,
    shadeWm2: 380,
    fanTempC: 29.2,
    fanWm2: 540,
    fogTempC: 25.0,
    fogRhPct: 78,
    ledParMin: 260,
    hafRhPct: 64,
    nightBlanketBelowC: 19.5,
    targetDliRange: [12, 18],
  },
  'cool-dry': {
    label: 'Cool-Dry',
    ventTempC: 22.8,
    ventRhPct: 75,
    shadeWm2: 600,
    fanTempC: 25.4,
    fanWm2: 410,
    fogTempC: 30.8,
    fogRhPct: 54,
    ledParMin: 210,
    hafRhPct: 60,
    nightBlanketBelowC: 15.5,
    targetDliRange: [20, 30],
  },
};

export function computePolyhouseClimate(
  state: SimulationState,
  lai: number,
  irrigationActive: boolean,
  simHours = 0,
  prevTempC?: number,
  dtHr?: number,
): PolyhouseClimateState {
  const rawHour =
    state.climateMode === 'midday'
      ? 13.0
      : state.climateMode === 'night'
        ? 22.5
        : state.solarHourOffset + simHours;
  const solarHour = Number((((rawHour % 24) + 24) % 24).toFixed(2));

  const season = SEASON_PARAMS[state.seasonId ?? 'summer'];
  const weather = WEATHER_PARAMS[state.weatherId ?? 'clear'];
  const profile = CLIMATE_PROFILES[state.climateProfileId ?? 'balanced'];
  const latRad = (22.5 * Math.PI) / 180; // Agricultural subtropical belt (~22.5°N)
  const decRad = (season.declinationDeg * Math.PI) / 180;

  const evalSolarAt = (hr: number) => {
    const ha = ((hr - 12) * 15 * Math.PI) / 180;
    const sinE = Math.max(
      -1,
      Math.min(
        1,
        Math.sin(latRad) * Math.sin(decRad) +
          Math.cos(latRad) * Math.cos(decRad) * Math.cos(ha),
      ),
    );
    const elevDeg = (Math.asin(sinE) * 180) / Math.PI;
    const dFac = Math.max(0, sinE);
    const baseWm2 = season.peakIrradiance * Math.pow(dFac, 1.08);
    return { elevDeg, baseWm2 };
  };

  const nowSolar = evalSolarAt(solarHour);
  const solarElevationDeg = Number(nowSolar.elevDeg.toFixed(1));
  // Subtle passing cloud undulation when cloudy or rainy
  const cloudRipple =
    state.weatherId === 'cloudy'
      ? 0.88 + Math.sin(simHours * 2.1 + solarHour * 1.3) * 0.12
      : state.weatherId === 'rain'
        ? 0.92 + Math.cos(simHours * 2.7) * 0.08
        : 1.0;
  const solarWm2 = Math.round(nowSolar.baseWm2 * weather.sunMult * cloudRipple);
  const outsidePar = Math.round(solarWm2 * 1.94);

  // Outdoor air temperature lags peak solar radiation (~14:30 peak, ~02:30 trough)
  const thermalWave = Math.cos(((solarHour - 14.5) / 12) * Math.PI);
  const outsideTempC = Number(
    (season.baseTempC + weather.outTempDelta + season.ampTempC * thermalWave).toFixed(1),
  );
  const esOut = saturationVaporPressureKpa(outsideTempC);
  const eaOutBase = saturationVaporPressureKpa(season.ambientDewC);
  const baseRhOut = (eaOutBase / esOut) * 100;
  const outsideRhPct = Math.round(Math.max(20, Math.min(96, baseRhOut + weather.rhDelta)));
  const eaOut = (esOut * outsideRhPct) / 100;

  // Dynamic wind gust variation around weather preset speed
  const windMs = Number(
    Math.max(0.4, weather.windMs + Math.sin(simHours * 3.4 + solarHour) * 0.55).toFixed(1),
  );
  const rainMmHr = weather.rainMmHr;
  const cloudCoverPct = Math.round(
    Math.max(5, Math.min(100, weather.cloudCoverPct + Math.sin(simHours * 1.7) * 5)),
  );

  const isOpenField = state.modelId === 'open-furrow';
  const isNightScreenWindow = solarElevationDeg <= 2.0;

  // Automatic setpoints driven by selected commercial ClimateProfileId or manual actuator overrides
  const shadeActive = isOpenField
    ? false
    : state.autoClimate
      ? solarWm2 > profile.shadeWm2 ||
        (isNightScreenWindow && outsideTempC < profile.nightBlanketBelowC)
      : Boolean(state.shadeOverride);

  // Shade screen closed during night cold acts as an Aluminet energy thermal curtain
  const thermalBlanketActive = !isOpenField && shadeActive && isNightScreenWindow;

  const ventOpen = isOpenField
    ? true
    : state.autoClimate
      ? rainMmHr > 0
        ? outsideTempC > profile.ventTempC + 2.5
        : outsideTempC > profile.ventTempC ||
          solarWm2 > profile.shadeWm2 * 0.62 ||
          outsideRhPct > profile.ventRhPct
      : Boolean(state.ventOverride);

  const fansActive = isOpenField
    ? false
    : state.autoClimate
      ? outsideTempC > profile.fanTempC || solarWm2 > profile.fanWm2
      : Boolean(state.fanOverride);

  const foggerActive = isOpenField
    ? false
    : state.autoClimate
      ? outsideTempC > profile.fogTempC && outsideRhPct < profile.fogRhPct && lai > 0.6
      : Boolean(state.foggerOverride);

  const growLightActive = isOpenField
    ? false
    : state.autoClimate
      ? outsidePar < profile.ledParMin && solarHour >= 5.5 && solarHour <= 21.5
      : Boolean(state.growLightOverride);

  const hafActive = isOpenField
    ? false
    : state.autoClimate
      ? !fansActive && (outsideRhPct > profile.hafRhPct || solarWm2 > 140 || thermalBlanketActive)
      : Boolean(state.hafOverride);

  // Commercial CO2 enrichment runs during photosynthetic daylight only when exhaust/vents are shut
  const co2DosingActive = isOpenField
    ? false
    : state.autoClimate
      ? !ventOpen && !fansActive && solarHour >= 6.5 && solarHour <= 17.5 && lai > 0.5
      : Boolean(state.co2Override);

  // Canopy-level Photosynthetically Active Radiation (PAR)
  const glazingTrans = isOpenField ? 1.0 : 0.84;
  const shadeTrans = shadeActive && !thermalBlanketActive ? 0.5 : 1.0;
  const growLightPar = growLightActive ? 185 : 0;
  const parUmol = Math.round(outsidePar * glazingTrans * shadeTrans + growLightPar);

  // Integrate Daily Light Integral (mol m-2 d-1) from 05:00 up to current solarHour
  let dliMolSqM = 0;
  const startHr = 5.0;
  const endHr = Math.max(startHr, solarHour);
  const stepHr = 0.5;
  for (let h = startHr; h < endHr; h += stepHr) {
    const sampleSolar = evalSolarAt(Math.min(24, h + stepHr * 0.5));
    const sOutPar = sampleSolar.baseWm2 * weather.sunMult * 1.94;
    const sShade =
      !isOpenField &&
      (state.autoClimate ? sampleSolar.baseWm2 * weather.sunMult > profile.shadeWm2 : Boolean(state.shadeOverride))
        ? 0.5
        : 1.0;
    const sLed =
      !isOpenField &&
      (state.autoClimate
        ? sOutPar < profile.ledParMin && h >= 5.5 && h <= 21.5
        : Boolean(state.growLightOverride))
        ? 185
        : 0;
    const stepPar = sOutPar * glazingTrans * sShade + sLed;
    dliMolSqM += stepPar * 0.0036 * stepHr;
  }
  dliMolSqM = Number(dliMolSqM.toFixed(1));

  // Equilibrium greenhouse thermal balance + first-order structural thermal inertia ODE (dT/dt)
  let eqTempC = outsideTempC;
  if (!isOpenField) {
    const solarHeatGain = (solarWm2 / 820) * (shadeActive && !thermalBlanketActive ? 2.4 : 6.4);
    const roofInsulationGain = thermalBlanketActive ? 2.95 : 1.05;
    const ledHeatGain = growLightActive ? 0.55 : 0;
    eqTempC += roofInsulationGain + solarHeatGain + ledHeatGain;

    if (ventOpen) eqTempC -= 1.35 + (solarWm2 / 820) * 1.15;
    if (fansActive) eqTempC -= 1.55 + (solarWm2 / 820) * 1.25;
    if (foggerActive) {
      const preFogEs = saturationVaporPressureKpa(eqTempC);
      const preFogRh = Math.min(95, (eaOut / preFogEs) * 100);
      const dryHeadroom = Math.max(0.12, (100 - preFogRh) / 62);
      eqTempC -= (1.1 + (solarWm2 / 820) * 2.6) * dryHeadroom;
    }

    // Wind convective cooling across the polyfilm cladding
    eqTempC -= Math.max(0, windMs - 2.2) * (ventOpen ? 0.24 : 0.12);

    // Wet-bulb lower bound prevents unphysical cooling below evaporative equilibrium
    const approxWetBulbC = outsideTempC - (100 - outsideRhPct) * 0.135;
    eqTempC = Math.max(approxWetBulbC + 0.9, eqTempC);
  }

  let tempC = eqTempC;
  if (typeof prevTempC === 'number' && typeof dtHr === 'number' && dtHr > 0) {
    const tauHr = isOpenField ? 0.25 : fansActive ? 0.42 : ventOpen ? 0.65 : 1.15;
    const relax = 1 - Math.exp(-dtHr / tauHr);
    tempC = prevTempC + (eqTempC - prevTempC) * relax;
  }

  // Pad-to-fan axial microclimate gradient: HAF fans homogenize the temperature pocket
  const padCoolingDelta = isOpenField
    ? 0
    : fansActive
      ? 1.5 + Math.max(0, (100 - outsideRhPct) * 0.025)
      : !ventOpen
        ? 0.5 + (solarWm2 / 850) * 0.9
        : 0.35;
  const hafMixingFactor = hafActive ? 0.42 : 1.0;
  const halfSpan = padCoolingDelta * 0.5 * hafMixingFactor;
  const padSideTempC = Number((tempC - halfSpan).toFixed(1));
  const fanSideTempC = Number((tempC + halfSpan).toFixed(1));

  // Indoor water vapor pressure balance (outside vapor + transpiration + irrigation + foggers + HAF/vent mix)
  let eaIn = eaOut + lai * 0.065;
  if (irrigationActive) eaIn += 0.055;
  if (!isOpenField && foggerActive) {
    eaIn += 0.34 + (solarWm2 / 820) * 0.18;
  }
  if (!isOpenField && fansActive && !foggerActive) {
    eaIn -= (eaIn - eaOut) * 0.45;
  }
  if (!isOpenField && ventOpen) {
    eaIn -= (eaIn - eaOut) * (0.28 + Math.min(0.25, windMs * 0.03));
  }
  if (!isOpenField && hafActive && !foggerActive) {
    eaIn -= (eaIn - eaOut) * 0.08;
  }

  const esIn = saturationVaporPressureKpa(tempC);
  const clampedEa = Math.min(esIn * 0.94, Math.max(esIn * 0.25, eaIn));
  const rhPct = Math.round((clampedEa / esIn) * 100);
  const vpdKpa = Number(Math.max(0.08, esIn - clampedEa).toFixed(2));
  const dewPointC = dewPointFromVaporPressure(clampedEa);

  // Indoor CO2 mass balance (photosynthetic drawdown vs night respiration + active CO2 enrichment dosing)
  const uptake = (parUmol / 1100) * lai * 24;
  const respiration = parUmol < 80 ? 55 + lai * 8 : 12;
  const airExchangeMix = isOpenField
    ? 1.0
    : fansActive && ventOpen
      ? 0.9
      : fansActive || ventOpen
        ? 0.7
        : 0.2;
  const baseAmbientCo2 = co2DosingActive
    ? ventOpen || fansActive
      ? 475 // Venting purges dosed CO2 quickly
      : 920
    : 420;
  const unmixedCo2 = baseAmbientCo2 - uptake + respiration;
  const co2Ppm = Math.round(420 + (unmixedCo2 - 420) * (1 - airExchangeMix * 0.82));

  // Glazing film temperature rises sharply under night thermal blanket, cutting condensation drip
  const blanketWarmBias = thermalBlanketActive ? 2.4 : 0;
  const glazingTempC = isOpenField
    ? outsideTempC + 4
    : outsideTempC + (tempC - outsideTempC) * 0.34 + blanketWarmBias;
  const dewDepression = dewPointC - glazingTempC;
  const condensationGhr = isOpenField
    ? 0
    : Number(
        Math.max(
          0,
          (dewDepression > -0.4 ? (dewDepression + 0.4) * 34 : 0) +
            (rhPct >= 86 ? (rhPct - 86) * 2.8 : 0) * (hafActive ? 0.72 : 1.0),
        ).toFixed(1),
      );

  return {
    solarHour,
    solarElevationDeg,
    solarWm2,
    outsideTempC,
    outsideRhPct,
    dewPointC,
    tempC: Number(tempC.toFixed(1)),
    rhPct,
    vpdKpa,
    parUmol,
    co2Ppm,
    ventOpen,
    shadeActive,
    fansActive,
    foggerActive,
    growLightActive,
    condensationGhr,
    cloudCoverPct,
    windMs,
    rainMmHr,
    hafActive,
    co2DosingActive,
    thermalBlanketActive,
    dliMolSqM,
    padSideTempC,
    fanSideTempC,
  };
}

export function parseStageTargetPh(targetPh: string): { min: number; max: number; mid: number } {
  const matches = targetPh.match(/\d+(?:\.\d+)?/g);
  if (!matches || matches.length === 0) return { min: 5.8, max: 6.2, mid: 6.0 };
  const min = Number(matches[0]);
  const max = matches.length > 1 ? Number(matches[1]) : min;
  return {
    min,
    max,
    mid: Number(((min + max) / 2).toFixed(2)),
  };
}

export function computePhotosynthesisUmol(
  modelId: FarmModelId,
  parUmol: number,
  co2Ppm: number,
  tempC: number,
  vpdKpa: number,
  lai: number,
  stressFactor: number,
): number {
  if (parUmol < 12) {
    // Dark mitochondrial respiration
    return Number((-1.1 - lai * 0.25).toFixed(1));
  }
  const parSaturation = parUmol / (parUmol + 420);
  const co2Factor = (co2Ppm - 50) / (co2Ppm + 260);
  const optTemp = modelId === 'hydroponic-nft' ? 20.5 : 24.5;
  const tempDiff = tempC - optTemp;
  const thermalFactor = Math.max(0.28, Math.exp(-(tempDiff * tempDiff) / 155));
  const vpdClosure = vpdKpa > 1.35 ? Math.max(0.45, 1 - (vpdKpa - 1.35) * 0.38) : 1.0;
  const canopyIntercept = 1 - Math.exp(-0.62 * Math.max(0.3, lai));
  const aMax = modelId === 'hydroponic-nft' ? 24.0 : 32.0;

  const netAssimilation =
    aMax * parSaturation * co2Factor * thermalFactor * vpdClosure * canopyIntercept * stressFactor -
    1.15;
  return Number(Math.max(-1.8, netAssimilation).toFixed(1));
}
