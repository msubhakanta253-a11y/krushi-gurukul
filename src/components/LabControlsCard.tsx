import { useMemo, useState } from 'react';
import { computeProbeReadings, FARM_MODEL_PRESETS } from '../data/agronomyData';
import { CULTIVATION_PLANS, parseStageTargetEc } from '../simulation/cropCultivation';
import { buildSoilRetentionCurvePoints, SOIL_PROFILES } from '../simulation/soilPhysics';
import {
  ComparisonBaseline,
  DripMode,
  FertigationMode,
  PhysicsSnapshot,
  SeasonId,
  SimulationState,
  SoilTypeId,
} from '../types/classroom';

interface LabControlsCardProps {
  unitCode: string;
  simState: SimulationState;
  physics: PhysicsSnapshot;
  section?: 'controls' | 'charts' | 'all';
  baseline?: ComparisonBaseline | null;
  onToggleBaseline?: () => void;
  onDripModeChange: (mode: DripMode) => void;
  onTogglePulseIrrigation: () => void;
  onAutoMadChange: (madPct: number) => void;
  onFertigationModeChange: (mode: FertigationMode) => void;
  onTargetEcChange: (ec: number) => void;
  onRefillCistern: () => void;
  onSeasonChange: (seasonId: SeasonId) => void;
  onSoilChange: (soilType: SoilTypeId) => void;
  onFlowChange: (flow: number) => void;
  onDepthChange: (depth: number) => void;
  onToggleSensors: (checked: boolean) => void;
  onToggleRoots: (checked: boolean) => void;
  onApplyScenario: (scenario: 'heatwave' | 'storm' | 'leaching' | 'winter-night') => void;
  onResetLab: () => void;
}

const DRIP_OPTIONS: Array<{ id: DripMode; label: string }> = [
  { id: 'on', label: 'On' },
  { id: 'auto', label: 'Auto' },
  { id: 'off', label: 'Off' },
];

const FERTIGATION_OPTIONS: Array<{ id: FertigationMode; label: string }> = [
  { id: 'auto', label: 'Stage Auto' },
  { id: 'feed', label: 'Feed EC' },
  { id: 'flush', label: 'Flush' },
];

const SEASON_OPTIONS: Array<{ id: SeasonId; label: string }> = [
  { id: 'spring', label: 'Spring' },
  { id: 'summer', label: 'Summer' },
  { id: 'winter', label: 'Winter' },
];

const SOIL_OPTIONS: Array<{ id: SoilTypeId; label: string }> = [
  { id: 'sandy-loam', label: 'Sandy' },
  { id: 'silty-loam', label: 'Silty' },
  { id: 'clay-loam', label: 'Clay' },
];

