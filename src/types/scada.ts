export type UserRole = 'admin' | 'engineer' | 'operator' | 'viewer';

export interface TelemetryReading {
  id?: number;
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
  recordedAt: string;
}

export interface RectifierDevice {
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
  status: 'online' | 'offline';
  simulationMode: boolean;
  ratedDcVoltage: number;
  ratedDcCurrent: number;
  lastSeenAt: string | null;
  createdAt: string;
  latestTelemetry: TelemetryReading | null;
  activeAlarms: number;
}

export interface DeviceProfile {
  id: number;
  name: string;
  description: string;
  transportType: string;
  defaultRatedVoltage: number;
  defaultRatedCurrent: number;
  heartbeatTimeoutSec: number;
  createdAt: string;
}

export interface DeviceGroup {
  id: number;
  name: string;
  description: string;
  createdAt: string;
}

export interface TelemetryKeyDef {
  id: number;
  keyName: string;
  label: string;
  unit: string;
  minRange: number;
  maxRange: number;
  decimals: number;
  category: string;
  description: string;
}

export interface AlarmRule {
  id: number;
  name: string;
  deviceId: string | null;
  profileId: number | null;
  telemetryKey: string;
  conditionOp: 'gt' | 'lt' | 'gte' | 'lte' | 'outside_range' | 'offline';
  thresholdValue: number;
  thresholdValueMax: number | null;
  severity: 'warning' | 'critical';
  enabled: boolean;
  messageTemplate: string;
  createdAt: string;
}

export interface AlarmThresholds {
  id: number;
  deviceId: string;
  dcVoltageMin: number;
  dcVoltageMax: number;
  dcCurrentMax: number;
  anodeChMax: number;
  acVoltageMin: number;
  acVoltageMax: number;
  csePotentialMin: number;
  csePotentialMax: number;
  updatedAt: string;
}

export interface AlarmRecord {
  id: number;
  deviceId: string;
  severity: 'critical' | 'warning' | 'info';
  parameter: string;
  message: string;
  measuredValue: number | null;
  thresholdValue: number | null;
  status: 'active' | 'acknowledged' | 'resolved';
  acknowledgedBy: string | null;
  acknowledgedAt: string | null;
  resolvedAt: string | null;
  createdAt: string;
}

export type WidgetType = 'gauge' | 'digital' | 'line_chart' | 'bar_chart' | 'table' | 'status';

export interface DashboardWidgetConfig {
  id: string;
  type: WidgetType;
  title: string;
  deviceId: string;
  telemetryKey: string;
  unit: string;
  color: string;
  minValue: number;
  maxValue: number;
  warningThreshold?: number | null;
  criticalThreshold?: number | null;
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CustomDashboard {
  id: number;
  title: string;
  description: string;
  isDefault: boolean;
  widgets: DashboardWidgetConfig[];
  createdByUid: string | null;
  updatedAt: string;
  createdAt: string;
}

export interface AppUserRecord {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: UserRole;
  createdAt: string;
}

export interface ProvisionedCredentials {
  deviceId: string;
  apiAccessToken: string;
  mqttUsername: string;
  mqttPassword: string;
}

export interface MqttStatus {
  configured: boolean;
  connected: boolean;
  topicPrefix: string;
}
