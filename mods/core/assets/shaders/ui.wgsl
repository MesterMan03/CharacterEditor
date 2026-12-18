// One ordered instance stream for the chrome, text, controls and brush contours.
@group(1) @binding(0) var<uniform> viewport: vec4f;
@group(1) @binding(1) var atlas: texture_2d<f32>;
@group(1) @binding(2) var fontSampler: sampler;
struct Widget {
    @builtin(position) clip: vec4f,
    @location(0) xy: vec2f,
    @location(1) uv: vec2f,
    @location(2) local: vec2f,
    @location(3) @interpolate(flat) extent: vec2f,
    @location(4) @interpolate(flat) color: vec4f,
    @location(5) @interpolate(flat) shape: vec4f,
    @location(6) @interpolate(flat) bounds: vec4f,
}
@vertex fn vs_main(@builtin(vertex_index) i: u32, @location(0) rect: vec4f,
    @location(1) tex: vec4f, @location(2) tint: vec4f, @location(3) shape: vec4f,
    @location(4) bounds: vec4f) -> Widget {
    let uv = vec2f(f32(i & 1u),f32(i >> 1u));
    let extent = rect.zw * 0.5;
    let local = (uv - 0.5) * (rect.zw + select(2.,0.,shape.x == 1.));
    let c = cos(shape.z);
    let s = sin(shape.z);
    let xy = rect.xy + extent + vec2f(c*local.x-s*local.y, s*local.x+c*local.y);
    let pos = vec2f(xy.x * 2. / viewport.x - 1., (1. - xy.y / 360.) * viewport.y);
    return Widget(vec4f(pos,0.,1.),xy,(tex.xy + uv*tex.zw)/vec2f(textureDimensions(atlas)),local,extent,tint,shape,bounds);
}
@fragment fn fs_main(q: Widget) -> @location(0) vec4f {
    if (any(q.xy < q.bounds.xy) || any(q.xy > q.bounds.zw)) {discard;}
    var a = 1.;
    if (q.shape.x == 1.) {
        // Convert the signed edge distance into physical pixels. Keep the
        // antialiasing edge one pixel wide regardless of window or glyph size.
        let texels = q.shape.y * viewport.z;
        let coverage = (textureSampleLevel(atlas,fontSampler,q.uv,0.).r - 0.5) * viewport.w / texels;
        a = clamp(coverage + 0.47, 0., 1.);
    } else {
        let r = q.shape.y;
        let v = abs(q.local) - q.extent + r;
        var d = length(max(v,vec2f(0.))) + min(0.,max(v.x,v.y)) - r;
        if (q.shape.x == 2.) {
            let p = q.local / q.extent;
            d = (length(p)-1.)/max(0.0001,length(p/q.extent));
        }
        if (q.shape.w > 0.) {d=abs(d+0.5*q.shape.w) - 0.5*q.shape.w;}
        a = clamp(0.5 - d/viewport.z,0.,1.);
    }
    return vec4f(q.color.rgb,q.color.a*a);
}
