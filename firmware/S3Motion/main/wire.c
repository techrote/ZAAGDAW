#include "wire.h"
#include "matrix.h"
#include "radio.h"

#include <inttypes.h>
#include <stdio.h>
#include <string.h>
#include "cJSON.h"
#include "esp_mac.h"
#include "tinyusb.h"
#include "tinyusb_cdc_acm.h"
#include "tinyusb_default_config.h"
#include "tusb.h"

#if CFG_TUD_CDC != 1 || CFG_TUD_HID != 0 || CFG_TUD_CDC_TX_BUFSIZE < 1024
#error "Use the CDC-only sdkconfig.defaults from S3Motion"
#endif

static const char manifest[] =
    "{\"version\":1,\"deviceId\":\"zaagdaw-motion\",\"name\":\"ZAAGDAW S3 Motion\","
    "\"firmware\":\"S3-R3\",\"extensions\":[\"zaagdaw/lights\",\"zaagdaw/wled\"],\"protocol\":{\"id\":\"webrack-control\",\"version\":1},"
    "\"ports\":["
    "{\"id\":\"tilt\",\"kind\":\"event\",\"direction\":\"output\",\"channels\":2},"
    "{\"id\":\"touch\",\"kind\":\"event\",\"direction\":\"output\",\"channels\":2},"
    "{\"id\":\"gyro\",\"kind\":\"event\",\"direction\":\"output\",\"channels\":3}],"
    "\"parameters\":[],\"transports\":[\"serial-control\"],"
    "\"capabilities\":{\"notes\":false,\"presets\":false,\"state\":false,\"telemetry\":true}}";

static uint32_t previous, received_at;
static bool streaming;
static bool has_matrix, has_radio;
static char line[768];
static size_t count;
static const char *boolean(bool v) { return v ? "true" : "false"; }

void wire_init(void)
{
    has_matrix = matrix_init();
    has_radio = radio_init();
    // Preserve the board's physical identity even after moving it to another port.
    static char serial[13];
    static const char *strings[] = {
        "\x09\x04", "techrote", "ZAAGDAW S3 Motion", serial, "ZAAGDAW Motion Control"
    };
    uint8_t mac[6];
    ESP_ERROR_CHECK(esp_efuse_mac_get_default(mac));
    for (size_t i = 0; i < sizeof(mac); ++i) {
        snprintf(serial + i * 2, 3, "%02X", (unsigned)mac[i]);
    }
    tinyusb_config_t config = TINYUSB_DEFAULT_CONFIG();
    config.descriptor.string = strings;
    config.descriptor.string_count = sizeof(strings) / sizeof(strings[0]);
    ESP_ERROR_CHECK(tinyusb_driver_install(&config));
    const tinyusb_config_cdcacm_t cdc = { .cdc_port = TINYUSB_CDC_ACM_0 };
    ESP_ERROR_CHECK(tinyusb_cdcacm_init(&cdc));
}

// One writer, one consumer. Never block sampling behind USB. Skip a frame
// if the host is behind and leave room in the FIFO for a solicited reply.
static void send_json(uint32_t id, const char *payload)
{
    char text[720];
    if (!id && tud_cdc_write_available() < 960) return;
    const int n = snprintf(text, sizeof(text),
        "{\"version\":1,\"id\":%" PRIu32 ",%s%s}\n", id,
        id == 0 ? "\"type\":\"telemetry\",\"ok\":true,\"payload\":" :
        payload ? "\"ok\":true,\"payload\":" : "\"ok\":false,\"error\":",
        payload ? payload : "\"Unsupported motion request\"");
    if (n > 0 && (size_t)n < sizeof(text) && tud_cdc_write_available() >= (uint32_t)n) {
        tud_cdc_write(text, (uint32_t)n);
        tud_cdc_write_flush();
    }
}

