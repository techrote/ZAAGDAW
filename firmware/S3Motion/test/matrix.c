// Portable C11 tests for the actual wire-byte limiter.
#include <assert.h>
#include <stdio.h>
#include "../main/matrix_pixels.h"

static uint8_t rgb[MATRIX_BYTES], out[MATRIX_BYTES], swapped[MATRIX_BYTES];

static void check(uint8_t brightness)
{
    uint32_t result = matrix_pack(out, rgb, brightness, false);
    assert(matrix_pack(swapped, rgb, brightness, true) == result);
    unsigned peak = 0, sum = 0;
    for (unsigned i = 0; i < MATRIX_BYTES; i += 3) {
        assert(out[i] == swapped[i + 1] && out[i + 1] == swapped[i] && out[i + 2] == swapped[i + 2]);
        assert(out[i] + out[i + 1] + out[i + 2] <= 64);
        for (unsigned j = i; j < i + 3; ++j) {
            assert(out[j] <= brightness && out[j] <= 64 && out[j] <= rgb[j]);
            if (out[j] > peak) peak = out[j];
            sum += out[j];
        }
    }
    assert(sum <= 768 && result == (sum << 8 | peak));
}

int main(void)
{
    assert(MATRIX_BYTES == 192);
    check(255);
    for (unsigned position = 0; position < MATRIX_BYTES; ++position) {
        rgb[position] = 255;
        for (unsigned brightness = 0; brightness < 256; ++brightness) {
            check((uint8_t)brightness);
            assert(out[position] == (brightness > 64 ? 64 : brightness));
        }
        rgb[position] = 0;
    }
    memset(rgb, 255, 3);
    check(255);
    assert(out[0] + out[1] + out[2] == 64);
    memset(rgb, 255, MATRIX_BYTES);
    check(0);
    check(255);
    for (unsigned i = 0; i < MATRIX_BYTES; ++i) assert(out[i] == 4);
    assert(!matrix_pack(out, NULL, 255, true));
    for (unsigned i = 0; i < MATRIX_BYTES; ++i) assert(!out[i]);

    uint32_t state = 0x8658;
    for (unsigned frame = 0; frame < 32768; ++frame) {
        for (unsigned i = 0; i < MATRIX_BYTES; ++i) {
            state = state * 1664525u + 1013904223u;
            rgb[i] = (uint8_t)(state >> (24 + (frame % 8)));
        }
        check((uint8_t)frame);
    }
    puts("Matrix limits, packed status, RGB/GRB and black passed.");
    return 0;
}
