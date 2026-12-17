import {
  FarmModelPreset,
  PhysicsSnapshot,
  PlantTelemetry,
  QAMessage,
  SensorNodeTelemetry,
  SimulationState,
} from '../types/classroom';
import {
  classifyVpdStatus,
  CULTIVATION_PLANS,
  parseStageTargetEc,
} from '../simulation/cropCultivation';
import { computeMatricPotentialKpa, SOIL_PROFILES } from '../simulation/soilPhysics';

export const FARM_MODEL_PRESETS: FarmModelPreset[] = [
  {
    id: 'polyhouse-drip',
    unitCode: 'UNIT 03',
    title: 'Naturally Ventilated Polyhouse — Tomato',
    cropType: 'Indeterminate Polyhouse Tomato (Solanum lycopersicum)',
    cycleDays: 95,
    cropKc: 1.05,
    rootDepthCm: 45,
    emitterSpacing: '40 cm inline PC',
    emittersPerSqM: 3.6,
    defaultFlow: 2.4,
    defaultDepth: 30,
    defaultSoilType: 'silty-loam',
    defaultMode: 'polyhouse',
    mediaPrep: 'Solarized raised beds + 30% cocopeat/compost + basal Trichoderma',
    targetYieldKgSqM: 14.5,
    description:
      'Gothic-arch UV-polyhouse with 40-mesh insect net, retractable aluminet shade screen, cooling foggers, and trellised tomato rows.',
  },
  {
    id: 'hydroponic-nft',
    unitCode: 'UNIT 04',
    title: 'Climate-Controlled NFT Polyhouse — Lettuce',
    cropType: 'Butterhead Lettuce (Lactuca sativa)',
    cycleDays: 42,
    cropKc: 0.95,
    rootDepthCm: 14,
    emitterSpacing: 'Continuous 1:40 Slope Film',
    emittersPerSqM: 5.0,
    defaultFlow: 3.2,
    defaultDepth: 20,
    defaultSoilType: 'sandy-loam',
    defaultMode: 'polyhouse',
    mediaPrep: 'Sanitized food-grade PVC gullies + UV-filtered nutrient sump (pH 5.8)',
    targetYieldKgSqM: 6.8,
    description:
      'Inside-polyhouse closed-loop NFT channels with evaporative VPD control to prevent leaf tipburn and maximize root oxygenation.',
  },
  {
    id: 'open-furrow',
    unitCode: 'UNIT 05',
    title: 'Mulched Raised-Bed Cultivation — Bell Pepper',
    cropType: 'Sweet Bell Pepper (Capsicum annuum)',
    cycleDays: 105,
    cropKc: 0.85,
    rootDepthCm: 50,
    emitterSpacing: '30 cm subsurface drip tape',
    emittersPerSqM: 2.8,
    defaultFlow: 2.0,
    defaultDepth: 45,
    defaultSoilType: 'clay-loam',
    defaultMode: 'soil',
    mediaPrep: 'Silver-black 30-micron mulch over clay-loam ridges + basal NPK',
    targetYieldKgSqM: 11.2,
    description:
      'Silver-black mulched raised beds suppressing soil evaporation by 70% while dispersing moisture laterally in clay loam.',
  },
];

export const SENSOR_NODE_SPECS = [
  { id: 'S-01', label: 'Probe S-01', zone: 'Topsoil · 15 cm', depthCm: 15, pos: [-2.25, 0.09, 0.55] as const },
  { id: 'S-02', label: 'Probe S-02', zone: 'Root Zone · 30 cm', depthCm: 30, pos: [-1.05, 0.09, -0.93] as const },
  { id: 'S-03', label: 'Probe S-03', zone: 'Subsoil · 45 cm', depthCm: 45, pos: [1.05, 0.09, 0.55] as const },
];

export const INITIAL_QA_MESSAGES: QAMessage[] = [
  {
    id: 'msg-pinned-1',
    author: 'Agronomy Guide',
    timestamp: 'LIVE',
    body: 'Click any 3D plant or sensor probe for instant readings, or pick a live check below.',
    pinned: true,
    isAdvisor: true,
  },
];

