// Composite the resolved, transparent try-on targets under inspector text.
struct Card { rect: vec4f, crop: vec2f, state: f32, ready: f32 }
struct Output { @builtin(position) clip: vec4f, @location(0) uv: vec2f }
@group(1) @binding(0) var<uniform> card: Card;
@group(1) @binding(1) var photo: texture_2d<f32>;
@group(1) @binding(2) var linear_filter: sampler;
@vertex fn vs_main(@builtin(vertex_index) i:u32) -> Output {
    let uv=vec2f(f32(i&1u),mix(card.crop.x,card.crop.y,f32(i>>1u)));
    return Output(vec4f(card.rect.xy+uv*card.rect.zw,.0001,1.),uv);
}
@fragment fn fs_main(in: Output) -> @location(0) vec4f {
    let v=textureSample(photo, linear_filter, in.uv);
    let xy=in.uv;
    let bg=mix(vec3f(.0091,.0086,.0137),vec3f(.0116,.011,.0185),xy.x);
    if(card.state<0.) {return vec4f(bg,1.);}
    let f=length((xy-vec2f(.5,.4))*vec2f(1.,.86));
    let paper=mix(vec3f(.148,.134,.18),vec3f(.042,.036,.063),smoothstep(.0,.82,f));
    let hover=select(0.,.019,card.state>.5);
    // printShade outputs display RGB. Undo the resolve's premultiplication
    // before converting it to the scene's linear color space.
    let color=pow(v.rgb/max(v.a,.001),vec3f(2.2));
    var panel=mix(paper+vec3f(hover,hover*.86,hover*1.8),color,v.a);
    if(card.ready==0.) {
        let q=(xy-.5)*vec2f(1.,.78125);
        let d=length(q-vec2f(clamp(round(q.x/.068),-1.,1.)*.068,0.));
        panel+=vec3f(.21,.17,.27)*(1.-smoothstep(.012,.024,d));
    }
    let edge=max(vec2f(abs(xy.x-.5)-.43,(.091-xy.y)*.78125),vec2f(0.));
    let mask=1.-smoothstep(.064,.074,length(edge));
    return vec4f(mix(bg,panel,mask),1.);
}
