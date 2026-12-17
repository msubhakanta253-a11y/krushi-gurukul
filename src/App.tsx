import { useCallback, useEffect, useRef, useState } from 'react';
import { Header } from './components/Header';
import { ClassroomViewport } from './components/ClassroomViewport';
import { LabControlsCard } from './components/LabControlsCard';
import { ClassroomQACard } from './components/ClassroomQACard';
import {
  CultivationPlanView,
  DataAndSoilGuideView,
  FarmModelsView,
} from './components/SecondaryViews';
import {
  FARM_MODEL_PRESETS,
  INITIAL_QA_MESSAGES,
  getScientificDiagnosis,
} from './data/agronomyData';
import { CULTIVATION_PLANS, formatSolarClock } from './simulation/cropCultivation';
import {
  createInitialPhysics,
  rebasePhysicsForSoil,
  refillCistern,
  setCropDay,
  stepSoilPhysics,
  syncInstantFluxes,
} from './simulation/soilPhysics';
import {
  ClimateMode,
  ClimateProfileId,
  ComparisonBaseline,
  DripMode,
  FarmModelId,
  FertigationMode,
  NavSection,
  PhysicsSnapshot,
  PlantTelemetry,
  QAMessage,
  SeasonId,
  SensorNodeTelemetry,
  SimulationState,
  SoilTypeId,
  ViewMode,
  WeatherId,
} from './types/classroom';

const STORAGE_KEY = 'krushi-gurukul-polyhouse-v4';

type CompanionTab = 'controls' | 'charts' | 'guide';

interface PersistedLabState {
  simState: SimulationState;
  messages: QAMessage[];
}

const DEFAULT_SIM_STATE: SimulationState = {
  mode: 'polyhouse',
  flow: 2.4,
  depth: 30,
  soilType: 'silty-loam',
  dripMode: 'on',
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
  modelId: 'polyhouse-drip',
};

const QUICK_FARM_TABS: Array<{ id: FarmModelId; shortLabel: string }> = [
  { id: 'polyhouse-drip', shortLabel: 'Tomato Polyhouse' },
  { id: 'hydroponic-nft', shortLabel: 'Hydroponic NFT' },
  { id: 'open-furrow', shortLabel: 'Mulched Pepper' },
];

const COMPANION_TABS: Array<{ id: CompanionTab; label: string }> = [
  { id: 'controls', label: 'Controls' },
  { id: 'charts', label: 'Charts' },
  { id: 'guide', label: 'Ask Guide' },
];

