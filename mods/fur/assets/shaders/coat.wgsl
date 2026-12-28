// whatever:clustered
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
    lightSpan: f32, shadowSteps: f32, copies: f32, widthFactor: f32,
    guides:f32, resolution:f32, densityCopies:f32, submitted:f32,
    sheet:vec4f, // attached, inverse shadow extent, inspection length in metres, LOD block size
    point:vec4f, bulb:vec4f,
    box:vec4f, edge:vec4f, flux:vec4f,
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
struct Anchor { point: vec4f, normal: vec4f, tangent: vec4f, edges:vec4u }
@group(1) @binding(2) var<storage, read> anchors: array<Anchor>;
@group(1) @binding(3) var<storage, read> dye: array<u32>;
@group(1) @binding(4) var depthMap: texture_depth_2d;
@group(1) @binding(5) var massMap: texture_2d<f32>;

struct Hair {
    @builtin(position) clip: vec4f,
    @location(0) @interpolate(linear, centroid) point: vec4f,
    @location(1) @interpolate(linear, centroid) tangent: vec4f,
    @location(2) @interpolate(flat) id: u32,
    @location(3) @interpolate(flat) tone: f32,
    fade: f32,
}
fn segments(lane:u32) -> f32 {
    return select(f.steps, min(f.steps,5.), lane != 0u);
}
// Each fiber owns a permanent transition interval. Long guard hairs and
// perimeter roots enter first and disappear last. No frame or pixel seed.
fn coverage(r: Root, index:u32, lane:u32) -> f32 {
    var fade = 1.;
    if (f.guides < f.submitted) {
        let block=max(1.,f.sheet.w);
        let start = floor(f32(index)/block)*block;
        let fraction = (f.guides-start)/min(block,f.submitted-start);
        let edge = smoothstep(0.36,0.5,max(abs(r.origin.x),abs(r.origin.y)));
        let priority = 0.21*r.origin.w + 0.22*edge;
        let onset = 0.68 * r.rng.w * (1.-priority);
        fade = smoothstep(onset,onset+0.32,fraction);
    }
    if (lane>0u) {
        let onset = 0.66 * fract(r.rng.z+0.618034*f32(lane));
        fade *= smoothstep(onset,onset+0.34,f.densityCopies-f32(lane));
    }
    return fade;
}
// Reflect offsets at triangle edges instead of clamping them onto the
// edge or leaving roots floating in the tangent plane of a curved surface.
fn scatter(g:Anchor, seed:f32, radius:f32) -> vec3f {
    let w=unpack2x16float(g.edges.w);
    var q=abs(w+vec2f(cos(seed),sin(seed))*radius*g.tangent.w);
    if(q.x>1.) { q.x=2.-q.x; }
    if(q.y>1.) { q.y=2.-q.y; }
    if(q.x+q.y>1.) { q=1.-q.yx; }
    let abxy=unpack2x16float(g.edges.x);
    let pair=unpack2x16float(g.edges.y);
    let acyz=unpack2x16float(g.edges.z);
    return vec3f(abxy,pair.x)*(q.x-w.x)+vec3f(pair.y,acyz)*(q.y-w.y);
}
fn curve(vertex: u32, packed: u32, drawIndex:u32, light: bool) -> Hair {
    // Editor tile order carries a progressive block tag. Baked streams
    // already follow progressive order and keep their original raw IDs.
    let tagged = (packed & 0x80000000u) != 0u;
    let areaRoot=(packed & 0x40000000u)!=0u;
    let id = select(packed, packed & 0x1ffffu, tagged || areaRoot);
    let sibling=select(0u,(packed>>17u)&8191u,areaRoot);
    let index = select(drawIndex, ((packed >> 17u) & 31u) << 12u, tagged);
    let lane = vertex >> 5u;
    let i = vertex & 31u;
    var out: Hair;
    let r = roots[id];
    var occupancy=r.material.y*f.density;
    if(areaRoot){occupancy=min(1.,occupancy)*anchors[id].normal.w;}
    let fade = coverage(r,index,lane);
    out.fade = fade;
    if (fade <= 0. || (f.solo > 0.5 && f.solo != r.origin.w + 1.) || r.material.z + f32(sibling) >= occupancy) {
        out.clip = vec4f(3.,3.,3.,1.);
        return out;
    }
    let right = select(f.right, f.lr, light);
    let up = select(f.up, f.lu, light);
    let eye = select(f.eye, f.key, light);
    let span = select(f.span, f.lightSpan, light);
    let steps = select(segments(lane),f.shadowSteps,light);
    let j = f32(i >> 1u);
    var u = j / steps;
    // Collapse the extra edge into the previous tip at a segment boundary.
    // Both positions and tangents then agree exactly with the coarser curve.
    if (!light && f.resolution < steps && steps > 1.) {
        let prev = min(1.,j/(steps-1.));
        u = mix(prev,u,smoothstep(steps-1.,steps,f.resolution));
    }

    let lateral = f32(i & 1u) * 2. - 1.;
    // Persistent disk samples. Changing the LOD leaves surviving children fixed.
    var slope = r.groom.xy;
    var base = r.origin.xy;
    var len = r.origin.z * f.lengthScale;
    var seed = r.lock.w + f32(sibling)*2.3999632;
    var tone = r.material.x;
    if (lane != 0u) {
        seed += f32(lane) * select(2.3999632,3.883222,areaRoot);
        let radius = sqrt(fract(r.rng.w + f32(lane) * 0.618034));
        let disk = radius * vec2f(cos(seed),sin(seed));
        let jitter = fract(r.rng.z + f32(lane) * 0.754878);
        // Roots share storage cells. Sample a nearby candidate, rejecting
        // cell seams, thinned neighbors, different layers and opposing parts.
        let offset = select(-1,1,(lane & 1u) != 0u) * i32((lane+1u)>>1u);
        let other = roots[clamp(i32(id)+offset,0,i32(arrayLength(&roots))-1)];
        let delta = other.origin.xy - base;
        let similar = other.origin.w == r.origin.w && other.material.z <= other.material.y*f.density
            && dot(slope,other.groom.xy) >= 0.;
        let weight = select(0., 0.38 * saturate(1.-dot(delta,delta)*3600.), similar);
        let fluff = 1. - 0.32*r.origin.w;
        slope = mix(slope,other.groom.xy,weight) * (1.-0.14*fluff) + disk*(0.09+0.12*fluff);
        base = clamp(base + disk*0.0022 + weight*delta*0.3, vec2f(-0.5),vec2f(0.5));
        len *= 0.78 + jitter*0.28;
        tone += 0.15*(radius-0.66667);
    }
    var limit=f.tip;
    if (f.sheet.z>0.) { limit=min(limit,f.sheet.z/max(1.e-7,len)); }
    if (f.sheet.x>0.) {
        // All area samples inherit the parent guide contact test.
        base=r.origin.xy;
        let stop=anchors[id].point.w;
        if(stop<=0.){out.clip=vec4f(3.,3.,3.,1.);return out;}
        if(stop<1.){
            slope=r.groom.xy;
            len=r.origin.z*f.lengthScale;
            seed=r.lock.w;
            limit=min(limit,stop);
        }
    }
    let t=limit*u;
    let h = inverseSqrt(1. + dot(slope, slope));
    let lean = slope * h;
    let bow = 0.36 * length(lean);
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
    let xz = base + len * (lean * t * (0.69 + 0.31 * t) + drift) + lock * t * t;
    let dp = len * (lean * (0.69 + 0.62 * t) + dd) + lock * (2. * t);
    var p = vec3f(xz.x, len * t * (h + bow * (1. - t)), xz.y);
    var tangent = normalize(vec3f(dp.x, len * (h + bow * (1. - 2. * t)), dp.y));
    if (f.sheet.x > 0.) {
        let g = anchors[id];
        let frame = mat3x3f(g.tangent.xyz, g.normal.xyz, cross(g.tangent.xyz,g.normal.xyz));
        p = g.point.xyz + frame * (p - vec3f(r.origin.x,0.,r.origin.y));
        if(areaRoot && (sibling!=0u || lane!=0u)){
            let sampleIndex=f32(sibling)+f32(lane)*.754878;
            let angle=r.lock.w+sampleIndex*2.3999632;
            let radius=sqrt(fract(r.rng.z+sampleIndex*.618034));
            p+=scatter(g,angle,radius);
        }
        tangent = frame * tangent;
    }
    let tg = vec2f(dot(tangent, right), dot(tangent, up));
    let thick = max(select(0.62*sqrt(f.widthFactor),0.95,light), select(f.widthFactor,1.,light) * f.width * r.material.w * (1. - f.taper * mix(pow(t,2.1),t,f.flux.z)) * span);
    let offset = vec2f(-tg.y, tg.x) * inverseSqrt(max(1.e-8, dot(tg,tg))) * (lateral * 0.5 * thick * fade);
    let projected = vec2f(dot(p, right), dot(p, up)) * span + offset;
    let xy = select((projected + f.center) * (2. / f.size) - 1., projected * (f.sheet.y / span), light);
    out.clip = vec4f(xy, 0.5 - 0.285 * f.sheet.y * dot(p, eye), 1.);
    out.point = vec4f(p,t);
    out.tangent = vec4f(tangent,lateral);
    out.id = id;
    out.tone = tone;
    return out;
}
@vertex fn shadow(@builtin(vertex_index) i: u32, @location(0) id: u32, @builtin(instance_index) index:u32) -> @builtin(position) vec4f {
    return curve(i, id, index,true).clip;
}
// A front-relative deep opacity map. RGB stores optical thickness in three
// intervals. The light and accumulation passes rasterize identical ribbons.
struct ShadowMass {
    @builtin(position) clip: vec4f,
    @location(0) coverage: f32,
}
@vertex fn shadowMass(@builtin(vertex_index) i:u32, @location(0) packed:u32, @builtin(instance_index) index:u32) -> ShadowMass {
    let q = curve(i,packed,index,true);
    let physical = f.width * roots[q.id].material.w * (1. - f.taper * pow(q.point.w,2.1)) * f.lightSpan;
    return ShadowMass(q.clip, min(1., physical / 0.95));
}
// Use increasingly broad intervals deeper in the coat. Scale with the
// material's strand lengths. Units are normalized light-space depth.
fn layerScale() -> f32 { return 1. / max(0.001, 0.285 * f.sheet.y * f.lengthScale * 3.5); }
@fragment fn accumulateMass(input:ShadowMass) -> @location(0) vec4f {
    let front = textureLoad(depthMap,vec2i(input.clip.xy),0);
    let z = (input.clip.z - front) * layerScale();
    let band = select(vec3f(1.,0.,0.), select(vec3f(0.,1.,0.),vec3f(0.,0.,1.),z >= 3.5), z >= 1.);
    return vec4f(band * (input.coverage / 12.), 0.);
}
fn lightTap(pixel:vec2i,z:f32) -> f32 {
    let ij = clamp(pixel,vec2i(0),vec2i(textureDimensions(depthMap))-1);
    let delta = (z - textureLoad(depthMap,ij,0)) * layerScale();
    let fraction = saturate((vec3f(delta) - vec3f(0.,1.,3.5)) * vec3f(1.,0.4,0.125));
    let thickness = dot(textureLoad(massMap,ij,0).rgb, fraction);
    return exp2(-7.5 * thickness);
}
fn visibility(p: vec3f) -> f32 {
    if (f.shadow <= 0.) { return 1.; }
    let uv = vec2f(dot(p,f.lr), -dot(p,f.lu)) * (0.5*f.sheet.y) + 0.5;
    let z = 0.5 - 0.285 * f.sheet.y * dot(p,f.key) - 0.00055;
    let pixel = uv * vec2f(textureDimensions(depthMap)) - 0.5;
    let base = vec2i(floor(pixel));
    let a = fract(pixel);
    // Filter transmittance after depth reconstruction to avoid light leaks
    // where a texel on the silhouette is adjacent to an empty texel.
    let lo = mix(lightTap(base,z), lightTap(base+vec2i(1,0),z), a.x);
    let hi = mix(lightTap(base+vec2i(0,1),z), lightTap(base+vec2i(1,1),z), a.x);
    return mix(1., mix(lo,hi,a.y), f.shadow);
}
fn sq(x:f32) -> f32 { return x * x; }

