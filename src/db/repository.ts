import { and, desc, eq, gte, lte, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  alarmRules,
  alarms,
  alarmThresholds,
  dashboards,
  DashboardWidgetConfig,
  deviceGroups,
  deviceProfiles,
  rectifierDevices,
  telemetryKeys,
  telemetryReadings,
} from './schema.ts';
import {
  generateApiToken,
  generateMqttCredentials,
  hashSecret,
  verifySecret,
} from '../lib/security.ts';

export interface TelemetryPayload {
  deviceId: string;
  dcVoltage: number;
  dcCurrent: number;
  anodeCh1: number;
  anodeCh2: number;
  anodeCh3: number;
  anodeCh4: number;
  acVoltageL1: number;
  acVoltageL2: number;
  acVoltageL3: number;
  acFrequency: number;
  csePotential: number;
  source: 'simulator' | 'mqtt' | 'http_ingest';
  recordedAt?: Date;
}

export interface PublicDevice {
  id: number;
  deviceId: string;
  name: string;
  station: string;
  location: string;
  hardwareType: string;
  profileId: number | null;
  groupId: number | null;
  mqttUsername: string;
  apiTokenPrefix: string;
  status: string;
  simulationMode: boolean;
  ratedDcVoltage: number;
  ratedDcCurrent: number;
  lastSeenAt: Date | null;
  createdAt: Date;
}

const PUBLIC_DEVICE_COLUMNS = {
  id: rectifierDevices.id,
  deviceId: rectifierDevices.deviceId,
  name: rectifierDevices.name,
  station: rectifierDevices.station,
  location: rectifierDevices.location,
  hardwareType: rectifierDevices.hardwareType,
  profileId: rectifierDevices.profileId,
  groupId: rectifierDevices.groupId,
  mqttUsername: rectifierDevices.mqttUsername,
  apiTokenPrefix: rectifierDevices.apiTokenPrefix,
  status: rectifierDevices.status,
  simulationMode: rectifierDevices.simulationMode,
  ratedDcVoltage: rectifierDevices.ratedDcVoltage,
  ratedDcCurrent: rectifierDevices.ratedDcCurrent,
  lastSeenAt: rectifierDevices.lastSeenAt,
  createdAt: rectifierDevices.createdAt,
};

let seedPromise: Promise<void> | null = null;

