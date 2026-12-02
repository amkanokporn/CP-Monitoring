import { WebSocket } from 'ws';
import {
  createOfflineAlarmIfNeeded,
  evaluateAlarmsForTelemetry,
  getLatestTelemetryForAllDevices,
  insertTelemetryReading,
  listDevices,
  TelemetryPayload,
  updateDevice,
} from '../db/repository.ts';

interface SimProfile {
  phase: number;
  baseVdc: number;
  baseIdc: number;
  baseCse: number;
  tapOffset: number;
}

const DEFAULT_PROFILES: Record<string, SimProfile> = {
  'EGAT-CP-01': { phase: 0.2, baseVdc: 26.4, baseIdc: 31.2, baseCse: -1.04, tapOffset: 0 },
  'EGAT-CP-02': { phase: 1.4, baseVdc: 29.1, baseIdc: 36.8, baseCse: -0.98, tapOffset: 0 },
  'EGAT-CP-03': { phase: 2.7, baseVdc: 33.4, baseIdc: 42.1, baseCse: -0.82, tapOffset: 0 },
  'EGAT-CP-04': { phase: 0.9, baseVdc: 24.5, baseIdc: 28.0, baseCse: -1.01, tapOffset: 0 },
};

class TelemetryEngine {
  private clients = new Set<WebSocket>();
  private latestSnapshot = new Map<string, TelemetryPayload>();
  private profiles = new Map<string, SimProfile>();
  private intervalHandle: NodeJS.Timeout | null = null;
  private tickCount = 0;

  public addClient(ws: WebSocket) {
    this.clients.add(ws);
    if (!this.intervalHandle) {
      this.startLoop();
    }
  }

  public removeClient(ws: WebSocket) {
    this.clients.delete(ws);
    if (this.clients.size === 0 && this.intervalHandle) {
      clearInterval(this.intervalHandle);
      this.intervalHandle = null;
    }
  }

