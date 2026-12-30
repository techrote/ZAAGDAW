// Desktop stress test of the actual pad renderer. No serial port is opened.
// Compile as C++17 with the TFT_eSPI directory on the include path. Run
// under AddressSanitizer for checks on the renderer and its scratch memory.
#include <cassert>
#include <cstdint>
#include <cstdio>
#include <cstring>
#include <vector>
#define PROGMEM
#include "../src/surface.hpp"

namespace {
constexpr int families=36, variants=3;
unsigned singles=0, blends=0;

pad::Layer layer(int id,int variant,int key){
  pad::Layer result;
  result.id=id;
  result.variant=variant;
  result.speed=(key&1)?200:1;
  result.scale=(key&2)?100:1;
  result.bend=(key&4)?100:0;
  return result;
}

void render(pad::Surface& surface,pad::State& s,int corner,std::vector<uint16_t>& guarded){
  const int w=s.look.width(),h=s.look.height();
  const int x=(corner&1)?w-1:0,y=(corner&2)?h-1:0;
  s.flags=(corner&1)?15:9;  // Trace a beat and drag in XY mode.
  s.phase=(corner&2)?255:0;
  s.level=(corner&1)?0:255;
  s.fine=(corner&2)!=0;
  s.stamp+=37;  // Includes a millis rollover.
  s.held=false;
  s.point(w-1-x,h-1-y,s.stamp-1);
  s.point(x,y,s.stamp);
  if(s.flags&4)assert(s.curve[w/2]<h);
  surface.begin(s);
  for(int j=0;j<h;j++){
    guarded.front()=0x9ac6;
    guarded.back()=0x63ed;
    surface.row(guarded.data()+1,j);
    assert(guarded.front()==0x9ac6 && guarded.back()==0x63ed);
    if(j==y)assert(guarded[1+x]==0xffff);
  }
}

// With a 100% blend the B-only output must agree pixel for pixel with
// a fresh instance playing that same layer on A, including its speed.
void compareEndpoints(int id,int variant,int rotation){
  pad::Scene a,b;
  a.a=layer(id,variant,id+rotation);
  b.a=layer(id%families+1,(variant+1)%variants,id+rotation+1);
  b.b=a.a;
  b.mix=100;
  pad::Fields left,right;
  pad::Look look;
  look.rotation=rotation;
  int w=look.width(),h=look.height();
  std::vector<uint16_t> line(w),other(w);
  for(int step=0;step<2;step++){
    left.paint(1307+step*43,1,w/2,h/2,137,173,91,true,look,a);
    right.paint(1307+step*43,1,w/2,h/2,137,173,91,true,look,b);
    for(int y=0;y<h;y++){
      left.row(line.data(),y);
      right.row(other.data(),y);
      assert(line==other);
    }
  }
}
}

int main(){
  pad::Surface surface;
  pad::State s;
  std::strcpy(s.horizontal,"12345678901234567890");
  std::strcpy(s.vertical,"ABCDEFGHIJKLMNOPQRST");
  s.linked=true;
  s.stamp=UINT32_MAX-269;
  for(int rotation=0;rotation<4;rotation++){
    s.look.rotation=rotation;
    s.look.custom=(rotation&2)!=0;
    s.look.colors[0]=0x00ff00;
    s.look.colors[1]=0x112244;
    s.look.colors[2]=0xeefafa;
    s.look.colors[3]=0x661133;
    s.look.colors[4]=0xff00ff;
    std::vector<uint16_t> row(s.look.width()+2);
    for(int id=1;id<=families;id++){
      for(int variant=0;variant<variants;variant++){
        compareEndpoints(id,variant,rotation);
        s.scene.mix=0;
        s.fx=variant+1;
        s.slot=(id+variant)%9+1;
        for(int corner=0;corner<4;corner++){
          s.scene.a=layer(id,variant,corner+4*(rotation&1));
          render(surface,s,corner,row);
          ++singles;
        }
      }
      // Every ordered pair, including same-kernel blends. Cycle endpoint-
      // adjacent and centre weights, speed extremes and mixed variants.
      for(int target=1;target<=families;target++){
        int seed=id*13+target*7+rotation;
        s.scene.a=layer(id,(target+rotation)%variants,seed);
        s.scene.b=layer(target,(id+rotation)%variants,~seed);
        s.scene.mix=1+(seed%3)*49;
        render(surface,s,seed&3,row);
        ++blends;
      }
    }
  }
  std::printf("CYD renderer passed %u corner frames, %u ordered blends and %u endpoint checks.\n",
              singles,blends,unsigned(4*families*variants));
}
