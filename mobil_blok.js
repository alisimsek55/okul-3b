
const ortak = `#version 300 es
precision highp float;
precision highp int;
uniform highp sampler2D uSrc;
uniform ivec2 uTexSize;
uniform int uOpaque, uBlockYOffset;
out uvec4 oBlock;
vec4 px[16];
void oku(){
  ivec2 b = (ivec2(gl_FragCoord.xy)+ivec2(0,uBlockYOffset))*4;
  for(int i=0;i<16;i++){
    px[i]=round(texelFetch(uSrc,min(uTexSize-1,b+ivec2(i&3,i>>2)),0)*255.);
    if(uOpaque!=0) px[i].a=255.;
  }
}
`


export const astc = ortak + `
void main(){
  oku();
  vec4 mean=vec4(0), lo=vec4(255), hi=vec4(0);
  for(int i=0;i<16;i++){mean+=px[i];lo=min(lo,px[i]);hi=max(hi,px[i]);}
  mean/=16.;
  vec4 axis=hi-lo;
  for(int j=0;j<3;j++){
    vec4 v=vec4(0);
    for(int i=0;i<16;i++){vec4 d=px[i]-mean;v+=d*dot(d,axis);}
    if(dot(v,v)>0.) axis=normalize(v);
  }
  float l=0.,h=0.;
  for(int i=0;i<16;i++){float t=dot(px[i]-mean,axis);l=min(t,l);h=max(t,h);}
  vec4 a=round(clamp(mean+l*axis,0.,255.)), b=round(clamp(mean+h*axis,0.,255.));
  if(dot(a.rgb-b.rgb,vec3(1))>0.){vec4 tmp=a;a=b;b=tmp;}
  bool rgb=lo.a==255.;
  uvec4 u=uvec4(a),v=uvec4(b);
  uvec4 packedBits=uvec4((rgb?0x10053u:0x18042u)|(u.r<<17)|(v.r<<25),
    (v.r>>7)|(u.g<<1)|(v.g<<9)|(u.b<<17)|(v.b<<25),v.b>>7,0u);
  if(!rgb) packedBits.z|=(u.a<<1)|(v.a<<9);
  vec4 dir=(b-a)/max(1.,dot(b-a,b-a));
  int n=rgb?3:2;
  for(int i=0;i<16;i++){
    uint q=uint(round(clamp(dot(px[i]-a,dir),0.,1.)*(rgb?7.:3.)));
    for(int j=0;j<n;j++){
      int bit=127-i*n-j;
      packedBits[bit>>5]|=((q>>j)&1u)<<(bit&31);
    }
  }
  oBlock=packedBits;
}`


