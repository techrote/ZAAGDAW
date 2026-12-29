#include "wire.h"

#include <math.h>
#include <string.h>
#include "driver/gpio.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "tiltmouse/board.h"
#include "tiltmouse/board_pins.h"
#include "tiltmouse/orientation.h"
#include "tiltmouse/qmi8658.h"
#include "tiltmouse/qmi8658_esp_idf.h"
#include "tiltmouse/touch_input.h"
#include "tiltmouse/touch_buttons.h"

enum {
    TICK_US = 4000, REPORT_US = 8000, FRESH_US = 100000,
    MAX_GAP_US = 50000, RETRY_US = 100000, QUIET = 32,
    IMU_FAULT = 1, TOUCH_FAULT = 2,
};

typedef struct {
    uint64_t last, retry;
    unsigned failures;
    bool active;
} source_t;

static qmi8658_bus_t bus;
static qmi8658_device_t imu;
static tiltmouse_touch_input_t pad;
static tiltmouse_touch_buttons_t fusion;
static tiltmouse_touch_buttons_output_t groups;
static tiltmouse_orientation_state_t angles;
static motion_frame_t frame;
static source_t sensor, touch;
static uint32_t last_counter;
static bool have_counter;
static float hemisphere;

// Learn zero-rate offsets once while completely still. On our S3 one
// stationary axis exceeds 10 dps, so an 8 dps gate on raw readings never
// acquires neutral. Require stable gravity direction AND low gyro spread
// across distinct samples. Never adapt bias mid-phrase or on BOOT.
enum { BIAS_WINDOW = 96 };
static float bias[3], first_g[3], first_a[3];
static unsigned bias_count;

static bool learn_rest(const qmi8658_sample_t *s, float magnitude)
{
    if (bias_count == BIAS_WINDOW) return true;
    bool stable = magnitude > 0.88f && magnitude < 1.12f;
    for (int i = 0; i < 3; ++i) {
        float rate = s->gyro_dps[i];
        if (!isfinite(rate) || fabsf(rate) > 20.f) stable = false;
        if (bias_count && (fabsf(s->accel_g[i] - first_a[i]) > .012f ||
                           fabsf(rate - first_g[i]) > 1.8f)) stable = false;
    }
    if (!stable) {
        bias_count = 0;
        return false;
    }
    for (int i = 0; i < 3; ++i) {
        if (!bias_count) {
            first_g[i] = s->gyro_dps[i];
            first_a[i] = s->accel_g[i];
            bias[i] = 0;
        }
        bias[i] += (s->gyro_dps[i] - bias[i]) / (bias_count + 1);
    }
    ++bias_count;
    return bias_count == BIAS_WINDOW;
}

static uint64_t now_us(void) { return (uint64_t)esp_timer_get_time(); }

static void recenter(void)
{
    if (bias_count < BIAS_WINDOW) bias_count = 0;
    ++frame.epoch;
    frame.ready = false;
    frame.cal = 0;
    frame.roll = frame.pitch = 0;
    frame.gx = frame.gy = frame.gz = frame.accel = 0;
    hemisphere = 0;
    tiltmouse_orientation_reset(&angles, NULL);
}

static void reset_touch(void)
{
    ++frame.epoch;
    frame.ready = false;
    frame.left = frame.right = false;
    frame.tl = frame.tr = 0;
    groups = (tiltmouse_touch_buttons_output_t){0};
    const tiltmouse_touch_buttons_config_t config = tiltmouse_touch_buttons_default_config();
    ESP_ERROR_CHECK(tiltmouse_touch_buttons_init(&fusion, &config) ? ESP_OK : ESP_ERR_INVALID_ARG);
}

static void fault(source_t *src, unsigned mask)
{
    if (!(frame.fault & mask)) {
        frame.fault |= mask;
        if (mask == IMU_FAULT) recenter();
        else reset_touch();
    }
    if (++src->failures >= 3) {
        src->active = false;
        src->retry = now_us() + RETRY_US;
    }
}