function sanitizeSimState(raw?: Partial<SimulationState>): SimulationState {
  const validModes: ViewMode[] = ['polyhouse', 'soil', 'moisture'];
  const validSoils: SoilTypeId[] = ['sandy-loam', 'silty-loam', 'clay-loam'];
  const validModels: FarmModelId[] = ['polyhouse-drip', 'hydroponic-nft', 'open-furrow'];
  const validSpeeds: Array<1 | 5 | 20> = [1, 5, 20];
  const validDripModes: DripMode[] = ['on', 'auto', 'off'];
  const validFertModes: FertigationMode[] = ['auto', 'feed', 'flush'];
  const validClimates: ClimateMode[] = ['diurnal', 'night', 'midday'];
  const validSeasons: SeasonId[] = ['spring', 'summer', 'winter'];
  const validWeathers: WeatherId[] = ['clear', 'cloudy', 'rain', 'hot-wind'];
  const validProfiles: ClimateProfileId[] = ['balanced', 'propagation', 'cool-dry'];

  return {
    mode: raw?.mode && validModes.includes(raw.mode) ? raw.mode : DEFAULT_SIM_STATE.mode,
    flow:
      typeof raw?.flow === 'number' && raw.flow >= 0.5 && raw.flow <= 5.0
        ? raw.flow
        : DEFAULT_SIM_STATE.flow,
    depth:
      typeof raw?.depth === 'number' && raw.depth >= 15 && raw.depth <= 60
        ? raw.depth
        : DEFAULT_SIM_STATE.depth,
    soilType:
      raw?.soilType && validSoils.includes(raw.soilType)
        ? raw.soilType
        : DEFAULT_SIM_STATE.soilType,
    dripMode:
      raw?.dripMode && validDripModes.includes(raw.dripMode)
        ? raw.dripMode
        : DEFAULT_SIM_STATE.dripMode,
    pulseIrrigation:
      typeof raw?.pulseIrrigation === 'boolean'
        ? raw.pulseIrrigation
        : DEFAULT_SIM_STATE.pulseIrrigation,
    autoMadPct:
      typeof raw?.autoMadPct === 'number' && raw.autoMadPct >= 30 && raw.autoMadPct <= 85
        ? raw.autoMadPct
        : DEFAULT_SIM_STATE.autoMadPct,
    fertigationMode:
      raw?.fertigationMode && validFertModes.includes(raw.fertigationMode)
        ? raw.fertigationMode
        : DEFAULT_SIM_STATE.fertigationMode,
    targetEc:
      typeof raw?.targetEc === 'number' && raw.targetEc >= 0.8 && raw.targetEc <= 3.2
        ? raw.targetEc
        : DEFAULT_SIM_STATE.targetEc,
    climateMode:
      raw?.climateMode && validClimates.includes(raw.climateMode)
        ? raw.climateMode
        : DEFAULT_SIM_STATE.climateMode,
    seasonId:
      raw?.seasonId && validSeasons.includes(raw.seasonId)
        ? raw.seasonId
        : DEFAULT_SIM_STATE.seasonId,
    weatherId:
      raw?.weatherId && validWeathers.includes(raw.weatherId)
        ? raw.weatherId
        : DEFAULT_SIM_STATE.weatherId,
    climateProfileId:
      raw?.climateProfileId && validProfiles.includes(raw.climateProfileId)
        ? raw.climateProfileId
        : DEFAULT_SIM_STATE.climateProfileId,
    solarHourOffset:
      typeof raw?.solarHourOffset === 'number' &&
      raw.solarHourOffset >= 0 &&
      raw.solarHourOffset <= 24
        ? raw.solarHourOffset
        : DEFAULT_SIM_STATE.solarHourOffset,
    autoClimate:
      typeof raw?.autoClimate === 'boolean' ? raw.autoClimate : DEFAULT_SIM_STATE.autoClimate,
    ventOverride:
      typeof raw?.ventOverride === 'boolean' ? raw.ventOverride : DEFAULT_SIM_STATE.ventOverride,
    shadeOverride:
      typeof raw?.shadeOverride === 'boolean' ? raw.shadeOverride : DEFAULT_SIM_STATE.shadeOverride,
    fanOverride:
      typeof raw?.fanOverride === 'boolean' ? raw.fanOverride : DEFAULT_SIM_STATE.fanOverride,
    foggerOverride:
      typeof raw?.foggerOverride === 'boolean'
        ? raw.foggerOverride
        : DEFAULT_SIM_STATE.foggerOverride,
    growLightOverride:
      typeof raw?.growLightOverride === 'boolean'
        ? raw.growLightOverride
        : DEFAULT_SIM_STATE.growLightOverride,
    hafOverride:
      typeof raw?.hafOverride === 'boolean' ? raw.hafOverride : DEFAULT_SIM_STATE.hafOverride,
    co2Override:
      typeof raw?.co2Override === 'boolean' ? raw.co2Override : DEFAULT_SIM_STATE.co2Override,
    isPlaying:
      typeof raw?.isPlaying === 'boolean' ? raw.isPlaying : DEFAULT_SIM_STATE.isPlaying,
    simSpeed:
      raw?.simSpeed && validSpeeds.includes(raw.simSpeed)
        ? raw.simSpeed
        : DEFAULT_SIM_STATE.simSpeed,
    showSensors:
      typeof raw?.showSensors === 'boolean'
        ? raw.showSensors
        : DEFAULT_SIM_STATE.showSensors,
    showRoots:
      typeof raw?.showRoots === 'boolean' ? raw.showRoots : DEFAULT_SIM_STATE.showRoots,
    modelId:
      raw?.modelId && validModels.includes(raw.modelId)
        ? raw.modelId
        : DEFAULT_SIM_STATE.modelId,
  };
}

