import { useState } from 'react';
import { computeProbeReadings, FARM_MODEL_PRESETS } from '../data/agronomyData';
import { CULTIVATION_PLANS, parseStageTargetEc } from '../simulation/cropCultivation';
import { SOIL_PROFILES } from '../simulation/soilPhysics';
import {
  ComparisonBaseline,
  DripMode,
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
  onSeasonChange: (seasonId: SeasonId) => void;
  onSoilChange: (soilType: SoilTypeId) => void;
  onFlowChange: (flow: number) => void;
  onDepthChange: (depth: number) => void;
  onToggleSensors: (checked: boolean) => void;
  onToggleRoots: (checked: boolean) => void;
  onApplyScenario: (scenario: 'heatwave' | 'leaching' | 'winter-night') => void;
  onResetLab: () => void;
}

const DRIP_OPTIONS: Array<{ id: DripMode; label: string }> = [
  { id: 'on', label: 'On' },
  { id: 'auto', label: 'Auto' },
  { id: 'off', label: 'Off' },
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
  onSeasonChange,
  onSoilChange,
  onFlowChange,
  onDepthChange,
  onToggleSensors,
  onToggleRoots,
  onApplyScenario,
  onResetLab,
}: LabControlsCardProps) {
  const [chartTab, setChartTab] = useState<'moisture' | 'climate'>('moisture');
  const profile = SOIL_PROFILES[simState.soilType];
  const isNft = simState.modelId === 'hydroponic-nft';
  const preset =
    FARM_MODEL_PRESETS.find((p) => p.id === simState.modelId) ?? FARM_MODEL_PRESETS[0];
  const calendar = CULTIVATION_PLANS[simState.modelId];
  const activeStage =
    calendar.stages.find((s) => s.id === physics.cropStage) ?? calendar.stages[0];
  const stageEc = parseStageTargetEc(activeStage.targetEc);
  const ecInRange = physics.ecDsM >= stageEc.min - 0.1 && physics.ecDsM <= stageEc.max + 0.1;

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
        'CropStage',
        'SimHours',
        'SoilType',
        'ClimateMode',
        'SolarHour',
        'SolarElevation_deg',
        'OutsideTemp_C',
        'Temp_C',
        'DewPoint_C',
        'RH_Pct',
        'VPD_kPa',
        'PAR_umol',
        'CO2_ppm',
        'LED_GrowLight',
        'Kc',
        'LAI',
        'Biomass_kgSqM',
        'DripMode',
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
          physics.cropStageLabel,
          physics.simHours.toFixed(2),
          isNft ? 'Soilless NFT' : profile.name,
          simState.climateMode,
          physics.climate.solarHour,
          physics.climate.solarElevationDeg,
          physics.climate.outsideTempC,
          physics.climate.tempC,
          physics.climate.dewPointC,
          physics.climate.rhPct,
          physics.climate.vpdKpa,
          physics.climate.parUmol,
          physics.climate.co2Ppm,
          physics.climate.growLightActive ? 'ON' : 'OFF',
          physics.activeKc,
          physics.lai,
          physics.biomassKgSqM,
          simState.dripMode,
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

  const plainStatusNote = isNft
    ? simState.dripMode === 'auto'
      ? physics.irrigationActive
        ? 'Auto pump is topping up the root mat toward 42.5%.'
        : 'Auto pump is resting—root mat stays cleanly hydrated.'
      : 'Closed nutrient film is recirculating with zero water waste.'
    : simState.dripMode === 'auto'
      ? physics.irrigationActive
        ? `Auto watering is refilling the root zone up to ${profile.fcPct}%.`
        : `Auto resting (saving water)—turns back on if soil dries out.`
      : physics.healthState === 'OVER-SATURATED' || physics.drainageMmHr > 0.6
        ? `Too much water is draining below roots (${physics.leachedNitrateG} g nutrients lost). Try Auto mode or lower flow.`
        : physics.healthState === 'DRY STRESS'
          ? 'Soil is getting too dry—turn Water to On or Auto.'
          : 'Root moisture is in a healthy range with minimal runoff.';

  const pts = physics.history;
  const maxY = 55;
  const minY = 5;
  const chartW = 280;
  const chartH = 74;
  const toY = (val: number) => {
    const clamped = Math.max(minY, Math.min(maxY, val));
    return chartH - ((clamped - minY) / (maxY - minY)) * chartH;
  };
  const buildPath = (pick: (p: (typeof pts)[number]) => number) => {
    if (pts.length === 0) return '';
    if (pts.length === 1) {
      const y = toY(pick(pts[0])).toFixed(1);
      return `M0,${y} L${chartW},${y}`;
    }
    return pts
      .map((p, idx) => {
        const x = (idx / (pts.length - 1)) * chartW;
        const y = toY(pick(p));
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
  const buildClimatePath = (pick: (p: (typeof cPts)[number]) => number) => {
    if (cPts.length === 0) return '';
    if (cPts.length === 1) {
      const y = pick(cPts[0]).toFixed(1);
      return `M0,${y} L${chartW},${y}`;
    }
    return cPts
      .map((p, idx) => {
        const x = (idx / (cPts.length - 1)) * chartW;
        const y = pick(p);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };
  const netKw = Number((physics.solarKw - physics.powerDrawKw).toFixed(2));
  const effDelta = baseline ? physics.efficiencyPct - baseline.efficiencyPct : 0;
  const nitrateDelta = baseline
    ? Number((physics.leachedNitrateG - baseline.leachedNitrateG).toFixed(2))
    : 0;

  const showControls = section === 'controls' || section === 'all';
  const showCharts = section === 'charts' || section === 'all';

  return (
    <div className="flex flex-col gap-4">
      {/* Live Plain-English Summary */}
      <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
        {plainStatusNote}
      </p>

      {showControls && (
        <>
          {/* Watering Schedule & Flow */}
          <div className="flex flex-col gap-3 pt-3 border-t border-light-outline-variant">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  {isNft ? 'Nutrient Pump' : 'Watering'}
                </span>
                <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                  {physics.irrigationActive ? 'Running' : 'Paused'}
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
                          ? 'Waters automatically only when the root zone needs moisture'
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
            </div>

            <label className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  {isNft ? 'Pump Flow Rate' : 'Water Flow Rate'}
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

          {/* Soil Type & Cutaway Depth (hidden for soilless NFT) */}
          {!isNft ? (
            <div className="flex flex-col gap-3 pt-3 border-t border-light-outline-variant">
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

              <label className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-label text-label-md text-light-on-surface">
                    Soil Slice Depth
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

          {/* Season & Quick Scenarios */}
          <div className="flex flex-col gap-3 pt-3 border-t border-light-outline-variant">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-label text-label-md text-light-on-surface">
                  Season Weather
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
                Try a Scenario
              </span>
              <div className="grid grid-cols-3 gap-1.5">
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
                  onClick={() => onApplyScenario('leaching')}
                  title="High water flow in sandy soil showing nutrient runoff"
                  className="px-2 py-1.5 rounded-sm bg-light-surface-container-low hover:bg-light-surface-container font-label text-label-sm text-light-on-surface-variant hover:text-light-primary transition-colors duration-150 cursor-pointer truncate"
                >
                  Over-Water
                </button>
                <button
                  type="button"
                  onClick={() => onApplyScenario('winter-night')}
                  title="Cold winter night with grow lights and dew check"
                  className="px-2 py-1.5 rounded-sm bg-light-surface-container-low hover:bg-light-surface-container font-label text-label-sm text-light-on-surface-variant hover:text-light-primary transition-colors duration-150 cursor-pointer truncate"
                >
                  Cold Night
                </button>
              </div>
            </div>
          </div>

          {/* 3D Overlays & Actions */}
          <div className="flex flex-col gap-3 pt-3 border-t border-light-outline-variant">
            <div className="flex flex-wrap items-center gap-5">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  id="toggle-sensors"
                  type="checkbox"
                  checked={simState.showSensors}
                  onChange={(e) => onToggleSensors(e.target.checked)}
                  className="rounded-sm border-light-outline-variant bg-light-surface-container-low text-light-primary accent-light-primary focus:ring-light-primary cursor-pointer"
                />
                <span className="font-label text-label-md text-light-on-surface">
                  Show Sensors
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
                  Show Roots
                </span>
              </label>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={handleExportCsv}
                title="Download live sensor readings as a spreadsheet (CSV)"
                className="px-3 py-2 rounded-sm bg-light-surface-container-low hover:bg-light-surface-container font-label text-label-md text-light-on-surface transition-colors duration-150 ease-out whitespace-nowrap cursor-pointer"
              >
                Download CSV
              </button>
              <button
                type="button"
                onClick={onResetLab}
                title="Reset sliders and timers to defaults"
                className="px-3 py-2 rounded-sm bg-light-surface-container-low hover:bg-light-surface-container font-label text-label-md text-light-on-surface-variant hover:text-light-primary transition-colors duration-150 ease-out whitespace-nowrap cursor-pointer"
              >
                Reset Defaults
              </button>
            </div>
          </div>
        </>
      )}

      {showCharts && (
        <>
          {/* Moisture vs Climate Chart Switch */}
          <div className="flex items-center justify-between gap-2 pt-3 border-t border-light-outline-variant">
            <div
              role="group"
              aria-label="Chart dataset"
              className="grid grid-cols-2 gap-1 p-0.5 rounded-sm bg-light-surface-container-low"
            >
              <button
                type="button"
                aria-pressed={chartTab === 'moisture'}
                onClick={() => setChartTab('moisture')}
                className={`px-2.5 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 cursor-pointer ${
                  chartTab === 'moisture'
                    ? 'bg-light-primary text-light-on-primary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Soil &amp; Water
              </button>
              <button
                type="button"
                aria-pressed={chartTab === 'climate'}
                onClick={() => setChartTab('climate')}
                className={`px-2.5 py-1 rounded-sm font-label text-label-sm transition-colors duration-150 cursor-pointer ${
                  chartTab === 'climate'
                    ? 'bg-light-secondary text-light-on-secondary'
                    : 'text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                Climate &amp; Solar
              </button>
            </div>

            {onToggleBaseline && (
              <button
                type="button"
                onClick={onToggleBaseline}
                title="Pin current run to compare another soil or irrigation setting"
                className={`px-2 py-1 rounded-sm font-label text-label-sm border transition-colors duration-150 cursor-pointer ${
                  baseline
                    ? 'border-light-primary text-light-primary bg-light-surface-variant'
                    : 'border-light-outline-variant text-light-on-surface-variant hover:text-light-on-surface'
                }`}
              >
                {baseline ? 'Clear Pin' : 'Pin Compare'}
              </button>
            )}
          </div>

          {baseline && (
            <div className="p-2.5 rounded-sm bg-light-surface-container-low border border-light-outline-variant flex flex-col gap-1 tabular-nums">
              <div className="flex items-center justify-between gap-2 font-mono text-mono-sm">
                <span className="text-light-on-surface-variant">vs {baseline.label}</span>
                <span className={effDelta >= 0 ? 'text-light-primary' : 'text-accent'}>
                  {effDelta >= 0 ? `+${effDelta}%` : `${effDelta}%`} eff.
                </span>
              </div>
              <div className="flex items-center justify-between gap-2 font-mono text-mono-sm text-light-on-surface-variant">
                <span>
                  Moisture: {baseline.loamVwc}% → {physics.loamVwc}%
                </span>
                <span className={nitrateDelta <= 0 ? 'text-light-primary' : 'text-accent'}>
                  {nitrateDelta <= 0 ? `${nitrateDelta}g` : `+${nitrateDelta}g`} N loss
                </span>
              </div>
            </div>
          )}

          {chartTab === 'moisture' ? (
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

              {/* Live Moisture Trend Chart */}
              <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant">
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="font-label text-label-md text-light-on-surface">
                    Moisture Over Time
                  </span>
                  <span className="font-mono text-mono-sm text-light-on-surface-variant">
                    {startT.toFixed(1)}–{endT.toFixed(1)} hrs
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-20 overflow-visible"
                  role="img"
                  aria-label="Live soil moisture trend chart"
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
                  <path d={buildPath((p) => p.sub)} fill="none" stroke="#6E8A7B" strokeWidth={1.5} />
                  <path d={buildPath((p) => p.top)} fill="none" stroke="#FB923C" strokeWidth={1.5} />
                  <path d={buildPath((p) => p.loam)} fill="none" stroke="#5EEAD4" strokeWidth={2} />
                </svg>
                <div className="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  <span>{isNft ? '— Root · — Film · — Sump' : '— Root · — Top · — Sub'}</span>
                  <span>{isNft ? `Salinity ${physics.ecDsM}` : `Ideal ${profile.fcPct}%`}</span>
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Live Temp & VPD Chart */}
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 tabular-nums">
                  <span className="font-label text-label-md text-light-on-surface">
                    Temp &amp; Air Dryness (VPD)
                  </span>
                  <span className="font-mono text-mono-sm text-light-secondary">
                    {physics.climate.tempC}°C · {physics.climate.vpdKpa} kPa
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="w-full h-20 overflow-visible"
                  role="img"
                  aria-label="Live greenhouse temperature and VPD trend chart"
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
                    d={buildClimatePath((p) => toTempY(p.outsideTempC))}
                    fill="none"
                    stroke="#6E8A7B"
                    strokeDasharray="3 3"
                    strokeWidth={1.4}
                  />
                  <path
                    d={buildClimatePath((p) => toTempY(p.tempC))}
                    fill="none"
                    stroke="#FB923C"
                    strokeWidth={2}
                  />
                  <path
                    d={buildClimatePath((p) => toVpdY(p.vpdKpa))}
                    fill="none"
                    stroke="#5EEAD4"
                    strokeWidth={1.8}
                  />
                </svg>
                <div className="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  <span>— Inside °C · -- Out · — VPD</span>
                  <span>PAR {physics.climate.parUmol} µmol</span>
                </div>
              </div>

              {/* Off-Grid Solar PV & Rainwater Cistern */}
              <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant tabular-nums">
                <div className="flex items-center justify-between font-mono text-mono-sm">
                  <span className="text-light-on-surface-variant">Solar PV vs Load</span>
                  <span className={netKw >= 0 ? 'text-light-primary' : 'text-light-secondary'}>
                    {physics.solarKw} / {physics.powerDrawKw} kW
                  </span>
                </div>
                <div className="flex items-center justify-between font-mono text-mono-sm">
                  <span className="text-light-on-surface-variant">Rainwater Cistern</span>
                  <span className="text-light-primary">{physics.cisternLevelPct}% full</span>
                </div>
                <div className="flex items-center justify-between font-mono text-mono-sm">
                  <span className="text-light-on-surface-variant">CO₂ · Dew Margin</span>
                  <span className="text-light-on-surface">
                    {physics.climate.co2Ppm} ppm · {(physics.climate.tempC - physics.climate.dewPointC).toFixed(1)}°C
                  </span>
                </div>
              </div>
            </>
          )}

          {/* Plain-English Crop & Nutrient Summary */}
          <dl className="grid grid-cols-2 gap-y-2.5 gap-x-4 pt-3 border-t border-light-outline-variant tabular-nums">
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">Est. Yield</dt>
              <dd className="font-mono text-mono-md text-light-primary">
                {physics.biomassKgSqM} / {preset.targetYieldKgSqM} kg/m²
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">Root Depth</dt>
              <dd className="font-mono text-mono-md text-light-on-surface">
                {physics.activeRootDepthCm} cm
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">
                Crop Water Use
              </dt>
              <dd className="font-mono text-mono-md text-light-on-surface">
                {physics.etMmHr} mm/h
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">
                Nutrient Level (EC)
              </dt>
              <dd className={`font-mono text-mono-md ${ecInRange ? 'text-light-primary' : 'text-accent'}`}>
                {physics.ecDsM} dS/m
              </dd>
            </div>
          </dl>
        </>
      )}
    </div>
  );
}