export const QUICK_SCIENTIFIC_PROMPTS = [
  'Check selected plant',
  'Adjust shade & air?',
  'Check nutrient EC',
  'Why is water draining?',
];

export function computeProbeReadings(
  physics: PhysicsSnapshot,
  params: SimulationState,
): SensorNodeTelemetry[] {
  const profile = SOIL_PROFILES[params.soilType];
  const isNft = params.modelId === 'hydroponic-nft';
  const ambientSurface = physics.climate.tempC;

  return SENSOR_NODE_SPECS.map((spec) => {
    const vwc =
      spec.depthCm <= 15
        ? physics.topsoilVwc
        : spec.depthCm <= 35
          ? physics.loamVwc
          : physics.subsoilVwc;
    const matricKpa = isNft ? physics.matricKpa : computeMatricPotentialKpa(vwc, profile);
    const ecDsM =
      spec.depthCm <= 15
        ? (physics.topsoilEc ?? physics.ecDsM)
        : spec.depthCm <= 35
          ? (physics.loamEc ?? physics.ecDsM)
          : (physics.subsoilEc ?? physics.ecDsM);
    const tempC = isNft
      ? Number(
          (
            ambientSurface -
            2.4 -
            (vwc / 46) * 0.9 +
            (spec.depthCm === 15 ? 0.2 : spec.depthCm === 45 ? -0.2 : 0)
          ).toFixed(1),
        )
      : Number(
          (ambientSurface - spec.depthCm * 0.065 - (vwc / profile.satPct) * 1.1).toFixed(1),
        );
    return {
      id: spec.id,
      label: spec.label,
      zone: isNft
        ? spec.depthCm === 15
          ? 'Supply Film'
          : spec.depthCm === 30
            ? 'Root Mat'
            : 'Return Sump'
        : spec.zone,
      depthCm: spec.depthCm,
      moisturePct: vwc,
      matricKpa,
      ecDsM,
      tempC,
    };
  });
}

export function computePlantTelemetry(
  bedIndex: number,
  slotIndex: number,
  physics: PhysicsSnapshot,
  state: SimulationState,
): PlantTelemetry {
  const isNft = state.modelId === 'hydroponic-nft';
  const isPepper = state.modelId === 'open-furrow';
  const cropName = isNft
    ? 'Butterhead Lettuce'
    : isPepper
      ? 'Sweet Bell Pepper'
      : 'Polyhouse Tomato';

  // Microclimate gradient along bed: slot 6 is near cooling pad (cooler/lower VPD), slot 1 near exhaust fans (slightly warmer/higher VPD)
  const slotNorm = (6 - slotIndex) / 5; // 0 at pad, 1 at fan
  const edgeFactor = bedIndex === 1 || bedIndex === 4 ? 1.06 : 0.96;
  const microVpdMultiplier = 0.92 + slotNorm * 0.16;

  // Ball-Berry stomatal conductance (mmol H2O m-2 s-1) governed by PAR, VPD, and root matric potential
  const lightOpen = 45 + Math.min(480, physics.climate.parUmol * 0.48);
  const vpdLimitation =
    physics.climate.vpdKpa > 1.35
      ? Math.max(0.45, 1 - (physics.climate.vpdKpa - 1.35) * 0.35)
      : 1.0;
  const waterStress =
    physics.healthState === 'DRY STRESS'
      ? 0.42
      : physics.healthState === 'OVER-SATURATED'
        ? 0.78
        : 1.0;
  const stomatalConductanceMmol = Math.round(
    lightOpen * vpdLimitation * waterStress * edgeFactor,
  );

  // Per-plant transpiration (g H2O / plant / hr) scaled by canopy area & micro-VPD
  const canopyAreaSqM = isNft ? 0.085 : 0.36;
  const leafTranspirationGhr = Number(
    (physics.etMmHr * 1000 * canopyAreaSqM * 0.42 * microVpdMultiplier * edgeFactor).toFixed(1),
  );

  const maxHeightCm = isNft ? 24 : isPepper ? 88 : 175;
  const heightCm = Math.round(12 + (maxHeightCm - 12) * Math.pow(physics.growthProgress, 0.85));

  const turgorStatus: PlantTelemetry['turgorStatus'] =
    physics.healthState === 'DRY STRESS'
      ? 'Mild Stress'
      : physics.healthState === 'OVER-SATURATED'
        ? 'Saturated'
        : 'Turgid';

  let qualityMetricLabel = 'Fruit Brix';
  let qualityMetricValue = '3.6 °Brix';
  if (isNft) {
    const headGrams = Math.round(28 + 235 * Math.pow(physics.growthProgress, 1.15));
    qualityMetricLabel = 'Head Mass';
    qualityMetricValue = `${headGrams} g`;
  } else {
    const ecBoost = Math.max(0, (physics.ecDsM - 1.8) * 0.45);
    const brix = Number(
      (
        3.2 +
        Math.max(0, physics.growthProgress - 0.35) * 4.8 +
        ecBoost * (isPepper ? 0.8 : 1.0)
      ).toFixed(1),
    );
    qualityMetricLabel = isPepper ? 'Pod Brix' : 'Fruit Brix';
    qualityMetricValue = `${brix} °Brix`;
  }

  return {
    id: `P-B${bedIndex}-S${slotIndex}`,
    bedIndex,
    slotIndex,
    cropName,
    stageLabel: physics.cropStageLabel,
    growthPct: Math.round(physics.growthProgress * 100),
    heightCm,
    leafTranspirationGhr,
    stomatalConductanceMmol,
    qualityMetricLabel,
    qualityMetricValue,
    turgorStatus,
  };
}