static void read_motion(void)
{
    if (!sensor.active) {
        if (now_us() < sensor.retry) return;
        if ((!bus.context && qmi8658_esp_idf_bus_init(&bus) != ESP_OK) ||
            qmi8658_init(&imu, &bus) != QMI8658_OK) {
            qmi8658_esp_idf_bus_deinit(&bus);
            sensor.retry = now_us() + RETRY_US;
            frame.address = 0;
            fault(&sensor, IMU_FAULT);
            return;
        }
        frame.address = imu.address;
        have_counter = false;
        sensor = (source_t){ .active = true, .last = now_us() };
    }
    qmi8658_sample_t raw;
    const qmi8658_status_t result = qmi8658_read_sample(&imu, &raw);
    if (result == QMI8658_NO_DATA ||
        (result == QMI8658_OK && have_counter && raw.sensor_timestamp == last_counter)) {
        if (now_us() - sensor.last > FRESH_US) fault(&sensor, IMU_FAULT);
        return;
    }
    if (result != QMI8658_OK) {
        fault(&sensor, IMU_FAULT);
        return;
    }

    have_counter = true;
    last_counter = raw.sensor_timestamp;
    const uint64_t previous = sensor.last;
    sensor.last = raw.host_time_us;
    sensor.failures = 0;
    // The operator can play on either face. Choose a fixed right-handed
    // frame when calibrating, never flip signs halfway through a gesture.
    float norm2 = 0;
    bool quiet = true;
    for (int i = 0; i < 3; ++i) {
        norm2 += raw.accel_g[i] * raw.accel_g[i];
    }
    const float magnitude = sqrtf(norm2);
    if (magnitude < angles.config.accel_min_g || magnitude > angles.config.accel_max_g)
        quiet = false;
    if (previous && raw.host_time_us - previous > MAX_GAP_US) recenter();
    if (!learn_rest(&raw, magnitude)) {
        frame.fault &= ~IMU_FAULT;
        frame.accel = magnitude;
        frame.gx = raw.gyro_dps[0];
        frame.gy = raw.gyro_dps[1];
        frame.gz = raw.gyro_dps[2];
        return;
    }
    if (!hemisphere) hemisphere = raw.accel_g[2] < 0 ? -1 : 1;

    tiltmouse_imu_sample_t input = { .timestamp_us = raw.host_time_us };
    for (int i = 0; i < 3; ++i) {
        const float sign = i == 0 ? 1 : hemisphere;
        input.accel_g[i] = sign * raw.accel_g[i];
        input.gyro_dps[i] = sign * (raw.gyro_dps[i] - bias[i]);
        if (fabsf(input.gyro_dps[i]) > 8.f) quiet = false;
    }
    const tiltmouse_orientation_status_t status = tiltmouse_orientation_update(&angles, &input);
    if (status == TILTMOUSE_ORIENTATION_GAP_REBASED ||
        status == TILTMOUSE_ORIENTATION_ERR_ACCEL_UNUSABLE) {
        recenter();
        return;
    }
    if (status != TILTMOUSE_ORIENTATION_OK && status != TILTMOUSE_ORIENTATION_INITIALIZED) {
        fault(&sensor, IMU_FAULT);
        return;
    }
    frame.fault &= ~IMU_FAULT;
    frame.accel = magnitude;
    frame.gx = input.gyro_dps[0];
    frame.gy = input.gyro_dps[1];
    frame.gz = input.gyro_dps[2];
    if (!angles.neutral_valid) {
        frame.cal = quiet ? frame.cal + 1 : 0;
        if (frame.cal >= QUIET) tiltmouse_orientation_capture_neutral(&angles);
    }
    if (angles.neutral_valid) {
        frame.roll = angles.roll_deg - angles.neutral_roll_deg;
        frame.pitch = angles.pitch_deg - angles.neutral_pitch_deg;
    }
}

static float peak(const float *values)
{
    return fmaxf(values[0], fmaxf(values[1], values[2]));
}

