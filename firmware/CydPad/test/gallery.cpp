// Native proof sheet for the library. Build like preview.cpp, then run
// "node scripts/cydGallery.ts path/to/gallery.exe" from the repo root.
#include <cstdio>
#include <cassert>
#define PROGMEM
#include "../src/fields.hpp"

int main(int argc,char** argv){
  if(argc!=3)return 2;
  FILE *in=fopen(argv[1],"rb"),*out=fopen(argv[2],"wb");
  if(!in || !out)return 1;
  static pad::Fields fields;
  int id,v,speed,scale,bend;
  while(fscanf(in,"%d%d%d%d%d",&id,&v,&speed,&scale,&bend)==5){
    pad::Scene scene;
    scene.a.id=id;scene.a.variant=v;scene.a.speed=speed;
    scene.a.scale=scale;scene.a.bend=bend;
    pad::Look look;
    look.custom=true;
    for(auto& c:look.colors){unsigned value; if(fscanf(in,"%x",&value)!=1)return 3;c=value;}
    // Use standalone time for each thumbnail, like an individual board boot.
    fields=pad::Fields();
    fields.paint(2817,1,181,109,83,122,59,true,look,scene);
    uint16_t line[320];
    for(int y=0;y<240;y++){
      fields.row(line,y);
      fwrite(line,sizeof line,1,out);
    }
  }
  return fclose(in) || fclose(out);
}
