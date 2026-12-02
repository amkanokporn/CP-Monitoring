import { useState } from 'react';
import { Key, Plus, Trash2, Radio, Cpu } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { RectifierDevice, TelemetryKeyDef } from '../types/scada.ts';

interface TelemetryViewProps {
  devices: RectifierDevice[];
  telemetryKeys: TelemetryKeyDef[];
  onRefreshCatalog: () => Promise<void>;
  onSelectStation: (deviceId: string) => void;
}

export function TelemetryView({
  devices,
  telemetryKeys,
  onRefreshCatalog,
  onSelectStation,
}: TelemetryViewProps) {
  const { authFetch, role } = useAuth();
  const canEditKeys = role === 'admin' || role === 'engineer';

  const [keyName, setKeyName] = useState('');
  const [keyLabel, setKeyLabel] = useState('');
  const [keyUnit, setKeyUnit] = useState('');
  const [keyMin, setKeyMin] = useState('0');
  const [keyMax, setKeyMax] = useState('50');
  const [keyCategory, setKeyCategory] = useState('DC Output');
  const [keyDesc, setKeyDesc] = useState('');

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

  return (
    <div className="space-y-6">
      {/* Live Fleet Telemetry Matrix */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Real-Time Fleet Telemetry Matrix
            </h2>
            <p className="text-xs text-slate-400">
              Live WebSocket measurements across all rectifier stations · Simulated vs Real Hardware clearly indicated
            </p>
          </div>
          <span className="text-xs font-mono text-slate-400">
            {devices.length} stations
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/40">
                <th className="py-3 px-4">Station</th>
                <th className="py-3 px-4">Source</th>
                <th className="py-3 px-4 text-right">DC Voltage</th>
                <th className="py-3 px-4 text-right">DC Current</th>
                <th className="py-3 px-4 text-right">Anodes (Ch1–Ch4)</th>
                <th className="py-3 px-4 text-right">3-Phase AC</th>
                <th className="py-3 px-4 text-right">CSE Potential</th>
                <th className="py-3 px-4 text-right">Updated</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80 font-mono tabular-nums">
              {devices.map((dev) => {
                const t = dev.latestTelemetry;
                const on = dev.status === 'online';
                return (
                  <tr key={dev.deviceId} className="hover:bg-slate-900/40">
                    <td className="py-3 px-4">
                      <button
                        type="button"
                        onClick={() => onSelectStation(dev.deviceId)}
                        className="text-left hover:underline text-cyan-400 font-semibold cursor-pointer"
                      >
                        {dev.deviceId}
                      </button>
                      <div className="font-sans text-[11px] text-slate-400">{dev.station}</div>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap font-sans">
                      <span className="inline-flex items-center gap-1.5 text-slate-300">
                        {dev.simulationMode ? (
                          <>
                            <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                            <span>Simulated</span>
                          </>
                        ) : (
                          <>
                            <Radio className="w-3.5 h-3.5 text-emerald-400" />
                            <span>Real Hardware</span>
                          </>
                        )}
                      </span>
                    </td>
                    <td className="py-3 px-4 text-right text-cyan-300">
                      {on && t ? `${t.dcVoltage.toFixed(2)} V` : '0.00 V'}
                    </td>
                    <td className="py-3 px-4 text-right text-emerald-300">
                      {on && t ? `${t.dcCurrent.toFixed(2)} A` : '0.00 A'}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-300">
                      {on && t
                        ? `${t.anodeCh1.toFixed(1)} / ${t.anodeCh2.toFixed(1)} / ${t.anodeCh3.toFixed(1)} / ${t.anodeCh4.toFixed(1)} A`
                        : '0.0 / 0.0 / 0.0 / 0.0 A'}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-300">
                      {on && t
                        ? `${t.acVoltageL1.toFixed(0)}/${t.acVoltageL2.toFixed(0)}/${t.acVoltageL3.toFixed(0)} V`
                        : '0/0/0 V'}
                    </td>
                    <td className="py-3 px-4 text-right text-amber-300">
                      {t ? `${t.csePotential.toFixed(3)} V` : '—'}
                    </td>
                    <td className="py-3 px-4 text-right text-slate-400">
                      {t?.recordedAt
                        ? new Date(t.recordedAt).toLocaleTimeString('en-GB', { hour12: false })
                        : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Telemetry Keys Catalog */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="lg:col-span-2 bg-[#111827] border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center gap-2">
            <Key className="w-4 h-4 text-cyan-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Telemetry Key Management</h3>
              <p className="text-xs text-slate-400">
                Registered telemetry keys persisted in PostgreSQL for dashboards & rules
              </p>
            </div>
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
    </div>
  );
}