export function getScientificDiagnosis(
  question: string,
  physics: PhysicsSnapshot,
  params: SimulationState,
  selectedSensor?: SensorNodeTelemetry | null,
  selectedPlant?: PlantTelemetry | null,
): string {
  const q = question.toLowerCase();
  const isNft = params.modelId === 'hydroponic-nft';
  const profile = SOIL_PROFILES[params.soilType];
  const calendar = CULTIVATION_PLANS[params.modelId];
  const activeStage =
    calendar.stages.find((s) => s.id === physics.cropStage) ?? calendar.stages[0];
  const probeNote = selectedSensor
    ? ` [${selectedSensor.id}: ${selectedSensor.moisturePct}% VWC, ${selectedSensor.matricKpa} kPa, EC ${selectedSensor.ecDsM} dS/m]`
    : '';
  const plantNote = selectedPlant
    ? ` [${selectedPlant.cropName} Bed ${selectedPlant.bedIndex}-${selectedPlant.slotIndex}: gs ${selectedPlant.stomatalConductanceMmol} mmol/m²s, transp ${selectedPlant.leafTranspirationGhr} g/h, ${selectedPlant.qualityMetricValue}, ${selectedPlant.turgorStatus}]`
    : '';

  const vpdDiag = classifyVpdStatus(physics.climate.vpdKpa);
  const stageEc = parseStageTargetEc(activeStage.targetEc);
  const ecDriftNote =
    physics.ecDsM < stageEc.min - 0.1
      ? `Root EC (${physics.ecDsM} dS/m) is below stage target (${activeStage.targetEc}).`
      : physics.ecDsM > stageEc.max + 0.1
        ? `Root EC (${physics.ecDsM} dS/m) is above stage target (${activeStage.targetEc}).`
        : `Root EC (${physics.ecDsM} dS/m) is on target (${activeStage.targetEc}).`;

  if (
    q.includes('oxygen') ||
    q.includes('hypox') ||
    q.includes('o2') ||
    q.includes('aerat') ||
    q.includes('suffocat')
  ) {
    const o2Advice =
      physics.rootOxygenPct < 55
        ? 'Air-filled pore space is choked by excess water—pause irrigation until pore O₂ climbs above 60%.'
        : 'Soil aeration is healthy for active root respiration and nutrient uptake.';
    return `Root-zone oxygen is ${physics.rootOxygenPct}% (${isNft ? 'dissolved NFT oxygenation' : `${profile.name} air-filled porosity`}). ${o2Advice}${probeNote}`;
  }

  if (
    q.includes('ph') ||
    q.includes('acid') ||
    q.includes('alkal') ||
    q.includes('calcium') ||
    q.includes('ca ') ||
    q.includes('rot') ||
    q.includes('tipburn')
  ) {
    const caNote =
      physics.calciumStatus === 'Low Ca Flow'
        ? 'Transpiration stream is too weak for Ca mass flow—raise VPD/airflow slightly to prevent tipburn or blossom-end rot.'
        : physics.calciumStatus === 'High Salt'
          ? 'High EC salinity is blocking root Calcium uptake—flush gently with lower-EC water.'
          : 'Transpiration-driven Calcium mass flow to shoots and fruits is optimal.';
    return `Root-zone pH is ${physics.rootPh} (stage target ${activeStage.targetPh}), Calcium flow is ${physics.calciumStatus}, and salinity is ${physics.ecDsM} dS/m. ${caNote}${plantNote}${probeNote}`;
  }

  if (q.includes('photo') || q.includes('assimil') || q.includes('sugar') || q.includes('co2')) {
    return `Net canopy photosynthesis is ${physics.photosynthesisUmol} µmol CO₂/m²s under ${physics.climate.parUmol} µmol PAR light, ${physics.climate.co2Ppm} ppm CO₂, LAI ${physics.lai}, and root O₂ ${physics.rootOxygenPct}%. Accumulated harvest projection stands at ${physics.biomassKgSqM} kg/m²${plantNote}.`;
  }

  if (
    q.includes('plant') ||
    q.includes('stomata') ||
    q.includes('leaf') ||
    q.includes('brix') ||
    q.includes('diagnose') ||
    q.includes('check') ||
    q.includes('turgor')
  ) {
    if (selectedPlant) {
      const zonePos =
        selectedPlant.slotIndex >= 5
          ? 'near the evaporative cooling pad (cooler microclimate)'
          : selectedPlant.slotIndex <= 2
            ? 'near the rear exhaust fans (higher airflow & slightly higher VPD)'
            : 'in the central canopy bay';
      return `${selectedPlant.cropName} (Bed ${selectedPlant.bedIndex}, Slot ${selectedPlant.slotIndex} — ${zonePos}) is at ${selectedPlant.stageLabel} (${selectedPlant.growthPct}%, ${selectedPlant.heightCm} cm tall). Leaf pore opening is ${selectedPlant.stomatalConductanceMmol} mmol/m²s, photosynthesis ${physics.photosynthesisUmol} µmol/m²s, water uptake ${selectedPlant.leafTranspirationGhr} g/h, ${selectedPlant.qualityMetricLabel} ${selectedPlant.qualityMetricValue}, Ca flow ${physics.calciumStatus}, and ${selectedPlant.turgorStatus} leaves under ${physics.climate.vpdKpa} kPa VPD.${probeNote}`;
    }
    if (selectedSensor) {
      return `${selectedSensor.label} (${selectedSensor.zone}) reads ${selectedSensor.moisturePct}% moisture, ${selectedSensor.matricKpa} kPa suction, salinity ${selectedSensor.ecDsM} dS/m, pH ${physics.rootPh}, root O₂ ${physics.rootOxygenPct}%, and ${selectedSensor.tempC}°C. Click any plant in the 3D beds to check its leaf health and sweetness.`;
    }
    return `Canopy is at ${activeStage.name} (Day ${Math.round(physics.daysAfterTransplant)}, LAI ${physics.lai}, photosynthesis ${physics.photosynthesisUmol} µmol/m²s, root O₂ ${physics.rootOxygenPct}%, Ca ${physics.calciumStatus}). Click any plant or probe in the 3D farm for individual readings.`;
  }

  if (
    q.includes('dli') ||
    q.includes('light integral') ||
    q.includes('gdd') ||
    q.includes('degree')
  ) {
    return `Daily Light Integral is ${physics.climate.dliMolSqM} mol/m²/d (live PAR ${physics.climate.parUmol} µmol, LEDs ${physics.climate.growLightActive ? 'ON' : 'OFF'}) and accumulated thermal time stands at ${physics.gddAccum} GDD (°C·d), pacing crop maturity cleanly alongside LAI ${physics.lai}${plantNote}.`;
  }

  if (
    q.includes('blanket') ||
    q.includes('thermal') ||
    q.includes('curtain') ||
    q.includes('haf') ||
    q.includes('stir') ||
    q.includes('gradient') ||
    q.includes('pad')
  ) {
    return `Pad-to-fan axial microclimate spans ${physics.climate.padSideTempC}°C (cooling pad) to ${physics.climate.fanSideTempC}°C (exhaust end); HAF stirring fans are ${physics.climate.hafActive ? 'ON (homogenizing air)' : 'OFF'}. Night Aluminet thermal blanket is ${physics.climate.thermalBlanketActive ? 'CLOSED (trapping longwave warmth & lowering roof condensation)' : 'RETRACTED'}${plantNote}${probeNote}.`;
  }

  if (
    q.includes('vpd') ||
    q.includes('shade') ||
    q.includes('air') ||
    q.includes('climate') ||
    q.includes('fan') ||
    q.includes('fog') ||
    q.includes('vent') ||
    q.includes('sun') ||
    q.includes('light') ||
    q.includes('atmo') ||
    q.includes('weather') ||
    q.includes('wind') ||
    q.includes('cloud') ||
    q.includes('setpoint')
  ) {
    const co2Note = physics.climate.co2DosingActive
      ? physics.climate.ventOpen || physics.climate.fansActive
        ? `CO₂ dosing is active while vents/fans are open (${physics.climate.co2Ppm} ppm — gas purging).`
        : `CO₂ enrichment active (${physics.climate.co2Ppm} ppm sealed canopy).`
      : `CO₂ ${physics.climate.co2Ppm} ppm.`;
    return `Weather is ${params.weatherId} (${physics.climate.cloudCoverPct}% cloud, ${physics.climate.windMs} m/s wind${physics.climate.rainMmHr > 0 ? `, ${physics.climate.rainMmHr} mm/h rain` : ''}). Inside ${physics.climate.tempC}°C vs Outside ${physics.climate.outsideTempC}°C, ${physics.climate.rhPct}% RH, VPD ${physics.climate.vpdKpa} kPa (${vpdDiag.label}), DLI ${physics.climate.dliMolSqM} mol/m²d, condensation ${physics.climate.condensationGhr} g/h. ${co2Note}${plantNote}${probeNote}`;
  }

  if (q.includes('flush') || q.includes('salt') || q.includes('fertig') || q.includes('dosing')) {
    return `Fertigation is set to ${params.fertigationMode.toUpperCase()} (target ${physics.activeTargetEc} dS/m) while horizons read Top ${physics.topsoilEc} / Root ${physics.loamEc} / Sub ${physics.subsoilEc} dS/m. ${params.fertigationMode === 'flush' ? 'Pure-water flush (0.35 dS/m) is actively diluting excess topsoil and root-zone salts downward.' : `Switch to Flush to leach salts or raise Feed EC during ripening for higher Brix.`}${probeNote}`;
  }

  if (q.includes('curve') || q.includes('pf') || q.includes('retention') || q.includes('tension')) {
    return `${profile.name} holds water along its van Genuchten pF curve between ${profile.pwpPct}% wilting and ${profile.fcPct}% Field Capacity (saturation ${profile.satPct}%). Live root zone sits at ${physics.loamVwc}% VWC and ${physics.matricKpa} kPa suction; Auto triggers at ${physics.autoTriggerVwc}% VWC (${params.autoMadPct}% available water)${probeNote}.`;
  }

  if (
    q.includes('stage') ||
    q.includes('npk') ||
    q.includes('nutrient') ||
    q.includes('plan') ||
    q.includes('fert') ||
    q.includes('grow')
  ) {
    return `Day ${Math.round(physics.daysAfterTransplant)} (${activeStage.name}, ${physics.gddAccum} GDD): Kc ${physics.activeKc}, root depth ${physics.activeRootDepthCm} cm, fertigation ${params.fertigationMode.toUpperCase()} (${physics.activeTargetEc} dS/m), pH ${physics.rootPh} (target ${activeStage.targetPh}), Ca flow ${physics.calciumStatus}, root O₂ ${physics.rootOxygenPct}%. Feed ${activeStage.npkRatio} NPK targeting VPD ${activeStage.targetVpd}. ${ecDriftNote}${plantNote}${probeNote}`;
  }

  if (q.includes('auto') || q.includes('pulse') || q.includes('soak') || q.includes('trigger') || q.includes('mad')) {
    if (params.modelId === 'hydroponic-nft') {
      return `Auto cycles the NFT pump below ${physics.autoTriggerVwc}% root mat (${params.autoMadPct}% threshold) and pauses at 42.5%. Pulse 10/20m is ${params.pulseIrrigation ? `ON (${physics.pulsePhase})` : 'OFF'}; current pump is ${physics.irrigationActive ? 'ON' : 'WAITING'} at ${physics.efficiencyPct}% efficiency${probeNote}.`;
    }
    return `Auto triggers at ${physics.autoTriggerVwc}% VWC (${params.autoMadPct}% Readily Available Water) or -28 kPa suction and stops at Field Capacity (${profile.fcPct}%). Pulse 10/20m is ${params.pulseIrrigation ? `ON (${physics.pulsePhase} — pausing 20m between 10m runs so capillary spread replaces deep percolation)` : 'OFF'}. Valve is ${physics.irrigationActive ? 'ACTIVE' : 'RESTING'} (${physics.efficiencyPct}% efficiency)${probeNote}.`;
  }

  if (q.includes('leach') || q.includes('drain') || q.includes('loss') || q.includes('nitrate') || q.includes('ec')) {
    if (params.modelId === 'hydroponic-nft') {
      return `Unit 04 NFT recirculates nutrient solution in closed channels, keeping leaching at 0.0 L (efficiency ${physics.efficiencyPct}%). pH ${physics.rootPh}, Ca flow ${physics.calciumStatus}. ${ecDriftNote}${probeNote}`;
    }
    if (physics.drainageMmHr > 0.6) {
      return `Deep percolation is ${physics.drainageMmHr} mm/h (${physics.leachedLiters} L water, ${physics.leachedNitrateG} g nitrate flushed), dropping root O₂ to ${physics.rootOxygenPct}%. ${ecDriftNote} Enable Auto, toggle Pulse 10/20m, or lower flow below ${params.flow.toFixed(1)} L/hr${probeNote}.`;
    }
    return `Leaching is minimal (${physics.drainageMmHr} mm/h, ${physics.leachedNitrateG} g nitrate lost) with root moisture ${physics.loamVwc}% near Field Capacity (${profile.fcPct}%), pH ${physics.rootPh}, Ca ${physics.calciumStatus}. ${ecDriftNote}${probeNote}`;
  }

  if (q.includes('solar') || q.includes('pv') || q.includes('energy') || q.includes('power') || q.includes('cistern') || q.includes('tank') || q.includes('rain') || q.includes('storm')) {
    const netKw = Number((physics.solarKw - physics.powerDrawKw).toFixed(2));
    return `Solar PV array generates ${physics.solarKw} kW against ${physics.powerDrawKw} kW load (${netKw >= 0 ? `+${netKw} kW off-grid surplus` : `${Math.abs(netKw)} kW battery/grid draw`}). Exterior cistern is at ${physics.cisternLevelPct}% reserve (${physics.rainHarvestLiters} L roof rain harvested vs ${physics.appliedLiters} L irrigated)${probeNote}.`;
  }

  if (q.includes('dew') || q.includes('condens') || q.includes('humid') || q.includes('mold') || q.includes('night')) {
    const dewMargin = Number((physics.climate.tempC - physics.climate.dewPointC).toFixed(1));
    return `Polyhouse air (${physics.climate.tempC}°C, ${physics.climate.rhPct}% RH) is ${dewMargin}°C above dew point (${physics.climate.dewPointC}°C), yielding ${physics.climate.condensationGhr} g/h roof condensation (Thermal Blanket: ${physics.climate.thermalBlanketActive ? 'ON' : 'OFF'}, HAF: ${physics.climate.hafActive ? 'ON' : 'OFF'}). ${physics.climate.condensationGhr >= 5 || dewMargin < 2.2 || physics.climate.rhPct >= 84 ? 'Condensation risk on the UV polyfilm roof—open the ridge vent, run HAF stirring fans, or close night thermal curtain.' : 'Canopy surfaces stay dry with safe fungal margin.'}${plantNote}${probeNote}`;
  }

  if (q.includes('water table') || q.includes('perched') || q.includes('bedrock') || q.includes('horizon') || q.includes('layer')) {
    return `${profile.name} (${profile.sandPct}% sand / ${profile.siltPct}% silt / ${profile.clayPct}% clay, bulk density ${profile.bulkDensityGCm3} g/cm³) routes water across O/Ap (${physics.topsoilVwc}%), B1 Root Zone (${physics.loamVwc}%), and B2 Subsoil (${physics.subsoilVwc}%) down to the C/R bedrock French drains. Root O₂ is ${physics.rootOxygenPct}%. ${physics.subsoilVwc > profile.fcPct + 1 ? 'A perched saturation band is rising in B2—reduce flow or switch to Auto drip.' : 'Subsoil stays well-aerated above the drain tiles.'}${probeNote}`;
  }

  if (q.includes('depth') || q.includes('slice') || q.includes('shallow') || q.includes('root')) {
    return `Active root depth is ${physics.activeRootDepthCm} cm vs ${params.depth} cm soil profile slice (root O₂ ${physics.rootOxygenPct}%, pH ${physics.rootPh}, Ca ${physics.calciumStatus}). ${params.depth < physics.activeRootDepthCm ? 'Notice how shallow soil depth shrinks the available moisture buffer, triggering faster drainage when over-watered.' : 'The soil profile comfortably houses the full branching root zone.'}${plantNote}${probeNote}`;
  }

  if (q.includes('ksat') || q.includes('soil') || q.includes('clay') || q.includes('sandy') || q.includes('silty')) {
    if (params.modelId === 'hydroponic-nft') {
      return `Unit 04 NFT is soilless—plants grow in sloped PVC channels rather than soil. Switch to Tomato Polyhouse or Mulched Pepper to compare Sandy, Silty, and Clay Loam${probeNote}.`;
    }
    return `${profile.name} (${profile.sandPct}% sand, ${profile.siltPct}% silt, ${profile.clayPct}% clay) has Field Capacity ${profile.fcPct}%, Wilting Point ${profile.pwpPct}%, Saturation ${profile.satPct}%, and drainage rate ${profile.kSatCmHr} cm/h. ${profile.description}${probeNote}`;
  }

  const climateNote =
    params.climateMode === 'midday'
      ? 'Midday Sun'
      : params.climateMode === 'night'
        ? 'Night'
        : `Solar ${physics.climate.solarElevationDeg}°`;
  return `Day ${Math.round(physics.daysAfterTransplant)} (${activeStage.name} · ${climateNote}, ${params.weatherId}): DLI ${physics.climate.dliMolSqM} mol/m²d, ${physics.gddAccum} GDD, Photosynthesis ${physics.photosynthesisUmol} µmol/m²s, VPD ${physics.climate.vpdKpa} kPa (${vpdDiag.label}), Root O₂ ${physics.rootOxygenPct}%, Ca ${physics.calciumStatus}. ${ecDriftNote} Yield est. ${physics.biomassKgSqM} kg/m²${plantNote}${probeNote}.`;
}
