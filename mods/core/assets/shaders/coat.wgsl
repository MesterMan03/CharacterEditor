// World-space analytic ribbons. The camera and light share one curve and one root stream.
struct Frame {
    right: vec3f, span: f32,
    up: vec3f, steps: f32,
    eye: vec3f, solo: f32,
    lr: vec3f, tip: f32,
    lu: vec3f, lengthScale: f32,
    key: vec3f, density: f32,
    tint: vec3f, taper: f32,
    bg: vec3f, width: f32,
    base: vec3f, exposure: f32,
    size: vec2f, center: vec2f,
    power: f32, fill: f32, rim: f32, shadow: f32,
    shine: f32, rough: f32, trans: f32, variation: f32,
    lightSpan: f32, shadowSteps: f32, cutout: f32, reserved: f32,
}
struct Root {
    origin: vec4f,
    groom: vec4f,
    lock: vec4f,
    material: vec4f,
    rng: vec4f,
}
@group(1) @binding(0) var<uniform> f: Frame;
@group(1) @binding(1) var<storage, read> roots: array<Root>;
@group(1) @binding(2) var<storage, read> dye: array<u32>;
@group(1) @binding(3) var depthMap: texture_depth_2d;

struct Hair {
    @builtin(position) clip: vec4f,
    @location(0) @interpolate(linear, centroid) point: vec4f,
    @location(1) @interpolate(linear, centroid) tangent: vec4f,
    @location(2) @interpolate(flat) id: u32,
    @location(3) @interpolate(flat) tone: f32,
}
fn curve(i: u32, id: u32, light: bool) -> Hair {
    var out: Hair;
    let r = roots[id];
    if ((f.solo > 0.5 && f.solo != r.origin.w + 1.) || r.material.z > r.material.y * f.density) {
        out.clip = vec4f(3.,3.,3.,1.);
        return out;
    }
    let right = select(f.right, f.lr, light);
    let up = select(f.up, f.lu, light);
    let eye = select(f.eye, f.key, light);
    let span = select(f.span, f.lightSpan, light);
    let t = f.tip * f32(i >> 1u) / select(f.steps, f.shadowSteps, light);
    let lateral = f32(i & 1u) * 2. - 1.;
    let len = r.origin.z * f.lengthScale;
    // sin(atan(s)) and cos(atan(s)) from a single inverse length.
    let slope = r.groom.xy;
    let h = inverseSqrt(1. + dot(slope, slope));
    let lean = slope * h;
    let bow = 0.36 * length(lean);
    let seed = r.lock.w;
    let frequency = 3.14159 * (1.15 + r.rng.w * 0.85);
    let a = seed + frequency * t;
    let b = seed * 3. + t * 13.;
    let wave = vec2f(sin(a), cos(a));
    let frizz = vec2f(cos(b), sin(b));
    let w1 = r.groom.z * 0.212;
    let w2 = r.groom.w * 0.076;
    let drift = w1 * (wave - vec2f(sin(seed),cos(seed))) + w2 * t * frizz;
    let dd = w1 * frequency * vec2f(wave.y,-wave.x) + w2 * (frizz + t * 13. * vec2f(-frizz.y,frizz.x));
    let lock = r.lock.yz * r.lock.x * min(1., len * 9.);
    let xz = r.origin.xy + len * (lean * t * (0.69 + 0.31 * t) + drift) + lock * t * t;
    let dp = len * (lean * (0.69 + 0.62 * t) + dd) + lock * (2. * t);
    let p = vec3f(xz.x, len * t * (h + bow * (1. - t)), xz.y);
    let tangent = normalize(vec3f(dp.x, len * (h + bow * (1. - 2. * t)), dp.y));
    let tg = vec2f(dot(tangent, right), dot(tangent, up));
    let thick = max(0.62, f.width * r.material.w * (1. - f.taper * pow(t, 2.1)) * span);
    let offset = vec2f(-tg.y, tg.x) * inverseSqrt(max(1.e-8, dot(tg,tg))) * (lateral * 0.5 * thick);
    let projected = vec2f(dot(p, right), dot(p, up)) * span + offset;
    let xy = select((projected + f.center) * (2. / f.size) - 1., projected / span, light);
    out.clip = vec4f(xy, 0.5 - 0.285 * dot(p, eye), 1.);
    out.point = vec4f(p,t);
    out.tangent = vec4f(tangent,lateral);
    out.id = id;
    out.tone = r.material.x;
    return out;
}
@vertex fn strand(@builtin(vertex_index) i: u32, @location(0) id: u32) -> Hair {
    return curve(i, id, false);
}
@vertex fn shadow(@builtin(vertex_index) i: u32, @location(0) id: u32) -> @builtin(position) vec4f {
    return curve(i, id, true).clip;
}
fn visibility(p: vec3f) -> f32 {
    let uv = vec2f(dot(p,f.lr), -dot(p,f.lu)) * 0.5 + 0.5;
    let z = 0.5 - 0.285 * dot(p,f.key) - 0.00089;
    let size = vec2f(textureDimensions(depthMap));
    var sum = 0.;
    for (var i = 0; i < 5; i++) {
        let a = f32(i) * 2.39996;
        let tap = uv + vec2f(cos(a),-sin(a)) * (f32(i) * 0.00072);
        let d = textureLoad(depthMap, vec2i(clamp(tap * size,vec2f(0.),size - 1.)), 0);
        sum += exp(-max(0.,z - d) * 128.);
    }
    return mix(1., sum * 0.2, f.shadow);
}
fn sq(x:f32) -> f32 { return x * x; }
@fragment fn shade(input: Hair) -> @location(0) vec4f {
    let t = clamp(input.point.w, 0., 1.);
    let pigment = unpack4x8unorm(dye[input.id * 32u + u32(t * 31. + 0.5)]).rgb;
    let T = normalize(input.tangent.xyz);
    let dif = sqrt(max(0., 1. - sq(dot(T,f.key))));
    let cs = dot(T, normalize(f.key + f.eye + 0.00001));
    let glint = exp(-sq(cs + 0.08) * mix(145.,12.,f.rough));
    let broad = exp(-sq(cs - 0.135) * mix(40.,5.,f.rough));
    let back = sq(max(0.,-dot(f.eye,f.key))) * (0.25 + 0.75 * dif);
    let vis = visibility(input.point.xyz);
    let ao = 0.24 + 0.76 * sqrt(t);
    let v = max(0.,1. - abs(dot(T,f.eye)));
    let albedo = pow(pigment,vec3f(2.2)) * max(0.04,1. + input.tone * f.variation * 1.9);
    let direct = f.tint * f.power * (0.2 + 0.8*vis) * (0.16 + 0.84*dif) * (0.46 + 0.62*f.key.y);
    let bounce = vec3f(0.92,0.97,1.) * f.fill * (0.52 + 0.48*t);
    let rt = dot(T,normalize(vec3f(-f.eye.x,0.48,-f.eye.z)));
    let edge = f.rim * (0.1 + 0.38*v*v*v) * sqrt(max(0.,1. - rt*rt)) * t * t;
    var c = ao * (albedo * (direct + bounce + edge) + sqrt(albedo) * f.tint * (back * f.trans * f.power * (0.16 + 0.84*vis)));
    c += f.shine * (0.04 + vis*0.96) * f.power * f.tint * (vec3f(0.18)*glint + sqrt(albedo)*0.18*broad) * (0.35 + 0.65*t);
    c += vec3f(0.74,0.86,1.) * f.shine * edge * 0.14;
    c *= (1. - 0.20 * sq(input.tangent.w)) * f.exposure;
    let y = c * (1. + c * 0.16) / (1. + c * 0.67);
    return vec4f(pow(max(y,vec3f(0.)),vec3f(1./2.2)),1.);
}

