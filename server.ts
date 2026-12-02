import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import { createServer as createViteServer } from 'vite';
import { AuthRequest, IS_AUTH_ENABLED, requireAuth, requireRole } from './src/middleware/auth.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import { timingSafeStringEqual } from './src/lib/security.ts';
import { listUsers, updateUserRole, UserRole, VALID_ROLES } from './src/db/users.ts';
import { DashboardWidgetConfig } from './src/db/schema.ts';
import {
  acknowledgeAlarm,
  createAlarmRule,
  createDashboard,
  createDevice,
  createDeviceGroup,
  createDeviceProfile,
  createTelemetryKey,
  deleteAlarmRule,
  deleteDashboard,
  deleteDevice,
  deleteDeviceGroup,
  deleteDeviceProfile,
  deleteTelemetryKey,
  getActiveAlarmCountsByDevice,
  getDeviceByDeviceId,
  getTelemetryHistory,
  getThresholds,
  listAlarmRules,
  listAlarms,
  listDashboards,
  listDeviceGroups,
  listDeviceProfiles,
  listDevices,
  listTelemetryKeys,
  resolveAlarm,
  rotateDeviceCredentials,
  updateAlarmRule,
  updateDashboard,
  updateDevice,
  updateTelemetryKey,
  updateThresholds,
  verifyDeviceApiToken,
  verifyDeviceMqttCredentials,
} from './src/db/repository.ts';
import { mqttService, validateAndNormalizeTelemetry } from './src/mqtt/mqttService.ts';
import { telemetryEngine } from './src/services/telemetryEngine.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = 3000;
const DEVICE_ID_REGEX = /^[A-Za-z0-9_-]{3,32}$/;

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  // Health probe
  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      mqtt: mqttService.getStatus(),
      timestamp: new Date().toISOString(),
    });
  });

  // Current authenticated operator info with RBAC role
  app.get('/api/me', requireAuth, (req: AuthRequest, res) => {
    res.json({
      uid: req.user?.uid,
      email: req.user?.email,
      name: req.user?.name || req.user?.email,
      role: req.userRole ?? 'viewer',
      authEnabled: IS_AUTH_ENABLED,
    });
  });

  // =========================================================================
  // USER & ROLE MANAGEMENT (Admin Only)
  // =========================================================================

  app.get('/api/users', requireAuth, requireRole(['admin']), async (_req: AuthRequest, res) => {
    try {
      const list = await listUsers();
      res.json({ users: list });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load users' });
    }
  });

  app.patch('/api/users/:uid/role', requireAuth, requireRole(['admin']), async (req: AuthRequest, res) => {
    try {
      const { uid } = req.params;
      const { role } = req.body as { role?: string };
      if (!role || !VALID_ROLES.includes(role as UserRole)) {
        return res.status(400).json({ error: 'Invalid role. Must be admin, engineer, operator, or viewer.' });
      }
      const updated = await updateUserRole(uid, role as UserRole);
      if (!updated) return res.status(404).json({ error: 'User not found.' });
      res.json({ user: updated });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to update role';
      res.status(msg.includes('last remaining Admin') ? 400 : 500).json({ error: msg });
    }
  });

  // =========================================================================
  // DEVICES, PROFILES & GROUPS
  // =========================================================================

  app.get('/api/devices', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const devices = await listDevices();
      await telemetryEngine.warmupSnapshotFromDb();
      const snapshots = telemetryEngine.getLatestSnapshotMap();
      const alarmCounts = await getActiveAlarmCountsByDevice();

      const enriched = devices.map((d) => ({
        ...d,
        latestTelemetry: snapshots[d.deviceId] ?? null,
        activeAlarms: alarmCounts[d.deviceId] ?? 0,
      }));

      res.json({
        devices: enriched,
        mqttStatus: mqttService.getStatus(),
      });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to load rectifier devices';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/devices', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const deviceId = String(body.deviceId ?? '').trim().toUpperCase();
      const name = String(body.name ?? '').trim();
      const station = String(body.station ?? '').trim();
      const location = String(body.location ?? '').trim();
      const hardwareType = String(body.hardwareType ?? 'Arduino Mega 2560 + ESP8266').trim();
      const simulationMode = typeof body.simulationMode === 'boolean' ? body.simulationMode : true;
      const profileId = typeof body.profileId === 'number' ? body.profileId : null;
      const groupId = typeof body.groupId === 'number' ? body.groupId : null;

      if (!DEVICE_ID_REGEX.test(deviceId)) {
        return res.status(400).json({
          error: 'Device ID must be 3-32 characters (letters, numbers, hyphens, underscores).',
        });
      }
      if (!name || !station || !location) {
        return res.status(400).json({ error: 'Name, station, and location are required.' });
      }

      const result = await createDevice({
        deviceId,
        name: name.slice(0, 120),
        station: station.slice(0, 120),
        location: location.slice(0, 160),
        hardwareType: hardwareType.slice(0, 80),
        profileId,
        groupId,
        simulationMode,
        createdByUid: req.user?.uid,
      });

      telemetryEngine.broadcast('device:updated', result.device);
      res.status(201).json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to create device';
      const status = msg.includes('already exists') ? 409 : 500;
      res.status(status).json({ error: msg });
    }
  });

  app.patch('/api/devices/:deviceId', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const { deviceId } = req.params;
      if (!DEVICE_ID_REGEX.test(deviceId)) {
        return res.status(400).json({ error: 'Invalid Device ID format.' });
      }

      const body = req.body as Record<string, unknown>;
      const patch: Parameters<typeof updateDevice>[1] = {};
      if (typeof body.name === 'string' && body.name.trim()) patch.name = body.name.trim().slice(0, 120);
      if (typeof body.station === 'string' && body.station.trim()) patch.station = body.station.trim().slice(0, 120);
      if (typeof body.location === 'string' && body.location.trim()) patch.location = body.location.trim().slice(0, 160);
      if (typeof body.hardwareType === 'string' && body.hardwareType.trim()) {
        patch.hardwareType = body.hardwareType.trim().slice(0, 80);
      }
      if (body.profileId === null || typeof body.profileId === 'number') patch.profileId = body.profileId;
      if (body.groupId === null || typeof body.groupId === 'number') patch.groupId = body.groupId;
      if (typeof body.simulationMode === 'boolean') patch.simulationMode = body.simulationMode;
      if (body.status === 'online' || body.status === 'offline') patch.status = body.status;

      const updated = await updateDevice(deviceId, patch);
      if (!updated) {
        return res.status(404).json({ error: 'Device not found.' });
      }

      telemetryEngine.broadcast('device:updated', updated);
      res.json({ device: updated });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to update device';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/devices/:deviceId/rotate-credentials', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const { deviceId } = req.params;
      if (!DEVICE_ID_REGEX.test(deviceId)) {
        return res.status(400).json({ error: 'Invalid Device ID format.' });
      }
      const result = await rotateDeviceCredentials(deviceId);
      if (!result) {
        return res.status(404).json({ error: 'Device not found.' });
      }
      res.json(result);
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to rotate credentials';
      res.status(500).json({ error: msg });
    }
  });

  app.delete('/api/devices/:deviceId', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const { deviceId } = req.params;
      if (!DEVICE_ID_REGEX.test(deviceId)) {
        return res.status(400).json({ error: 'Invalid Device ID format.' });
      }
      const deleted = await deleteDevice(deviceId);
      if (!deleted) {
        return res.status(404).json({ error: 'Device not found.' });
      }
      telemetryEngine.broadcast('device:deleted', { deviceId });
      res.json({ deleted: true, deviceId });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to delete device';
      res.status(500).json({ error: msg });
    }
  });

  // Device Profiles
  app.get('/api/device-profiles', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const profiles = await listDeviceProfiles();
      res.json({ profiles });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load profiles' });
    }
  });

  app.post('/api/device-profiles', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const name = String(body.name ?? '').trim();
      if (!name) return res.status(400).json({ error: 'Profile name is required.' });
      const profile = await createDeviceProfile({
        name: name.slice(0, 100),
        description: String(body.description ?? '').trim().slice(0, 200),
        transportType: body.transportType === 'HTTP' ? 'HTTP' : 'MQTT',
        defaultRatedVoltage: Number(body.defaultRatedVoltage) || 50,
        defaultRatedCurrent: Number(body.defaultRatedCurrent) || 50,
        heartbeatTimeoutSec: Number(body.heartbeatTimeoutSec) || 45,
      });
      res.status(201).json({ profile });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create profile' });
    }
  });

  app.delete('/api/device-profiles/:id', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid profile ID' });
    const ok = await deleteDeviceProfile(id);
    res.json({ deleted: ok });
  });

  // Device Groups
  app.get('/api/device-groups', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const groups = await listDeviceGroups();
      res.json({ groups });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load groups' });
    }
  });

  app.post('/api/device-groups', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const name = String(body.name ?? '').trim();
      if (!name) return res.status(400).json({ error: 'Group name is required.' });
      const group = await createDeviceGroup({
        name: name.slice(0, 100),
        description: String(body.description ?? '').trim().slice(0, 200),
      });
      res.status(201).json({ group });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create group' });
    }
  });

  app.delete('/api/device-groups/:id', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid group ID' });
    const ok = await deleteDeviceGroup(id);
    res.json({ deleted: ok });
  });

  // =========================================================================
  // TELEMETRY KEYS & HISTORICAL QUERY
  // =========================================================================

  app.get('/api/telemetry-keys', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const keys = await listTelemetryKeys();
      res.json({ keys });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load telemetry keys' });
    }
  });

  app.post('/api/telemetry-keys', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const keyName = String(body.keyName ?? '').trim();
      const label = String(body.label ?? '').trim();
      const unit = String(body.unit ?? '').trim();
      const category = String(body.category ?? 'DC Output').trim();
      if (!/^[a-zA-Z0-9_]{2,40}$/.test(keyName) || !label || !unit) {
        return res.status(400).json({ error: 'Valid keyName, label, and unit are required.' });
      }
      const created = await createTelemetryKey({
        keyName,
        label,
        unit,
        minRange: Number(body.minRange ?? 0),
        maxRange: Number(body.maxRange ?? 100),
        decimals: Number(body.decimals ?? 2),
        category,
        description: String(body.description ?? '').trim(),
      });
      res.status(201).json({ key: created });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create telemetry key' });
    }
  });

  app.patch('/api/telemetry-keys/:id', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid ID' });
    const body = req.body as Record<string, unknown>;
    const updated = await updateTelemetryKey(id, {
      label: typeof body.label === 'string' ? body.label.trim() : undefined,
      unit: typeof body.unit === 'string' ? body.unit.trim() : undefined,
      minRange: typeof body.minRange === 'number' ? body.minRange : undefined,
      maxRange: typeof body.maxRange === 'number' ? body.maxRange : undefined,
      decimals: typeof body.decimals === 'number' ? body.decimals : undefined,
      category: typeof body.category === 'string' ? body.category.trim() : undefined,
      description: typeof body.description === 'string' ? body.description.trim() : undefined,
    });
    if (!updated) return res.status(404).json({ error: 'Key not found' });
    res.json({ key: updated });
  });

  app.delete('/api/telemetry-keys/:id', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid ID' });
    const deleted = await deleteTelemetryKey(id);
    res.json({ deleted });
  });

  app.get('/api/devices/:deviceId/telemetry', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { deviceId } = req.params;
      if (!DEVICE_ID_REGEX.test(deviceId)) {
        return res.status(400).json({ error: 'Invalid Device ID format.' });
      }
      const range = typeof req.query.range === 'string' ? req.query.range : '1h';
      const from = typeof req.query.from === 'string' ? req.query.from : undefined;
      const to = typeof req.query.to === 'string' ? req.query.to : undefined;
      const readings = await getTelemetryHistory(deviceId, range, from, to);
      res.json({ deviceId, range, readings });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to query telemetry history';
      res.status(500).json({ error: msg });
    }
  });

  // =========================================================================
  // DASHBOARDS (PERSISTED VISUAL DRAG-AND-DROP BUILDER)
  // =========================================================================

  app.get('/api/dashboards', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const list = await listDashboards();
      res.json({ dashboards: list });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load dashboards' });
    }
  });

  app.post('/api/dashboards', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        title?: string;
        description?: string;
        isDefault?: boolean;
        widgets?: DashboardWidgetConfig[];
      };
      const title = String(body.title ?? '').trim();
      if (!title) return res.status(400).json({ error: 'Dashboard title is required.' });
      const created = await createDashboard({
        title: title.slice(0, 120),
        description: String(body.description ?? '').trim().slice(0, 240),
        isDefault: Boolean(body.isDefault),
        widgets: Array.isArray(body.widgets) ? body.widgets : [],
        createdByUid: req.user?.uid,
      });
      res.status(201).json({ dashboard: created });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create dashboard' });
    }
  });

  app.put('/api/dashboards/:id', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid dashboard ID.' });
      const body = req.body as {
        title?: string;
        description?: string;
        isDefault?: boolean;
        widgets?: DashboardWidgetConfig[];
      };
      const updated = await updateDashboard(id, {
        title: typeof body.title === 'string' && body.title.trim() ? body.title.trim().slice(0, 120) : undefined,
        description: typeof body.description === 'string' ? body.description.trim().slice(0, 240) : undefined,
        isDefault: typeof body.isDefault === 'boolean' ? body.isDefault : undefined,
        widgets: Array.isArray(body.widgets) ? body.widgets : undefined,
      });
      if (!updated) return res.status(404).json({ error: 'Dashboard not found.' });
      res.json({ dashboard: updated });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to update dashboard' });
    }
  });

  app.delete('/api/dashboards/:id', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid dashboard ID.' });
      const deleted = await deleteDashboard(id);
      if (!deleted) return res.status(404).json({ error: 'Dashboard not found.' });
      res.json({ deleted: true });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to delete dashboard' });
    }
  });

  // =========================================================================
  // RULE ENGINE & ALARMS
  // =========================================================================

  app.get('/api/alarm-rules', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const rules = await listAlarmRules();
      res.json({ rules });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to load alarm rules' });
    }
  });

  app.post('/api/alarm-rules', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const body = req.body as Record<string, unknown>;
      const name = String(body.name ?? '').trim();
      const telemetryKey = String(body.telemetryKey ?? '').trim();
      const conditionOp = String(body.conditionOp ?? 'gt');
      const severity = body.severity === 'critical' ? 'critical' : 'warning';
      const messageTemplate = String(body.messageTemplate ?? '').trim();

      if (!name || !telemetryKey || !messageTemplate) {
        return res.status(400).json({ error: 'Rule name, telemetry key, and message template are required.' });
      }
      const created = await createAlarmRule({
        name: name.slice(0, 120),
        deviceId: typeof body.deviceId === 'string' && body.deviceId.trim() ? body.deviceId.trim() : null,
        profileId: typeof body.profileId === 'number' ? body.profileId : null,
        telemetryKey,
        conditionOp,
        thresholdValue: Number(body.thresholdValue ?? 0),
        thresholdValueMax: typeof body.thresholdValueMax === 'number' ? body.thresholdValueMax : null,
        severity,
        enabled: typeof body.enabled === 'boolean' ? body.enabled : true,
        messageTemplate: messageTemplate.slice(0, 240),
      });
      res.status(201).json({ rule: created });
    } catch (error: unknown) {
      res.status(500).json({ error: error instanceof Error ? error.message : 'Failed to create alarm rule' });
    }
  });

  app.patch('/api/alarm-rules/:id', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid rule ID' });
    const body = req.body as Record<string, unknown>;
    const updated = await updateAlarmRule(id, {
      name: typeof body.name === 'string' ? body.name.trim() : undefined,
      deviceId: body.deviceId === null || typeof body.deviceId === 'string' ? body.deviceId : undefined,
      telemetryKey: typeof body.telemetryKey === 'string' ? body.telemetryKey : undefined,
      conditionOp: typeof body.conditionOp === 'string' ? body.conditionOp : undefined,
      thresholdValue: typeof body.thresholdValue === 'number' ? body.thresholdValue : undefined,
      thresholdValueMax:
        body.thresholdValueMax === null || typeof body.thresholdValueMax === 'number'
          ? body.thresholdValueMax
          : undefined,
      severity: body.severity === 'critical' || body.severity === 'warning' ? body.severity : undefined,
      enabled: typeof body.enabled === 'boolean' ? body.enabled : undefined,
      messageTemplate: typeof body.messageTemplate === 'string' ? body.messageTemplate : undefined,
    });
    if (!updated) return res.status(404).json({ error: 'Rule not found' });
    res.json({ rule: updated });
  });

  app.delete('/api/alarm-rules/:id', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Invalid rule ID' });
    const deleted = await deleteAlarmRule(id);
    res.json({ deleted });
  });

  app.get('/api/devices/:deviceId/thresholds', requireAuth, async (req: AuthRequest, res) => {
    try {
      const { deviceId } = req.params;
      if (!DEVICE_ID_REGEX.test(deviceId)) {
        return res.status(400).json({ error: 'Invalid Device ID format.' });
      }
      const thresholds = await getThresholds(deviceId);
      if (!thresholds) {
        return res.status(404).json({ error: 'Thresholds not found for device.' });
      }
      res.json({ thresholds });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to load thresholds';
      res.status(500).json({ error: msg });
    }
  });

  app.put('/api/devices/:deviceId/thresholds', requireAuth, requireRole(['admin', 'engineer']), async (req: AuthRequest, res) => {
    try {
      const { deviceId } = req.params;
      if (!DEVICE_ID_REGEX.test(deviceId)) {
        return res.status(400).json({ error: 'Invalid Device ID format.' });
      }
      const body = req.body as Record<string, unknown>;
      const numField = (key: string, min: number, max: number) => {
        const val = Number(body[key]);
        return Number.isFinite(val) && val >= min && val <= max ? val : undefined;
      };

      const patch = {
        dcVoltageMin: numField('dcVoltageMin', 0, 50),
        dcVoltageMax: numField('dcVoltageMax', 0, 50),
        dcCurrentMax: numField('dcCurrentMax', 0, 50),
        anodeChMax: numField('anodeChMax', 0, 20),
        acVoltageMin: numField('acVoltageMin', 200, 450),
        acVoltageMax: numField('acVoltageMax', 200, 480),
        csePotentialMin: numField('csePotentialMin', -2, 2),
        csePotentialMax: numField('csePotentialMax', -2, 2),
      };

      const cleaned = Object.fromEntries(
        Object.entries(patch).filter(([, v]) => v !== undefined)
      );
      const updated = await updateThresholds(deviceId, cleaned);
      if (!updated) {
        return res.status(404).json({ error: 'Device thresholds not found.' });
      }
      res.json({ thresholds: updated });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to update thresholds';
      res.status(500).json({ error: msg });
    }
  });

  // Remote SCADA command dispatch (Admin, Engineer, Operator)
  app.post('/api/devices/:deviceId/command', requireAuth, requireRole(['admin', 'engineer', 'operator']), async (req: AuthRequest, res) => {
    try {
      const { deviceId } = req.params;
      if (!DEVICE_ID_REGEX.test(deviceId)) {
        return res.status(400).json({ error: 'Invalid Device ID format.' });
      }
      const device = await getDeviceByDeviceId(deviceId);
      if (!device) {
        return res.status(404).json({ error: 'Device not found.' });
      }

      const { action, deltaVdc } = req.body as { action?: string; deltaVdc?: number };
      if (action === 'tap_adjust' && typeof deltaVdc === 'number') {
        const clamped = Math.max(-5, Math.min(5, deltaVdc));
        if (device.simulationMode) {
          telemetryEngine.adjustTapOffset(deviceId, clamped);
        }
        const sentMqtt = mqttService.publishCommand(deviceId, {
          action: 'tap_adjust',
          deltaVdc: clamped,
          operator: req.user?.email,
        });
        return res.json({ ok: true, mode: device.simulationMode ? 'simulator' : 'mqtt', sentMqtt });
      }

      if (action === 'toggle_power') {
        const nextStatus = device.status === 'online' ? 'offline' : 'online';
        await telemetryEngine.handleDeviceStatusChange(deviceId, nextStatus);
        mqttService.publishCommand(deviceId, {
          action: 'set_power',
          status: nextStatus,
          operator: req.user?.email,
        });
        return res.json({ ok: true, status: nextStatus });
      }

      return res.status(400).json({ error: 'Unsupported command action.' });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Command dispatch failed';
      res.status(500).json({ error: msg });
    }
  });

  // Alarms management
  app.get('/api/alarms', requireAuth, async (req: AuthRequest, res) => {
    try {
      const status = typeof req.query.status === 'string' ? req.query.status : 'all';
      const deviceId = typeof req.query.deviceId === 'string' ? req.query.deviceId : 'all';
      const list = await listAlarms({ status, deviceId });
      res.json({ alarms: list });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to load alarms';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/alarms/:id/acknowledge', requireAuth, requireRole(['admin', 'engineer', 'operator']), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid alarm ID.' });
      }
      const updated = await acknowledgeAlarm(id, req.user?.email || 'operator');
      if (!updated) {
        return res.status(404).json({ error: 'Alarm not found.' });
      }
      telemetryEngine.broadcast('alarm:updated', updated);
      res.json({ alarm: updated });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to acknowledge alarm';
      res.status(500).json({ error: msg });
    }
  });

  app.post('/api/alarms/:id/resolve', requireAuth, requireRole(['admin', 'engineer', 'operator']), async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid alarm ID.' });
      }
      const updated = await resolveAlarm(id);
      if (!updated) {
        return res.status(404).json({ error: 'Alarm not found.' });
      }
      telemetryEngine.broadcast('alarm:updated', updated);
      res.json({ alarm: updated });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : 'Failed to resolve alarm';
      res.status(500).json({ error: msg });
    }
  });

  // =========================================================================
  // DEVICE INGESTION & MOSQUITTO SERVER-SIDE AUTHENTICATION ENDPOINTS
  // =========================================================================

  app.post('/api/ingest/telemetry', async (req, res) => {
    try {
      const authHeader = req.headers.authorization;
      const token = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
      const body = req.body as Record<string, unknown>;
      const deviceId = String(body.deviceId ?? req.headers['x-device-id'] ?? '').trim();

      if (!DEVICE_ID_REGEX.test(deviceId) || !token) {
        return res.status(401).json({ error: 'Missing device ID or Bearer token.' });
      }

      const isValid = await verifyDeviceApiToken(deviceId, token);
      if (!isValid) {
        return res.status(401).json({ error: 'Invalid device API access token.' });
      }

      const payload = validateAndNormalizeTelemetry(deviceId, body, 'http_ingest');
      if (!payload) {
        return res.status(400).json({ error: 'Invalid or out-of-range telemetry payload.' });
      }

      await telemetryEngine.ingestTelemetry(payload, true);
      res.status(202).json({ accepted: true, deviceId, recordedAt: payload.recordedAt });
    } catch (error) {
      console.error('Device ingest error:', error);
      res.status(500).json({ error: 'Telemetry ingestion failed.' });
    }
  });

  app.post('/api/mqtt/auth', async (req, res) => {
    const internalSecret = process.env.MQTT_AUTH_INTERNAL_SECRET?.trim();
    const providedSecret = String(req.headers['x-mqtt-auth-secret'] ?? '');

    if (!internalSecret) {
      return res.status(503).json({ error: 'MQTT auth webhook secret not configured.' });
    }
    if (!timingSafeStringEqual(providedSecret, internalSecret)) {
      return res.status(401).json({ error: 'Forbidden' });
    }

    const { username, password } = req.body as { username?: string; password?: string };
    if (!username || !password) {
      return res.status(400).json({ ok: false });
    }

    if (
      process.env.MQTT_SERVER_USERNAME &&
      process.env.MQTT_SERVER_PASSWORD &&
      timingSafeStringEqual(username, process.env.MQTT_SERVER_USERNAME) &&
      timingSafeStringEqual(password, process.env.MQTT_SERVER_PASSWORD)
    ) {
      return res.json({ ok: true, role: 'server' });
    }

    const result = await verifyDeviceMqttCredentials(username, password);
    if (!result.valid) {
      return res.status(401).json({ ok: false });
    }

    return res.json({ ok: true, deviceId: result.deviceId });
  });

  app.post('/api/mqtt/acl', async (req, res) => {
    const internalSecret = process.env.MQTT_AUTH_INTERNAL_SECRET?.trim();
    const providedSecret = String(req.headers['x-mqtt-auth-secret'] ?? '');

    if (!internalSecret || !timingSafeStringEqual(providedSecret, internalSecret)) {
      return res.status(401).json({ ok: false });
    }

    const { username, topic, acc } = req.body as {
      username?: string;
      topic?: string;
      acc?: number;
    };
    const prefix = process.env.MQTT_TOPIC_PREFIX || 'egat/cp/rectifiers';

    if (
      process.env.MQTT_SERVER_USERNAME &&
      username &&
      timingSafeStringEqual(username, process.env.MQTT_SERVER_USERNAME)
    ) {
      return res.json({ ok: topic?.startsWith(`${prefix}/`) ?? false });
    }

    if (!username || !topic) {
      return res.status(403).json({ ok: false });
    }

    if (!username.startsWith('esp8266_')) {
      return res.status(403).json({ ok: false });
    }
    const devPart = username.slice('esp8266_'.length);
    const topicLower = topic.toLowerCase();

    const allowedPub =
      topicLower === `${prefix}/${devPart}/telemetry` ||
      topicLower === `${prefix}/${devPart}/status` ||
      topicLower === `${prefix}/${devPart}/lwt`;
    const allowedSub = topicLower === `${prefix}/${devPart}/command`;

    const isWrite = acc === 2 || acc === 3;
    const isRead = acc === 1 || acc === 4;

    if ((isWrite && allowedPub) || (isRead && allowedSub)) {
      return res.json({ ok: true });
    }

    return res.status(403).json({ ok: false });
  });

  // WebSocket Server attached on /ws
  const server = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  server.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname !== '/ws') {
      socket.destroy();
      return;
    }

    wss.handleUpgrade(request, socket, head, (ws) => {
      wss.emit('connection', ws, request);
    });
  });

  wss.on('connection', (ws: WebSocket) => {
    let authenticated = false;

    const authTimeout = setTimeout(() => {
      if (!authenticated) {
        ws.close(4001, 'Authentication timeout');
      }
    }, 10_000);

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString('utf8')) as {
          type?: string;
          token?: string;
          mode?: string;
        };
        if (msg.type === 'auth') {
          if (IS_AUTH_ENABLED) {
            if (typeof msg.token !== 'string') {
              ws.close(4003, 'Missing authentication token');
              return;
            }
            await adminAuth.verifyIdToken(msg.token);
          } else if (typeof msg.token === 'string' && msg.token !== 'dev-mode') {
            await adminAuth.verifyIdToken(msg.token);
          }

          authenticated = true;
          clearTimeout(authTimeout);

          await telemetryEngine.warmupSnapshotFromDb();
          telemetryEngine.addClient(ws);

          ws.send(
            JSON.stringify({
              type: 'init',
              timestamp: new Date().toISOString(),
              data: {
                snapshots: telemetryEngine.getLatestSnapshotMap(),
                mqttStatus: mqttService.getStatus(),
              },
            })
          );
        }
      } catch {
        ws.close(4003, 'Invalid authentication token');
      }
    });

    ws.on('close', () => {
      clearTimeout(authTimeout);
      telemetryEngine.removeClient(ws);
    });
  });

  mqttService.start({
    onTelemetry: async (payload) => {
      await telemetryEngine.ingestTelemetry(payload, true);
    },
    onDeviceStatus: async (deviceId, status) => {
      await telemetryEngine.handleDeviceStatusChange(deviceId, status);
    },
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`EGAT CP Rectifier Monitoring Server listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
