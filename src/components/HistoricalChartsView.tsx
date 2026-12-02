import { useCallback, useEffect, useState } from 'react';
import { Download, RefreshCw, Plus, Trash2, Key } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { RectifierDevice, TelemetryKeyDef, TelemetryReading } from '../types/scada.ts';

interface HistoricalChartsViewProps {
  devices: RectifierDevice[];
  telemetryKeys: TelemetryKeyDef[];
  selectedDeviceId: string;
  onSelectDevice: (deviceId: string) => void;
  onRefreshCatalog: () => Promise<void>;
}

const RANGES = [
  { id: '15m', label: '15m' },
  { id: '1h', label: '1h' },
  { id: '6h', label: '6h' },
  { id: '24h', label: '24h' },
  { id: '7d', label: '7d' },
];

export function HistoricalChartsView({
  devices,
  telemetryKeys,
  selectedDeviceId,
  onSelectDevice,
  onRefreshCatalog,
}: HistoricalChartsViewProps) {
  const { authFetch, role } = useAuth();
  const canEditKeys = role === 'admin' || role === 'engineer';

  const [subTab, setSubTab] = useState<'history' | 'keys'>('history');
  const [range, setRange] = useState('1h');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [paramFilter, setParamFilter] = useState<string>('ALL');
  const [readings, setReadings] = useState<TelemetryReading[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);

  // Telemetry Key creation form
  const [keyName, setKeyName] = useState('');
  const [keyLabel, setKeyLabel] = useState('');
  const [keyUnit, setKeyUnit] = useState('');
  const [keyMin, setKeyMin] = useState('0');
  const [keyMax, setKeyMax] = useState('50');
  const [keyCategory, setKeyCategory] = useState('DC Output');
  const [keyDesc, setKeyDesc] = useState('');

  const loadHistory = useCallback(async () => {
    if (!selectedDeviceId) return;
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams({ range });
      if (fromDate) params.set('from', new Date(fromDate).toISOString());
      if (toDate) params.set('to', new Date(toDate).toISOString());

      const res = await authFetch(
        `/api/devices/${selectedDeviceId}/telemetry?${params.toString()}`
      );
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Failed to load historical telemetry');
      }
      const data = (await res.json()) as { readings: TelemetryReading[] };
      setReadings(data.readings);
      setHoverIdx(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to query telemetry history');
    } finally {
      setLoading(false);
    }
  }, [authFetch, selectedDeviceId, range, fromDate, toDate]);

  useEffect(() => {
    loadHistory();
  }, [loadHistory]);

  const exportCsv = () => {
    if (readings.length === 0) return;
    const headers =
      paramFilter === 'ALL'
        ? [
            'recordedAt',
            'deviceId',
            'dcVoltage',
            'dcCurrent',
            'anodeCh1',
            'anodeCh2',
            'anodeCh3',
            'anodeCh4',
            'acVoltageL1',
            'acVoltageL2',
            'acVoltageL3',
            'acFrequency',
            'csePotential',
            'source',
          ]
        : ['recordedAt', 'deviceId', paramFilter, 'source'];

    const lines = [
      headers.join(','),
      ...readings.map((r) =>
        headers
          .map((h) => (r as unknown as Record<string, unknown>)[h] ?? '')
          .join(',')
      ),
    ];
    const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${selectedDeviceId}_${paramFilter}_${range}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCreateKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/telemetry-keys', {
      method: 'POST',
      body: JSON.stringify({
        keyName: keyName.trim(),
        label: keyLabel.trim(),
        unit: keyUnit.trim(),
        minRange: Number(keyMin),
        maxRange: Number(keyMax),
        category: keyCategory,
        description: keyDesc.trim(),
      }),
    });
    if (res.ok) {
      setKeyName('');
      setKeyLabel('');
      setKeyUnit('');
      setKeyDesc('');
      await onRefreshCatalog();
    }
  };

  const activePoint =
    hoverIdx !== null && readings[hoverIdx]
      ? readings[hoverIdx]
      : readings[readings.length - 1] ?? null;

  const selectedKeyDef = telemetryKeys.find((k) => k.keyName === paramFilter);

  return (
    <div className="space-y-6">
      {/* Sub-Tabs */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-md">
          <button
            type="button"
            onClick={() => setSubTab('history')}
            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
              subTab === 'history'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Historical Data & Export
          </button>
          <button
            type="button"
            onClick={() => setSubTab('keys')}
            className={`px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              subTab === 'keys'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Key className="w-3.5 h-3.5" />
            <span>Telemetry Keys ({telemetryKeys.length})</span>
          </button>
        </div>

        {subTab === 'history' && (
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadHistory}
              disabled={loading}
              className="px-3.5 py-2 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 flex items-center gap-1.5 cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>

            <button
              type="button"
              onClick={exportCsv}
              disabled={readings.length === 0}
              className="px-3.5 py-2 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-40 whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download CSV</span>
            </button>
          </div>
        )}
      </div>

      {subTab === 'history' ? (
        <>
          {/* Filter Bar */}
          <div className="bg-[#111827] border border-slate-800 rounded-lg p-4 grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-3 text-xs">
            <label className="block space-y-1">
              <span className="text-slate-400">Device</span>
              <select
                value={selectedDeviceId}
                onChange={(e) => onSelectDevice(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-slate-100"
              >
                {devices.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>
                    {d.deviceId} — {d.name}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-1">
              <span className="text-slate-400">Parameter</span>
              <select
                value={paramFilter}
                onChange={(e) => setParamFilter(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-slate-100"
              >
                <option value="ALL">All Electrical Channels</option>
                {telemetryKeys.map((k) => (
                  <option key={k.keyName} value={k.keyName}>
                    {k.label} ({k.unit})
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-1">
              <span className="text-slate-400 block">Quick Range</span>
              <div className="flex items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-md">
                {RANGES.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setFromDate('');
                      setToDate('');
                      setRange(r.id);
                    }}
                    className={`flex-1 py-1 font-mono rounded transition-colors cursor-pointer ${
                      range === r.id && !fromDate && !toDate
                        ? 'bg-cyan-500 text-slate-950 font-semibold'
                        : 'text-slate-400 hover:text-slate-100'
                    }`}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <label className="block space-y-1">
                <span className="text-slate-400">From Date</span>
                <input
                  type="datetime-local"
                  value={fromDate}
                  onChange={(e) => setFromDate(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 text-[11px] font-mono text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-400">To Date</span>
                <input
                  type="datetime-local"
                  value={toDate}
                  onChange={(e) => setToDate(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-2 py-1.5 text-[11px] font-mono text-slate-100"
                />
              </label>
            </div>
          </div>

          {error && (
            <div className="p-4 rounded-md bg-rose-500/10 border border-rose-500/30 text-sm text-rose-300">
              {error}
            </div>
          )}

          {activePoint && (
            <div className="bg-[#111827] border border-slate-800 rounded-lg px-5 py-3 flex flex-wrap items-center justify-between gap-4 text-xs font-mono tabular-nums">
              <div className="text-slate-300">
                Sample:{' '}
                <span className="text-slate-100">
                  {new Date(activePoint.recordedAt).toLocaleString('en-GB', { hour12: false })}
                </span>{' '}
                ·{' '}
                <span
                  className={
                    activePoint.source === 'simulator' ? 'text-cyan-400' : 'text-emerald-400'
                  }
                >
                  {activePoint.source === 'simulator' ? 'Simulated' : 'Real Hardware'}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-4 text-slate-300">
                <span>
                  DC V: <strong className="text-cyan-400">{activePoint.dcVoltage.toFixed(2)}V</strong>
                </span>
                <span>
                  DC I: <strong className="text-emerald-400">{activePoint.dcCurrent.toFixed(2)}A</strong>
                </span>
                <span>
                  CSE: <strong className="text-amber-400">{activePoint.csePotential.toFixed(3)}V</strong>
                </span>
                <span>
                  AC Avg:{' '}
                  <strong className="text-slate-100">
                    {(
                      (activePoint.acVoltageL1 +
                        activePoint.acVoltageL2 +
                        activePoint.acVoltageL3) /
                      3
                    ).toFixed(1)}
                    V
                  </strong>
                </span>
              </div>
            </div>
          )}

          {readings.length === 0 && !loading ? (
            <div className="bg-[#111827] border border-slate-800 rounded-lg p-12 text-center">
              <p className="text-sm font-medium text-slate-200">
                No telemetry records in PostgreSQL for this filter
              </p>
            </div>
          ) : paramFilter !== 'ALL' && selectedKeyDef ? (
            <MultiLineChart
              title={selectedKeyDef.label}
              subtitle={`${selectedKeyDef.minRange} – ${selectedKeyDef.maxRange} ${selectedKeyDef.unit} · ${selectedKeyDef.category}`}
              readings={readings}
              minY={selectedKeyDef.minRange}
              maxY={selectedKeyDef.maxRange}
              unit={selectedKeyDef.unit}
              hoverIdx={hoverIdx}
              onHover={setHoverIdx}
              series={[
                {
                  key: selectedKeyDef.keyName,
                  label: `${selectedKeyDef.label} (${selectedKeyDef.unit})`,
                  color: '#22d3ee',
                  getter: (r) =>
                    Number((r as unknown as Record<string, unknown>)[selectedKeyDef.keyName] ?? 0),
                },
              ]}
            />
          ) : (
            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
              <MultiLineChart
                title="DC Output Voltage & Current"
                subtitle="0 – 50 VDC · 0 – 50 A DC"
                readings={readings}
                minY={0}
                maxY={50}
                unit="V / A"
                hoverIdx={hoverIdx}
                onHover={setHoverIdx}
                series={[
                  { key: 'dcVoltage', label: 'DC Voltage (V)', color: '#22d3ee', getter: (r) => r.dcVoltage },
                  { key: 'dcCurrent', label: 'DC Current (A)', color: '#34d399', getter: (r) => r.dcCurrent },
                ]}
              />
              <MultiLineChart
                title="Permanent CSE Reference Potential"
                subtitle="±2.00 V range · -0.85 V NACE protection threshold"
                readings={readings}
                minY={-2}
                maxY={2}
                unit="V"
                referenceLines={[{ value: -0.85, label: '-0.85V', color: '#10b981' }]}
                hoverIdx={hoverIdx}
                onHover={setHoverIdx}
                series={[
                  {
                    key: 'csePotential',
                    label: 'CSE Potential (V)',
                    color: '#fbbf24',
                    getter: (r) => r.csePotential,
                  },
                ]}
              />
              <MultiLineChart
                title="4-Channel Anode Bed Currents"
                subtitle="0 – 20 A DC per channel"
                readings={readings}
                minY={0}
                maxY={20}
                unit="A"
                referenceLines={[{ value: 18, label: '18A Max', color: '#f59e0b' }]}
                hoverIdx={hoverIdx}
                onHover={setHoverIdx}
                series={[
                  { key: 'ch1', label: 'Ch 1', color: '#22d3ee', getter: (r) => r.anodeCh1 },
                  { key: 'ch2', label: 'Ch 2', color: '#34d399', getter: (r) => r.anodeCh2 },
                  { key: 'ch3', label: 'Ch 3', color: '#a78bfa', getter: (r) => r.anodeCh3 },
                  { key: 'ch4', label: 'Ch 4', color: '#f472b6', getter: (r) => r.anodeCh4 },
                ]}
              />
              <MultiLineChart
                title="3-Phase AC Supply Input"
                subtitle="Nominal 380 VAC · L1-L2 / L2-L3 / L3-L1"
                readings={readings}
                minY={330}
                maxY={430}
                unit="VAC"
                referenceLines={[{ value: 380, label: '380V', color: '#64748b' }]}
                hoverIdx={hoverIdx}
                onHover={setHoverIdx}
                series={[
                  { key: 'l1', label: 'L1-L2', color: '#38bdf8', getter: (r) => r.acVoltageL1 },
                  { key: 'l2', label: 'L2-L3', color: '#fb923c', getter: (r) => r.acVoltageL2 },
                  { key: 'l3', label: 'L3-L1', color: '#e879f9', getter: (r) => r.acVoltageL3 },
                ]}
              />
            </div>
          )}
        </>
      ) : (
        /* Telemetry Key Management Sub-Tab */
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-[#111827] border border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-slate-100">Telemetry Key Catalog</h3>
              <p className="text-xs text-slate-400">
                Schema keys available to the Dashboard Builder and Rule Engine
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/40">
                    <th className="py-3 px-4">Key</th>
                    <th className="py-3 px-4">Label & Category</th>
                    <th className="py-3 px-4">Range & Unit</th>
                    {canEditKeys && <th className="py-3 px-4 text-right">Remove</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {telemetryKeys.map((k) => (
                    <tr key={k.id} className="hover:bg-slate-900/40">
                      <td className="py-3 px-4 font-mono text-cyan-400 font-semibold">
                        {k.keyName}
                      </td>
                      <td className="py-3 px-4">
                        <div className="text-slate-100 font-medium">{k.label}</div>
                        <div className="text-slate-500">{k.category}</div>
                      </td>
                      <td className="py-3 px-4 font-mono tabular-nums text-slate-300">
                        {k.minRange} to {k.maxRange} {k.unit}
                      </td>
                      {canEditKeys && (
                        <td className="py-3 px-4 text-right">
                          <button
                            type="button"
                            onClick={async () => {
                              await authFetch(`/api/telemetry-keys/${k.id}`, { method: 'DELETE' });
                              await onRefreshCatalog();
                            }}
                            className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                            aria-label={`Delete key ${k.keyName}`}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {canEditKeys && (
            <form
              onSubmit={handleCreateKey}
              className="bg-[#111827] border border-slate-800 rounded-lg p-5 space-y-3 h-fit text-xs"
            >
              <h3 className="text-sm font-semibold text-slate-100">Add Telemetry Key</h3>
              <label className="block space-y-1">
                <span className="text-slate-400">Key Identifier</span>
                <input
                  type="text"
                  required
                  placeholder="cabinetTemp"
                  value={keyName}
                  onChange={(e) => setKeyName(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 font-mono text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-400">Display Label</span>
                <input
                  type="text"
                  required
                  placeholder="Cabinet Temperature"
                  value={keyLabel}
                  onChange={(e) => setKeyLabel(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-slate-400">Unit</span>
                  <input
                    type="text"
                    required
                    placeholder="°C"
                    value={keyUnit}
                    onChange={(e) => setKeyUnit(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 font-mono text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-slate-400">Category</span>
                  <input
                    type="text"
                    required
                    value={keyCategory}
                    onChange={(e) => setKeyCategory(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                  />
                </label>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-slate-400">Min Range</span>
                  <input
                    type="number"
                    step="any"
                    value={keyMin}
                    onChange={(e) => setKeyMin(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 font-mono text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-slate-400">Max Range</span>
                  <input
                    type="number"
                    step="any"
                    value={keyMax}
                    onChange={(e) => setKeyMax(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 font-mono text-slate-100"
                  />
                </label>
              </div>
              <label className="block space-y-1">
                <span className="text-slate-400">Description</span>
                <input
                  type="text"
                  value={keyDesc}
                  onChange={(e) => setKeyDesc(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                />
              </label>
              <button
                type="submit"
                className="w-full py-2 rounded-md bg-cyan-500 text-slate-950 font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Register Key</span>
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}

interface SeriesConfig {
  key: string;
  label: string;
  color: string;
  getter: (r: TelemetryReading) => number;
}

function MultiLineChart({
  title,
  subtitle,
  readings,
  minY,
  maxY,
  unit,
  series,
  referenceLines = [],
  hoverIdx,
  onHover,
}: {
  title: string;
  subtitle: string;
  readings: TelemetryReading[];
  minY: number;
  maxY: number;
  unit: string;
  series: SeriesConfig[];
  referenceLines?: Array<{ value: number; label: string; color: string }>;
  hoverIdx: number | null;
  onHover: (idx: number | null) => void;
}) {
  const width = 640;
  const height = 220;
  const padLeft = 46;
  const padRight = 16;
  const padTop = 16;
  const padBottom = 26;
  const plotW = width - padLeft - padRight;
  const plotH = height - padTop - padBottom;

  const yPos = (val: number) => {
    const clamped = Math.min(maxY, Math.max(minY, val));
    return padTop + plotH - ((clamped - minY) / Math.max(0.0001, maxY - minY)) * plotH;
  };

  const xPos = (idx: number) =>
    readings.length <= 1 ? padLeft : padLeft + (idx / (readings.length - 1)) * plotW;

  const yTicks = [minY, minY + (maxY - minY) * 0.5, maxY];

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(padLeft, Math.min(width - padRight, relX));
    const ratio = (clamped - padLeft) / plotW;
    const idx = Math.round(ratio * (readings.length - 1));
    onHover(idx);
  };

  return (
    <div className="bg-[#111827] border border-slate-800 rounded-lg p-5">
      <div className="flex flex-wrap items-start justify-between gap-2 mb-3">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">{title}</h3>
          <p className="text-xs text-slate-400">{subtitle}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-[11px] font-mono">
          {series.map((s) => (
            <span key={s.key} className="flex items-center gap-1.5 text-slate-300">
              <span className="inline-block w-2.5 h-0.5" style={{ backgroundColor: s.color }} />
              {s.label}
            </span>
          ))}
        </div>
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-56 cursor-crosshair select-none"
        onMouseMove={handleMouseMove}
        onMouseLeave={() => onHover(null)}
      >
        {yTicks.map((tick) => {
          const y = yPos(tick);
          return (
            <g key={tick}>
              <line x1={padLeft} x2={width - padRight} y1={y} y2={y} stroke="#1e293b" strokeWidth="1" />
              <text
                x={padLeft - 6}
                y={y + 3}
                textAnchor="end"
                fill="#64748b"
                fontSize="10"
                fontFamily="JetBrains Mono, monospace"
              >
                {tick.toFixed(tick % 1 === 0 ? 0 : 1)}
              </text>
            </g>
          );
        })}

        {referenceLines.map((ref) => {
          const y = yPos(ref.value);
          return (
            <g key={ref.label}>
              <line
                x1={padLeft}
                x2={width - padRight}
                y1={y}
                y2={y}
                stroke={ref.color}
                strokeDasharray="4 3"
                strokeWidth="1"
                opacity="0.7"
              />
              <text
                x={width - padRight - 2}
                y={y - 4}
                textAnchor="end"
                fill={ref.color}
                fontSize="9"
                fontFamily="JetBrains Mono, monospace"
              >
                {ref.label}
              </text>
            </g>
          );
        })}

        {series.map((s) => {
          const pts = readings
            .map((r, idx) => `${xPos(idx).toFixed(1)},${yPos(s.getter(r)).toFixed(1)}`)
            .join(' ');
          return (
            <polyline
              key={s.key}
              fill="none"
              stroke={s.color}
              strokeWidth="1.75"
              strokeLinejoin="round"
              points={pts}
            />
          );
        })}

        {hoverIdx !== null && readings[hoverIdx] && (
          <g>
            <line
              x1={xPos(hoverIdx)}
              x2={xPos(hoverIdx)}
              y1={padTop}
              y2={height - padBottom}
              stroke="#94a3b8"
              strokeDasharray="2 2"
              strokeWidth="1"
            />
            {series.map((s) => (
              <circle
                key={s.key}
                cx={xPos(hoverIdx)}
                cy={yPos(s.getter(readings[hoverIdx]))}
                r="3.5"
                fill={s.color}
                stroke="#0b0f17"
                strokeWidth="1.5"
              />
            ))}
          </g>
        )}

        {readings.length > 0 && (
          <>
            <text
              x={padLeft}
              y={height - 6}
              textAnchor="start"
              fill="#64748b"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {new Date(readings[0].recordedAt).toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })}
            </text>
            <text
              x={width - padRight}
              y={height - 6}
              textAnchor="end"
              fill="#64748b"
              fontSize="10"
              fontFamily="JetBrains Mono, monospace"
            >
              {new Date(readings[readings.length - 1].recordedAt).toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false,
              })}{' '}
              ({unit})
            </text>
          </>
        )}
      </svg>
    </div>
  );
}
