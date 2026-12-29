// Host preview and perimeter checks. Use the very same renderer and TFT font.
#include <assert.h>
#define PROGMEM
#include "../src/surface.hpp"

int main(int argc,char** argv){
  static pad::Surface surface;
  pad::State s;
  s.linked=true; s.level=155; s.phase=36; s.flags=1|2|8;
  strcpy(s.horizontal,"Tilt"); strcpy(s.vertical,"Grain");
  // Optional capture uses a synthetic sweep and beat, with no serial I/O.
  if(argc==2){
    FILE* out=fopen(argv[1],"wb");
    assert(out);
    for(int frame=0;frame<288;frame++){
      s.fx=1+frame/96;
      s.phase=(frame*32)&255;
      s.level=(255-s.phase)*3/4;
      for(int sample=0;sample<4;sample++){
        int t=frame*4+sample;
        s.stamp=t*1000/96;
        s.point(int(159+126*sin(t*.018f)),int(119+78*sin(t*.029f)),s.stamp);
      }
      surface.begin(s);
      for(int y=0;y<240;y++){
        uint16_t line[320];
        surface.row(line,y);
        fwrite(line,sizeof line,1,out);
      }
    }
    fclose(out);
    return 0;
  }
  for(int i=0;i<32;i++)s.point(60+i*5,int(136+33*sin(i*0.155)),2200+10*i);
  for(int fx=1;fx<=3;fx++){
    s.fx=fx;
    s.stamp=2510;
    surface.begin(s);
    char name[32];
    snprintf(name,sizeof name,"pad%d.ppm",fx);
    auto file=fopen(name,"wb");
    assert(file);
    fprintf(file,"P6\n320 240\n255\n");
    for(int y=0;y<240;y++){
      uint16_t line[320];surface.row(line,y);
      for(uint16_t p:line){
        fputc((p>>11)*255/31,file);
        fputc(((p>>5)&63)*255/63,file);
        fputc((p&31)*255/31,file);
      }
    }
    fclose(file);
  }
  for(int rotation=0;rotation<4;rotation++){
    s.look.rotation=rotation;
    const int w=s.look.width(),h=s.look.height();
    assert(w*h==320*240);
    float x=.125f,y=.25f;
    s.look.orient(x,y);
    const float expected[][2]={{.125f,.25f},{.75f,.125f},{.875f,.75f},{.25f,.875f}};
    assert(x==expected[rotation][0] && y==expected[rotation][1]);
    for(int i=0;i<60;i++){
      s.stamp+=86; s.fx=1+i%3; s.flags=i&15; s.phase=(i*73)%256;
      s.held=false;
      s.point(w-1,h-1,s.stamp-1);
      s.point(i&1?w-1:0,i&2?h-1:0,s.stamp);
      if((s.flags&4) && !s.x)assert(s.curve[160]!=65535);
      surface.begin(s);
      for(int y=0;y<h;y++){
        uint16_t line[322]={};
        surface.row(line+1,y);
        assert(line[0]==0 && line[1+w]==0);
        if(y==s.y)assert(line[1+s.x]==0xffff);
      }
    }
  }
}
