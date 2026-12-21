// whatever:frustum-cull
struct Camera { vp:mat4x4f, position:vec3f }
@group(0) @binding(0) var<uniform> camera:Camera;
@group(1) @binding(0) var image:texture_2d<f32>;
@group(1) @binding(1) var filtering:sampler;
struct Out { @builtin(position) clip:vec4f, @location(0) uv:vec2f }
@vertex fn vs_main(@location(0) p:vec3f,@location(1) uv:vec2f)->Out{
  return Out(camera.vp*vec4f(p,1.),vec2f(1.-uv.x,uv.y));
}
@fragment fn fs_main(i:Out)->@location(0) vec4f{
  let c=textureSample(image,filtering,i.uv).rgb;
  let d=min(i.uv,1.-i.uv);
  let rim=1.-smoothstep(.0,.009,min(d.x,d.y));
  return vec4f(c*vec3f(.94,.975,1.)+vec3f(.009,.013,.024)+.18*rim,1.);
}
