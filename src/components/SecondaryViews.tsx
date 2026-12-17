import { useState } from 'react';
import { computeProbeReadings, FARM_MODEL_PRESETS } from '../data/agronomyData';
import {
  CULTIVATION_PLANS,
  formatSolarClock,
  parseStageTargetEc,
} from '../simulation/cropCultivation';
import { SOIL_PROFILES } from '../simulation/soilPhysics';
import {
  FarmModelId,
  FarmModelPreset,
  PhysicsSnapshot,
  SimulationState,
  SoilTypeId,
} from '../types/classroom';

interface DataAndSoilGuideViewProps {
  simState: SimulationState;
  physics: PhysicsSnapshot;
  activePreset: FarmModelPreset;
  onSoilChange: (soilType: SoilTypeId) => void;
  onOpenLab: () => void;
}

export function DataAndSoilGuideView({
  simState,
  physics,
  activePreset,
  onSoilChange,
  onOpenLab,
}: DataAndSoilGuideViewProps) {
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const activeProfile = SOIL_PROFILES[simState.soilType];
  const isNft = simState.modelId === 'hydroponic-nft';
  const probes = computeProbeReadings(physics, simState);
  const soilRows = Object.values(SOIL_PROFILES);

  const cPts = physics.climateHistory ?? [];
  const chartW = 640;
  const chartH = 124;
  const padL = 36;
  const padR = 36;
  const plotW = chartW - padL - padR;
  const minT = 10;
  const maxT = 42;
  const toTempY = (t: number) =>
    chartH - ((Math.max(minT, Math.min(maxT, t)) - minT) / (maxT - minT)) * chartH;
  const toVpdY = (v: number) =>
    chartH - (Math.max(0, Math.min(2.5, v)) / 2.5) * chartH;
  const toPlotX = (idx: number, len: number) =>
    len <= 1 ? padL + plotW / 2 : padL + (idx / (len - 1)) * plotW;

  const buildClimatePath = (pick: (pt: (typeof cPts)[number]) => number) => {
    if (cPts.length === 0) return '';
    if (cPts.length === 1) {
      const y = pick(cPts[0]).toFixed(1);
      return `M${padL},${y} L${padL + plotW},${y}`;
    }
    return cPts
      .map((pt, idx) => {
        const x = toPlotX(idx, cPts.length);
        const y = pick(pt);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  };

  const vpdLowY = toVpdY(0.7);
  const vpdHighY = toVpdY(1.2);
  const clampedHoverIdx =
    hoverIdx !== null && cPts.length > 0
      ? Math.min(cPts.length - 1, Math.max(0, hoverIdx))
      : null;
  const activeHoverPt = clampedHoverIdx !== null ? cPts[clampedHoverIdx] : null;
  const condensationRisk = physics.climate.rhPct >= 86 || physics.climate.vpdKpa < 0.45;
  const highVpdStress = physics.climate.vpdKpa > 1.5;

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-light-outline-variant">
        <div className="flex flex-col gap-1">
          <span className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {activePreset.title} · {isNft ? 'Soilless Water Film' : activeProfile.name}
          </span>
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-light-on-surface text-balance">
            Data &amp; Soil
          </h1>
        </div>

        <button
          type="button"
          onClick={onOpenLab}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container font-label text-label-md transition-colors duration-150 ease-out cursor-pointer whitespace-nowrap shrink-0"
        >
          <span className="material-symbols-outlined text-body-md" aria-hidden="true">
            view_in_ar
          </span>
          <span>Back to 3D Lab</span>
        </button>
      </section>

      {/* Live Telemetry KPI Strip */}
      <section
        aria-label="Key telemetry indicators"
        className="grid grid-cols-2 lg:grid-cols-4 gap-4 tabular-nums"
      >
        <article className="p-4 rounded bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Crop Water Use &amp; O₂
          </span>
          <span className="font-mono text-title-lg text-light-on-surface">
            {physics.etMmHr} mm/h
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant">
            Kc {physics.activeKc} · Root O₂ {physics.rootOxygenPct}%
          </span>
        </article>

        <article className="p-4 rounded bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Root Salinity &amp; pH
          </span>
          <span className="font-mono text-title-lg text-light-primary">
            {physics.ecDsM} dS/m · pH {physics.rootPh}
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant">
            Ca Flow: {physics.calciumStatus}
          </span>
        </article>

        <article className="p-4 rounded bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Solar vs. Load Power
          </span>
          <span
            className={`font-mono text-title-lg ${
              physics.solarKw >= physics.powerDrawKw ? 'text-light-primary' : 'text-light-secondary'
            }`}
          >
            {physics.solarKw} / {physics.powerDrawKw} kW
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant">
            Cistern {physics.cisternLevelPct}% (+{physics.rainHarvestLiters} L rain)
          </span>
        </article>

        <article className="p-4 rounded bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-1">
          <span className="font-label text-label-sm text-light-on-surface-variant">
            Photosynthesis &amp; DLI
          </span>
          <span className="font-mono text-title-lg text-light-on-surface">
            {physics.photosynthesisUmol} µmol/m²s
          </span>
          <span className="font-mono text-mono-sm text-light-on-surface-variant">
            DLI {physics.climate.dliMolSqM} · GDD {physics.gddAccum} · LAI {physics.lai}
          </span>
        </article>
      </section>

      {/* Water Balance & Sensor Probe Readings */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <article className="lg:col-span-5 p-5 rounded bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-5">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-title text-title-md text-light-on-surface">
              Water Balance
            </h2>
            <p
              className={`font-body text-body-md leading-relaxed tabular-nums ${
                !isNft && physics.healthState === 'DRY STRESS'
                  ? 'text-accent'
                  : !isNft && physics.drainageMmHr > 0.6
                    ? 'text-light-secondary'
                    : 'text-light-on-surface-variant'
              }`}
            >
              {isNft
                ? `Closed channels recirculating at ${physics.efficiencyPct}% efficiency with 0.0 L drained.`
                : physics.healthState === 'DRY STRESS'
                  ? `Action: Root moisture low (${physics.loamVwc}%) — open irrigation toward ${activeProfile.fcPct}% ideal.`
                  : physics.drainageMmHr > 0.6
                    ? `Action: Losing ${physics.drainageMmHr} mm/h below roots — enable Auto drip or lower flow.`
                    : `Balanced: ${physics.infiltrationMmHr} mm/h in · ${physics.etMmHr} mm/h crop use · ${physics.drainageMmHr} mm/h drain.`}
            </p>
          </div>

          <dl className="grid grid-cols-2 gap-4 pt-4 border-t border-light-outline-variant tabular-nums">
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">
                Water Applied
              </dt>
              <dd className="font-mono text-title-lg text-light-on-surface mt-0.5">
                {physics.appliedLiters} L
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">
                Water Efficiency
              </dt>
              <dd className="font-mono text-title-lg text-light-primary mt-0.5">
                {physics.efficiencyPct}%
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">
                Water Drained
              </dt>
              <dd className="font-mono text-title-lg text-light-secondary mt-0.5">
                {physics.leachedLiters} L
              </dd>
            </div>
            <div>
              <dt className="font-label text-label-sm text-light-on-surface-variant">
                Nutrients Lost
              </dt>
              <dd className="font-mono text-title-lg text-light-secondary mt-0.5">
                {physics.leachedNitrateG} g N
              </dd>
            </div>
          </dl>
        </article>

        <article className="lg:col-span-7 p-5 rounded bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
          <header className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-light-outline-variant">
            <h2 className="font-title text-title-md text-light-on-surface">
              Sensor Probes
            </h2>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {simState.climateMode === 'midday'
                ? 'Midday Sun'
                : simState.climateMode === 'night'
                  ? 'Night'
                  : formatSolarClock(physics.climate.solarHour)}{' '}
              · {physics.simHours.toFixed(1)} hrs elapsed
            </span>
          </header>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-light-outline-variant font-label text-label-md text-light-on-surface-variant">
                  <th className="py-2 pr-3 font-normal">Sensor</th>
                  <th className="py-2 px-3 font-normal">Location</th>
                  <th className="py-2 px-3 font-normal">Moisture</th>
                  <th className="py-2 px-3 font-normal">Suction</th>
                  <th className="py-2 px-3 font-normal">Salinity</th>
                  <th className="py-2 pl-3 font-normal text-right">Temp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-light-outline-variant font-mono text-mono-sm tabular-nums">
                {probes.map((p) => (
                  <tr key={p.id}>
                    <td className="py-2.5 pr-3 text-light-primary">{p.id}</td>
                    <td className="py-2.5 px-3 font-body text-body-md text-light-on-surface">
                      {p.zone}
                    </td>
                    <td className="py-2.5 px-3 text-light-on-surface">{p.moisturePct}%</td>
                    <td className="py-2.5 px-3 text-light-on-surface">{p.matricKpa} kPa</td>
                    <td className="py-2.5 px-3 text-light-on-surface">{p.ecDsM} dS/m</td>
                    <td className="py-2.5 pl-3 text-right text-light-on-surface">{p.tempC}°C</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </article>
      </section>

      {/* Climate Temperature & Humidity Trend Chart */}
      <section className="p-5 rounded bg-light-surface-container-lowest border border-light-outline-variant flex flex-col gap-4">
        <header className="flex flex-wrap items-start justify-between gap-4 pb-3 border-b border-light-outline-variant">
          <div className="flex flex-col gap-1">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-title text-title-md text-light-on-surface">
                Climate Trend
              </h2>
              {(condensationRisk || physics.climate.condensationGhr >= 6) && (
                <span className="font-label text-label-sm text-light-secondary">
                  Action: Open Vent &amp; Fans ({physics.climate.condensationGhr} g/h condensation · {physics.climate.rhPct}% RH)
                </span>
              )}
              {highVpdStress && (
                <span className="font-label text-label-sm text-accent">
                  Action: Enable Shade &amp; Mist ({physics.climate.vpdKpa} kPa VPD)
                </span>
              )}
              {!condensationRisk && physics.climate.condensationGhr < 6 && !highVpdStress && (
                <span className="font-label text-label-sm text-light-on-surface-variant">
                  Hover chart to inspect timestamps
                </span>
              )}
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-mono text-mono-sm tabular-nums">
            <span className="text-light-primary">
              Inside {activeHoverPt ? activeHoverPt.tempC : physics.climate.tempC}°C
            </span>
            <span className="text-light-on-surface-variant">
              Outside {activeHoverPt ? activeHoverPt.outsideTempC : physics.climate.outsideTempC}°C
            </span>
            <span className="text-light-secondary">
              VPD {activeHoverPt ? activeHoverPt.vpdKpa : physics.climate.vpdKpa} kPa
            </span>
            <span className="text-light-on-surface-variant">
              {activeHoverPt ? `${activeHoverPt.t.toFixed(1)}h` : `Dew ${physics.climate.dewPointC}°C`}
            </span>
          </div>
        </header>

        <div className="flex flex-col gap-2">
          <svg
            viewBox={`0 0 ${chartW} ${chartH}`}
            className="w-full h-36 overflow-visible cursor-crosshair"
            role="img"
            aria-label="Dual-axis indoor temperature, outdoor temperature, and VPD telemetry chart"
            onMouseLeave={() => setHoverIdx(null)}
            onMouseMove={(e) => {
              if (cPts.length === 0) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const relX = ((e.clientX - rect.left) / rect.width) * chartW;
              const frac = Math.max(0, Math.min(1, (relX - padL) / plotW));
              setHoverIdx(Math.round(frac * (cPts.length - 1)));
            }}
          >
            {[
              { y: 6, temp: '42°C', vpd: '2.5' },
              { y: chartH / 2, temp: '26°C', vpd: '1.25' },
              { y: chartH - 4, temp: '10°C', vpd: '0.0' },
            ].map((tick) => (
              <g key={tick.temp}>
                <line
                  x1={padL}
                  y1={tick.y}
                  x2={padL + plotW}
                  y2={tick.y}
                  stroke="#33443A"
                  strokeDasharray="2 3"
                  strokeWidth={0.8}
                />
                <text
                  x={padL - 4}
                  y={tick.y + 3}
                  textAnchor="end"
                  fill="#A7C4B5"
                  fontSize="9"
                  fontFamily="Source Code Pro, monospace"
                >
                  {tick.temp}
                </text>
                <text
                  x={padL + plotW + 4}
                  y={tick.y + 3}
                  textAnchor="start"
                  fill="#FB923C"
                  fontSize="9"
                  fontFamily="Source Code Pro, monospace"
                >
                  {tick.vpd}
                </text>
              </g>
            ))}

            <rect
              x={padL}
              y={vpdHighY}
              width={plotW}
              height={Math.max(1, vpdLowY - vpdHighY)}
              fill="#5EEAD4"
              fillOpacity={0.07}
            />
            <path
              d={buildClimatePath((p) => toTempY(p.outsideTempC))}
              fill="none"
              stroke="#6E8A7B"
              strokeDasharray="4 3"
              strokeWidth={1.6}
            />
            <path
              d={buildClimatePath((p) => toTempY(p.tempC))}
              fill="none"
              stroke="#5EEAD4"
              strokeWidth={2.2}
            />
            <path
              d={buildClimatePath((p) => toVpdY(p.vpdKpa))}
              fill="none"
              stroke="#FB923C"
              strokeWidth={1.8}
            />

            {activeHoverPt && clampedHoverIdx !== null && (
              <g>
                <line
                  x1={toPlotX(clampedHoverIdx, cPts.length)}
                  y1={0}
                  x2={toPlotX(clampedHoverIdx, cPts.length)}
                  y2={chartH}
                  stroke="#ECFDF5"
                  strokeOpacity={0.35}
                  strokeWidth={1}
                />
                <circle
                  cx={toPlotX(clampedHoverIdx, cPts.length)}
                  cy={toTempY(activeHoverPt.tempC)}
                  r={3.2}
                  fill="#5EEAD4"
                />
                <circle
                  cx={toPlotX(clampedHoverIdx, cPts.length)}
                  cy={toVpdY(activeHoverPt.vpdKpa)}
                  r={3.2}
                  fill="#FB923C"
                />
              </g>
            )}
          </svg>
          <div className="flex flex-wrap items-center justify-between gap-2 font-mono text-mono-sm text-light-on-surface-variant tabular-nums pt-2 border-t border-light-outline-variant">
            <span>— Inside °C · -- Outside °C · — VPD kPa · Pad→Fan {physics.climate.padSideTempC}–{physics.climate.fanSideTempC}°C</span>
            <span>Ideal 0.7–1.2 kPa · Wind {physics.climate.windMs} m/s · CO₂ {physics.climate.co2Ppm} ppm</span>
          </div>
        </div>
      </section>

      {/* Soil Texture Comparison Horizon Cards */}
      <section className="flex flex-col gap-4">
        <header className="flex flex-wrap items-end justify-between gap-2 pb-3 border-b border-light-outline-variant">
          <h2 className="font-title text-title-md text-light-on-surface">
            Soil Profiles
          </h2>
          <span className="font-body text-body-md text-light-on-surface-variant">
            {isNft
              ? 'Applies to Tomato Polyhouse and Mulched Pepper.'
              : 'Click Use Soil to apply directly in 3D.'}
          </span>
        </header>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 tabular-nums">
          {soilRows.map((row) => {
            const isActive = !isNft && row.id === simState.soilType;
            const scaleMax = 60;
            const pwpLeft = Math.min(100, (row.pwpPct / scaleMax) * 100);
            const fcLeft = Math.min(100, (row.fcPct / scaleMax) * 100);
            const satWidth = Math.min(100, (row.satPct / scaleMax) * 100);
            const idealWidth = Math.max(4, fcLeft - pwpLeft);

            return (
              <article
                key={row.id}
                className={`p-5 rounded border flex flex-col justify-between gap-4 ${
                  isActive
                    ? 'bg-light-surface-variant border-light-primary'
                    : 'bg-light-surface-container-lowest border-light-outline-variant'
                }`}
              >
                <div className="flex flex-col gap-2">
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="font-title text-title-md text-light-on-surface">
                      {row.name}
                    </h3>
                    <span className="font-mono text-mono-sm text-light-primary whitespace-nowrap">
                      {row.kSatCmHr} cm/h
                    </span>
                  </div>
                  <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
                    {row.description}
                  </p>
                </div>

                {/* Proportional Water Capacity Horizon Scale (0-60% VWC) */}
                <div className="flex flex-col gap-2 pt-3 border-t border-light-outline-variant">
                  <div className="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant">
                    <span>Available Water Range</span>
                    <span className="text-light-primary">
                      Ideal {row.fcPct}%
                    </span>
                  </div>

                  <div
                    className="relative h-3 rounded-sm bg-light-surface-container-high overflow-hidden"
                    aria-label={`${row.name} moisture range from ${row.pwpPct}% wilting point to ${row.satPct}% saturation`}
                  >
                    {/* Total pore saturation capacity */}
                    <div
                      className="absolute inset-y-0 left-0 bg-light-outline-variant/60"
                      style={{ width: `${satWidth}%` }}
                    />
                    {/* Readily available water zone (PWP -> Field Capacity) */}
                    <div
                      className="absolute inset-y-0 bg-light-primary"
                      style={{ left: `${pwpLeft}%`, width: `${idealWidth}%` }}
                    />
                  </div>

                  <dl className="grid grid-cols-3 gap-2 font-mono text-mono-sm pt-1">
                    <div>
                      <dt className="text-light-on-surface-variant">Too Dry</dt>
                      <dd className="text-light-on-surface">{row.pwpPct}%</dd>
                    </div>
                    <div>
                      <dt className="text-light-on-surface-variant">Ideal</dt>
                      <dd className="text-light-primary">{row.fcPct}%</dd>
                    </div>
                    <div className="text-right">
                      <dt className="text-light-on-surface-variant">Max</dt>
                      <dd className="text-light-on-surface">{row.satPct}%</dd>
                    </div>
                  </dl>
                </div>

                <button
                  type="button"
                  disabled={isNft}
                  onClick={() => onSoilChange(row.id)}
                  className={`w-full px-3 py-2 rounded-sm border font-label text-label-md transition-colors duration-150 ease-out whitespace-nowrap shrink-0 ${
                    isNft
                      ? 'opacity-40 cursor-not-allowed bg-light-surface-container-low text-light-on-surface-variant border-light-outline-variant'
                      : isActive
                        ? 'bg-light-primary text-light-on-primary border-light-primary cursor-pointer'
                        : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary cursor-pointer'
                  }`}
                >
                  {isActive ? 'Selected Soil' : 'Use Soil in 3D'}
                </button>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

interface FarmModelsViewProps {
  activeModelId: FarmModelId;
  onSelectModel: (modelId: FarmModelId) => void;
}

export function FarmModelsView({ activeModelId, onSelectModel }: FarmModelsViewProps) {
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-light-outline-variant">
        <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-light-on-surface text-balance">
          Farm Setups
        </h1>
      </section>

      <section className="grid grid-cols-1 md:grid-cols-3 gap-6">
        {FARM_MODEL_PRESETS.map((preset) => {
          const isCurrent = preset.id === activeModelId;
          const isNftPreset = preset.id === 'hydroponic-nft';
          const soilProfile = SOIL_PROFILES[preset.defaultSoilType];
          return (
            <article
              key={preset.id}
              className={`p-5 rounded border flex flex-col justify-between gap-5 ${
                isCurrent
                  ? 'bg-light-surface-variant border-light-primary'
                  : 'bg-light-surface-container-lowest border-light-outline-variant'
              }`}
            >
              <div className="flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2 font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  <span className="text-light-primary">{preset.cropType.split('(')[0].trim()}</span>
                  <span>{preset.cycleDays} days</span>
                </div>
                <h2 className="font-title text-title-lg text-light-on-surface">{preset.title}</h2>
                <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
                  {preset.description}
                </p>

                <dl className="grid grid-cols-2 gap-3 pt-3 border-t border-light-outline-variant">
                  <div>
                    <dt className="font-label text-label-sm text-light-on-surface-variant">
                      Growing Medium
                    </dt>
                    <dd className="text-light-primary font-body text-body-md mt-0.5">
                      {isNftPreset ? 'Soilless Water Film' : soilProfile.name}
                    </dd>
                  </div>
                  <div>
                    <dt className="font-label text-label-sm text-light-on-surface-variant">
                      Root Depth
                    </dt>
                    <dd className="text-light-on-surface font-mono text-mono-md mt-0.5 tabular-nums">
                      {preset.rootDepthCm} cm
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="font-label text-label-sm text-light-on-surface-variant">
                      Watering Setup
                    </dt>
                    <dd className="text-light-on-surface font-body text-body-md mt-0.5">
                      {preset.emitterSpacing} ({preset.defaultFlow.toFixed(1)} L/hr)
                    </dd>
                  </div>
                </dl>
              </div>

              <div className="flex flex-col gap-3 pt-3 border-t border-light-outline-variant">
                <div className="flex items-center justify-between font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  <span>Target Harvest</span>
                  <span className="text-light-on-surface">{preset.targetYieldKgSqM} kg/m²</span>
                </div>

                <button
                  type="button"
                  onClick={() => onSelectModel(preset.id)}
                  className={`w-full px-4 py-2 rounded-md font-label text-label-md border transition-colors duration-150 ease-out cursor-pointer ${
                    isCurrent
                      ? 'bg-light-primary text-light-on-primary border-light-primary hover:bg-light-primary-container'
                      : 'bg-light-surface-container-low text-light-on-surface border-light-outline-variant hover:border-light-primary'
                  }`}
                >
                  {isCurrent ? 'Open in 3D Lab' : 'Load Setup'}
                </button>
              </div>
            </article>
          );
        })}
      </section>
    </div>
  );
}

interface CultivationPlanViewProps {
  simState: SimulationState;
  physics: PhysicsSnapshot;
  activePreset: FarmModelPreset;
  onSetCropDay: (targetDat: number) => void;
  onOpenLab: () => void;
}

export function CultivationPlanView({
  simState,
  physics,
  activePreset,
  onSetCropDay,
  onOpenLab,
}: CultivationPlanViewProps) {
  const calendar = CULTIVATION_PLANS[simState.modelId];
  const [viewedStageId, setViewedStageId] = useState<string>(physics.cropStage);
  const [showAllStages, setShowAllStages] = useState(false);

  const selectedStage =
    calendar.stages.find((s) => s.id === viewedStageId) ??
    calendar.stages.find((s) => s.id === physics.cropStage) ??
    calendar.stages[0];

  const stagesToRender = showAllStages ? calendar.stages : [selectedStage];

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-wrap items-end justify-between gap-4 pb-4 border-b border-light-outline-variant">
        <div className="flex flex-col gap-1">
          <span className="font-body text-body-md text-light-on-surface-variant tabular-nums">
            {activePreset.cropType} · Day {Math.round(physics.daysAfterTransplant)} of {calendar.cycleDays} · {physics.cropStageLabel}
          </span>
          <h1 className="font-headline text-headline-lg-mobile lg:text-headline-lg text-light-on-surface text-balance">
            Growth Plan
          </h1>
        </div>

        <button
          type="button"
          onClick={onOpenLab}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-md bg-light-primary text-light-on-primary border border-light-primary hover:bg-light-primary-container font-label text-label-md transition-colors duration-150 ease-out cursor-pointer whitespace-nowrap shrink-0"
        >
          <span className="material-symbols-outlined text-body-md" aria-hidden="true">
            view_in_ar
          </span>
          <span>Open in 3D Lab</span>
        </button>
      </section>

      {/* Substrate Setup & Harvest Projection */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <article className="lg:col-span-8 p-5 rounded bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-3">
          <div className="flex flex-col gap-1.5">
            <h2 className="font-title text-title-md text-light-on-surface">
              Substrate Setup
            </h2>
            <p className="font-body text-body-md text-light-on-surface-variant leading-relaxed">
              {activePreset.mediaPrep}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-4 pt-3 border-t border-light-outline-variant font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
            <span>Watering: {activePreset.emitterSpacing}</span>
            <span>Root Depth: {physics.activeRootDepthCm} / {calendar.maxRootDepthCm} cm</span>
          </div>
        </article>

        <article className="lg:col-span-4 p-5 rounded bg-light-surface-container-lowest border border-light-outline-variant flex flex-col justify-between gap-3 tabular-nums">
          <h2 className="font-title text-title-md text-light-on-surface">
            Harvest
          </h2>
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-headline-lg-mobile text-light-primary">
              {physics.biomassKgSqM} kg/m²
            </span>
            <span className="font-mono text-mono-sm text-light-on-surface-variant">
              Goal {calendar.targetYieldKgSqM} kg/m²
            </span>
          </div>
          <div className="h-2 rounded-sm bg-light-surface-container-high overflow-hidden">
            <div
              className="h-full bg-light-primary transition-all duration-150"
              style={{
                width: `${Math.min(100, Math.round((physics.biomassKgSqM / calendar.targetYieldKgSqM) * 100))}%`,
              }}
            />
          </div>
        </article>
      </section>

      {/* Interactive 5-Stage Phenology Timeline Rail */}
      <section className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <h2 className="font-title text-title-md text-light-on-surface">
              Growth Stages
            </h2>
            <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
              {calendar.stages.length} stages · {calendar.cycleDays} days
            </span>
          </div>

          <div className="flex items-center gap-2">
            {viewedStageId !== physics.cropStage && !showAllStages && (
              <button
                type="button"
                onClick={() => setViewedStageId(physics.cropStage)}
                className="px-3 py-1.5 rounded-sm border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary font-label text-label-sm text-light-on-surface cursor-pointer whitespace-nowrap shrink-0"
              >
                Current Stage
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowAllStages((v) => !v)}
              className="px-3 py-1.5 rounded-sm border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary font-label text-label-sm text-light-on-surface cursor-pointer whitespace-nowrap shrink-0"
            >
              {showAllStages ? 'Focus Selected Stage' : 'Show All 5 Stages'}
            </button>
          </div>
        </div>

        <div
          role="tablist"
          aria-label="Crop growth stages"
          className="grid grid-cols-2 sm:grid-cols-5 gap-2.5"
        >
          {calendar.stages.map((stage, idx) => {
            const isCurrent = stage.id === physics.cropStage;
            const isSelected = !showAllStages && stage.id === selectedStage.id;
            return (
              <button
                key={stage.id}
                type="button"
                role="tab"
                aria-selected={isSelected}
                onClick={() => {
                  setViewedStageId(stage.id);
                  if (showAllStages) setShowAllStages(false);
                }}
                className={`p-3 rounded border text-left transition-colors duration-150 ease-out cursor-pointer flex flex-col gap-1 ${
                  isSelected
                    ? 'bg-light-surface-variant border-light-primary'
                    : isCurrent
                      ? 'bg-light-surface-container-lowest border-light-primary/60 hover:border-light-primary'
                      : 'bg-light-surface-container-lowest border-light-outline-variant hover:border-light-primary/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2 font-mono text-mono-sm tabular-nums">
                  <span className={isSelected || isCurrent ? 'text-light-primary' : 'text-light-on-surface-variant'}>
                    Stage {idx + 1}
                  </span>
                  {isCurrent && (
                    <span className="font-label text-label-sm text-light-primary">
                      Live
                    </span>
                  )}
                </div>
                <span className="font-label text-label-md text-light-on-surface truncate">
                  {stage.name}
                </span>
                <span className="font-mono text-mono-sm text-light-on-surface-variant tabular-nums">
                  Days {stage.startDat}–{stage.endDat}
                </span>
              </button>
            );
          })}
        </div>

        {/* Focused Stage (or Full List) Card(s) */}
        <div className="flex flex-col gap-4">
          {stagesToRender.map((stage) => {
            const stageNumber = calendar.stages.findIndex((s) => s.id === stage.id) + 1;
            const isCurrent = stage.id === physics.cropStage;
            const ecBounds = parseStageTargetEc(stage.targetEc);
            const ecStatus =
              physics.ecDsM < ecBounds.min - 0.1
                ? `Action: Live EC (${physics.ecDsM} dS/m) is below ${stage.targetEc} · pH ${physics.rootPh} — check fertilizer or cut leaching.`
                : physics.ecDsM > ecBounds.max + 0.1
                  ? `Action: Live EC (${physics.ecDsM} dS/m) exceeds ${stage.targetEc} · pH ${physics.rootPh} — flush gently with clean water.`
                  : `On target: EC ${physics.ecDsM} dS/m · pH ${physics.rootPh} · Ca ${physics.calciumStatus} · VPD ${physics.climate.vpdKpa} kPa.`;

            return (
              <article
                key={stage.id}
                className={`p-5 rounded border flex flex-col gap-4 ${
                  isCurrent
                    ? 'bg-light-surface-variant border-light-primary'
                    : 'bg-light-surface-container-lowest border-light-outline-variant'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-light-outline-variant">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="font-mono text-mono-sm text-light-primary tabular-nums">
                      Stage {stageNumber} · Days {stage.startDat}–{stage.endDat}
                    </span>
                    <h3 className="font-title text-title-md text-light-on-surface">
                      {stage.name}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => onSetCropDay(stage.startDat)}
                    className="px-3 py-1.5 rounded-sm border border-light-outline-variant bg-light-surface-container-low hover:border-light-primary font-label text-label-md text-light-on-surface hover:text-light-primary transition-colors duration-150 ease-out cursor-pointer whitespace-nowrap shrink-0"
                  >
                    Jump to Day {stage.startDat} in 3D
                  </button>
                </div>

                {isCurrent && (
                  <p className="font-body text-body-md text-light-primary tabular-nums">
                    {ecStatus}
                  </p>
                )}

                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 font-mono text-mono-sm tabular-nums">
                  <div>
                    <div className="text-light-on-surface-variant">Fertilizer (NPK)</div>
                    <div className="text-light-on-surface mt-0.5">{stage.npkRatio}</div>
                  </div>
                  <div>
                    <div className="text-light-on-surface-variant">Target Salinity</div>
                    <div className="text-light-primary mt-0.5">{stage.targetEc}</div>
                  </div>
                  <div>
                    <div className="text-light-on-surface-variant">Target pH</div>
                    <div className="text-light-on-surface mt-0.5">{stage.targetPh}</div>
                  </div>
                  <div>
                    <div className="text-light-on-surface-variant">Ideal Air (VPD)</div>
                    <div className="text-light-on-surface mt-0.5">{stage.targetVpd}</div>
                  </div>
                  <div>
                    <div className="text-light-on-surface-variant">Water Factor (Kc)</div>
                    <div className="text-light-on-surface mt-0.5">{stage.kc.toFixed(2)}</div>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-light-outline-variant font-body text-body-md">
                  <div>
                    <div className="font-label text-label-md text-light-on-surface mb-1">
                      Watering Schedule
                    </div>
                    <p className="text-light-on-surface-variant leading-relaxed">
                      {stage.irrigationSchedule}
                    </p>
                  </div>
                  <div>
                    <div className="font-label text-label-md text-light-on-surface mb-1">
                      Plant Care &amp; Pruning
                    </div>
                    <p className="text-light-on-surface-variant leading-relaxed">
                      {stage.canopyManagement}
                    </p>
                  </div>
                  <div>
                    <div className="font-label text-label-md text-light-on-surface mb-1">
                      Pest &amp; Disease Care
                    </div>
                    <p className="text-light-on-surface-variant leading-relaxed">
                      {stage.ipmProtocol}
                    </p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}