export async function ensureSeeded(): Promise<void> {
  if (seedPromise) return seedPromise;

  seedPromise = (async () => {
    try {
      // 1. Seed Device Profiles if empty
      const existingProfiles = await db.select({ id: deviceProfiles.id }).from(deviceProfiles).limit(1);
      let defaultProfileId: number | null = existingProfiles[0]?.id ?? null;

      if (existingProfiles.length === 0) {
        const insertedProfiles = await db
          .insert(deviceProfiles)
          .values([
            {
              name: 'EGAT Standard 50V/50A CP Rectifier',
              description: '3-Phase 380VAC Transformer Rectifier with 4 Anode Channels & CSE',
              transportType: 'MQTT',
              defaultRatedVoltage: 50,
              defaultRatedCurrent: 50,
              heartbeatTimeoutSec: 45,
            },
            {
              name: 'EGAT Remote Solar CP Unit 24V/20A',
              description: 'Compact remote cathodic protection station over ESP8266 MQTT',
              transportType: 'MQTT',
              defaultRatedVoltage: 24,
              defaultRatedCurrent: 20,
              heartbeatTimeoutSec: 90,
            },
          ])
          .returning();
        defaultProfileId = insertedProfiles[0]?.id ?? null;
      }

      // 2. Seed Device Groups if empty
      const existingGroups = await db.select({ id: deviceGroups.id }).from(deviceGroups).limit(1);
      let defaultGroupId: number | null = existingGroups[0]?.id ?? null;

      if (existingGroups.length === 0) {
        const insertedGroups = await db
          .insert(deviceGroups)
          .values([
            {
              name: 'Central Gas Pipeline Corridor',
              description: 'Wang Noi, Bang Pakong & South Bangkok pipeline cathodic stations',
            },
            {
              name: 'Southern Transmission Line',
              description: 'Songkhla & Chana gas receiving pipeline stations',
            },
          ])
          .returning();
        defaultGroupId = insertedGroups[0]?.id ?? null;
      }

      // 3. Seed Telemetry Keys catalog if empty
      const existingKeys = await db.select({ id: telemetryKeys.id }).from(telemetryKeys).limit(1);
      if (existingKeys.length === 0) {
        await db.insert(telemetryKeys).values([
          { keyName: 'dcVoltage', label: 'DC Output Voltage', unit: 'VDC', minRange: 0, maxRange: 50, decimals: 2, category: 'DC Output', description: 'Rectifier DC bus output voltage (0-50 VDC)' },
          { keyName: 'dcCurrent', label: 'DC Output Current', unit: 'A', minRange: 0, maxRange: 50, decimals: 2, category: 'DC Output', description: 'Total DC cathodic protection current (0-50 A)' },
          { keyName: 'csePotential', label: 'Permanent CSE Potential', unit: 'V', minRange: -2, maxRange: 2, decimals: 3, category: 'Cathodic Potential', description: 'Pipe-to-soil potential vs Cu/CuSO4 reference electrode' },
          { keyName: 'anodeCh1', label: 'Anode Channel 1', unit: 'A', minRange: 0, maxRange: 20, decimals: 2, category: 'Anode Channels', description: 'Anode bed shunt channel 1 (max 20 A)' },
          { keyName: 'anodeCh2', label: 'Anode Channel 2', unit: 'A', minRange: 0, maxRange: 20, decimals: 2, category: 'Anode Channels', description: 'Anode bed shunt channel 2 (max 20 A)' },
          { keyName: 'anodeCh3', label: 'Anode Channel 3', unit: 'A', minRange: 0, maxRange: 20, decimals: 2, category: 'Anode Channels', description: 'Anode bed shunt channel 3 (max 20 A)' },
          { keyName: 'anodeCh4', label: 'Anode Channel 4', unit: 'A', minRange: 0, maxRange: 20, decimals: 2, category: 'Anode Channels', description: 'Anode bed shunt channel 4 (max 20 A)' },
          { keyName: 'acVoltageL1', label: 'AC Input Phase L1-L2', unit: 'VAC', minRange: 0, maxRange: 440, decimals: 1, category: 'AC Input', description: '3-phase 380 VAC supply line L1-L2' },
          { keyName: 'acVoltageL2', label: 'AC Input Phase L2-L3', unit: 'VAC', minRange: 0, maxRange: 440, decimals: 1, category: 'AC Input', description: '3-phase 380 VAC supply line L2-L3' },
          { keyName: 'acVoltageL3', label: 'AC Input Phase L3-L1', unit: 'VAC', minRange: 0, maxRange: 440, decimals: 1, category: 'AC Input', description: '3-phase 380 VAC supply line L3-L1' },
          { keyName: 'acFrequency', label: 'AC Grid Frequency', unit: 'Hz', minRange: 45, maxRange: 55, decimals: 2, category: 'AC Input', description: 'Nominal 50.00 Hz Thailand grid frequency' },
        ]);
      }

      // 4. Seed Rectifier Devices if empty
      const existingDevices = await db
        .select({ id: rectifierDevices.id })
        .from(rectifierDevices)
        .limit(1);

      if (existingDevices.length === 0) {
        const seedDevices = [
          {
            deviceId: 'EGAT-CP-01',
            name: 'Wang Noi Pipeline Rectifier TR-01',
            station: 'Wang Noi Gas Corridor',
            location: 'KM 42+500 Mainline Valve Station',
            status: 'online',
            simulationMode: true,
            baseVdc: 26.4,
            baseIdc: 31.2,
            baseCse: -1.04,
          },
          {
            deviceId: 'EGAT-CP-02',
            name: 'Bang Pakong Terminal Rectifier TR-02',
            station: 'Bang Pakong Power Plant',
            location: 'KM 18+200 Cooling Water Intake',
            status: 'online',
            simulationMode: true,
            baseVdc: 29.1,
            baseIdc: 36.8,
            baseCse: -0.98,
          },
          {
            deviceId: 'EGAT-CP-03',
            name: 'South Bangkok Substation TR-03',
            station: 'South Bangkok Transmission',
            location: 'KM 07+100 River Crossing',
            status: 'online',
            simulationMode: true,
            baseVdc: 33.4,
            baseIdc: 42.1,
            baseCse: -0.82,
          },
          {
            deviceId: 'EGAT-CP-04',
            name: 'Chana Gas Receiving Station TR-04',
            station: 'Songkhla Southern Line',
            location: 'KM 114+800 Metering Skid',
            status: 'offline',
            simulationMode: false,
            baseVdc: 0,
            baseIdc: 0,
            baseCse: -0.68,
          },
        ];

        const now = Date.now();

        for (const item of seedDevices) {
          const { token, prefix } = generateApiToken();
          const { mqttUsername, mqttPassword } = generateMqttCredentials(item.deviceId);

          await db.insert(rectifierDevices).values({
            deviceId: item.deviceId,
            name: item.name,
            station: item.station,
            location: item.location,
            hardwareType: 'Arduino Mega 2560 + ESP8266',
            profileId: defaultProfileId,
            groupId: defaultGroupId,
            mqttUsername,
            apiTokenHash: hashSecret(token),
            apiTokenPrefix: prefix,
            mqttPasswordHash: hashSecret(mqttPassword),
            status: item.status,
            simulationMode: item.simulationMode,
            ratedDcVoltage: 50,
            ratedDcCurrent: 50,
            lastSeenAt: item.status === 'online' ? new Date(now) : new Date(now - 3600_000),
          });

          await db.insert(alarmThresholds).values({
            deviceId: item.deviceId,
            dcVoltageMin: 5.0,
            dcVoltageMax: 48.0,
            dcCurrentMax: 45.0,
            anodeChMax: 18.0,
            acVoltageMin: 342.0,
            acVoltageMax: 418.0,
            csePotentialMin: -1.5,
            csePotentialMax: -0.85,
          });

          const rows: Array<typeof telemetryReadings.$inferInsert> = [];
          for (let i = 59; i >= 0; i--) {
            const ts = new Date(now - i * 120_000);
            const wave = Math.sin(i * 0.28);
            const noise = Math.cos(i * 0.61) * 0.15;
            if (item.status === 'offline') {
              rows.push({
                deviceId: item.deviceId,
                dcVoltage: 0,
                dcCurrent: 0,
                anodeCh1: 0,
                anodeCh2: 0,
                anodeCh3: 0,
                anodeCh4: 0,
                acVoltageL1: 0,
                acVoltageL2: 0,
                acVoltageL3: 0,
                acFrequency: 0,
                csePotential: Number((item.baseCse + noise * 0.05).toFixed(3)),
                source: 'simulator',
                recordedAt: ts,
              });
            } else {
              const dcV = Number((item.baseVdc + wave * 0.8 + noise).toFixed(2));
              const dcI = Number((item.baseIdc + wave * 1.4 + noise * 1.1).toFixed(2));
              const ch1 = Number(Math.min(20, Math.max(0, dcI * 0.27 + noise * 0.4)).toFixed(2));
              const ch2 = Number(Math.min(20, Math.max(0, dcI * 0.25 - noise * 0.3)).toFixed(2));
              const ch3 = Number(Math.min(20, Math.max(0, dcI * 0.24 + wave * 0.25)).toFixed(2));
              const ch4 = Number(Math.min(20, Math.max(0, dcI - (ch1 + ch2 + ch3))).toFixed(2));
              rows.push({
                deviceId: item.deviceId,
                dcVoltage: dcV,
                dcCurrent: dcI,
                anodeCh1: ch1,
                anodeCh2: ch2,
                anodeCh3: ch3,
                anodeCh4: ch4,
                acVoltageL1: Number((380.4 + wave * 1.9 + noise).toFixed(1)),
                acVoltageL2: Number((379.8 - wave * 1.5 + noise).toFixed(1)),
                acVoltageL3: Number((381.1 + wave * 1.2 - noise).toFixed(1)),
                acFrequency: Number((50.0 + wave * 0.04).toFixed(2)),
                csePotential: Number((item.baseCse + wave * 0.025).toFixed(3)),
                source: 'simulator',
                recordedAt: ts,
              });
            }
          }
          await db.insert(telemetryReadings).values(rows);
        }

        await db.insert(alarms).values([
          {
            deviceId: 'EGAT-CP-03',
            severity: 'warning',
            parameter: 'CSE_POTENTIAL',
            message:
              'Pipe-to-soil potential (-0.820 V vs CSE) is less negative than -0.850 V protection criterion.',
            measuredValue: -0.82,
            thresholdValue: -0.85,
            status: 'active',
          },
          {
            deviceId: 'EGAT-CP-04',
            severity: 'critical',
            parameter: 'DEVICE_OFFLINE',
            message: 'ESP8266 telemetry heartbeat lost. Rectifier station offline or isolated.',
            measuredValue: 0,
            thresholdValue: 1,
            status: 'active',
          },
        ]);
      }

      // 5. Seed Alarm Rules if empty
      const existingRules = await db.select({ id: alarmRules.id }).from(alarmRules).limit(1);
      if (existingRules.length === 0) {
        await db.insert(alarmRules).values([
          {
            name: 'NACE Under-Protection CSE Potential',
            deviceId: null,
            profileId: defaultProfileId,
            telemetryKey: 'csePotential',
            conditionOp: 'gt',
            thresholdValue: -0.85,
            thresholdValueMax: null,
            severity: 'warning',
            enabled: true,
            messageTemplate: 'CSE Potential rose above -0.850 V NACE protection threshold',
          },
          {
            name: 'DC Bus Over-Voltage Guard',
            deviceId: null,
            profileId: defaultProfileId,
            telemetryKey: 'dcVoltage',
            conditionOp: 'gt',
            thresholdValue: 48.0,
            thresholdValueMax: null,
            severity: 'critical',
            enabled: true,
            messageTemplate: 'DC output voltage exceeded 48.0 VDC upper safety bound',
          },
          {
            name: 'Anode Channel 1 Overload',
            deviceId: null,
            profileId: defaultProfileId,
            telemetryKey: 'anodeCh1',
            conditionOp: 'gt',
            thresholdValue: 18.0,
            thresholdValueMax: null,
            severity: 'warning',
            enabled: true,
            messageTemplate: 'Anode Channel 1 current exceeded 18.0 A rating',
          },
          {
            name: 'ESP8266 Heartbeat Offline Watchdog',
            deviceId: null,
            profileId: defaultProfileId,
            telemetryKey: 'OFFLINE',
            conditionOp: 'offline',
            thresholdValue: 45,
            thresholdValueMax: null,
            severity: 'critical',
            enabled: true,
            messageTemplate: 'Device offline: MQTT/HTTP heartbeat timeout exceeded',
          },
        ]);
      }

      // 6. Seed Default Custom Dashboard if empty
      const existingDashboards = await db.select({ id: dashboards.id }).from(dashboards).limit(1);
      if (existingDashboards.length === 0) {
        const starterWidgets: DashboardWidgetConfig[] = [
          {
            id: 'w-gauge-vdc',
            type: 'gauge',
            title: 'TR-01 DC Output Voltage',
            deviceId: 'EGAT-CP-01',
            telemetryKey: 'dcVoltage',
            unit: 'VDC',
            color: '#22d3ee',
            minValue: 0,
            maxValue: 50,
            warningThreshold: 44,
            criticalThreshold: 48,
            x: 0,
            y: 0,
            w: 4,
            h: 2,
          },
          {
            id: 'w-digital-idc',
            type: 'digital',
            title: 'TR-01 DC Output Current',
            deviceId: 'EGAT-CP-01',
            telemetryKey: 'dcCurrent',
            unit: 'A',
            color: '#34d399',
            minValue: 0,
            maxValue: 50,
            warningThreshold: 40,
            criticalThreshold: 45,
            x: 4,
            y: 0,
            w: 4,
            h: 2,
          },
          {
            id: 'w-status-cse',
            type: 'status',
            title: 'TR-03 CSE Protection Health',
            deviceId: 'EGAT-CP-03',
            telemetryKey: 'csePotential',
            unit: 'V',
            color: '#fbbf24',
            minValue: -2,
            maxValue: 2,
            warningThreshold: -0.85,
            criticalThreshold: -0.75,
            x: 8,
            y: 0,
            w: 4,
            h: 2,
          },
          {
            id: 'w-line-tr01',
            type: 'line_chart',
            title: 'TR-01 Live DC Voltage Trend',
            deviceId: 'EGAT-CP-01',
            telemetryKey: 'dcVoltage',
            unit: 'VDC',
            color: '#22d3ee',
            minValue: 0,
            maxValue: 50,
            x: 0,
            y: 2,
            w: 6,
            h: 2,
          },
          {
            id: 'w-bar-anodes',
            type: 'bar_chart',
            title: 'TR-01 4-Channel Anode Distribution',
            deviceId: 'EGAT-CP-01',
            telemetryKey: 'anodeCh1',
            unit: 'A',
            color: '#38bdf8',
            minValue: 0,
            maxValue: 20,
            warningThreshold: 18,
            criticalThreshold: 19.5,
            x: 6,
            y: 2,
            w: 6,
            h: 2,
          },
          {
            id: 'w-table-fleet',
            type: 'table',
            title: 'Fleet Live Telemetry Matrix',
            deviceId: 'ALL',
            telemetryKey: 'dcVoltage',
            unit: 'VDC',
            color: '#22d3ee',
            minValue: 0,
            maxValue: 50,
            x: 0,
            y: 4,
            w: 12,
            h: 2,
          },
        ];

        await db.insert(dashboards).values({
          title: 'EGAT Main Corridor SCADA',
          description: 'Multi-station cathodic protection overview with gauges, charts, and fleet matrix',
          isDefault: true,
          widgets: starterWidgets,
        });
      }
    } catch (error) {
      seedPromise = null;
      console.error('Database seed failed:', error);
      throw new Error('Failed to initialize default SCADA data.', { cause: error });
    }
  })();

  return seedPromise;
}

