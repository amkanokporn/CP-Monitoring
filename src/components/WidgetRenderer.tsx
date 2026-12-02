import type {
  DashboardWidgetConfig,
  RectifierDevice,
  TelemetryReading,
} from '../types/scada.ts';

export function readTelemetryNumeric(
  reading: TelemetryReading | null | undefined,
  key: string
): number | null {
  if (!reading) return null;
  const val = (reading as unknown as Record<string, unknown>)[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : null;
}

export function WidgetRenderer({
  widget,
  devices,
  liveBuffer,
}: {
  widget: DashboardWidgetConfig;
  devices: RectifierDevice[];
  liveBuffer: Record<string, TelemetryReading[]>;
}) {
  const targetDevice =
    devices.find((d) => d.deviceId === widget.deviceId) ?? devices[0] ?? null;
  const latest = targetDevice?.latestTelemetry ?? null;
  const isOnline = targetDevice?.status === 'online';
  const rawVal = isOnline ? readTelemetryNumeric(latest, widget.telemetryKey) : null;
  const displayVal = rawVal !== null ? rawVal : 0;

  const isCritical =
    rawVal !== null &&
    widget.criticalThreshold !== null &&
    widget.criticalThreshold !== undefined &&
    (widget.telemetryKey === 'csePotential'
      ? rawVal > widget.criticalThreshold
      : rawVal >= widget.criticalThreshold);

  const isWarning =
    !isCritical &&
    rawVal !== null &&
    widget.warningThreshold !== null &&
    widget.warningThreshold !== undefined &&
    (widget.telemetryKey === 'csePotential'
      ? rawVal > widget.warningThreshold
      : rawVal >= widget.warningThreshold);

  const activeColor = isCritical
    ? '#ef4444'
    : isWarning
    ? '#f59e0b'
    : widget.color || '#22d3ee';

  if (widget.type === 'gauge') {
    const min = widget.minValue;
    const max = widget.maxValue > widget.minValue ? widget.maxValue : widget.minValue + 1;
    const ratio = Math.min(1, Math.max(0, (displayVal - min) / (max - min)));
    const radius = 58;
    const circumference = Math.PI * radius;
    const strokeOffset = circumference * (1 - ratio);

    return (
      <div className="flex-1 flex flex-col items-center justify-center pt-1">
        <svg viewBox="0 0 160 96" className="w-44 h-28 overflow-visible">
          <path
            d="M 22 82 A 58 58 0 0 1 138 82"
            fill="none"
            stroke="#1e293b"
            strokeWidth="12"
            strokeLinecap="round"
          />
          <path
            d="M 22 82 A 58 58 0 0 1 138 82"
            fill="none"
            stroke={activeColor}
            strokeWidth="12"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={strokeOffset}
            style={{ transition: 'stroke-dashoffset 250ms ease' }}
          />
          <text
            x="80"
            y="72"
            textAnchor="middle"
            fill="#f1f5f9"
            fontSize="20"
            fontWeight="700"
            fontFamily="JetBrains Mono, monospace"
          >
            {isOnline && rawVal !== null ? rawVal.toFixed(widget.telemetryKey === 'csePotential' ? 3 : 2) : '—'}
          </text>
          <text
            x="80"
            y="89"
            textAnchor="middle"
            fill="#94a3b8"
            fontSize="10"
            fontFamily="JetBrains Mono, monospace"
          >
            {widget.unit}
          </text>
        </svg>
        <div className="w-full flex items-center justify-between text-[11px] font-mono text-slate-500 px-2 mt-1">
          <span>{min}</span>
          <span className="text-slate-400">
            {targetDevice?.deviceId} · {latest?.source === 'mqtt' || latest?.source === 'http_ingest' ? 'HW' : 'SIM'}
          </span>
          <span>{max}</span>
        </div>
      </div>
    );
  }

  if (widget.type === 'digital') {
    const pct = Math.min(
      100,
      Math.max(0, ((displayVal - widget.minValue) / Math.max(1, widget.maxValue - widget.minValue)) * 100)
    );
    return (
      <div className="flex-1 flex flex-col justify-between pt-2">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <span
              className="text-3xl font-mono font-bold tabular-nums"
              style={{ color: isOnline ? activeColor : '#64748b' }}
            >
              {isOnline && rawVal !== null
                ? rawVal.toFixed(widget.telemetryKey === 'csePotential' ? 3 : 2)
                : '—'}
            </span>
            <span className="text-xs font-mono text-slate-400 ml-1.5">{widget.unit}</span>
          </div>
          <span
            className={`text-xs font-mono ${
              !isOnline
                ? 'text-rose-400'
                : isCritical
                ? 'text-rose-400'
                : isWarning
                ? 'text-amber-400'
                : 'text-emerald-400'
            }`}
          >
            {!isOnline ? 'Offline' : isCritical ? 'Critical' : isWarning ? 'Warning' : 'Normal'}
          </span>
        </div>

        <div className="space-y-1.5 mt-4">
          <div className="h-2 w-full bg-slate-900 rounded-sm overflow-hidden border border-slate-800">
            <div
              className="h-full transition-all duration-300"
              style={{ width: `${isOnline ? pct : 0}%`, backgroundColor: activeColor }}
            />
          </div>
          <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
            <span>
              {targetDevice?.deviceId} · {targetDevice?.simulationMode ? 'Simulator' : 'Hardware'}
            </span>
            <span>
              {widget.minValue}–{widget.maxValue} {widget.unit}
            </span>
          </div>
        </div>
      </div>
    );
  }

  if (widget.type === 'status') {
    const statusText = !isOnline
      ? 'Device Offline'
      : isCritical
      ? 'Critical Fault'
      : isWarning
      ? 'Warning Threshold'
      : 'Nominal Operation';
    const tone = !isOnline || isCritical ? 'text-rose-400' : isWarning ? 'text-amber-400' : 'text-emerald-400';
    return (
      <div className="flex-1 flex flex-col justify-between pt-2">
        <div className="flex items-center justify-between">
          <span className={`text-base font-semibold ${tone}`}>
            {isOnline ? '● ' : '✖ '}
            {statusText}
          </span>
          <span className="font-mono text-xs text-slate-400">{targetDevice?.deviceId}</span>
        </div>
        <div className="grid grid-cols-2 gap-2 text-xs mt-3 pt-3 border-t border-slate-800/80">
          <div>
            <div className="text-slate-400 text-[11px]">{widget.telemetryKey}</div>
            <div className="font-mono font-semibold text-slate-100 tabular-nums mt-0.5">
              {isOnline && rawVal !== null ? `${rawVal.toFixed(2)} ${widget.unit}` : '—'}
            </div>
          </div>
          <div>
            <div className="text-slate-400 text-[11px]">Data Source</div>
            <div className="font-mono text-slate-200 mt-0.5">
              {targetDevice?.simulationMode ? 'Simulator' : 'Real Hardware'}
            </div>
          </div>
        </div>
      </div>
    );
  }

  if (widget.type === 'line_chart') {
    const samples = liveBuffer[targetDevice?.deviceId || ''] ?? (latest ? [latest] : []);
    if (samples.length < 2) {
      return (
        <div className="flex-1 flex items-center justify-center text-xs font-mono text-slate-500 border border-slate-800/80 rounded bg-slate-950/60 mt-2 min-h-28">
          Buffering live {widget.telemetryKey} samples...
        </div>
      );
    }

    const w = 420;
    const h = 130;
    const padX = 28;
    const padY = 12;
    const min = widget.minValue;
    const max = widget.maxValue > widget.minValue ? widget.maxValue : widget.minValue + 1;
    const pts = samples
      .map((s, i) => {
        const val = readTelemetryNumeric(s, widget.telemetryKey) ?? min;
        const clamped = Math.min(max, Math.max(min, val));
        const x = padX + (i / (samples.length - 1)) * (w - padX - 8);
        const y = padY + (h - padY * 2) - ((clamped - min) / (max - min)) * (h - padY * 2);
        return `${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');

    return (
      <div className="flex-1 flex flex-col justify-between pt-2">
        <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-32">
          <line x1={padX} x2={w - 8} y1={padY} y2={padY} stroke="#1e293b" strokeWidth="1" />
          <line
            x1={padX}
            x2={w - 8}
            y1={h / 2}
            y2={h / 2}
            stroke="#1e293b"
            strokeDasharray="3 3"
            strokeWidth="1"
          />
          <line x1={padX} x2={w - 8} y1={h - padY} y2={h - padY} stroke="#1e293b" strokeWidth="1" />
          <text x={padX - 4} y={padY + 4} textAnchor="end" fill="#64748b" fontSize="9" fontFamily="JetBrains Mono">
            {max}
          </text>
          <text x={padX - 4} y={h - padY + 3} textAnchor="end" fill="#64748b" fontSize="9" fontFamily="JetBrains Mono">
            {min}
          </text>
          <polyline
            fill="none"
            stroke={activeColor}
            strokeWidth="2"
            strokeLinejoin="round"
            points={pts}
          />
        </svg>
        <div className="flex items-center justify-between text-[11px] font-mono text-slate-400 pt-1">
          <span>{targetDevice?.deviceId}</span>
          <span className="text-slate-200 font-semibold">
            {rawVal !== null ? `${rawVal.toFixed(2)} ${widget.unit}` : 'Offline'}
          </span>
        </div>
      </div>
    );
  }

  if (widget.type === 'bar_chart') {
    const isAnode = widget.telemetryKey.startsWith('anodeCh');
    const bars = isAnode && targetDevice
      ? [
          { label: 'Ch1', value: isOnline && latest ? latest.anodeCh1 : 0 },
          { label: 'Ch2', value: isOnline && latest ? latest.anodeCh2 : 0 },
          { label: 'Ch3', value: isOnline && latest ? latest.anodeCh3 : 0 },
          { label: 'Ch4', value: isOnline && latest ? latest.anodeCh4 : 0 },
        ]
      : devices.slice(0, 6).map((d) => ({
          label: d.deviceId.replace('EGAT-', ''),
          value: d.status === 'online' ? readTelemetryNumeric(d.latestTelemetry, widget.telemetryKey) ?? 0 : 0,
        }));

    const max = Math.max(1, widget.maxValue - widget.minValue);

    return (
      <div className="flex-1 flex flex-col justify-end pt-3 gap-2">
        <div className="flex items-end gap-2.5 h-32 px-1">
          {bars.map((b) => {
            const pct = Math.min(100, Math.max(4, ((b.value - widget.minValue) / max) * 100));
            return (
              <div key={b.label} className="flex-1 flex flex-col items-center justify-end h-full gap-1">
                <span className="text-[10px] font-mono tabular-nums text-slate-300">
                  {b.value.toFixed(1)}
                </span>
                <div className="w-full flex-1 bg-slate-900/90 border border-slate-800 rounded-xs flex items-end overflow-hidden">
                  <div
                    className="w-full transition-all duration-300"
                    style={{ height: `${pct}%`, backgroundColor: activeColor }}
                  />
                </div>
                <span className="text-[10px] font-mono text-slate-400 truncate max-w-full">
                  {b.label}
                </span>
              </div>
            );
          })}
        </div>
      </div>
    );
  }

  // Table Widget
  const rows =
    widget.deviceId === 'ALL' ? devices : targetDevice ? [targetDevice] : devices;

  return (
    <div className="flex-1 overflow-x-auto pt-2">
      <table className="w-full text-left border-collapse text-xs">
        <thead>
          <tr className="border-b border-slate-800 text-slate-400">
            <th className="py-1.5 pr-3">Device</th>
            <th className="py-1.5 px-2">State</th>
            <th className="py-1.5 px-2 text-right">DC V</th>
            <th className="py-1.5 px-2 text-right">DC A</th>
            <th className="py-1.5 px-2 text-right">CSE (V)</th>
            <th className="py-1.5 pl-2 text-right">Source</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-800/70 font-mono tabular-nums">
          {rows.map((d) => {
            const r = d.latestTelemetry;
            const on = d.status === 'online';
            return (
              <tr key={d.deviceId}>
                <td className="py-2 pr-3 text-slate-200 font-semibold">{d.deviceId}</td>
                <td className={`py-2 px-2 ${on ? 'text-emerald-400' : 'text-rose-400'}`}>
                  {on ? 'Online' : 'Offline'}
                </td>
                <td className="py-2 px-2 text-right text-cyan-300">
                  {on && r ? r.dcVoltage.toFixed(1) : '0.0'}
                </td>
                <td className="py-2 px-2 text-right text-emerald-300">
                  {on && r ? r.dcCurrent.toFixed(1) : '0.0'}
                </td>
                <td className="py-2 px-2 text-right text-amber-300">
                  {r ? r.csePotential.toFixed(3) : '—'}
                </td>
                <td className="py-2 pl-2 text-right text-slate-400">
                  {d.simulationMode ? 'SIM' : 'HW'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