export function LabControlsCard({
  unitCode,
  simState,
  physics,
  section = 'all',
  baseline = null,
  onToggleBaseline,
  onDripModeChange,
  onTogglePulseIrrigation,
  onAutoMadChange,
  onFertigationModeChange,
  onTargetEcChange,
  onRefillCistern,
  onSeasonChange,
  onSoilChange,
  onFlowChange,
  onDepthChange,
  onToggleSensors,
  onToggleRoots,
  onApplyScenario,
  onResetLab,
}: LabControlsCardProps) {
  const [chartTab, setChartTab] = useState<'moisture' | 'climate' | 'balance' | 'curve'>('moisture');
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const profile = SOIL_PROFILES[simState.soilType];
  const isNft = simState.modelId === 'hydroponic-nft';
  const preset =
    FARM_MODEL_PRESETS.find((p) => p.id === simState.modelId) ?? FARM_MODEL_PRESETS[0];
  const calendar = CULTIVATION_PLANS[simState.modelId];
  const activeStage =
    calendar.stages.find((s) => s.id === physics.cropStage) ?? calendar.stages[0];
  const stageEc = parseStageTargetEc(activeStage.targetEc);
  const ecInRange = physics.ecDsM >= stageEc.min - 0.1 && physics.ecDsM <= stageEc.max + 0.1;

  const retentionCurve = useMemo(
    () => buildSoilRetentionCurvePoints(simState.soilType),
    [simState.soilType],
  );

  const csvCell = (val: string | number) => {
    if (typeof val === 'number') return String(val);
    const safe = /^[=+\-@\t\r]/.test(val) ? `'${val}` : val;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const handleExportCsv = () => {
    const probes = computeProbeReadings(physics, simState);
    const rows = [
      [
        'Unit',
        'DAT_Days',
        'GDD_accum',
        'CropStage',
        'SimHours',
        'SoilType',
        'ClimateMode',
        'Weather',
        'ClimateProfile',
        'SolarHour',
        'SolarElevation_deg',
        'CloudCover_Pct',
        'Wind_mS',
        'Rain_mmHr',
        'RainHarvest_L',
        'OutsideTemp_C',
        'Temp_C',
        'PadSideTemp_C',
        'FanSideTemp_C',
        'DewPoint_C',
        'RH_Pct',
        'VPD_kPa',
        'PAR_umol',
        'DLI_molSqM',
        'CO2_ppm',
        'CO2_Dosing',
        'HAF_Fans',
        'ThermalBlanket',
        'LED_GrowLight',
        'Kc',
        'LAI',
        'Biomass_kgSqM',
        'DripMode',
        'PulseMode',
        'PulsePhase',
        'AutoTrigger_VWC',
        'FertigationMode',
        'TargetEC_dSm',
        'ValveActive',
        'DripFlow_LH',
        'SliceDepth_CM',
        'TopsoilVWC_Pct',
        'LoamVWC_Pct',
        'SubsoilVWC_Pct',
        'MatricPotential_kPa',
        'RootEC_dSm',
        'Infiltration_mmHr',
        'ETc_mmHr',
        'Drainage_mmHr',
        'LeachedNitrate_g',
        'Efficiency_Pct',
        'RootO2_Pct',
        'Root_pH',
        'Photosynthesis_umol',
        'CalciumFlow',
        'Condensation_gHr',
        'ProbeID',
        'ProbeZone',
        'ProbeVWC_Pct',
        'ProbeMatric_kPa',
        'ProbeEC_dSm',
      ].join(','),
      ...probes.map((p) =>
        [
          unitCode,
          Math.round(physics.daysAfterTransplant),
          physics.gddAccum,
          physics.cropStageLabel,
          physics.simHours.toFixed(2),
          isNft ? 'Soilless NFT' : profile.name,
          simState.climateMode,
          simState.weatherId,
          simState.climateProfileId,
          physics.climate.solarHour,
          physics.climate.solarElevationDeg,
          physics.climate.cloudCoverPct,
          physics.climate.windMs,
          physics.climate.rainMmHr,
          physics.rainHarvestLiters,
          physics.climate.outsideTempC,
          physics.climate.tempC,
          physics.climate.padSideTempC,
          physics.climate.fanSideTempC,
          physics.climate.dewPointC,
          physics.climate.rhPct,
          physics.climate.vpdKpa,
          physics.climate.parUmol,
          physics.climate.dliMolSqM,
          physics.climate.co2Ppm,
          physics.climate.co2DosingActive ? 'ON' : 'OFF',
          physics.climate.hafActive ? 'ON' : 'OFF',
          physics.climate.thermalBlanketActive ? 'ON' : 'OFF',
          physics.climate.growLightActive ? 'ON' : 'OFF',
          physics.activeKc,
          physics.lai,
          physics.biomassKgSqM,
          simState.dripMode,
          simState.pulseIrrigation ? 'ON' : 'OFF',
          physics.pulsePhase,
          physics.autoTriggerVwc,
          simState.fertigationMode,
          physics.activeTargetEc,
          physics.irrigationActive ? 'ON' : 'OFF',
          simState.flow.toFixed(1),
          simState.depth,
          physics.topsoilVwc,
          physics.loamVwc,
          physics.subsoilVwc,
          physics.matricKpa,
          physics.ecDsM,
          physics.infiltrationMmHr,
          physics.etMmHr,
          physics.drainageMmHr,
          physics.leachedNitrateG,
          physics.efficiencyPct,
          physics.rootOxygenPct,
          physics.rootPh,
          physics.photosynthesisUmol,
          physics.calciumStatus,
          physics.climate.condensationGhr,
          p.id,
          p.zone,
          p.moisturePct,
          p.matricKpa,
          p.ecDsM,
        ]
          .map(csvCell)
          .join(','),
      ),
    ];
    const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `krushi-gurukul-${unitCode.toLowerCase().replace(/\s+/g, '-')}-data.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const horizonRows = isNft
    ? [
        { label: 'Supply Film', vwc: physics.topsoilVwc },
        { label: 'Root Mat', vwc: physics.loamVwc },
        { label: 'Return Sump', vwc: physics.subsoilVwc },
      ]
    : [
        { label: 'Topsoil', vwc: physics.topsoilVwc },
        { label: 'Root Zone', vwc: physics.loamVwc },
        { label: 'Subsoil', vwc: physics.subsoilVwc },
      ];

  const liveActionNote = isNft
    ? simState.fertigationMode === 'flush'
      ? `Flushing channels at 0.35 dS/m (root salinity ${physics.ecDsM} dS/m).`
      : simState.dripMode === 'auto'
        ? physics.irrigationActive
          ? `Pump ON (${physics.loamVwc}%) — refilling root mat to 42.5%.`
          : physics.pulsePhase === 'pulse-soak'
            ? `Pulse soak rest (${physics.loamVwc}%) — resuming next 10m cycle.`
            : `Pump STANDBY (${physics.loamVwc}%) — resumes below ${physics.autoTriggerVwc}%.`
        : simState.dripMode === 'off'
          ? `Pump OFF (${physics.loamVwc}%) — switch to Auto before roots dry.`
          : `Closed film circulating (${physics.loamVwc}% · EC ${physics.ecDsM} dS/m) with zero runoff.`
    : simState.fertigationMode === 'flush'
      ? `Salt flush active (0.35 dS/m) — leaching excess salts (${physics.topsoilEc}→${physics.loamEc} dS/m).`
      : physics.healthState === 'DRY STRESS'
        ? `Alert: Root moisture low (${physics.loamVwc}% vs ${profile.pwpPct}% min) — set Watering to On or Auto.`
        : physics.rootOxygenPct < 55
          ? `Alert: Root pore O₂ low (${physics.rootOxygenPct}%) — pause watering so roots breathe.`
          : physics.healthState === 'OVER-SATURATED' || physics.drainageMmHr > 0.6
            ? `Alert: Losing ${physics.drainageMmHr} mm/h (${physics.leachedNitrateG}g N) — enable Auto or Pulse 10/20m.`
            : physics.calciumStatus === 'High Salt'
              ? `Alert: High root EC (${physics.ecDsM} dS/m) — switch Fertigation to Flush to protect roots.`
              : physics.calciumStatus === 'Low Ca Flow'
                ? `Alert: Low Ca flow — open fans gently to avoid tipburn.`
                : physics.pulsePhase === 'pulse-soak'
                  ? `Pulse soak (${physics.loamVwc}%) — capillary spread active before next 10m pulse.`
                  : simState.dripMode === 'auto'
                    ? physics.irrigationActive
                      ? `Auto irrigating (${physics.loamVwc}%) toward ${profile.fcPct}% ideal.`
                      : `Auto standby at ${physics.loamVwc}% (trigger ${physics.autoTriggerVwc}%) — O₂ ${physics.rootOxygenPct}%.`
                    : `On target (${physics.loamVwc}% vs ${profile.fcPct}% ideal · O₂ ${physics.rootOxygenPct}%) — test Pulse or Feed EC.`;

  const pts = physics.history;
  const maxY = 55;
  const minY = 5;
  const chartW = 280;
  const chartH = 78;
  const toY = (val: number) => {
    const clamped = Math.max(minY, Math.min(maxY, val));
    return chartH - ((clamped - minY) / (maxY - minY)) * chartH;
  };
  const buildSeriesPath = <T,>(arr: T[], pick: (p: T) => number) => {
    if (arr.length === 0) return '';
    if (arr.length === 1) {
      const y = pick(arr[0]).toFixed(1);
      return `M0,${y} L${chartW},${y}`;
    }
    return arr
      .map((p, idx) => {
        const x = (idx / (arr.length - 1)) * chartW;
        const y = pick(p);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };
  const fcY = toY(profile.fcPct);
  const pwpY = toY(profile.pwpPct);
  const startT = pts.length > 0 ? pts[0].t : 0;
  const endT = pts.length > 0 ? pts[pts.length - 1].t : 0;

  const cPts = physics.climateHistory ?? [];
  const toTempY = (val: number) => {
    const clamped = Math.max(10, Math.min(44, val));
    return chartH - ((clamped - 10) / 34) * chartH;
  };
  const toVpdY = (val: number) => {
    const clamped = Math.max(0, Math.min(2.4, val));
    return chartH - (clamped / 2.4) * chartH;
  };

  // Water Balance chart scale
  const maxFlux = Math.max(
    2.4,
    ...pts.map((p) => Math.max(p.infil ?? 0, p.et ?? 0, p.drain ?? 0)),
    ...(baseline?.historySnapshot ?? []).map((p) => p.drain ?? 0),
  );
  const toFluxY = (val: number) => {
    const clamped = Math.max(0, Math.min(maxFlux, val));
    return chartH - (clamped / maxFlux) * (chartH - 4);
  };

  // van Genuchten Retention Curve mapping (log10 suction 0.8..220 kPa -> x)
  const minLogKpa = Math.log10(0.8);
  const maxLogKpa = Math.log10(220);
  const toCurveX = (kpaAbs: number) => {
    const clamped = Math.max(0.8, Math.min(220, kpaAbs));
    return ((Math.log10(clamped) - minLogKpa) / (maxLogKpa - minLogKpa)) * chartW;
  };
  const retentionPath =
    retentionCurve.length === 0
      ? ''
      : retentionCurve
          .map((pt, idx) => `${idx === 0 ? 'M' : 'L'}${toCurveX(pt.kpaAbs).toFixed(1)},${toY(pt.vwcPct).toFixed(1)}`)
          .join(' ');
  const opKpaAbs = Math.max(0.8, Math.min(220, Math.abs(physics.matricKpa)));
  const opCurveX = toCurveX(opKpaAbs);
  const opCurveY = toY(physics.loamVwc);

  // Hover helpers
  const activeSeriesLen =
    chartTab === 'climate'
      ? cPts.length
      : chartTab === 'curve' && !isNft
        ? retentionCurve.length
        : pts.length;
  const clampedHover =
    hoverIdx !== null && activeSeriesLen > 0
      ? Math.max(0, Math.min(activeSeriesLen - 1, hoverIdx))
      : null;
  const hoverX =
    clampedHover !== null && activeSeriesLen > 1
      ? (clampedHover / (activeSeriesLen - 1)) * chartW
      : chartW / 2;

  const hoverHistoryPt = clampedHover !== null && pts[clampedHover] ? pts[clampedHover] : null;
  const hoverClimatePt = clampedHover !== null && cPts[clampedHover] ? cPts[clampedHover] : null;
  const hoverCurvePt =
    clampedHover !== null && retentionCurve[clampedHover] ? retentionCurve[clampedHover] : null;

  const handleSvgMouseMove = (len: number) => (e: React.MouseEvent<SVGSVGElement>) => {
    if (len <= 0) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const frac = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    setHoverIdx(Math.round(frac * (len - 1)));
  };

  // NFT Photosynthesis & PAR scale
  const maxPhoto = 32;
  const toPhotoY = (val: number) => chartH - (Math.max(0, Math.min(maxPhoto, val)) / maxPhoto) * (chartH - 4);
  const toParY = (val: number) => chartH - (Math.max(0, Math.min(1150, val)) / 1150) * (chartH - 4);

  const netKw = Number((physics.solarKw - physics.powerDrawKw).toFixed(2));
  const effDelta = baseline ? physics.efficiencyPct - baseline.efficiencyPct : 0;
  const nitrateDelta = baseline
    ? Number((physics.leachedNitrateG - baseline.leachedNitrateG).toFixed(2))
    : 0;

  const showControls = section === 'controls' || section === 'all';
  const showCharts = section === 'charts' || section === 'all';

  const valveStatusText =
    physics.pulsePhase === 'pulse-on'
      ? 'Pulse On'
      : physics.pulsePhase === 'pulse-soak'
        ? 'Soaking'
        : physics.irrigationActive
          ? 'Running'
          : 'Paused';

  return (
    <div className="flex flex-col gap-3.5">
      {/* Live Actionable Directive */}
      <p
        className={`font-body text-body-md leading-relaxed tabular-nums ${
          physics.healthState === 'DRY STRESS' || physics.calciumStatus === 'High Salt'
            ? 'text-accent'
            : physics.healthState === 'OVER-SATURATED' || (!isNft && physics.drainageMmHr > 0.6)
              ? 'text-light-secondary'
              : 'text-light-on-surface-variant'
        }`}
      >
        {liveActionNote}
      </p>

      {showControls && (
        <>
          {/* Watering Schedule, Pulse & Flow */}
          <div className="flex flex-col gap-2.5 pt-3 border-t border-light-outline-variant">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  {isNft ? 'Nutrient Pump' : 'Watering'}
                </span>
                <span
                  className={`font-mono text-mono-sm tabular-nums ${
                    physics.pulsePhase === 'pulse-soak'
                      ? 'text-light-secondary'
                      : 'text-light-primary'
                  }`}
                >
                  {valveStatusText}
                </span>
              </div>
              <div
                role="group"
                aria-label="Watering mode"
                className="grid grid-cols-3 gap-1 p-1 rounded-md bg-light-surface-container-low"
              >
                {DRIP_OPTIONS.map((opt) => {
                  const active = simState.dripMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      title={
                        opt.id === 'auto'
                          ? 'Waters automatically when the root zone reaches your % MAD trigger'
                          : undefined
                      }
                      onClick={() => onDripModeChange(opt.id)}
                      className={`py-1.5 rounded-sm font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap cursor-pointer ${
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

              <div className="flex items-center justify-between gap-2 pt-0.5">
                <button
                  type="button"
                  aria-pressed={simState.pulseIrrigation}
                  onClick={onTogglePulseIrrigation}
                  title="Cycles emitters 10m ON / 20m SOAK so capillary spread wets horizontally instead of leaching vertically"
                  className={`px-2.5 py-1 rounded-sm font-label text-label-sm border transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                    simState.pulseIrrigation
                      ? 'border-light-primary bg-light-surface-variant text-light-primary'
                      : 'border-light-outline-variant bg-light-surface-container-low text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  Pulse 10/20m: {simState.pulseIrrigation ? 'ON' : 'OFF'}
                </button>
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  {simState.dripMode === 'auto'
                    ? `Trig ${physics.autoTriggerVwc}%`
                    : simState.pulseIrrigation
                      ? 'Low-drain cycle'
                      : 'Steady flow'}
                </span>
              </div>
            </div>

            {simState.dripMode === 'auto' && (
              <label className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Auto Trigger (% Available Water)
                  </span>
                  <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                    {simState.autoMadPct}% ({physics.autoTriggerVwc}% VWC)
                  </span>
                </div>
                <input
                  type="range"
                  min={30}
                  max={85}
                  step={5}
                  value={simState.autoMadPct}
                  onChange={(e) => onAutoMadChange(Number(e.target.value))}
                  className="agri-slider w-full cursor-pointer"
                />
              </label>
            )}

            <label className="flex flex-col gap-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  Flow Rate
                </span>
                <span
                  id="flow-val"
                  className="font-mono text-mono-sm text-light-primary tabular-nums"
                >
                  {simState.flow.toFixed(1)} L/hr
                </span>
              </div>
              <input
                id="flow-slider"
                type="range"
                min={5}
                max={50}
                value={Math.round(simState.flow * 10)}
                onChange={(e) => onFlowChange(Number(e.target.value) / 10)}
                className="agri-slider w-full cursor-pointer"
              />
            </label>
          </div>

          {/* Fertigation Dosing & Flush Control */}
          <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant">
            <div className="flex items-center justify-between gap-2">
              <span className="font-label text-label-md text-light-on-surface">
                Fertigation &amp; EC
              </span>
              <span
                className={`font-mono text-mono-sm tabular-nums ${
                  simState.fertigationMode === 'flush'
                    ? 'text-light-primary'
                    : ecInRange
                      ? 'text-light-on-surface'
                      : 'text-accent'
                }`}
              >
                {simState.fertigationMode === 'flush'
                  ? '0.35 Flush'
                  : `Target ${physics.activeTargetEc} dS/m`}
              </span>
            </div>
            <div
              role="group"
              aria-label="Fertigation mode"
              className="grid grid-cols-3 gap-1 p-1 rounded-md bg-light-surface-container-low"
            >
              {FERTIGATION_OPTIONS.map((opt) => {
                const active = simState.fertigationMode === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    title={
                      opt.id === 'flush'
                        ? 'Feeds clean 0.35 dS/m water to leach accumulated root-zone salts'
                        : opt.id === 'feed'
                          ? 'Doses the custom nutrient EC setpoint below'
                          : 'Matches growth-stage recommended EC automatically'
                    }
                    onClick={() => onFertigationModeChange(opt.id)}
                    className={`py-1 rounded-sm font-label text-label-sm transition-colors duration-150 ease-out whitespace-nowrap cursor-pointer ${
                      active
                        ? opt.id === 'flush'
                          ? 'bg-light-secondary text-light-on-secondary'
                          : 'bg-light-primary text-light-on-primary'
                        : 'text-light-on-surface-variant hover:text-light-on-surface'
                    }`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>

            {simState.fertigationMode !== 'flush' && (
              <label className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-sm text-light-on-surface-variant">
                    Nutrient Dose EC
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface tabular-nums">
                    {simState.targetEc.toFixed(1)} dS/m (stage {activeStage.targetEc})
                  </span>
                </div>
                <input
                  type="range"
                  min={8}
                  max={32}
                  step={1}
                  value={Math.round(simState.targetEc * 10)}
                  onChange={(e) => onTargetEcChange(Number(e.target.value) / 10)}
                  className="agri-slider w-full cursor-pointer"
                />
              </label>
            )}
          </div>

          {/* Soil Type & Cutaway Depth (hidden for soilless NFT) */}
          {!isNft ? (
            <div className="flex flex-col gap-2.5 pt-3 border-t border-light-outline-variant">
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-light-on-surface">
                    Soil Type
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                    Ideal {profile.fcPct}%
                  </span>
                </div>
                <div
                  role="group"
                  aria-label="Soil type"
                  className="grid grid-cols-3 gap-1 p-1 rounded-md bg-light-surface-container-low"
                >
                  {SOIL_OPTIONS.map((opt) => {
                    const active = simState.soilType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onSoilChange(opt.id)}
                        className={`py-1.5 rounded-sm font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap cursor-pointer ${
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
              </div>

              <label className="flex flex-col gap-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-light-on-surface">
                    Cutaway Depth
                  </span>
                  <span
                    id="depth-val"
                    className="font-mono text-mono-sm text-light-primary tabular-nums"
                  >
                    {simState.depth} cm
                  </span>
                </div>
                <input
                  id="depth-slider"
                  type="range"
                  min={15}
                  max={60}
                  value={simState.depth}
                  onChange={(e) => onDepthChange(Number(e.target.value))}
                  className="agri-slider w-full cursor-pointer"
                />
              </label>
            </div>
          ) : (
            <div className="flex items-center justify-between gap-2 pt-3 border-t border-light-outline-variant font-body text-body-md">
              <span className="font-label text-label-md text-light-on-surface">Growing Medium</span>
              <span className="text-light-primary">Soilless Water Film</span>
            </div>
          )}

          {/* Season & Quick Scenarios (2x2 with Storm preset) */}
          <div className="flex flex-col gap-2.5 pt-3 border-t border-light-outline-variant">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  Season
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  Sun {physics.climate.solarElevationDeg}°
                </span>
              </div>
              <div
                role="group"
                aria-label="Solar season"
                className="grid grid-cols-3 gap-1 p-1 rounded-md bg-light-surface-container-low"
              >
                {SEASON_OPTIONS.map((opt) => {
                  const active = simState.seasonId === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onSeasonChange(opt.id)}
                      className={`py-1.5 rounded-sm font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap cursor-pointer ${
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
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="font-label text-label-md text-light-on-surface">
                Scenarios
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onApplyScenario('heatwave')}
                  title="Summer midday heatwave with automatic cooling"
                  className="px-2 py-1.5 rounded-sm bg-light-surface-container-low hover:bg-light-surface-container font-label text-label-sm text-light-on-surface-variant hover:text-light-secondary transition-colors duration-150 cursor-pointer truncate"
                >
                  Heatwave
                </button>
                <button
                  type="button"
                  onClick={() => onApplyScenario('storm')}
                  title="Monsoon storm with 3D rain streaks, roof rainwater tank harvesting, and ridge vent protection"
                  className="px-2 py-1.5 rounded-sm bg-light-surface-container-low hover:bg-light-surface-container font-label text-label-sm text-light-on-surface-variant hover:text-light-primary transition-colors duration-150 cursor-pointer truncate"
                >
                  Rainy Storm
                </button>
                <button
                  type="button"
                  onClick={() => onApplyScenario('leaching')}
                  title="High water flow in sandy soil showing nutrient runoff"
                  className="px-2 py-1.5 rounded-sm bg-light-surface-container-low hover:bg-light-surface-container font-label text-label-sm text-light-on-surface-variant hover:text-light-secondary transition-colors duration-150 cursor-pointer truncate"
                >
                  Over-Water
                </button>
                <button
                  type="button"
                  onClick={() => onApplyScenario('winter-night')}
                  title="Cold winter night with grow lights and thermal blanket"
                  className="px-2 py-1.5 rounded-sm bg-light-surface-container-low hover:bg-light-surface-container font-label text-label-sm text-light-on-surface-variant hover:text-light-primary transition-colors duration-150 cursor-pointer truncate"
                >
                  Cold Night
                </button>
              </div>
            </div>
          </div>

          {/* 3D Overlays, Cistern Refill & Export */}
          <div className="flex flex-col gap-2.5 pt-3 border-t border-light-outline-variant">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-4">
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    id="toggle-sensors"
                    type="checkbox"
                    checked={simState.showSensors}
                    onChange={(e) => onToggleSensors(e.target.checked)}
                    className="rounded-sm border-light-outline-variant bg-light-surface-container-low text-light-primary accent-light-primary focus:ring-light-primary cursor-pointer"
                  />
                  <span className="font-label text-label-md text-light-on-surface">
                    Sensors
                  </span>
                </label>
                <label className="inline-flex items-center gap-2 cursor-pointer">
                  <input
                    id="toggle-roots"
                    type="checkbox"
                    checked={simState.showRoots}
                    onChange={(e) => onToggleRoots(e.target.checked)}
                    className="rounded-sm border-light-outline-variant bg-light-surface-container-low text-light-primary accent-light-primary focus:ring-light-primary cursor-pointer"
                  />
                  <span className="font-label text-label-md text-light-on-surface">
                    Roots
                  </span>
                </label>
              </div>
              <button
                type="button"
                onClick={onResetLab}
                className="font-label text-label-sm text-light-on-surface-variant hover:text-light-secondary transition-colors cursor-pointer"
              >
                Reset Lab
              </button>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={onRefillCistern}
                title={`Exterior Rain Tank: ${physics.cisternLevelPct}% — click to refill`}
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-sm border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary hover:text-light-primary font-label text-label-sm text-light-on-surface transition-colors duration-150 whitespace-nowrap cursor-pointer tabular-nums"
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  water_drop
                </span>
                <span>Tank {Math.round(physics.cisternLevelPct)}%</span>
              </button>

              <button
                type="button"
                onClick={handleExportCsv}
                title="Download live sensor & control readings as CSV"
                className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-sm border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary hover:text-light-primary font-label text-label-sm text-light-on-surface transition-colors duration-150 whitespace-nowrap cursor-pointer"
              >
                <span className="material-symbols-outlined text-body-md" aria-hidden="true">
                  download
                </span>
                <span>Export CSV</span>
              </button>
            </div>
          </div>
        </>
      )}

      {showCharts && (
        <>
          {/* 4-Tab Chart Switcher + Pin Compare */}
          <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant">
            <div className="flex items-center justify-between gap-2">
              <div
                role="group"
                aria-label="Chart dataset"
                className="grid grid-cols-4 gap-0.5 p-0.5 rounded-sm bg-light-surface-container-low flex-1"
              >
                {(
                  [
                    { id: 'moisture', label: 'Moisture' },
                    { id: 'climate', label: 'Climate' },
                    { id: 'balance', label: 'Balance' },
                    { id: 'curve', label: isNft ? 'Photo' : 'pF Curve' },
                  ] as const
                ).map((tab) => {
                  const active = chartTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => {
                        setChartTab(tab.id);
                        setHoverIdx(null);
                      }}
                      className={`py-1 rounded-sm font-label text-label-sm transition-colors duration-150 cursor-pointer whitespace-nowrap ${
                        active
                          ? tab.id === 'climate'
                            ? 'bg-light-secondary text-light-on-secondary'
                            : 'bg-light-primary text-light-on-primary'
                          : 'text-light-on-surface-variant hover:text-light-on-surface'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </div>

              {onToggleBaseline && (
                <button
                  type="button"
                  onClick={onToggleBaseline}
                  title="Pin current run as dashed ghost overlay to compare another soil or irrigation setting"
                  className={`px-2 py-1 rounded-sm font-label text-label-sm border transition-colors duration-150 cursor-pointer shrink-0 ${
                    baseline
                      ? 'border-light-primary text-light-primary bg-light-surface-variant'
                      : 'border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                  }`}
                >
                  {baseline ? 'Clear Pin' : 'Pin'}
                </button>
              )}
            </div>
          </div>

          {baseline && (
            <div className="p-2 rounded-sm bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1 tabular-nums">
              <div className="flex items-center justify-between gap-2 font-mono text-mono-sm">
                <span className="text-light-on-surface-variant truncate">vs {baseline.label}</span>
                <span className={effDelta >= 0 ? 'text-light-primary' : 'text-accent'}>
                  {effDelta >= 0 ? `+${effDelta}%` : `${effDelta}%`} eff.
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 font-mono text-mono-sm text-light-on-surface-variant">
                <span>
                  VWC: {baseline.loamVwc}% → {physics.loamVwc}%
                </span>
                <span className={nitrateDelta <= 0 ? 'text-light-primary' : 'text-accent'}>
                  {nitrateDelta <= 0 ? `${nitrateDelta}g` : `+${nitrateDelta}g`} N
                </span>
              </div>
            </div>
          )}

          {chartTab === 'moisture' && (
            <>
              {/* Moisture by Layer */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 font-mono text-mono-sm tabular-nums">
                  <span className="font-label text-label-md text-light-on-surface">
                    {isNft ? 'Channel Moisture' : 'Moisture by Layer'}
                  </span>
                  <span className="text-light-primary">{physics.efficiencyPct}% efficient</span>
                </div>
                <div className="flex flex-col gap-2">
                  {horizonRows.map((row) => {
                    const denom = isNft ? 46 : profile.satPct;
                    const barPct = Math.max(0, Math.min(100, Math.round((row.vwc / denom) * 100)));
                    const fcLinePct = Math.round((profile.fcPct / denom) * 100);
                    return (
                      <div key={row.label} className="flex items-center gap-3">
                        <span className="w-24 font-body text-body-md text-light-on-surface-variant shrink-0">
                          {row.label}
                        </span>
                        <div className="relative flex-1 h-2 rounded-sm bg-light-surface-container-high overflow-hidden">
                          <div
                            className={`h-full transition-all duration-150 ${
                              !isNft && row.vwc > profile.fcPct + 3
                                ? 'bg-light-secondary'
                                : 'bg-light-primary'
                            }`}
                            style={{ width: `${barPct}%` }}
                          />
                          {!isNft && (
                            <div
                              title={`Ideal Moisture (${profile.fcPct}%)`}
                              className="absolute top-0 bottom-0 w-0.5 bg-light-on-surface opacity-70"
                              style={{ left: `${fcLinePct}%` }}
                            />
                          )}
                        </div>
                        <span className="w-12 text-right font-mono text-mono-sm text-light-on-surface tabular-nums">
                          {row.vwc}%
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Live Moisture Trend Chart with Crosshair & Baseline Ghost */}
              <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant">
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="font-label text-label-md text-light-on-surface">
                    Moisture Over Time
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    {hoverHistoryPt
                      ? `${hoverHistoryPt.t.toFixed(1)}h · ${hoverHistoryPt.loam}%`
                      : `${startT.toFixed(1)}–${endT.toFixed(1)} hrs`}
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-20 overflow-visible cursor-crosshair"
                  role="img"
                  aria-label="Live soil moisture trend chart"
                  onMouseLeave={() => setHoverIdx(null)}
                  onMouseMove={handleSvgMouseMove(pts.length)}
                >
                  {!isNft && (
                    <>
                      <line
                        x1={0}
                        y1={fcY}
                        x2={chartW}
                        y2={fcY}
                        stroke="#5EEAD4"
                        strokeOpacity={0.35}
                        strokeDasharray="3 3"
                        strokeWidth={1}
                      />
                      <line
                        x1={0}
                        y1={pwpY}
                        x2={chartW}
                        y2={pwpY}
                        stroke="#FB923C"
                        strokeOpacity={0.35}
                        strokeDasharray="3 3"
                        strokeWidth={1}
                      />
                    </>
                  )}
                  {baseline && baseline.historySnapshot.length > 0 && (
                    <path
                      d={buildSeriesPath(baseline.historySnapshot, (p) => toY(p.loam))}
                      fill="none"
                      stroke="#A7C4B5"
                      strokeOpacity={0.55}
                      strokeDasharray="4 3"
                      strokeWidth={1.3}
                    />
                  )}
                  <path
                    d={buildSeriesPath(pts, (p) => toY(p.sub))}
                    fill="none"
                    stroke="#6E8A7B"
                    strokeWidth={1.5}
                  />
                  <path
                    d={buildSeriesPath(pts, (p) => toY(p.top))}
                    fill="none"
                    stroke="#FB923C"
                    strokeWidth={1.5}
                  />
                  <path
                    d={buildSeriesPath(pts, (p) => toY(p.loam))}
                    fill="none"
                    stroke="#5EEAD4"
                    strokeWidth={2}
                  />
                  {hoverHistoryPt && (
                    <g>
                      <line
                        x1={hoverX}
                        y1={0}
                        x2={hoverX}
                        y2={chartH}
                        stroke="#ECFDF5"
                        strokeOpacity={0.35}
                        strokeWidth={1}
                      />
                      <circle cx={hoverX} cy={toY(hoverHistoryPt.top)} r={2.6} fill="#FB923C" />
                      <circle cx={hoverX} cy={toY(hoverHistoryPt.loam)} r={3.2} fill="#5EEAD4" />
                    </g>
                  )}
                </svg>
                <div className="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  <span>
                    {hoverHistoryPt
                      ? `T ${hoverHistoryPt.top}% · R ${hoverHistoryPt.loam}% · S ${hoverHistoryPt.sub}%`
                      : isNft
                        ? '— Root · — Film · — Sump'
                        : '— Root · — Top · — Sub'}
                  </span>
                  <span>
                    {baseline ? '-- Pin · ' : ''}
                    {isNft ? `EC ${physics.ecDsM}` : `FC ${profile.fcPct}%`}
                  </span>
                </div>
              </div>
            </>
          )}

          {chartTab === 'climate' && (
            <>
              {/* Live Temp & VPD Chart with Hover Crosshair */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="font-label text-label-md text-light-on-surface">
                    Temp &amp; VPD
                  </span>
                  <span className="font-mono text-mono-sm text-light-secondary">
                    {hoverClimatePt
                      ? `${hoverClimatePt.t.toFixed(1)}h · ${hoverClimatePt.tempC}°C · ${hoverClimatePt.vpdKpa} kPa`
                      : `${physics.climate.tempC}°C · ${physics.climate.vpdKpa} kPa`}
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-20 overflow-visible cursor-crosshair"
                  role="img"
                  aria-label="Live greenhouse temperature and VPD trend chart"
                  onMouseLeave={() => setHoverIdx(null)}
                  onMouseMove={handleSvgMouseMove(cPts.length)}
                >
                  <rect
                    x={0}
                    y={toVpdY(1.2)}
                    width={chartW}
                    height={Math.max(2, toVpdY(0.7) - toVpdY(1.2))}
                    fill="#5EEAD4"
                    fillOpacity={0.1}
                  />
                  <path
                    d={buildSeriesPath(cPts, (p) => toTempY(p.outsideTempC))}
                    fill="none"
                    stroke="#6E8A7B"
                    strokeDasharray="3 3"
                    strokeWidth={1.4}
                  />
                  <path
                    d={buildSeriesPath(cPts, (p) => toTempY(p.tempC))}
                    fill="none"
                    stroke="#FB923C"
                    strokeWidth={2}
                  />
                  <path
                    d={buildSeriesPath(cPts, (p) => toVpdY(p.vpdKpa))}
                    fill="none"
                    stroke="#5EEAD4"
                    strokeWidth={1.8}
                  />
                  {hoverClimatePt && (
                    <g>
                      <line
                        x1={hoverX}
                        y1={0}
                        x2={hoverX}
                        y2={chartH}
                        stroke="#ECFDF5"
                        strokeOpacity={0.35}
                        strokeWidth={1}
                      />
                      <circle cx={hoverX} cy={toTempY(hoverClimatePt.tempC)} r={3} fill="#FB923C" />
                      <circle cx={hoverX} cy={toVpdY(hoverClimatePt.vpdKpa)} r={3} fill="#5EEAD4" />
                    </g>
                  )}
                </svg>
                <div className="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  <span>
                    {hoverClimatePt
                      ? `Out ${hoverClimatePt.outsideTempC}°C · RH ${hoverClimatePt.rhPct}%`
                      : '— Inside °C · -- Out · — VPD'}
                  </span>
                  <span>DLI {physics.climate.dliMolSqM} · PAR {hoverClimatePt ? hoverClimatePt.parUmol : physics.climate.parUmol}</span>
                </div>
              </div>

              {/* Off-Grid Solar PV, Rainwater Harvest, DLI/GDD & Axial Microclimate */}
              <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant tabular-nums">
                <div className="flex items-center justify-between font-mono text-mono-sm">
                  <span className="text-light-on-surface-variant">Solar PV vs Load</span>
                  <span className={netKw >= 0 ? 'text-light-primary' : 'text-light-secondary'}>
                    {physics.solarKw} / {physics.powerDrawKw} kW
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono text-mono-sm">
                  <span className="text-light-on-surface-variant">Rainwater Cistern</span>
                  <span className="text-light-primary">
                    {physics.cisternLevelPct}% (+{physics.rainHarvestLiters} L)
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono text-mono-sm">
                  <span className="text-light-on-surface-variant">DLI · Thermal GDD</span>
                  <span className="text-light-on-surface">
                    {physics.climate.dliMolSqM} mol/m²d · {physics.gddAccum} °C·d
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono text-mono-sm">
                  <span className="text-light-on-surface-variant">CO₂ · Pad→Fan °C</span>
                  <span className="text-light-on-surface">
                    {physics.climate.co2Ppm} ppm · {physics.climate.padSideTempC}–{physics.climate.fanSideTempC}°C
                  </span>
                </div>
              </div>
            </>
          )}

          {chartTab === 'balance' && (
            <>
              {/* Water & Nutrient Flux Balance Chart */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="font-label text-label-md text-light-on-surface">
                    Water Flux (mm/h)
                  </span>
                  <span className="font-mono text-mono-sm text-light-primary">
                    {hoverHistoryPt
                      ? `${hoverHistoryPt.t.toFixed(1)}h · In ${hoverHistoryPt.infil ?? 0}`
                      : `In ${physics.infiltrationMmHr} · Drain ${physics.drainageMmHr}`}
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-20 overflow-visible cursor-crosshair"
                  role="img"
                  aria-label="Infiltration, crop evapotranspiration, and deep drainage flux chart"
                  onMouseLeave={() => setHoverIdx(null)}
                  onMouseMove={handleSvgMouseMove(pts.length)}
                >
                  <line
                    x1={0}
                    y1={toFluxY(0)}
                    x2={chartW}
                    y2={toFluxY(0)}
                    stroke="#33443A"
                    strokeWidth={1}
                  />
                  {baseline && baseline.historySnapshot.length > 0 && (
                    <path
                      d={buildSeriesPath(baseline.historySnapshot, (p) => toFluxY(p.drain ?? 0))}
                      fill="none"
                      stroke="#A7C4B5"
                      strokeOpacity={0.55}
                      strokeDasharray="4 3"
                      strokeWidth={1.3}
                    />
                  )}
                  <path
                    d={buildSeriesPath(pts, (p) => toFluxY(p.et ?? physics.etMmHr))}
                    fill="none"
                    stroke="#86EFAC"
                    strokeWidth={1.6}
                  />
                  <path
                    d={buildSeriesPath(pts, (p) => toFluxY(p.drain ?? physics.drainageMmHr))}
                    fill="none"
                    stroke="#FB923C"
                    strokeWidth={1.8}
                  />
                  <path
                    d={buildSeriesPath(pts, (p) => toFluxY(p.infil ?? physics.infiltrationMmHr))}
                    fill="none"
                    stroke="#5EEAD4"
                    strokeWidth={2}
                  />
                  {hoverHistoryPt && (
                    <g>
                      <line
                        x1={hoverX}
                        y1={0}
                        x2={hoverX}
                        y2={chartH}
                        stroke="#ECFDF5"
                        strokeOpacity={0.35}
                        strokeWidth={1}
                      />
                      <circle
                        cx={hoverX}
                        cy={toFluxY(hoverHistoryPt.infil ?? physics.infiltrationMmHr)}
                        r={3}
                        fill="#5EEAD4"
                      />
                      <circle
                        cx={hoverX}
                        cy={toFluxY(hoverHistoryPt.drain ?? physics.drainageMmHr)}
                        r={3}
                        fill="#FB923C"
                      />
                    </g>
                  )}
                </svg>
                <div className="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  <span>
                    {hoverHistoryPt
                      ? `ET ${hoverHistoryPt.et ?? physics.etMmHr} · Drain ${hoverHistoryPt.drain ?? physics.drainageMmHr}`
                      : '— Infil · — ETc · — Drain'}
                  </span>
                  <span>
                    {hoverHistoryPt?.nitrateG !== undefined
                      ? `${hoverHistoryPt.nitrateG}g N`
                      : `${physics.efficiencyPct}% eff.`}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 pt-3 border-t border-light-outline-variant tabular-nums">
                <div>
                  <span className="font-label text-label-sm text-light-on-surface-variant block">
                    Applied
                  </span>
                  <span className="font-mono text-mono-md text-light-on-surface">
                    {physics.appliedLiters} L
                  </span>
                </div>
                <div>
                  <span className="font-label text-label-sm text-light-on-surface-variant block">
                    Drained
                  </span>
                  <span className="font-mono text-mono-md text-light-secondary">
                    {physics.leachedLiters} L
                  </span>
                </div>
                <div>
                  <span className="font-label text-label-sm text-light-on-surface-variant block">
                    Nitrate Lost
                  </span>
                  <span className="font-mono text-mono-md text-light-secondary">
                    {physics.leachedNitrateG} g
                  </span>
                </div>
              </div>
            </>
          )}

          {chartTab === 'curve' && (
            <>
              {!isNft ? (
                <>
                  {/* van Genuchten Soil Water Retention (pF) Curve */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 tabular-nums">
                      <span className="font-label text-label-md text-light-on-surface">
                        {profile.name} Retention Curve
                      </span>
                      <span className="font-mono text-mono-sm text-light-primary">
                        {hoverCurvePt
                          ? `-${hoverCurvePt.kpaAbs} kPa · ${hoverCurvePt.vwcPct}%`
                          : `${physics.matricKpa} kPa · ${physics.loamVwc}%`}
                      </span>
                    </div>
                    <svg
                      viewBox={`0 0 ${chartW} ${chartH}`}
                      className="w-full h-20 overflow-visible cursor-crosshair"
                      role="img"
                      aria-label="van Genuchten soil water retention pF curve with live operating point"
                      onMouseLeave={() => setHoverIdx(null)}
                      onMouseMove={handleSvgMouseMove(retentionCurve.length)}
                    >
                      {/* Readily Available Water shaded band (PWP to FC) */}
                      <rect
                        x={0}
                        y={fcY}
                        width={chartW}
                        height={Math.max(2, pwpY - fcY)}
                        fill="#5EEAD4"
                        fillOpacity={0.08}
                      />
                      <line
                        x1={0}
                        y1={fcY}
                        x2={chartW}
                        y2={fcY}
                        stroke="#5EEAD4"
                        strokeOpacity={0.4}
                        strokeDasharray="3 3"
                        strokeWidth={1}
                      />
                      <line
                        x1={0}
                        y1={pwpY}
                        x2={chartW}
                        y2={pwpY}
                        stroke="#FB923C"
                        strokeOpacity={0.4}
                        strokeDasharray="3 3"
                        strokeWidth={1}
                      />
                      {/* Retention Curve */}
                      <path d={retentionPath} fill="none" stroke="#5EEAD4" strokeWidth={2} />
                      {/* Glowing Live Operating Point */}
                      <circle
                        cx={opCurveX}
                        cy={opCurveY}
                        r={6}
                        fill="#FB923C"
                        fillOpacity={0.28}
                      />
                      <circle
                        cx={opCurveX}
                        cy={opCurveY}
                        r={3.5}
                        fill="#FB923C"
                        stroke="#ECFDF5"
                        strokeWidth={1}
                      />
                      {hoverCurvePt && (
                        <g>
                          <line
                            x1={toCurveX(hoverCurvePt.kpaAbs)}
                            y1={0}
                            x2={toCurveX(hoverCurvePt.kpaAbs)}
                            y2={chartH}
                            stroke="#ECFDF5"
                            strokeOpacity={0.35}
                            strokeWidth={1}
                          />
                          <circle
                            cx={toCurveX(hoverCurvePt.kpaAbs)}
                            cy={toY(hoverCurvePt.vwcPct)}
                            r={2.8}
                            fill="#ECFDF5"
                          />
                        </g>
                      )}
                    </svg>
                    <div className="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                      <span>Wet -1 kPa</span>
                      <span>FC {profile.fcPct}% · PWP {profile.pwpPct}%</span>
                      <span>Dry -200 kPa</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-3 gap-2 pt-3 border-t border-light-outline-variant tabular-nums">
                    <div>
                      <span className="font-label text-label-sm text-light-on-surface-variant block">
                        Top/Root/Sub EC
                      </span>
                      <span className="font-mono text-mono-sm text-light-on-surface">
                        {physics.topsoilEc} / {physics.loamEc} / {physics.subsoilEc}
                      </span>
                    </div>
                    <div>
                      <span className="font-label text-label-sm text-light-on-surface-variant block">
                        Porosity Sat
                      </span>
                      <span className="font-mono text-mono-sm text-light-primary">
                        {profile.satPct}% VWC
                      </span>
                    </div>
                    <div>
                      <span className="font-label text-label-sm text-light-on-surface-variant block">
                        Auto Trigger
                      </span>
                      <span className="font-mono text-mono-sm text-light-secondary">
                        {physics.autoTriggerVwc}% VWC
                      </span>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Hydroponic NFT Photosynthesis & Light Curve */}
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2 tabular-nums">
                      <span className="font-label text-label-md text-light-on-surface">
                        Canopy Photosynthesis &amp; PAR
                      </span>
                      <span className="font-mono text-mono-sm text-light-primary">
                        {hoverHistoryPt
                          ? `${hoverHistoryPt.t.toFixed(1)}h · ${hoverHistoryPt.photo ?? physics.photosynthesisUmol} µmol`
                          : `${physics.photosynthesisUmol} µmol/m²s`}
                      </span>
                    </div>
                    <svg
                      viewBox={`0 0 ${chartW} ${chartH}`}
                      className="w-full h-20 overflow-visible cursor-crosshair"
                      role="img"
                      aria-label="NFT canopy photosynthesis and PAR irradiance history"
                      onMouseLeave={() => setHoverIdx(null)}
                      onMouseMove={handleSvgMouseMove(pts.length)}
                    >
                      <path
                        d={buildSeriesPath(pts, (p) => toParY(p.par ?? physics.climate.parUmol))}
                        fill="none"
                        stroke="#FB923C"
                        strokeWidth={1.6}
                      />
                      <path
                        d={buildSeriesPath(pts, (p) => toPhotoY(p.photo ?? physics.photosynthesisUmol))}
                        fill="none"
                        stroke="#86EFAC"
                        strokeWidth={2}
                      />
                      {hoverHistoryPt && (
                        <g>
                          <line
                            x1={hoverX}
                            y1={0}
                            x2={hoverX}
                            y2={chartH}
                            stroke="#ECFDF5"
                            strokeOpacity={0.35}
                            strokeWidth={1}
                          />
                          <circle
                            cx={hoverX}
                            cy={toPhotoY(hoverHistoryPt.photo ?? physics.photosynthesisUmol)}
                            r={3}
                            fill="#86EFAC"
                          />
                          <circle
                            cx={hoverX}
                            cy={toParY(hoverHistoryPt.par ?? physics.climate.parUmol)}
                            r={2.8}
                            fill="#FB923C"
                          />
                        </g>
                      )}
                    </svg>
                    <div className="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                      <span>
                        {hoverHistoryPt
                          ? `PAR ${hoverHistoryPt.par ?? physics.climate.parUmol} µmol`
                          : '— Photo µmol · — PAR'}
                      </span>
                      <span>DLI {physics.climate.dliMolSqM} · CO₂ {physics.climate.co2Ppm} ppm</span>
                    </div>
                  </div>
                </>
              )}
            </>
          )}

          {/* Live Crop & Nutrient Metrics */}
          <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4 pt-3 border-t border-light-outline-variant tabular-nums">
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">Yield</dt>
              <dd className="font-mono text-mono-md text-light-primary">
                {physics.biomassKgSqM} / {preset.targetYieldKgSqM} kg/m²
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">
                Photo · Root O₂
              </dt>
              <dd className="font-mono text-mono-md text-light-on-surface">
                {physics.photosynthesisUmol} µmol · {physics.rootOxygenPct}%
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">
                ETc · Ca Flow
              </dt>
              <dd className="font-mono text-mono-md text-light-on-surface">
                {physics.etMmHr} mm/h · {physics.calciumStatus === 'Optimal' ? 'Ca OK' : physics.calciumStatus}
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">
                Root EC · pH
              </dt>
              <dd className={`font-mono text-mono-md ${ecInRange ? 'text-light-primary' : 'text-accent'}`}>
                {physics.ecDsM} dS/m · {physics.rootPh}
              </dd>
            </div>
          </dl>
        </>
      )}
    </div>
  );
}
