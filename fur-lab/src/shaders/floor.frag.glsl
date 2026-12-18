#version 300 es
precision highp float;in vec3 point;
uniform vec3 bg,key;uniform float shadow;
out vec4 outColor;
void main(){
 vec2 d=abs(point.xz+key.xz*.052)-.49;
 float l=length(max(d,vec2(0.)));
 float a=exp(-l*17.);
 vec2 q=abs(point.xz)-.495;
 float b=exp(-length(max(q,vec2(0.)))*80.);
 float g=.84+.26*exp(-dot(point.xz,point.xz)*1.3);
 outColor=vec4(bg*g*(1.-.52*a*shadow)*(1.-.5*b),1.);
}
