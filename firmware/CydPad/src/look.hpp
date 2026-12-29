#pragma once
#include <stdint.h>
#include <string.h>

namespace pad {
struct Look {
  uint8_t rotation=0;
  bool invert=false,custom=false;
  uint32_t colors[5]={};
  int width() const {return rotation&1?240:320;}
  int height() const {return rotation&1?320:240;}

  // Convert the calibrated landscape coordinates, with Y positive up.
  // The MADCTL register rotates the physical display by the same quarter turns.
  void orient(float& x,float& y) const {
    const float u=x,v=y;
    switch(rotation){
      case 1:x=1-v;y=u;break;
      case 2:x=1-u;y=1-v;break;
      case 3:x=v;y=1-u;break;
    }
  }
  const uint32_t* stops(int effect) const {
    static const uint32_t defaults[][5]={
      {0xa0ffff,0x16c9da,0x05081a,0xda2c81,0xffc6ed},
      {0xc1ffde,0x1ed398,0x050820,0x6331bb,0xf095ff},
      {0xb7e9ff,0x455bda,0x060516,0xd74b18,0xffec99}
    };
    return custom?colors:defaults[effect-1];
  }
  bool light(int effect) const {
    uint32_t c=stops(effect)[2];
    return (c>>16)*3+((c>>8)&255)*6+(c&255)>1370;
  }
};
} // namespace pad