struct Surface {
    @builtin(position) clip: vec4f,
    @location(0) p: vec3f,
}
@vertex fn sheet(@location(0) p: vec3f) -> Surface {
    let xy = (vec2f(dot(p,f.right),dot(p,f.up)) * f.span + f.center) * (2. / f.size) - 1.;
    return Surface(vec4f(xy, select(0.5 - 0.285 * f.sheet.y * dot(p,f.eye), 0.99999, p.y < -0.013),1.),p);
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

struct Pose { model: mat4x4f }
@group(1) @binding(6) var<storage,read> guideOrder: array<u32>;
@group(1) @binding(7) var<uniform> pose: Pose;

fn cameraCurve(vertex:u32, instance:u32, reverse:bool) -> Hair {
    var guide = instance;
    var lane = 0u;
    if (vertex >= 32u) {
        let count = max(1u,u32(f.copies)-1u);
        guide = instance / count;
        lane = instance % count + 1u;
    }
    var v = vertex & 31u;
    if (reverse) { v = u32(segments(lane))*2u - (v & 30u) + (v & 1u); }
    return curve((lane << 5u) | v,guideOrder[guide],guide,false);
}
// Slowly varying light terms are evaluated at curve samples. The fragment
// shader still resolves all 32 dye samples, even on a short polyline.
struct LitHair {
    @builtin(position) clip: vec4f,
    @location(0) @interpolate(linear, centroid) diffuse: vec4f,
    @location(1) @interpolate(linear, centroid) reflection: vec4f,
    @location(2) @interpolate(linear, centroid) transmission: vec3f,
    @location(3) @interpolate(flat) id: u32,
    @location(4) p: vec3f,
    @location(5) tangent: vec3f,
    @location(6) direct: f32,
    @location(7) support: vec4f,
}
struct Lobes {
    diffuse: vec3f,
    reflection: vec3f,
    transmission: vec3f,
}
// A low-cost approximation of the angular structure of a dielectric fiber.
// The layer is an artistic proxy for the interior, not a measured medulla.
struct FiberOptics {
    shift: f32,
    roughness: f32,
    core: f32,
}
fn optics(r:Root) -> FiberOptics {
    let guard = r.origin.w * 0.5;
    let width = saturate(f.rough + (0.5-guard)*0.28 + (r.rng.w-0.5)*0.11);
    return FiberOptics(0.052 + 0.048*r.rng.z, width, mix(0.74,0.38,guard));
}
fn illuminate(T:vec3f,V:vec3f,L:vec3f,color:vec3f,t:f32,vis:f32,o:FiberOptics) -> Lobes {
    let tl = dot(T,L);
    let tv = dot(T,V);
    let cosL = sqrt(max(0.,1.-tl*tl));
    let cosV = sqrt(max(0.,1.-tv*tv));
    // Separate inclination along the fiber from azimuth around it. This
    // stays continuous even when V and L point in opposite directions.
    let phi = clamp((dot(V,L)-tl*tv)/max(0.015, cosV*cosL), -1., 1.);
    let halfSin = 0.5*(tl+tv);
    let front = 0.5+0.5*phi;
    let grazing = 1.-sqrt(front)*cosV;
    let fresnel = 0.046 + 0.954 * sq(sq(grazing))*grazing;
    let r = o.roughness;
    let peak = exp2(-sq(halfSin+o.shift)*mix(310.,26.,r));
    let internal = exp2(-sq(halfSin-o.shift*1.65)*mix(84.,10.,r));
    let through = exp2(-sq(halfSin-o.shift*0.45)*mix(43.,8.,r)) * sq(1.-front);
    let spec = f.shine * (0.32+0.68*t) * (1.35-0.65*r);
    let surface = peak * (0.12+0.50*fresnel) * (0.4+0.6*front);
    let secondary = internal * (0.06+0.14*front) * (1.-fresnel);
    // As direct light is lost, redirect a fraction into a broad colored
    // response. The shader applies dye separately to each lobe below.
    let scatter = (1.-vis) * (0.16+0.26*o.core);
    let wrap = (0.13+0.87*cosL) * (0.66+0.34*front);
    let back = f.trans * (0.24+0.76*cosL) * (through*1.45+o.core*(1.-front)*0.30);
    return Lobes(color*(vis*wrap + scatter*0.78),
        color*(vis*spec*surface),
        color*(vis*(back+spec*secondary) + scatter*0.22));
}
// The hair lobes describe a single fibre. On a closed surface a lamp on
// the opposite side of the body cannot illuminate the whole shaft.
fn hemisphere(n:vec3f,l:vec3f)->f32{
    if(f.sheet.x<.5){return 1.;}
    return saturate(dot(n,l)*.77+.23);
}
fn finishHair(q: Hair, clip: vec4f, l: Lobes,n:vec3f) -> LitHair {
    let t = q.point.w;
    // Close-cut minky transmits light to the base of each strand.
    // Black grooves between subpixel fibers read as dirt at portrait scale.
    let short=select(0.,1.-smoothstep(8.,39.,roots[q.id].origin.z),f.sheet.x>.5);
    let gain = mix(mix(0.19+0.81*sqrt(t),.143+1.01*t,f.flux.z),.66+.295*t,short)*f.exposure;
    let tone = max(0.04,1.+q.tone*f.variation*1.9);
    return LitHair(clip,vec4f(l.diffuse*gain*tone,t),vec4f(l.reflection*gain,q.tangent.w),
        l.transmission*gain*sqrt(tone),q.id,q.point.xyz,q.tangent.xyz,1.,vec4f(n,tone));
}

// The orthographic export owns a small opaque map separate from the
// strand opacity layers. Contact with a mesh is never treated as yarn.
@group(1) @binding(7) var opaqueDepth:texture_depth_2d;
fn meshVisibility(p:vec3f)->f32{
    if(f.shadow<=0.||f.sheet.x<.5){return 1.;}
    let uv=vec2f(dot(p,f.lr),-dot(p,f.lu))*(.5*f.sheet.y)+.5;
    let size=vec2i(textureDimensions(opaqueDepth));
    let ij=clamp(vec2i(uv*vec2f(size)),vec2i(0),size-1);
    let diff=.5-.285*f.sheet.y*dot(p,f.key)-textureLoad(opaqueDepth,ij,0);
    return 1.-f.shadow*smoothstep(.00052,.00139,diff);
}
// PNG exports and tiled previews use the same optical response in swatch space.
@vertex fn strand(@builtin(vertex_index) i:u32, @builtin(instance_index) instance:u32) -> LitHair {
    let q = cameraCurve(i,instance,false);
    if (q.clip.z == 3.) { var empty:LitHair; empty.clip=q.clip; return empty; }
    let t = q.point.w;
    let o = optics(roots[q.id]);
    var n=vec3f(0.);
    if(f.sheet.x>.5){n=anchors[q.id].normal.xyz;}
    let vis=visibility(q.point.xyz)*meshVisibility(q.point.xyz);
    let key = illuminate(q.tangent.xyz,f.eye,f.key,f.tint*f.power*hemisphere(n,f.key),t,vis,o);
    let rimDir = vec3f(f.right.z,0.,-f.right.x);
    let suit=f.bulb.w>0. && f.sheet.x>.5;
    let e=f.edge.xyz-q.point.xyz;
    let axis=select(rimDir*0.898794+vec3f(0.,0.438371,0.),normalize(e),suit);
    let edgeIntensity=select(f.rim,f.flux.y*sq(saturate(1.-length(e)/max(.01,f.edge.w))),suit);
    let rim = illuminate(q.tangent.xyz,f.eye,axis,
        select(vec3f(.74,.86,1.),vec3f(1.,.89,.78),suit)*edgeIntensity*hemisphere(n,axis),t,1.,o);
    var lightsOut=Lobes(key.diffuse+rim.diffuse+vec3f(0.92,0.97,1.)*f.fill*(0.52+0.48*t),
        key.reflection+rim.reflection, key.transmission+rim.transmission);
    if(suit){
        let d=f.box.xyz-q.point.xyz;
        let intensity=f.flux.x*sq(saturate(1.-length(d)/f.box.w));
        let dir=normalize(d);
        let l=illuminate(q.tangent.xyz,f.eye,dir,f.tint*intensity*hemisphere(n,dir),t,vis,o);
        lightsOut.diffuse+=l.diffuse;
        lightsOut.reflection+=l.reflection;
        lightsOut.transmission+=l.transmission;
    }
    if(f.point.w>0.){
        let delta=f.point.xyz-q.point.xyz;
        let dist=max(.00001,length(delta));
        let intensity=f.point.w*pow(saturate(1.-dist/f.bulb.w),2.);
        let l=illuminate(q.tangent.xyz,f.eye,delta/dist,f.bulb.rgb*intensity*hemisphere(n,delta/dist),t,1.,o);
        lightsOut.diffuse+=l.diffuse;
        lightsOut.reflection+=l.reflection;
        lightsOut.transmission+=l.transmission;
    }
    return finishHair(q,q.clip,lightsOut,n);
}
@vertex fn worldStrand(@builtin(vertex_index) i:u32, @builtin(instance_index) instance:u32) -> LitHair {
    // Tips first so they occlude the denser base early.
    let q = cameraCurve(i,instance,true);
    var out: LitHair;
    if (q.clip.z == 3.) { out.clip = q.clip; return out; }
    let center = pose.model * vec4f(q.point.xyz,1.);
    let tangent = normalize((pose.model * vec4f(q.tangent.xyz,0.)).xyz);
    let eye = normalize(camera.position - center.xyz);
    let side = cross(eye,tangent);
    let t = q.point.w;
    let root = roots[q.id];
    let width = max(0.62 * sqrt(f.widthFactor) / f.span, f.widthFactor * f.width * root.material.w * (1. - f.taper * mix(pow(t,2.1),t,f.flux.z)));
    let offset = side * inverseSqrt(max(1.e-8,dot(side,side))) * q.tangent.w * q.fade * 0.5 * width * length(pose.model[0].xyz);
    let clip = camera.vp * (center + vec4f(offset,0.));
    let o = optics(root);
    var n=vec3f(0.);
    if(f.sheet.x>.5){n=normalize((pose.model*vec4f(anchors[q.id].normal.xyz,0.)).xyz);}
    var l = Lobes(lights.ambient * lights.intensity * (0.52+0.48*t), vec3f(0.), vec3f(0.));
    for(var j=0u;j<lights.suns;j++){
        let sun = lights.sun[j];
        var vis = 1.;
        if(j==0u && f.shadow>0.) { vis=visibility(q.point.xyz); }
        if(sun.pad>.5){continue;}
        let a = illuminate(tangent,eye,sun.direction,sun.color*sun.intensity*hemisphere(n,sun.direction),t,vis,o);
        l.diffuse += a.diffuse;
        l.reflection += a.reflection;
        l.transmission += a.transmission;
    }
    out=finishHair(q,clip,l,n);
    out.p=center.xyz;
    out.tangent=tangent;
    if(lights.suns>0u && lights.sun[0].pad>.5 && f.shadow>0.){out.direct=visibility(q.point.xyz);}
    return out;
}
fn dyedColor(input: LitHair) -> vec3f {
    let u = clamp(input.diffuse.w,0.,1.)*31.;
    let index = input.id*32u+u32(u);
    let a = unpack4x8unorm(dye[index]).rgb;
    let b = unpack4x8unorm(dye[min(index+1u,input.id*32u+31u)]).rgb;
    let pigment = pow(mix(a,b,fract(u)),vec3f(1.1));
    var c = (input.diffuse.rgb*pigment+input.transmission)*pigment+input.reflection.rgb;
    // A broad lock has a brighter ridge and deeper valleys where fibres
    // overlap. Keep the modulation fixed to the ribbon as the camera moves.
    let length=select(1.,smoothstep(8.,38.,roots[input.id].origin.z),f.sheet.x>.5);
    c *= mix(.977-.136*sq(input.reflection.w),1.+.137*f.flux.z-(.20+.627*f.flux.z)*sq(input.reflection.w),length);
    let lit=c*(1.+c*0.16)/(1.+c*0.67);
    if(f.sheet.x<.5){return lit;}
    // Compress the brightest tufts together so cream pile keeps its
    // weave and saturated tips retain their hue under a rim light.
    let peak=max(max(lit.r,lit.g),lit.b);
    let excess=max(0.,peak-.68);
    return lit*((peak-excess+excess/(1.+excess*2.56))/max(.000001,peak));
}
fn addLight(s:ptr<function,LitHair>, axis:vec3f, rgb:vec3f, vis:f32) {
    let x=*s;
    let root=roots[x.id];
    let o=optics(root);
    let t=x.diffuse.a;
    let l=illuminate(normalize(x.tangent),normalize(camera.position-x.p),axis,rgb*hemisphere(x.support.xyz,axis),t,vis,o);
    let short=select(0.,1.-smoothstep(8.,39.,root.origin.z),f.sheet.x>.5);
    let gain=mix(mix(.19+.81*sqrt(max(0.,t)),.143+1.01*t,f.flux.z),.66+.295*t,short)*f.exposure;
    (*s).diffuse+=vec4f(l.diffuse*gain*x.support.w,0.);
    (*s).reflection+=vec4f(l.reflection*gain,0.);
    (*s).transmission+=l.transmission*gain*sqrt(x.support.w);
}
@fragment fn worldShade(input:LitHair) -> @location(0) vec4f {
    var s=input;
    for(var j=0u;j<lights.suns;j++){
        let sun=lights.sun[j];
        if(sun.pad<.5){continue;}
        let axis=sun.direction;
        let d=weSunShadow(sun.pad,s.p,axis);
        let vis=select(1.,s.direct,j==0u)*mix(1.,d,f.shadow);
        addLight(&s,axis,sun.color*sun.intensity,vis);
    }
    var it=weNearby(input.clip);
    loop{
        let index=weNext(&it);
        if(index==WE_END){break;}
        let lamp=weLights[index];
        let delta=lamp.position-s.p;
        let d=length(delta);
        if(d>=lamp.range){continue;}
        let axis=delta/max(d,.00001);
        let flux=sq(1.-d/lamp.range)*weCone(lamp,axis);
        addLight(&s,axis,lamp.color*lamp.intensity*flux,weShadow(lamp,s.p,axis));
    }
    if(weDebugLights()){return vec4f(weLightHeatmap(input.clip),1.);}
    return vec4f(dyedColor(s),1.);
}
@fragment fn shade(input:LitHair) -> @location(0) vec4f {
    return vec4f(pow(dyedColor(input),vec3f(1./2.2)),1.);
}