static void send_frame(uint32_t id, const motion_frame_t *f)
{
    char values[400];
    const int n = snprintf(values, sizeof(values),
        "{\"seq\":%" PRIu32 ",\"ms\":%" PRIu32 ",\"epoch\":%" PRIu32
        ",\"pitch\":%.3f,\"roll\":%.3f,\"gx\":%.2f,\"gy\":%.2f,\"gz\":%.2f,"
        "\"accel\":%.4f,\"left\":%s,\"right\":%s,\"ready\":%s,"
        "\"cal\":%u,\"tl\":%.2f,\"tr\":%.2f,\"fault\":%u,\"addr\":%u}",
        f->seq, f->ms, f->epoch, f->pitch, f->roll, f->gx, f->gy, f->gz, f->accel,
        boolean(f->left), boolean(f->right), boolean(f->ready),
        f->cal, f->tl, f->tr, f->fault, f->address);
    if (n > 0 && (size_t)n < sizeof(values)) send_json(id, values);
}

// Fixed-length hexadecimal fields keep every byte bounded. The light path
// never drives GPIO or runs network operations on the 4 ms sensor task.
static bool hex_bytes(const char *s, uint8_t *out, size_t bytes)
{
    if (!s || strlen(s) != 2 * bytes) return false;
    for (size_t i = 0; i < bytes; i++) {
        unsigned n = 0;
        for (int k = 0; k < 2; k++) {
            int c = (unsigned char)*s++;
            if (c >= '0' && c <= '9') n = n * 16 + c - '0';
            else if (c >= 'a' && c <= 'f') n = n * 16 + c - 'a' + 10;
            else return false;
        }
        out[i] = (uint8_t)n;
    }
    return true;
}

static const cJSON *field(const cJSON *p, const char *key)
{
    return cJSON_GetObjectItemCaseSensitive(p, key);
}

static int number(const cJSON *p, const char *key, int max)
{
    const cJSON *v = field(p, key);
    if (!cJSON_IsNumber(v) || !(v->valuedouble >= 0 && v->valuedouble <= max) ||
        (int)v->valuedouble != v->valuedouble) return -1;
    return v->valueint;
}

static bool lights(const cJSON *data)
{
    uint8_t pixels[192], bands[16];
    int limit = number(data, "limit", 64);
    int raw = number(data, "raw", 255), smooth = number(data, "smooth", 255);
    int hz = number(data, "hz", 11025), mag = number(data, "mag", 65535);
    const cJSON *grb = field(data, "grb"), *peak = field(data, "peak");
    const char *rgb = cJSON_GetStringValue(field(data, "rgb"));
    if (limit < 0 || raw < 0 || smooth < 0 || hz < 1 || mag < 0 ||
        !cJSON_IsBool(grb) || !cJSON_IsBool(peak) || !rgb ||
        !hex_bytes(cJSON_GetStringValue(field(data, "fft")), bands, 16) ||
        (limit && !hex_bytes(rgb, pixels, sizeof(pixels)))) return false;
    if (limit) matrix_submit(pixels, limit, cJSON_IsTrue(grb));
    else matrix_off();
    radio_send(bands, raw, smooth, cJSON_IsTrue(peak), mag, hz);
    return true;
}

static void quiet(void)
{
    matrix_off();
    radio_stop();
}

static void report(uint32_t id)
{
    uint32_t rgb = matrix_status(), station = radio_status();
    char text[140];
    snprintf(text, sizeof(text), "{\"max\":%u,\"sum\":%u,\"wifi\":%u,\"sent\":%u,\"matrix\":%s,\"radio\":%s}",
        (unsigned)(rgb & 255), (unsigned)(rgb >> 8), (unsigned)(station & 255),
        (unsigned)(station >> 8), boolean(has_matrix), boolean(has_radio));
    send_json(id, text);
}

