#pragma once
#include <Arduino.h>
#include <ArduinoJson.h>

// Subset of techrote/WebRACK d4dc0aa control v1. A valid hello is the only
// way into two-way operation. Axis names are transient display data.
class UsbPad {
  static constexpr size_t LIMIT = 16384;
  char frame[LIMIT + 1];
  size_t count = 0;
  uint32_t received = 0, previousId = 0;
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
      reply(id,R"({"version":1,"deviceId":"zaagdaw-xy","name":"ZAAGDAW XY","firmware":"CYD-R1","protocol":{"id":"webrack-control","version":1},"ports":[{"id":"xy","kind":"event","direction":"output","channels":2}],"parameters":[],"transports":["serial-control"],"capabilities":{"notes":false,"presets":false,"state":false,"telemetry":true}})");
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
    } else reject(id);
  }
public:
  bool linked() const {return negotiated;}
  const char* xTitle() const {return xlabel;}
  const char* yTitle() const {return ylabel;}
  void tick(){
    if (negotiated && millis()-received>3500){
      negotiated=false;
      strcpy(xlabel,"X"); strcpy(ylabel,"Y");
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
