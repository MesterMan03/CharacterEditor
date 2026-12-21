// The same 48-byte output is a vertex stream and the source of posed guide frames.
// Each actor writes its own buffers. Geometry, bindings and dye are shared by clones.
struct Vertex {
    position:vec3f, color:f32,
    material:f32, nx:f32, ny:f32, nz:f32,
    tangent:vec3f, weights:u32,
}
struct Palette {
    joint:array<mat4x4f,128>,
    body:u32, start:u32, end:u32, pad:u32,
}
@group(0) @binding(0) var<uniform> palette:Palette;
@group(0) @binding(1) var<storage,read> rest:array<Vertex>;
@group(0) @binding(2) var<storage,read_write> posed:array<Vertex>;
@group(0) @binding(3) var<storage,read_write> pile:array<f32>;

fn normal(v:Vertex)->vec3f { return vec3f(v.nx,v.ny,v.nz); }
fn unit(v:vec3f,fallback:vec3f)->vec3f {
    let l=dot(v,v);
    return select(fallback, v*inverseSqrt(max(1.e-14,l)),l>1.e-14);
}
// The octahedral nap direction is packed into the material code. Always
// rotate from the rest record to avoid quantisation drift while playing.
fn nap(value:f32,m:mat4x4f)->f32{
    if(value> -2097152.){return value;}
    let code=u32(-value)-2097152u;
    var xy=vec2f(vec2u(code,code>>8u)&vec2u(255u))/127.5-1.;
    let z=1.-abs(xy.x)-abs(xy.y);
    xy+=sign(xy)*min(z,0.);
    let r=(m*vec4f(xy,z,0.)).xyz;
    let v=r/max(dot(abs(r),vec3f(1.)),.000001);
    let p=select(v.xy,select(vec2f(-1.),vec2f(1.),v.xy>=vec2f())*(1.-abs(v.yx)),v.z<0.);
    let q=vec2u(round(127.5+127.5*p));
    return -f32(2097152u+(code&0xffff0000u)+q.x+256u*q.y);
}
@compute @workgroup_size(64)
fn skin(@builtin(global_invocation_id) id:vec3u){
    let i=id.x;
    if(i>=arrayLength(&rest)){return;}
    let v=rest[i];
    let w=v.weights;
    let t=f32(w>>16u)/255.;
    let m=palette.joint[w&255u]*(1.-t)+palette.joint[(w>>8u)&255u]*t;
    let p=(m*vec4f(v.position,1.)).xyz;
    let n=unit((m*vec4f(normal(v),0.)).xyz,normal(v));
    let axis=(m*vec4f(v.tangent,0.)).xyz;
    let code=nap(v.material,m);
    posed[i]=Vertex(p,v.color,code,n.x,n.y,n.z,axis,w);
    if(i>=palette.body && i<palette.end){
        let at=palette.start+8u*(i-palette.body);
        // Edited vertices point to an extended record. Its first word
        // is the comb code and the pointer itself must remain unchanged.
        let record=pile[at+4u];
        let dest=select(at+4u,u32(record),record>=f32(palette.start+8u*(palette.end-palette.body)));
        pile[at]=p.x; pile[at+1u]=p.y; pile[at+2u]=p.z;
        pile[dest]=code;
        pile[at+5u]=n.x; pile[at+6u]=n.y; pile[at+7u]=n.z;
    }
}

struct Binding { indices:vec3u, bary:u32, stop:f32, area:f32, radius:f32, pad:f32 }
struct Anchor { point:vec4f, normal:vec4f, tangent:vec4f, edges:vec4u }
@group(0) @binding(0) var<storage,read> vertices:array<Vertex>;
@group(0) @binding(1) var<storage,read> anchors:array<Binding>;
@group(0) @binding(2) var<storage,read_write> frames:array<Anchor>;

@compute @workgroup_size(64)
fn attach(@builtin(global_invocation_id) id:vec3u){
    let i=id.x;
    // The draw prefix never references an anchor beyond this actor's LOD.
    if(i>=arrayLength(&frames) || i>=arrayLength(&anchors)){return;}
    let h=anchors[i];
    let w=unpack2x16float(h.bary);
    let q=1.-w.x-w.y;
    let a=vertices[h.indices.x];
    let b=vertices[h.indices.y];
    let c=vertices[h.indices.z];
    let ab=b.position-a.position;
    let ac=c.position-a.position;
    let p=a.position+ab*w.x+ac*w.y;
    let n=unit(normal(a)*q+normal(b)*w.x+normal(c)*w.y,normal(a));
    let axis=a.tangent*q+b.tangent*w.x+c.tangent*w.y;
    let t=unit(axis-dot(axis,n)*n,a.tangent);
    let edges=vec4u(pack2x16float(ab.xy),pack2x16float(vec2f(ab.z,ac.x)),pack2x16float(ac.yz),h.bary);
    frames[i]=Anchor(vec4f(p,h.stop),vec4f(n,h.area),vec4f(t,h.radius),edges);
}
