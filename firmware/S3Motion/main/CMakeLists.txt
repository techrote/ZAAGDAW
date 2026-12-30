idf_component_register(
    SRCS "motion.c" "wire.c" "matrix.c" "radio.c"
    INCLUDE_DIRS "."
    PRIV_REQUIRES board qmi8658 orientation touch_input touch_buttons
                  esp_timer esp_driver_gpio esp_tinyusb cjson esp_hw_support
                  esp_driver_rmt esp_wifi esp_event esp_netif lwip
)
