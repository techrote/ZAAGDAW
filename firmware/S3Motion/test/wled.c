// Host test for the exact bytes consumed by WLED. No Wi-Fi or ESP-IDF needed.
#include "../main/wled_packet.h"
#include <assert.h>
#include <stdio.h>

int main(void)
{
    const uint8_t bands[16] = {0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 254, 255};
    const uint8_t expected[44] = {
        '0','0','0','0','2',0,0,0,
        0,0,0x7f,0x43, 0,0,0x80,0x42, 1,0, // 255 raw, 64 smoothed, transient
        0,1,2,3,4,5,6,7,8,9,10,11,12,13,254,254, 0,0,
        0,0,0x48,0x41, 0,0,0xdc,0x43 // 12.5 amplitude at 440 Hz
    };
    wled_packet_t packet;
    assert(sizeof(packet) == 44);
    wled_encode(&packet, bands, 255, 64, true, 12.5f, 440);
    assert(!memcmp(packet.bytes, expected, 44));
    const uint8_t quiet[16] = {0};
    wled_encode(&packet, quiet, 0, 0, false, NAN, INFINITY);
    assert(!memcmp(packet.bytes, "00002", 6));
    for (unsigned i = 6; i < 42; i++) assert(!packet.bytes[i]);
    assert(packet.bytes[42] == 0x80 && packet.bytes[43] == 0x3f);
    wled_encode(&packet, quiet, 0, 0, false, -1, 48000);
    assert(!memcmp(packet.bytes + 36, "\0\0\0\0\0\x44\x2c\x46", 8));
    wled_encode(&packet, quiet, 0, 0, false, 0, 0);
    assert(!memcmp(packet.bytes + 40, "\0\0\x80\x3f", 4));
    puts("WLED v2 header, padding, LE levels, peak, 16 bands, magnitude, Hz and silence passed");
}
