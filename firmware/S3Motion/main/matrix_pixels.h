#pragma once

#include <stdbool.h>
#include <stdint.h>
#include <string.h>

enum {
    MATRIX_BYTES = 8 * 8 * 3,
    MATRIX_PEAK = 64,
    MATRIX_BUDGET = 768,
};

// Round cumulative values so independent channel rounding cannot breach a
// hard sum limit. With gain <= 1 this cannot increase any individual byte.
static inline unsigned matrix_scale(uint8_t *p, unsigned count, unsigned num, unsigned den)
{
    unsigned accum = den / 2, previous = 0;
    for (unsigned i = 0; i < count; ++i) {
        accum += p[i] * num;
        unsigned next = accum / den;
        p[i] = (uint8_t)(next - previous);
        previous = next;
    }
    return previous;
}

static inline uint32_t matrix_pack(uint8_t *out, const uint8_t *rgb, uint8_t brightness, bool grb)
{
    if (!rgb || !brightness) {
        memset(out, 0, MATRIX_BYTES);
        return 0;
    }
    unsigned gain = brightness > MATRIX_PEAK ? MATRIX_PEAK : brightness;
    unsigned total = 0, peak = 0;
    memcpy(out, rgb, MATRIX_BYTES);
    for (unsigned i = 0; i < MATRIX_BYTES; i += 3) {
        uint8_t *p = out + i;
        unsigned sum = p[0] + p[1] + p[2];
        if (sum * gain > MATRIX_PEAK * 255)
            total += matrix_scale(p, 3, MATRIX_PEAK, sum);
        else
            total += matrix_scale(p, 3, gain, 255);
    }
    if (total > MATRIX_BUDGET)
        total = matrix_scale(out, MATRIX_BYTES, MATRIX_BUDGET, total);

    // Apply the board's byte order last so an RGB/GRB swap never changes hue
    // rounding or intensity. Rotation has already happened in the host.
    for (unsigned i = 0; i < MATRIX_BYTES; ++i) {
        if (grb && i % 3 == 0) {
            uint8_t r = out[i];
            out[i] = out[i + 1];
            out[i + 1] = r;
        }
        if (out[i] > peak) peak = out[i];
    }
    return (total << 8) | peak;
}