struct Surface {
    @builtin(position) clip: vec4f,
    @location(0) p: vec3f,
}
@vertex fn sheet(@location(0) p: vec3f) -> Surface {
    let xy = (vec2f(dot(p,f.right),dot(p,f.up)) * f.span + f.center) * (2. / f.size) - 1.;
    return Surface(vec4f(xy, select(0.5 - 0.285 * dot(p,f.eye), 0.99999, p.y < -0.013),1.),p);
}
@fragment fn backing(s: Surface) -> @location(0) vec4f {
    let p = s.p;
    let n = normalize(cross(dpdy(p), dpdx(p)));
    let weave = sin(p.x*1500. + p.y*1100.) * sin(p.z*1500. + p.y*1400.);
    let c = f.base * (0.40 + 0.25*f.fill + 0.5*max(dot(n,f.key),0.)*f.power*f.tint);
    return vec4f(c * (0.93 + 0.07*weave)*sqrt(f.exposure),1.);
}
@fragment fn floorShade(s: Surface) -> @location(0) vec4f {
    let xz = s.p.xz;
    let d = max(abs(xz + f.key.xz*0.052) - 0.49,vec2f(0.));
    let a = exp(-length(d)*17.);
    let b = exp(-length(max(abs(xz)-0.495,vec2f(0.)))*80.);
    let g = 0.84 + 0.26*exp(-dot(xz,xz)*1.3);
    return vec4f(f.bg * g * (1. - 0.52*a*f.shadow) * (1. - 0.5*b),1.);
}
