// Small depth-tested ribbons shared by sparks, hitscan tracers and tool beams.
struct Camera { vp:mat4x4f, eye:vec3f }
struct Line { a:vec4f, b:vec4f, color:vec4f }
@group(0) @binding(0) var<uniform> camera:Camera;
@group(1) @binding(0) var<storage,read> beams:array<Line>;
struct Out {
  @builtin(position) clip:vec4f,
  @location(0) tint:vec4f,
  @location(1) uv:vec2f
}
@vertex fn vs_main(@builtin(vertex_index) v:u32,@builtin(instance_index) index:u32)->Out {
  let s=beams[index];
  let u=f32(v>>1u);
  let edge=f32(v&1u)*2.-1.;
  let across=cross(s.b.xyz-s.a.xyz,camera.eye-s.a.xyz);
  let ax=across*inverseSqrt(max(1.e-10,dot(across,across)));
  let p=mix(s.a,s.b,u);
  return Out(camera.vp*vec4f(p.xyz+ax*p.w*edge,1.),s.color,vec2f(u,edge));
}
@fragment fn fs_main(i:Out)->@location(0) vec4f {
  let d=abs(i.uv.y);
  let h=1.-d;
  let a=smoothstep(0.,.04,min(i.uv.x,1.-i.uv.x))*h*h;
  let c=i.tint.rgb*1.35+.46*smoothstep(.71,1.,h);
  return vec4f(c,a*i.tint.a);
}
