#pragma once
#include <stdint.h>
#include <stdbool.h>

typedef struct {
    uint32_t seq, ms, epoch;
    float pitch, roll, gx, gy, gz, accel;
    float tl, tr;
    unsigned cal, fault, address;
    bool left, right, ready;
} motion_frame_t;

enum command { CMD_NONE, CMD_RECENTER, CMD_RECOVER };

void wire_init(void);
enum command wire_step(const motion_frame_t *frame, bool publish);