export async function listDevices(): Promise<PublicDevice[]> {
  try {
    await ensureSeeded();
    return await db
      .select(PUBLIC_DEVICE_COLUMNS)
      .from(rectifierDevices)
      .orderBy(rectifierDevices.deviceId);
  } catch (error) {
    console.error('listDevices failed:', error);
    throw new Error('Failed to retrieve rectifier devices.', { cause: error });
  }
}

export async function getDeviceByDeviceId(deviceId: string): Promise<PublicDevice | null> {
  try {
    const rows = await db
      .select(PUBLIC_DEVICE_COLUMNS)
      .from(rectifierDevices)
      .where(eq(rectifierDevices.deviceId, deviceId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('getDeviceByDeviceId failed:', error);
    throw new Error('Failed to retrieve device details.', { cause: error });
  }
}

export async function createDevice(input: {
  deviceId: string;
  name: string;
  station: string;
  location: string;
  hardwareType?: string;
  profileId?: number | null;
  groupId?: number | null;
  simulationMode?: boolean;
  ratedDcVoltage?: number;
  ratedDcCurrent?: number;
  createdByUid?: string;
}) {
  try {
    const { token, prefix } = generateApiToken();
    const { mqttUsername, mqttPassword } = generateMqttCredentials(input.deviceId);

    const [created] = await db
      .insert(rectifierDevices)
      .values({
        deviceId: input.deviceId,
        name: input.name,
        station: input.station,
        location: input.location,
        hardwareType: input.hardwareType || 'Arduino Mega 2560 + ESP8266',
        profileId: input.profileId ?? null,
        groupId: input.groupId ?? null,
        mqttUsername,
        apiTokenHash: hashSecret(token),
        apiTokenPrefix: prefix,
        mqttPasswordHash: hashSecret(mqttPassword),
        status: input.simulationMode ? 'online' : 'offline',
        simulationMode: input.simulationMode ?? true,
        ratedDcVoltage: input.ratedDcVoltage ?? 50,
        ratedDcCurrent: input.ratedDcCurrent ?? 50,
        lastSeenAt: input.simulationMode ? new Date() : null,
        createdByUid: input.createdByUid ?? null,
      })
      .returning(PUBLIC_DEVICE_COLUMNS);

    await db.insert(alarmThresholds).values({
      deviceId: created.deviceId,
    });

    return {
      device: created,
      credentials: {
        deviceId: created.deviceId,
        apiAccessToken: token,
        mqttUsername,
        mqttPassword,
      },
    };
  } catch (error: unknown) {
    console.error('createDevice failed:', error);
    const pgCode = (error as { code?: string })?.code;
    if (pgCode === '23505') {
      throw new Error('A rectifier with this Device ID already exists.');
    }
    throw new Error('Failed to register rectifier device.', { cause: error });
  }
}

export async function rotateDeviceCredentials(deviceId: string) {
  try {
    const { token, prefix } = generateApiToken();
    const { mqttUsername, mqttPassword } = generateMqttCredentials(deviceId);

    const [updated] = await db
      .update(rectifierDevices)
      .set({
        apiTokenHash: hashSecret(token),
        apiTokenPrefix: prefix,
        mqttUsername,
        mqttPasswordHash: hashSecret(mqttPassword),
      })
      .where(eq(rectifierDevices.deviceId, deviceId))
      .returning(PUBLIC_DEVICE_COLUMNS);

    if (!updated) return null;

    return {
      device: updated,
      credentials: {
        deviceId: updated.deviceId,
        apiAccessToken: token,
        mqttUsername,
        mqttPassword,
      },
    };
  } catch (error) {
    console.error('rotateDeviceCredentials failed:', error);
    throw new Error('Failed to rotate device credentials.', { cause: error });
  }
}

export async function updateDevice(
  deviceId: string,
  patch: Partial<{
    name: string;
    station: string;
    location: string;
    hardwareType: string;
    profileId: number | null;
    groupId: number | null;
    simulationMode: boolean;
    status: 'online' | 'offline';
  }>
) {
  try {
    const [updated] = await db
      .update(rectifierDevices)
      .set(patch)
      .where(eq(rectifierDevices.deviceId, deviceId))
      .returning(PUBLIC_DEVICE_COLUMNS);
    return updated ?? null;
  } catch (error) {
    console.error('updateDevice failed:', error);
    throw new Error('Failed to update rectifier device.', { cause: error });
  }
}

export async function deleteDevice(deviceId: string): Promise<boolean> {
  try {
    const deleted = await db
      .delete(rectifierDevices)
      .where(eq(rectifierDevices.deviceId, deviceId))
      .returning({ id: rectifierDevices.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('deleteDevice failed:', error);
    throw new Error('Failed to delete rectifier device.', { cause: error });
  }
}

export async function verifyDeviceApiToken(deviceId: string, token: string): Promise<boolean> {
  try {
    const rows = await db
      .select({ apiTokenHash: rectifierDevices.apiTokenHash })
      .from(rectifierDevices)
      .where(eq(rectifierDevices.deviceId, deviceId))
      .limit(1);
    if (!rows[0]) return false;
    return verifySecret(token, rows[0].apiTokenHash);
  } catch (error) {
    console.error('verifyDeviceApiToken failed:', error);
    return false;
  }
}

export async function verifyDeviceMqttCredentials(
  mqttUsername: string,
  mqttPassword: string
): Promise<{ valid: boolean; deviceId?: string }> {
  try {
    const rows = await db
      .select({
        deviceId: rectifierDevices.deviceId,
        mqttPasswordHash: rectifierDevices.mqttPasswordHash,
      })
      .from(rectifierDevices)
      .where(eq(rectifierDevices.mqttUsername, mqttUsername))
      .limit(1);
    if (!rows[0]) return { valid: false };
    const valid = verifySecret(mqttPassword, rows[0].mqttPasswordHash);
    return valid ? { valid: true, deviceId: rows[0].deviceId } : { valid: false };
  } catch (error) {
    console.error('verifyDeviceMqttCredentials failed:', error);
    return { valid: false };
  }
}

export async function getLatestTelemetryForAllDevices() {
  try {
    await ensureSeeded();
    const devices = await listDevices();
    const latestMap: Record<string, typeof telemetryReadings.$inferSelect | null> = {};

    for (const dev of devices) {
      const rows = await db
        .select()
        .from(telemetryReadings)
        .where(eq(telemetryReadings.deviceId, dev.deviceId))
        .orderBy(desc(telemetryReadings.recordedAt))
        .limit(1);
      latestMap[dev.deviceId] = rows[0] ?? null;
    }

    return latestMap;
  } catch (error) {
    console.error('getLatestTelemetryForAllDevices failed:', error);
    throw new Error('Failed to load latest telemetry readings.', { cause: error });
  }
}

export async function getTelemetryHistory(
  deviceId: string,
  range: string,
  fromIso?: string,
  toIso?: string
) {
  try {
    const conditions = [eq(telemetryReadings.deviceId, deviceId)];

    if (fromIso) {
      const parsedFrom = new Date(fromIso);
      if (!Number.isNaN(parsedFrom.getTime())) {
        conditions.push(gte(telemetryReadings.recordedAt, parsedFrom));
      }
    }
    if (toIso) {
      const parsedTo = new Date(toIso);
      if (!Number.isNaN(parsedTo.getTime())) {
        conditions.push(lte(telemetryReadings.recordedAt, parsedTo));
      }
    }

    if (!fromIso && !toIso) {
      const now = Date.now();
      const rangeMs: Record<string, number> = {
        '15m': 15 * 60_000,
        '1h': 60 * 60_000,
        '6h': 6 * 3600_000,
        '24h': 24 * 3600_000,
        '7d': 7 * 24 * 3600_000,
      };
      const since = new Date(now - (rangeMs[range] ?? 60 * 60_000));
      conditions.push(gte(telemetryReadings.recordedAt, since));
    }

    const rows = await db
      .select()
      .from(telemetryReadings)
      .where(and(...conditions))
      .orderBy(desc(telemetryReadings.recordedAt))
      .limit(500);

    return rows.reverse();
  } catch (error) {
    console.error('getTelemetryHistory failed:', error);
    throw new Error('Failed to query historical telemetry.', { cause: error });
  }
}

export async function insertTelemetryReading(payload: TelemetryPayload) {
  try {
    const [inserted] = await db
      .insert(telemetryReadings)
      .values({
        deviceId: payload.deviceId,
        dcVoltage: payload.dcVoltage,
        dcCurrent: payload.dcCurrent,
        anodeCh1: payload.anodeCh1,
        anodeCh2: payload.anodeCh2,
        anodeCh3: payload.anodeCh3,
        anodeCh4: payload.anodeCh4,
        acVoltageL1: payload.acVoltageL1,
        acVoltageL2: payload.acVoltageL2,
        acVoltageL3: payload.acVoltageL3,
        acFrequency: payload.acFrequency,
        csePotential: payload.csePotential,
        source: payload.source,
        recordedAt: payload.recordedAt ?? new Date(),
      })
      .returning();

    await db
      .update(rectifierDevices)
      .set({
        status: 'online',
        lastSeenAt: inserted.recordedAt,
      })
      .where(eq(rectifierDevices.deviceId, payload.deviceId));

    return inserted;
  } catch (error) {
    console.error('insertTelemetryReading failed:', error);
    throw new Error('Failed to store telemetry reading.', { cause: error });
  }
}

export async function getThresholds(deviceId: string) {
  try {
    const rows = await db
      .select()
      .from(alarmThresholds)
      .where(eq(alarmThresholds.deviceId, deviceId))
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('getThresholds failed:', error);
    throw new Error('Failed to retrieve alarm thresholds.', { cause: error });
  }
}

export async function updateThresholds(
  deviceId: string,
  values: Partial<{
    dcVoltageMin: number;
    dcVoltageMax: number;
    dcCurrentMax: number;
    anodeChMax: number;
    acVoltageMin: number;
    acVoltageMax: number;
    csePotentialMin: number;
    csePotentialMax: number;
  }>
) {
  try {
    const [updated] = await db
      .update(alarmThresholds)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(alarmThresholds.deviceId, deviceId))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('updateThresholds failed:', error);
    throw new Error('Failed to update alarm thresholds.', { cause: error });
  }
}

function getTelemetryValueByKey(payload: TelemetryPayload, key: string): number | null {
  switch (key) {
    case 'dcVoltage':
      return payload.dcVoltage;
    case 'dcCurrent':
      return payload.dcCurrent;
    case 'anodeCh1':
      return payload.anodeCh1;
    case 'anodeCh2':
      return payload.anodeCh2;
    case 'anodeCh3':
      return payload.anodeCh3;
    case 'anodeCh4':
      return payload.anodeCh4;
    case 'acVoltageL1':
      return payload.acVoltageL1;
    case 'acVoltageL2':
      return payload.acVoltageL2;
    case 'acVoltageL3':
      return payload.acVoltageL3;
    case 'acFrequency':
      return payload.acFrequency;
    case 'csePotential':
      return payload.csePotential;
    default:
      return null;
  }
}

export async function evaluateAlarmsForTelemetry(payload: TelemetryPayload) {
  try {
    const createdAlarms: Array<typeof alarms.$inferSelect> = [];

    // 1. Evaluate device thresholds
    const threshold = await getThresholds(payload.deviceId);
    if (threshold) {
      const checks: Array<{
        breached: boolean;
        parameter: string;
        severity: 'critical' | 'warning';
        message: string;
        measuredValue: number;
        thresholdValue: number;
      }> = [
        {
          breached: payload.dcVoltage > threshold.dcVoltageMax,
          parameter: 'DC_OVER_VOLTAGE',
          severity: 'critical',
          message: `DC output voltage (${payload.dcVoltage.toFixed(1)} VDC) exceeded upper limit (${threshold.dcVoltageMax} VDC).`,
          measuredValue: payload.dcVoltage,
          thresholdValue: threshold.dcVoltageMax,
        },
        {
          breached: payload.dcVoltage < threshold.dcVoltageMin,
          parameter: 'DC_UNDER_VOLTAGE',
          severity: 'warning',
          message: `DC output voltage (${payload.dcVoltage.toFixed(1)} VDC) dropped below minimum (${threshold.dcVoltageMin} VDC).`,
          measuredValue: payload.dcVoltage,
          thresholdValue: threshold.dcVoltageMin,
        },
        {
          breached: payload.dcCurrent > threshold.dcCurrentMax,
          parameter: 'DC_OVER_CURRENT',
          severity: 'critical',
          message: `Total DC output current (${payload.dcCurrent.toFixed(1)} A) exceeded limit (${threshold.dcCurrentMax} A).`,
          measuredValue: payload.dcCurrent,
          thresholdValue: threshold.dcCurrentMax,
        },
        {
          breached:
            Math.max(payload.anodeCh1, payload.anodeCh2, payload.anodeCh3, payload.anodeCh4) >
            threshold.anodeChMax,
          parameter: 'ANODE_CHANNEL_OVERLOAD',
          severity: 'warning',
          message: `Anode bed channel current (${Math.max(
            payload.anodeCh1,
            payload.anodeCh2,
            payload.anodeCh3,
            payload.anodeCh4
          ).toFixed(1)} A) exceeded ${threshold.anodeChMax} A channel rating.`,
          measuredValue: Math.max(
            payload.anodeCh1,
            payload.anodeCh2,
            payload.anodeCh3,
            payload.anodeCh4
          ),
          thresholdValue: threshold.anodeChMax,
        },
        {
          breached:
            Math.min(payload.acVoltageL1, payload.acVoltageL2, payload.acVoltageL3) <
              threshold.acVoltageMin ||
            Math.max(payload.acVoltageL1, payload.acVoltageL2, payload.acVoltageL3) >
              threshold.acVoltageMax,
          parameter: 'AC_3PHASE_OUT_OF_RANGE',
          severity: 'critical',
          message: `3-Phase 380 VAC input out of tolerance (L1:${payload.acVoltageL1.toFixed(
            0
          )}V, L2:${payload.acVoltageL2.toFixed(0)}V, L3:${payload.acVoltageL3.toFixed(0)}V).`,
          measuredValue: payload.acVoltageL1,
          thresholdValue: 380,
        },
        {
          breached: payload.csePotential > threshold.csePotentialMax,
          parameter: 'CSE_POTENTIAL',
          severity: 'warning',
          message: `Pipe-to-soil potential (${payload.csePotential.toFixed(
            3
          )} V vs CSE) indicates under-protection (threshold <= ${threshold.csePotentialMax} V).`,
          measuredValue: payload.csePotential,
          thresholdValue: threshold.csePotentialMax,
        },
        {
          breached: payload.csePotential < threshold.csePotentialMin,
          parameter: 'CSE_OVER_PROTECTION',
          severity: 'warning',
          message: `Pipe-to-soil potential (${payload.csePotential.toFixed(
            3
          )} V vs CSE) exceeds over-protection limit (${threshold.csePotentialMin} V).`,
          measuredValue: payload.csePotential,
          thresholdValue: threshold.csePotentialMin,
        },
      ];

      for (const check of checks) {
        if (!check.breached) continue;
        const existingActive = await db
          .select({ id: alarms.id })
          .from(alarms)
          .where(
            and(
              eq(alarms.deviceId, payload.deviceId),
              eq(alarms.parameter, check.parameter),
              eq(alarms.status, 'active')
            )
          )
          .limit(1);

        if (existingActive.length === 0) {
          const [newAlarm] = await db
            .insert(alarms)
            .values({
              deviceId: payload.deviceId,
              severity: check.severity,
              parameter: check.parameter,
              message: check.message,
              measuredValue: check.measuredValue,
              thresholdValue: check.thresholdValue,
              status: 'active',
            })
            .returning();
          createdAlarms.push(newAlarm);
        }
      }
    }

    // 2. Evaluate Dynamic Rule Engine Rules
    const device = await getDeviceByDeviceId(payload.deviceId);
    const rules = await db.select().from(alarmRules).where(eq(alarmRules.enabled, true));

    for (const rule of rules) {
      if (rule.conditionOp === 'offline') continue;
      if (rule.deviceId && rule.deviceId !== payload.deviceId) continue;
      if (rule.profileId && device?.profileId !== rule.profileId) continue;

      const measured = getTelemetryValueByKey(payload, rule.telemetryKey);
      if (measured === null) continue;

      let triggered = false;
      if (rule.conditionOp === 'gt') triggered = measured > rule.thresholdValue;
      else if (rule.conditionOp === 'gte') triggered = measured >= rule.thresholdValue;
      else if (rule.conditionOp === 'lt') triggered = measured < rule.thresholdValue;
      else if (rule.conditionOp === 'lte') triggered = measured <= rule.thresholdValue;
      else if (rule.conditionOp === 'outside_range') {
        const maxVal = rule.thresholdValueMax ?? rule.thresholdValue;
        triggered = measured < rule.thresholdValue || measured > maxVal;
      }

      if (!triggered) continue;

      const paramKey = `RULE_${rule.id}_${rule.telemetryKey.toUpperCase()}`;
      const existingActive = await db
        .select({ id: alarms.id })
        .from(alarms)
        .where(
          and(
            eq(alarms.deviceId, payload.deviceId),
            eq(alarms.parameter, paramKey),
            eq(alarms.status, 'active')
          )
        )
        .limit(1);

      if (existingActive.length === 0) {
        const [newAlarm] = await db
          .insert(alarms)
          .values({
            deviceId: payload.deviceId,
            severity: rule.severity,
            parameter: paramKey,
            message: `[Rule: ${rule.name}] ${rule.messageTemplate} (Measured: ${measured.toFixed(2)})`,
            measuredValue: measured,
            thresholdValue: rule.thresholdValue,
            status: 'active',
          })
          .returning();
        createdAlarms.push(newAlarm);
      }
    }

    return createdAlarms;
  } catch (error) {
    console.error('evaluateAlarmsForTelemetry failed:', error);
    return [];
  }
}

export async function createOfflineAlarmIfNeeded(deviceId: string) {
  try {
    const existing = await db
      .select()
      .from(alarms)
      .where(
        and(
          eq(alarms.deviceId, deviceId),
          eq(alarms.parameter, 'DEVICE_OFFLINE'),
          eq(alarms.status, 'active')
        )
      )
      .limit(1);
    if (existing.length > 0) return null;

    const [created] = await db
      .insert(alarms)
      .values({
        deviceId,
        severity: 'critical',
        parameter: 'DEVICE_OFFLINE',
        message: 'Device heartbeat timeout exceeded. Communication with ESP8266 lost.',
        measuredValue: 0,
        thresholdValue: 1,
        status: 'active',
      })
      .returning();
    return created;
  } catch (error) {
    console.error('createOfflineAlarmIfNeeded failed:', error);
    return null;
  }
}

export async function listAlarms(filters?: { status?: string; deviceId?: string }) {
  try {
    await ensureSeeded();
    const conditions = [];
    if (filters?.status && filters.status !== 'all') {
      conditions.push(eq(alarms.status, filters.status));
    }
    if (filters?.deviceId && filters.deviceId !== 'all') {
      conditions.push(eq(alarms.deviceId, filters.deviceId));
    }

    return await db
      .select()
      .from(alarms)
      .where(conditions.length ? and(...conditions) : undefined)
      .orderBy(desc(alarms.createdAt))
      .limit(250);
  } catch (error) {
    console.error('listAlarms failed:', error);
    throw new Error('Failed to load alarms.', { cause: error });
  }
}

export async function acknowledgeAlarm(alarmId: number, acknowledgedBy: string) {
  try {
    const [updated] = await db
      .update(alarms)
      .set({
        status: 'acknowledged',
        acknowledgedBy,
        acknowledgedAt: new Date(),
      })
      .where(eq(alarms.id, alarmId))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('acknowledgeAlarm failed:', error);
    throw new Error('Failed to acknowledge alarm.', { cause: error });
  }
}

export async function resolveAlarm(alarmId: number) {
  try {
    const [updated] = await db
      .update(alarms)
      .set({
        status: 'resolved',
        resolvedAt: new Date(),
      })
      .where(eq(alarms.id, alarmId))
      .returning();
    return updated ?? null;
  } catch (error) {
    console.error('resolveAlarm failed:', error);
    throw new Error('Failed to resolve alarm.', { cause: error });
  }
}

export async function getActiveAlarmCountsByDevice(): Promise<Record<string, number>> {
  try {
    const rows = await db
      .select({
        deviceId: alarms.deviceId,
        count: sql<number>`count(*)::int`,
      })
      .from(alarms)
      .where(eq(alarms.status, 'active'))
      .groupBy(alarms.deviceId);

    const result: Record<string, number> = {};
    for (const row of rows) {
      result[row.deviceId] = row.count;
    }
    return result;
  } catch (error) {
    console.error('getActiveAlarmCountsByDevice failed:', error);
    return {};
  }
}

// =========================================================================
// DEVICE PROFILES & DEVICE GROUPS
// =========================================================================

export async function listDeviceProfiles() {
  await ensureSeeded();
  return db.select().from(deviceProfiles).orderBy(deviceProfiles.id);
}

export async function createDeviceProfile(input: {
  name: string;
  description?: string;
  transportType?: string;
  defaultRatedVoltage?: number;
  defaultRatedCurrent?: number;
  heartbeatTimeoutSec?: number;
}) {
  const [created] = await db
    .insert(deviceProfiles)
    .values({
      name: input.name,
      description: input.description ?? '',
      transportType: input.transportType ?? 'MQTT',
      defaultRatedVoltage: input.defaultRatedVoltage ?? 50,
      defaultRatedCurrent: input.defaultRatedCurrent ?? 50,
      heartbeatTimeoutSec: input.heartbeatTimeoutSec ?? 45,
    })
    .returning();
  return created;
}

export async function deleteDeviceProfile(id: number) {
  const deleted = await db.delete(deviceProfiles).where(eq(deviceProfiles.id, id)).returning();
  return deleted.length > 0;
}

export async function listDeviceGroups() {
  await ensureSeeded();
  return db.select().from(deviceGroups).orderBy(deviceGroups.id);
}

export async function createDeviceGroup(input: { name: string; description?: string }) {
  const [created] = await db
    .insert(deviceGroups)
    .values({
      name: input.name,
      description: input.description ?? '',
    })
    .returning();
  return created;
}

export async function deleteDeviceGroup(id: number) {
  const deleted = await db.delete(deviceGroups).where(eq(deviceGroups.id, id)).returning();
  return deleted.length > 0;
}

// =========================================================================
// TELEMETRY KEYS CATALOG
// =========================================================================

export async function listTelemetryKeys() {
  await ensureSeeded();
  return db.select().from(telemetryKeys).orderBy(telemetryKeys.category, telemetryKeys.id);
}

export async function createTelemetryKey(input: {
  keyName: string;
  label: string;
  unit: string;
  minRange: number;
  maxRange: number;
  decimals?: number;
  category: string;
  description?: string;
}) {
  const [created] = await db
    .insert(telemetryKeys)
    .values({
      keyName: input.keyName,
      label: input.label,
      unit: input.unit,
      minRange: input.minRange,
      maxRange: input.maxRange,
      decimals: input.decimals ?? 2,
      category: input.category,
      description: input.description ?? '',
    })
    .returning();
  return created;
}

export async function updateTelemetryKey(
  id: number,
  patch: Partial<{
    label: string;
    unit: string;
    minRange: number;
    maxRange: number;
    decimals: number;
    category: string;
    description: string;
  }>
) {
  const [updated] = await db
    .update(telemetryKeys)
    .set(patch)
    .where(eq(telemetryKeys.id, id))
    .returning();
  return updated ?? null;
}

export async function deleteTelemetryKey(id: number) {
  const deleted = await db.delete(telemetryKeys).where(eq(telemetryKeys.id, id)).returning();
  return deleted.length > 0;
}

// =========================================================================
// RULE ENGINE (ALARM RULES)
// =========================================================================

export async function listAlarmRules() {
  await ensureSeeded();
  return db.select().from(alarmRules).orderBy(desc(alarmRules.createdAt));
}

export async function createAlarmRule(input: {
  name: string;
  deviceId?: string | null;
  profileId?: number | null;
  telemetryKey: string;
  conditionOp: string;
  thresholdValue: number;
  thresholdValueMax?: number | null;
  severity: 'warning' | 'critical';
  enabled?: boolean;
  messageTemplate: string;
}) {
  const [created] = await db
    .insert(alarmRules)
    .values({
      name: input.name,
      deviceId: input.deviceId || null,
      profileId: input.profileId ?? null,
      telemetryKey: input.telemetryKey,
      conditionOp: input.conditionOp,
      thresholdValue: input.thresholdValue,
      thresholdValueMax: input.thresholdValueMax ?? null,
      severity: input.severity,
      enabled: input.enabled ?? true,
      messageTemplate: input.messageTemplate,
    })
    .returning();
  return created;
}

export async function updateAlarmRule(
  id: number,
  patch: Partial<{
    name: string;
    deviceId: string | null;
    profileId: number | null;
    telemetryKey: string;
    conditionOp: string;
    thresholdValue: number;
    thresholdValueMax: number | null;
    severity: 'warning' | 'critical';
    enabled: boolean;
    messageTemplate: string;
  }>
) {
  const [updated] = await db
    .update(alarmRules)
    .set(patch)
    .where(eq(alarmRules.id, id))
    .returning();
  return updated ?? null;
}

export async function deleteAlarmRule(id: number) {
  const deleted = await db.delete(alarmRules).where(eq(alarmRules.id, id)).returning();
  return deleted.length > 0;
}

// =========================================================================
// CUSTOM DASHBOARDS (PERSISTED IN POSTGRESQL)
// =========================================================================

export async function listDashboards() {
  await ensureSeeded();
  return db.select().from(dashboards).orderBy(desc(dashboards.isDefault), dashboards.id);
}

export async function createDashboard(input: {
  title: string;
  description?: string;
  isDefault?: boolean;
  widgets?: DashboardWidgetConfig[];
  createdByUid?: string;
}) {
  if (input.isDefault) {
    await db.update(dashboards).set({ isDefault: false });
  }
  const [created] = await db
    .insert(dashboards)
    .values({
      title: input.title,
      description: input.description ?? '',
      isDefault: input.isDefault ?? false,
      widgets: input.widgets ?? [],
      createdByUid: input.createdByUid ?? null,
    })
    .returning();
  return created;
}

export async function updateDashboard(
  id: number,
  patch: Partial<{
    title: string;
    description: string;
    isDefault: boolean;
    widgets: DashboardWidgetConfig[];
  }>
) {
  if (patch.isDefault) {
    await db.update(dashboards).set({ isDefault: false });
  }
  const [updated] = await db
    .update(dashboards)
    .set({ ...patch, updatedAt: new Date() })
    .where(eq(dashboards.id, id))
    .returning();
  return updated ?? null;
}

export async function deleteDashboard(id: number) {
  const deleted = await db.delete(dashboards).where(eq(dashboards.id, id)).returning();
  return deleted.length > 0;
}
