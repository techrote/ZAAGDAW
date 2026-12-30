#pragma once

#include <math.h>
#include <stdbool.h>
#include <stdint.h>
#include <string.h>

// WLED Audio Sync v2. Encode LE explicitly, including the C string terminator
// and reserved bytes. See WLED/WLED usermods/audioreactive_v1/audio_reactive.cpp.
enum { WLED_PACKET_SIZE = 44, WLED_PEAK_OFFSET = 16 };
typedef struct { uint8_t bytes[WLED_PACKET_SIZE]; } wled_packet_t;

static inline void wled_float(uint8_t *dst, float value)
{
    _Static_assert(sizeof(float) == 4, "Audio Sync uses IEEE 754 float32");
    uint32_t bits;
    memcpy(&bits, &value, sizeof(bits));
    for (unsigned i = 0; i < 4; i++) dst[i] = (uint8_t)(bits >> (i * 8));
}

static inline void wled_encode(wled_packet_t *packet, const uint8_t bands[16],
                               uint8_t raw, uint8_t smooth, bool peak,
                               float magnitude, float hz)
{
    uint8_t *p = packet->bytes;
    memset(p, 0, WLED_PACKET_SIZE);
    memcpy(p, "00002", 5);
    wled_float(p + 8, raw);
    wled_float(p + 12, smooth);
    p[WLED_PEAK_OFFSET] = peak ? 1 : 0;
    for (int i = 0; i < 16; i++) p[18 + i] = bands[i] == 255 ? 254 : bands[i];
    if (!isfinite(magnitude) || magnitude <= 0) magnitude = 0;
    if (!isfinite(hz) || hz < 1) hz = 1;
    if (hz > 11025) hz = 11025;
    wled_float(p + 36, magnitude);
    wled_float(p + 40, hz);
}
