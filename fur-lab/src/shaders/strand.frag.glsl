#version 300 es
precision highp float;
precision highp int;
precision highp sampler2D;
in vec3 tangent;in vec3 pos;in float t;in float lateral;
flat in int id;flat in float varyTone;
uniform vec3 eye,key,lr,lu,lightRGB;
uniform sampler2D pigmentTex, depthMap;
uniform float power,fill,rim,variation,shine,rough,trans,exposure,shadow;
out vec4 outColor;
float visibility(){
 vec2 uv=vec2(dot(pos,lr),dot(pos,lu))/2.+.5;
 float z=.5-.285*dot(pos,key);
 float s=0.;
 for(int i=0;i<5;i++){
  float a=float(i)*2.39996;vec2 p=uv+vec2(cos(a),sin(a))*(float(i)*.00072);
  float d=texture(depthMap,p).r;
  s+=exp(-max(0.,z-d-.00089)*128.);
 }
 return s*.2;
}
void main(){
 int k=id%64;int j=int(clamp(t,0.,1.)*31.+.5);
 vec3 dye=texelFetch(pigmentTex,ivec2(k*32+j,id/64),0).rgb;
 vec3 T=normalize(tangent);
 float tl=clamp(dot(T,key),-1.,1.);
 float tv=clamp(dot(T,eye),-1.,1.);
 float dif=sqrt(max(0.,1.-tl*tl));
 float vh=dot(eye,key);
 float cs=clamp(dot(T,normalize(key+eye+vec3(.00001))),-1.,1.);
 float glint=exp(-pow(abs(cs+.080),2.)*mix(145.,12.,rough));
 float broad=exp(-pow(abs(cs-.135),2.)*mix(40.,5.,rough));
 float back=pow(max(0.,-vh),2.)*(.25+.75*dif);
 float vis=mix(1.,visibility(),shadow);
 float ao=.24+.76*sqrt(max(.0,t));
 float fres=pow(max(0.,1.-abs(tv)),3.);
 vec3 albedo=pow(dye,vec3(2.2))*max(.04,1.+varyTone*variation*1.9);
 vec3 direct=lightRGB*power*(.2+.8*vis)*(.16+.84*dif)*(.46+.62*key.y);
 vec3 bounce=vec3(.92,.97,1.)*fill*(.52+.48*t);
 vec3 r=normalize(vec3(-eye.x,.48,-eye.z));
 float rt=dot(T,r);
 float edge=rim*(.10+.38*fres)*sqrt(max(0.,1.-rt*rt))*t*t;
 vec3 f=ao*(albedo*(direct+bounce+edge)+sqrt(albedo)*lightRGB*(back*trans*power*(.16+.84*vis)));
 f+=shine*(.04+vis*.96)*power*lightRGB*(vec3(.18)*glint+sqrt(albedo)*.18*broad)*(.35+.65*t);
 f+=vec3(.74,.86,1.)*shine*edge*.14;
 f*=mix(1.,.80,lateral*lateral)*exposure;
 vec3 y=f*(1.+f*.16)/(1.+f*.67);
 outColor=vec4(pow(max(y,vec3(0.)),vec3(1./2.2)),1.);
}
