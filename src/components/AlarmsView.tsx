import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, Check, CheckCircle2, Plus, Save, Sliders, Trash2, Zap } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type {
  AlarmRecord,
  AlarmRule,
  AlarmThresholds,
  RectifierDevice,
  TelemetryKeyDef,
} from '../types/scada.ts';

interface AlarmsViewProps {
  alarms: AlarmRecord[];
  alarmRules: AlarmRule[];
  devices: RectifierDevice[];
  telemetryKeys: TelemetryKeyDef[];
  selectedDeviceId: string;
  onRefresh: () => Promise<void>;
}

export function AlarmsView({
  alarms,
  alarmRules,
  devices,
  telemetryKeys,
  selectedDeviceId,
  onRefresh,
}: AlarmsViewProps) {
  const { authFetch, role } = useAuth();
  const canAck = role === 'admin' || role === 'engineer' || role === 'operator';
  const canEditRules = role === 'admin' || role === 'engineer';

  const [subTab, setSubTab] = useState<'events' | 'rules' | 'thresholds'>('events');
  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'acknowledged' | 'resolved'>('all');
  const [deviceFilter, setDeviceFilter] = useState<string>('all');
  const [thresholdDeviceId, setThresholdDeviceId] = useState<string>(selectedDeviceId);
  const [thresholds, setThresholds] = useState<AlarmThresholds | null>(null);
  const [savingThresholds, setSavingThresholds] = useState(false);
  const [thresholdMsg, setThresholdMsg] = useState<string | null>(null);

  // Rule Engine form state
  const [ruleName, setRuleName] = useState('');
  const [ruleDevice, setRuleDevice] = useState('');
  const [ruleKey, setRuleKey] = useState('dcVoltage');
  const [ruleOp, setRuleOp] = useState<'gt' | 'lt' | 'gte' | 'lte' | 'outside_range' | 'offline'>('gt');
  const [ruleThreshold, setRuleThreshold] = useState('45');
  const [ruleThresholdMax, setRuleThresholdMax] = useState('');
  const [ruleSeverity, setRuleSeverity] = useState<'warning' | 'critical'>('warning');
  const [ruleMsg, setRuleMsg] = useState('');

  const loadThresholds = useCallback(async () => {
    if (!thresholdDeviceId) return;
    const res = await authFetch(`/api/devices/${thresholdDeviceId}/thresholds`);
    if (res.ok) {
      const data = (await res.json()) as { thresholds: AlarmThresholds };
      setThresholds(data.thresholds);
    }
  }, [authFetch, thresholdDeviceId]);

  useEffect(() => {
    loadThresholds();
  }, [loadThresholds]);

  const filteredAlarms = alarms.filter((a) => {
    if (statusFilter !== 'all' && a.status !== statusFilter) return false;
    if (deviceFilter !== 'all' && a.deviceId !== deviceFilter) return false;
    return true;
  });

  const handleAck = async (id: number) => {
    await authFetch(`/api/alarms/${id}/acknowledge`, { method: 'POST' });
    await onRefresh();
  };

  const handleResolve = async (id: number) => {
    await authFetch(`/api/alarms/${id}/resolve`, { method: 'POST' });
    await onRefresh();
  };

  const handleSaveThresholds = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!thresholds) return;
    setSavingThresholds(true);
    setThresholdMsg(null);
    try {
      const res = await authFetch(`/api/devices/${thresholdDeviceId}/thresholds`, {
        method: 'PUT',
        body: JSON.stringify(thresholds),
      });
      if (!res.ok) throw new Error('Failed to save thresholds');
      setThresholdMsg(`Saved alarm thresholds for ${thresholdDeviceId}`);
    } catch (err: unknown) {
      setThresholdMsg(err instanceof Error ? err.message : 'Save error');
    } finally {
      setSavingThresholds(false);
    }
  };

  const handleCreateRule = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await authFetch('/api/alarm-rules', {
      method: 'POST',
      body: JSON.stringify({
        name: ruleName.trim(),
        deviceId: ruleDevice || null,
        telemetryKey: ruleOp === 'offline' ? 'OFFLINE' : ruleKey,
        conditionOp: ruleOp,
        thresholdValue: Number(ruleThreshold || 0),
        thresholdValueMax: ruleOp === 'outside_range' && ruleThresholdMax ? Number(ruleThresholdMax) : null,
        severity: ruleSeverity,
        messageTemplate: ruleMsg.trim() || `${ruleName.trim()} triggered`,
      }),
    });
    if (res.ok) {
      setRuleName('');
      setRuleMsg('');
      await onRefresh();
    }
  };

  return (
    <div className="space-y-6">
      {/* Sub-Tabs */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-md">
          <button
            type="button"
            onClick={() => setSubTab('events')}
            className={`px-3 py-1.5 text-xs font-medium rounded cursor-pointer whitespace-nowrap ${
              subTab === 'events'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Alarm History ({alarms.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('rules')}
            className={`px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              subTab === 'rules'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Rule Engine ({alarmRules.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('thresholds')}
            className={`px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              subTab === 'thresholds'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Sliders className="w-3.5 h-3.5" />
            <span>Device Thresholds</span>
          </button>
        </div>
      </div>

      {/* SUBTAB 1: ALARM EVENTS */}
      {subTab === 'events' && (
        <>
          <div className="bg-[#111827] border border-slate-800 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-md">
              {(['all', 'active', 'acknowledged', 'resolved'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1.5 text-xs font-medium capitalize rounded transition-colors cursor-pointer whitespace-nowrap ${
                    statusFilter === st
                      ? 'bg-cyan-500 text-slate-950 font-semibold'
                      : 'text-slate-400 hover:text-slate-100'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>

            <select
              value={deviceFilter}
              onChange={(e) => setDeviceFilter(e.target.value)}
              aria-label="Filter alarms by station"
              className="bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-xs text-slate-100"
            >
              <option value="all">All Rectifier Stations</option>
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.deviceId} — {d.name}
                </option>
              ))}
            </select>
          </div>

          <div className="bg-[#111827] border border-slate-800 rounded-lg overflow-hidden">
            {filteredAlarms.length === 0 ? (
              <div className="p-10 text-center">
                <CheckCircle2 className="w-7 h-7 text-emerald-400 mx-auto mb-2" />
                <p className="text-sm font-medium text-slate-200">No alarms match current filters</p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs">
                  <thead>
                    <tr className="border-b border-slate-800 text-slate-400 font-medium bg-slate-900/40">
                      <th className="py-3 px-4">Timestamp</th>
                      <th className="py-3 px-4">Station</th>
                      <th className="py-3 px-4">Severity</th>
                      <th className="py-3 px-4">Parameter & Description</th>
                      <th className="py-3 px-4">State</th>
                      {canAck && <th className="py-3 px-4 text-right">Actions</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {filteredAlarms.map((alarm) => (
                      <tr key={alarm.id} className="hover:bg-slate-900/40">
                        <td className="py-3 px-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                          {new Date(alarm.createdAt).toLocaleString('en-GB', { hour12: false })}
                        </td>
                        <td className="py-3 px-4 font-mono font-semibold text-slate-200 whitespace-nowrap">
                          {alarm.deviceId}
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap">
                          <span
                            className={`inline-flex items-center gap-1 font-mono font-semibold ${
                              alarm.severity === 'critical'
                                ? 'text-rose-400'
                                : alarm.severity === 'warning'
                                ? 'text-amber-400'
                                : 'text-cyan-400'
                            }`}
                          >
                            <AlertTriangle className="w-3.5 h-3.5" />
                            <span>{alarm.severity.toUpperCase()}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4">
                          <div className="font-mono text-slate-200">{alarm.parameter}</div>
                          <div className="text-slate-400 mt-0.5">{alarm.message}</div>
                        </td>
                        <td className="py-3 px-4 whitespace-nowrap font-mono">
                          <span
                            className={
                              alarm.status === 'active'
                                ? 'text-rose-400'
                                : alarm.status === 'acknowledged'
                                ? 'text-amber-300'
                                : 'text-emerald-400'
                            }
                          >
                            {alarm.status}
                          </span>
                        </td>
                        {canAck && (
                          <td className="py-3 px-4 text-right whitespace-nowrap space-x-2">
                            {alarm.status === 'active' && (
                              <button
                                type="button"
                                onClick={() => handleAck(alarm.id)}
                                className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 cursor-pointer"
                              >
                                Acknowledge
                              </button>
                            )}
                            {alarm.status !== 'resolved' && (
                              <button
                                type="button"
                                onClick={() => handleResolve(alarm.id)}
                                className="px-2.5 py-1 rounded bg-emerald-500/15 border border-emerald-500/30 text-emerald-300 hover:bg-emerald-500/25 inline-flex items-center gap-1 cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                                <span>Resolve</span>
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* SUBTAB 2: RULE ENGINE */}
      {subTab === 'rules' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-[#111827] border border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-slate-100">Configurable Alarm Rules</h3>
              <p className="text-xs text-slate-400">
                Real-time rule evaluation executed on incoming MQTT & simulator telemetry
              </p>
            </div>
            <div className="divide-y divide-slate-800">
              {alarmRules.map((rule) => (
                <div key={rule.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-sm text-slate-100">{rule.name}</span>
                      <span
                        className={`font-mono font-semibold ${
                          rule.severity === 'critical' ? 'text-rose-400' : 'text-amber-400'
                        }`}
                      >
                        {rule.severity.toUpperCase()}
                      </span>
                    </div>
                    <div className="font-mono text-slate-300">
                      Target: {rule.deviceId || 'All Devices'} · Condition:{' '}
                      {rule.telemetryKey} {rule.conditionOp} {rule.thresholdValue}
                      {rule.thresholdValueMax !== null ? ` .. ${rule.thresholdValueMax}` : ''}
                    </div>
                    <div className="text-slate-400">{rule.messageTemplate}</div>
                  </div>
                  {canEditRules && (
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/alarm-rules/${rule.id}`, {
                            method: 'PATCH',
                            body: JSON.stringify({ enabled: !rule.enabled }),
                          });
                          await onRefresh();
                        }}
                        className={`px-2.5 py-1 rounded border cursor-pointer font-mono ${
                          rule.enabled
                            ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                            : 'border-slate-700 bg-slate-900 text-slate-400'
                        }`}
                      >
                        {rule.enabled ? 'Enabled' : 'Disabled'}
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/alarm-rules/${rule.id}`, { method: 'DELETE' });
                          await onRefresh();
                        }}
                        className="p-1.5 text-slate-400 hover:text-rose-400 cursor-pointer"
                        aria-label={`Delete rule ${rule.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>

          {canEditRules && (
            <form
              onSubmit={handleCreateRule}
              className="bg-[#111827] border border-slate-800 rounded-lg p-5 space-y-3 h-fit text-xs"
            >
              <h3 className="text-sm font-semibold text-slate-100">Create Alarm Rule</h3>
              <label className="block space-y-1">
                <span className="text-slate-400">Rule Name</span>
                <input
                  type="text"
                  required
                  value={ruleName}
                  onChange={(e) => setRuleName(e.target.value)}
                  placeholder="High Anode Ch2 Alert"
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                />
              </label>
              <label className="block space-y-1">
                <span className="text-slate-400">Scope (Device)</span>
                <select
                  value={ruleDevice}
                  onChange={(e) => setRuleDevice(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                >
                  <option value="">All Devices</option>
                  {devices.map((d) => (
                    <option key={d.deviceId} value={d.deviceId}>
                      {d.deviceId}
                    </option>
                  ))}
                </select>
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-slate-400">Condition</span>
                  <select
                    value={ruleOp}
                    onChange={(e) =>
                      setRuleOp(
                        e.target.value as 'gt' | 'lt' | 'gte' | 'lte' | 'outside_range' | 'offline'
                      )
                    }
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-2 text-slate-100"
                  >
                    <option value="gt">&gt; Greater than</option>
                    <option value="gte">&gt;= At least</option>
                    <option value="lt">&lt; Less than</option>
                    <option value="lte">&lt;= At most</option>
                    <option value="outside_range">Outside range</option>
                    <option value="offline">Device Offline</option>
                  </select>
                </label>
                <label className="block space-y-1">
                  <span className="text-slate-400">Severity</span>
                  <select
                    value={ruleSeverity}
                    onChange={(e) => setRuleSeverity(e.target.value as 'warning' | 'critical')}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-2 py-2 text-slate-100"
                  >
                    <option value="warning">Warning</option>
                    <option value="critical">Critical</option>
                  </select>
                </label>
              </div>
              {ruleOp !== 'offline' && (
                <label className="block space-y-1">
                  <span className="text-slate-400">Telemetry Key</span>
                  <select
                    value={ruleKey}
                    onChange={(e) => setRuleKey(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                  >
                    {telemetryKeys.map((k) => (
                      <option key={k.keyName} value={k.keyName}>
                        {k.label} ({k.keyName})
                      </option>
                    ))}
                  </select>
                </label>
              )}
              <div className="grid grid-cols-2 gap-2">
                <label className="block space-y-1">
                  <span className="text-slate-400">
                    {ruleOp === 'offline' ? 'Timeout (sec)' : 'Threshold'}
                  </span>
                  <input
                    type="number"
                    step="any"
                    value={ruleThreshold}
                    onChange={(e) => setRuleThreshold(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 font-mono text-slate-100"
                  />
                </label>
                {ruleOp === 'outside_range' && (
                  <label className="block space-y-1">
                    <span className="text-slate-400">Max Bound</span>
                    <input
                      type="number"
                      step="any"
                      value={ruleThresholdMax}
                      onChange={(e) => setRuleThresholdMax(e.target.value)}
                      className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 font-mono text-slate-100"
                    />
                  </label>
                )}
              </div>
              <label className="block space-y-1">
                <span className="text-slate-400">Alarm Message</span>
                <input
                  type="text"
                  required
                  value={ruleMsg}
                  onChange={(e) => setRuleMsg(e.target.value)}
                  placeholder="Describe fault condition"
                  className="w-full bg-slate-900 border border-slate-700 rounded px-3 py-2 text-slate-100"
                />
              </label>
              <button
                type="submit"
                className="w-full py-2 rounded-md bg-cyan-500 text-slate-950 font-semibold flex items-center justify-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Alarm Rule</span>
              </button>
            </form>
          )}
        </div>
      )}

      {/* SUBTAB 3: STATION THRESHOLDS */}
      {subTab === 'thresholds' && (
        <div className="bg-[#111827] border border-slate-800 rounded-lg p-5">
          <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">
                Per-Station Protection Thresholds
              </h3>
              <p className="text-xs text-slate-400">
                Baseline electrical limits stored in PostgreSQL per rectifier unit
              </p>
            </div>
            <select
              value={thresholdDeviceId}
              onChange={(e) => setThresholdDeviceId(e.target.value)}
              aria-label="Select station for threshold configuration"
              className="bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-xs text-slate-100"
            >
              {devices.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.deviceId} — {d.name}
                </option>
              ))}
            </select>
          </div>

          {thresholds && (
            <form onSubmit={handleSaveThresholds} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <ThresholdInput
                  label="DC Voltage Min (VDC)"
                  value={thresholds.dcVoltageMin}
                  step="0.5"
                  disabled={!canEditRules}
                  onChange={(v) => setThresholds({ ...thresholds, dcVoltageMin: v })}
                />
                <ThresholdInput
                  label="DC Voltage Max (VDC)"
                  value={thresholds.dcVoltageMax}
                  step="0.5"
                  disabled={!canEditRules}
                  onChange={(v) => setThresholds({ ...thresholds, dcVoltageMax: v })}
                />
                <ThresholdInput
                  label="DC Current Max (A)"
                  value={thresholds.dcCurrentMax}
                  step="0.5"
                  disabled={!canEditRules}
                  onChange={(v) => setThresholds({ ...thresholds, dcCurrentMax: v })}
                />
                <ThresholdInput
                  label="Anode Ch Max (A)"
                  value={thresholds.anodeChMax}
                  step="0.5"
                  disabled={!canEditRules}
                  onChange={(v) => setThresholds({ ...thresholds, anodeChMax: v })}
                />
                <ThresholdInput
                  label="AC Input Min (VAC)"
                  value={thresholds.acVoltageMin}
                  step="1"
                  disabled={!canEditRules}
                  onChange={(v) => setThresholds({ ...thresholds, acVoltageMin: v })}
                />
                <ThresholdInput
                  label="AC Input Max (VAC)"
                  value={thresholds.acVoltageMax}
                  step="1"
                  disabled={!canEditRules}
                  onChange={(v) => setThresholds({ ...thresholds, acVoltageMax: v })}
                />
                <ThresholdInput
                  label="CSE Over-Protection (V)"
                  value={thresholds.csePotentialMin}
                  step="0.05"
                  disabled={!canEditRules}
                  onChange={(v) => setThresholds({ ...thresholds, csePotentialMin: v })}
                />
                <ThresholdInput
                  label="CSE Under-Protection (V)"
                  value={thresholds.csePotentialMax}
                  step="0.05"
                  disabled={!canEditRules}
                  onChange={(v) => setThresholds({ ...thresholds, csePotentialMax: v })}
                />
              </div>

              {canEditRules && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                  <span className="text-xs font-mono text-cyan-300">{thresholdMsg || ''}</span>
                  <button
                    type="submit"
                    disabled={savingThresholds}
                    className="px-4 py-2 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>{savingThresholds ? 'Saving...' : 'Save Thresholds'}</span>
                  </button>
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}

function ThresholdInput({
  label,
  value,
  step,
  disabled,
  onChange,
}: {
  label: string;
  value: number;
  step: string;
  disabled?: boolean;
  onChange: (val: number) => void;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="block text-xs text-slate-400">{label}</span>
      <input
        type="number"
        step={step}
        disabled={disabled}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm font-mono tabular-nums text-slate-100 disabled:opacity-60"
      />
    </label>
  );
}
