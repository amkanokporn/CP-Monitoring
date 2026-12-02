import { useCallback, useEffect, useState } from 'react';
import { Shield, RefreshCw, Server, Lock } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import type { AppUserRecord, MqttStatus, UserRole } from '../types/scada.ts';

const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  admin: 'Full system control: users, roles, dashboards, devices, rules, and remote commands',
  engineer: 'Build dashboards, register devices, rotate MQTT credentials, edit telemetry keys & rules',
  operator: 'Monitor stations, export CSV, acknowledge/resolve alarms, and operate tap/power controls',
  viewer: 'Read-only monitoring across dashboards, telemetry charts, alarms, and device inventory',
};

export function UsersView({ mqttStatus }: { mqttStatus?: MqttStatus }) {
  const { authFetch, authEnabled, role: currentRole, user: currentUser, refreshRole } = useAuth();
  const [users, setUsers] = useState<AppUserRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);

  const loadUsers = useCallback(async () => {
    if (currentRole !== 'admin') {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/users');
      const data = (await res.json()) as { users?: AppUserRecord[]; error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to load users');
      setUsers(data.users ?? []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load users');
    } finally {
      setLoading(false);
    }
  }, [authFetch, currentRole]);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const handleRoleChange = async (uid: string, nextRole: UserRole) => {
    setError(null);
    setFeedback(null);
    try {
      const res = await authFetch(`/api/users/${uid}/role`, {
        method: 'PATCH',
        body: JSON.stringify({ role: nextRole }),
      });
      const data = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(data.error || 'Failed to update role');
      setFeedback(`Updated user role to ${nextRole}`);
      await loadUsers();
      if (uid === currentUser?.uid) await refreshRole();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Role update error');
    }
  };

  return (
    <div className="space-y-6">
      {/* System & Authentication Mode Card */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="bg-[#111827] border border-slate-800 rounded-lg p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Access & Authentication Mode</h3>
            <Lock className="w-4 h-4 text-amber-400" />
          </div>
          <p className="text-xs text-slate-300 leading-relaxed">
            Status:{' '}
            <strong className="font-mono text-amber-300">
              {authEnabled ? 'Firebase Google Sign-In Enforced' : 'Development Bypass Active'}
            </strong>
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            Firebase config and RBAC middleware remain intact. Set{' '}
            <code className="font-mono text-slate-200">ENABLE_FIREBASE_AUTH=true</code> and{' '}
            <code className="font-mono text-slate-200">VITE_ENABLE_FIREBASE_AUTH=true</code> to restore mandatory Google Sign-In.
          </p>
        </div>

        <div className="bg-[#111827] border border-slate-800 rounded-lg p-5 space-y-2">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-slate-100">Mosquitto MQTT & Ingestion</h3>
            <Server className="w-4 h-4 text-cyan-400" />
          </div>
          <p className="text-xs text-slate-300 font-mono">
            Topic Prefix: {mqttStatus?.topicPrefix || 'egat/cp/rectifiers'}
          </p>
          <p className="text-xs text-slate-400 leading-relaxed">
            Device API Token verification (<code className="font-mono text-slate-200">/api/ingest/telemetry</code>) and Mosquitto auth/ACL hooks remain strictly enforced in all modes.
          </p>
        </div>
      </div>

      {/* Role Permissions Matrix */}
      <div className="bg-[#111827] border border-slate-800 rounded-lg p-5 space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-100">
              Role-Based Access Control (RBAC)
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Active session role: <strong className="text-cyan-400 uppercase font-mono">{currentRole}</strong>
            </p>
          </div>
          <Shield className="w-5 h-5 text-cyan-400" />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          {(['admin', 'engineer', 'operator', 'viewer'] as const).map((r) => (
            <div
              key={r}
              className={`p-3.5 rounded-md border ${
                currentRole === r
                  ? 'bg-cyan-500/10 border-cyan-500/40'
                  : 'bg-slate-900/60 border-slate-800'
              }`}
            >
              <div className="font-mono font-semibold uppercase text-slate-100">{r}</div>
              <p className="text-slate-400 mt-1.5 leading-relaxed">{ROLE_DESCRIPTIONS[r]}</p>
            </div>
          ))}
        </div>
      </div>

      {currentRole === 'admin' && (
        <div className="bg-[#111827] border border-slate-800 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between">
            <div>
              <h3 className="text-sm font-semibold text-slate-100">Registered Platform Users</h3>
              <p className="text-xs text-slate-400">
                Assign roles stored in PostgreSQL and enforced on API routes
              </p>
            </div>
            <button
              type="button"
              onClick={loadUsers}
              className="px-3 py-1.5 rounded border border-slate-700 bg-slate-900 text-xs text-slate-200 flex items-center gap-1.5 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
          </div>

          {error && (
            <div className="m-4 p-3 rounded bg-rose-500/10 border border-rose-500/30 text-xs text-rose-300">
              {error}
            </div>
          )}
          {feedback && (
            <div className="m-4 p-3 rounded bg-cyan-500/10 border border-cyan-500/30 text-xs font-mono text-cyan-200">
              {feedback}
            </div>
          )}

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400 bg-slate-900/40">
                  <th className="py-3 px-4">Operator Email</th>
                  <th className="py-3 px-4">Display Name</th>
                  <th className="py-3 px-4">Joined</th>
                  <th className="py-3 px-4 text-right">Assigned Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/80">
                {users.map((u) => (
                  <tr key={u.uid} className="hover:bg-slate-900/40">
                    <td className="py-3.5 px-4 font-mono text-slate-200">
                      {u.email}
                      {u.uid === currentUser?.uid && (
                        <span className="ml-2 text-cyan-400">(active)</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-300">{u.displayName || '—'}</td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-slate-400">
                      {new Date(u.createdAt).toLocaleDateString('en-GB')}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <select
                        value={u.role}
                        onChange={(e) => handleRoleChange(u.uid, e.target.value as UserRole)}
                        aria-label={`Role for ${u.email}`}
                        className="bg-slate-900 border border-slate-700 rounded px-2.5 py-1.5 font-mono text-xs text-slate-100"
                      >
                        <option value="admin">Admin</option>
                        <option value="engineer">Engineer</option>
                        <option value="operator">Operator</option>
                        <option value="viewer">Viewer</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
