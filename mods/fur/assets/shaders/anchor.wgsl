// Resolve UVs against the same triangles used by picking and the skin mesh.
// Only geometry, guide geometry and physical length invalidate this pass.
struct Grid { columns:u32, rows:u32, stride:u32, count:u32, lengthScale:f32 }
struct Basis { point:vec4f, normal:vec4f, tangent:vec4f }
struct Anchor { basis:Basis, edges:vec4u }
struct Hit { basis:Basis, edges:vec4u, face:vec3f, indices:vec3u }
struct Root { origin:vec4f, groom:vec4f, lock:vec4f, material:vec4f, rng:vec4f }
@group(0) @binding(0) var<uniform> grid:Grid;
@group(0) @binding(1) var<storage,read> mesh:array<f32>;
@group(0) @binding(2) var<storage,read> roots:array<Root>;
@group(0) @binding(3) var<storage,read_write> frames:array<Anchor>;

fn safe(v:vec3f, fallback:vec3f) -> vec3f {
    let l=dot(v,v);
    return select(fallback,v*inverseSqrt(max(l,1.e-14)),l>1.e-14);
}
fn xyz(i:u32) -> vec3f { return vec3f(mesh[i],mesh[i+1u],mesh[i+2u]); }
fn vertex(i:u32) -> Basis {
    return Basis(vec4f(xyz(i),mesh[i+3u]),vec4f(xyz(i+4u),mesh[i+7u]),vec4f(xyz(i+8u),0.));
}
fn basis(a:Basis,b:Basis,c:Basis,w:vec2f) -> Basis {
    let q=1.-w.x-w.y;
    let p=a.point.xyz*q+b.point.xyz*w.x+c.point.xyz*w.y;
    let n=safe(a.normal.xyz*q+b.normal.xyz*w.x+c.normal.xyz*w.y,a.normal.xyz);
    let t=a.tangent.xyz*q+b.tangent.xyz*w.x+c.tangent.xyz*w.y;
    return Basis(vec4f(p,1.),vec4f(n,0.),vec4f(safe(t-dot(n,t)*n,a.tangent.xyz),0.));
}
fn uv(v:Basis,last:bool) -> vec2f {
    return vec2f(select(v.point.w,1.,last && v.point.w==0.),v.normal.w);
}
fn cross2(a:vec2f,b:vec2f) -> f32 {return a.x*b.y-a.y*b.x;}
fn address(i:u32) -> u32 {
    let id=u32(mesh[i]);
    return 4u+12u*select(id,id&32767u,mesh[3]<0.);
}
fn corner(i:u32,cell:vec2u,extent:vec2u) -> vec2f {
    let p=u32(mesh[i])>>15u;
    return (vec2f(cell)+vec2f(f32(p%17u),f32(p/17u))/16.)/vec2f(extent);
}
fn resolve(pos:vec2f) -> Hit {
    let extent=vec2u(grid.columns,grid.rows);
    let scaled=pos*vec2f(extent);
    let cell=min(vec2u(scaled),extent-1u);
    let f=scaled-vec2f(cell);
    if(grid.stride!=0u) {
        // Regular legacy baked meshes have no directory or bounds tree.
        let upper=f.x+f.y>1.;
        let a=cell.y*grid.stride+cell.x;
        let b=cell.y*grid.stride+((cell.x+1u)%grid.stride);
        return Hit(basis(vertex(12u*select(a,b+grid.stride,upper)),vertex(12u*b),
            vertex(12u*(a+grid.stride)),select(f,1.-f.yx,upper)),vec4u(),vec3f(),vec3u());
    }
    let d=u32(mesh[0])+2u*(cell.x+cell.y*grid.columns);
    let n=u32(mesh[d]);
    let sub=min(vec2u(f*f32(n)),vec2u(n-1u));
    let index=u32(mesh[d+1u])+sub.x+sub.y*n;
    let last=cell.x+1u==grid.columns;
    let end=min(u32(mesh[index+1u]),arrayLength(&mesh));
    for(var i=u32(mesh[index]);i<end;i+=3u) {
        let a=vertex(address(i));
        let b=vertex(address(i+1u));
        let c=vertex(address(i+2u));
        var origin=uv(a,last);
        var u=uv(b,last)-origin;
        var v=uv(c,last)-origin;
        if(mesh[3]<0.){
            origin=corner(i,cell,extent);
            u=corner(i+1u,cell,extent)-origin;
            v=corner(i+2u,cell,extent)-origin;
        }
        let diff=pos-origin;
        let w=vec2f(cross2(diff,v),cross2(u,diff))/cross2(u,v);
        if((all(w>=vec2f(-.0001)) && w.x+w.y<=1.0001) || i+3u>=end){
            var g=basis(a,b,c,w);
            let ab=b.point.xyz-a.point.xyz;
            let ac=c.point.xyz-a.point.xyz;
            let face=cross(ab,ac);
            let uvArea=abs(cross2(u,v));
            g.normal.w=length(face)/uvArea;
            g.tangent.w=min(1.,.004*inverseSqrt(uvArea));
            // Compact parent triangle and barycentrics for on-surface siblings.
            let edges=vec4u(pack2x16float(ab.xy),pack2x16float(vec2f(ab.z,ac.x)),
                pack2x16float(ac.yz),pack2x16float(w));
            let addresses=vec3u(address(i),address(i+1u),address(i+2u));
            return Hit(g,edges,safe(face,g.normal.xyz),(addresses-4u)/12u);
        }
    }
    return Hit();
}

