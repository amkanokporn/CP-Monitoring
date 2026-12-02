/*
 * EGAT CP Rectifier Monitoring System
 * Modular Hardware Bridge Reference: Arduino Mega 2560 (ADC/Sensors) -> ESP8266 (MQTT/TLS)
 *
 * Wiring:
 *   Arduino Mega 2560 Serial1 (TX1=18, RX1=19) <-> ESP8266 UART (9600 bps)
 *   Mega 2560 Analog Channels:
 *     A0: DC Output Voltage (0-50 VDC via isolated voltage divider)
 *     A1: DC Output Current (0-50 A via shunt/Hall sensor)
 *     A2-A5: Anode Bed Channels 1-4 (0-20 A each)
 *     A6-A8: 3-Phase AC Input L1/L2/L3 (380 VAC transducers)
 *     A9: Permanent Cu/CuSO4 Reference Electrode (+/- 2.0 V differential amplifier)
 *
 * ESP8266 Firmware Configuration (Flash once from Device Provisioning Modal):
 *   - MQTT_HOST: Mosquitto Broker IP/Domain (Port 1883 / 8883 TLS)
 *   - DEVICE_ID: e.g. "EGAT-CP-01"
 *   - MQTT_USER: "esp8266_egat-cp-01"
 *   - MQTT_PASS: Generated per-device secret from Device Management
 *   - TOPIC_PUB: "egat/cp/rectifiers/<DEVICE_ID>/telemetry"
 *   - TOPIC_LWT: "egat/cp/rectifiers/<DEVICE_ID>/lwt" (Last Will: "offline")
 */

// Example JSON Frame emitted by ESP8266 every 5 seconds over Mosquitto MQTT:
// {
//   "dcVoltage": 26.42,
//   "dcCurrent": 31.18,
//   "anodeCh1": 8.40,
//   "anodeCh2": 7.82,
//   "anodeCh3": 7.45,
//   "anodeCh4": 7.51,
//   "acVoltageL1": 380.4,
//   "acVoltageL2": 379.8,
//   "acVoltageL3": 381.1,
//   "acFrequency": 50.01,
//   "csePotential": -1.042
// }
