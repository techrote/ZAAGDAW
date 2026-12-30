// CYD-VISI0NS Prism motifs redrawn as compact, reactive vector instruments.
// All points are in light-field space. The bank has no persistent simulation
// state, so changing slots cannot leak a previous effect into the new one.
struct PBPoint { int x,y; };

PBPoint pbPolar(PBPoint centre,int phase,int radius){
  return {centre.x+(sine(phase+256)*radius>>8),centre.y+(sine(phase)*radius>>8)};
}

void pbLine(PBPoint a,PBPoint b,int lightness,bool warm){
  ray(a.x,a.y,b.x,b.y,lightness,warm);
}

void pbSpark(PBPoint p,int intensity,bool warm){
  if(p.x<1 || p.y<1 || p.x>=W-1 || p.y>=H-1)return;
  auto ink=[&](Light& l,int k){add(warm?l.b:l.a,k);};
  ink(light[p.y][p.x],intensity);
  ink(light[p.y][p.x-1],intensity/3);
  ink(light[p.y][p.x+1],intensity/3);
  ink(light[p.y-1][p.x],intensity/3);
  ink(light[p.y+1][p.x],intensity/3);
}

void prismBank(int id,int variant,int scale,int bend){
  // A small centre bias keeps a motif visible even at a corner. The
  // horizontal and vertical position also steer its internal geometry.
  const PBPoint hub={(W+2*cx)/4,(H+2*cy)/4};
  const int dx=cx-W/2, dy=cy-H/2;
  const int radius=21+scale*3/8+level/40+beat/32;
  const int gain=98+level/6+force/7;
  const int spin=time/9;
  switch(id){
    case 13:{ // Chromatic Gate: mirrored stained-glass shutters.
      const int n=6+variant*3;
      const int opening=radius*(120+dy+sine(time/5)/4)/380;
      const int lean=sine(time/6+dx*3)*bend/340+dx;
      for(int j=0;j<n;j++){
        const int a=spin+j*1024/n;
        PBPoint eye=pbPolar(hub,a+lean,opening+2);
        PBPoint left=pbPolar(hub,a-512/n,radius*2/3);
        PBPoint right=pbPolar(hub,a+512/n,radius*2/3);
        PBPoint tip=pbPolar(hub,a-lean/2,radius);
        pbLine(eye,left,gain,false);
        pbLine(eye,right,gain,true);
        pbLine(left,tip,gain,true);
        pbLine(right,tip,gain,false);
        pbSpark(tip,160+beat/4,j&1);
        if(variant!=1)pbLine(left,right,64,variant!=0);
        if(variant==2)pbLine(eye,tip,51,j&1);
      }
      break;
    }
    case 14:{ // Jellyfield: a pulsing bell and independently phased tentacles.
      const int spread=radius*(198+sine(time/4)/6+beat/6)/256;
      const int waterline=H/5+cy/3;
      const int arms=9+variant*3;
      for(int ring=0;ring<4;ring++){
        PBPoint prev{};
        for(int i=0;i<=40;i++){
          int u=i*512/40;
          PBPoint p={hub.x+sine(u+256)*(spread-ring*2)/256,
                     waterline-sine(u)*(spread*(5-ring))/2048+sine(4*u+spin)/60};
          if(i)pbLine(prev,p,ring?67:gain,ring&1);
          prev=p;
        }
      }
      for(int j=0;j<arms;j++){
        int origin=(2*j-arms+1)*spread/arms;
        PBPoint prev={hub.x+origin,waterline};
        for(int i=1;i<=18;i++){
          int u=i*(38+variant*21)+j*54-time/4;
          int drift=sine(u)*(bend+force/3)/160+dx/2;
          PBPoint p={hub.x+origin+(i*drift>>5),
                     waterline+i*(radius+18+sine(119*j+spin)/15)/18};
          pbLine(prev,p,variant==1?gain:gain-i*3,j%3==1);
          if(i==18 || (variant==2 && !(i%5)))pbSpark(p,170+beat/4,true);
          prev=p;
        }
      }
      break;
    }
    case 15:{ // Quantum Causeway: a slatted sun above a bending perspective road.
      const int horizon=H/4+cy/3;
      const int sun=radius*2/3;
      for(int i=0;i<=32;i++){
        const int w=sine(i*16)*sun/256;
        const int y=horizon-(sine(i*16+256)+256)*sun/256;
        if(variant!=1 || i<6 || i>26){
          ray(hub.x-w,y,hub.x+w,y,95+beat/6,true);
        }else{
          ray(hub.x-w,y,hub.x-w+3,y,gain,true);
          ray(hub.x+w-3,y,hub.x+w,y,gain,true);
        }
      }
      PBPoint prev[9]={};
      for(int i=0;i<=13;i++){
        int z=i*256+((time/3)&255);
        int d=(z*z)>>16;
        int y=horizon+d*(H-horizon)/170;
        int x=hub.x-d*dx/170+sine(z/5-spin)*bend*d/128000;
        int size=2+d*(radius+16)/80;
        for(int j=0;j<=8;j++){
          PBPoint p={x+(j-4)*size/4,y};
          if(i && (variant!=2 || (i+j)%3))pbLine(prev[j],p,(j==3 || j==5)?gain:68,j==3 || j==5);
          prev[j]=p;
        }
        if(variant==2){
          pbLine(prev[0],prev[3],93,false);pbLine(prev[5],prev[8],93,true);
        }else pbLine(prev[0],prev[8],gain/2+beat/12,false);
        if((i&1) || variant==1){
          for(int j=2;j<=6;j+=4){
            PBPoint tip={prev[j].x,y-d/3};
            pbLine(prev[j],tip,gain,false);pbSpark(tip,200,true);
          }
        }
      }
      break;
    }
    case 16:{ // Moebius Ribbon: rotate a strip through one, three or six half twists.
      const int twists=variant==0?1:(variant==1?3:6);
      const int width=6+bend/8+force/40;
      PBPoint prev[3]={};
      for(int i=0;i<=96;i++){
        int u=i*1024/96;
        int a=u+spin;
        int twist=u*twists/2+time/4+dx*3;
        PBPoint edge{};
        for(int j=-1;j<=1;j++){
          int rad=radius*3/4+j*sine(twist+256)*width/256;
          PBPoint p={hub.x+sine(a+256)*rad/256,
                     hub.y+sine(a)*rad*(156+dy)/65536+j*sine(twist)*width/256};
          if(i)pbLine(prev[j+1],p,j?gain:73,j<0);
          if(j<0)edge=p;
          if(j>0 && !(i%3))pbLine(edge,p,67,(i%6)==0);
          prev[j+1]=p;
        }
      }
      break;
    }
    case 17:{ // Hypercube: nested projected cubes with a rotating fourth coordinate.
      const int copies=variant==2?3:1;
      for(int k=0;k<copies;k++){
        PBPoint nodes[16];
        const int a=spin+k*177+dx*3,b=spin/2+dy*2;
        const int c=time/6+k*105+bend*3;
        const int r=radius*(copies==1?6:4)/10;
        for(int j=0;j<16;j++){
          int x=(j&1)?r:-r,y=(j&2)?r:-r,z=(j&4)?r:-r,w=(j&8)?r:-r;
          int u=(x*sine(a+256)-z*sine(a))>>8;
          int depth=(x*sine(a)+z*sine(a+256))>>8;
          int v=(y*sine(b+256)-depth*sine(b))>>8;
          int q=(u*sine(c)+w*sine(c+256))>>8;
          int factor=194+(q*(60+bend)>>7);
          nodes[j]={hub.x+(k-(copies/2))*W/4+(((u*sine(c+256)-w*sine(c))>>8)*factor>>8),
                    hub.y+(v*factor>>8)};
          for(int mask=1;mask<=8;mask*=2)if(j&mask)
            pbLine(nodes[j^mask],nodes[j],mask==8?86:gain,j&8);
          if(variant==1 || !(j&4))pbSpark(nodes[j],152+beat/4,j&2);
        }
      }
      break;
    }
    case 18:{ // Lissajous Bloom: paired frequency ratios and a fan of ghost curves.
      int xFreq=variant+2,yFreq=variant==0?3:(variant==1?5:7);
      for(int layer=-2;layer<=2;layer++){
        PBPoint prev{};
        for(int j=0;j<=144;j++){
          int phase=j*1024/144;
          int x=sine(xFreq*phase+spin+dx*4+layer*(4+bend/3));
          int y=sine(yFreq*phase+dy*5+layer*7);
          PBPoint p={hub.x+x*radius/256,hub.y+y*radius/300};
          if(j)pbLine(prev,p,layer?49:gain,layer<0);
          if(!layer && j==(time/13)%144)pbSpark(p,255,true);
          prev=p;
        }
      }
      break;
    }
    case 19:{ // Spiral Stairway: near and far rails joined by receding treads.
      int arms=variant==0?1:(variant==1?2:5);
      const int n=84/arms;
      for(int j=0;j<arms;j++){
        PBPoint outer{},inner{};
        for(int i=0;i<=n;i++){
          int u=(i*256+((time/4)&255))/n;
          int r=3+u*u*(radius+30)/65536;
          int a=j*1024/arms+spin+u*(3+variant)+dx*u/120;
          PBPoint o=pbPolar(hub,a,r);
          PBPoint p=pbPolar(hub,a+dy+bend,r*(110+bend)/256);
          if(i){
            pbLine(outer,o,gain,false);pbLine(inner,p,gain,true);
            if(!(i%2) || variant==2)pbLine(p,o,72+beat/5,j&1);
          }
          outer=o;inner=p;
        }
      }
      break;
    }
    case 20:{ // Orbital Foundry: independently inclined rings and bright satellites.
      int count=3+variant*2;
      for(int j=0;j<count;j++){
        int a=j*512/count+spin/2+dx*2;
        int tilt=sine(time/7+j*141+dy*3)*(52+bend)/256;
        int r=radius-j*2;
        int offset=variant==1?((j&1)?-14:14):0;
        PBPoint prev{};
        for(int i=0;i<=68;i++){
          int u=i*1024/68+time/(2+j)+j*57;
          int x=sine(u+256)*r/256,y=sine(u)*r*tilt/65536;
          PBPoint p={hub.x+offset+(x*sine(a+256)-y*sine(a))/256,
                     hub.y+(x*sine(a)+y*sine(a+256))/256};
          if(i)pbLine(prev,p,67+(sine(u)+256)/9,j&1);
          if(i<6)pbSpark(p,241-i*30,!(j&1));
          prev=p;
        }
      }
      break;
    }
    case 21:{ // Phyllotaxis: near-golden divergence, changing tip length and winding.
      int n=180+scale*2;
      int phase=spin/2;
      int r=1;
      for(int i=0;i<n;i++){
        // Integer sqrt of a uniformly increasing disc area, incrementally.
        int area=i*radius*radius/n;
        while(r*r<area)++r;
        phase+=391;
        int a=phase+(sine(i*3+spin)*bend>>9)+(dx*r>>5);
        int length=2+((sine(phase*3+spin)+256)*bend>>13)+force/80;
        PBPoint p=pbPolar(hub,a,r);
        if(variant==1 && i>n/3)pbLine(p,pbPolar(hub,a+dy,r+length),gain,true);
        if(variant==2 && i>21)pbLine(p,pbPolar(hub,a-19,r-3),gain/2,false);
        pbSpark(p,112+(sine(a*5+time/4+dy*4)+256)/6+beat/7,(i+int(r/5))%3==0);
      }
      break;
    }
    case 22:{ // Gravity Well: wire terrain, with a local touch-driven displacement.
      PBPoint above[33]={};
      for(int j=0;j<=21;j++){
        int v=(j*256+((time/4)&255))*H/(22*256);
        PBPoint prev{};
        for(int i=0;i<=32;i++){
          int x=i*W/32;
          int d=x-cx,e=v-cy;
          int pull=limit(256-((d*d+e*e)*220/(radius*radius)),0,256);
          int ripple=sine(11*x+j*42+spin)*(bend+18)>>11;
          int offset=variant==0?(-pull*(26+beat/17)>>8)
                     :variant==1?(pull*(32+beat/12)>>8)
                     :(sine(d*11+spin)*pull>>11);
          PBPoint p={x+((pull*dx)>>10),v+ripple+offset};
          if(i)pbLine(prev,p,65+pull/4,j%4==0);
          if(j && !(i&1))pbLine(above[i],p,32+pull/4,true);
          prev=p;above[i]=p;
        }
      }
      break;
    }
    case 23:{ // Knotted Infinity: a torus knot with depth-lit satellite strands.
      int turns=3+variant*2;
      for(int layer=0;layer<3;layer++){
        PBPoint prev{};
        for(int i=0;i<=160;i++){
          int u=i*1024/160;
          int a=2*u-spin;
          int b=turns*u+time/6+dx*2+layer*(19+bend);
          int width=radius*(45+bend)/360;
          int r=radius*2/3+sine(b+256)*width/256;
          int depth=sine(b)*width/256;
          PBPoint p={hub.x+sine(a+256)*r/256,
                     hub.y+sine(a)*r*(185+dy)/65536+depth};
          if(i)pbLine(prev,p,74+(sine(b)+256)/7,layer==1);
          prev=p;
        }
      }
      break;
    }
    case 24:{ // Astral Articulator: epicycles with a decaying, analytic pen trail.
      const int arms=variant==0?1:(variant==1?2:4);
      for(int arm=0;arm<arms;arm++){
        PBPoint prev{};
        int count=196/arms;
        for(int j=0;j<=count;j++){
          int t=time/3-j*(4+variant);
          PBPoint p=hub;
          for(int k=0;k<4;k++){
            int freq=(k&1)?-(2*k+variant+1):k*2+1;
            int a=arm*1024/arms+t*freq+dx*k+dy*(3-k);
            int r=k?radius*(42+bend)/(172*k):radius/2;
            PBPoint q=pbPolar(p,a,r);
            if(!j){pbLine(p,q,gain,k&1);pbSpark(q,245,k&1);}
            p=q;
          }
          if(j)pbLine(prev,p,35+(count-j)*150/count,arm%2 || j>count/3);
          prev=p;
        }
      }
      break;
    }
  }
}
