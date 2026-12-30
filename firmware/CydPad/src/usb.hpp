#pragma once
#include <Arduino.h>
#include <ArduinoJson.h>
#include "look.hpp"
#include "scene.hpp"

// Subset of techrote/WebRACK d4dc0aa control v1. A valid hello is the only
// way into two-way operation. Axis names are transient display data.
class UsbPad {
  static constexpr size_t LIMIT = 16384;
  char frame[LIMIT + 1];
  size_t count = 0;
  uint32_t received = 0, previousId = 0, lastVisual = 0;
  bool negotiated = false;
  char xlabel[21] = "X", ylabel[21] = "Y";
  float x = .5f, y = .5f;
  bool down = false;

  static bool label(const char* s){
    if (!s || !*s || strlen(s)>20) return false;
    for (;*s;++s) if (*s<32 || *s>126) return false;
    return true;
  }
  void reply(uint32_t id,const char* json){
    Serial.printf("{\"version\":1,\"id\":%u,\"ok\":true,\"payload\":%s}\n",id,json);
  }
  void reject(uint32_t id){
    Serial.printf("{\"version\":1,\"id\":%u,\"ok\":false,\"error\":\"Unsupported pad request\"}\n",id);
  }
  void pointJson(char* text,size_t size){
    snprintf(text,size,"{\"x\":%.5f,\"y\":%.5f,\"down\":%s}",x,y,down?"true":"false");
  }
  static bool colors(JsonArray stops,uint32_t* out){
    if(stops.size()!=5)return false;
    int i=0;
    for(auto value:stops){
      const char* hex=value;
      if(!hex || hex[0]!='#' || strlen(hex)!=7 || strspn(hex+1,"0123456789abcdefABCDEF")!=6)return false;
      out[i++]=strtoul(hex+1,nullptr,16);
    }
    return true;
  }
  static bool layer(JsonArray data,pad::Layer& out){
    if(data.size()!=5)return false;
    for(auto v:data)if(!v.is<uint8_t>())return false;
    out.id=data[0];out.variant=data[1];out.speed=data[2];out.scale=data[3];out.bend=data[4];
    return out.id>=1 && out.id<=36 && out.variant<=2 && out.speed>=1 && out.speed<=200 &&
           out.scale>=1 && out.scale<=100 && out.bend<=100;
  }
  bool scene(JsonObject data){
    if(!data["slot"].is<uint8_t>())return false;
    uint8_t slot=data["slot"];
    if(slot>9)return false;
    if(data.size()==1){
      if(slot && !bank.slots[slot].a.id)return false;
      bank.active=slot;
      return true;
    }
    if(!slot)return false;
    if(data.size()==2 && data["clear"].is<bool>() && data["clear"].as<bool>()){
      if(bank.active==slot)bank.active=0;
      bank.slots[slot]=pad::Scene{};
      return true;
    }
    pad::Scene next;
    if(data.size()!=6 || !data["play"].is<bool>() || !data["mix"].is<uint8_t>() ||
       !layer(data["a"].as<JsonArray>(),next.a) || !layer(data["b"].as<JsonArray>(),next.b) ||
       !colors(data["colors"].as<JsonArray>(),next.colors))return false;
    next.mix=data["mix"];
    if(next.mix>100)return false;
    // Commit only after every field passes. The display only receives
    // completed copies at a touch tick, and changes effect between frames.
    bank.slots[slot]=next;
    if(data["play"].as<bool>())bank.active=slot;
    return true;
  }
  bool appearance(JsonObject data){
    if(data.size()!=3 || !data["rotation"].is<uint8_t>() || data["rotation"].as<unsigned>()>3 ||
       !data["invert"].is<bool>() || !data["colors"].is<JsonArray>())return false;
    auto stops=data["colors"].as<JsonArray>();
    if(stops.size()!=0 && stops.size()!=5)return false;
    pad::Look next;
    next.rotation=data["rotation"];
    next.invert=data["invert"];
    next.custom=stops.size()==5;
    if(next.custom && !colors(stops,next.colors))return false;
    look=next;
    return true;
  }
  void request(){
    StaticJsonDocument<1024> doc;
    if (deserializeJson(doc,frame,count,DeserializationOption::NestingLimit(6))) return;
    if (doc["version"] != 1 || !doc["id"].is<uint32_t>() || !doc["payload"].is<JsonObject>()) return;
    const uint32_t id=doc["id"];
    if (!id) return;
    const char* type=doc["type"] | "";
    JsonObject payload=doc["payload"].as<JsonObject>();
    if (!strcmp(type,"hello")){
      if (payload["protocol"] != "webrack-control" || payload["versions"][0] != 1) return reject(id);
      clearVisual();
      negotiated=true;
      received=millis();
      previousId=id;
      reply(id,R"({"protocol":"webrack-control","version":1})");
      return;
    }
    if (!negotiated || id<=previousId) return;
    previousId=id;
    received=millis();
    if (!strcmp(type,"manifest/get")){
      reply(id,R"({"version":1,"deviceId":"zaagdaw-xy","name":"ZAAGDAW XY","firmware":"CYD-R3","extensions":["zaagdaw/feedback","zaagdaw/appearance","zaagdaw/scenes"],"protocol":{"id":"webrack-control","version":1},"ports":[{"id":"xy","kind":"event","direction":"output","channels":2}],"parameters":[],"transports":["serial-control"],"capabilities":{"notes":false,"presets":false,"state":false,"telemetry":true}})");
    } else if (!strcmp(type,"telemetry/get")){
      char output[80];
      pointJson(output,sizeof output);
      reply(id,output);
    } else if (!strcmp(type,"zaagdaw/axes")){
      const char *a=payload["x"],*b=payload["y"];
      if (!label(a) || !label(b) || payload.size()!=2) return reject(id);
      strcpy(xlabel,a);
      strcpy(ylabel,b);
      char output[128];
      serializeJson(payload,output);
      reply(id,output);
    } else if (!strcmp(type,"zaagdaw/scenes")){
      if(!scene(payload))return reject(id);
      char output[90];
      snprintf(output,sizeof output,R"({"slot":%u,"active":%u,"mask":%u,"uptime":%u})",
               payload["slot"].as<unsigned>(),unsigned(bank.active),unsigned(bank.mask()),unsigned(millis()));
      reply(id,output);
    } else if (!strcmp(type,"zaagdaw/appearance")){
      if(!appearance(payload))return reject(id);
      reply(id,R"({"applied":true})");
    } else if (!strcmp(type,"zaagdaw/feedback")){
      if (payload.size()!=4 || !payload["phase"].is<uint8_t>() || !payload["level"].is<uint8_t>() ||
          !payload["flags"].is<uint8_t>() || payload["flags"].as<unsigned>()>15 ||
          !payload["fx"].is<uint8_t>() || payload["fx"].as<unsigned>()>3) return reject(id);
      phase=payload["phase"]; level=payload["level"];
      flags=payload["flags"]; fx=payload["fx"];
      lastVisual=received;
      char output[64];
      snprintf(output,sizeof output,R"({"fps":%u,"samples":%u})",unsigned(fps),unsigned(samples));
      reply(id,output);
    } else reject(id);
  }
  void clearVisual(){
    phase=level=flags=fx=0;
    strcpy(xlabel,"X"); strcpy(ylabel,"Y");
  }
public:
  pad::Look look;
  pad::Bank bank;
  uint16_t fps=0, samples=0;
  uint8_t phase=0, level=0, flags=0, fx=0;
  bool linked() const {return negotiated;}
  const char* xTitle() const {return xlabel;}
  const char* yTitle() const {return ylabel;}
  void tick(){
    if (negotiated && millis()-received>3500){
      negotiated=false;
      clearVisual();
    }
    // A backgrounded tab may keep the link alive but stop the beat clock.
    // Preserve static settings (e.g. draw mode) until the session expires.
    if (millis()-lastVisual>450){
      flags &= ~1u;
      level=phase=0;
    }
    // Bound processing per poll so malformed traffic cannot starve touch.
    for(int i=0;i<256 && Serial.available();++i){
      const int c=Serial.read();
      if (c=='\n'){
        if (count && count<=LIMIT){frame[count]=0;request();}
        count=0;
      } else if(count<LIMIT) frame[count++]=char(c);
      else count=LIMIT+1;
    }
  }
  void send(float px,float py,bool pressed){
    x=px;y=py;down=pressed;
    if (!negotiated){
      Serial.printf("ZXY %d %d %d\n",int(lroundf(4095*x)),int(lroundf(4095*y)),down?1:0);
    } else {
      char output[80];
      pointJson(output,sizeof output);
      Serial.printf("{\"version\":1,\"id\":0,\"type\":\"telemetry\",\"ok\":true,\"payload\":%s}\n",output);
    }
  }
};
