// One low relief surface per instance. Color, height and groom normals are
// independent of the camera and lighting, so the batch can move and relight.
struct Camera { vp: mat4x4f, position: vec3f, pad: f32, params: array<vec4f,2> }
struct Sun { direction: vec3f, pad: f32, color: vec3f, intensity: f32 }
struct Lamp { position: vec3f, range: f32, color: vec3f, intensity: f32 }
struct Lights {
    ambient: vec3f, intensity: f32,
    suns: u32, lamps: u32, pad: vec2u,
    sun: array<Sun,4>, lamp: array<Lamp,8>,
}
@group(0) @binding(0) var<uniform> camera: Camera;
@group(2) @binding(0) var<uniform> lights: Lights;
@group(1) @binding(0) var<storage,read> atlas: array<vec2u>;
@group(1) @binding(1) var<storage,read> poses: array<mat4x4f>;
@group(1) @binding(2) var<uniform> material: vec4f;
struct Surface {
    @builtin(position) clip: vec4f,
    @location(0) uv: vec2f,
    @location(1) world: vec3f,
    @location(2) @interpolate(flat) instance: u32,
    @location(3) shade: f32,
}
fn sampleAt(at:vec2i, size:i32, start:i32) -> mat2x4f {
    let p = clamp(at,vec2i(0),vec2i(size-1));
    let v = atlas[start + p.x + p.y*size];
    return mat2x4f(unpack4x8unorm(v.x),unpack4x8unorm(v.y));
}
@vertex fn vs_main(@builtin(vertex_index) i:u32, @builtin(instance_index) id:u32) -> Surface {
    // 8x8 top and four stitched skirts down to the backing.
    let cell = i/6u;
    let corner = array<vec2f,6>(vec2f(0,0),vec2f(1,0),vec2f(0,1),vec2f(0,1),vec2f(1,0),vec2f(1,1))[i%6u];
    var uv = (vec2f(f32(cell%8u),f32(cell/8u))+corner)*0.125;
    var top = 1.;
    if(cell >= 64u) {
        let edge = (cell-64u)/8u;
        let segment = (f32(cell%8u)+corner.x)*0.125;
        let side = f32(edge & 1u);
        uv = select(vec2f(segment,side),vec2f(side,segment),edge>=2u);
        top = corner.y;
    }
    let h = sampleAt(vec2i(uv*8.),8,5376)[0].w;
    let height = (h*h*1.1*material.z + 0.0005)*top;
    let pos = poses[id]*vec4f(uv.x-0.5,height,uv.y-0.5,1.);
    return Surface(camera.vp*pos,uv,pos.xyz,id,0.33+0.67*top);
}
fn filtered(uv:vec2f, level:u32) -> mat2x4f {
    let size = 64 >> level;
    let start = array<i32,4>(0,4096,5120,5376)[level];
    let p = uv*f32(size)-0.5;
    let ij = vec2i(floor(p));
    let f = fract(p);
    let a = sampleAt(ij,size,start)*(1.-f.x) + sampleAt(ij+vec2i(1,0),size,start)*f.x;
    let b = sampleAt(ij+vec2i(0,1),size,start)*(1.-f.x) + sampleAt(ij+vec2i(1,1),size,start)*f.x;
    return a*(1.-f.y) + b*f.y;
}
@fragment fn fs_main(q:Surface) -> @location(0) vec4f {
    let footprint = max(length(dpdx(q.uv)), length(dpdy(q.uv)));
    let level = clamp(log2(max(1.,footprint*64.)),0.,3.);
    let lo = u32(level);
    var s = filtered(q.uv,lo);
    if (level > f32(lo)) {
        s = s*(1.-fract(level)) + filtered(q.uv,lo+1u)*fract(level);
    }
    let local = s[1].xyz*2.-1.;
    let m = poses[q.instance];
    let n = normalize(local.x*m[0].xyz/dot(m[0].xyz,m[0].xyz) +
                      local.y*m[1].xyz/dot(m[1].xyz,m[1].xyz) +
                      local.z*m[2].xyz/dot(m[2].xyz,m[2].xyz));
    var light = lights.ambient * lights.intensity * 0.86;
    for(var j=0u;j<lights.suns;j++) {
        let sun = lights.sun[j];
        light += sun.color*sun.intensity*(0.22+0.58*saturate(-dot(n,sun.direction)));
    }
    for(var j=0u;j<lights.lamps;j++) {
        let lamp = lights.lamp[j];
        let d = lamp.position-q.world;
        let falloff = saturate(1.-length(d)/max(lamp.range,0.0001));
        light += lamp.color*lamp.intensity*falloff*falloff*(0.22+0.58*saturate(dot(n,normalize(d+0.00001))));
    }
    // Match the two pigment factors in the strand diffuse lobe. Keep
    // single-pass transmission and a small untinted surface component.
    let pigment = pow(s[0].rgb,vec3f(1.1));
    let response = (0.82*pigment+0.16)*pigment + 0.02;
    let c = light*response*q.shade*material.x*(1.-0.25*material.y*s[1].w);
    return vec4f(c*(1.+c*0.16)/(1.+c*0.67),material.z);
}
