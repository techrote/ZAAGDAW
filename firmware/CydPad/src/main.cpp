// ZAAGDAW touch controller for the original ESP32-2432S028R (ILI9341 + XPT2046).
#include <Arduino.h>
#include <SPI.h>
#include <Preferences.h>
#include <TFT_eSPI.h>
#include "usb.hpp"
#include <XPT2046_Touchscreen.h>

namespace {
constexpr uint8_t BOOT = 0;
constexpr int TOP = 40, FIRST = 9, LAST = 310, LOWER = 231;
constexpr int W = 320, H = 240, MARGIN = 26;
constexpr uint16_t NAVY = 0x0883, GRID = 0x21A7, MINT = 0x6779, ORANGE = 0xFDAE;
SPIClass touchBus(VSPI);
TFT_eSPI lcd;
TFT_eSprite strip(&lcd);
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
bool held = false, fine = false, headerDown=false, headerDirty=true;
Point anchor, previous;
uint32_t lastHeader=0, lastPoll=0, lastPacket=0;
Point last {0.5f, 0.5f};
uint32_t lastSeen = 0, bootStart = 0;
int cx = -1, cy = -1;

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

// Render only the changing 320×40 readout as an RGB565 strip. The pad
// surface needs at most two 17×17 updates per sample.
void header(){
  char summary[68];
  snprintf(summary,sizeof summary,"%s  %s     %s %3d%%    %s %3d%%",usb.linked()?"V1":"XY",fine?"FINE":"FULL",
           usb.xTitle(),int(lroundf(100*last.x)),usb.yTitle(),int(lroundf(100*last.y)));
  static char shown[68]={};
  if (!headerDirty && !strcmp(summary,shown)) return;
  strcpy(shown,summary);
  headerDirty=false;
  strip.fillSprite(NAVY);
  strip.setTextColor(MINT,NAVY);
  strip.drawString(usb.xTitle(),8,3,1);
  strip.drawString(usb.yTitle(),127,3,1);
  strip.setTextSize(2);
  strip.drawString((String(lroundf(last.x*100))+"%"),8,16,1);
  strip.setTextColor(ORANGE,NAVY);
  strip.drawString((String(lroundf(last.y*100))+"%"),127,16,1);
  strip.setTextSize(1);
  strip.fillRoundRect(246,2,71,33,5,GRID);
  strip.setTextColor(TFT_WHITE,GRID);
  strip.drawString(usb.linked()?"V1 LINK":"ZXY",254,7,1);
  strip.drawString(fine?"FINE 1:4":"FULL",254,20,1);
  strip.pushSprite(0,0);
}

void grid(int x,int y,int width,int height){
  lcd.fillRect(x, y, width, height, NAVY);
  for (int i = 1; i < 8; ++i) {
    const int px = W*i/8, py = TOP+(H-TOP)*i/8;
    if (px >= x && px < x+width) lcd.drawFastVLine(px,y,height,i == 4 ? MINT : GRID);
    if (py >= y && py < y+height) lcd.drawFastHLine(x,py,width,i == 4 ? ORANGE : GRID);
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
  cx = -1;
  grid(0,TOP,W,H-TOP);
  headerDirty=true;
  header();
}

void cursor(bool down){
  const int x = FIRST+lroundf(last.x * (LAST-FIRST)), y = LOWER-lroundf(last.y * (LOWER-TOP-8));
  if (cx==x && cy==y && down) return;
  if (cx>=0) grid(max(0,cx-8),max(0,cy-8),17,17);
  cx=x;
  cy=y;
  lcd.drawCircle(x,y,7,TFT_WHITE);
  lcd.fillCircle(x,y,4,down ? MINT : GRID);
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
  strip.setColorDepth(16);
  strip.createSprite(W,TOP);
  digitalWrite(TFT_BL,HIGH);
  touchBus.begin(PAD_CLK,PAD_IN,PAD_OUT,PAD_CS);
  panel.begin(touchBus);
  panel.setRotation(0);
  setupSurface(false);
}

void loop(){
  usb.tick();
  uint32_t now=millis();
  if (digitalRead(BOOT)==LOW) {
    if (!bootStart) bootStart=now;
    if (now-bootStart>1800) {
      if (held) { usb.send(last.x,last.y,false); held=false; }
      while (digitalRead(BOOT)==LOW) delay(10);
      setupSurface(true);
      bootStart=0;
      headerDown=false;
      return;
    }
  } else bootStart=0;

  if (now-lastPoll>=10) {
    lastPoll=now;
    if (panel.touched()) {
      auto raw=panel.getPoint();
      if (raw.z >= 300) {
        lastSeen=now;
        const Point p=cal.project(raw);
        const float px=p.x*(W-1), py=(1-p.y)*(H-1);
        if(!held && !headerDown && py<TOP) {
          headerDown=true;
          if(px>=238) fine=!fine;
        }
        if(!headerDown) {
          Point here {constrain((px-FIRST)/(LAST-FIRST),0.f,1.f), constrain((LOWER-py)/(LOWER-TOP-8),0.f,1.f)};
          const bool start=!held;
          if(start){anchor=here;previous=last;}
          if(fine) {
            here.x=constrain(previous.x+(here.x-anchor.x)*.25f,0.f,1.f);
            here.y=constrain(previous.y+(here.y-anchor.y)*.25f,0.f,1.f);
          }
          if(start)last=here;
          else {
            last.x+=(here.x-last.x)*.62f;
            last.y+=(here.y-last.y)*.62f;
          }
          held=true;
          if(start || !usb.linked() || now-lastPacket>=20) {
            usb.send(last.x,last.y,true);
            lastPacket=now;
          }
          cursor(true);
        }
      }
    }
    if (now-lastSeen>24) {
      headerDown=false;
      if(held){
        held=false;
        usb.send(last.x,last.y,false);
        cursor(false);
      }
    }
  }
  if (now-lastHeader>=42){header();lastHeader=now;}
  delay(1);
}
