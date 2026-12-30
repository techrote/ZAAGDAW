// ZAAGDAW touch controller for the original ESP32-2432S028R (ILI9341 + XPT2046).
#include <Arduino.h>
#include <SPI.h>
#include <Preferences.h>
#include <TFT_eSPI.h>
#include "usb.hpp"
#include <XPT2046_Touchscreen.h>

namespace {
constexpr uint8_t BOOT = 0;
constexpr int W = 320, H = 240, MARGIN = 26;
constexpr uint16_t NAVY = 0x0883, MINT = 0x6779, ORANGE = 0xFDAE;
SPIClass touchBus(VSPI);
TFT_eSPI lcd;
XPT2046_Touchscreen panel(PAD_CS, PAD_IRQ);
UsbPad usb;

struct Point { float x, y; };
struct Calibration {
  Point origin, right, bottom;
  // A three-point affine transform also handles mirrored and swapped sensor axes.
  float determinant() const {
    return (right.x - origin.x) * (bottom.y - origin.y)
      - (right.y - origin.y) * (bottom.x - origin.x);
  }
  Point project(TS_Point p) const {
    const float dx = p.x - origin.x, dy = p.y - origin.y, area = determinant();
    const float u = (dx * (bottom.y - origin.y) - dy * (bottom.x - origin.x)) / area;
    const float v = (dy * (right.x - origin.x) - dx * (right.y - origin.y)) / area;
    const float x = (MARGIN + u * (W - 1 - 2 * MARGIN)) / (W - 1);
    const float y = (MARGIN + v * (H - 1 - 2 * MARGIN)) / (H - 1);
    return {constrain(x, 0.0f, 1.0f), constrain(1.0f - y, 0.0f, 1.0f)};
  }
} cal;
bool fine=false;
Point anchor, previous;
uint32_t lastPoll=0, lastPacket=0;
Point last {0.5f, 0.5f};
uint32_t lastSeen = 0, bootStart = 0;

void textAt(int x, int y, const char* s, uint16_t color) {
  lcd.setCursor(x, y);
  lcd.setTextColor(color, NAVY);
  lcd.print(s);
}

Point target(int x,int y){
  lcd.fillScreen(NAVY);
  lcd.setTextSize(2);
  textAt(44, 96, "Hold the target", TFT_WHITE);
  textAt(44, 123, "then lift", MINT);
  lcd.drawCircle(x, y, 16, MINT);
  lcd.fillCircle(x, y, 5, ORANGE);
  for (;;) {
    while (panel.touched()) delay(6);
    delay(100);
    Point sum {0,0};
    int count = 0;
    while (count < 10) {
      if (panel.touched()) {
        TS_Point p = panel.getPoint();
        if (p.z >= 300) {
          sum.x += p.x;
          sum.y += p.y;
          ++count;
        }
      } else if (count > 0) break;
      delay(8);
    }
    if (count == 10) {
      lcd.fillCircle(x, y, 14, MINT);
      while (panel.touched()) delay(6);
      return {sum.x / count, sum.y / count};
    }
  }
}

void setupSurface(bool force){
  Preferences prefs;
  prefs.begin("zaagpad",false);
  if (force || prefs.getBytes("map1",&cal,sizeof cal) != sizeof cal || !(fabsf(cal.determinant()) > 1000000.f)) {
    bool checked=false;
    do {
      cal.origin = target(MARGIN,MARGIN);
      cal.right = target(W-1-MARGIN,MARGIN);
      cal.bottom = target(MARGIN,H-1-MARGIN);
      if (!(fabsf(cal.determinant()) > 1000000.f)) continue;
      Point verify=target(W-1-MARGIN,H-1-MARGIN);
      Point test=cal.project(TS_Point(lroundf(verify.x),lroundf(verify.y),1));
      checked = fabsf((W-1)*test.x-(W-1-MARGIN))<17 && fabsf((H-1)*test.y-MARGIN)<17;
    } while (!checked);
    prefs.putBytes("map1",&cal,sizeof cal);
  }
  prefs.end();
  lcd.setTextSize(1);
}
}

#include "surface.hpp"
#include <atomic>

