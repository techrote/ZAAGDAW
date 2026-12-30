#pragma once
#include <stdint.h>
#include <math.h>
#include <string.h>
#include "look.hpp"
#include "scene.hpp"

// Two light channels per cell. A 160x120 frame and small scan strips fit on
// the original CYD without PSRAM. All motion is in milliseconds, never frames.
namespace pad {
inline int limit(int a, int lo, int hi){return a<lo?lo:(a>hi?hi:a);}
inline uint16_t rgb(int r,int g,int b){
  return uint16_t((r>>3)<<11 | (g>>2)<<5 | (b>>3));
}

class Fields {
  int W=160, H=120;
  struct Light {uint8_t a,b;} cells[160*120];
  Light* light[160];
  uint32_t stops[5]={};
  int16_t wave[1024];
  uint16_t pixels[160];
  uint16_t palette[4096];
  int style=0, time=0, cx=80, cy=60, beat=0, level=0, force=0;

  int sine(int phase) const {return wave[phase&1023];}
  static inline void add(uint8_t& p,int value){
    const int q=int(p)+value;
    p=uint8_t(q>255?255:q);
  }
  void inks(int next,const Look& look){
    auto ramp=look.stops(next);
    int width=look.width()/2;
    if(width!=W || !style){
      W=width;H=look.height()/2;
      for(int i=0;i<H;i++)light[i]=cells+i*W;
    }
    if(style && !memcmp(stops,ramp,sizeof stops)){style=next;return;}
    memcpy(stops,ramp,sizeof stops);
    style=next;
    // The middle swatch is unlit. Each bank runs outwards through the
    // corresponding midtone to its tip. Rebuild only after a colour edit.
    int channels[3][2][64];
    for(int c=0;c<3;c++)for(int k=0;k<2;k++)for(int i=0;i<64;i++){
      int dir=k?1:-1;
      int at=2+(i>=32?dir:0);
      int a=(ramp[at]>>(8*c))&255,b=(ramp[at+dir]>>(8*c))&255;
      channels[c][k][i]=a+(b-a)*(i&31)/(i>=32?31:32);
    }
    for(int i=0;i<4096;i++){
      int a=i>>6,b=i&63;
      auto colour=[&](int c){
        return limit(channels[c][0][a]+channels[c][1][b]-channels[c][0][0],0,255);
      };
      palette[i]=rgb(colour(2),colour(1),colour(0));
    }
  }
  // A narrow core plus a wider penumbra. Only visit the lit portion of a strand.
  void thread(int x,int y16,bool warm,int power){
    int y=y16>>4, f=y16&15;
    if(unsigned(x)>=W || y<0 || y>=H-1) return;
    auto ink=[&](int j)->uint8_t& {return warm?light[j][x].b:light[j][x].a;};
    add(ink(y),(power*(16-f))>>4);
    add(ink(y+1),(power*f)>>4);
    if(y<4 || y>=H-5) return;
    for(int i=1;i<=4;++i){
      add(ink(y-i),power>>(i+1));
      add(ink(y+i+1),power>>(i+1));
    }
  }
  void loom(){
    // Twisting cords pass through the player's axis. Dragging sets the
    // node, Y opens the unison, audio throws the strands apart.
    int spread=9+level/16+beat/26+force/22;
    for(int x=0;x<W;x++){
      int d=x-cx;
      int centre=H*8+(cy-H/2)*limit(16-abs(d)/5,0,16);
      int twist=d*(6+cy/25)+time/5;
      for(int bank=0;bank<2;bank++){
        int braid=twist+bank*507;
        int carrier=centre+(sine(braid)*spread)/18+(sine(3*d-time/10)*d)/100;
        int fan=24+abs(sine(3*d+time/7+bank*171))*6/10;
        for(int i=-5;i<=5;i++){
          int y=carrier+(sine(i*45+2*braid)*fan)/256+i*fan/4;
          thread(x,y,bank!=0,(i==0?135:40-abs(i)*5)+force/13+beat/20);
        }
      }
    }
  }
  void aurora(){
    // Column lighting keeps the ridges continuous as the curtains fold.
    // Tilt the floor toward the stylus and fold around a moving vortex.
    for(int x=0;x<W;x++){
      int dx=x-cx;
      int pull=limit(64-abs(dx),0,64);
      for(int band=0;band<3;band++){
        int p=x*(4+band)+time/9+band*389;
        int u=p+sine(dx*7+time/5+band*200)/2;
        int y0=H/2-16+band*14+(cy-H/2)*pull/74+sine(u)/15+sine(p*2-time/7)/32;
        int flame=(sine(u*5)+256)/6+(sine(2*p-time/4)+256)/7;
        int depth=14+flame/8+level/16+force/18;
        int power=40+flame+beat/6+pull/2;
        thread(x,y0*16+sine(u*2)/32,band==1,power/2);
        for(int y=limit(y0-depth,0,H);y<=y0+4 && y<H;y++){
          int delta=y0-y;
          int edge=delta<0?4+delta:4;
          int v=(power*edge*(depth-delta)/depth)>>3;
          if(band==1)add(light[y][x].b,v);
          else add(light[y][x].a,v);
        }
      }
    }
  }
  void ray(int x0,int y0,int x1,int y1,int brightness,bool warm){
    int dx=x1-x0,dy=y1-y0;
    int steps=abs(dx)>abs(dy)?abs(dx):abs(dy);
    if(!steps)return;
    int x=x0*256,y=y0*256;
    dx=dx*256/steps;dy=dy*256/steps;
    for(int i=0;i<steps;i++,x+=dx,y+=dy){
      int a=(x+128)>>8,b=(y+128)>>8;
      if(unsigned(a)>=W || unsigned(b)>=H)continue;
      add(warm?light[b][a].b:light[b][a].a,brightness);
    }
  }
  void vault(){
    // Swept ribs converge at the touch. The gates follow phase without
    // integrating a guessed BPM. A complete phase wrap advances one rib.
    constexpr int sides=12;
    int px[sides+1]={},py[sides+1]={};
    for(int i=0;i<11;i++){
      int z=i*256+travel;
      int r=3+z*z/46000;
      int a=cx+(W/2-cx)*r/145+sine(z/4+time/10)*r/2200;
      int b=cy+(H/2-cy)*r/145+sine(z/3-time/6)*r/1800;
      int spin=time/10-z/13+cy;
      int firstX=0,firstY=0,prevX=0,prevY=0;
      for(int j=0;j<=sides;j++){
        int t=spin+j*1024/sides;
        int w=r+(j%2?0:r*(30+force/4+beat/6)/255);
        int x=a+sine(t+256)*w/225,y=b+sine(t)*w/280;
        if(!j){firstX=x;firstY=y;}
        if(j==sides){x=firstX;y=firstY;}
        int bright=limit(z/15+level/4+beat/5,6,195);
        if(j){
          bool fire=(j+1)%3==0;
          ray(prevX,prevY,x,y,bright,fire);
          ray(prevX,prevY+1,x,y+1,bright/4,fire);
          if(i)ray(px[j],py[j],x,y,35+force/6,j%3==0);
        }
        px[j]=prevX=x;py[j]=prevY=y;
      }
    }
  }
  void dust(){
    uint32_t v=2017;
    for(int i=0;i<143;i++){
      v=v*1664525u+1013904223u;
      int x=((v>>9)+time/(170+(i&31)*9))%W;
      int y=(v>>17)%H;
      int spark=(sine(time/4+(v&1023))+256)*(i%5==0?11:4)/60;
      add(light[y][x].a,spark);
      add(light[y][x].b,spark/2);
    }
  }

