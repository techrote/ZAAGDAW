#pragma once
#include "fields.hpp"
#include <stdio.h>
#include <Fonts/glcdfont.c>

namespace pad {
struct Dot {uint16_t x,y; uint32_t when;};

// Single producer on the touch core. Only a snapshot crosses to the LCD core.
// A brief tap between two frames still gets a halo and a trace.
struct State {
  Look look;
  Scene scene;
  uint8_t slot=0;
  char horizontal[21]="X", vertical[21]="Y";
  int x=160,y=119,fx=1,flags=0,level=0,phase=0;
  bool held=false,fine=false,linked=false;
  uint32_t stamp=0;
  static constexpr int N=32;
  Dot path[N]={};
  int head=0, length=0;
  uint16_t curve[320];
  void clearCurve(){memset(curve,255,sizeof curve);}
  State(){clearCurve();}
  const Dot& past(int i) const {return path[(head+N-1-i)%N];}
  void point(int px,int py,uint32_t now){
    if(!held){
      length=0;
      clearCurve();
    }else if((flags&4) && px!=x){
      int step=px>x?1:-1;
      for(int i=x+step;i!=px;i+=step)curve[i]=uint16_t(y+(py-y)*(i-x)/(px-x));
    }
    if(flags&4)curve[px]=uint16_t(py);
    x=px;y=py;held=true;
    path[head]={uint16_t(x),uint16_t(y),now};
    head=(head+1)%N;
    length=limit(length+1,1,N);
  }
};

class Surface {
  Fields fields;
  int WIDTH=320,HEIGHT=240;
  bool paper=false;
  State v;
  int energy=0,level=0;
  char percent[2][6],effectName[8];
  static inline uint16_t half(uint16_t a,uint16_t b){
    return uint16_t((a&b)+(((a^b)&0xf7deu)>>1));
  }
  // Transparent ink. No text backdrop or touch target competes with the pad.
  void label(uint16_t* row,int y,int left,int top,const char* s,int size,uint16_t ink){
    if(y<top || y>=top+size*7)return;
    int bit=(y-top)/size;
    if(paper)ink=0x0845;
    for(;*s;++s,left+=6*size){
      const uint8_t* glyph=font+5*uint8_t(*s);
      for(int i=0;i<5;i++)if(glyph[i]&(1<<bit)){
        for(int k=0;k<size;k++){
          int x=left+i*size+k;
          if(unsigned(x)<WIDTH)row[x]=half(half(row[x],ink),ink);
        }
      }
    }
  }

  void backdrop(uint16_t* row,int y){
    constexpr uint16_t mint=0x8f9e, peach=0xfe54, soft=0xc6fb;
    const bool narrow=WIDTH==240;
    for(int i=1;i<8;i++){
      int x=i*WIDTH/8;
      if(y<4 || y>=HEIGHT-4)row[x]=soft;
      if(y==i*HEIGHT/8)for(int k=0;k<4;k++)row[k]=row[WIDTH-1-k]=soft;
      if(y%(HEIGHT/8)==0)row[x]=half(row[x],soft);
    }
    if(y<60){
      label(row,y,narrow?3:13,11,v.horizontal,1,mint);
      label(row,y,WIDTH-(narrow?1:12)-int(strlen(v.vertical))*6,11,v.vertical,1,peach);
      label(row,y,12,24,percent[0],4,mint);
      label(row,y,WIDTH-9-int(strlen(percent[1]))*24,24,percent[1],4,peach);
    }
    if(y>=HEIGHT-27){
      int top=HEIGHT-19;
      label(row,y,10,top,v.linked?"V1":"ZXY",1,soft);
      label(row,y,35,top,effectName,1,soft);
      if(v.fine)label(row,y,78,top,narrow?"1/4":"FINE 1/4",1,peach);
      if(v.flags&4)label(row,y,narrow?103:150,top,"DRAW",1,mint);
      if(v.flags&8)label(row,y,narrow?136:191,top,"LIVE",1,soft);
      if(v.flags&1)label(row,y,narrow?170:230,top,"PLAY",1,mint);
      if(v.flags&2)label(row,y,narrow?202:279,top,"WRITE",1,0xfa8c);
      if(y==HEIGHT-6 && (v.flags&1)){
        int x=12+v.phase*(WIDTH-28)/255;
        for(int j=0;j<4;j++)row[x+j]=mint;
      }
    }
  }

