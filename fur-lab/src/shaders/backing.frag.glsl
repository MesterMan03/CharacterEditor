#version 300 es
precision highp float;
in vec3 point;
uniform vec3 back,key,lightRGB;
uniform float fill,power,exposure;
out vec4 outColor;
void main(){
 vec3 N=normalize(cross(dFdx(point),dFdy(point)));
 float weave=sin(point.x*1500.+point.y*1100.)*sin(point.z*1500.+point.y*1400.);
 vec3 c=back*(.40+.25*fill+.50*max(dot(N,key),0.)*power*lightRGB)*(.93+.07*weave)*sqrt(exposure);
 outColor=vec4(c,1.);
}
