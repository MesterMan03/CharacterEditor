// The swatch cache uses encoded RGBA8 like the source canvas. Main targets are sRGB.
struct Stage {
    frame: vec4f, // top left and extent in normalized viewport coordinates
    crowd: vec4f, // columns, rows, time, inset
    bg: vec4f,
}
@group(1) @binding(0) var<uniform> stage: Stage;
@group(1) @binding(1) var coat: texture_2d<f32>;
@group(1) @binding(2) var linearSampler: sampler;
struct Quad {
    @builtin(position) clip: vec4f,
    @location(0) uv: vec2f,
    @location(1) @interpolate(flat) shade: vec3f,
}
@vertex fn vs_main(@builtin(vertex_index) i: u32, @builtin(instance_index) index: u32) -> Quad {
    var uv = vec2f(f32(i & 1u),f32(i >> 1u));
    var p = uv;
    var shade = vec3f(1.);
    if (stage.crowd.x > 0.) {
        let grid = stage.crowd.xy;
        let x = index % u32(grid.x);
        let y = index / u32(grid.x);
        let phase = f32(index) * 2.39996;
        let wave = sin(phase + stage.crowd.z);
        p = (uv + vec2f(f32(x), f32(y))) / grid;
        uv = (uv - vec2f(0.5, 0.5 + 0.045 * wave)) / (0.9 + 0.08 * wave) + 0.5;
        shade = 0.9 + 0.1 * cos(vec3f(phase) + vec3f(0.,2.,4.));
    }
    let xy = stage.frame.xy + p * stage.frame.zw;
    return Quad(vec4f(xy * vec2f(2.,-2.) + vec2f(-1.,1.),0.,1.), uv, shade);
}
fn linear(c: vec3f) -> vec3f {
    return select(pow((c+0.055)/1.055,vec3f(2.4)),c/12.92,c<=vec3f(0.04045));
}
@fragment fn fs_main(q: Quad) -> @location(0) vec4f {
    var c = textureSampleLevel(coat,linearSampler,q.uv,0.);
    if (stage.crowd.x > 0.) {
        let step = vec2f(0.005);
        c = 0.2 * (c + textureSampleLevel(coat,linearSampler,q.uv + step,0.)
            + textureSampleLevel(coat,linearSampler,q.uv - step,0.)
            + textureSampleLevel(coat,linearSampler,q.uv + vec2f(step.x,-step.y),0.)
            + textureSampleLevel(coat,linearSampler,q.uv + vec2f(-step.x,step.y),0.));
        c = vec4f(c.rgb * q.shade + (1.-c.a)*stage.bg.rgb,1.);
    }
    return vec4f(linear(c.rgb),1.);
}