namespace {
constexpr int ROWS=8;
DMA_ATTR uint16_t chunks[2][ROWS*320];
pad::State state;
QueueHandle_t picture;
SemaphoreHandle_t screen;
std::atomic<unsigned> measuredFps{0};
uint32_t statsStart=0, pendingTap=0;
uint16_t polls=0;
int choice=1;
bool calibrationDue=false, switchFine=false;

// LCD owns HSPI independently of the input loop on core 1. Only the most
// recent snapshot is eligible to draw. Nothing ever waits for a frame on USB.
void display(void*){
  auto* renderer=new pad::Surface;
  pad::State s;
  int rotation=-1,inverted=-1;
  const bool dma=lcd.initDMA();
  lcd.setSwapBytes(true);
  uint32_t started=millis();
  unsigned frames=0;
  for(;;){
    xQueueReceive(picture,&s,portMAX_DELAY);
    if(xSemaphoreTake(screen,0)!=pdTRUE)continue;
    if(rotation!=s.look.rotation){
      rotation=s.look.rotation;
      lcd.setRotation((1+rotation)%4);
    }
    if(inverted!=s.look.invert){
      inverted=s.look.invert;
      lcd.invertDisplay(!inverted);
    }
    const int width=s.look.width(),height=s.look.height();
    renderer->begin(s);
    lcd.startWrite();
    lcd.setAddrWindow(0,0,width,height);
    for(int y=0;y<height;y+=ROWS){
      uint16_t* out=chunks[(y/ROWS)&1];
      for(int i=0;i<ROWS;++i)renderer->row(out+i*width,y+i);
      if(dma)lcd.pushPixelsDMA(out,width*ROWS);
      else lcd.pushColors(out,width*ROWS,true);
    }
    if(dma)lcd.dmaWait();
    lcd.endWrite();
    xSemaphoreGive(screen);
    ++frames;
    uint32_t dt=millis()-started;
    if(dt>=1000){
      measuredFps.store((frames*1000+dt/2)/dt);
      frames=0;started+=dt;
    }
    vTaskDelay(1);
  }
}

void sample(uint32_t now){
  ++polls;
  // Finish a stroke in its original coordinate system, then turn the
  // display and the digitizer together. Keep the last musical values.
  if(!state.held && state.look.rotation!=usb.look.rotation){
    state.length=0;
    state.clearCurve();
    state.x=lroundf(last.x*(usb.look.width()-1));
    state.y=lroundf((1-last.y)*(usb.look.height()-1));
  }
  if(!state.held || state.look.rotation==usb.look.rotation)state.look=usb.look;
  if((state.flags^usb.flags)&4)state.clearCurve();
  state.flags=usb.flags;
  if(panel.touched()){
    auto raw=panel.getPoint();
    if(raw.z>=300){
      lastSeen=now;
      Point here=cal.project(raw);
      state.look.orient(here.x,here.y);
      const bool start=!state.held;
      if(start){anchor=here;previous=last;}
      if(fine){
        here.x=constrain(previous.x+(here.x-anchor.x)*.25f,0.f,1.f);
        here.y=constrain(previous.y+(here.y-anchor.y)*.25f,0.f,1.f);
      }
      if(start)last=here;
      else{
        last.x+=(here.x-last.x)*.62f;
        last.y+=(here.y-last.y)*.62f;
      }
      state.point(lroundf(last.x*(state.look.width()-1)),lroundf((1-last.y)*(state.look.height()-1)),now);
      if(start || !usb.linked() || now-lastPacket>=20){
        usb.send(last.x,last.y,true);
        lastPacket=now;
      }
    }
  }
  if(state.held && now-lastSeen>24){
    state.held=false;
    usb.send(last.x,last.y,false);
  }
  if(switchFine && !state.held){
    fine=!fine;
    switchFine=false;
  }

  state.stamp=now;
  state.fine=fine;state.linked=usb.linked();
  state.level=usb.level;state.phase=usb.phase;
  state.fx=usb.fx?usb.fx:choice;
  state.slot=usb.bank.active;
  state.scene=usb.bank.slots[state.slot];
  if(state.slot){
    state.look.custom=true;
    memcpy(state.look.colors,state.scene.colors,sizeof state.look.colors);
  }
  strcpy(state.horizontal,usb.xTitle());strcpy(state.vertical,usb.yTitle());
  xQueueOverwrite(picture,&state);
  uint32_t elapsed=now-statsStart;
  if(elapsed>=1000){
    usb.samples=(polls*1000u+elapsed/2)/elapsed;
    usb.fps=measuredFps.load();
    polls=0;
    statsStart=now;
  }
}

void boot(uint32_t now){
  if(pendingTap && now-pendingTap>360 && !bootStart){
    if(!usb.linked())usb.bank.advance(choice);
    else if(!usb.fx && !usb.bank.active)choice=choice%3+1;
    pendingTap=0;
  }
  if(digitalRead(BOOT)==LOW){
    if(!bootStart)bootStart=now;
    calibrationDue=now-bootStart>=1800;
    return;
  }
  if(!bootStart)return;
  const uint32_t duration=now-bootStart;
  bootStart=0;
  if(calibrationDue){
    calibrationDue=false;
    pendingTap=0;
    if(state.held)usb.send(last.x,last.y,false);
    state.held=false;
    state.length=0;
    state.clearCurve();
    xSemaphoreTake(screen,portMAX_DELAY);
    // Calibration data always references original landscape.
    lcd.setRotation(1);
    setupSurface(true);
    lcd.setRotation((1+state.look.rotation)%4);
    xSemaphoreGive(screen);
  }else if(duration>=600){
    switchFine=true;
    pendingTap=0;
  }else if(duration>=35){
    if(pendingTap){
      pendingTap=0;
      usb.look.rotation=(usb.look.rotation+1)&3;
    }else pendingTap=now;
  }
}
}

void setup(){
  Serial.setTxBufferSize(512);
  Serial.begin(115200);
  pinMode(BOOT,INPUT_PULLUP);
  for (int pin : {PAD_RED,PAD_GREEN,PAD_BLUE}){
    pinMode(pin,OUTPUT);
    digitalWrite(pin,HIGH);
  }
  pinMode(TFT_BL,OUTPUT);
  digitalWrite(TFT_BL,LOW);
  lcd.init();
  lcd.setRotation(1);
  lcd.fillScreen(NAVY);
  digitalWrite(TFT_BL,HIGH);
  touchBus.begin(PAD_CLK,PAD_IN,PAD_OUT,PAD_CS);
  panel.begin(touchBus);
  panel.setRotation(0);
  setupSurface(false);
  picture=xQueueCreate(1,sizeof(pad::State));
  screen=xSemaphoreCreateMutex();
  statsStart=millis();
  xTaskCreatePinnedToCore(display,"pad-lcd",8192,nullptr,1,nullptr,0);
}

void loop(){
  usb.tick();
  uint32_t now=millis();
  boot(now);
  if(now-lastPoll>=10){
    lastPoll=now;
    sample(now);
  }
  delay(1);
}
