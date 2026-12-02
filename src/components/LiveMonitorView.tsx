import { useState } from 'react';
import { Power, Sliders, AlertTriangle, CheckCircle2, Radio, Cpu } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { AlarmRecord, RectifierDevice, TelemetryReading } from '../types/scada.ts';

interface LiveMonitorViewProps {
  device: RectifierDevice;
  liveHistory: TelemetryReading[];
  deviceAlarms: AlarmRecord[];
  onRefresh: () => Promise<void>;
}

function formatTime(iso?: string | null) {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleTimeString('en-GB', { hour12: false });
}

function getCseState(cse: number, isOnline: boolean) {
  if (!isOnline) return { label: 'No Reading', tone: 'text-slate-400' };
  if (cse > -0.85) return { label: 'Under-Protected', tone: 'text-amber-400' };
  if (cse < -1.5) return { label: 'Over-Protected', tone: 'text-amber-400' };
  return { label: 'Protected (NACE)', tone: 'text-emerald-400' };
}

export function LiveMonitorView({
  device,
  liveHistory,
  deviceAlarms,
  onRefresh,
}: LiveMonitorViewProps) {
  const { authFetch, role } = useAuth();
  const canOperate = role === 'admin' || role === 'engineer' || role === 'operator';
  const canConfigure = role === 'admin' || role === 'engineer';
  const [commandBusy, setCommandBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const t = device.latestTelemetry;
  const isOnline = device.status === 'online';
  const dcVoltage = isOnline && t ? t.dcVoltage : 0;
  const dcCurrent = isOnline && t ? t.dcCurrent : 0;
  const dcPowerKw = (dcVoltage * dcCurrent) / 1000;
  const cse = t ? t.csePotential : 0;
  const cseState = getCseState(cse, isOnline);

  const acL1 = isOnline && t ? t.acVoltageL1 : 0;
  const acL2 = isOnline && t ? t.acVoltageL2 : 0;
  const acL3 = isOnline && t ? t.acVoltageL3 : 0;
  const acFreq = isOnline && t ? t.acFrequency : 0;
  const acAvg = (acL1 + acL2 + acL3) / 3;
  const acImbalance =
    acAvg > 0
      ? ((Math.max(acL1, acL2, acL3) - Math.min(acL1, acL2, acL3)) / acAvg) * 100
      : 0;

  const anodes = [
    { label: 'Anode Channel 1', value: isOnline && t ? t.anodeCh1 : 0 },
    { label: 'Anode Channel 2', value: isOnline && t ? t.anodeCh2 : 0 },
    { label: 'Anode Channel 3', value: isOnline && t ? t.anodeCh3 : 0 },
    { label: 'Anode Channel 4', value: isOnline && t ? t.anodeCh4 : 0 },
  ];

  const sendCommand = async (action: string, extra?: Record<string, unknown>) => {
    setCommandBusy(true);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/devices/${device.deviceId}/command`, {
        method: 'POST',
        body: JSON.stringify({ action, ...extra }),
      });
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Command failed');
      }
      setFeedback(
        action === 'toggle_power'
          ? `Station state switched`
          : `Tap voltage adjusted (${Number(extra?.deltaVdc) > 0 ? '+' : ''}${extra?.deltaVdc} VDC)`
      );
      await onRefresh();
    } catch (err: unknown) {
      setFeedback(err instanceof Error ? err.message : 'Command error');
    } finally {
      setCommandBusy(false);
    }
  };

  const toggleSimulation = async () => {
    setCommandBusy(true);
    try {
      await authFetch(`/api/devices/${device.deviceId}`, {
        method: 'PATCH',
        body: JSON.stringify({ simulationMode: !device.simulationMode }),
      });
      await onRefresh();
    } finally {
      setCommandBusy(false);
    }
  };

  const handleAcknowledge = async (alarmId: number) => {
    await authFetch(`/api/alarms/${alarmId}/acknowledge`, { method: 'POST' });
    await onRefresh();
  };

  // Bipolar CSE needle position (-2.0 V to +2.0 V => 0% to 100%)
  const csePercent = Math.min(100, Math.max(0, ((cse + 2) / 4) * 100));
  const naceMaxPct = ((-0.85 + 2) / 4) * 100; // 28.75%
  const naceMinPct = ((-1.5 + 2) / 4) * 100; // 12.5%

  return (
    <div className="space-y-6">
      {/* Station Header Bar */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg p-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1.5 min-w-0">
          <div className="flex flex-wrap items-center gap-3">
            <h2 className="text-xl font-semibold text-slate-100 truncate">{device.name}</h2>
            <span
              className={`text-xs font-mono font-semibold ${
                isOnline ? 'text-emerald-400' : 'text-rose-400'
              }`}
            >
              {isOnline ? '● Online' : '✖ Offline'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400">
            <span className="font-mono text-slate-300">{device.deviceId}</span>
            <span aria-hidden="true">·</span>
            <span>{device.station}</span>
            <span aria-hidden="true">·</span>
            <span>{device.location}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono">
              Last frame {formatTime(t?.recordedAt || device.lastSeenAt)}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            disabled={commandBusy || !canConfigure}
            onClick={toggleSimulation}
            className="px-3 py-2 rounded-md border border-slate-700 bg-slate-900 hover:bg-slate-800 text-xs font-medium text-slate-200 transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50"
          >
            {device.simulationMode ? (
              <>
                <Cpu className="w-3.5 h-3.5 text-cyan-400" />
                <span>Data: Simulator</span>
              </>
            ) : (
              <>
                <Radio className="w-3.5 h-3.5 text-emerald-400" />
                <span>Data: Hardware MQTT</span>
              </>
            )}
          </button>

          <div className="flex items-center border border-slate-700 rounded-md overflow-hidden bg-slate-900">
            <button
              type="button"
              disabled={commandBusy || !isOnline || !canOperate}
              onClick={() => sendCommand('tap_adjust', { deltaVdc: -1 })}
              className="px-3 py-2 text-xs font-mono text-slate-200 hover:bg-slate-800 transition-colors border-r border-slate-700 whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              Tap -1V
            </button>
            <span className="px-2.5 py-2 text-xs text-slate-400 flex items-center gap-1 whitespace-nowrap">
              <Sliders className="w-3 h-3" />
              <span>Tap</span>
            </span>
            <button
              type="button"
              disabled={commandBusy || !isOnline || !canOperate}
              onClick={() => sendCommand('tap_adjust', { deltaVdc: 1 })}
              className="px-3 py-2 text-xs font-mono text-slate-200 hover:bg-slate-800 transition-colors border-l border-slate-700 whitespace-nowrap cursor-pointer disabled:opacity-40"
            >
              Tap +1V
            </button>
          </div>

          <button
            type="button"
            disabled={commandBusy || !canOperate}
            onClick={() => sendCommand('toggle_power')}
            className={`px-3.5 py-2 rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 whitespace-nowrap cursor-pointer disabled:opacity-50 ${
              isOnline
                ? 'bg-rose-500/15 text-rose-300 border border-rose-500/30 hover:bg-rose-500/25'
                : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 hover:bg-emerald-500/25'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{isOnline ? 'Isolate Unit' : 'Energize Unit'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="px-4 py-2.5 rounded-md bg-cyan-500/10 border border-cyan-500/30 text-xs text-cyan-200 font-mono">
          {feedback}
        </div>
      )}

      {/* Primary Electrical Telemetry Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* DC Voltage 0-50 VDC */}
        <div className="bg-[#111827] border border-slate-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>DC Output Voltage</span>
              <span className="font-mono">0 – 50 VDC</span>
            </div>
            <div className="mt-3 flex items-baseline">
              <span className="text-3xl font-mono font-bold tabular-nums text-slate-100">
                {dcVoltage.toFixed(2)}
              </span>
              <span className="text-xs font-mono text-slate-400 ml-1.5">VDC</span>
            </div>
          </div>

          <div className="mt-5 space-y-2">
            <div className="h-2 w-full bg-slate-900 rounded-sm overflow-hidden border border-slate-800">
              <div
                className="h-full bg-cyan-400 transition-all duration-300"
                style={{ width: `${Math.min(100, (dcVoltage / 50) * 100)}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
              <span>0 V</span>
              <span>25 V</span>
              <span>50 V</span>
            </div>
          </div>
        </div>

        {/* DC Current 0-50 A */}
        <div className="bg-[#111827] border border-slate-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>DC Output Current</span>
              <span className="font-mono">0 – 50 A DC</span>
            </div>
            <div className="mt-3 flex items-baseline">
              <span className="text-3xl font-mono font-bold tabular-nums text-slate-100">
                {dcCurrent.toFixed(2)}
              </span>
              <span className="text-xs font-mono text-slate-400 ml-1.5">A</span>
            </div>
          </div>

          <div className="mt-5 space-y-2">
            <div className="h-2 w-full bg-slate-900 rounded-sm overflow-hidden border border-slate-800">
              <div
                className="h-full bg-emerald-400 transition-all duration-300"
                style={{ width: `${Math.min(100, (dcCurrent / 50) * 100)}%` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-400">
              <span>Load {((dcCurrent / 50) * 100).toFixed(0)}%</span>
              <span>Power {dcPowerKw.toFixed(2)} kW</span>
            </div>
          </div>
        </div>

        {/* Permanent CSE Potential +/- 2 V */}
        <div className="bg-[#111827] border border-slate-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Permanent CSE Potential</span>
              <span className="font-mono">±2.00 V</span>
            </div>
            <div className="mt-3 flex items-baseline justify-between">
              <div>
                <span className="text-3xl font-mono font-bold tabular-nums text-slate-100">
                  {cse >= 0 ? `+${cse.toFixed(3)}` : cse.toFixed(3)}
                </span>
                <span className="text-xs font-mono text-slate-400 ml-1.5">V</span>
              </div>
              <span className={`text-xs font-medium ${cseState.tone}`}>{cseState.label}</span>
            </div>
          </div>

          <div className="mt-5 space-y-2">
            <div className="relative h-2.5 w-full bg-slate-900 rounded-sm border border-slate-800">
              {/* Protected window (-1.50V to -0.85V) */}
              <div
                className="absolute top-0 bottom-0 bg-emerald-500/25 border-x border-emerald-500/50"
                style={{
                  left: `${naceMinPct}%`,
                  width: `${naceMaxPct - naceMinPct}%`,
                }}
              />
              {/* Zero centerline */}
              <div className="absolute top-0 bottom-0 left-1/2 w-px bg-slate-600" />
              {/* Current reading marker */}
              <div
                className="absolute -top-1 -bottom-1 w-1 bg-cyan-400 rounded-xs transition-all duration-300"
                style={{ left: `calc(${csePercent}% - 2px)` }}
              />
            </div>
            <div className="flex justify-between text-[11px] font-mono tabular-nums text-slate-500">
              <span>-2.0 V</span>
              <span className="text-emerald-400/80">-0.85 V</span>
              <span>0 V</span>
              <span>+2.0 V</span>
            </div>
          </div>
        </div>

        {/* 3-Phase AC Input 380 VAC */}
        <div className="bg-[#111827] border border-slate-800 rounded-lg p-5 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>3-Phase AC Input</span>
              <span className="font-mono">380 VAC · {acFreq.toFixed(2)} Hz</span>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <div className="bg-slate-900/80 border border-slate-800 rounded px-2.5 py-2">
                <div className="text-[11px] text-slate-400 font-mono">L1-L2</div>
                <div className="text-sm font-mono font-semibold tabular-nums text-slate-100 mt-0.5">
                  {acL1.toFixed(1)}V
                </div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded px-2.5 py-2">
                <div className="text-[11px] text-slate-400 font-mono">L2-L3</div>
                <div className="text-sm font-mono font-semibold tabular-nums text-slate-100 mt-0.5">
                  {acL2.toFixed(1)}V
                </div>
              </div>
              <div className="bg-slate-900/80 border border-slate-800 rounded px-2.5 py-2">
                <div className="text-[11px] text-slate-400 font-mono">L3-L1</div>
                <div className="text-sm font-mono font-semibold tabular-nums text-slate-100 mt-0.5">
                  {acL3.toFixed(1)}V
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 flex justify-between text-[11px] font-mono tabular-nums text-slate-400">
            <span>Avg {acAvg.toFixed(1)} VAC</span>
            <span>Imbalance {acImbalance.toFixed(2)}%</span>
          </div>
        </div>
      </div>

      {/* 4-Channel Anode Current Distribution */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg p-5">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Anode Bed Current Distribution
            </h3>
            <p className="text-xs text-slate-400">
              4 individual shunt channels · Maximum 20.0 A DC per channel
            </p>
          </div>
          <div className="text-xs font-mono tabular-nums text-slate-300">
            Sum:{' '}
            {anodes
              .reduce((acc, a) => acc + a.value, 0)
              .toFixed(2)}{' '}
            A
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
          {anodes.map((ch) => {
            const pct = Math.min(100, (ch.value / 20) * 100);
            const share = dcCurrent > 0 ? (ch.value / dcCurrent) * 100 : 0;
            const high = ch.value >= 18;
            return (
              <div
                key={ch.label}
                className="bg-slate-900/60 border border-slate-800 rounded-md p-4 space-y-3"
              >
                <div className="flex items-center justify-between text-xs">
                  <span className="text-slate-300 font-medium">{ch.label}</span>
                  <span className="font-mono tabular-nums text-slate-400">
                    {share.toFixed(0)}% share
                  </span>
                </div>
                <div className="flex items-baseline justify-between">
                  <div>
                    <span
                      className={`text-2xl font-mono font-bold tabular-nums ${
                        high ? 'text-amber-400' : 'text-slate-100'
                      }`}
                    >
                      {ch.value.toFixed(2)}
                    </span>
                    <span className="text-xs font-mono text-slate-400 ml-1">A</span>
                  </div>
                  <span className="text-[11px] font-mono text-slate-500">/ 20.0 A</span>
                </div>
                <div className="h-1.5 w-full bg-slate-950 rounded-sm overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      high ? 'bg-amber-400' : 'bg-cyan-400'
                    }`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Bottom Split: Live Oscilloscope Trace + Active Station Alarms */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
        {/* Live WebSocket Trace */}
        <div className="xl:col-span-2 bg-[#111827] border border-slate-800 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Real-Time Waveform Buffer
              </h3>
              <p className="text-xs text-slate-400">
                Live WebSocket stream ({liveHistory.length} buffered frames)
              </p>
            </div>
            <div className="flex items-center gap-4 text-xs font-mono">
              <span className="text-cyan-400">— DC Voltage</span>
              <span className="text-emerald-400">— DC Current</span>
              <span className="text-amber-400">— CSE (×10V)</span>
            </div>
          </div>

          <LiveSparklineChart samples={liveHistory} />
        </div>

        {/* Station Alarms */}
        <div className="bg-[#111827] border border-slate-800 rounded-lg p-5 flex flex-col">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-semibold text-slate-100">Station Alarms</h3>
            <span className="text-xs font-mono text-slate-400">
              {deviceAlarms.filter((a) => a.status === 'active').length} active
            </span>
          </div>

          {deviceAlarms.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-8 text-center">
              <CheckCircle2 className="w-7 h-7 text-emerald-400/80 mb-2" />
              <p className="text-sm font-medium text-slate-200">No active alarms</p>
              <p className="text-xs text-slate-400 mt-1">
                All rectifier parameters within operating limits.
              </p>
            </div>
          ) : (
            <div className="space-y-3 overflow-y-auto max-h-64 pr-1">
              {deviceAlarms.slice(0, 6).map((alarm) => (
                <div
                  key={alarm.id}
                  className="p-3 rounded-md bg-slate-900/70 border border-slate-800 space-y-2"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className={`text-xs font-mono font-semibold flex items-center gap-1.5 ${
                        alarm.severity === 'critical' ? 'text-rose-400' : 'text-amber-400'
                      }`}
                    >
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>{alarm.parameter}</span>
                    </span>
                    <span className="text-[11px] font-mono text-slate-400">
                      {alarm.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 leading-relaxed">{alarm.message}</p>
                  {alarm.status === 'active' && (
                    <button
                      type="button"
                      onClick={() => handleAcknowledge(alarm.id)}
                      className="text-xs font-medium text-cyan-400 hover:text-cyan-300 cursor-pointer"
                    >
                      Acknowledge Alarm
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function LiveSparklineChart({ samples }: { samples: TelemetryReading[] }) {
  if (samples.length < 2) {
    return (
      <div className="h-52 flex items-center justify-center border border-slate-800/80 rounded bg-slate-950/60 text-xs text-slate-500 font-mono">
        Waiting for next WebSocket telemetry frame...
      </div>
    );
  }

  const width = 680;
  const height = 200;
  const padX = 12;
  const padY = 14;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const toPoints = (getter: (r: TelemetryReading) => number, minVal: number, maxVal: number) =>
    samples
      .map((s, idx) => {
        const x = padX + (idx / (samples.length - 1)) * plotW;
        const clamped = Math.min(maxVal, Math.max(minVal, getter(s)));
        const y = padY + plotH - ((clamped - minVal) / (maxVal - minVal)) * plotH;
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

  const vPoints = toPoints((s) => s.dcVoltage, 0, 50);
  const cPoints = toPoints((s) => s.dcCurrent, 0, 50);
  const csePoints = toPoints((s) => Math.abs(s.csePotential) * 20, 0, 50);

  return (
    <div className="border border-slate-800/80 rounded bg-slate-950/60 p-2">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-48 overflow-visible"
        role="img"
        aria-label="Live telemetry waveform chart"
      >
        {[0.25, 0.5, 0.75].map((ratio) => {
          const y = padY + plotH * ratio;
          return (
            <line
              key={ratio}
              x1={padX}
              x2={width - padX}
              y1={y}
              y2={y}
              stroke="#1e293b"
              strokeDasharray="3 3"
              strokeWidth="1"
            />
          );
        })}
        <polyline
          fill="none"
          stroke="#22d3ee"
          strokeWidth="2"
          strokeLinejoin="round"
          points={vPoints}
        />
        <polyline
          fill="none"
          stroke="#34d399"
          strokeWidth="2"
          strokeLinejoin="round"
          points={cPoints}
        />
        <polyline
          fill="none"
          stroke="#fbbf24"
          strokeWidth="1.75"
          strokeDasharray="4 2"
          strokeLinejoin="round"
          points={csePoints}
        />
      </svg>
    </div>
  );
}
