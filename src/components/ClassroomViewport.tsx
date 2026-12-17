import { useEffect, useRef, useState } from 'react';
import { AgriSceneManager } from '../scene/AgriSceneManager';
import {
  CameraPreset,
  ClimateMode,
  ClimateProfileId,
  PhysicsSnapshot,
  PlantTelemetry,
  SensorNodeTelemetry,
  SimulationState,
  ViewMode,
  WeatherId,
} from '../types/classroom';
import { SENSOR_NODE_SPECS } from '../data/agronomyData';
import {
  CLIMATE_PROFILES,
  classifyVpdStatus,
  CULTIVATION_PLANS,
  formatSolarClock,
  WEATHER_PARAMS,
} from '../simulation/cropCultivation';

interface ClassroomViewportProps {
  simState: SimulationState;
  physics: PhysicsSnapshot;
  isVisible: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  showExpandedDrawer?: boolean;
  onToggleExpandedDrawer?: () => void;
  onModeChange: (mode: ViewMode) => void;
  onTogglePlay: () => void;
  onSpeedChange: (speed: 1 | 5 | 20) => void;
  onClimateModeChange: (mode: ClimateMode) => void;
  onWeatherChange: (weatherId: WeatherId) => void;
  onClimateProfileChange: (profileId: ClimateProfileId) => void;
  onScrubSolarHour: (hour: number) => void;
  onAdvanceDays: (days: number) => void;
  onScrubCropDay: (targetDat: number) => void;
  onToggleAutoClimate: () => void;
  onToggleVent: () => void;
  onToggleShade: () => void;
  onToggleFan: () => void;
  onToggleFogger: () => void;
  onToggleGrowLight: () => void;
  onToggleHaf: () => void;
  onToggleCo2: () => void;
  onOpenPlan: () => void;
  onSensorChange?: (sensor: SensorNodeTelemetry | null) => void;
  onPlantChange?: (plant: PlantTelemetry | null) => void;
}

const MODE_OPTIONS: Array<{ id: ViewMode; label: string; keyHint: string }> = [
  { id: 'polyhouse', label: 'Full View', keyHint: '1' },
  { id: 'soil', label: 'Soil Layers', keyHint: '2' },
  { id: 'moisture', label: 'Moisture Map', keyHint: '3' },
];

const CAMERA_PRESETS: Array<{ id: CameraPreset; label: string }> = [
  { id: 'isometric', label: 'Iso' },
  { id: 'interior', label: 'Inside' },
  { id: 'profile', label: 'Side' },
  { id: 'topdown', label: 'Top' },
];

const CLIMATE_OPTIONS: Array<{ id: ClimateMode; label: string }> = [
  { id: 'diurnal', label: 'Live 24h' },
  { id: 'midday', label: 'Midday' },
  { id: 'night', label: 'Night' },
];

const WEATHER_OPTIONS: WeatherId[] = ['clear', 'cloudy', 'rain', 'hot-wind'];
const PROFILE_OPTIONS: ClimateProfileId[] = ['balanced', 'propagation', 'cool-dry'];

const SPEED_OPTIONS: Array<1 | 5 | 20> = [1, 5, 20];

