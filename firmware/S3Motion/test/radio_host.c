// Build via radio.py. Exercise the production worker with deterministic task
// wakeups. Check multicast intent, then deliver its datagrams to loopback only.
#ifdef _WIN32
#include <winsock2.h>
#include <ws2tcpip.h>
#pragma comment(lib, "Ws2_32.lib")
#undef FAILED
typedef SOCKET socket_handle;
#define close_udp closesocket
#else
#include <arpa/inet.h>
#include <sys/socket.h>
#include <unistd.h>
typedef int socket_handle;
#define close_udp close
#endif
#include <assert.h>
#ifdef NDEBUG
#error Enable assertions for this test
#endif
#include <setjmp.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "../main/radio.h"

static uint16_t receiver, expected_port;
static socket_handle udp;
static bool up, joined, started, allocated, driver_active, opened;
static int stack_count, attempts, config_count, tx_count, failure_count;
static int64_t clock_us = 1000, last_tx;
static jmp_buf idle;
static void (*on_wait)(int);
static void (*task)(void *);

#ifndef MSG_DONTWAIT
#define MSG_DONTWAIT 0x40
#endif

static int open_udp(int family, int type, int protocol)
{
    assert(!opened && up && family == AF_INET && type == SOCK_DGRAM && protocol == IPPROTO_UDP);
    opened = true;
    return 7;
}

static int set_ttl(int fd, int layer, int option, const uint8_t *ttl, size_t len)
{
    assert(fd == 7 && opened && layer == IPPROTO_IP && option == IP_MULTICAST_TTL);
    assert(len == 1 && *ttl == 1);
    return 0;
}

static int transmit(int fd, const uint8_t *packet, int size, int flags,
                    const struct sockaddr *addr, size_t len)
{
    const struct sockaddr_in *group = (const struct sockaddr_in *)addr;
    assert(fd == 7 && opened && up && size == 44 && flags == MSG_DONTWAIT);
    assert(len == sizeof(*group) && group->sin_family == AF_INET);
    assert(ntohl(group->sin_addr.s_addr) == 0xef000001u && ntohs(group->sin_port) == expected_port);
    assert(!last_tx || clock_us - last_tx >= 20000);
    last_tx = clock_us;
    if (failure_count) {
        --failure_count;
        return -1;
    }
    struct sockaddr_in dst = {0};
    dst.sin_family = AF_INET;
    dst.sin_addr.s_addr = htonl(INADDR_LOOPBACK);
    dst.sin_port = htons(receiver);
    ++tx_count;
    return (int)sendto(udp, (const char *)packet, size, 0, (struct sockaddr *)&dst, sizeof(dst));
}

// Only IDF functions are faked. Include radio.c so timing, cancellation,
// coalescing, packet encoding and teardown all run the shipped code.
#define socket open_udp
#define setsockopt set_ttl
#define sendto transmit
#define close(fd) do { assert(opened && (fd) == 7); opened = false; } while (0)
typedef int portMUX_TYPE, TaskHandle_t, esp_err_t, esp_netif_config_t, esp_netif_t;
typedef struct { struct { unsigned addr; } ip; } esp_netif_ip_info_t;
typedef struct { bool nvs_enable; } wifi_init_config_t;
typedef struct {
    struct {
        uint8_t ssid[32], password[64];
        struct { int authmode; } threshold;
        int sae_pwe_h2e, scan_method, failure_retry_cnt;
    } sta;
} wifi_config_t;
enum { ESP_OK, ESP_ERR_INVALID_STATE, WIFI_AUTH_OPEN, WIFI_AUTH_WPA2_PSK, WPA3_SAE_PWE_BOTH,
       WIFI_ALL_CHANNEL_SCAN, WIFI_STORAGE_RAM, WIFI_MODE_STA, WIFI_IF_STA, ESP_LOG_NONE };
enum { portMUX_INITIALIZER_UNLOCKED = 0, pdPASS = 1, portMAX_DELAY = -1 };
#define taskENTER_CRITICAL(g) assert((*g)++ == 0)
#define taskEXIT_CRITICAL(g) assert(--(*g) == 0)
#define xTaskCreate(fn, name, size, arg, priority, handle) (task = fn, *(handle) = pdPASS)
#define xTaskNotifyGive(h) assert(h)
#define pdMS_TO_TICKS(t) (t)
#define ulTaskNotifyTake(clear, t) wait_for(t)
#define esp_timer_get_time() clock_us
#define esp_log_level_set(tag, level) assert((level) == ESP_LOG_NONE)
#define esp_netif_init() (++stack_count, ESP_OK)
#define esp_event_loop_create_default() ESP_OK
#define ESP_NETIF_DEFAULT_WIFI_STA() 0
#define WIFI_INIT_CONFIG_DEFAULT() {true}
static esp_netif_t iface;
#define esp_netif_new(cfg) (assert(!allocated && !*(cfg)), allocated = true, &iface)
#define esp_netif_attach_wifi_station(n) ((n) == &iface ? ESP_OK : -1)
#define esp_wifi_set_default_wifi_sta_handlers() ESP_OK
#define esp_wifi_init(i) (assert(allocated && !driver_active && !(i)->nvs_enable), driver_active = true, ESP_OK)
#define esp_wifi_set_storage(v) ((v) == WIFI_STORAGE_RAM ? ESP_OK : -1)
#define esp_wifi_set_mode(v) ((v) == WIFI_MODE_STA ? ESP_OK : -1)
#define esp_wifi_set_config(id, cfg) (assert((id) == WIFI_IF_STA), configure(cfg))
#define esp_wifi_start() (assert(!started && driver_active), started = true, ESP_OK)
#define esp_wifi_connect() (assert(started), ++attempts, up = joined, ESP_OK)
#define esp_netif_is_netif_up(n) ((n) == &iface && up)
#define esp_netif_get_ip_info(n, i) ((i)->ip.addr = 1, ESP_OK)
#define esp_wifi_stop() do { assert(started && !opened); started = up = false; } while (0)
#define esp_wifi_deinit() do { assert(driver_active && !started); driver_active = false; } while (0)
#define esp_netif_destroy_default_wifi(n) do { assert(allocated && !driver_active); allocated = false; } while (0)

