import crypto from 'node:crypto';

export function hashSecret(plain: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(plain, salt, 32).toString('hex');
  return `${salt}:${derived}`;
}

export function verifySecret(plain: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;

  try {
    const derived = crypto.scryptSync(plain, salt, 32);
    const expected = Buffer.from(expectedHex, 'hex');
    if (derived.length !== expected.length) return false;
    return crypto.timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

export function generateApiToken(): { token: string; prefix: string } {
  const raw = crypto.randomBytes(24).toString('hex');
  const token = `egat_tok_${raw}`;
  const prefix = `${token.slice(0, 15)}...`;
  return { token, prefix };
}

export function generateMqttCredentials(deviceId: string): {
  mqttUsername: string;
  mqttPassword: string;
} {
  const sanitized = deviceId.toLowerCase().replace(/[^a-z0-9_-]/g, '_');
  const mqttUsername = `esp8266_${sanitized}`;
  const mqttPassword = crypto.randomBytes(18).toString('base64url');
  return { mqttUsername, mqttPassword };
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