  int travel=0;
  #include "fields_bank.inc"
  #include "prism_bank.inc"
  #include "sky_bank.inc"

  // Integrate elapsed time separately for the two layers. A live speed edit
  // changes the slope without jumping to a new point in the animation.
  uint32_t ticks[2]={}, previousMs=0;
  void drawLayer(const Layer& p,int index){
    time=(ticks[index]/100)&0x7fffff;
    if(p.id<=12)fieldsBank(p.id,p.variant,p.scale,p.bend);
    else if(p.id<=24)prismBank(p.id,p.variant,p.scale,p.bend);
    else skyBank(p.id,p.variant,p.scale,p.bend);
  }
  void blendScene(const Scene& s,uint32_t dt){
    ticks[0]+=dt*s.a.speed;
    ticks[1]+=dt*s.b.speed;
    if(s.mix<100)drawLayer(s.a,0);
    if(!s.mix)return;
    if(s.mix==100){drawLayer(s.b,1);return;}
    // One scratch plane shared by the single LCD worker, outside its stack.
    static Light first[160*120];
    memcpy(first,cells,sizeof cells);
    memset(cells,0,sizeof cells);
    drawLayer(s.b,1);
    int right=(s.mix*256+50)/100,left=256-right;
    for(int i=0;i<160*120;i++){
      cells[i].a=(first[i].a*left+cells[i].a*right+128)>>8;
      cells[i].b=(first[i].b*left+cells[i].b*right+128)>>8;
    }
  }
public:
  Fields(){
    for(int i=0;i<1024;i++)wave[i]=int16_t(256*sinf(i*0.00613592315f));
  }
  void paint(uint32_t ms,int fx,int x,int y,int strength,int meter,int phase,bool playing,const Look& look,const Scene& scene){
    inks(fx,look);
    time=ms&0x7fffff;cx=x/2;cy=y/2;force=strength;level=meter;
    beat=playing?(255-phase)*(255-phase)/255:0;
    travel=playing?phase:((time/8)&255);
    memset(cells,0,sizeof cells);
    if(scene.a.id)blendScene(scene,ms-previousMs);
    else{
      dust();
      if(style==1)loom();
      if(style==2)aurora();
      if(style==3)vault();
    }
    previousMs=ms;
    // Bloom only around lit cells. Retain tiny stars and the moving geometry.
    for(int j=1;j<H-1;j++)for(int i=1;i<W-1;i++){
      Light c=light[j][i];
      if(c.a+c.b<73)continue;
      for(int d=-1;d<=1;d+=2){
        Light& p=light[j][i+d];
        Light& q=light[j+d][i];
        add(p.a,c.a>>3);add(p.b,c.b>>3);add(q.a,c.a>>3);add(q.b,c.b>>3);
      }
    }
  }
  // Quarter-step pairs from Roof Atlas Grow Ladder's Weave sampler.
  // Rounding alternates with the physical row, never the animation frame.
  void row(uint16_t* out,int y){
    int j=y/2;
    uint16_t* colors=pixels;
    if(!(y&1)){
      for(int i=0;i<W;i++){
        Light c=light[j][i];
        colors[i]=palette[((c.a&252)<<4)|(c.b>>2)];
      }
    }
    unsigned a=*out++=colors[0];
    for(int i=1;i<W;i++){
      unsigned b=colors[i],sum=a+b;
      unsigned bit=(a^b)&0x0821u;
      unsigned mid=((y&1)?sum+bit:sum-bit)>>1;
      unsigned residual=(a^mid)&0x0821u;
      unsigned left=((y&1)?a+mid-residual:a+mid+residual)>>1;
      *out++=uint16_t(left);
      *out++=uint16_t(sum-left);
      a=b;
    }
    *out=uint16_t(a);
  }
};
} // namespace pad
