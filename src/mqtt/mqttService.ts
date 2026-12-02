import mqtt, { MqttClient } from 'mqtt';
import type { TelemetryPayload } from '../db/repository.ts';

export interface MqttTelemetryHandler {
  onTelemetry: (payload: TelemetryPayload) => Promise<void>;
  onDeviceStatus: (deviceId: string, status: 'online' | 'offline') => Promise<void>;
}

class MosquittoMqttService {
  private client: MqttClient | null = null;
  private connected = false;
  private topicPrefix = process.env.MQTT_TOPIC_PREFIX || 'egat/cp/rectifiers';
  private handler: MqttTelemetryHandler | null = null;

  public start(handler: MqttTelemetryHandler) {
    this.handler = handler;
    const brokerUrl = process.env.MQTT_BROKER_URL?.trim();

    if (!brokerUrl) {
      // Mosquitto external broker not configured in this environment;
      // server-side HTTP ingest & simulated telemetry engine remain active.
      return;
    }

    try {
      this.client = mqtt.connect(brokerUrl, {
        clientId: `egat_scada_server_${process.pid}`,
        username: process.env.MQTT_SERVER_USERNAME || undefined,
        password: process.env.MQTT_SERVER_PASSWORD || undefined,
        clean: true,
        reconnectPeriod: 10000,
        connectTimeout: 8000,
      });

      this.client.on('connect', () => {
        this.connected = true;
        console.log(`Connected to Mosquitto MQTT broker (${brokerUrl})`);
        this.client?.subscribe([
          `${this.topicPrefix}/+/telemetry`,
          `${this.topicPrefix}/+/status`,
          `${this.topicPrefix}/+/lwt`,
        ]);
      });

      this.client.on('close', () => {
        this.connected = false;
      });

      this.client.on('error', (err) => {
        this.connected = false;
        console.error('Mosquitto MQTT client error:', err.message);
      });

      this.client.on('message', async (topic, messageBuffer) => {
        await this.handleMessage(topic, messageBuffer.toString('utf8'));
      });
    } catch (error) {
      console.error('Failed to initialize Mosquitto MQTT client:', error);
    }
  }

  private async handleMessage(topic: string, rawPayload: string) {
    if (!this.handler) return;

    const prefixParts = this.topicPrefix.split('/').filter(Boolean);
    const topicParts = topic.split('/').filter(Boolean);
    if (topicParts.length !== prefixParts.length + 2) return;

    const deviceId = topicParts[prefixParts.length];
    const channel = topicParts[prefixParts.length + 1];

    if (channel === 'lwt' || channel === 'status') {
      const normalized = rawPayload.trim().toLowerCase();
      if (normalized === 'online' || normalized === 'offline') {
        await this.handler.onDeviceStatus(deviceId, normalized);
      }
      return;
    }

    if (channel === 'telemetry') {
      try {
        const data = JSON.parse(rawPayload) as Record<string, unknown>;
        const payload = validateAndNormalizeTelemetry(deviceId, data, 'mqtt');
        if (payload) {
          await this.handler.onTelemetry(payload);
        }
      } catch (err) {
        console.error(`Invalid MQTT telemetry JSON from ${deviceId}:`, err);
      }
    }
  }

  public publishCommand(deviceId: string, command: Record<string, unknown>): boolean {
    if (!this.client || !this.connected) return false;
    const topic = `${this.topicPrefix}/${deviceId}/command`;
    this.client.publish(topic, JSON.stringify({ ...command, ts: new Date().toISOString() }), {
      qos: 1,
    });
    return true;
  }

  public getStatus() {
    return {
      configured: Boolean(process.env.MQTT_BROKER_URL?.trim()),
      connected: this.connected,
      topicPrefix: this.topicPrefix,
    };
  }
}

export function validateAndNormalizeTelemetry(
  deviceId: string,
  data: Record<string, unknown>,
  source: 'mqtt' | 'http_ingest' | 'simulator'
): TelemetryPayload | null {
  const num = (key: string, min: number, max: number): number | null => {
    const v = Number(data[key]);
    if (!Number.isFinite(v)) return null;
    return Math.min(max, Math.max(min, v));
  };

  const dcVoltage = num('dcVoltage', 0, 50);
  const dcCurrent = num('dcCurrent', 0, 50);
  const anodeCh1 = num('anodeCh1', 0, 20);
  const anodeCh2 = num('anodeCh2', 0, 20);
  const anodeCh3 = num('anodeCh3', 0, 20);
  const anodeCh4 = num('anodeCh4', 0, 20);
  const acVoltageL1 = num('acVoltageL1', 0, 480);
  const acVoltageL2 = num('acVoltageL2', 0, 480);
  const acVoltageL3 = num('acVoltageL3', 0, 480);
  const acFrequency = num('acFrequency', 0, 65) ?? 50.0;
  const csePotential = num('csePotential', -2, 2);

  if (
    dcVoltage === null ||
    dcCurrent === null ||
    anodeCh1 === null ||
    anodeCh2 === null ||
    anodeCh3 === null ||
    anodeCh4 === null ||
    acVoltageL1 === null ||
    acVoltageL2 === null ||
    acVoltageL3 === null ||
    csePotential === null
  ) {
    return null;
  }

  return {
    deviceId,
    dcVoltage: Number(dcVoltage.toFixed(2)),
    dcCurrent: Number(dcCurrent.toFixed(2)),
    anodeCh1: Number(anodeCh1.toFixed(2)),
    anodeCh2: Number(anodeCh2.toFixed(2)),
    anodeCh3: Number(anodeCh3.toFixed(2)),
    anodeCh4: Number(anodeCh4.toFixed(2)),
    acVoltageL1: Number(acVoltageL1.toFixed(1)),
    acVoltageL2: Number(acVoltageL2.toFixed(1)),
    acVoltageL3: Number(acVoltageL3.toFixed(1)),
    acFrequency: Number(acFrequency.toFixed(2)),
    csePotential: Number(csePotential.toFixed(3)),
    source,
    recordedAt: new Date(),
  };
}

export const mqttService = new MosquittoMqttService();
