#version 300 es
precision highp float;
layout(location=0) in vec3 p;
uniform vec3 right,up,eye;
uniform vec2 size,center;
uniform float span;
out vec3 point;
void main(){
 point=p;vec2 xy=((vec2(dot(p,right),dot(p,up))*span+center)/size)*2.-1.;
 gl_Position=vec4(xy,p.y<-.013?.99998:-.57*dot(p,eye),1.);
}