  void trace(uint16_t* row,int y){
    constexpr uint16_t white=0xffff, dark=0x0885, teal=0x6ffe;
    if(v.flags&4){
      for(int x=0;x<WIDTH;x++)if(abs(y-v.curve[x])<=1)row[x]=teal;
    }else{
      // Fade by sample age. A release or a dropped LCD frame never joins two swipes.
      for(int i=1;i<v.length;i++){
        const Dot& a=v.past(i);const Dot& b=v.past(i-1);
        uint32_t age=v.stamp-a.when;
        if(age>310)break;
        if((y<a.y && y<b.y) || (y>a.y && y>b.y))continue;
        int x=a.x,w=0,dx=int(b.x)-a.x,dy=int(b.y)-a.y;
        if(dy){x+=dx*(y-a.y)/dy;w=limit(abs(dx/dy)/2,1,WIDTH);}
        else{x+=dx/2;w=(abs(dx)+1)/2;}
        int t=310-age;
        uint16_t ink=rgb(t/2,t*8/10,t*8/10);
        for(int xx=limit(x-w,0,WIDTH-1);xx<=limit(x+w,0,WIDTH-1);xx++)row[xx]=half(row[xx],ink);
      }
    }
    // Hairlines and registration marks track the transmitted value, even in Fine.
    int dy=y-v.y;
    if(v.held){
      if(!dy)for(int i=0;i<WIDTH;i+=4)row[i]=half(row[i],white);
      if(!(y&3))row[v.x]=half(row[v.x],white);
    }
    if(y<3 || y>=HEIGHT-3)
      for(int x=limit(v.x-2,0,WIDTH-1);x<=limit(v.x+2,0,WIDTH-1);x++)row[x]=white;
    if(abs(dy)<3)for(int i=0;i<3;i++)row[i]=row[WIDTH-1-i]=white;
    int radius=13+energy/10;
    if(abs(dy)>radius)return;
    for(int x=limit(v.x-radius,0,WIDTH-1);x<=limit(v.x+radius,0,WIDTH-1);x++){
      int r=(x-v.x)*(x-v.x)+dy*dy;
      if(r<=6)row[x]=v.held?white:teal;
      else if(r<15 || (r>=44 && r<=101))row[x]=dark;
      if(r>=58 && r<=80)row[x]=v.held?white:0x96da;
      if(energy>12 && abs(r-radius*radius)<radius)row[x]=half(row[x],teal);
    }
  }

public:
  void begin(const State& s){
    v=s;
    WIDTH=v.look.width();HEIGHT=v.look.height();paper=v.look.light(v.fx);
    int strength=v.held?54:0;
    if(v.length && v.stamp-v.past(0).when<120){
      int j=limit(4,0,v.length-1);
      strength+=j?(abs(v.x-v.past(j).x)+abs(v.y-v.past(j).y))*3:145;
    }
    energy=limit(strength>energy?strength:energy*4/5,0,255);
    level=v.level>level?v.level:(level*3+v.level)/4;
    snprintf(percent[0],sizeof percent[0],"%d%%",(v.x*100+WIDTH/2-1)/(WIDTH-1));
    snprintf(percent[1],sizeof percent[1],"%d%%",((HEIGHT-1-v.y)*100+HEIGHT/2-1)/(HEIGHT-1));
    if(v.slot)snprintf(effectName,sizeof effectName,"%c %02u.%u",v.slot==9?'*':('0'+v.slot),
        unsigned(v.scene.a.id),unsigned(v.scene.a.variant+1));
    else strcpy(effectName,v.fx==1?"LOOM":(v.fx==2?"AURORA":"VAULT"));
    fields.paint(v.stamp,v.fx,v.x,v.y,energy,level,v.phase,v.flags&1,v.look,v.scene);
  }
  void row(uint16_t* out,int y){
    fields.row(out,y);
    backdrop(out,y);
    trace(out,y);
  }
};
} // namespace pad
