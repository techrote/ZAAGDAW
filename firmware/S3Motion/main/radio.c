// Explicit USB opt-in only. STA and UDP operations run on a low priority worker.
// The sampling task publishes one newest frame, never a queue of old beats.
#include "radio.h"
#include "wled_packet.h"

#include <unistd.h>
#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_timer.h"
#include "esp_wifi.h"
#include "esp_wifi_default.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "lwip/sockets.h"

enum { OFF, JOINING, ONLINE, FAILED };
enum { MIN_INTERVAL_US = 20000, FRESH_US = 120000 };
static portMUX_TYPE guard = portMUX_INITIALIZER_UNLOCKED;
static TaskHandle_t worker;
static uint32_t generation, status;
static wifi_config_t requested;
static uint16_t destination;
static wled_packet_t newest;
static int64_t stamp;

static void wipe(wifi_config_t *cfg)
{
    volatile uint8_t *bytes = (volatile uint8_t *)cfg;
    for (size_t i = 0; i < sizeof(*cfg); i++) bytes[i] = 0;
}

uint32_t radio_status(void)
{
    taskENTER_CRITICAL(&guard);
    uint32_t result = status;
    taskEXIT_CRITICAL(&guard);
    return result;
}

void radio_stop(void)
{
    taskENTER_CRITICAL(&guard);
    ++generation;
    status = OFF;
    stamp = 0;
    wipe(&requested);
    taskEXIT_CRITICAL(&guard);
    if (worker) xTaskNotifyGive(worker);
}

bool radio_start(const char *ssid, const char *password, uint16_t port)
{
    if (!worker || !ssid || !password || !port) return false;
    size_t n = strnlen(ssid, 33), m = strnlen(password, 64);
    if (!n || n > 32 || (m && m < 8) || m > 63) return false;
    taskENTER_CRITICAL(&guard);
    ++generation;
    stamp = 0;
    status = JOINING;
    destination = port;
    wipe(&requested);
    memcpy(requested.sta.ssid, ssid, n);
    memcpy(requested.sta.password, password, m);
    requested.sta.threshold.authmode = m ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN;
    requested.sta.sae_pwe_h2e = WPA3_SAE_PWE_BOTH;
    requested.sta.scan_method = WIFI_ALL_CHANNEL_SCAN;
    requested.sta.failure_retry_cnt = 1;
    taskEXIT_CRITICAL(&guard);
    xTaskNotifyGive(worker);
    return true;
}

void radio_send(const uint8_t bands[16], uint8_t volume, uint8_t smooth, bool peak,
                float magnitude, float hz)
{
    if (!worker || !bands || (radio_status() & 255) != ONLINE) return;
    wled_packet_t packet;
    wled_encode(&packet, bands, volume, smooth, peak, magnitude, hz);
    int64_t now = esp_timer_get_time();
    taskENTER_CRITICAL(&guard);
    if ((status & 255) == ONLINE) {
        if (stamp && now - stamp <= FRESH_US)
            packet.bytes[WLED_PEAK_OFFSET] |= newest.bytes[WLED_PEAK_OFFSET];
        newest = packet;
        stamp = now;
    }
    taskEXIT_CRITICAL(&guard);
    xTaskNotifyGive(worker);
}

static bool current(uint32_t session)
{
    taskENTER_CRITICAL(&guard);
    bool valid = generation == session;
    taskEXIT_CRITICAL(&guard);
    return valid;
}

// Keep the process-wide TCP/IP stack once initialized. No AP, mDNS, portal,
// credential persistence or listening socket. Do not use the abort-on-error
// default STA constructor, so a resource failure leaves USB playable.
static esp_netif_t *station(void)
{
    static bool stack_ready;
    if (!stack_ready) {
        esp_log_level_set("wifi", ESP_LOG_NONE);
        esp_log_level_set("wifi_init", ESP_LOG_NONE);
        esp_log_level_set("wifi_manager", ESP_LOG_NONE);
        esp_log_level_set("wpa", ESP_LOG_NONE);
        esp_log_level_set("esp_netif_handlers", ESP_LOG_NONE);
        if (esp_netif_init() != ESP_OK) return NULL;
        esp_err_t result = esp_event_loop_create_default();
        if (result != ESP_OK && result != ESP_ERR_INVALID_STATE) return NULL;
        stack_ready = true;
    }
    esp_netif_config_t cfg = ESP_NETIF_DEFAULT_WIFI_STA();
    esp_netif_t *net = esp_netif_new(&cfg);
    if (net && (esp_netif_attach_wifi_station(net) != ESP_OK ||
                esp_wifi_set_default_wifi_sta_handlers() != ESP_OK)) {
        esp_netif_destroy_default_wifi(net);
        return NULL;
    }
    return net;
}

