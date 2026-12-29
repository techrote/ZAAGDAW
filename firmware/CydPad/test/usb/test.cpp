// Run here from a Visual Studio developer prompt after installing the CYD dependencies.
// cl /nologo /EHsc /std:c++17 /I. /I../../.pio/libdeps/cyd/ArduinoJson/src test.cpp && test.exe
#ifdef NDEBUG
#error This test requires assertions
#endif
#include "../../src/usb.hpp"

namespace {
UsbPad device;
StaticJsonDocument<2048> response;

void feed(const std::string& input) {
    Serial.input += input;
    while (Serial.available()) {
        const auto before = Serial.available();
        device.tick();
        const auto consumed = before - Serial.available();
        assert(consumed && consumed <= 256);
    }
}

std::string request(int id, const char* name, const char* payload = "{}") {
    return "{\"version\":1,\"id\":" + std::to_string(id) + ",\"type\":\"" +
        name + "\",\"payload\":" + payload + "}\n";
}

JsonObject answer(int id, bool ok = true) {
    assert(!Serial.output.empty() && Serial.output.find('\n') == Serial.output.size() - 1);
    const auto error = deserializeJson(response, Serial.output.c_str());
    assert(!error);
    Serial.output.clear();
    assert(response["version"] == 1 && response["id"] == id && response["ok"] == ok);
    assert(ok ? response["payload"].is<JsonObject>() : response["error"].is<const char*>());
    return response["payload"].as<JsonObject>();
}

void point(int id, bool down) {
    auto data = answer(id);
    if (id == 0) assert(response["type"] == "telemetry");
    assert(data["x"] == 0.25 && data["y"] == 0.75 && data["down"] == down);
}
}

int main() {
    // Start close to millis() rollover, as on a long-running controller.
    clockMs = UINT32_MAX - 1500;
    constexpr auto effect = "zaagdaw/feedback";
    constexpr auto active = R"({"phase":255,"level":192,"flags":15,"fx":3})";
    feed(request(1, effect, active));
    assert(!device.linked() && Serial.output.empty());
    device.send(0, 1, true);
    device.send(1, 0, false);
    assert(Serial.output == "ZXY 0 4095 1\nZXY 4095 0 0\n");
    Serial.output.clear();

    // A split hello must not be processed until the line is complete.
    const auto hello = request(1, "hello", R"({"protocol":"webrack-control","versions":[1]})");
    feed(hello.substr(0, 20));
    assert(!device.linked() && Serial.output.empty());
    feed(hello.substr(20));
    auto protocol = answer(1);
    assert(device.linked() && protocol["protocol"] == "webrack-control" && protocol["version"] == 1);
    feed(request(2, "manifest/get"));
    auto manifest = answer(2);
    assert(manifest["deviceId"] == "zaagdaw-xy" && manifest["firmware"] == "CYD-R2");
    assert(manifest["capabilities"]["telemetry"] == true && manifest["ports"][0]["channels"] == 2);
    bool supported = false;
    for (auto ext : manifest["extensions"].as<JsonArray>()) supported |= ext == effect;
    assert(supported);
    feed(request(3, "zaagdaw/axes", R"({"x":"Tilt","y":"Grain"})"));
    auto labels = answer(3);
    assert(labels["x"] == "Tilt" && labels["y"] == "Grain");
    assert(!strcmp(device.xTitle(), "Tilt") && !strcmp(device.yTitle(), "Grain"));

    device.fps = 23;
    device.samples = 97;
    feed(request(4, effect, active));
    auto counters = answer(4);
    assert(counters["fps"] == 23 && counters["samples"] == 97);
    device.send(.25f, .75f, true);
    point(0, true);
    feed(request(5, "telemetry/get"));
    point(5, true);
    device.send(.25f, .75f, false);
    point(0, false);

    // Reject invalid payloads atomically, even if the last field is bad.
    int id = 6;
    for (const auto invalid : {
        R"({"phase":256,"level":0,"flags":0,"fx":0})",
        R"({"phase":0,"level":-1,"flags":0,"fx":0})",
        R"({"phase":0,"level":128.5,"flags":0,"fx":0})",
        R"({"phase":0,"level":0,"flags":16,"fx":0})",
        R"({"phase":0,"level":0,"flags":0,"fx":4})",
        R"({"phase":0,"level":0,"flags":0})",
    }) {
        feed(request(id, effect, invalid));
        answer(id++, false);
        assert(device.phase == 255 && device.level == 192 && device.flags == 15 && device.fx == 3);
    }
    feed(request(4, effect, R"({"phase":0,"level":0,"flags":0,"fx":0})"));
    assert(Serial.output.empty() && device.fx == 3);

    constexpr auto appearance="zaagdaw/appearance";
    feed(request(id, appearance, R"({"rotation":1,"invert":true,"colors":["#123456","#189AFF","#0033ff","#fefefe","#fedcba"]})"));
    assert(answer(id++)["applied"]==true);
    assert(device.look.custom && device.look.invert && device.look.rotation==1 && device.look.colors[4]==0xfedcba);
    for(const auto bad : {
        R"({"rotation":4,"invert":false,"colors":[]})",
        R"({"rotation":3,"invert":0,"colors":[]})",
        R"({"rotation":2,"invert":false,"colors":["#123456"]})",
        R"({"rotation":0,"invert":false,"colors":["#123456","#ffffff","#000000","#888888","#fffffg"]})",
    }){
        feed(request(id,appearance,bad));
        answer(id++,false);
        assert(device.look.custom && device.look.invert && device.look.rotation==1 && device.look.colors[4]==0xfedcba);
    }
    feed(request(id,appearance,R"({"rotation":3,"invert":false,"colors":[]})"));
    assert(answer(id++)["applied"]==true);
    assert(!device.look.custom && !device.look.invert && device.look.rotation==3);
    clockMs += 3501;
    device.tick();
    assert(!device.linked() && !strcmp(device.xTitle(), "X") && !strcmp(device.yTitle(), "Y"));
    assert(!device.phase && !device.level && !device.flags && !device.fx);
    feed(request(id, effect, active));
    device.send(.5f, .5f, false);
    assert(Serial.output == "ZXY 2048 2048 0\n");
    std::puts("CYD-R2 host test passed for ZXY, v1, feedback validation, telemetry and expiry.");
}
