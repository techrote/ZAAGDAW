#pragma once

#include <stdbool.h>
#include <stdint.h>

// Only the worker may call Wi-Fi or lwIP. These calls never wait for it.
bool radio_init(void);
bool radio_start(const char *ssid, const char *password, uint16_t port);
// The owner must stop on explicit stop, USB disconnect or heartbeat timeout.
void radio_stop(void);
void radio_send(const uint8_t bands[16], uint8_t volume, uint8_t smooth, bool peak,
                float magnitude, float hz);
// Low byte: off=0, joining=1, online=2, failed=3. High 24 bits: successful local sends.
uint32_t radio_status(void);
