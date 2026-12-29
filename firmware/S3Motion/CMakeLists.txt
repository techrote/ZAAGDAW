cmake_minimum_required(VERSION 3.16)

# Only consume the sensor components. Do not compile the donor app, radio
# stack, HID interface or any pairing configuration from its working tree.
set(TILTMOUSE_DIR "${CMAKE_CURRENT_LIST_DIR}/.donor" CACHE PATH "Pinned TiltMouse checkout")
set(TILTMOUSE_REV "2be851985fefb55bc0df3063b66896c4ec900092")
find_package(Git REQUIRED)
execute_process(COMMAND "${GIT_EXECUTABLE}" -C "${TILTMOUSE_DIR}" rev-parse HEAD
                OUTPUT_VARIABLE donor_rev OUTPUT_STRIP_TRAILING_WHITESPACE)
if(NOT donor_rev STREQUAL TILTMOUSE_REV)
    message(FATAL_ERROR "Set TILTMOUSE_DIR to ESP32-QMI8658C-TiltMouse at ${TILTMOUSE_REV}. See README.md.")
endif()
foreach(module board qmi8658 orientation touch_input touch_buttons)
    list(APPEND EXTRA_COMPONENT_DIRS "${TILTMOUSE_DIR}/components/${module}")
endforeach()
set(COMPONENTS main)
include($ENV{IDF_PATH}/tools/cmake/project.cmake)
project(zaagdaw_motion)
if(NOT IDF_TARGET STREQUAL "esp32s3")
    message(FATAL_ERROR "This controller requires the ESP32-S3-Matrix.")
endif()
