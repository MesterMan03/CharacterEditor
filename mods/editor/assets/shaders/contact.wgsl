// A single instanced, depth-tested pass keeps contact shadows soft over both
// the floor grid and its reflection. Inputs are in metres in world space.
struct Camera { vp:mat4x4f }
struct Contact { footprint:vec4f, params:vec4f }
@group(0) @binding(0) var<uniform> camera:Camera;
@group(1) @binding(0) var<storage,read> shadows:array<Contact>;
struct Out {
  @builtin(position) clip:vec4f,
  @location(0) uv:vec2f,
  @location(1) alpha:f32
}
@vertex fn vs_main(@builtin(vertex_index) v:u32,@builtin(instance_index) i:u32)->Out {
  let s=shadows[i];
  let uv=vec2f(f32(v&1u),f32(v>>1u))*2.-1.;
  let q=uv*s.footprint.zw;
  let p=s.footprint.xy+vec2f(q.x*s.params.x+q.y*s.params.y,q.y*s.params.x-q.x*s.params.y);
  return Out(camera.vp*vec4f(p.x,s.params.z,p.y,1.),uv,s.params.w);
}
@fragment fn fs_main(i:Out)->@location(0) vec4f {
  let r=dot(i.uv,i.uv);
  let u=max(0.,1.-r);
  return vec4f(.013,.009,.028,i.alpha*u*u*(.48+.52*u*u));
}