static enum command request(const cJSON *msg, const motion_frame_t *f)
{
    const cJSON *version = cJSON_GetObjectItemCaseSensitive(msg, "version");
    const cJSON *num = cJSON_GetObjectItemCaseSensitive(msg, "id");
    const cJSON *data = cJSON_GetObjectItemCaseSensitive(msg, "payload");
    const char *type = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(msg, "type"));
    if (!cJSON_IsObject(msg) || !cJSON_IsObject(data) || !type ||
        !cJSON_IsNumber(version) || version->valuedouble != 1 ||
        !cJSON_IsNumber(num) || !(num->valuedouble >= 1 && num->valuedouble <= UINT32_MAX) ||
        num->valuedouble != (uint32_t)num->valuedouble) return CMD_NONE;
    const uint32_t id = (uint32_t)num->valuedouble;
    if (!strcmp(type, "hello")) {
        const char *p = cJSON_GetStringValue(cJSON_GetObjectItemCaseSensitive(data, "protocol"));
        const cJSON *versions = cJSON_GetObjectItemCaseSensitive(data, "versions");
        const cJSON *v = cJSON_GetArrayItem(versions, 0);
        if (p && !strcmp(p, "webrack-control") && cJSON_IsArray(versions) &&
            cJSON_IsNumber(v) && v->valuedouble == 1) {
            quiet();
            previous = id;
            received_at = f->ms;
            streaming = false;
            send_json(id, "{\"protocol\":\"webrack-control\",\"version\":1}");
        } else send_json(id, NULL);
        return CMD_NONE;
    }
    if (!previous || id <= previous) return CMD_NONE;
    previous = id;
    received_at = f->ms;
    if (!strcmp(type, "manifest/get")) {
        send_json(id, manifest);
        streaming = true;
    } else if (streaming && !strcmp(type, "telemetry/get")) {
        send_frame(id, f);
    } else if (streaming && !strcmp(type, "zaagdaw/lights")) {
        if (lights(data)) report(id);
        else { matrix_off(); send_json(id, NULL); }
    } else if (streaming && !strcmp(type, "zaagdaw/wled")) {
        if (!data->child) {
            quiet();
            report(id);
        } else {
            const char *ssid = cJSON_GetStringValue(field(data, "ssid"));
            char *key = cJSON_GetStringValue(field(data, "key"));
            int port = number(data, "port", 65535);
            bool ok = has_radio && port > 0 && ssid && key && radio_start(ssid, key, port);
            if (key) memset(key, 0, strlen(key));
            if (ok) report(id);
            else send_json(id, NULL);
        }
    } else if (streaming && !data->child &&
               (!strcmp(type, "zaagdaw/recenter") || !strcmp(type, "zaagdaw/recover"))) {
        send_json(id, "{}");
        return !strcmp(type, "zaagdaw/recover") ? CMD_RECOVER : CMD_RECENTER;
    } else send_json(id, NULL);
    return CMD_NONE;
}

static enum command parse_line(const motion_frame_t *frame)
{
    // These commands have a flat envelope, payload object and version array.
    // Bound parser recursion before entering cJSON, even with malformed input.
    unsigned opens = 0;
    bool quoted = false, escaped = false;
    for (size_t i = 0; i < count; ++i) {
        char c = line[i];
        if (!c) return CMD_NONE;
        if (escaped) { escaped = false; continue; }
        if (quoted && c == '\\') { escaped = true; continue; }
        if (c == '"') quoted = !quoted;
        else if (!quoted && (c == '{' || c == '[') && ++opens > 4) return CMD_NONE;
    }
    line[count] = '\0';
    cJSON *msg = cJSON_ParseWithLengthOpts(line, count + 1, NULL, true);
    if (!msg) return CMD_NONE;
    const enum command cmd = request(msg, frame);
    cJSON_Delete(msg);
    return cmd;
}

enum command wire_step(const motion_frame_t *frame, bool publish)
{
    // Read DTR-independent CDC traffic for hosts that do not assert DTR.
    if (!tud_ready() || (previous && frame->ms - received_at > 3500)) {
        if (streaming) quiet();
        streaming = false;
        previous = 0;
        memset(line, 0, sizeof(line));
        count = 0;
        if (!tud_ready()) return CMD_NONE;
    }
    for (int i = 0; i < 256 && tud_cdc_available(); ++i) {
        const int c = tud_cdc_read_char();
        if (c < 0) break;
        if (c == '\n') {
            enum command cmd = CMD_NONE;
            if (count && count < sizeof(line)) cmd = parse_line(frame);
            memset(line, 0, sizeof(line));
            count = 0;
            if (streaming && publish && cmd == CMD_NONE) send_frame(0, frame);
            return cmd;
        }
        if (count < sizeof(line)) line[count++] = (char)c;
    }
    if (streaming && publish) send_frame(0, frame);
    return CMD_NONE;
}