function loadPersistedState(): PersistedLabState {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return {
        simState: DEFAULT_SIM_STATE,
        messages: INITIAL_QA_MESSAGES,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedLabState>;
    const validMessages = Array.isArray(parsed.messages)
      ? parsed.messages.filter(
          (m): m is QAMessage =>
            Boolean(m) &&
            typeof m === 'object' &&
            typeof m.id === 'string' &&
            typeof m.author === 'string' &&
            typeof m.timestamp === 'string' &&
            typeof m.body === 'string' &&
            m.body.length <= 4000,
        )
      : [];
    return {
      simState: sanitizeSimState(parsed.simState),
      messages: validMessages.length > 0 ? validMessages.slice(-60) : INITIAL_QA_MESSAGES,
    };
  } catch {
    return {
      simState: DEFAULT_SIM_STATE,
      messages: INITIAL_QA_MESSAGES,
    };
  }
}

export default function App() {
  const [initial] = useState<PersistedLabState>(() => loadPersistedState());
  const [activeNav, setActiveNav] = useState<NavSection>('labs');
  const [companionTab, setCompanionTab] = useState<CompanionTab>('controls');
  const [isExpandedView, setIsExpandedView] = useState(false);
  const [showExpandedDrawer, setShowExpandedDrawer] = useState(true);
  const [messages, setMessages] = useState<QAMessage[]>(initial.messages);
  const [simState, setSimState] = useState<SimulationState>(initial.simState);
  const [physics, setPhysics] = useState<PhysicsSnapshot>(() =>
    createInitialPhysics(
      initial.simState.soilType,
      initial.simState.modelId,
      initial.simState.dripMode,
      undefined,
      initial.simState,
    ),
  );
  const [selectedSensor, setSelectedSensor] = useState<SensorNodeTelemetry | null>(null);
  const [selectedPlant, setSelectedPlant] = useState<PlantTelemetry | null>(null);
  const [baseline, setBaseline] = useState<ComparisonBaseline | null>(null);

  const activePreset =
    FARM_MODEL_PRESETS.find((p) => p.id === simState.modelId) ?? FARM_MODEL_PRESETS[0];
  const calendar = CULTIVATION_PLANS[simState.modelId];

  const simStateRef = useRef(simState);
  const activePresetRef = useRef(activePreset);
  const physicsRef = useRef(physics);
  const selectedSensorRef = useRef(selectedSensor);
  const selectedPlantRef = useRef(selectedPlant);

  simStateRef.current = simState;
  activePresetRef.current = activePreset;
  physicsRef.current = physics;
  selectedSensorRef.current = selectedSensor;
  selectedPlantRef.current = selectedPlant;

  // Real-time 3-horizon soil water balance physics loop
  useEffect(() => {
    let lastMs = performance.now();
    const timer = window.setInterval(() => {
      const now = performance.now();
      const dtSec = Math.min(0.5, (now - lastMs) / 1000);
      lastMs = now;

      const currentSim = simStateRef.current;
      if (!currentSim.isPlaying) return;

      const preset = activePresetRef.current;
      setPhysics((prev) =>
        stepSoilPhysics(prev, currentSim, dtSec, preset.emittersPerSqM),
      );
    }, 150);

    return () => window.clearInterval(timer);
  }, []);

  // Persist user simulation settings and guide thread
  useEffect(() => {
    try {
      const payload: PersistedLabState = { simState, messages };
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [simState, messages]);

  const handleModeChange = useCallback((mode: ViewMode) => {
    setSimState((prev) => ({ ...prev, mode }));
  }, []);

  const handleTogglePlay = useCallback(() => {
    setSimState((prev) => ({ ...prev, isPlaying: !prev.isPlaying }));
  }, []);

  const handleSpeedChange = useCallback((simSpeed: 1 | 5 | 20) => {
    setSimState((prev) => ({ ...prev, simSpeed }));
  }, []);

  const handleDripModeChange = useCallback((dripMode: DripMode) => {
    const nextState = { ...simStateRef.current, dripMode };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const handleTogglePulseIrrigation = useCallback(() => {
    const nextState = {
      ...simStateRef.current,
      pulseIrrigation: !simStateRef.current.pulseIrrigation,
    };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const handleAutoMadChange = useCallback((autoMadPct: number) => {
    const nextState = { ...simStateRef.current, autoMadPct };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const handleFertigationModeChange = useCallback((fertigationMode: FertigationMode) => {
    const nextState = { ...simStateRef.current, fertigationMode };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const handleTargetEcChange = useCallback((targetEc: number) => {
    const nextState = { ...simStateRef.current, targetEc, fertigationMode: 'feed' as FertigationMode };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const handleRefillCistern = useCallback(() => {
    setPhysics((prev) => refillCistern(prev));
  }, []);

  const handleClimateModeChange = useCallback((nextClimate: ClimateMode) => {
    const nextState = { ...simStateRef.current, climateMode: nextClimate };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const handleSeasonChange = useCallback((seasonId: SeasonId) => {
    const nextState = { ...simStateRef.current, seasonId };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const handleWeatherChange = useCallback((weatherId: WeatherId) => {
    const nextState = { ...simStateRef.current, weatherId };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const handleClimateProfileChange = useCallback((climateProfileId: ClimateProfileId) => {
    const nextState = { ...simStateRef.current, climateProfileId, autoClimate: true };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const handleScrubSolarHour = useCallback((targetHour: number) => {
    const curSimHours = physicsRef.current.simHours;
    const offset = (((targetHour - curSimHours) % 24) + 24) % 24;
    const nextState: SimulationState = {
      ...simStateRef.current,
      climateMode: 'diurnal',
      solarHourOffset: Number(offset.toFixed(2)),
    };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const handleToggleAutoClimate = useCallback(() => {
    const nextState = {
      ...simStateRef.current,
      autoClimate: !simStateRef.current.autoClimate,
    };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const toggleManualActuator = useCallback(
    (
      field:
        | 'ventOverride'
        | 'shadeOverride'
        | 'fanOverride'
        | 'foggerOverride'
        | 'growLightOverride'
        | 'hafOverride'
        | 'co2Override',
    ) => {
      const curClimate = physicsRef.current.climate;
      const curSim = simStateRef.current;
      const baseOverrides = curSim.autoClimate
        ? {
            ventOverride: curClimate.ventOpen,
            shadeOverride: curClimate.shadeActive,
            fanOverride: curClimate.fansActive,
            foggerOverride: curClimate.foggerActive,
            growLightOverride: curClimate.growLightActive,
            hafOverride: curClimate.hafActive,
            co2Override: curClimate.co2DosingActive,
          }
        : {
            ventOverride: curSim.ventOverride,
            shadeOverride: curSim.shadeOverride,
            fanOverride: curSim.fanOverride,
            foggerOverride: curSim.foggerOverride,
            growLightOverride: curSim.growLightOverride,
            hafOverride: curSim.hafOverride,
            co2Override: curSim.co2Override,
          };

      const nextState: SimulationState = {
        ...curSim,
        ...baseOverrides,
        autoClimate: false,
        [field]: !baseOverrides[field],
      };
      setSimState(nextState);
      setPhysics((prev) =>
        syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
      );
    },
    [],
  );

  const handleToggleVent = useCallback(() => toggleManualActuator('ventOverride'), [toggleManualActuator]);
  const handleToggleShade = useCallback(() => toggleManualActuator('shadeOverride'), [toggleManualActuator]);
  const handleToggleFan = useCallback(() => toggleManualActuator('fanOverride'), [toggleManualActuator]);
  const handleToggleFogger = useCallback(() => toggleManualActuator('foggerOverride'), [toggleManualActuator]);
  const handleToggleGrowLight = useCallback(() => toggleManualActuator('growLightOverride'), [toggleManualActuator]);
  const handleToggleHaf = useCallback(() => toggleManualActuator('hafOverride'), [toggleManualActuator]);
  const handleToggleCo2 = useCallback(() => toggleManualActuator('co2Override'), [toggleManualActuator]);

  const handleAdvanceDays = useCallback((days: number) => {
    setPhysics((prev) =>
      setCropDay(
        prev,
        simStateRef.current,
        prev.daysAfterTransplant + days,
        activePresetRef.current.emittersPerSqM,
      ),
    );
  }, []);

  const handleScrubCropDay = useCallback((targetDat: number) => {
    setPhysics((prev) =>
      setCropDay(
        prev,
        simStateRef.current,
        targetDat,
        activePresetRef.current.emittersPerSqM,
      ),
    );
  }, []);

  const handleSetCropDay = useCallback((targetDat: number) => {
    setPhysics((prev) =>
      setCropDay(
        prev,
        simStateRef.current,
        targetDat,
        activePresetRef.current.emittersPerSqM,
      ),
    );
    setActiveNav('labs');
  }, []);

  const handleFlowChange = useCallback((flow: number) => {
    const nextState = { ...simStateRef.current, flow };
    setSimState(nextState);
    setPhysics((prev) =>
      syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
    );
  }, []);

  const handleSoilChange = useCallback((soilType: SoilTypeId) => {
    setSimState((prev) => ({ ...prev, soilType }));
    setPhysics((prev) => rebasePhysicsForSoil(prev, soilType, simStateRef.current.modelId));
  }, []);

  const handleSelectModel = (modelId: FarmModelId) => {
    if (simStateRef.current.modelId === modelId) {
      setActiveNav('labs');
      return;
    }
    const preset = FARM_MODEL_PRESETS.find((p) => p.id === modelId) ?? FARM_MODEL_PRESETS[0];
    const nextState: SimulationState = {
      ...simStateRef.current,
      modelId: preset.id,
      flow: preset.defaultFlow,
      depth: preset.defaultDepth,
      soilType: preset.defaultSoilType,
      mode: preset.defaultMode,
      dripMode: 'on',
      pulseIrrigation: false,
      fertigationMode: 'auto',
      autoClimate: true,
      ventOverride: false,
      shadeOverride: false,
      fanOverride: false,
      foggerOverride: false,
      growLightOverride: false,
      hafOverride: false,
      co2Override: false,
      isPlaying: true,
    };
    setSimState(nextState);
    setPhysics(
      createInitialPhysics(preset.defaultSoilType, preset.id, 'on', undefined, nextState),
    );
    setActiveNav('labs');
  };

  const handleResetLab = () => {
    const nextState: SimulationState = {
      ...simStateRef.current,
      flow: activePreset.defaultFlow,
      depth: activePreset.defaultDepth,
      soilType: activePreset.defaultSoilType,
      mode: activePreset.defaultMode,
      dripMode: 'on',
      pulseIrrigation: false,
      autoMadPct: 50,
      fertigationMode: 'auto',
      targetEc: 1.8,
      climateMode: 'diurnal',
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
      showSensors: true,
      showRoots: true,
    };
    setSimState(nextState);
    setPhysics(
      createInitialPhysics(
        activePreset.defaultSoilType,
        activePreset.id,
        'on',
        undefined,
        nextState,
      ),
    );
  };

  const handleApplyScenario = useCallback(
    (scenario: 'heatwave' | 'storm' | 'leaching' | 'winter-night') => {
      const cur = simStateRef.current;
      if (scenario === 'heatwave') {
        const nextState: SimulationState = {
          ...cur,
          seasonId: 'summer',
          weatherId: 'hot-wind',
          climateMode: 'midday',
          autoClimate: true,
          dripMode: 'auto',
          mode: 'polyhouse',
          isPlaying: true,
        };
        setSimState(nextState);
        setPhysics((prev) =>
          syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
        );
      } else if (scenario === 'storm') {
        const curSimHours = physicsRef.current.simHours;
        const offset = (((14.5 - curSimHours) % 24) + 24) % 24;
        const nextState: SimulationState = {
          ...cur,
          weatherId: 'rain',
          climateMode: 'diurnal',
          solarHourOffset: Number(offset.toFixed(2)),
          autoClimate: true,
          dripMode: 'auto',
          mode: 'polyhouse',
          isPlaying: true,
        };
        setSimState(nextState);
        setPhysics((prev) =>
          syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
        );
      } else if (scenario === 'leaching') {
        const nextSoil: SoilTypeId = 'sandy-loam';
        const nextState: SimulationState = {
          ...cur,
          soilType: cur.modelId === 'hydroponic-nft' ? cur.soilType : nextSoil,
          dripMode: 'on',
          pulseIrrigation: false,
          flow: 4.6,
          mode: 'moisture',
          isPlaying: true,
        };
        setSimState(nextState);
        setPhysics((prev) =>
          syncInstantFluxes(
            rebasePhysicsForSoil(prev, nextState.soilType, nextState.modelId),
            nextState,
            activePresetRef.current.emittersPerSqM,
          ),
        );
      } else {
        const nextState: SimulationState = {
          ...cur,
          seasonId: 'winter',
          weatherId: 'clear',
          climateMode: 'night',
          autoClimate: true,
          dripMode: 'auto',
          mode: 'polyhouse',
          isPlaying: true,
        };
        setSimState(nextState);
        setPhysics((prev) =>
          syncInstantFluxes(prev, nextState, activePresetRef.current.emittersPerSqM),
        );
      }
    },
    [],
  );

  const handleSendQuestion = (text: string) => {
    const userMsg: QAMessage = {
      id: `user-${Date.now()}`,
      author: 'You',
      timestamp: formatSolarClock(physicsRef.current.climate.solarHour),
      body: text,
      isUser: true,
    };
    const advisorReply: QAMessage = {
      id: `advisor-${Date.now() + 1}`,
      author: 'Agronomy Guide',
      timestamp: 'ANSWER',
      body: getScientificDiagnosis(
        text,
        physicsRef.current,
        simStateRef.current,
        selectedSensorRef.current,
        selectedPlantRef.current,
      ),
      isAdvisor: true,
    };
    setMessages((prev) => [...prev, userMsg, advisorReply]);
  };

  const handleClearMessages = () => {
    setMessages(INITIAL_QA_MESSAGES);
  };

  const handleToggleBaseline = useCallback(() => {
    setBaseline((prev) => {
      if (prev) return null;
      const curSim = simStateRef.current;
      const curPhys = physicsRef.current;
      const soilLabel =
        curSim.modelId === 'hydroponic-nft'
          ? 'Soilless NFT'
          : curSim.soilType === 'sandy-loam'
            ? 'Sandy'
            : curSim.soilType === 'clay-loam'
              ? 'Clay'
              : 'Silty';
      return {
        label: `${soilLabel} · ${curSim.dripMode.toUpperCase()}${curSim.pulseIrrigation ? ' Pulse' : ''}`,
        soilName: soilLabel,
        dripMode: curSim.dripMode,
        efficiencyPct: curPhys.efficiencyPct,
        drainageMmHr: curPhys.drainageMmHr,
        leachedNitrateG: curPhys.leachedNitrateG,
        biomassKgSqM: curPhys.biomassKgSqM,
        loamVwc: curPhys.loamVwc,
        historySnapshot: [...curPhys.history],
      };
    });
  }, []);

  const renderCompanionBody = () => (
    <>
      <div
        role="tablist"
        aria-label="Lab companion panels"
        className="grid grid-cols-3 gap-1 p-1 rounded-md bg-light-surface-container-low shrink-0"
      >
        {COMPANION_TABS.map((tab) => {
          const active = companionTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setCompanionTab(tab.id)}
              className={`py-1.5 rounded-sm font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                active
                  ? 'bg-light-primary text-light-on-primary'
                  : 'text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {companionTab === 'guide' ? (
        <ClassroomQACard
          embedded
          messages={messages}
          onSendQuestion={handleSendQuestion}
          onClearMessages={handleClearMessages}
        />
      ) : (
        <LabControlsCard
          unitCode={activePreset.unitCode}
          simState={simState}
          physics={physics}
          section={companionTab}
          baseline={baseline}
          onToggleBaseline={handleToggleBaseline}
          onDripModeChange={handleDripModeChange}
          onTogglePulseIrrigation={handleTogglePulseIrrigation}
          onAutoMadChange={handleAutoMadChange}
          onFertigationModeChange={handleFertigationModeChange}
          onTargetEcChange={handleTargetEcChange}
          onRefillCistern={handleRefillCistern}
          onSeasonChange={handleSeasonChange}
          onSoilChange={handleSoilChange}
          onFlowChange={handleFlowChange}
          onDepthChange={(depth) => setSimState((prev) => ({ ...prev, depth }))}
          onToggleSensors={(showSensors) =>
            setSimState((prev) => ({ ...prev, showSensors }))
          }
          onToggleRoots={(showRoots) =>
            setSimState((prev) => ({ ...prev, showRoots }))
          }
          onApplyScenario={handleApplyScenario}
          onResetLab={handleResetLab}
        />
      )}
    </>
  );

  return (
    <div className="min-h-screen flex flex-col bg-light-surface text-light-on-surface">
      <Header
        activeNav={activeNav}
        onSelectNav={setActiveNav}
        onResetLab={handleResetLab}
      />

      <main className="flex-1 max-w-[1520px] w-full mx-auto px-page-margin py-3.5 flex flex-col gap-3.5">
        {/* Keep 3D Lab mounted across tab switches so WebGL context and camera state persist */}
        <div className={activeNav === 'labs' ? 'flex flex-col gap-3.5' : 'hidden'}>
          {/* Calm Workspace Header + Farm Setup Switcher */}
          <section className="flex flex-wrap items-end justify-between gap-3 pb-2.5 border-b border-light-outline-variant">
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2 font-body text-body-md text-light-on-surface-variant tabular-nums">
                <span>{activePreset.cropType.split('(')[0].trim()}</span>
                <span aria-hidden="true">·</span>
                <span>
                  Day {Math.round(physics.daysAfterTransplant)} of {calendar.cycleDays}
                </span>
                <span aria-hidden="true">·</span>
                <span className="text-light-primary">{physics.cropStageLabel}</span>
              </div>
              <h1 className="font-headline text-headline-md lg:text-[26px] lg:leading-tight text-light-on-surface text-balance">
                {activePreset.title}
              </h1>
            </div>

            <div
              role="group"
              aria-label="Switch farm setup"
              className="inline-flex flex-wrap items-center rounded-md border border-light-outline-variant bg-light-surface-container-low p-1 gap-1"
            >
              {QUICK_FARM_TABS.map((tab) => {
                const active = simState.modelId === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleSelectModel(tab.id)}
                    className={`px-3 py-1 rounded-sm font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {tab.shortLabel}
                  </button>
                );
              })}
            </div>
          </section>

          {/* Balanced Two-Zone Lab: Interactive 3D Viewport + Sticky/Slide-over Companion Deck */}
          <section className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
            {isExpandedView ? (
              <div className="relative lg:col-span-12 flex flex-col gap-3">
                <ClassroomViewport
                  simState={simState}
                  physics={physics}
                  isVisible={activeNav === 'labs'}
                  isExpanded={isExpandedView}
                  onToggleExpand={() => setIsExpandedView((v) => !v)}
                  showExpandedDrawer={showExpandedDrawer}
                  onToggleExpandedDrawer={() => setShowExpandedDrawer((v) => !v)}
                  onModeChange={handleModeChange}
                  onTogglePlay={handleTogglePlay}
                  onSpeedChange={handleSpeedChange}
                  onClimateModeChange={handleClimateModeChange}
                  onWeatherChange={handleWeatherChange}
                  onClimateProfileChange={handleClimateProfileChange}
                  onScrubSolarHour={handleScrubSolarHour}
                  onAdvanceDays={handleAdvanceDays}
                  onScrubCropDay={handleScrubCropDay}
                  onToggleAutoClimate={handleToggleAutoClimate}
                  onToggleVent={handleToggleVent}
                  onToggleShade={handleToggleShade}
                  onToggleFan={handleToggleFan}
                  onToggleFogger={handleToggleFogger}
                  onToggleGrowLight={handleToggleGrowLight}
                  onToggleHaf={handleToggleHaf}
                  onToggleCo2={handleToggleCo2}
                  onOpenPlan={() => setActiveNav('plan')}
                  onSensorChange={setSelectedSensor}
                  onPlantChange={setSelectedPlant}
                />

                {showExpandedDrawer && (
                  <aside
                    aria-label="Live control drawer"
                    className="lg:absolute lg:top-16 lg:right-5 lg:bottom-16 lg:w-[336px] lg:z-20 p-4 rounded bg-light-surface-container-lowest/95 lg:backdrop-blur-sm border border-light-outline-variant shadow-xl flex flex-col gap-3 lg:overflow-y-auto agri-scroll"
                  >
                    {renderCompanionBody()}
                    <button
                      type="button"
                      onClick={() => setShowExpandedDrawer(false)}
                      className="self-end font-label text-label-sm text-light-on-surface-variant hover:text-light-primary cursor-pointer whitespace-nowrap shrink-0 pt-1"
                    >
                      Hide panel
                    </button>
                  </aside>
                )}
              </div>
            ) : (
              <>
                <ClassroomViewport
                  simState={simState}
                  physics={physics}
                  isVisible={activeNav === 'labs'}
                  isExpanded={isExpandedView}
                  onToggleExpand={() => setIsExpandedView((v) => !v)}
                  showExpandedDrawer={showExpandedDrawer}
                  onToggleExpandedDrawer={() => setShowExpandedDrawer((v) => !v)}
                  onModeChange={handleModeChange}
                  onTogglePlay={handleTogglePlay}
                  onSpeedChange={handleSpeedChange}
                  onClimateModeChange={handleClimateModeChange}
                  onWeatherChange={handleWeatherChange}
                  onClimateProfileChange={handleClimateProfileChange}
                  onScrubSolarHour={handleScrubSolarHour}
                  onAdvanceDays={handleAdvanceDays}
                  onScrubCropDay={handleScrubCropDay}
                  onToggleAutoClimate={handleToggleAutoClimate}
                  onToggleVent={handleToggleVent}
                  onToggleShade={handleToggleShade}
                  onToggleFan={handleToggleFan}
                  onToggleFogger={handleToggleFogger}
                  onToggleGrowLight={handleToggleGrowLight}
                  onToggleHaf={handleToggleHaf}
                  onToggleCo2={handleToggleCo2}
                  onOpenPlan={() => setActiveNav('plan')}
                  onSensorChange={setSelectedSensor}
                  onPlantChange={setSelectedPlant}
                />

                <aside className="lg:col-span-4 xl:col-span-3 lg:sticky lg:top-3 lg:max-h-[calc(100vh-124px)] lg:overflow-y-auto agri-scroll p-4 rounded bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-3.5">
                  {renderCompanionBody()}
                </aside>
              </>
            )}
          </section>
        </div>

        {activeNav === 'plan' && (
          <CultivationPlanView
            simState={simState}
            physics={physics}
            activePreset={activePreset}
            onSetCropDay={handleSetCropDay}
            onOpenLab={() => setActiveNav('labs')}
          />
        )}

        {activeNav === 'guide' && (
          <DataAndSoilGuideView
            simState={simState}
            physics={physics}
            activePreset={activePreset}
            onSoilChange={handleSoilChange}
            onOpenLab={() => setActiveNav('labs')}
          />
        )}

        {activeNav === 'models' && (
          <FarmModelsView
            activeModelId={simState.modelId}
            onSelectModel={handleSelectModel}
          />
        )}
      </main>
    </div>
  );
}