static void read_touch(void)
{
    if (!touch.active) {
        if (now_us() < touch.retry) return;
        if (tiltmouse_touch_input_deinit(&pad) != ESP_OK ||
            tiltmouse_touch_input_init(&pad) != ESP_OK) {
            touch.retry = now_us() + RETRY_US;
            fault(&touch, TOUCH_FAULT);
            return;
        }
        touch = (source_t){ .active = true };
    }
    tiltmouse_touch_raw_sample_t raw;
    if (tiltmouse_touch_input_read(&pad, &raw) != ESP_OK || raw.timestamp_us <= touch.last) {
        fault(&touch, TOUCH_FAULT);
        return;
    }
    if (touch.last && raw.timestamp_us - touch.last > FRESH_US) reset_touch();
    touch.last = raw.timestamp_us;
    touch.failures = 0;
    frame.fault &= ~TOUCH_FAULT;
    tiltmouse_touch_buttons_update(&fusion, raw.raw, &groups);
    frame.tl = peak(&groups.normalized[TILTMOUSE_TOUCH_LEFT_1]);
    frame.tr = peak(&groups.normalized[TILTMOUSE_TOUCH_RIGHT_1]);
}

static void boot_button(uint64_t now)
{
    static bool observed_up;
    static uint64_t pressed;
    if (gpio_get_level(TILTMOUSE_GPIO_BOOT)) {
        observed_up = true;
        if (pressed && now - pressed >= 600000 && now - pressed <= 4000000) recenter();
        pressed = 0;
    } else if (observed_up && !pressed) {
        pressed = now;
    }
}

static void wake(void *task) { xTaskNotifyGive((TaskHandle_t)task); }

void app_main(void)
{
    ESP_ERROR_CHECK(tiltmouse_board_init_safe());
    const gpio_config_t boot = {
        .pin_bit_mask = UINT64_C(1) << TILTMOUSE_GPIO_BOOT,
        .mode = GPIO_MODE_INPUT, .pull_up_en = GPIO_PULLUP_ENABLE,
    };
    ESP_ERROR_CHECK(gpio_config(&boot));
    wire_init();
    recenter();
    reset_touch();
    const esp_timer_create_args_t args = {
        .callback = wake, .arg = xTaskGetCurrentTaskHandle(),
        .dispatch_method = ESP_TIMER_TASK, .name = "motion", .skip_unhandled_events = true,
    };
    esp_timer_handle_t timer;
    ESP_ERROR_CHECK(esp_timer_create(&args, &timer));
    ESP_ERROR_CHECK(esp_timer_start_periodic(timer, TICK_US));

    uint64_t last_slot = 0;
    while (true) {
        // Collapse missed notifications. No backfill of old samples or USB frames.
        ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
        const uint64_t start = now_us();
        boot_button(start);
        read_motion();
        const uint64_t slot = start / REPORT_US;
        const bool due = slot != last_slot;
        if (due) {
            last_slot = slot;
            read_touch();
        }
        const uint64_t now = now_us();
        if (sensor.active && now - sensor.last > FRESH_US) fault(&sensor, IMU_FAULT);
        if (touch.active && now - touch.last > FRESH_US) fault(&touch, TOUCH_FAULT);
        frame.ready = !frame.fault && angles.neutral_valid && groups.calibrated &&
                      sensor.active && touch.active && now - start < MAX_GAP_US;
        frame.left = frame.ready && groups.left_pressed;
        frame.right = frame.ready && groups.right_pressed;
        frame.ms = (uint32_t)(now / 1000);
        if (due) ++frame.seq;
        const enum command cmd = wire_step(&frame, due);
        if (cmd == CMD_RECOVER) {
            bias_count = 0;
            sensor = (source_t){0};
            touch = (source_t){0};
            qmi8658_esp_idf_bus_deinit(&bus);
            reset_touch();
        }
        if (cmd != CMD_NONE) recenter();
    }
}
