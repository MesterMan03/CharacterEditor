// A studio cyclorama behind the scene. All interactive UI is ScreenPanel content.
struct Camera { vp: mat4x4f, position: vec3f, pad: f32, params: array<vec4f,2> }
@group(0) @binding(0) var<uniform> camera: Camera;
struct Background { @builtin(position) clip: vec4f, @location(0) uv: vec2f }
@vertex fn vs_main(@location(0) p: vec3f, @location(1) uv: vec2f) -> Background {
    return Background(vec4f(p.xy,0.999999,1.),uv);
}
@fragment fn fs_main(s: Background) -> @location(0) vec4f {
    let uv = s.uv;
    let q = (uv - vec2f(0.674,0.5))*vec2f(1.35,0.84);
    let light = exp(-dot(q,q)*5.);
    let cloud = 0.5 + 0.25*sin(uv.y*9.+uv.x*8.) + 0.25*cos(uv.x*19.-uv.y*6.);
    let base = camera.params[1].rgb;
    let glow = mix(vec3f(0.017,0.016,0.021),base*1.36,0.78);
    var c = mix(vec3f(0.009,0.008,0.013),glow,light*(0.78+0.22*cloud));
    c += vec3f(0.013,0.007,0.018)*exp(-30.*dot(uv-vec2f(.54,.3),uv-vec2f(.54,.3)));
    let grain = fract(52.982*fract(dot(s.clip.xy,vec2f(0.06711056,0.00583715))))-0.5;
    return vec4f(c+grain*0.00125,1.);
}
