import { useState } from 'react';
import {
  Plus,
  KeyRound,
  Trash2,
  Copy,
  Check,
  X,
  ShieldAlert,
  Cpu,
  Radio,
  BookOpen,
  Layers,
  FolderTree,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type {
  DeviceGroup,
  DeviceProfile,
  MqttStatus,
  ProvisionedCredentials,
  RectifierDevice,
} from '../types/scada.ts';

interface DevicesViewProps {
  devices: RectifierDevice[];
  profiles: DeviceProfile[];
  groups: DeviceGroup[];
  mqttStatus: MqttStatus;
  onRefresh: () => Promise<void>;
  onSelectAndMonitor: (deviceId: string) => void;
}

type DeviceSubTab = 'devices' | 'profiles' | 'groups' | 'mqtt_guide';

export function DevicesView({
  devices,
  profiles,
  groups,
  mqttStatus,
  onRefresh,
  onSelectAndMonitor,
}: DevicesViewProps) {
  const { authFetch, role } = useAuth();
  const canEdit = role === 'admin' || role === 'engineer';

  const [subTab, setSubTab] = useState<DeviceSubTab>('devices');
  const [groupFilter, setGroupFilter] = useState<string>('all');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [deviceId, setDeviceId] = useState('');
  const [name, setName] = useState('');
  const [station, setStation] = useState('');
  const [location, setLocation] = useState('');
  const [profileId, setProfileId] = useState<string>('');
  const [groupId, setGroupId] = useState<string>('');
  const [simulationMode, setSimulationMode] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [provisionedCreds, setProvisionedCreds] = useState<ProvisionedCredentials | null>(null);
  const [copiedField, setCopiedField] = useState<string | null>(null);

  // Profile & Group creation state
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileDesc, setNewProfileDesc] = useState('');
  const [newProfileTransport, setNewProfileTransport] = useState<'MQTT' | 'HTTP'>('MQTT');
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDesc, setNewGroupDesc] = useState('');

  const filteredDevices = devices.filter((d) => {
    if (groupFilter === 'all') return true;
    return String(d.groupId ?? '') === groupFilter;
  });

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await authFetch('/api/devices', {
        method: 'POST',
        body: JSON.stringify({
          deviceId,
          name,
          station,
          location,
          profileId: profileId ? Number(profileId) : null,
          groupId: groupId ? Number(groupId) : null,
          simulationMode,
        }),
      });
      const data = (await res.json()) as {
        error?: string;
        credentials?: ProvisionedCredentials;
      };
      if (!res.ok) throw new Error(data.error || 'Failed to register rectifier');
      if (data.credentials) setProvisionedCreds(data.credentials);
      setDeviceId('');
      setName('');
      setStation('');
      setLocation('');
      setShowCreateForm(false);
      await onRefresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Creation failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRotate = async (targetDeviceId: string) => {
    setError(null);
    const res = await authFetch(`/api/devices/${targetDeviceId}/rotate-credentials`, {
      method: 'POST',
    });
    const data = (await res.json()) as { error?: string; credentials?: ProvisionedCredentials };
    if (!res.ok) {
      setError(data.error || 'Failed to rotate credentials');
      return;
    }
    if (data.credentials) setProvisionedCreds(data.credentials);
    await onRefresh();
  };

  const handleToggleMode = async (dev: RectifierDevice) => {
    await authFetch(`/api/devices/${dev.deviceId}`, {
      method: 'PATCH',
      body: JSON.stringify({ simulationMode: !dev.simulationMode }),
    });
    await onRefresh();
  };

  const handleAssignGroupOrProfile = async (
    targetDeviceId: string,
    patch: { profileId?: number | null; groupId?: number | null }
  ) => {
    await authFetch(`/api/devices/${targetDeviceId}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    });
    await onRefresh();
  };

  const handleDelete = async (targetDeviceId: string) => {
    await authFetch(`/api/devices/${targetDeviceId}`, { method: 'DELETE' });
    setConfirmDeleteId(null);
    await onRefresh();
  };

  const handleCreateProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProfileName.trim()) return;
    const res = await authFetch('/api/device-profiles', {
      method: 'POST',
      body: JSON.stringify({
        name: newProfileName.trim(),
        description: newProfileDesc.trim(),
        transportType: newProfileTransport,
      }),
    });
    if (res.ok) {
      setNewProfileName('');
      setNewProfileDesc('');
      await onRefresh();
    }
  };

  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newGroupName.trim()) return;
    const res = await authFetch('/api/device-groups', {
      method: 'POST',
      body: JSON.stringify({
        name: newGroupName.trim(),
        description: newGroupDesc.trim(),
      }),
    });
    if (res.ok) {
      setNewGroupName('');
      setNewGroupDesc('');
      await onRefresh();
    }
  };

  const copyText = async (field: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedField(field);
    window.setTimeout(() => setCopiedField(null), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Sub-Navigation Bar */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg p-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-900 border border-slate-800 rounded-md">
          <button
            type="button"
            onClick={() => setSubTab('devices')}
            className={`px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              subTab === 'devices'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Devices ({devices.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('profiles')}
            className={`px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              subTab === 'profiles'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Device Profiles ({profiles.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('groups')}
            className={`px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              subTab === 'groups'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <FolderTree className="w-3.5 h-3.5" />
            <span>Device Groups ({groups.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setSubTab('mqtt_guide')}
            className={`px-3 py-1.5 text-xs font-medium rounded flex items-center gap-1.5 cursor-pointer whitespace-nowrap ${
              subTab === 'mqtt_guide'
                ? 'bg-cyan-500 text-slate-950 font-semibold'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            <BookOpen className="w-3.5 h-3.5" />
            <span>ESP8266 MQTT Guide</span>
          </button>
        </div>

        {subTab === 'devices' && (
          <div className="flex flex-wrap items-center gap-2">
            <select
              value={groupFilter}
              onChange={(e) => setGroupFilter(e.target.value)}
              aria-label="Filter by Device Group"
              className="bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-xs text-slate-100"
            >
              <option value="all">All Device Groups</option>
              {groups.map((g) => (
                <option key={g.id} value={String(g.id)}>
                  {g.name}
                </option>
              ))}
            </select>

            {canEdit && (
              <button
                type="button"
                onClick={() => setShowCreateForm((v) => !v)}
                className="px-4 py-2 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
              >
                <Plus className="w-4 h-4" />
                <span>Register Rectifier</span>
              </button>
            )}
          </div>
        )}
      </div>

      {error && (
        <div className="p-3.5 rounded-md bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
          {error}
        </div>
      )}

      {/* SUBTAB 1: DEVICES */}
      {subTab === 'devices' && (
        <>
          {showCreateForm && canEdit && (
            <form
              onSubmit={handleCreate}
              className="bg-[#111827] border border-slate-800 rounded-lg p-5 space-y-4"
            >
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <h3 className="text-sm font-semibold text-slate-100">
                  Register & Provision CP Transformer Rectifier
                </h3>
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="text-slate-400 hover:text-slate-200 cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-400">Unique Device ID</span>
                  <input
                    type="text"
                    required
                    placeholder="EGAT-CP-05"
                    value={deviceId}
                    onChange={(e) => setDeviceId(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm font-mono text-slate-100"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-400">Rectifier Unit Name</span>
                  <input
                    type="text"
                    required
                    placeholder="Mae Moh Pipeline TR-05"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-400">Substation / Corridor</span>
                  <input
                    type="text"
                    required
                    placeholder="Mae Moh Power Plant"
                    value={station}
                    onChange={(e) => setStation(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-400">Field Location</span>
                  <input
                    type="text"
                    required
                    placeholder="KM 12+400 Junction Valve"
                    value={location}
                    onChange={(e) => setLocation(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                  />
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-400">Device Profile</span>
                  <select
                    value={profileId}
                    onChange={(e) => setProfileId(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">Default Profile</option>
                    {profiles.map((p) => (
                      <option key={p.id} value={String(p.id)}>
                        {p.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-400">Device Group</span>
                  <select
                    value={groupId}
                    onChange={(e) => setGroupId(e.target.value)}
                    className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                  >
                    <option value="">Unassigned Group</option>
                    {groups.map((g) => (
                      <option key={g.id} value={String(g.id)}>
                        {g.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={simulationMode}
                  onChange={(e) => setSimulationMode(e.target.checked)}
                />
                <span>Start in Simulator mode (uncheck when connecting live ESP8266 hardware)</span>
              </label>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setShowCreateForm(false)}
                  className="px-4 py-2 rounded-md border border-slate-700 text-xs text-slate-300 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submitting}
                  className="px-4 py-2 rounded-md bg-cyan-500 text-slate-950 text-xs font-semibold cursor-pointer disabled:opacity-50"
                >
                  {submitting ? 'Provisioning...' : 'Create & Generate Credentials'}
                </button>
              </div>
            </form>
          )}

          <div className="bg-[#111827] border border-slate-800 rounded-lg overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-slate-400 font-medium bg-slate-900/40">
                    <th className="py-3 px-4">Device ID & Name</th>
                    <th className="py-3 px-4">Profile / Group</th>
                    <th className="py-3 px-4">MQTT & Token</th>
                    <th className="py-3 px-4">Data Source</th>
                    <th className="py-3 px-4">Status & Last Seen</th>
                    {canEdit && <th className="py-3 px-4 text-right">Actions</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/80">
                  {filteredDevices.map((dev) => (
                    <tr key={dev.deviceId} className="hover:bg-slate-900/40">
                      <td className="py-3.5 px-4">
                        <button
                          type="button"
                          onClick={() => onSelectAndMonitor(dev.deviceId)}
                          className="text-left group cursor-pointer"
                        >
                          <div className="font-mono font-semibold text-cyan-400 group-hover:underline">
                            {dev.deviceId}
                          </div>
                          <div className="text-slate-200 mt-0.5">{dev.name}</div>
                          <div className="text-slate-500 mt-0.5">{dev.station}</div>
                        </button>
                      </td>
                      <td className="py-3.5 px-4 space-y-1.5">
                        <select
                          disabled={!canEdit}
                          value={dev.profileId ?? ''}
                          onChange={(e) =>
                            handleAssignGroupOrProfile(dev.deviceId, {
                              profileId: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          aria-label={`Profile for ${dev.deviceId}`}
                          className="block w-44 bg-slate-900 border border-slate-800 rounded px-2 py-1 text-[11px] text-slate-200 disabled:opacity-60"
                        >
                          <option value="">No Profile</option>
                          {profiles.map((p) => (
                            <option key={p.id} value={String(p.id)}>
                              {p.name}
                            </option>
                          ))}
                        </select>
                        <select
                          disabled={!canEdit}
                          value={dev.groupId ?? ''}
                          onChange={(e) =>
                            handleAssignGroupOrProfile(dev.deviceId, {
                              groupId: e.target.value ? Number(e.target.value) : null,
                            })
                          }
                          aria-label={`Group for ${dev.deviceId}`}
                          className="block w-44 bg-slate-900 border border-slate-800 rounded px-2 py-1 text-[11px] text-slate-400 disabled:opacity-60"
                        >
                          <option value="">No Group</option>
                          {groups.map((g) => (
                            <option key={g.id} value={String(g.id)}>
                              {g.name}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="py-3.5 px-4 font-mono">
                        <div className="text-slate-200">{dev.mqttUsername}</div>
                        <div className="text-slate-500 mt-0.5">{dev.apiTokenPrefix}</div>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <button
                          type="button"
                          disabled={!canEdit}
                          onClick={() => handleToggleMode(dev)}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 cursor-pointer disabled:opacity-60"
                        >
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
                        </button>
                      </td>
                      <td className="py-3.5 px-4 whitespace-nowrap font-mono">
                        <div className={dev.status === 'online' ? 'text-emerald-400' : 'text-rose-400'}>
                          {dev.status === 'online' ? '● Online' : '✖ Offline'}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5 tabular-nums">
                          {dev.lastSeenAt
                            ? new Date(dev.lastSeenAt).toLocaleString('en-GB', { hour12: false })
                            : 'Never connected'}
                        </div>
                      </td>
                      {canEdit && (
                        <td className="py-3.5 px-4 text-right whitespace-nowrap space-x-2">
                          <button
                            type="button"
                            onClick={() => handleRotate(dev.deviceId)}
                            className="px-2.5 py-1 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                          >
                            <KeyRound className="w-3 h-3 text-amber-400" />
                            <span>Rotate Secret</span>
                          </button>

                          {confirmDeleteId === dev.deviceId ? (
                            <span className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => handleDelete(dev.deviceId)}
                                className="px-2 py-1 rounded bg-rose-600 text-white cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-2 py-1 rounded border border-slate-700 text-slate-300 cursor-pointer"
                              >
                                Cancel
                              </button>
                            </span>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(dev.deviceId)}
                              className="p-1.5 rounded border border-slate-800 hover:border-rose-500/40 text-slate-400 hover:text-rose-400 cursor-pointer"
                              aria-label={`Delete ${dev.deviceId}`}
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}

      {/* SUBTAB 2: DEVICE PROFILES */}
      {subTab === 'profiles' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-[#111827] border border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-slate-100">Device Profiles</h3>
              <p className="text-xs text-slate-400">
                Standardized hardware ratings, transport protocol, and offline watchdog timeouts
              </p>
            </div>
            <div className="divide-y divide-slate-800">
              {profiles.map((p) => (
                <div key={p.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                  <div>
                    <div className="font-semibold text-slate-100 text-sm">{p.name}</div>
                    <div className="text-slate-400 mt-0.5">{p.description}</div>
                    <div className="font-mono text-slate-500 mt-1.5">
                      Transport: {p.transportType} · Rated: {p.defaultRatedVoltage}V / {p.defaultRatedCurrent}A · Timeout: {p.heartbeatTimeoutSec}s
                    </div>
                  </div>
                  {canEdit && (
                    <button
                      type="button"
                      onClick={async () => {
                        await authFetch(`/api/device-profiles/${p.id}`, { method: 'DELETE' });
                        await onRefresh();
                      }}
                      className="p-2 text-slate-400 hover:text-rose-400 cursor-pointer"
                      aria-label={`Delete ${p.name}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>

          {canEdit && (
            <form
              onSubmit={handleCreateProfile}
              className="bg-[#111827] border border-slate-800 rounded-lg p-5 space-y-4 h-fit"
            >
              <h3 className="text-sm font-semibold text-slate-100">New Device Profile</h3>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Profile Name</span>
                <input
                  type="text"
                  required
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  placeholder="EGAT High-Power 50V/100A"
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Transport</span>
                <select
                  value={newProfileTransport}
                  onChange={(e) => setNewProfileTransport(e.target.value as 'MQTT' | 'HTTP')}
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                >
                  <option value="MQTT">Mosquitto MQTT</option>
                  <option value="HTTP">HTTPS Bearer Ingest</option>
                </select>
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Description</span>
                <input
                  type="text"
                  value={newProfileDesc}
                  onChange={(e) => setNewProfileDesc(e.target.value)}
                  placeholder="Hardware template description"
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                />
              </label>
              <button
                type="submit"
                className="w-full py-2 rounded-md bg-cyan-500 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Create Profile
              </button>
            </form>
          )}
        </div>
      )}

      {/* SUBTAB 3: DEVICE GROUPS */}
      {subTab === 'groups' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          <div className="lg:col-span-2 bg-[#111827] border border-slate-800 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-800">
              <h3 className="text-sm font-semibold text-slate-100">Device Groups</h3>
              <p className="text-xs text-slate-400">
                Logical corridor and substation asset groupings
              </p>
            </div>
            <div className="divide-y divide-slate-800">
              {groups.map((g) => {
                const memberCount = devices.filter((d) => d.groupId === g.id).length;
                return (
                  <div key={g.id} className="p-4 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <div className="font-semibold text-slate-100 text-sm">{g.name}</div>
                      <div className="text-slate-400 mt-0.5">{g.description}</div>
                      <div className="font-mono text-cyan-400 mt-1">{memberCount} assigned units</div>
                    </div>
                    {canEdit && (
                      <button
                        type="button"
                        onClick={async () => {
                          await authFetch(`/api/device-groups/${g.id}`, { method: 'DELETE' });
                          await onRefresh();
                        }}
                        className="p-2 text-slate-400 hover:text-rose-400 cursor-pointer"
                        aria-label={`Delete ${g.name}`}
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {canEdit && (
            <form
              onSubmit={handleCreateGroup}
              className="bg-[#111827] border border-slate-800 rounded-lg p-5 space-y-4 h-fit"
            >
              <h3 className="text-sm font-semibold text-slate-100">New Device Group</h3>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Group Name</span>
                <input
                  type="text"
                  required
                  value={newGroupName}
                  onChange={(e) => setNewGroupName(e.target.value)}
                  placeholder="Northern Corridor Line"
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                />
              </label>
              <label className="block space-y-1.5">
                <span className="text-xs text-slate-400">Description</span>
                <input
                  type="text"
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  placeholder="Pipeline segment & stations"
                  className="w-full bg-slate-900 border border-slate-700 rounded-md px-3 py-2 text-sm text-slate-100"
                />
              </label>
              <button
                type="submit"
                className="w-full py-2 rounded-md bg-cyan-500 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Create Group
              </button>
            </form>
          )}
        </div>
      )}

      {/* SUBTAB 4: ESP8266 MQTT CONNECTION GUIDE */}
      {subTab === 'mqtt_guide' && (
        <div className="bg-[#111827] border border-slate-800 rounded-lg p-6 space-y-5 text-xs">
          <div>
            <h3 className="text-base font-semibold text-slate-100">
              Arduino Mega 2560 + ESP8266 Mosquitto MQTT Integration Guide
            </h3>
            <p className="text-slate-400 mt-1">
              Follow these steps to switch any station from Simulated Telemetry to live field hardware.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-slate-900/70 border border-slate-800 rounded-md p-4 space-y-2">
              <div className="font-mono text-cyan-400 font-semibold">01. Provision Credentials</div>
              <p className="text-slate-300 leading-relaxed">
                Register the unit under <strong>Devices</strong> (or click <strong>Rotate Secret</strong>) to obtain its unique <code className="text-slate-100">mqttUsername</code>, <code className="text-slate-100">mqttPassword</code>, and <code className="text-slate-100">apiAccessToken</code>.
              </p>
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-md p-4 space-y-2">
              <div className="font-mono text-cyan-400 font-semibold">02. Configure Topic & LWT</div>
              <p className="text-slate-300 leading-relaxed">
                Publish JSON frames every 5s to <code className="text-slate-100">{mqttStatus.topicPrefix}/&lt;DEVICE_ID&gt;/telemetry</code> (QoS 1) and configure Last Will & Testament on <code className="text-slate-100">.../lwt</code> with payload <code className="text-slate-100">"offline"</code>.
              </p>
            </div>
            <div className="bg-slate-900/70 border border-slate-800 rounded-md p-4 space-y-2">
              <div className="font-mono text-cyan-400 font-semibold">03. Disable Simulator Mode</div>
              <p className="text-slate-300 leading-relaxed">
                Toggle the unit's <strong>Data Source</strong> to <strong>Real Hardware</strong> so simulated frames stop and incoming MQTT/HTTP packets drive the live SCADA dashboard.
              </p>
            </div>
          </div>

          <div className="bg-slate-950 border border-slate-800 rounded-md p-4 font-mono text-[11px] text-slate-300 overflow-x-auto space-y-2">
            <div className="text-slate-500">Required JSON Telemetry Payload (ESP8266 -&gt; Mosquitto):</div>
            <pre>{`Topic: ${mqttStatus.topicPrefix}/EGAT-CP-01/telemetry
{
  "dcVoltage": 26.42,
  "dcCurrent": 31.18,
  "anodeCh1": 8.40,
  "anodeCh2": 7.82,
  "anodeCh3": 7.45,
  "anodeCh4": 7.51,
  "acVoltageL1": 380.4,
  "acVoltageL2": 379.8,
  "acVoltageL3": 381.1,
  "acFrequency": 50.01,
  "csePotential": -1.042
}`}</pre>
          </div>
        </div>
      )}

      {/* One-Time Provisioning Credentials Modal */}
      {provisionedCreds && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="w-full max-w-xl bg-[#111827] border border-slate-700 rounded-lg p-6 space-y-5">
            <div className="flex items-start justify-between gap-4">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="w-5 h-5 text-amber-400 shrink-0" />
                <div>
                  <h3 className="text-base font-semibold text-slate-100">
                    One-Time Device Credentials — {provisionedCreds.deviceId}
                  </h3>
                  <p className="text-xs text-amber-300/90 mt-0.5">
                    Flash these credentials onto your ESP8266 now. Only scrypt hashes are stored in PostgreSQL.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setProvisionedCreds(null)}
                className="text-slate-400 hover:text-slate-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <CredentialRow
                label="API Access Token (HTTP Bearer)"
                value={provisionedCreds.apiAccessToken}
                copied={copiedField === 'api'}
                onCopy={() => copyText('api', provisionedCreds.apiAccessToken)}
              />
              <CredentialRow
                label="Mosquitto MQTT Username"
                value={provisionedCreds.mqttUsername}
                copied={copiedField === 'mqttUser'}
                onCopy={() => copyText('mqttUser', provisionedCreds.mqttUsername)}
              />
              <CredentialRow
                label="Mosquitto MQTT Password"
                value={provisionedCreds.mqttPassword}
                copied={copiedField === 'mqttPass'}
                onCopy={() => copyText('mqttPass', provisionedCreds.mqttPassword)}
              />
              <CredentialRow
                label="MQTT Telemetry Topic"
                value={`${mqttStatus.topicPrefix}/${provisionedCreds.deviceId}/telemetry`}
                copied={copiedField === 'topic'}
                onCopy={() =>
                  copyText(
                    'topic',
                    `${mqttStatus.topicPrefix}/${provisionedCreds.deviceId}/telemetry`
                  )
                }
              />
            </div>

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setProvisionedCreds(null)}
                className="px-4 py-2 rounded-md bg-cyan-500 hover:bg-cyan-400 text-slate-950 text-xs font-semibold cursor-pointer"
              >
                Done, Secrets Saved
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function CredentialRow({
  label,
  value,
  copied,
  onCopy,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
}) {
  return (
    <div className="bg-slate-900 border border-slate-800 rounded-md p-3 flex items-center justify-between gap-3">
      <div className="min-w-0">
        <div className="text-slate-400 mb-0.5">{label}</div>
        <div className="font-mono text-slate-100 truncate">{value}</div>
      </div>
      <button
        type="button"
        onClick={onCopy}
        className="px-2.5 py-1.5 rounded border border-slate-700 hover:bg-slate-800 text-slate-200 flex items-center gap-1 shrink-0 cursor-pointer"
      >
        {copied ? (
          <>
            <Check className="w-3.5 h-3.5 text-emerald-400" />
            <span>Copied</span>
          </>
        ) : (
          <>
            <Copy className="w-3.5 h-3.5" />
            <span>Copy</span>
          </>
        )}
      </button>
    </div>
  );
}