// Segment/triangle intersection, two-sided. Ignore only the root's own
// zero-distance contact. A shaft pointing into its own face is rejected below.
fn contact(p:vec3f,delta:vec3f,a:vec3f,ab:vec3f,ac:vec3f) -> f32 {
    let h=cross(delta,ac);
    let det=dot(ab,h);
    if(abs(det)<1.e-13){return 2.;}
    let q=p-a;
    let s=cross(q,ab);
    let uvw=vec3f(dot(q,h),dot(delta,s),dot(ac,s))/det;
    if(min(uvw.x,uvw.y)< -.00001 || uvw.x+uvw.y>1.00001 || uvw.z<=.0001 || uvw.z>1.) {return 2.;}
    return uvw.z;
}
fn cutoff(root:Root,g:Basis,face:vec3f) -> f32 {
    let len=root.origin.z*grid.lengthScale;
    let slope=root.groom.xy;
    let h=inverseSqrt(1.+dot(slope,slope));
    let lean=slope*h;
    let bow=.36*length(lean);
    let seed=root.lock.w;
    let wave0=vec2f(sin(seed),cos(seed));
    let lock=root.lock.yz*root.lock.x*min(1.,len*9.);
    let frame=mat3x3f(g.tangent.xyz,g.normal.xyz,cross(g.tangent.xyz,g.normal.xyz));
    var points:array<vec3f,5>;
    points[0]=g.point.xyz;
    var lo=points[0];
    var hi=lo;
    for(var j=1u;j<=4u;j++){
        let t=.25*f32(j);
        let a=seed+3.14159*(1.15+root.rng.w*.85)*t;
        let b=seed*3.+t*13.;
        let drift=root.groom.z*.212*(vec2f(sin(a),cos(a))-wave0)+root.groom.w*.076*t*vec2f(cos(b),sin(b));
        let xz=len*(lean*t*(.69+.31*t)+drift)+lock*t*t;
        points[j]=points[0]+frame*vec3f(xz.x,len*t*(h+bow*(1.-t)),xz.y);
        lo=min(lo,points[j]);
        hi=max(hi,points[j]);
    }
    if(dot(face,points[1]-points[0])<=0.){return 0.;}
    // One stackless tree walk for all four segments. The skip pointer
    // jumps over an entire subtree when its bounds miss the curve.
    var stop=1.;
    let end=min(u32(mesh[2]),arrayLength(&mesh));
    var node=u32(mesh[1]);
    while(node<end){
        let first=u32(mesh[node+3u]);
        let next=u32(mesh[node+7u]);
        let overlaps=all(lo<=xyz(node+4u)) && all(hi>=xyz(node));
        if(first==0u && !overlaps){node=max(node+8u,next);continue;}
        node+=8u;
        if(!overlaps || first==0u){continue;}
        for(var i=first;i<min(next,end);i+=3u){
            let a=xyz(address(i));
            let ab=xyz(address(i+1u))-a;
            let ac=xyz(address(i+2u))-a;
            for(var j=0u;j<4u;j++){
                let hit=contact(points[j],points[j+1u]-points[j],a,ab,ac);
                if(hit<=1.){stop=min(stop,max(0.,.25*(f32(j)+hit)-.012));break;}
            }
        }
    }
    return stop;
}
@compute @workgroup_size(64)
fn anchor(@builtin(global_invocation_id) gid:vec3u) {
    let k=gid.x;
    if(k>=grid.count){return;}
    let root=roots[k];
    let hit=resolve(saturate(root.origin.xy+.5));
    var g=hit.basis;
    if(grid.stride==0u) {g.point.w=cutoff(root,g,hit.face);}
    frames[k]=Anchor(g,hit.edges);
}

// Immutable topology permits resolving a guide once. Retain the three
// welded vertex IDs and barycentrics, never a blended skin weight at a root.
struct Binding { indices:vec3u, bary:u32, stop:f32, area:f32, radius:f32, pad:f32 }
@group(0) @binding(3) var<storage,read_write> bindings:array<Binding>;
@compute @workgroup_size(64)
fn bindGuides(@builtin(global_invocation_id) gid:vec3u) {
    let k=gid.x;
    if(k>=grid.count){return;}
    let r=roots[k];
    let hit=resolve(saturate(r.origin.xy+.5));
    let g=hit.basis;
    bindings[k]=Binding(hit.indices,hit.edges.w,cutoff(r,g,hit.face),g.normal.w,g.tangent.w,0.);
}
