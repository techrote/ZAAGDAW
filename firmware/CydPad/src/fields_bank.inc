// CYD-VISI0NS field adaptations for the two-emitter XY display. Included
// inside Fields. Slugs and preset order correspond to src/cydFields.ts.
// Each frame is deterministic from the present controls, including after
// changing slot or orientation. No preceding framebuffer is required.

// Distances indexed by squared separation, shared by the wave families.
// 160 x 120 gives at most 39442 / 16. Keep the table outside the task stack.
uint8_t fbDistance[2501]={};
void fbPrepareDistance(){
  if(fbDistance[1])return;
  int radius=0;
  for(int i=0;i<=2500;++i){
    while((radius+1)*(radius+1)<=16*i+8)++radius;
    fbDistance[i]=uint8_t(radius);
  }
}
int fbRadius(int dx,int dy) const {
  return fbDistance[(dx*dx+dy*dy)>>4];
}
static uint32_t fbHash(uint32_t i){
  i=(i^(i>>16))*0x7feb352du;
  i=(i^(i>>15))*0x846ca68bu;
  return i^(i>>16);
}
void fbMark(int x,int y,int amount,bool bank){
  if(unsigned(x)<unsigned(W) && unsigned(y)<unsigned(H))
    add(bank?light[y][x].b:light[y][x].a,amount);
}
void fbPlasma(int v,int scale,int bend){
  // Axis, diagonal and radial phases, as in the VISI0NS spatial oscillator.
  fbPrepareDistance();
  int u[160],t=time/5,k=5+scale/5;
  for(int x=0;x<W;x++)u[x]=sine(x*k+t);
  int ripple=(v==1?18:8)+bend/5;
  for(int y=0;y<H;y++){
    int base=sine(y*(k+2)-t)+(level-100)/2;
    Light* row=light[y];
    int diag=y*(k-3)+time/11;
    for(int x=0;x<W;x++,diag+=k){
      int ring=sine(fbRadius(x-cx,y-cy)*ripple-t);
      int field=u[x]+base+sine(diag)+(ring*(bend+force/4)>>6);
      if(v==0){
        add(row[x].a,limit(164-(abs(field)>>1),0,255));
        add(row[x].b,limit((abs(field)-340)>>1,0,255));
      }else if(v==1){
        int hot=abs(field)+beat/2;
        add(row[x].a,limit(120-(abs(ring)>>1),0,255));
        add(row[x].b,limit((hot-210)>>1,0,255));
      }else{
        int fold=sine(field+t);
        add(row[x].a,(fold+256)>>2);
        add(row[x].b,limit(143-abs(fold+ring),0,255));
      }
    }
  }
}
void fbWaves(int v,int scale,int bend){
  fbPrepareDistance();
  int t=time/3,k=10+scale/3;
  int spacing=6+bend/4;
  int bx=v==2?limit(cx-spacing,0,W-1):W/2+sine(time/9)*W/700;
  int by=v==2?cy:H/2+sine(time/10)*H/700;
  int ax=v==2?limit(cx+spacing,0,W-1):cx,ay=cy;
  int ex=W-1-bx,ey=H-1-by;
  int third=8+bend+level/6;
  for(int y=0;y<H;y++){
    Light* row=light[y];
    for(int x=0;x<W;x++){
      int a=sine(fbRadius(x-ax,y-ay)*k-t);
      int b=sine(fbRadius(x-bx,y-by)*k-t+(v==1?time/6:0));
      int c=v==2?0:sine(fbRadius(x-ex,y-ey)*(v==1?k+7:k)-t);
      int amp=a+b+(c*third>>6);
      int shimmer=(beat+force)/8;
      add(row[x].a,limit((amp+shimmer-80)>>1,0,255));
      add(row[x].b,limit((-amp+shimmer-120)>>1,0,255));
    }
  }
}
void fbPlate(int v,int scale,int bend){
  // Nodal lines of crossed standing waves. Use the first two spectral
  // modes of the donor plate, plus a slower third mode for the bend.
  static const int order[][3]={{1,3,2},{2,4,6},{1,2,5}};
  int step=6+scale/10, shift=time/11;
  int u[160],q[160];
  for(int x=0;x<W;x++){
    u[x]=sine(x*order[v][0]*step+shift+cx*2);
    q[x]=sine(x*order[v][1]*step-shift);
  }
  int skew=180+sine(time/4)/5+level/4;
  for(int y=0;y<H;y++){
    int a=sine(y*order[v][1]*step+shift+cy*3);
    int b=(sine(y*order[v][0]*step-shift)*skew)>>8;
    int c=(sine(y*order[v][2]*step+time/7)*(bend+force/2))>>8;
    Light* row=light[y];
    for(int x=0;x<W;x++){
      int f=(a*u[x]-b*q[x])>>8;
      int d=abs(f+c);
      add(row[x].a,limit(190+beat/6-5*d,0,255));
      add(row[x].b,limit((d-94)>>1,0,255));
    }
  }
}
void fbWarp(int v,int scale,int bend){
  int t=time/6,k=6+scale/5;
  int warp=45+2*bend+(level+force)/4;
  int line[160];
  for(int x=0;x<W;x++)line[x]=sine((x-cx)*k+t)*warp>>8;
  for(int y=0;y<H;y++){
    int p=(y-cy)*k,r=sine(p-t)*warp>>8;
    Light* row=light[y];
    int dx=-cx*k;
    for(int x=0;x<W;x++,dx+=k){
      int u=sine(dx+r+t),w=sine(p+line[x]-t);
      int edge=v==0?sine(2*u+w+t):v==1?(u*w>>8):u;
      int fill=v==0?w:v==1?u+w:w;
      add(row[x].a,limit(157-abs(edge)*2,0,255));
      add(row[x].b,limit(169-abs(fill)*(v==2?3:1),0,255));
    }
  }
}
void fbFire(int v,int scale,int bend){
  // Advect an analytic heat source rather than preserving a simulation
  // buffer across slot changes. Each flame has a bright foot and fine tip.
  int t=time/3;
  int height=24+scale/3+(force+level+beat)/16;
  int ox=(cx+W/2)/2,oy=(cy+H/2)/2;
  int n=v==2?320:W;
  for(int i=0;i<n;i++){
    int a=i*1024/n;
    int u=v==2?a*4:i*17;
    int jitter=sine(u+t)+sine(3*u-t*2)/2+sine(7*u+t)/4;
    int extent=height+(jitter*height>>10);
    int gain=224*256/extent;
    int root=v==2?12+scale/5:v==0?H-2:H*2/3+sine(i*11+t)/13;
    int px=sine(a+256),py=sine(a);
    for(int j=0;j<extent;j++){
      int drift=sine(j*11-t+u/3);
      int x,y;
      if(v==2){
        int r=root+((j*(60+bend))>>8);
        x=ox+(px*r>>8);y=oy+(py*r>>8);
      }else{
        x=i+((j*(bend*drift+(cx-W/2)*400))>>17);
        y=root-j+((cy-H/2)*j>>7);
      }
      int heat=230-(j*gain>>8);
      fbMark(x,y,(heat*heat)>>9,false);
      fbMark(x,y,(heat*(v==2?55:150))>>8,true);
    }
  }
}
void fbRain(int v,int scale,int bend){
  int cell=5+scale/24;
  for(int i=0;i<W/cell+1;i++){
    uint32_t key=fbHash(i+187);
    int dir=(v==1 || (v==2 && (i&1)))?-1:1;
    int rate=25+int(key&31);
    int head=(int(key>>16)+((time*rate)>>10)+level/34)%H;
    int x0=cell*i;
    int near=limit(55-abs(x0-cx),0,55);
    int count=5+int((key>>8)&7)+(H-cy)/22;
    int falloff=179/count;
    for(int j=0;j<count;j++){
      int y=(head+H*3-j*cell)%H;
      if(dir<0)y=H-y-1;
      int x=x0+(sine(y*6+time/7)*bend*near>>17);
      uint32_t glyph=fbHash(key+uint32_t(j*49+time/200));
      int ink=190-j*falloff+((beat+force)*near>>9);
      for(int k=0;k<15;k++)if(glyph&(1u<<k))
        fbMark(x+k%3,y+k/3,ink,j==0 || (v==2 && dir<0));
    }
  }
}
void fbAttractor(int v,int scale,int bend){
  // Q8 de Jong orbits. Coefficients are the three VISI0NS attractor
  // families expressed in 1024-step turns. Restart at distinct seeds to
  // prevent short fixed-point cycles from collapsing to single dots.
  static const int coeff[][4]={{-326,-326,-196,326},{228,-375,391,-342},{328,-412,262,-54}};
  int size=63+scale+level/9+beat/20;
  int a=coeff[v][0]+(sine(time/8)*bend>>10)+(cx-W/2)/5;
  int b=coeff[v][1]+(cy-H/2)/5;
  int c=coeff[v][2],d=coeff[v][3];
  for(int i=0;i<84;i++){
    int x=sine(i*93+time/19),y=sine(i*39-time/15);
    int skew=(sine(i*72)*force)>>12;
    for(int j=0;j<96;j++){
      int nx=sine((a+skew)*y>>8)-sine((b*x>>8)+256);
      int ny=sine(c*x>>8)-sine((d*y>>8)+256);
      x=nx;y=ny;
      int px=W/2+(x*W*size>>17),py=H/2+(y*H*size>>17);
      fbMark(px,py,38+(abs(nx-ny)>>5),nx+ny>0);
    }
  }
}
void fbFlow(int v,int scale,int bend){
  // Advect short tracks in Q8. A tiny per-track phase avoids a single
  // moving seed and keeps the streaks coherent as the clock advances.
  int t=time/6, pitch=4+scale/6;
  for(int i=0;i<304;i++){
    uint32_t seed=fbHash(i+73);
    int x=int(seed&0xffff)*W>>8,y=int(seed>>16)*H>>8;
    int spin=(i&1)?1:-1;
    int speed=66+bend+force/4+level/8;
    int q=(int(seed>>22)+t)&1023;
    for(int j=0;j<24;j++){
      int u=x>>8,w=y>>8;
      int dx=u-cx,dy=w-cy;
      int vx,vy;
      if(v==0){
        vx=sine(dy*pitch+t)+sine((dx+dy)*6-t);
        vy=sine(dx*pitch-t/2)-sine((dx-dy)*8+t);
      }else if(v==1){
        int center=dx+spin*(10+scale/4);
        vx=-dy*spin*8+((sine(t+dy*9)*bend)>>7);
        vy=center*spin*8+((sine(dx*6+t)*bend)>>7);
      }else{
        vx=190+(sine(dy*pitch+t)>>1);
        vy=sine(dx*12+t*2)+sine(dy*pitch-t);
      }
      int bright=42+((sine(q-j*23)+256)*(124+beat/3)>>9);
      fbMark(u,w,bright,(i&1)!=0);
      x+=vx*speed>>7;y+=vy*speed>>7;
    }
  }
}
void fbMorph(int v,int scale,int bend){
  // Iso-contours of a displaced phase field approximate coral ridges,
  // splitting cells and fingerprint whorls without a chemistry warm-up.
  fbPrepareDistance();
  int t=time/12,k=7+scale/6;
  int distortion=bend+force/5+level/6;
  // Open and close the pair even with a stationary, centred fingertip.
  int split=12+(sine(t*2)>>5)+beat/22;
  int left=limit(cx-split,0,W-1),right=limit(cx+split,0,W-1);
  int tilt=sine(t)>>5;
  int top=limit(cy-tilt,0,H-1),bottom=limit(cy+tilt,0,H-1);
  int u[160];
  for(int x=0;x<W;x++)u[x]=(sine(x*k+t)*distortion)>>6;
  for(int y=0;y<H;y++){
    int p=y*k,r=(sine(p-t)*distortion)>>6;
    Light* row=light[y];
    for(int x=0;x<W;x++){
      int dx=x-cx,dy=y-cy;
      int radius=v==1?fbRadius(x-left,y-top):fbRadius(dx,dy);
      int shift=sine(p+u[x]-t)+sine(x*k+r+t);
      int value;
      if(v==0)value=shift*3+radius*9;
      else if(v==1){
        int pair=fbRadius(x-right,y-bottom);
        int join=limit(20-abs(radius-pair),0,20);
        int shell=(radius<pair?radius:pair)-((join*join)>>6);
        value=shell*(k+18)+shift/2;
      }else value=radius*(k+39)+((shift*distortion)>>7)+dx*6;
      int ridge=sine(value-t);
      add(row[x].a,limit((ridge-52+beat/5),0,255));
      add(row[x].b,limit((-ridge-60)>>1,0,255));
    }
  }
}
void fbKaleido(int v,int scale,int bend){
  int n=v==0?7:v==1?12:8;
  int size=25+scale/3+(level+beat)/25;
  int ox=(W+cx)/3,oy=(H+cy)/3;
  for(int ring=0;ring<10;ring++){
    int spin=(ring&1?-1:1)*time/12+ring*(bend+12)/2+cx;
    int r=(size*(ring+3))/12+sine(time/6+ring*141)/46;
    int h=v==1?((r*(100+cy))>>8):r;
    for(int j=0;j<n;j++){
      int a=spin+j*1024/n;
      int jump=v==0?3:v==1?1:2;
      int b=spin+(j+jump)*1024/n;
      int x=ox+(r*sine(a)>>8),y=oy+(h*sine(a+256)>>8);
      int ex=ox+(r*sine(b)>>8),ey=oy+(h*sine(b+256)>>8);
      ray(x,y,ex,ey,34+ring*6+force/6,ring%2);
      if(v==2){
        int apex=spin+(2*j+1)*512/n;
        int edge=r*5/4;
        ray(x,y,ox+(edge*sine(apex)>>8),oy+(edge*sine(apex+256)>>8),72,!(ring%2));
      }
    }
  }
}
void fbMesh(int v,int scale,int bend){
  int step=6+scale/9;
  int previousX[32],previousY[32];
  int t=time/7;
  for(int row=0;row<=H/step+2;row++){
    int lastX=0,lastY=0;
    for(int col=0;col<=W/step+2;col++){
      int u=col*step-step+(row&1)*step/2;
      int p=row*step-step;
      int dx=u-cx,dy=p-cy;
      int pull=limit(86-abs(dx)-abs(dy),0,86);
      int phase=abs(dx)*8+abs(dy)*11-t;
      int amount=force/3+bend+pull;
      int x=u+(sine(phase+col*65)*amount>>12);
      int y=p+(sine(phase+row*173)*amount>>12);
      int heat=47+((sine(phase)+256)>>3)+(pull*beat>>8);
      if(v==2){
        int cluster=(col/4+row/3)*333;
        x+=sine(cluster+t)/22;
        y+=sine(cluster-t*2)/22;
      }else if(v==1){
        x-=dx*pull/64;
        y-=dy*pull/64;
      }
      bool hot=((col+row)%3==0);
      if(col && (v==0 || (v==1 && row%4==0) || (v==2 && col%4)))
        ray(lastX,lastY,x,y,heat,false);
      if(row && (v!=2 || row%3))ray(previousX[col],previousY[col],x,y,heat,hot);
      fbMark(x,y,145+level/4,true);
      previousX[col]=lastX=x; previousY[col]=lastY=y;
    }
  }
}
void fbColony(int v,int scale,int bend){
  // Seeded fronds branch from an annulus, an inverted root crown or
  // a row of electrodes. Independent tips pulse in the two light channels.
  int t=time/7;
  int n=15+scale/3;
  int ox=(W/2+cx)/2,oy=(H/2+cy)/2;
  for(int i=0;i<n;i++){
    uint32_t seed=fbHash(i+128);
    int heading=v==0?i*1024/n:v==1?int(seed&255)+128:768;
    int root=v==0?7:0;
    int x=(v==2?i*W/n:ox)*256+sine(heading+256)*root;
    int y=(v==0?oy:v==1?H/7:H-3)*256+sine(heading)*root;
    int turns=13+int((seed>>4)&15)+(level+beat+force)/52;
    int flutter=int(seed&1023);
    for(int j=0;j<turns;j++){
      int twist=(sine(t+flutter+j*37)*(bend+force/5))>>8;
      int angle=heading+twist+(v==2?(cx-W/2)/2:0);
      int u=x>>8,w=y>>8;
      int length=v==0?2:3;
      x+=sine(angle+256)*length;
      y+=sine(angle)*length;
      ray(u,w,x>>8,y>>8,70+j*3,(i%3)==0);
      if((j+int(seed&3))%4==0){
        int side=angle+((j&4)?155:-155);
        int extent=4+int((seed>>11)&7)+(v==2?(H-cy)/20:0);
        int ex=u+(sine(side+256)*extent>>8),ey=w+(sine(side)*extent>>8);
        ray(u,w,ex,ey,57+j*2,(i%3)!=0);
        fbMark(ex,ey,133+level/3,true);
      }
    }
    fbMark(x>>8,y>>8,220,true);
  }
}
void fieldsBank(int id,int variant,int scale,int bend){
  switch(id){
    case 1:fbPlasma(variant,scale,bend);break;
    case 2:fbWaves(variant,scale,bend);break;
    case 3:fbPlate(variant,scale,bend);break;
    case 4:fbWarp(variant,scale,bend);break;
    case 5:fbFire(variant,scale,bend);break;
    case 6:fbRain(variant,scale,bend);break;
    case 7:fbAttractor(variant,scale,bend);break;
    case 8:fbFlow(variant,scale,bend);break;
    case 9:fbMorph(variant,scale,bend);break;
    case 10:fbKaleido(variant,scale,bend);break;
    case 11:fbMesh(variant,scale,bend);break;
    case 12:fbColony(variant,scale,bend);break;
  }
}
