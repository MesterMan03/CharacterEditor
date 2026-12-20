// The picker displays exports of real project files. Each quad sits
// beneath the same native ScreenPanels that handle text and input.
struct Output {
    @builtin(position) clip: vec4f,
    @location(0) uv: vec2f,
}
@group(1) @binding(0) var photo: texture_2d<f32>;
@group(1) @binding(1) var linear_filter: sampler;
@vertex fn vs_main(@location(0) p:vec3f,@location(1) uv:vec2f,@location(2) n:vec3f) -> Output {
    return Output(vec4f(p,1.),uv);
}
@fragment fn fs_main(in: Output) -> @location(0) vec4f {
    let uv=in.uv;
    let v=textureSample(photo, linear_filter, uv);
    let bg=vec3f(.0093,.008,.015);
    if(uv.x<0.) {return vec4f(bg,1.);}
    let f=length((uv-vec2f(.50,.40))*vec2f(1.,.86));
    let paper=mix(vec3f(.169,.146,.204),vec3f(.035,.031,.053),smoothstep(.0,.88,f));
    let border=max(abs(uv-.5)-.444,vec2f(0.));
    let mask=1.-smoothstep(.052,.057,length(border));
    return vec4f(mix(bg,mix(paper,v.rgb,v.a),mask),1.);
}
