struct Camera { vp: mat4x4f, position: vec3f, pad: f32, params: array<vec4f,2> }
@group(0) @binding(0) var<uniform> camera: Camera;
struct Sun { direction: vec3f, pad: f32, color: vec3f, intensity: f32 }
struct Lamp { position: vec3f, range: f32, color: vec3f, intensity: f32 }
struct Lights {
    ambient: vec3f, intensity: f32,
    suns: u32, lamps: u32, pad: vec2u,
    sun: array<Sun,4>, lamp: array<Lamp,8>,
}
@group(2) @binding(0) var<uniform> lights: Lights;

struct Surface { @builtin(position) clip: vec4f, @location(0) p: vec3f }
@vertex fn vs_main(@location(0) p: vec3f) -> Surface {
    return Surface(camera.vp * vec4f(p,1.), p);
}
@fragment fn fs_main(s: Surface) -> @location(0) vec4f {
    let n = normalize(cross(dpdy(s.p), dpdx(s.p)));
    var c = lights.ambient * lights.intensity;
    for(var i=0u;i<lights.suns;i++){
        let l = lights.sun[i];
        c += l.color * l.intensity * max(0.,dot(n,-l.direction));
    }
    for(var i=0u;i<lights.lamps;i++){
        let l = lights.lamp[i];
        let d = l.position - s.p;
        c += l.color * l.intensity * max(0.,dot(n,normalize(d))) * pow(max(0.,1.-length(d)/max(l.range,0.0001)),2.);
    }
    let color = select(vec3f(0.08,0.06,0.05),camera.params[1].rgb,camera.params[1].a > 0.);
    return vec4f(color * c,1.);
}
