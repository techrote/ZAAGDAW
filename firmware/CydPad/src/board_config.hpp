#pragma once
// ESP32-2432S028R, classic resistive variant. Same bus and controller
// configuration as techrote/FM-1-CYDaux 0647351 firmware/board_config.hpp.
#define USER_SETUP_LOADED
#define ILI9341_2_DRIVER
// The original CYD on COM14 has an inverted panel, like Roof Atlas's
// Salt Choir configuration. Override that default from the editor for others.
#define TFT_INVERSION_ON
#define TFT_WIDTH 240
#define TFT_HEIGHT 320
#define TFT_CS 15
#define TFT_DC 2
#define TFT_RST -1
#define TFT_BL 21
#define TFT_BACKLIGHT_ON HIGH
#define TFT_SCLK 14
#define TFT_MOSI 13
#define TFT_MISO 12
#define USE_HSPI_PORT
#define SPI_FREQUENCY 40000000
#define SPI_READ_FREQUENCY 16000000
#define LOAD_GLCD
#define PAD_CLK 25
#define PAD_IN 39
#define PAD_OUT 32
#define PAD_CS 33
#define PAD_IRQ 36
#define PAD_RED 4
#define PAD_GREEN 16
#define PAD_BLUE 17
