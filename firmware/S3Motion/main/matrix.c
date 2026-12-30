#include "matrix.h"
#include "matrix_pixels.h"

#include <stdatomic.h>
#include "driver/rmt_tx.h"
#include "esp_timer.h"
#include "freertos/FreeRTOS.h"
#include "freertos/queue.h"
#include "freertos/task.h"
#include "tiltmouse/board_pins.h"

enum { EXPIRE_US = 350000 };

typedef struct {
    int64_t submitted;
    uint8_t rgb[MATRIX_BYTES], brightness;
    bool grb;
} frame_t;

static StaticQueue_t mailbox;
static uint8_t storage[sizeof(frame_t)];
static QueueHandle_t frames;
static rmt_channel_handle_t channel;
static rmt_encoder_handle_t encoder;
static _Atomic uint32_t sent;

uint32_t matrix_status(void) { return atomic_load(&sent); }

void matrix_submit(const uint8_t *rgb, uint8_t brightness, bool grb)
{
    if (!frames) return;
    frame_t f = { .submitted = esp_timer_get_time(), .brightness = brightness, .grb = grb };
    if (rgb) memcpy(f.rgb, rgb, MATRIX_BYTES);
    xQueueOverwrite(frames, &f);
}

void matrix_off(void) { matrix_submit(NULL, 0, false); }

static bool transmit(const uint8_t *pixels)
{
    const rmt_transmit_config_t cfg = { .flags.queue_nonblocking = true };
    return rmt_transmit(channel, encoder, pixels, MATRIX_BYTES, &cfg) == ESP_OK &&
           rmt_tx_wait_all_done(channel, 16) == ESP_OK;
}

static void matrix_task(void *unused)
{
    // RMT keeps its payload until completion. A timeout can only be followed
    // by a black retry, with a separate buffer, never a second coloured frame.
    static const uint8_t black[MATRIX_BYTES];
    uint8_t pixels[MATRIX_BYTES];
    frame_t f;
    bool blank = true;
    TickType_t wait = portMAX_DELAY;
    for (;;) {
        uint32_t status = 0;
        if (!blank && xQueueReceive(frames, &f, wait) == pdTRUE &&
            esp_timer_get_time() - f.submitted < EXPIRE_US)
            status = matrix_pack(pixels, f.rgb, f.brightness, f.grb);

        if (!transmit(status ? pixels : black)) {
            blank = true;
            // Drop any partially transmitted data and relatch black before
            // processing new input. Only the LED task ever waits on RMT.
            if (rmt_disable(channel) == ESP_OK) {
                rmt_encoder_reset(encoder);
                rmt_enable(channel);
            }
            vTaskDelay(pdMS_TO_TICKS(20));
            continue;
        }
        // Idle low between packets for at least one full millisecond, even
        // with another frame ready on the next scheduler tick.
        vTaskDelay(pdMS_TO_TICKS(1) + 1);
        atomic_store(&sent, status);
        blank = false;
        wait = portMAX_DELAY;
        if (status) {
            int64_t remaining = EXPIRE_US - (esp_timer_get_time() - f.submitted);
            wait = remaining > 0 ? pdMS_TO_TICKS((remaining + 999) / 1000) : 0;
        }
    }
}

bool matrix_init(void)
{
    if (frames) return true;
    const rmt_tx_channel_config_t tx = {
        .gpio_num = (gpio_num_t)TILTMOUSE_GPIO_RGB_DATA,
        .clk_src = RMT_CLK_SRC_DEFAULT,
        .resolution_hz = 10000000,
        .mem_block_symbols = 1600, // 1,536 data bits plus end marker fit in DMA
        .trans_queue_depth = 1,
        .flags.with_dma = true,
    };
    const rmt_bytes_encoder_config_t bytes = {
        .bit0 = { .level0 = 1, .duration0 = 3, .duration1 = 9 },
        .bit1 = { .level0 = 1, .duration0 = 9, .duration1 = 3 },
        .flags.msb_first = true,
    };
    if (rmt_new_tx_channel(&tx, &channel) != ESP_OK) return false;
    if (rmt_new_bytes_encoder(&bytes, &encoder) != ESP_OK) goto fail_channel;
    if (rmt_enable(channel) != ESP_OK) goto fail_encoder;
    frames = xQueueCreateStatic(1, sizeof(frame_t), storage, &mailbox);
    if (frames && xTaskCreatePinnedToCore(matrix_task, "matrix", 4096, NULL, 2, NULL, 1) == pdPASS)
        return true;
    frames = NULL;
    rmt_disable(channel);
fail_encoder:
    rmt_del_encoder(encoder);
fail_channel:
    rmt_del_channel(channel);
    return false;
}
