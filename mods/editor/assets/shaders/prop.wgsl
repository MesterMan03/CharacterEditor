// whatever:instanced
// whatever:frustum-cull
struct Camera { vp:mat4x4f, position:vec3f };
struct Sun { direction:vec3f, pad:f32, color:vec3f, intensity:f32 };
struct Lamp { position:vec3f, range:f32, color:vec3f, intensity:f32 };
struct Lights { ambient:vec3f,intensity:f32,suns:u32,lamps:u32,pad:vec2u,sun:array<Sun,4>,lamp:array<Lamp,8> };
@group(0) @binding(0) var<uniform> camera: Camera;
@group(2) @binding(0) var<uniform> lights: Lights;
struct VertexInput { @location(0) position:vec3f, @location(1) tex_coords:vec2f, @location(2) normal:vec3f }
struct VertexOutput {
  @builtin(position) clip:vec4f, @location(0) world:vec3f, @location(1) n:vec3f,
  @location(2) tint:vec3f, @location(3) style:f32
}
fn mesh_vertex(input:VertexInput)->VertexOutput{
  let b=u32(input.tex_coords.x);
  let color=vec3f(f32(b>>16u),f32((b>>8u)&255u),f32(b&255u))/255.;
  return VertexOutput(camera.vp*vec4f(input.position,1.),input.position,input.normal,pow(color,vec3f(2.2)),input.tex_coords.y);
}
@vertex fn vs_main(input:VertexInput)->VertexOutput{return mesh_vertex(input);}
@fragment fn fs_main(i:VertexOutput)->@location(0) vec4f {
  let v=normalize(camera.position-i.world);
  let n=normalize(i.n);
  var lit=lights.ambient*lights.intensity*(.67+.27*n.y);
  var gloss=vec3f(0.);
  let edge=pow(1.-saturate(dot(n,v)),3.);
  let metal=saturate(i.style);
  for(var j=0u;j<lights.suns;j++){
    let l=lights.sun[j];
    let irradiance=l.color*l.intensity;
    lit+=irradiance*(.05+saturate(dot(n,l.direction))*.77);
    let hd=saturate(dot(normalize(v+l.direction),n));
    gloss+=irradiance*(.042+.23*metal)*pow(hd,24.+64.*metal);
  }
  for(var j=0u;j<lights.lamps;j++){
    let l=lights.lamp[j];
    let d=l.position-i.world;
    let dist=max(.001,length(d));
    let irradiance=l.color*l.intensity*pow(saturate(1.-dist/max(l.range,.01)),2.);
    lit+=irradiance*saturate(dot(n,d/dist));
    gloss+=irradiance*.08*pow(saturate(dot(n,normalize(v+d/dist))),32.);
  }
  let ao=mix(.72,1.,smoothstep(.0,.21,i.world.y));
  var c=ao*(i.tint*lit+gloss)+vec3f(.062,.066,.094)*edge;
  if(i.style>1.5){c=i.tint*1.6+vec3f(.09);}
  if(i.style<-.5){return vec4f(mix(c,vec3f(.36,.9,.73),.58),.24+.52*edge);}
  return vec4f(c,1.);
}
