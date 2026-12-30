// Landscape studies after the CYD-VISI0NS December 2026 sets. These span,
// particle and projection routines run directly in the two light banks.
// No volume maps, persistent simulation buffers or additional frame storage.
static unsigned sbHash(unsigned n){
  n = (n ^ 0x9e3779b9u) * 0x85ebca6bu;
  return n ^ (n>>15);
}
void sbDot(int x,int y,int a,int b){
  if(unsigned(x)>=W || unsigned(y)>=H)return;
  add(light[y][x].a,a);
  add(light[y][x].b,b);
}
void sbRect(int x,int y,int dx,int dy,int a,int b){
  int right=limit(x+dx,0,W),bottom=limit(y+dy,0,H);
  int start=limit(x,0,W);
  Light c={uint8_t(limit(a,0,255)),uint8_t(limit(b,0,255))};
  for(int j=limit(y,0,H);j<bottom;j++)
    for(int i=start;i<right;i++)light[j][i]=c;
}
void sbHaze(int horizon,int height){
  for(int y=limit(horizon-height,0,H);y<horizon && y<H;y++){
    int haze=height-horizon+y;
    for(int x=0;x<W;x++)add(light[y][x].a,haze);
  }
}
// A soft disc, with optional slatted occlusion or crescent.
void sbSun(int x0,int y0,int radius,int mode){
  int r=radius*radius, glare=32000/r;
  for(int y=limit(y0-2*radius,0,H);y<=y0+2*radius && y<H;y++){
    int dy=y-y0;
    for(int x=limit(x0-2*radius,0,W);x<=x0+2*radius && x<W;x++){
      int dx=x-x0;
      int d=dx*dx+dy*dy;
      if(d>=4*r)continue;
      int b=(glare*(4*r-d))>>11;
      if(d<=r && !(mode==1 && dy>0 && ((dy&3)==0)) &&
        !(mode==2 && (dx-radius/2)*(dx-radius/2)+(dy+radius/3)*(dy+radius/3)<r))
        b+=116+beat/5;
      add(light[y][x].b,b);
    }
  }
}
// Water reads only the completed sky half. A phase-displaced horizontal
// reflection plus broken caustic lines remain stable under a moving horizon.
void sbWater(int h,int bend,int star){
  for(int y=h;y<H;y++){
    int d=y-h,p=38*d+time/3;
    int from=limit(h-1-d+(sine(p)>>6),0,h-1);
    int shift=(sine(p*3+time/4)*(bend+force/3)*d)>>18;
    int sparkle=(sine(p+time/5)+256)>>3;
    int gap=limit(sparkle-d/2,0,32);
    for(int x=0;x<W;x++){
      Light c=light[from][limit(x+shift,0,W-1)];
      int shaft=abs(x-star-shift)<(d>>3)+2?sparkle:0;
      light[y][x]={uint8_t((c.a>>1)+gap),uint8_t((c.b>>1)+shaft)};
    }
  }
}
void sbSkyline(int v,int scale,int bend){
  int floor=H*4/5+(cy-H/2)/5;
  sbHaze(floor,H/2);
  sbSun(W/2+(cx-W/2)/2,floor-H/3,12+scale/9,v==1?2:1);
  for(int layer=0;layer<3;layer++){
    int width=5+layer*3+scale/16;
    int pan=(time*(layer+1))/68+cx*(layer+1)/4;
    for(int x=-(pan%width);x<W;x+=width){
      unsigned n=sbHash((x+pan)/width+331*layer);
      int high=H/7+(int(n%53)*H)/120-layer*H/30;
      int top=floor-high-level/35;
      int a=34-12*layer;
      sbRect(x,top,width,high+level/35,a,6);
      sbRect(x,top,width/3,high+level/35,a/2,0);
      sbRect(x,top,1,high,78,(n&1)*49);
      for(int k=top+3;k<floor;k+=3+(v==1))
        for(int j=2;j<width-1;j+=3)
          if((n>>((j+k)&15))&1)sbDot(x+j,k,10,65+((k+int(n&31))&47)+beat/5);
      if(v==1 || (n&1)){
        int xx=x+width/2;
        sbRect(xx,top-7,1,7,84,21);
        sbDot(xx,top-8,0,130+(sine(time/2+x*17)>>2));
      }
    }
  }
  sbWater(floor,bend,cx);
  if(v==2)for(int i=0;i<17;i++){
    int x=(time/(5+(i&3))+i*73)%(W+38)-19;
    int y=floor+1+(i*17)%(H-floor-1);
    ray(x,y,x+10+(i&7),y,93+(i&31),i&1);
  }
}
void sbFlare(int v,int scale,int bend){
  int x=W/2+(cx-W/2)*2/3,y=H/2+(cy-H/2)/2;
  int r=14+scale/4+beat/42,rr=r*r;
  // Granulation flows across the face. Limb flares curl in different orbits.
  for(int j=-r;j<=r;j++){
    if(unsigned(y+j)>=H)continue;
    int drift=sine(j*9+time/5)+time/2;
    for(int i=-r;i<=r;i++){
      int d=i*i+j*j;
      if(d>rr || unsigned(x+i)>=W)continue;
      int swirl=sine(i*19+drift)+sine(j*23-i*17+time/3);
      int rim=d>rr-r*3?80:0;
      if(v==1 && d<rr/2)sbDot(x+i,y+j,16,9);
      else sbDot(x+i,y+j,14+(swirl+512)/22,105+rim+(swirl>>3));
    }
  }
  for(int k=0;k<3+2*v;k++){
    int px=0,py=0;
    for(int t=0;t<=128;t++){
      int a=8*t+k*310+time/(4+k);
      int radius=r+4+(sine(3*a+k*70-time/2)*(bend+force/2)>>11);
      int u=sine(a)*radius>>8,w=sine(a+256)*radius>>8;
      int xx=x+u,yy=y+w;
      if(v==0)yy=y+w/3+u/3;
      if(v==1)xx=x+u/3+w/3;
      if(t)ray(px,py,xx,yy,70+level/3,k&1);
      px=xx;py=yy;
    }
  }
}
void sbFjords(int v,int scale,int bend){
  int h=H/2+(cy-H/2)/4,x0=W/2+(cx-W/2)*3/4;
  sbHaze(h,55);
  sbSun(x0,h-23-scale/12,7+scale/10,v);
  for(int k=0;k<3;k++)for(int x=0;x<W;x++){
    int p=x*(6+v*2)+time*(1+k)/37+k*192;
    int relief=abs(x-x0)*(v==1?1:2)/7+(sine(p)>>5)+(sine(3*p)>>6);
    int ridge=limit(relief+scale/9-6*k,0,h);
    if(!ridge)continue;
    sbRect(x,h-ridge,1,ridge,40-15*k+(sine(p+246)>>5),5);
    sbDot(x,h-ridge,45+level/8,14);
  }
  sbWater(h,bend,x0);
}
void sbWeather(int v,int scale,int bend){
  int h=H*2/3+(cy-H/2)/5;
  sbHaze(h,60);
  sbSun(cx,h/2,7+scale/10,0);
  for(int x=0;x<W;x++){
    int p=x*9+time/12;
    int y=h-(sine(p)>>4)-(sine(p*3)>>6);
    sbRect(x,y,1,H-y,9,v==2?36:3);
    thread(x,y*16,v==2,55+level/4);
  }
  if(v==0){
    // Branches follow the stylus. New bolt, no whole-screen flash.
    int px=cx;
    for(int y=0;y<h;y+=6){
      int xx=cx+int(sbHash(y+time/360)&31)-16;
      ray(px,y,xx,y+6,63+beat/2,false);
      if(!(y%18))ray(px,y,xx+18,y+10,50,true);
      px=xx;
    }
  }
  int wind=(cx-W/2)/8+bend/12;
  for(int n=0;n<100+scale*2;n++){
    unsigned seed=sbHash(n+6021);
    int t=time/(v==0?6+(n&3):16+(n&15));
    int x=int((seed+unsigned(t*wind/16)+(v==2?unsigned(t*2):0))%unsigned(W));
    int y=int(((seed>>12)+t)%unsigned(H));
    if(v==1)sbRect(x+(sine(time/5+n*31)>>4),y,1+(n&1),1+(n&1),117+(n&63),30);
    else if(v==2)ray(x,y,x+9,y+(sine(x*8+time/3)>>6),45+force/5,true);
    else ray(x,y,x+wind/2,y+6+(n&3),60+(n&31),false);
  }
}
void sbGorge(int v,int scale,int bend){
  int h=H/2+(cy-H/2)/3;
  int across=W/2+(cx-W/2)/2;
  sbHaze(h,49);
  sbSun(across,h-14,10,v);
  // Stratified walls advance with perspective. Work one span per ledge.
  for(int j=0;j<H-h;j++){
    int d=j+4;
    int z=7100/d-time/4;
    int x0=across+(sine(z/10+time/9)*d*bend>>15);
    int half=4+((d*(scale+145))>>8);
    sbRect(0,h+j,W,1,12+((z>>3)&15),8);
    sbRect(x0-half,h+j,2*half,1,38+((z>>2)&31),26);
    sbDot(x0-half,h+j,107,level/3);
    sbDot(x0+half,h+j,107,level/3);
    for(int side=-1;side<=1;side+=2){
      int u=x0+side*(half+4);
      int height=limit(d*(v==2?3:4)/2+(sine(z/7+side*83)*d>>9),3,H);
      int top=h+j-height;
      int length=limit(d/4+3,1,17);
      int edge=side<0?u-length:u;
      sbRect(edge,top,length,height,23+((z>>5)&31),6+v*11);
      sbRect(edge,top,length,1,69,44);
      for(int k=top+3;k<h+j;k+=v==2?4:9)
        sbRect(edge,k,length,1,6,38+((z>>4)&31));
      if(((z>>6)&3)==0){
        int power=95+beat/3+level/5;
        sbRect(u,top+2,2,v==1?height/2:3,28,power);
      }
    }
  }
}
void sbNebula(int v,int scale,int bend){
  int plane=H*2/3+(cy-H/2)/4;
  int ceiling=v==2?plane:H;
  // Overlapping elliptic gas pockets. Only the disk bounding boxes need work.
  for(int k=0;k<17;k++){
    int p=time/(10+k)+k*397;
    int x=cx/3+W/3+(sine(p)*W>>9);
    int y=plane-10+(sine(p*3+time/9)*bend>>10);
    if(v==1)y=cy/2+H/4+(sine(2*p+time/7)*H>>10);
    int w=5+scale/5+(k%7),height=v==0?w*3:w;
    int sx=4096/(w*w),sy=4096/(height*height);
    if(!sy)sy=1;
    for(int j=limit(y-height,0,ceiling);j<y+height && j<ceiling;j++){
      int power=4096-(j-y)*(j-y)*sy;
      for(int i=limit(x-w,0,W);i<=x+w && i<W;i++){
        int glow=power-(i-x)*(i-x)*sx;
        if(glow<=0)continue;
        int value=(glow*(56+level/8+(k&3)*5))>>12;
        add(k%3?light[j][i].a:light[j][i].b,value);
      }
    }
  }
  sbSun(cx,limit(cy,10,plane-6),5+beat/43,v);
  if(v==2)sbWater(plane,bend,cx);
}
void sbDunes(int v,int scale,int bend){
  int floor=H/3+(cy-H/2)/4;
  sbHaze(floor,40);
  sbSun(W/2+(cx-W/2)*2/3,limit(floor-6,13,H),11+scale/9,v==1?2:0);
  // Overlapping slopes cut in alternating colours. Near ridges move faster.
  for(int k=0;k<9;k++)for(int x=0;x<W;x++){
    int p=x*(3+v*2)+k*209+time*(2+k)/51+(cx-W/2)*(k+1);
    int curve=(sine(p)*(32+scale)>>11)+(sine(2*p+k*21)*bend>>12);
    if(v==2)curve+=sine(7*p+time/5)>>6;
    int y=floor+k*(H-floor)/9+curve;
    int rise=28+(sine(p+256)>>4);
    int col=limit(70-7*k+rise,6,115);
    sbRect(x,y,1,40,k&1?col:15,k&1?6:col);
    thread(x,y*16,k&1,54+level/4+beat/7);
    if(v!=1)sbDot(x,y+4+(rise>>3),8,26);
  }
}
void sbRelics(int v,int scale,int bend){
  int horizon=H/2+(cy-H/2)/2;
  int center=W/2+(cx-W/2)*2/3;
  sbHaze(horizon,46);
  for(int i=-6;i<=6;i++)ray(center,horizon,W/2+i*23,H,31,false);
  // Draw the farthest gate first. Projected blocks are clipped by sbRect.
  for(int k=0;k<8;k++){
    int z=(k*256+(time/4&255));
    int r=4+(z*z*(30+scale)/100>>15);
    int x=center+((W/2-center)*r>>7)+(sine(time/6-k*72)*bend*r>>17);
    int y=horizon+((H/2-horizon)*r>>7);
    int size=1+r/5;
    int a=43+z/24;
    if(v==2){
      for(int t=0;t<36;t++){
        int p=t*1024/36+time/9;
        int xx=x+(sine(p)*r>>8),yy=y+(sine(p+256)*r>>8);
        int w=limit(size/2,1,8);
        sbRect(xx-w/2,yy-w/2,w,w,a,(t%3)?4:105+beat/4);
      }
    }else{
      for(int side=-1;side<=1;side+=2){
        int xx=x+side*r;
        sbRect(xx-size/2,y-r,size,2*r,a/2,15);
        sbRect(xx,y-r,1,2*r,a,7);
        sbRect(xx-size/2,y+r/2,size,size,33,103+level/3);
        if(v==1)sbRect(xx-size/2,y-r-size*2,size,size*2,a,25);
      }
      sbRect(x-r,y-r,2*r,size,a,0);
      if(v==0)for(int i=-r;i<=r;i++){
        int yy=y-r+(i*i)/(3*r);
        sbRect(x+i,yy,1,size,a,20);
        sbDot(x+i,yy+size,10,89+beat/3);
      }
      if(v==1)sbRect(x-r,y+r,2*r,size,a,10);
    }
  }
}
void sbCave(int v,int scale,int bend){
  int h=H/2+(cy-H/2)/3;
  sbHaze(h,44);
  for(int side=-1;side<=1;side+=2){
    int off=side<0?0:H;
    for(int layer=0;layer<3;layer++){
      int span=5+layer*2+scale/13;
      int t=time*(1+layer)/42+cx*layer/2;
      for(int x=-(t%span);x<W;x+=span){
        unsigned n=sbHash((x+t)/span+81*layer+side*19);
        int distance=abs(h-off);
        int tip=off-side*limit(distance*(60-12*layer+int(n%36))/100,3,distance);
        int stride=1+int(n&3);
        for(int i=0;i<span;i++){
          int angle=(abs(2*i-span)*bend)>>6;
          int end=tip+side*angle;
          sbRect(x+i,side<0?0:end,1,side<0?end:H-end,
            45-15*layer+(i*stride%10),4+v*3);
          if((i+1)%span==0 || v==1)sbDot(x+i,end,51,85+level/5);
        }
        sbRect(x+span/3,side<0?0:tip,1,abs(tip-off),22,44+beat/9);
        if(v==2 || (n&1)){
          int u=x+span/2;
          sbRect(u-1,tip-1,3,3,26,134+beat/4);
          if(v==2)ray(u,tip,u,tip-side*7,102,true);
        }
      }
    }
  }
}
void sbLife(int v,int scale,int bend){
  int count=v==2?5:8;
  for(int i=count-1;i>=0;i--){
    int p=time/(6+i)+i*211;
    int x=i?W/2+(sine(p)*W>>9):W/4+cx/2;
    int y=i?H/2+(sine(2*p+i*217)*H>>9):H/4+cy/2;
    int r=i?5+(scale+i*9)/25:9+scale/6+beat/43;
    if(v==1){
      // Crossed helix with rung spacing linked to the audio meter.
      int len=r*4;
      for(int k=-len;k<=len;k++){
        int t=k*(5+bend/4)+p*3;
        int w=sine(t)*r>>8;
        sbDot(x-w,y+k,147,9);
        sbDot(x+w,y+k,0,169);
        if(!(k&7))ray(x-w,y+k,x+w,y+k,49+level/6,i&1);
      }
    }else{
      int span=v==2?r*2:r;
      for(int j=-span;j<=span;j++){
        int lift=v==2?(sine(p*2+abs(j)*8)*abs(j)>>9):(j*j/r-r);
        int top=y+lift;
        int depth=v==2?1+(span-abs(j))/3:1+r-j*j/r;
        sbRect(x+j,top,1,depth,66,25);
        thread(x+j,top*16,i&1,81+level/4);
        int n=v==2?r*4:2*r;
        if((v==2 && j==0) || (v==0 && !(j%4)))for(int k=0;k<n;k++){
          int swish=(sine(k*11-p*4+j*9)*(bend+force/4)*k)>>17;
          sbDot(x+j+swish,top+depth+k,24,126-k*94/n);
        }
      }
    }
  }
}
void sbClouds(int v,int scale,int bend){
  int h=H/2+(cy-H/2)/2;
  sbHaze(h,H/3);
  sbSun(cx,h-11,10+scale/10,1);
  for(int k=0;k<4;k++){
    int y=h+H/6-(3-k)*H/8;
    int drift=time*(1+k)/45+cx/2;
    int span=10+scale/3;
    for(int x=-(drift%span);x<W+span;x+=span){
      int center=y+(sine((x+drift)*13+k*220)*bend>>11);
      int width=span*3/4;
      for(int i=-width;i<=width;i++){
        int u=x+i;
        if(unsigned(u)>=W)continue;
        int depth=(width*width-i*i)/(width*2);
        int low=center+depth/2;
        sbRect(u,center-depth,1,low-center+depth,56-k*9,18+v*8);
        sbDot(u,center-depth,71,49+level/3);
        if(v==1 && !((u+drift)%13))
          ray(u,low,u-3,low+depth+beat/10,77,false);
      }
    }
  }
  for(int i=0;i<4;i++){
    int p=time/(15+i*2)+i*271;
    int x=W/2+(sine(p)*W>>9),y=h+(sine(p*2+i*167)*H>>10);
    int width=7+scale/8;
    for(int dx=-width;dx<=width;dx++){
      int high=width-abs(dx);
      int deep=high/2+int(sbHash(unsigned(dx+width)>>1)&7);
      sbRect(x+dx,y,1,deep,17,3);
      sbDot(x+dx,y,72,116);
    }
    int tower=4+(i*3);
    sbRect(x-1,y-tower,3,tower,94,21);
    sbDot(x,y-tower-1,5,170+beat/5);
  }
}
void sbVoyager(int v,int scale,int bend){
  int h=H/3+(cy-H/2)/4;
  int cam=W/2+(cx-W/2)/2;
  sbHaze(h,H/4);
  sbSun(cam,h-7,11+scale/16,v);
  // Nine rows of projected columns. Each row grows as it approaches.
  for(int k=0;k<9;k++){
    int z=k*256+((time/7)&255);
    int y=h+((z*z*(H-h))>>22);
    int mid=cam+(sine(time/11+z/6)*bend*k>>12);
    int step=3+z/110;
    int row=k-time/(7*256);
    for(int i=-12;i<=12;i++){
      int x=mid+i*step;
      if(x>=W || x+step<0)continue;
      unsigned n=sbHash(row*31+i);
      int ht=abs(i)<=1?0:step*(int(n&3)+1)*scale/70;
      if(v==1 && abs(i)==2)ht=step*4;
      if(v==0)ht=step*(abs(i)/2+int((n>>4)&1))/2;
      int top=y-ht;
      sbRect(x,top,step,ht+step,24+int(n&15),9);
      sbRect(x,top,step/3,ht+step,8,13);
      sbRect(x,top,step,step/3,53,16+int(n&31));
      sbRect(x,top,step,1,62,44+level/6);
      if(v==2 && ht>0){
        ray(x,top,x+step/2,top-step,107,true);
        ray(x+step/2,top-step,x+step,top,130,true);
      }
      if(i==0)sbRect(x,top,step/2,step/3,20,79+beat/3);
    }
  }
}
void skyBank(int id,int variant,int scale,int bend){
  switch(id){
    case 25:sbSkyline(variant,scale,bend);break;
    case 26:sbFlare(variant,scale,bend);break;
    case 27:sbFjords(variant,scale,bend);break;
    case 28:sbWeather(variant,scale,bend);break;
    case 29:sbGorge(variant,scale,bend);break;
    case 30:sbNebula(variant,scale,bend);break;
    case 31:sbDunes(variant,scale,bend);break;
    case 32:sbRelics(variant,scale,bend);break;
    case 33:sbCave(variant,scale,bend);break;
    case 34:sbLife(variant,scale,bend);break;
    case 35:sbClouds(variant,scale,bend);break;
    case 36:sbVoyager(variant,scale,bend);break;
  }
}