export const etc2 = ortak + `
const vec2 tbl[8]=vec2[8](vec2(2,8),vec2(5,17),vec2(9,29),vec2(13,42),
 vec2(18,60),vec2(24,80),vec2(33,106),vec2(47,183));
uint swapBytes(uint v){return (v<<24)|((v&65280u)<<8)|((v>>8)&65280u)|(v>>24);}
void main(){
  oku();
  float lo=255.,hi=0.;
  for(int i=0;i<16;i++){lo=min(lo,px[i].a);hi=max(hi,px[i].a);}
  float mult=ceil((hi-lo)/29.);
  float base=round((hi+lo+mult)*.5);
  uint first=(uint(base)<<24)|(uint(mult)<<20), second=0u;
  if(mult>0.){
    for(int i=0;i<16;i++){
      float x=(px[(i%4)*4+i/4].a-base)/mult;
      float m=abs(x+.5);
      uint s=(x>=0.?4u:0u)+(m<4.?0u:m<7.?1u:m<11.5?2u:3u);
      first=(first<<3)|(second>>29);second=(second<<3)|s;
    }

    first|=(uint(base)<<24)|(uint(mult)<<20);
  }
  oBlock.xy=uvec2(swapBytes(first),swapBytes(second));
  float best=1e30;
  for(int f=0;f<2;f++){
    uint head=uint(f),mask=0u;
    float err=0.;
    vec3 ort[2];
    for(int h=0;h<2;h++){
      vec3 c=vec3(0.);
      for(int i=0;i<8;i++)c+=px[f==1?8*h+i:2*h+(i&1)+4*(i>>1)].rgb;
      ort[h]=c/8.;
    }
    ivec3 k0=ivec3(round(ort[0]*31./255.)),k1=ivec3(round(ort[1]*31./255.)),fark=k1-k0;
    bool farkli=all(greaterThanEqual(fark,ivec3(-4)))&&all(lessThanEqual(fark,ivec3(3)));
    if(farkli){
      uvec3 r=uvec3(k0),q=uvec3(fark)&7u;
      head|=2u|(r.r<<27)|(q.r<<24)|(r.g<<19)|(q.g<<16)|(r.b<<11)|(q.b<<8);
    }
    for(int halfId=0;halfId<2;halfId++){
      vec3 c;
      if(farkli){ivec3 k=halfId==0?k0:k1;c=vec3((k<<3)|(k>>2));}
      else{
        c=round(ort[halfId]/17.);
        head|=((uint(c.r)<<28)|(uint(c.g)<<20)|(uint(c.b)<<12))>>(halfId*4);
        c*=17.;
      }
      float win=1e30;uint tab=0u,sel=0u;
      for(int t=0;t<8;t++){
        float e=0.;uint bits=0u;
        for(int i=0;i<8;i++){
          int p=f==1?8*halfId+i:2*halfId+(i&1)+4*(i>>1);
          vec3 d=px[p].rgb-c;
          float l=dot(d,vec3(1./3.));
          bool large=abs(l)>(tbl[t].x+tbl[t].y)*.5;
          float delta=(l<0.?-1.:1.)*(large?tbl[t].y:tbl[t].x);
          vec3 r=px[p].rgb-clamp(c+delta,0.,255.);
          e+=dot(r,r);
          bits|=((large?1u:0u)|(l<0.?65536u:0u))<<((p%4)*4+p/4);
        }
        if(e<win){win=e;tab=uint(t);sel=bits;}
      }
      err+=win;mask|=sel;head|=tab<<(5-halfId*3);
    }
    if(err<best){best=err;oBlock.zw=uvec2(swapBytes(head),swapBytes(mask));}
  }

  vec3 m=vec3(0.),sx=vec3(0.),sy=vec3(0.);
  for(int i=0;i<16;i++){vec3 c=px[i].rgb;m+=c;sx+=(float(i&3)-1.5)*c;sy+=(float(i>>2)-1.5)*c;}
  m/=16.;sx/=20.;sy/=20.;
  vec3 kat=vec3(63,127,63)/255.,o0=m-1.5*(sx+sy);
  uvec3 O=uvec3(round(clamp(o0,0.,255.)*kat)),H=uvec3(round(clamp(o0+4.*sx,0.,255.)*kat)),V=uvec3(round(clamp(o0+4.*sy,0.,255.)*kat));
  uvec3 sol=uvec3(2,1,2),sag=uvec3(4,6,4);
  ivec3 eo=ivec3((O<<sol)|(O>>sag)),eh=ivec3((H<<sol)|(H>>sag)),ev=ivec3((V<<sol)|(V>>sag));
  float err=0.;
  for(int i=0;i<16;i++){
    vec3 d=px[i].rgb-vec3(clamp(((i&3)*(eh-eo)+(i>>2)*(ev-eo)+4*eo+2)>>2,0,255));
    err+=dot(d,d);
  }
  if(err<best){

    uint head=2u|(O.r<<25)|((O.g>>6)<<24)|((O.g&63u)<<17)|((O.b>>5)<<16)|((O.b>>3&3u)<<11)|((O.b&7u)<<7)|((H.r>>1)<<2)|(H.r&1u);
    head|=(head>>26&1u)<<31;
    head|=(head>>18&1u)<<23;
    head|=(O.b>>3&3u)+(O.b>>1&3u)>3u?0xE000u:0x400u;
    uint alt=(H.g<<25)|(H.b<<19)|(V.r<<13)|(V.g<<6)|V.b;
    oBlock.zw=uvec2(swapBytes(head),swapBytes(alt));
  }
}`

export function mobilBicim(gl) {
  const a = gl.getExtension('WEBGL_compressed_texture_astc')
  if (a) return { ad: 'astc', frag: astc, srgb: a.COMPRESSED_SRGB8_ALPHA8_ASTC_4x4_KHR, rgba: a.COMPRESSED_RGBA_ASTC_4x4_KHR,
    pcSrgb: pc.PIXELFORMAT_ASTC_4x4_SRGB, pcRgba: pc.PIXELFORMAT_ASTC_4x4 }
  const e = gl.getExtension('WEBGL_compressed_texture_etc')
  if (e) return { ad: 'etc2', frag: etc2, srgb: e.COMPRESSED_SRGB8_ALPHA8_ETC2_EAC, rgba: e.COMPRESSED_RGBA8_ETC2_EAC,
    pcSrgb: pc.PIXELFORMAT_ETC2_SRGBA, pcRgba: pc.PIXELFORMAT_ETC2_RGBA }
}