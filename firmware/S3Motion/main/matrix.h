#pragma once

#include <stdbool.h>
#include <stdint.h>

// Initialise once after tiltmouse_board_init_safe(). Submit from task context.
// The caller retains ownership of the 8×8, top-to-bottom RGB888 input.
bool matrix_init(void);
void matrix_submit(const uint8_t *rgb, uint8_t brightness, bool grb);
void matrix_off(void);

// Last completed frame, packed as (sum of all 192 bytes << 8) | largest byte.
uint32_t matrix_status(void);