export function ClassroomViewport({
  simState,
  physics,
  isVisible,
  isExpanded,
  onToggleExpand,
  showExpandedDrawer = false,
  onToggleExpandedDrawer,
  onModeChange,
  onTogglePlay,
  onSpeedChange,
  onClimateModeChange,
  onWeatherChange,
  onClimateProfileChange,
  onScrubSolarHour,
  onAdvanceDays,
  onScrubCropDay,
  onToggleAutoClimate,
  onToggleVent,
  onToggleShade,
  onToggleFan,
  onToggleFogger,
  onToggleGrowLight,
  onToggleHaf,
  onToggleCo2,
  onOpenPlan,
  onSensorChange,
  onPlantChange,
}: ClassroomViewportProps) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<AgriSceneManager | null>(null);
  const onSensorChangeRef = useRef(onSensorChange);
  const onPlantChangeRef = useRef(onPlantChange);
  onSensorChangeRef.current = onSensorChange;
  onPlantChangeRef.current = onPlantChange;

  const [selectedSensor, setSelectedSensor] = useState<SensorNodeTelemetry | null>(null);
  const [selectedPlant, setSelectedPlant] = useState<PlantTelemetry | null>(null);
  const [activeCamPreset, setActiveCamPreset] = useState<CameraPreset | null>('isometric');
  const [hudVisible, setHudVisible] = useState(true);
  const [showClimateDrawer, setShowClimateDrawer] = useState(false);
  const [webglError, setWebglError] = useState(false);

  // Mount Three.js scene once and preserve across tab switches
  useEffect(() => {
    const el = mountRef.current;
    if (!el) return;

    let manager: AgriSceneManager | null = null;
    try {
      manager = new AgriSceneManager(el, simState, physics, {
        onUserOrbitStart: () => {
          setActiveCamPreset(null);
        },
        onSensorSelect: (sensor) => {
          setSelectedSensor(sensor);
          onSensorChangeRef.current?.(sensor);
        },
        onPlantSelect: (plant) => {
          setSelectedPlant(plant);
          onPlantChangeRef.current?.(plant);
        },
        onContextError: () => {
          setWebglError(true);
        },
      });
      sceneRef.current = manager;
    } catch {
      setWebglError(true);
    }

    return () => {
      manager?.dispose();
      sceneRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Push live physics snapshot & state updates into Three.js without tearing down WebGL context
  useEffect(() => {
    sceneRef.current?.updatePhysics(physics, simState);
  }, [physics, simState]);

  // Refresh renderer size when returning to the 3D Lab tab or toggling Expanded / Drawer layout
  useEffect(() => {
    if (isVisible) {
      window.requestAnimationFrame(() => {
        sceneRef.current?.refreshLayout();
      });
    }
  }, [isVisible, isExpanded, showExpandedDrawer]);

  // Keyboard shortcuts for modes (1, 2, 3), space (Play/Pause), reset (R), and HUD toggle (H)
  useEffect(() => {
    if (!isVisible) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === '1') onModeChange('polyhouse');
      else if (e.key === '2') onModeChange('soil');
      else if (e.key === '3') onModeChange('moisture');
      else if (e.key === ' ') {
        e.preventDefault();
        onTogglePlay();
      } else if (e.key === 'r' || e.key === 'R') {
        setActiveCamPreset('isometric');
        sceneRef.current?.resetCamera();
      } else if (e.key === 'h' || e.key === 'H') {
        setHudVisible((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isVisible, onModeChange, onTogglePlay]);

  const healthLabel =
    physics.healthState === 'OVER-SATURATED'
      ? 'Too Wet'
      : physics.healthState === 'DRY STRESS'
        ? 'Needs Water'
        : 'Healthy';

  const healthColorClass =
    physics.healthState === 'OVER-SATURATED'
      ? 'text-light-secondary'
      : physics.healthState === 'DRY STRESS'
        ? 'text-accent'
        : 'text-light-primary';

  const handlePresetClick = (preset: CameraPreset) => {
    setActiveCamPreset(preset);
    sceneRef.current?.setCameraPreset(preset);
  };

  const handleReset = () => {
    setActiveCamPreset('isometric');
    sceneRef.current?.resetCamera();
  };

  const handleFocusActive = () => {
    if (selectedPlant || selectedSensor) {
      setActiveCamPreset(null);
      sceneRef.current?.focusActiveSelection();
    } else {
      handleReset();
    }
  };

  const handleCloseSensor = () => {
    setSelectedSensor(null);
    onSensorChangeRef.current?.(null);
    sceneRef.current?.clearSelectedSensor();
  };

  const handleClosePlant = () => {
    setSelectedPlant(null);
    onPlantChangeRef.current?.(null);
    sceneRef.current?.clearSelectedPlant();
  };

  const isNft = simState.modelId === 'hydroponic-nft';
  const calendar = CULTIVATION_PLANS[simState.modelId];
  const vpdStatus = classifyVpdStatus(physics.climate.vpdKpa);
  const vpdColorClass =
    vpdStatus.tone === 'warn'
      ? 'text-accent'
      : vpdStatus.tone === 'humid'
        ? 'text-light-secondary'
        : 'text-light-primary';

  const renderInspectorBody = () => {
    if (selectedSensor) {
      return (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-primary truncate">
              {selectedSensor.label} · {selectedSensor.zone}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={handleFocusActive}
                title="Focus camera on sensor"
                className="px-1.5 py-0.5 rounded-sm bg-light-surface-container-low hover:text-light-primary font-mono text-mono-sm text-light-on-surface cursor-pointer"
              >
                Focus
              </button>
              <button
                type="button"
                onClick={handleCloseSensor}
                aria-label="Close sensor details"
                className="text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-body-md">close</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between font-mono text-mono-sm tabular-nums">
              <span className="text-light-on-surface-variant">Soil Moisture</span>
              <span className="text-light-primary">{selectedSensor.moisturePct}%</span>
            </div>
            <svg viewBox="0 0 200 10" className="w-full h-2.5" aria-hidden="true">
              <rect x="0" y="2" width="200" height="6" rx="2" fill="#26322B" />
              <rect
                x="0"
                y="2"
                width={Math.max(4, Math.min(200, (selectedSensor.moisturePct / 50) * 200))}
                height="6"
                rx="2"
                fill="#5EEAD4"
              />
            </svg>
          </div>

          <div className="grid grid-cols-3 gap-1 font-mono text-mono-sm tabular-nums text-light-on-surface">
            <span>{selectedSensor.matricKpa} kPa</span>
            <span>EC {selectedSensor.ecDsM}</span>
            <span className="text-right">{selectedSensor.tempC}°C</span>
          </div>

          <div className="flex items-center gap-1 pt-2 border-t border-light-outline-variant">
            {SENSOR_NODE_SPECS.map((spec) => (
              <button
                key={spec.id}
                type="button"
                onClick={() => sceneRef.current?.selectSensorById(spec.id)}
                className={`flex-1 py-1 rounded-sm font-mono text-mono-sm transition-colors duration-150 cursor-pointer ${
                  selectedSensor.id === spec.id
                    ? 'bg-light-primary text-light-on-primary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {spec.id}
              </button>
            ))}
          </div>
        </>
      );
    }

    if (selectedPlant) {
      return (
        <>
          <div className="flex items-center justify-between gap-2">
            <span className="font-label text-label-md text-light-secondary truncate">
              {selectedPlant.cropName} · Bed {selectedPlant.bedIndex}-{selectedPlant.slotIndex}
            </span>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => sceneRef.current?.stepPlantSelection(-1)}
                aria-label="Previous plant"
                className="px-1.5 py-0.5 rounded-sm bg-light-surface-container-low hover:text-light-secondary font-mono text-mono-sm text-light-on-surface cursor-pointer"
              >
                ←
              </button>
              <button
                type="button"
                onClick={() => sceneRef.current?.stepPlantSelection(1)}
                aria-label="Next plant"
                className="px-1.5 py-0.5 rounded-sm bg-light-surface-container-low hover:text-light-secondary font-mono text-mono-sm text-light-on-surface cursor-pointer"
              >
                →
              </button>
              <button
                type="button"
                onClick={handleFocusActive}
                title="Focus camera on plant"
                className="px-1.5 py-0.5 rounded-sm bg-light-surface-container-low hover:text-light-secondary font-mono text-mono-sm text-light-on-surface cursor-pointer"
              >
                Focus
              </button>
              <button
                type="button"
                onClick={handleClosePlant}
                aria-label="Close plant details"
                className="text-light-on-surface-variant hover:text-light-on-surface cursor-pointer"
              >
                <span className="material-symbols-outlined text-body-md">close</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between font-mono text-mono-sm tabular-nums">
              <span className="text-light-on-surface-variant">Leaf Activity</span>
              <span className="text-light-secondary">
                {selectedPlant.stomatalConductanceMmol} mmol/m²s
              </span>
            </div>
            <svg viewBox="0 0 200 10" className="w-full h-2.5" aria-hidden="true">
              <rect x="0" y="2" width="200" height="6" rx="2" fill="#26322B" />
              <rect
                x="0"
                y="2"
                width={Math.max(
                  4,
                  Math.min(200, (selectedPlant.stomatalConductanceMmol / 450) * 200),
                )}
                height="6"
                rx="2"
                fill="#FB923C"
              />
            </svg>
          </div>

          <div className="grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-mono-sm tabular-nums text-light-on-surface">
            <span>Uptake: {selectedPlant.leafTranspirationGhr} g/h</span>
            <span>Height: {selectedPlant.heightCm} cm</span>
            <span>
              {selectedPlant.qualityMetricLabel}: {selectedPlant.qualityMetricValue}
            </span>
            <span>Growth: {selectedPlant.growthPct}%</span>
          </div>

          <div className="flex items-center justify-between pt-2 border-t border-light-outline-variant font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            <span>{selectedPlant.stageLabel}</span>
            <span className="text-light-primary">{selectedPlant.turgorStatus}</span>
          </div>
        </>
      );
    }

    return null;
  };

  const hasSelection = Boolean(selectedSensor || selectedPlant);

  return (
    <article
      id="classroom-viewport"
      className={`${
        isExpanded ? 'lg:col-span-12' : 'lg:col-span-8 xl:col-span-9'
      } flex flex-col gap-2.5 p-3.5 rounded bg-light-surface-container-lowest border border-light-outline-variant`}
    >
      {/* Top Viewport Action Toolbar */}
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePlay}
            aria-label={simState.isPlaying ? 'Pause simulation' : 'Play simulation'}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
              simState.isPlaying
                ? 'bg-light-surface-variant border-light-primary text-light-primary'
                : 'bg-light-secondary border-light-secondary text-light-on-secondary'
            }`}
          >
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
              {simState.isPlaying ? 'pause' : 'play_arrow'}
            </span>
            <span>{simState.isPlaying ? 'Pause' : 'Play'}</span>
          </button>

          <div
            role="group"
            aria-label="Simulation speed"
            className="inline-flex items-center rounded-sm bg-light-surface-container-low p-0.5 gap-0.5"
          >
            {SPEED_OPTIONS.map((spd) => (
              <button
                key={spd}
                type="button"
                aria-pressed={simState.simSpeed === spd}
                onClick={() => onSpeedChange(spd)}
                className={`px-2.5 py-1 rounded-sm font-mono text-mono-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                  simState.simSpeed === spd
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          <button
            type="button"
            aria-expanded={showClimateDrawer}
            onClick={() => setShowClimateDrawer((v) => !v)}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm border font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
              showClimateDrawer
                ? 'bg-light-surface-variant border-light-secondary text-light-secondary'
                : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
            }`}
          >
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
              tune
            </span>
            <span>Time &amp; Climate</span>
          </button>
        </div>

        {/* Right Group: 3D Layer Switcher + Expand/Drawer Controls */}
        <div className="flex flex-wrap items-center gap-2">
          <div
            role="group"
            aria-label="3D view layer"
            className="inline-flex items-center rounded-sm bg-light-surface-container-low p-0.5 gap-0.5"
          >
            {MODE_OPTIONS.map((opt) => {
              const active = simState.mode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  title={`Switch to ${opt.label} (${opt.keyHint})`}
                  onClick={() => onModeChange(opt.id)}
                  className={`px-3 py-1 rounded-sm font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>

          {isExpanded && onToggleExpandedDrawer && (
            <button
              type="button"
              onClick={onToggleExpandedDrawer}
              aria-expanded={showExpandedDrawer}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-sm border font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                showExpandedDrawer
                  ? 'bg-light-surface-variant border-light-primary text-light-primary'
                  : 'bg-light-surface-container-low border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
              }`}
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                {showExpandedDrawer ? 'dock_to_right' : 'left_panel_open'}
              </span>
              <span>{showExpandedDrawer ? 'Hide Panel' : 'Show Panel'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleExpand}
            aria-label={isExpanded ? 'Exit full width view' : 'Expand 3D view'}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-sm border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary font-label text-label-sm text-light-on-surface-variant hover:text-light-primary transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
              {isExpanded ? 'close_fullscreen' : 'open_in_full'}
            </span>
            <span>{isExpanded ? 'Compact' : 'Expand'}</span>
          </button>
        </div>
      </header>

      {/* Collapsible Climate & Growth Timeline Drawer */}
      {showClimateDrawer && (
        <div className="flex flex-col gap-2.5 pt-2.5 pb-2 border-t border-light-outline-variant tabular-nums">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Daylight cycle"
                className="inline-flex items-center rounded-sm bg-light-surface-container-low p-0.5 gap-0.5"
              >
                {CLIMATE_OPTIONS.map((opt) => {
                  const active = simState.climateMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onClimateModeChange(opt.id)}
                      className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-light-secondary text-light-on-secondary'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div
                role="group"
                aria-label="Outdoor weather condition"
                className="inline-flex items-center rounded-sm bg-light-surface-container-low p-0.5 gap-0.5"
              >
                {WEATHER_OPTIONS.map((wId) => {
                  const active = simState.weatherId === wId;
                  return (
                    <button
                      key={wId}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onWeatherChange(wId)}
                      className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                        active
                          ? 'bg-light-primary text-light-on-primary'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {WEATHER_PARAMS[wId].label}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {simState.modelId !== 'open-furrow' && (
                <div
                  role="group"
                  aria-label="Climate setpoint profile"
                  className="inline-flex items-center rounded-sm bg-light-surface-container-low p-0.5 gap-0.5"
                >
                  {PROFILE_OPTIONS.map((pId) => {
                    const active = simState.climateProfileId === pId;
                    return (
                      <button
                        key={pId}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onClimateProfileChange(pId)}
                        title={`Auto climate setpoint: ${CLIMATE_PROFILES[pId].label} (${CLIMATE_PROFILES[pId].ventTempC}°C vent, DLI ${CLIMATE_PROFILES[pId].targetDliRange[0]}–${CLIMATE_PROFILES[pId].targetDliRange[1]})`}
                        className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                          active
                            ? 'bg-light-surface-variant text-light-primary'
                            : 'text-light-on-surface-variant hover:text-light-on-surface'
                        }`}
                      >
                        {CLIMATE_PROFILES[pId].label}
                      </button>
                    );
                  })}
                </div>
              )}

              <button
                type="button"
                onClick={() => onAdvanceDays(1)}
                className="px-2 py-1 rounded-sm bg-light-surface-container-low hover:bg-light-surface-container font-mono text-mono-sm text-light-on-surface transition-colors duration-150 ease-out whitespace-nowrap cursor-pointer"
              >
                +1d
              </button>
              <button
                type="button"
                onClick={() => onAdvanceDays(5)}
                className="px-2 py-1 rounded-sm bg-light-surface-container-low hover:bg-light-surface-container font-mono text-mono-sm text-light-on-surface transition-colors duration-150 ease-out whitespace-nowrap cursor-pointer"
              >
                +5d
              </button>
              <button
                type="button"
                onClick={onOpenPlan}
                className="px-2 py-1 rounded-sm font-label text-label-sm text-light-primary hover:underline whitespace-nowrap cursor-pointer"
              >
                Growth Plan →
              </button>
            </div>
          </div>

          {simState.modelId !== 'open-furrow' && (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Polyhouse equipment"
                className="flex flex-wrap items-center gap-0.5 rounded-sm bg-light-surface-container-low p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={simState.autoClimate}
                  onClick={onToggleAutoClimate}
                  title="Automatically manage all climate equipment using selected setpoint profile"
                  className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                    simState.autoClimate
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Auto
                </button>
                <button
                  type="button"
                  aria-pressed={physics.climate.ventOpen}
                  onClick={onToggleVent}
                  title="Roof ridge vent & roll-up side curtains"
                  className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                    physics.climate.ventOpen
                      ? 'bg-light-secondary text-light-on-secondary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Vent
                </button>
                <button
                  type="button"
                  aria-pressed={physics.climate.shadeActive}
                  onClick={onToggleShade}
                  title="Overhead Aluminet screen (50% day shade / night thermal energy blanket)"
                  className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                    physics.climate.shadeActive
                      ? 'bg-light-secondary text-light-on-secondary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {physics.climate.thermalBlanketActive ? 'Blanket' : 'Shade'}
                </button>
                <button
                  type="button"
                  aria-pressed={physics.climate.fansActive}
                  onClick={onToggleFan}
                  title="Exhaust cooling fans & cellulose pad wall"
                  className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                    physics.climate.fansActive
                      ? 'bg-light-secondary text-light-on-secondary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Fans
                </button>
                <button
                  type="button"
                  aria-pressed={physics.climate.hafActive}
                  onClick={onToggleHaf}
                  title="Horizontal Airflow (HAF) overhead stirring fans equalizing temperature across beds"
                  className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                    physics.climate.hafActive
                      ? 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  HAF
                </button>
                <button
                  type="button"
                  aria-pressed={physics.climate.foggerActive}
                  onClick={onToggleFogger}
                  title="High-pressure evaporative cooling mist foggers"
                  className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                    physics.climate.foggerActive
                      ? 'bg-light-secondary text-light-on-secondary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Mist
                </button>
                <button
                  type="button"
                  aria-pressed={physics.climate.growLightActive}
                  onClick={onToggleGrowLight}
                  title="Full-spectrum horticultural LED bars"
                  className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                    physics.climate.growLightActive
                      ? 'bg-light-secondary text-light-on-secondary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Lights
                </button>
                <button
                  type="button"
                  aria-pressed={physics.climate.co2DosingActive}
                  onClick={onToggleCo2}
                  title="CO2 canister enrichment toward 900 ppm when vents & fans are closed"
                  className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                    physics.climate.co2DosingActive
                      ? physics.climate.ventOpen || physics.climate.fansActive
                        ? 'bg-light-secondary text-light-on-secondary'
                        : 'bg-light-primary text-light-on-primary'
                      : 'text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  CO₂
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-3 font-mono text-mono-sm text-light-on-surface-variant">
                <span>
                  DLI <strong className="text-light-primary font-normal">{physics.climate.dliMolSqM}</strong> mol/m²d
                </span>
                <span>
                  GDD <strong className="text-light-on-surface font-normal">{physics.gddAccum}</strong> °C·d
                </span>
                <span>
                  Wind <strong className="text-light-on-surface font-normal">{physics.climate.windMs}</strong> m/s
                  {physics.climate.rainMmHr > 0 ? ` · Rain ${physics.climate.rainMmHr} mm/h` : ''}
                </span>
                <span>
                  Pad→Fan <strong className="text-light-on-surface font-normal">{physics.climate.padSideTempC}–{physics.climate.fanSideTempC}°C</strong>
                </span>
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <label className="flex items-center gap-3">
              <span className="font-label text-label-sm text-light-on-surface-variant shrink-0">
                Time of Day
              </span>
              <input
                type="range"
                aria-label="Time of day"
                min={0}
                max={24}
                step={0.25}
                value={physics.climate.solarHour}
                onChange={(e) => onScrubSolarHour(Number(e.target.value))}
                className="agri-slider agri-slider-amber flex-1 cursor-pointer"
              />
              <span className="font-mono text-mono-sm text-light-secondary shrink-0 w-16 text-right">
                {formatSolarClock(physics.climate.solarHour)}
              </span>
            </label>

            <label className="flex items-center gap-3">
              <span className="font-label text-label-sm text-light-on-surface-variant shrink-0">
                Crop Day
              </span>
              <input
                type="range"
                aria-label="Crop growth day timeline"
                min={0}
                max={calendar.cycleDays}
                value={Math.round(physics.daysAfterTransplant)}
                onChange={(e) => onScrubCropDay(Number(e.target.value))}
                className="agri-slider flex-1 cursor-pointer"
              />
              <span className="font-mono text-mono-sm text-light-primary shrink-0 w-16 text-right">
                Day {Math.round(physics.daysAfterTransplant)}
              </span>
            </label>
          </div>
        </div>
      )}

      {/* Unobstructed Interactive 3D Canvas + Docked Camera Strip */}
      <div className="flex flex-col rounded-sm overflow-hidden border border-light-outline-variant bg-light-surface-container-low">
        <div
          className={`relative w-full ${
            isExpanded
              ? 'h-[390px] sm:h-[500px] lg:h-[calc(100vh-250px)] min-h-[420px] max-h-[700px]'
              : 'h-[330px] sm:h-[430px] lg:h-[calc(100vh-335px)] min-h-[370px] max-h-[550px]'
          }`}
        >
          <div id="agri-3d-mount" ref={mountRef} className="w-full h-full" />

          {webglError && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-light-surface-container-low p-6 text-center">
              <span className="material-symbols-outlined text-headline-md text-light-primary">
                view_in_ar
              </span>
              <p className="font-title text-title-md text-light-on-surface">
                3D view unavailable in this browser
              </p>
              <p className="font-body text-body-md text-light-on-surface-variant max-w-md">
                Live simulation data remains active. Root moisture is {physics.loamVwc}%.
              </p>
            </div>
          )}

          {/* Contextual Desktop Floating Inspector (only shown when a probe or plant is selected) */}
          {hudVisible && hasSelection && (
            <div
              className={`hidden sm:flex absolute top-3 left-3 w-72 p-3 rounded bg-[#111613]/94 border flex-col gap-2 ${
                selectedSensor ? 'border-light-primary' : 'border-light-secondary'
              }`}
            >
              {renderInspectorBody()}
            </div>
          )}
        </div>

        {/* Mobile-Docked Active Inspector (keeps mobile 3D view clear) */}
        {hudVisible && hasSelection && (
          <div
            className={`sm:hidden p-3 bg-[#111613] border-t flex flex-col gap-2 ${
              selectedSensor ? 'border-light-primary' : 'border-light-secondary'
            }`}
          >
            {renderInspectorBody()}
          </div>
        )}

        {/* Single-Row Docked Camera, Quick-Inspect & Overlay Bar */}
        <div
          role="toolbar"
          aria-label="Camera and inspection controls"
          className="flex flex-wrap items-center justify-between gap-2 px-3 py-1.5 bg-light-surface-container-lowest border-t border-light-outline-variant"
        >
          {/* Left: Quick Sensor/Plant Inspection Triggers */}
          <div className="flex items-center gap-1.5">
            {simState.showSensors && (
              <button
                type="button"
                onClick={() => sceneRef.current?.selectSensorById('S-02')}
                className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out cursor-pointer whitespace-nowrap shrink-0 ${
                  selectedSensor
                    ? 'bg-light-surface-variant text-light-primary'
                    : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-primary'
                }`}
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  sensors
                </span>
                <span>Inspect Sensor</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => sceneRef.current?.stepPlantSelection(1)}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out cursor-pointer whitespace-nowrap shrink-0 ${
                selectedPlant
                  ? 'bg-light-surface-variant text-light-secondary'
                  : 'bg-light-surface-container-low text-light-on-surface-variant hover:text-light-secondary'
              }`}
            >
              <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                eco
              </span>
              <span>Inspect Plant</span>
            </button>
          </div>

          {/* Center: Camera Presets + Zoom */}
          <div className="flex items-center gap-1.5 overflow-x-auto max-w-full">
            <div role="group" aria-label="Camera angle" className="flex items-center gap-0.5 shrink-0">
              {CAMERA_PRESETS.map((preset) => {
                const active = activeCamPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handlePresetClick(preset.id)}
                    className={`px-2 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer ${
                      active
                        ? 'bg-light-surface-variant text-light-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {preset.label}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={handleFocusActive}
                title={selectedPlant || selectedSensor ? 'Focus camera on selected object' : 'Center farm camera'}
                className="px-2 py-1 rounded-sm font-label text-label-sm text-light-secondary hover:bg-light-surface-variant transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer"
              >
                Focus
              </button>
            </div>

            <span className="w-px h-4 bg-light-outline-variant shrink-0" aria-hidden="true" />

            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                id="zoom-out-btn"
                aria-label="Zoom out"
                onClick={() => sceneRef.current?.zoomOut()}
                className="inline-flex items-center justify-center w-7 h-7 rounded-sm text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-body-md">remove</span>
              </button>
              <button
                type="button"
                id="zoom-in-btn"
                aria-label="Zoom in"
                onClick={() => sceneRef.current?.zoomIn()}
                className="inline-flex items-center justify-center w-7 h-7 rounded-sm text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container cursor-pointer"
              >
                <span className="material-symbols-outlined text-body-md">add</span>
              </button>
              <button
                type="button"
                id="reset-cam-btn"
                aria-label="Reset camera"
                onClick={handleReset}
                className="px-2 py-1 rounded-sm font-label text-label-sm text-light-on-surface-variant hover:text-light-on-surface hover:bg-light-surface-container whitespace-nowrap shrink-0 cursor-pointer"
              >
                Reset
              </button>
            </div>
          </div>

          {/* Right: HUD Inspector Toggle */}
          <button
            type="button"
            onClick={() => setHudVisible((prev) => !prev)}
            title="Show or hide 3D inspector overlay (H)"
            aria-label={hudVisible ? 'Hide inspector card' : 'Show inspector card'}
            className="hidden sm:inline-flex items-center gap-1 px-2 py-1 rounded-sm font-label text-label-sm text-light-on-surface-variant hover:text-light-primary hover:bg-light-surface-container transition-colors duration-150 ease-out whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="material-symbols-outlined text-body-md" aria-hidden="true">
              {hudVisible ? 'visibility_off' : 'visibility'}
            </span>
            <span>{hudVisible ? 'Hide Card' : 'Show Card'}</span>
          </button>
        </div>
      </div>

      {/* Live Telemetry Summary Strip */}
      <footer className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1.5 tabular-nums">
        <div className="flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            {isNft ? 'Root Mat Moisture' : 'Root Moisture'}
          </span>
          <div className="flex items-baseline gap-2">
            <span id="moisture-readout" className="font-mono text-title-md text-light-primary">
              {physics.loamVwc}%
            </span>
            <span id="ai-status-readout" className={`font-label text-label-sm ${healthColorClass}`}>
              {healthLabel}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Climate &amp; Air
          </span>
          <div className="flex items-baseline gap-2 font-mono text-mono-md">
            <span className="text-light-on-surface">
              {physics.climate.tempC}°C · {physics.climate.rhPct}%
            </span>
            <span className={`font-label text-label-sm ${vpdColorClass}`}>
              {vpdStatus.label}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Crop Stage
          </span>
          <div className="flex items-baseline gap-2 font-mono text-mono-md">
            <span className="text-light-on-surface">
              Day {Math.round(physics.daysAfterTransplant)}/{calendar.cycleDays}
            </span>
            <span className="font-body text-body-md text-light-on-surface-variant truncate">
              {physics.cropStageLabel}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-0.5">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            {isNft ? 'Water Efficiency' : 'Efficiency & Drainage'}
          </span>
          <div className="flex items-baseline gap-2 font-mono text-mono-md">
            <span className="text-light-primary">{physics.efficiencyPct}%</span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              {isNft ? 'Closed loop' : `${physics.drainageMmHr} mm/h`}
            </span>
          </div>
        </div>
      </footer>

      {/* Live Real-Time Action Instruction Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5 border-t border-light-outline-variant font-body text-label-sm tabular-nums">
        {(() => {
          if (physics.healthState === 'DRY STRESS') {
            return (
              <span className="text-accent">
                Action: Moisture low ({physics.loamVwc}%) — set Watering to On or Auto now.
              </span>
            );
          }
          if (physics.rootOxygenPct < 55) {
            return (
              <span className="text-accent">
                Action: Low root O₂ ({physics.rootOxygenPct}%) — pause watering so pore air recovers.
              </span>
            );
          }
          if (physics.healthState === 'OVER-SATURATED' || (!isNft && physics.drainageMmHr > 0.6)) {
            return (
              <span className="text-light-secondary">
                Action: Draining {physics.drainageMmHr} mm/h ({physics.leachedNitrateG}g N lost) — switch Watering to Auto or lower flow.
              </span>
            );
          }
          if (physics.calciumStatus === 'Low Ca Flow') {
            return (
              <span className="text-light-secondary">
                Action: Low Ca uptake (VPD {physics.climate.vpdKpa} kPa) — boost airflow to prevent tipburn or rot.
              </span>
            );
          }
          if (physics.climate.co2DosingActive && (physics.climate.ventOpen || physics.climate.fansActive)) {
            return (
              <span className="text-light-secondary">
                Action: CO₂ dosing with vents/fans open ({physics.climate.co2Ppm} ppm) — close vents or switch to Auto.
              </span>
            );
          }
          if (physics.climate.vpdKpa > 1.5) {
            return (
              <span className="text-light-secondary">
                Action: Air too dry ({physics.climate.vpdKpa} kPa VPD) — open Shade, Fans, or Mist under Time &amp; Climate.
              </span>
            );
          }
          if (physics.climate.condensationGhr >= 6 || physics.climate.rhPct >= 86 || physics.climate.vpdKpa < 0.45) {
            return (
              <span className="text-light-secondary">
                Action: Glazing condensation ({physics.climate.condensationGhr} g/h · {physics.climate.rhPct}% RH) — open Vent, Fans, or HAF.
              </span>
            );
          }
          if (selectedSensor) {
            return (
              <span className="text-light-primary">
                Inspecting {selectedSensor.id} ({selectedSensor.moisturePct}% · {selectedSensor.matricKpa} kPa · O₂ {physics.rootOxygenPct}%) — click Focus or switch S-01–S-03.
              </span>
            );
          }
          if (selectedPlant) {
            return (
              <span className="text-light-secondary">
                Inspecting Bed {selectedPlant.bedIndex}-{selectedPlant.slotIndex} ({selectedPlant.turgorStatus} · Ca {physics.calciumStatus}) — use ← → to step plants or Focus.
              </span>
            );
          }
          if (!isNft && (simState.mode === 'soil' || simState.mode === 'moisture')) {
            return (
              <span className="text-light-on-surface-variant">
                Cutaway 0–60 cm active (Cyan = wetting front · Amber = drainage · O₂ {physics.rootOxygenPct}%) — adjust Slice Depth or Soil.
              </span>
            );
          }
          return (
            <span className="text-light-on-surface-variant">
              Nominal ({physics.loamVwc}% VWC · Photo {physics.photosynthesisUmol} µmol/m²s · CO₂ {physics.climate.co2Ppm} ppm) — click any plant or sensor.
            </span>
          );
        })()}
        <span className="hidden sm:inline text-light-on-surface-variant tabular-nums">
          {formatSolarClock(physics.climate.solarHour)} · {physics.climate.solarWm2} W/m² · DLI {physics.climate.dliMolSqM}
        </span>
      </div>
    </article>
  );
}
