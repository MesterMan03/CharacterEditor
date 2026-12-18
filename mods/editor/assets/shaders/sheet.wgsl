// A two-sided editing material on the actual indexed mesh. The wire overlay
// uses the grid parameterization rather than showing internal triangle diagonals.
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
struct Surface {
    @builtin(position) clip: vec4f,
    @location(0) p: vec3f,
    @location(1) n: vec3f,
    @location(2) polar: vec3f,
    @location(3) detail:f32,
}
@vertex fn vs_main(@location(0) p: vec3f, @location(1) uv: vec2f, @location(2) n: vec3f) -> Surface {
    // Interpolating an angle would stretch the final edge across the entire mesh.
    let a=uv.x*6.2831853;
    return Surface(camera.vp*vec4f(p,1.),p,n,vec3f(cos(a),sin(a),uv.y%2.),floor(uv.y*.5));
}
@fragment fn fs_main(s: Surface, @builtin(front_facing) front: bool) -> @location(0) vec4f {
    let n=normalize(select(-s.n,s.n,front));
    let v=normalize(camera.position-s.p);
    let settings=camera.params[0];
    let clay=settings.a>0.5;
    let base=settings.rgb*select(0.51,1.,front);
    let edge=pow(1.-saturate(dot(v,n)),3.);
    var lit=lights.ambient*lights.intensity*vec3f(0.82,0.77,0.99);
    var gloss=vec3f(0.);
    for(var i=0u;i<lights.suns;i++){
        let sun=lights.sun[i];
        let l=-sun.direction;
        let diffuse=saturate(dot(n,l)*0.75+0.25);
        lit+=sun.color*sun.intensity*diffuse;
        let shine=saturate(dot(n,normalize(l+v)));
        gloss+=sun.color*sun.intensity*(0.09*pow(shine,18.)+0.13*pow(shine,63.));
    }
    for(var i=0u;i<lights.lamps;i++){
        let l=lights.lamp[i];
        let d=l.position-s.p;
        lit+=l.color*l.intensity*max(0.,dot(n,normalize(d)))*pow(max(0.,1.-length(d)/max(l.range,0.0001)),2.);
    }
    let color=material(s,base*lit,clay,settings.a,n,edge,gloss);
    let band=camera.params[1].a;
    let d=abs(s.polar.z-band)/max(.00001,fwidth(s.polar.z));
    let marker=1.-smoothstep(.8,2.,d);
    return vec4f(mix(color.rgb,vec3f(.97,.57,.98),select(0.,marker,band>=0. && clay)),1.);
}
fn material(s: Surface, diffuse: vec3f, clay:bool, mode:f32,n:vec3f,edge:f32,gloss:vec3f) -> vec4f {
    var c=diffuse;
    if(clay) {
        c+=gloss + vec3f(.26,.20,.41)*edge;
        c+=vec3f(.032,.021,.065)*(1.-saturate(n.y));
        c*=1.0-0.11*s.p.z;
    }
    let grid=vec2f(atan2(s.polar.y,s.polar.x)*5.09295818,s.polar.z*20.);
    // The derivative of the unit circle is continuous across the welded seam.
    let fw=max(vec2f(length(fwidth(s.polar.xy))*5.09295818,fwidth(grid.y)),vec2f(0.00001));
    let frequency=exp2(round(s.detail));
    let dist=abs(fract(grid*frequency+0.5)-0.5)/(fw*frequency);
    let line=(1.-smoothstep(vec2f(0.2),vec2f(1.),dist))*(1.-smoothstep(vec2f(.25),vec2f(.75),fw*frequency));
    if(mode>1.5) {
        c=mix(c,vec3f(.034,.024,.075),max(line.x,line.y)*.45);
        let d=abs(s.polar.y)*5.09295818/fw.x;
        let seam=select(0.,1.-smoothstep(1.5,3.,d),s.polar.x>0.);
        let rim=1.-smoothstep(0.75,1.6,min(grid.y,20.-grid.y)/fw.y);
        c=mix(c,vec3f(.88,.79,1.),rim*.93);
        c=mix(c,vec3f(.30,.08,.83),seam*.92);
    }
    return vec4f(c,1.);
}

// Off-screen orthographic export shares the same normals, grid and lighting
// convention as the viewport. Its target stores encoded RGBA8 values.
struct Print {
    right:vec3f, span:f32,
    up:vec3f, depth:f32,
    eye:vec3f, fill:f32,
    center:vec2f, size:vec2f,
    sun:vec3f, power:f32,
    tint:vec3f, rim:f32,
    base:vec3f, mode:f32,
}
@group(1) @binding(0) var<uniform> photo:Print;
@vertex fn printSheet(@location(0) p:vec3f,@location(1) uv:vec2f,@location(2) n:vec3f)->Surface {
    let xy=(vec2f(dot(p,photo.right),dot(p,photo.up))*photo.span+photo.center)*(2./photo.size)-1.;
    let clip=vec4f(xy,0.5-0.285*photo.depth*dot(p,photo.eye),1.);
    let a=uv.x*6.2831853;
    return Surface(clip,p,n,vec3f(cos(a),sin(a),uv.y%2.),floor(uv.y*.5));
}
@fragment fn printShade(s:Surface,@builtin(front_facing) front:bool)->@location(0) vec4f {
    let n=normalize(select(-s.n,s.n,front));
    let edge=pow(1.-saturate(dot(photo.eye,n)),3.);
    let base=photo.base*select(.51,1.,front);
    let key=photo.tint*photo.power;
    let rim=vec3f(photo.right.z,0.,-photo.right.x)*.898794+vec3f(0.,.438371,0.);
    let diffuse=photo.fill*vec3f(.75,.75,.99)+saturate(dot(n,photo.sun)*.75+.25)*key
        +vec3f(.74,.86,1.)*photo.rim*saturate(dot(n,rim)*.75+.25);
    let highlight=pow(saturate(dot(n,normalize(photo.sun+photo.eye))),25.)*.16*key;
    let c=material(s,base*diffuse,photo.mode>.5,photo.mode,n,edge,highlight);
    return vec4f(pow(max(c.rgb,vec3f(0.)),vec3f(1./2.2)),1.);
}
