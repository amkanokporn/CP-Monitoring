import { useCallback, useEffect, useRef, useState } from 'react';
import { useAuth } from '../context/AuthContext.tsx';
import type {
  AlarmRecord,
  AlarmRule,
  CustomDashboard,
  DeviceGroup,
  DeviceProfile,
  MqttStatus,
  RectifierDevice,
  TelemetryKeyDef,
  TelemetryReading,
} from '../types/scada.ts';

export type WsConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'disconnected';

export function useScadaData() {
  const { user, getToken, authFetch } = useAuth();
  const [devices, setDevices] = useState<RectifierDevice[]>([]);
  const [profiles, setProfiles] = useState<DeviceProfile[]>([]);
  const [groups, setGroups] = useState<DeviceGroup[]>([]);
  const [telemetryKeys, setTelemetryKeys] = useState<TelemetryKeyDef[]>([]);
  const [dashboards, setDashboards] = useState<CustomDashboard[]>([]);
  const [alarmRules, setAlarmRules] = useState<AlarmRule[]>([]);
  const [alarms, setAlarms] = useState<AlarmRecord[]>([]);
  const [liveBuffer, setLiveBuffer] = useState<Record<string, TelemetryReading[]>>({});
  const [mqttStatus, setMqttStatus] = useState<MqttStatus>({
    configured: false,
    connected: false,
    topicPrefix: 'egat/cp/rectifiers',
  });
  const [wsState, setWsState] = useState<WsConnectionState>('disconnected');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const reconnectTimerRef = useRef<number | null>(null);

  const loadInitialData = useCallback(async () => {
    if (!user) return;
    setError(null);
    try {
      const [devRes, alarmRes, profRes, grpRes, keysRes, dashRes, rulesRes] =
        await Promise.all([
          authFetch('/api/devices'),
          authFetch('/api/alarms'),
          authFetch('/api/device-profiles'),
          authFetch('/api/device-groups'),
          authFetch('/api/telemetry-keys'),
          authFetch('/api/dashboards'),
          authFetch('/api/alarm-rules'),
        ]);

      if (!devRes.ok) {
        const body = (await devRes.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Failed to load devices');
      }

      const devData = (await devRes.json()) as {
        devices: RectifierDevice[];
        mqttStatus: MqttStatus;
      };
      setDevices(devData.devices);
      setMqttStatus(devData.mqttStatus);

      if (alarmRes.ok) {
        const alarmData = (await alarmRes.json()) as { alarms: AlarmRecord[] };
        setAlarms(alarmData.alarms);
      }
      if (profRes.ok) {
        const profData = (await profRes.json()) as { profiles: DeviceProfile[] };
        setProfiles(profData.profiles);
      }
      if (grpRes.ok) {
        const grpData = (await grpRes.json()) as { groups: DeviceGroup[] };
        setGroups(grpData.groups);
      }
      if (keysRes.ok) {
        const keysData = (await keysRes.json()) as { keys: TelemetryKeyDef[] };
        setTelemetryKeys(keysData.keys);
      }
      if (dashRes.ok) {
        const dashData = (await dashRes.json()) as { dashboards: CustomDashboard[] };
        setDashboards(dashData.dashboards);
      }
      if (rulesRes.ok) {
        const rulesData = (await rulesRes.json()) as { rules: AlarmRule[] };
        setAlarmRules(rulesData.rules);
      }

      setLiveBuffer((prev) => {
        const next = { ...prev };
        for (const d of devData.devices) {
          if (d.latestTelemetry && (!next[d.deviceId] || next[d.deviceId].length === 0)) {
            next[d.deviceId] = [d.latestTelemetry];
          }
        }
        return next;
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to reach SCADA backend');
    } finally {
      setLoading(false);
    }
  }, [user, authFetch]);

  useEffect(() => {
    if (!user) {
      setDevices([]);
      setAlarms([]);
      setDashboards([]);
      setWsState('disconnected');
      return;
    }

    loadInitialData();

    let cancelled = false;

    const connectWs = async () => {
      if (cancelled) return;
      const token = await getToken();
      if (!token || cancelled) return;

      setWsState((prev) => (prev === 'disconnected' ? 'connecting' : 'reconnecting'));
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        if (token === 'dev-mode') {
          ws.send(JSON.stringify({ type: 'auth', mode: 'dev' }));
        } else {
          ws.send(JSON.stringify({ type: 'auth', token }));
        }
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(event.data as string) as {
            type: string;
            data: unknown;
          };

          if (msg.type === 'init') {
            setWsState('connected');
            const payload = msg.data as {
              snapshots?: Record<string, TelemetryReading>;
              mqttStatus?: MqttStatus;
            };
            if (payload.mqttStatus) setMqttStatus(payload.mqttStatus);
            if (payload.snapshots) {
              setDevices((prev) =>
                prev.map((d) => ({
                  ...d,
                  latestTelemetry: payload.snapshots?.[d.deviceId] ?? d.latestTelemetry,
                }))
              );
            }
          } else if (msg.type === 'telemetry:update') {
            const reading = msg.data as TelemetryReading;
            setDevices((prev) =>
              prev.map((d) =>
                d.deviceId === reading.deviceId
                  ? {
                      ...d,
                      status: 'online',
                      lastSeenAt: reading.recordedAt,
                      latestTelemetry: reading,
                    }
                  : d
              )
            );
            setLiveBuffer((prev) => {
              const arr = prev[reading.deviceId] ?? [];
              const updated = [...arr, reading].slice(-48);
              return { ...prev, [reading.deviceId]: updated };
            });
          } else if (msg.type === 'device:status') {
            const statusEvt = msg.data as {
              deviceId: string;
              status: 'online' | 'offline';
              lastSeenAt: string;
            };
            setDevices((prev) =>
              prev.map((d) =>
                d.deviceId === statusEvt.deviceId
                  ? { ...d, status: statusEvt.status, lastSeenAt: statusEvt.lastSeenAt }
                  : d
              )
            );
          } else if (msg.type === 'device:updated') {
            const updatedDev = msg.data as RectifierDevice;
            setDevices((prev) => {
              const exists = prev.some((d) => d.deviceId === updatedDev.deviceId);
              if (!exists) {
                return [...prev, { ...updatedDev, latestTelemetry: null, activeAlarms: 0 }].sort(
                  (a, b) => a.deviceId.localeCompare(b.deviceId)
                );
              }
              return prev.map((d) =>
                d.deviceId === updatedDev.deviceId ? { ...d, ...updatedDev } : d
              );
            });
          } else if (msg.type === 'device:deleted') {
            const { deviceId } = msg.data as { deviceId: string };
            setDevices((prev) => prev.filter((d) => d.deviceId !== deviceId));
          } else if (msg.type === 'alarm:created') {
            const alarm = msg.data as AlarmRecord;
            setAlarms((prev) => {
              if (prev.some((a) => a.id === alarm.id)) return prev;
              return [alarm, ...prev];
            });
            setDevices((prev) =>
              prev.map((d) =>
                d.deviceId === alarm.deviceId
                  ? { ...d, activeAlarms: d.activeAlarms + 1 }
                  : d
              )
            );
          } else if (msg.type === 'alarm:updated') {
            const updated = msg.data as AlarmRecord;
            setAlarms((prev) => {
              const next = prev.map((a) => (a.id === updated.id ? updated : a));
              const activeCountForDev = next.filter(
                (a) => a.deviceId === updated.deviceId && a.status === 'active'
              ).length;
              setDevices((devs) =>
                devs.map((d) =>
                  d.deviceId === updated.deviceId ? { ...d, activeAlarms: activeCountForDev } : d
                )
              );
              return next;
            });
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        setWsState('reconnecting');
        reconnectTimerRef.current = window.setTimeout(connectWs, 3500);
      };
    };

    connectWs();

    return () => {
      cancelled = true;
      if (reconnectTimerRef.current) window.clearTimeout(reconnectTimerRef.current);
      wsRef.current?.close();
    };
  }, [user, getToken, loadInitialData]);

  return {
    devices,
    profiles,
    groups,
    telemetryKeys,
    dashboards,
    alarmRules,
    alarms,
    liveBuffer,
    mqttStatus,
    wsState,
    loading,
    error,
    refresh: loadInitialData,
  };
}
