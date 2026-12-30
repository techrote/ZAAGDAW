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

constexpr auto scenes="zaagdaw/scenes";
constexpr auto first=R"({"slot":1,"play":true,"a":[1,0,1,1,0],"b":[36,2,200,100,100],"mix":41,"colors":["#001122","#223344","#445566","#667788","#8899aa"]})";
constexpr auto second=R"({"slot":8,"play":false,"a":[24,2,82,79,5],"b":[19,1,120,100,11],"mix":100,"colors":["#111111","#abcdef","#555555","#777777","#999999"]})";

void slotReply(int id, int slot, int active, int mask) {
    auto state=answer(id);
    assert(state["slot"]==slot && state["active"]==active && state["mask"]==mask);
    assert(state["uptime"].is<uint32_t>() && state["uptime"]==clockMs);
    assert(device.bank.active==active && device.bank.mask()==mask);
}

void firstIntact() {
    const auto& s=device.bank.slots[1];
    assert(s.a.id==1 && s.a.variant==0 && s.a.speed==1 && s.a.scale==1 && s.a.bend==0);
    assert(s.b.id==36 && s.b.variant==2 && s.b.speed==200 && s.b.scale==100 && s.b.bend==100);
    assert(s.mix==41 && s.colors[0]==0x001122 && s.colors[4]==0x8899aa);
    assert(device.bank.active==1 && device.bank.mask()==1);
}

void sceneBank(int& id) {
    feed(request(id,scenes,R"({"slot":1})"));
    answer(id++,false); // An empty slot cannot be recalled.
    const auto load=request(id,scenes,first);
    feed(load.substr(0,load.size()-1));
    assert(Serial.output.empty() && !device.bank.active && !device.bank.mask());
    device.send(.25f,.75f,true);
    point(0,true); // Touch does not wait for a complete upload.
    feed("\n");
    slotReply(id++,1,1,1);
    firstIntact();
    device.send(.25f,.75f,false);
    point(0,false);

    // Truncated JSON and an oversized line produce no partial update or ACK.
    feed(request(id,scenes,second).substr(0,105)+"\n");
    feed(request(id,scenes,first).substr(0,95)+std::string(16400,' ')+"}\n");
    assert(Serial.output.empty());
    firstIntact();
    feed(request(id,"telemetry/get"));
    point(id++,false);

    const auto invalid=[&](const char* payload){
        feed(request(id,scenes,payload));
        answer(id++,false);
        firstIntact();
    };
    invalid(R"({"slot":10})");
    invalid(R"({"slot":-1})");
    invalid(R"({"slot":0,"clear":true})");
    invalid(R"({"slot":1,"clear":false})");
    invalid(R"({"slot":1,"clear":true,"play":true})");
    invalid(R"({"slot":1,"play":true})");

    // Overwrite a populated slot with a different A and palette. Even a
    // rejection at the very last colour must preserve its complete contents.
    auto bad=[&](const char* find,const char* replace){
        std::string data=second;
        data.replace(data.find(":8"),2,":1");
        data.replace(data.find(find),strlen(find),replace);
        invalid(data.c_str());
    };
    bad(":1,",":0,");
    bad("false","1");
    bad("[24,2,82,79,5]","[0,2,82,79,5]");
    bad("19,1,120,100,11","37,1,120,100,11");
    bad("19,1,120,100,11","19,3,120,100,11");
    bad("19,1,120,100,11","19,1,201,100,11");
    bad("19,1,120,100,11","19,1,0,100,11");
    bad("19,1,120,100,11","19,1,120,0,11");
    bad("19,1,120,100,11","19,1,120,101,11");
    bad("19,1,120,100,11","19,1,120,100,101");
    bad("19,1,120,100,11","19,1,120,100,9.5");
    bad("19,1,120,100,11","19,1,120,100");
    bad("19,1,120,100,11","19,1,120,100,0,0");
    bad("100,\"colors\"","101,\"colors\"");
    bad("#999999","#99999z");

    ++clockMs;
    feed(request(id,scenes,second));
    slotReply(id++,8,1,129);
    feed(request(id,scenes,R"({"slot":8})"));
    slotReply(id++,8,8,129);
    assert(device.bank.slots[8].mix==100 && device.bank.slots[8].colors[1]==0xabcdef);
    feed(request(id,scenes,R"({"slot":0})"));
    slotReply(id++,0,0,129);

    // Audition uses slot 9, outside the eight-bit stored-slot mask.
    std::string preview=first;
    preview.replace(preview.find(":1,"),3,":9,");
    feed(request(id,scenes,preview.c_str()));
    slotReply(id++,9,9,129);
    feed(request(id,scenes,R"({"slot":9,"clear":true})"));
    slotReply(id++,9,0,129);
    int local=3;
    device.bank.advance(local);assert(device.bank.active==1);
    device.bank.advance(local);assert(device.bank.active==8);
    device.bank.advance(local);assert(!device.bank.active && local==1);
    feed(request(id,scenes,R"({"slot":1})"));
    slotReply(id++,1,1,129);
    feed(request(id,scenes,R"({"slot":8,"clear":true})"));
    slotReply(id++,8,1,1);
    firstIntact();
    feed(request(id,scenes,R"({"slot":1,"clear":true})"));
    slotReply(id++,1,0,0);
    feed(request(id,scenes,R"({"slot":1})"));
    answer(id++,false);
    assert(!device.bank.active && !device.bank.mask());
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
    assert(manifest["deviceId"] == "zaagdaw-xy" && manifest["firmware"] == "CYD-R3");
    assert(manifest["capabilities"]["telemetry"] == true && manifest["ports"][0]["channels"] == 2);
    for(const auto name:{effect,scenes,"zaagdaw/appearance"}){
        bool supported=false;
        for (auto ext : manifest["extensions"].as<JsonArray>()) supported |= ext == name;
        assert(supported);
    }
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
    sceneBank(id);
    clockMs += 3501;
    device.tick();
    assert(!device.linked() && !strcmp(device.xTitle(), "X") && !strcmp(device.yTitle(), "Y"));
    assert(!device.phase && !device.level && !device.flags && !device.fx);
    feed(request(id, effect, active));
    device.send(.5f, .5f, false);
    assert(Serial.output == "ZXY 2048 2048 0\n");
    std::puts("CYD-R3 passed ZXY, v1, scenes, atomic rejection, recall, clear, telemetry and expiry.");
}
