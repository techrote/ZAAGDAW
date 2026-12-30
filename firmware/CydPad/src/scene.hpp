#pragma once
#include <stdint.h>

namespace pad {
// The wire data is a score for resident drawing operations. No firmware,
// pointers, or arbitrary programs cross the serial link.
struct Layer {
  uint8_t id=0, variant=0, speed=100, scale=50, bend=50;
};
struct Scene {
  Layer a,b;
  uint8_t mix=0;
  uint32_t colors[5]={};
};
struct Bank {
  // 0 returns to the original R2 effects. 9 is a live audition buffer.
  Scene slots[10];
  uint8_t active=0;
  uint8_t mask() const {
    uint8_t result=0;
    for(int i=1;i<=8;i++)if(slots[i].a.id)result|=1<<(i-1);
    return result;
  }
  void advance(int& local){
    if(active==0 && local<3){++local;return;}
    for(int i=active+1;i<=8;i++){
      if(slots[i].a.id){active=i;return;}
    }
    active=0;
    local=1;
  }
};
} // namespace pad