static int configure(wifi_config_t *cfg)
{
    assert(driver_active && cfg->sta.ssid[0]);
    assert((cfg->sta.password[0] != 0) == (config_count == 2));
    assert(cfg->sta.threshold.authmode == (cfg->sta.password[0] ? WIFI_AUTH_WPA2_PSK : WIFI_AUTH_OPEN));
    ++config_count;
    return ESP_OK;
}

static void wait_for(int ticks)
{
    if (ticks == portMAX_DELAY) longjmp(idle, 1);
    assert(ticks == 100 || ticks == 20);
    on_wait(ticks);
}

#include "../main/radio.c"
#undef socket
#undef setsockopt
#undef sendto
#undef close

static int step;
static void exercise(void (*next)(int), int expected)
{
    step = 0;
    last_tx = 0;
    on_wait = next;
    if (setjmp(idle) == 0) task(NULL);
    assert((radio_status() & 255) == (unsigned)expected);
    wifi_config_t clear = {0};
    assert(!memcmp(&requested, &clear, sizeof(clear)) && stamp == 0);
    assert(!allocated && !driver_active && !started && !opened && guard == 0);
}

static void frame(uint8_t level, bool transient)
{
    uint8_t bands[16];
    for (int i = 0; i < 16; ++i) bands[i] = (uint8_t)(i * 17);
    radio_send(bands, level, 64, transient, 12.5f, 440.0f);
}

static void timeout(int ticks)
{
    assert(ticks == 100 && ++step <= 200 && radio_status() == JOINING);
    frame(77, true);
    assert(!stamp);
    clock_us += 100000;
}

static void cancel(int ticks)
{
    assert(ticks == 100 && radio_status() == JOINING);
    radio_stop();
}

static void perform(int ticks)
{
    assert(ticks == 20 && (radio_status() & 255) == ONLINE);
    switch (++step) {
        case 1: frame(11, false); frame(92, true); frame(93, false); break;
        case 2: clock_us += 5000; frame(12, false); break;
        case 3: clock_us += 15000; frame(42, false); break;
        case 4: frame(99, true); clock_us += 120001; break; // stale before dequeue
        case 5: frame(51, false); break;
        case 6: assert(radio_status() == (ONLINE | 3 * 256)); up = false; break;
        default: assert(0);
    }
}

static void replace(int ticks)
{
    assert(ticks == 20 && radio_status() == ONLINE && !stamp);
    frame(23, false);
    if (++step == 1) assert(radio_start("test", "", 11773));
    else radio_stop();
}

static void fail_send(int ticks)
{
    assert(ticks == 20 && ++step <= 24 && radio_status() == ONLINE);
    clock_us += 20000;
    frame(70, false);
}

int main(int argc, char **argv)
{
    assert(argc == 2);
    receiver = (uint16_t)atoi(argv[1]);
    assert(receiver);
#ifdef _WIN32
    WSADATA ws;
    assert(WSAStartup(MAKEWORD(2,2), &ws) == 0);
#endif
    udp = socket(AF_INET, SOCK_DGRAM, IPPROTO_UDP);
    assert(udp != (socket_handle)-1);
    expected_port = 11988;
    assert(!radio_start("test", "", expected_port));
    assert(radio_init() && radio_init());
    frame(1, true);
    exercise(NULL, OFF);
    assert(!stack_count && !config_count && !attempts && !stamp);
    assert(!radio_start("", "", expected_port) && !radio_start("test", "", 0));
    assert(!radio_start("test", "short", expected_port) && radio_status() == OFF);
    assert(radio_start("test", "", expected_port));
    radio_stop();
    exercise(NULL, OFF);
    assert(!stack_count);
    assert(radio_start("test", "", expected_port));
    exercise(timeout, FAILED);
    assert(step == 200);
    assert(radio_start("test", "", expected_port));
    exercise(cancel, OFF);
    joined = true;
    char dummy[9];
    memset(dummy, 'x', 8);
    dummy[8] = 0;
    assert(radio_start("test", dummy, expected_port));
    exercise(perform, FAILED);
    assert((radio_status() >> 8) == 3);
    assert(radio_start("test", "", expected_port));
    exercise(replace, OFF);
    assert(step == 2 && attempts == 5);
    expected_port = 11773;
    failure_count = 24;
    assert(radio_start("test", "", expected_port));
    exercise(fail_send, FAILED);
    assert(!failure_count && stack_count == 1 && attempts == 6 && config_count == 6 && tx_count == 3);
    radio_stop();
    exercise(NULL, OFF);
    close_udp(udp);
#ifdef _WIN32
    WSACleanup();
#endif
    puts("R3 radio worker passed 6 sessions, timeout, cancellation, coalescing, expiry and teardown");
}