  public broadcast(eventType: string, data: unknown) {
    const message = JSON.stringify({
      type: eventType,
      timestamp: new Date().toISOString(),
      data,
    });
    for (const client of this.clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(message);
      }
    }
  }

  public getLatestSnapshotMap() {
    return Object.fromEntries(this.latestSnapshot.entries());
  }

  public adjustTapOffset(deviceId: string, deltaVdc: number) {
    const profile = this.getOrCreateProfile(deviceId);
    profile.tapOffset = Math.max(-12, Math.min(12, profile.tapOffset + deltaVdc));
  }

  public async ingestTelemetry(payload: TelemetryPayload, persistToDb = true) {
    this.latestSnapshot.set(payload.deviceId, payload);
    this.broadcast('telemetry:update', payload);

    if (persistToDb) {
      await insertTelemetryReading(payload);
      const newAlarms = await evaluateAlarmsForTelemetry(payload);
      for (const alarm of newAlarms) {
        this.broadcast('alarm:created', alarm);
      }
    }
  }

  public async handleDeviceStatusChange(deviceId: string, status: 'online' | 'offline') {
    await updateDevice(deviceId, { status });
    this.broadcast('device:status', { deviceId, status, lastSeenAt: new Date().toISOString() });
    if (status === 'offline') {
      const alarm = await createOfflineAlarmIfNeeded(deviceId);
      if (alarm) {
        this.broadcast('alarm:created', alarm);
      }
    }
  }

  private getOrCreateProfile(deviceId: string): SimProfile {
    let profile = this.profiles.get(deviceId);
    if (!profile) {
      profile = DEFAULT_PROFILES[deviceId]
        ? { ...DEFAULT_PROFILES[deviceId] }
        : { phase: Math.random() * 6, baseVdc: 27.5, baseIdc: 32.0, baseCse: -1.02, tapOffset: 0 };
      this.profiles.set(deviceId, profile);
    }
    return profile;
  }

  private startLoop() {
    if (this.intervalHandle) return;
    if (process.env.SIMULATION_ENABLED === 'false') return;

    this.intervalHandle = setInterval(async () => {
      if (this.clients.size === 0) return;
      this.tickCount += 1;
      const shouldPersist = this.tickCount % 4 === 0; // Persist every 12s to PostgreSQL

      try {
        const devices = await listDevices();
        const now = Date.now();

        for (const dev of devices) {
          // Watchdog for real hardware devices not in simulation mode
          if (!dev.simulationMode && dev.status === 'online' && dev.lastSeenAt) {
            const ageMs = now - new Date(dev.lastSeenAt).getTime();
            if (ageMs > 45_000) {
              await this.handleDeviceStatusChange(dev.deviceId, 'offline');
            }
            continue;
          }

          if (!dev.simulationMode || dev.status === 'offline') {
            continue;
          }

          const profile = this.getOrCreateProfile(dev.deviceId);
          profile.phase += 0.35;

          const wave = Math.sin(profile.phase);
          const harmonic = Math.cos(profile.phase * 1.9) * 0.25;
          const dcVoltage = Number(
            Math.min(50, Math.max(0, profile.baseVdc + profile.tapOffset + wave * 0.65 + harmonic)).toFixed(2)
          );
          const currentScale = Math.max(0.2, dcVoltage / Math.max(1, profile.baseVdc));
          const dcCurrent = Number(
            Math.min(50, Math.max(0, profile.baseIdc * currentScale + wave * 0.9 + harmonic * 0.7)).toFixed(2)
          );

          const ch1 = Number(Math.min(20, Math.max(0, dcCurrent * 0.27 + wave * 0.2)).toFixed(2));
          const ch2 = Number(Math.min(20, Math.max(0, dcCurrent * 0.25 - harmonic * 0.2)).toFixed(2));
          const ch3 = Number(Math.min(20, Math.max(0, dcCurrent * 0.24 + harmonic * 0.15)).toFixed(2));
          const ch4 = Number(Math.min(20, Math.max(0, dcCurrent - (ch1 + ch2 + ch3))).toFixed(2));

          const cseShift = -profile.tapOffset * 0.015;
          const csePotential = Number(
            Math.min(2, Math.max(-2, profile.baseCse + cseShift + wave * 0.018)).toFixed(3)
          );

          const payload: TelemetryPayload = {
            deviceId: dev.deviceId,
            dcVoltage,
            dcCurrent,
            anodeCh1: ch1,
            anodeCh2: ch2,
            anodeCh3: ch3,
            anodeCh4: ch4,
            acVoltageL1: Number((380.2 + wave * 1.8 + harmonic).toFixed(1)),
            acVoltageL2: Number((379.7 - wave * 1.4 + harmonic).toFixed(1)),
            acVoltageL3: Number((381.0 + wave * 1.1 - harmonic).toFixed(1)),
            acFrequency: Number((50.0 + wave * 0.03).toFixed(2)),
            csePotential,
            source: 'simulator',
            recordedAt: new Date(now),
          };

          await this.ingestTelemetry(payload, shouldPersist);
        }
      } catch (error) {
        console.error('Telemetry simulation tick error:', error);
      }
    }, 3000);
  }

  public async warmupSnapshotFromDb() {
    if (this.latestSnapshot.size > 0) return;
    const dbLatest = await getLatestTelemetryForAllDevices();
    for (const [deviceId, row] of Object.entries(dbLatest)) {
      if (row) {
        this.latestSnapshot.set(deviceId, {
          deviceId: row.deviceId,
          dcVoltage: row.dcVoltage,
          dcCurrent: row.dcCurrent,
          anodeCh1: row.anodeCh1,
          anodeCh2: row.anodeCh2,
          anodeCh3: row.anodeCh3,
          anodeCh4: row.anodeCh4,
          acVoltageL1: row.acVoltageL1,
          acVoltageL2: row.acVoltageL2,
          acVoltageL3: row.acVoltageL3,
          acFrequency: row.acFrequency,
          csePotential: row.csePotential,
          source: (row.source as 'simulator' | 'mqtt' | 'http_ingest') || 'simulator',
          recordedAt: row.recordedAt,
        });
      }
    }
  }
}

export const telemetryEngine = new TelemetryEngine();