static void stream(uint32_t session, uint16_t port, esp_netif_t *net)
{
    esp_netif_ip_info_t info;
    const int64_t deadline = esp_timer_get_time() + 20000000;
    while (current(session)) {
        if (esp_timer_get_time() >= deadline) return;
        if (esp_netif_is_netif_up(net) && esp_netif_get_ip_info(net, &info) == ESP_OK && info.ip.addr) break;
        ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(100));
    }
    if (!current(session)) return;
    int fd = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    if (fd < 0) return;
    const struct sockaddr_in group = {
        .sin_family = AF_INET, .sin_port = htons(port),
        .sin_addr.s_addr = htonl(0xef000001u), // 239.0.0.1
    };
    const uint8_t ttl = 1;
    if (setsockopt(fd, IPPROTO_IP, IP_MULTICAST_TTL, &ttl, sizeof(ttl)) != 0) {
        close(fd);
        return;
    }
    int64_t next = 0;
    unsigned failures = 0;
    taskENTER_CRITICAL(&guard);
    if (generation == session) status = ONLINE;
    taskEXIT_CRITICAL(&guard);
    while (current(session)) {
        ulTaskNotifyTake(pdTRUE, pdMS_TO_TICKS(20));
        const int64_t now = esp_timer_get_time();
        if (!esp_netif_is_netif_up(net)) break;
        if (now < next) continue;
        wled_packet_t packet;
        taskENTER_CRITICAL(&guard);
        bool pending = session == generation && stamp && now - stamp <= FRESH_US;
        if (pending) {
            packet = newest;
            stamp = 0;
        }
        taskEXIT_CRITICAL(&guard);
        if (!pending || !current(session)) continue;
        next = now + MIN_INTERVAL_US;
        if (sendto(fd, packet.bytes, sizeof(packet.bytes), MSG_DONTWAIT,
                   (const struct sockaddr *)&group, sizeof(group)) != WLED_PACKET_SIZE) {
            if (++failures >= 24) break;
            continue;
        }
        failures = 0;
        taskENTER_CRITICAL(&guard);
        if (session == generation) status += 256u;
        taskEXIT_CRITICAL(&guard);
    }
    close(fd);
}

static void run(void *arg)
{
    (void)arg;
    for (;;) {
        wifi_config_t cfg;
        taskENTER_CRITICAL(&guard);
        bool start = status == JOINING;
        uint32_t session = generation;
        uint16_t port = destination;
        if (start) {
            cfg = requested;
            wipe(&requested);
        }
        taskEXIT_CRITICAL(&guard);
        if (!start) {
            ulTaskNotifyTake(pdTRUE, portMAX_DELAY);
            continue;
        }
        esp_netif_t *net = station();
        wifi_init_config_t init = WIFI_INIT_CONFIG_DEFAULT();
        init.nvs_enable = false;
        bool initialized = net && current(session) && esp_wifi_init(&init) == ESP_OK;
        bool configured = initialized && esp_wifi_set_storage(WIFI_STORAGE_RAM) == ESP_OK &&
                          esp_wifi_set_mode(WIFI_MODE_STA) == ESP_OK &&
                          esp_wifi_set_config(WIFI_IF_STA, &cfg) == ESP_OK;
        wipe(&cfg);
        if (configured && current(session) && esp_wifi_start() == ESP_OK) {
            if (current(session) && esp_wifi_connect() == ESP_OK) stream(session, port, net);
            esp_wifi_stop();
        }
        if (initialized) esp_wifi_deinit();
        if (net) esp_netif_destroy_default_wifi(net);
        taskENTER_CRITICAL(&guard);
        if (generation == session) {
            status = (status & ~255u) | FAILED;
            stamp = 0;
        }
        taskEXIT_CRITICAL(&guard);
    }
}

bool radio_init(void)
{
    if (worker) return true;
    return xTaskCreate(run, "wled-tx", 6144, NULL, tskIDLE_PRIORITY + 1, &worker) == pdPASS;
}
