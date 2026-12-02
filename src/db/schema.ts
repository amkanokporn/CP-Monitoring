import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';
import { relations } from 'drizzle-orm';

export interface DashboardWidgetConfig {
  id: string;
  type: 'gauge' | 'digital' | 'line_chart' | 'bar_chart' | 'table' | 'status';
  title: string;
  deviceId: string;
  telemetryKey: string;
  unit: string;
  color: string;
  minValue: number;
  maxValue: number;
  warningThreshold?: number | null;
  criticalThreshold?: number | null;
  x: number; // 0..11 grid column start
  y: number; // row start
  w: number; // 2..12 grid columns wide
  h: number; // 1..4 grid rows tall
}

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('operator'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const deviceProfiles = pgTable('device_profiles', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull().default(''),
  transportType: text('transport_type').notNull().default('MQTT'),
  defaultRatedVoltage: real('default_rated_voltage').notNull().default(50),
  defaultRatedCurrent: real('default_rated_current').notNull().default(50),
  heartbeatTimeoutSec: integer('heartbeat_timeout_sec').notNull().default(45),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const deviceGroups = pgTable('device_groups', {
  id: serial('id').primaryKey(),
  name: text('name').notNull().unique(),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rectifierDevices = pgTable('rectifier_devices', {
  id: serial('id').primaryKey(),
  deviceId: text('device_id').notNull().unique(),
  name: text('name').notNull(),
  station: text('station').notNull(),
  location: text('location').notNull(),
  hardwareType: text('hardware_type').notNull().default('Arduino Mega 2560 + ESP8266'),
  profileId: integer('profile_id').references(() => deviceProfiles.id, { onDelete: 'set null' }),
  groupId: integer('group_id').references(() => deviceGroups.id, { onDelete: 'set null' }),
  mqttUsername: text('mqtt_username').notNull().unique(),
  apiTokenHash: text('api_token_hash').notNull(),
  apiTokenPrefix: text('api_token_prefix').notNull(),
  mqttPasswordHash: text('mqtt_password_hash').notNull(),
  status: text('status').notNull().default('offline'),
  simulationMode: boolean('simulation_mode').notNull().default(true),
  ratedDcVoltage: real('rated_dc_voltage').notNull().default(50),
  ratedDcCurrent: real('rated_dc_current').notNull().default(50),
  lastSeenAt: timestamp('last_seen_at'),
  createdByUid: text('created_by_uid'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const alarmThresholds = pgTable('alarm_thresholds', {
  id: serial('id').primaryKey(),
  deviceId: text('device_id')
    .notNull()
    .unique()
    .references(() => rectifierDevices.deviceId, { onDelete: 'cascade' }),
  dcVoltageMin: real('dc_voltage_min').notNull().default(5.0),
  dcVoltageMax: real('dc_voltage_max').notNull().default(48.0),
  dcCurrentMax: real('dc_current_max').notNull().default(45.0),
  anodeChMax: real('anode_ch_max').notNull().default(18.0),
  acVoltageMin: real('ac_voltage_min').notNull().default(342.0),
  acVoltageMax: real('ac_voltage_max').notNull().default(418.0),
  csePotentialMin: real('cse_potential_min').notNull().default(-1.5),
  csePotentialMax: real('cse_potential_max').notNull().default(-0.85),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const telemetryKeys = pgTable('telemetry_keys', {
  id: serial('id').primaryKey(),
  keyName: text('key_name').notNull().unique(),
  label: text('label').notNull(),
  unit: text('unit').notNull(),
  minRange: real('min_range').notNull(),
  maxRange: real('max_range').notNull(),
  decimals: integer('decimals').notNull().default(2),
  category: text('category').notNull(),
  description: text('description').notNull().default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const telemetryReadings = pgTable(
  'telemetry_readings',
  {
    id: serial('id').primaryKey(),
    deviceId: text('device_id')
      .notNull()
      .references(() => rectifierDevices.deviceId, { onDelete: 'cascade' }),
    dcVoltage: real('dc_voltage').notNull(),
    dcCurrent: real('dc_current').notNull(),
    anodeCh1: real('anode_ch1').notNull(),
    anodeCh2: real('anode_ch2').notNull(),
    anodeCh3: real('anode_ch3').notNull(),
    anodeCh4: real('anode_ch4').notNull(),
    acVoltageL1: real('ac_voltage_l1').notNull(),
    acVoltageL2: real('ac_voltage_l2').notNull(),
    acVoltageL3: real('ac_voltage_l3').notNull(),
    acFrequency: real('ac_frequency').notNull().default(50.0),
    csePotential: real('cse_potential').notNull(),
    source: text('source').notNull().default('simulator'),
    recordedAt: timestamp('recorded_at').defaultNow().notNull(),
  },
  (table) => [
    index('telemetry_device_recorded_idx').on(table.deviceId, table.recordedAt),
  ]
);

export const alarmRules = pgTable('alarm_rules', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  deviceId: text('device_id'), // null = global / all devices
  profileId: integer('profile_id').references(() => deviceProfiles.id, { onDelete: 'set null' }),
  telemetryKey: text('telemetry_key').notNull(),
  conditionOp: text('condition_op').notNull(), // 'gt' | 'lt' | 'gte' | 'lte' | 'outside_range' | 'offline'
  thresholdValue: real('threshold_value').notNull(),
  thresholdValueMax: real('threshold_value_max'),
  severity: text('severity').notNull().default('warning'), // 'warning' | 'critical'
  enabled: boolean('enabled').notNull().default(true),
  messageTemplate: text('message_template').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const alarms = pgTable(
  'alarms',
  {
    id: serial('id').primaryKey(),
    deviceId: text('device_id')
      .notNull()
      .references(() => rectifierDevices.deviceId, { onDelete: 'cascade' }),
    severity: text('severity').notNull(),
    parameter: text('parameter').notNull(),
    message: text('message').notNull(),
    measuredValue: real('measured_value'),
    thresholdValue: real('threshold_value'),
    status: text('status').notNull().default('active'),
    acknowledgedBy: text('acknowledged_by'),
    acknowledgedAt: timestamp('acknowledged_at'),
    resolvedAt: timestamp('resolved_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('alarms_device_status_idx').on(table.deviceId, table.status),
  ]
);

export const dashboards = pgTable('dashboards', {
  id: serial('id').primaryKey(),
  title: text('title').notNull(),
  description: text('description').notNull().default(''),
  isDefault: boolean('is_default').notNull().default(false),
  widgets: jsonb('widgets').$type<DashboardWidgetConfig[]>().notNull().default([]),
  createdByUid: text('created_by_uid'),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const rectifierDevicesRelations = relations(rectifierDevices, ({ one, many }) => ({
  profile: one(deviceProfiles, {
    fields: [rectifierDevices.profileId],
    references: [deviceProfiles.id],
  }),
  group: one(deviceGroups, {
    fields: [rectifierDevices.groupId],
    references: [deviceGroups.id],
  }),
  thresholds: one(alarmThresholds, {
    fields: [rectifierDevices.deviceId],
    references: [alarmThresholds.deviceId],
  }),
  telemetry: many(telemetryReadings),
  alarms: many(alarms),
}));

export const alarmThresholdsRelations = relations(alarmThresholds, ({ one }) => ({
  device: one(rectifierDevices, {
    fields: [alarmThresholds.deviceId],
    references: [rectifierDevices.deviceId],
  }),
}));

export const telemetryReadingsRelations = relations(telemetryReadings, ({ one }) => ({
  device: one(rectifierDevices, {
    fields: [telemetryReadings.deviceId],
    references: [rectifierDevices.deviceId],
  }),
}));

export const alarmsRelations = relations(alarms, ({ one }) => ({
  device: one(rectifierDevices, {
    fields: [alarms.deviceId],
    references: [rectifierDevices.deviceId],
  }),
}));
