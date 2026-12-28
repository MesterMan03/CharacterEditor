// whatever:clustered
// Character skin and auxiliary indexed meshes. The UV pair carries a
// lossless sRGB triplet and a material code or packed eye coordinates.
struct Camera { vp:mat4x4f, position:vec3f, pad:f32, params:array<vec4f,2> }
struct Sun { direction:vec3f, pad:f32, color:vec3f, intensity:f32 }
struct Lamp { position:vec3f, range:f32, color:vec3f, intensity:f32 }
struct Lights {
    ambient:vec3f, intensity:f32, suns:u32, lamps:u32, pad:vec2u,
    sun:array<Sun,4>, lamp:array<Lamp,8>,
}
@group(0) @binding(0) var<uniform> camera:Camera;
@group(2) @binding(0) var<uniform> lights:Lights;
struct Vertex {
    @builtin(position) clip:vec4f,
    @location(0) p:vec3f,
    @location(1) n:vec3f,
    @location(2) dye:vec3f,
    @location(3) uv:vec2f,
    @location(4) @interpolate(flat) kind:u32,
}
fn materialVertex(clip:vec4f,p:vec3f,n:vec3f,uv:vec2f)->Vertex {
    let color=unpack4x8unorm(u32(uv.x)).bgr;
    var kind=u32(-uv.y);
    let code=u32(round(fract(-uv.y)*8.));
    var coord=vec2f(f32(code&1u),f32(code>>1u));
    // Fractional trim codes share the existing eight-float vertex stream.
    if(kind==3u && code>0u) {
        let q = code - 1u;
        return Vertex(clip,p,n,pow(color,vec3f(2.2)),vec2f(f32(q&1u),f32(q>>1u)),17u);
    }
    if(kind==5u && code>0u) {
        return Vertex(clip,p,n,pow(color,vec3f(2.2)),coord,select(16u,18u,code==2u));
    }
    if(kind==4u && code==1u) {
        return Vertex(clip,p,n,pow(color,vec3f(2.2)),coord,19u);
    }
    if(kind==7u){
        let a=vec3f(1.)-min(abs(vec3f(uv.x)-vec3f(0.,1.,2.)),vec3f(1.));
        let b=vec2f(1.)-min(abs(vec2f(uv.x)-vec2f(3.,4.)),vec2f(1.));
        return Vertex(clip,p,n,a,b,kind);
    }
    if(kind>=2097152u){kind=2u;}
    if(kind>=8u){
        let k=kind-8u;
        kind=8u+(k>>18u);
        if(code==4u){kind=20u;}
        if(code==2u){kind=21u;}
        coord=vec2f(f32(k&511u),f32((k>>9u)&511u));
        coord=select(coord*(2./511.)-1.,(coord-256.)/73.,kind==10u||kind==11u);
    }
    return Vertex(clip,p,n,pow(color,vec3f(2.2)),coord,kind);
}
@vertex fn vs_main(@location(0) p:vec3f,@location(1) uv:vec2f,@location(2) n:vec3f)->Vertex{
    return materialVertex(camera.vp*vec4f(p,1.),p,n,uv);
}
@group(1) @binding(0) var<uniform> actorModel:mat4x4f;
@vertex fn actorSheet(@location(0) p:vec3f,@location(1) uv:vec2f,@location(2) n:vec3f)->Vertex{
    let world=actorModel*vec4f(p,1.);
    return materialVertex(camera.vp*world,world.xyz,(actorModel*vec4f(n,0.)).xyz,uv);
}
fn hash(p:vec3f)->f32{
    var q=fract(p*.1031);
    q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
}
struct Lighting{ fill:vec3f, rim:vec3f, shine:vec3f }
// Printed suit lenses use a local pupil frame so the motif follows the
// curvature of the inset. No view-dependent billboard or eye texture.
fn insetEye(uv:vec2f,tint:vec3f,heart:bool,light:Lighting,fw:f32)->vec3f{
    let d=length(uv);
    let lower=smoothstep(-.44,.851,-uv.y);
    let ecc=length((uv-vec2f(.596,.03))*vec2f(.625,.842));
    let white=mix(vec3f(1.06,1.026,1.024),vec3f(.126,.102,.081),smoothstep(.51,1.163,ecc));
    let base=mix(tint*.091+vec3f(.018,.018,.022),tint*1.43+vec3f(.169,.125,.037),lower);
    let edge=smoothstep(.773,1.,d);
    var iris=mix(base,base*.15,edge);
    let inner=1.-smoothstep(.436,.594,d);
    iris=mix(iris,vec3f(.023,.02,.019)+.022*tint,inner);
    iris*=1.-.61*smoothstep(.635,.967,d);
    let a=atan2(uv.x,uv.y+.00001);
    let star=1.-smoothstep(.266,.375,d-.069*cos(5.*a));
    iris+=star*vec3f(.128,.087,.045);
    if(heart){
        iris=tint*(.215+1.18*lower)+vec3f(.016,.017,.075);
        iris*=mix(1.,.32,edge);
        iris=mix(iris,tint*.113,1.-smoothstep(.427,.75,d));
        let h=vec2f(abs(uv.x),uv.y+.027);
        let top=length(h-vec2f(.193,.079))-.239;
        let point=h.x*.754-.535*h.y-.211;
        let love=1.-smoothstep(-.051-fw,.051+fw,min(top,max(point,h.y)));
        iris=mix(iris,tint*.601+vec3f(.018,.021,.036),love);
    }
    let band=select(.16-.039*uv.x+.451*uv.x*uv.x,.232-.202*uv.x+.086*uv.x*uv.x,heart);
    let arc=(1.-smoothstep(.007,.02+fw,abs(uv.y+band)))*(1.-smoothstep(.54,.94,d));
    let sheen=(.531*arc+.102*(1.-smoothstep(.0,.16+fw,abs(uv.y+band))))*(1.-smoothstep(.419,.991,d));
    let fade=smoothstep(.956-fw,1.054+fw,d);
    let c=mix(iris,white*mix(.295,1.,smoothstep(.61,.88,1.-uv.y*.243)),fade);
    return (c+sheen)*(.86+.245*light.fill)+light.shine*.038;
}
fn lamp(n:vec3f,v:vec3f,l:vec3f,rgb:vec3f)->Lighting{
    let nl=dot(n,l);
    let h=saturate(dot(n,normalize(v+l)));
    let diffuse=pow(saturate(.816*nl+.184),1.17);
    return Lighting(rgb*diffuse,rgb*saturate(nl+.27),rgb*(.28*pow(h,23.)+.69*pow(h,79.)));
}
fn inkEye(s:Vertex,n:vec3f,v:vec3f,illum:Lighting)->vec3f {
    let uv=s.uv;
    let d=length(uv*vec2f(1.22,.9));
    let fw=max(.007,fwidth(d));
    let cell=uv*vec2f(16.,17.);
    let mask=1.-smoothstep(.18,.54,max(fwidth(cell).x,fwidth(cell).y));
    if(s.kind>=12u){
        // Convex acrylic and printed buckram share an iris, a rolled dark
        // limbus and highlights in one light direction across both eyes.
        let facets=s.kind==20u;
        let buckram=s.kind==21u;
        let glass=s.kind==12u||facets;
        let bead=s.kind==15u;
        let dome=glass||bead;
        let r=length(uv*select(vec2f(1.34,.9),vec2f(1.06,1.),dome));
        let limbus=select(.773,.953,dome);
        let edge=vec3f(.009,.005,.014);
        let ring=select(.48,select(.624,.83,bead),dome);
        let theta=atan2(uv.x,uv.y);
        let spokes=.089*sin(theta*38.+r*5.)+.043*sin(theta*67.-r*13.);
        let spoke=.903+spokes*(1.-smoothstep(.017,.056,fw));
        let lower=smoothstep(-.48,.76,-uv.y);
        let rim=smoothstep(ring-.01,ring+.088,r)*(1.-smoothstep(limbus-.162,limbus,r));
        let base=select(s.dye,s.dye*.26,bead);
        // A darker upper third reads as a shadow cast by the foam lid.
        // Leave the lower crescent translucent, with a second coloured
        // rim just inside the iris. Fade the print at thumbnail scale.
        let lid=1.-smoothstep(-.032,.841,uv.y+.23*uv.x*uv.x);
        let bounce=smoothstep(.04,.691,-uv.y);
        let crescent=bounce*(1.-smoothstep(.015,.102,abs(r-limbus+.143)));
        let glint=mix(sqrt(base),vec3f(.98,.89,.82),.19);
        let hue=base*(.19+1.22*lower)*spoke+glint*(.085*lower+.322*crescent);
        let pupil=edge+.016*base+vec3f(.018,.012,.023)*bounce;
        let corners=smoothstep(.77,1.35,length(uv*vec2f(1.156,.88)));
        let white=mix(vec3f(.433,.389,.464),vec3f(.933,.894,.847),lid)*(1.-.323*corners);
        var lens=mix(pupil,hue,rim);
        if(!dome){lens=mix(lens,white,smoothstep(limbus-fw,limbus+fw,r));}
        let grain=1.-smoothstep(.17,.28,length(fract(cell)-.5));
        lens*=1.-select(.17,.031,dome)*mask*grain;
        lens*=(.55+.428*illum.fill)*(.852+.148*lid);
        // The soft upper reflection follows the lens. The two tiny
        // reflected softboxes stay above the pupil even at reduced LOD.
        let glow=1.-smoothstep(.082,.57,length((uv-vec2f(-.053,.485))*vec2f(.77,1.56)));
        let broad=1.-smoothstep(.048,.171,abs(uv.y-.337+.408*uv.x*uv.x));
        let reflection=glow*.77+broad*(1.-smoothstep(.08,.674,r))*.496;
        lens+=vec3f(.097,.12,.166)*reflection + illum.shine*select(.046,.119,dome);
        let radius=select(.13,.154,s.kind==14u);
        let box=uv-vec2f(-.239,.289);
        let spot=1.-smoothstep(radius-fw,radius+.009+fw,length(vec2f(box.x+.094*box.y,box.y*.92)));
        let spark=1.-smoothstep(.043-fw,.058+fw,length(uv-vec2f(-.048,.443)));
        let bottom=1.-smoothstep(.033-fw,.066+fw,length(uv-vec2f(.288,-.437)));
        if(facets){
            // Two offset grids describe a hexagonal array of caps. Each
            // cap catches a slightly different glint under the clear coat.
            let st=uv*vec2f(8.7,9.3);
            let period=vec2f(1.,1.7320508);
            let a=(fract(st/period)-.5)*period;
            let b=(fract(st/period+.5)-.5)*period;
            let q=select(a,b,dot(b,b)<dot(a,a));
            let cellId=st-q;
            let dist=max(abs(q.x),dot(abs(q),vec2f(.5,.8660254)));
            let fade=1.-smoothstep(.017,.068,fw);
            let seam=smoothstep(.424,.501,dist);
            let sparklet=1.-smoothstep(.057,.317,length(q-vec2f(-.125,.167)));
            let variation=fract(sin(dot(cellId,vec2f(65.39,17.92)))*3658.12);
            lens*=(1.-fade*(.372*seam+.174*variation));
            lens+=fade*(.031+.176*variation)*sparklet*(.153+sqrt(s.dye))*(.36+rim);
            lens+=sqrt(s.dye)*(.167*lower+.086)*(1.-smoothstep(.633,1.21,r));
        }
        if(buckram){
            // Screen-printed, flat pupils and a second cut-out at the
            // lower rim. Resolve the open weave only at close range.
            let weave=fract(uv*vec2f(22.,20.))-.5;
            let holes=1.-smoothstep(.202,.349,length(weave));
            let fill=mix(edge,base*(.399+.756*lower),rim);
            let print=mix(fill,white,mix(.16,1.,lid)*smoothstep(limbus-fw,limbus+fw,r));
            let flash=1.-smoothstep(.117-fw,.12+fw,length(uv-vec2f(-.251,.334)));
            let streak=1.-smoothstep(.026-fw,.037+fw,abs(uv.y+.527-.358*uv.x*uv.x));
            let gleam=flash+streak*(1.-smoothstep(.127,.294,abs(uv.x-.039)));
            return mix(print,vec3f(1.),saturate(gleam))*(.65+.342*illum.fill)*(1.-.47*mask*holes);
        }
        return mix(lens,vec3f(1.),saturate(spot+.89*spark+.734*bottom));
    }
    if(s.kind>=10u){return insetEye(uv,s.dye,s.kind==11u,illum,fw);}
    let blink=1.-smoothstep(.65,.98,uv.y);
    let white=vec3f(.917,.881,.849)*(.846+.154*blink);
    let spoke=.93+.07*sin(atan2(uv.y,uv.x)*33.+d*6.);
    var iris=s.dye*(.77-.68*uv.y)*spoke;
    iris+=(.26*s.dye+vec3f(.035,.033,.042))*smoothstep(.09,.59,-uv.y);
    let dark=vec3f(.009,.006,.016);
    iris=mix(dark,iris,smoothstep(.405-fw,.41+fw,d));
    iris=mix(iris,dark,smoothstep(.624-fw,.65+fw,d));
    var color=mix(iris,white,smoothstep(.711-fw,.72+fw,d));
    let weave=length(fract(cell)-.5);
    color*=1.-.32*mask*(1.-smoothstep(.18,.27,weave));
    color*=.37+.51*illum.fill;
    if(s.kind==9u){
        let edge=length(uv-vec2f(.206,0.));
        let lid=mix(.201,1.,smoothstep(-.859,.031,-uv.y));
        let socket=1.-.693*smoothstep(.553,1.,edge);
        let arc=1.-smoothstep(.035,.084,abs(uv.y+.243+.73*uv.x*uv.x));
        color*=lid*socket;
        color+=vec3f(.153,.102,.083)*arc*(1.-smoothstep(.22,.341,d));
    }
    let spot=1.-smoothstep(.075,.099,length(uv-vec2f(-.165,.231)));
    let glint=1.-smoothstep(.032,.05,length(uv-vec2f(.162,-.249)));
    color+=illum.shine*.061+vec3f(.095,.072,.12)*pow(1.-saturate(dot(n,v)),3.);
    return mix(color,vec3f(1.),saturate(spot+glint*.75)*select(1.,.35,s.kind==9u));
}
fn triangleLines(weights:vec3f)->f32{
    let d=fwidth(weights);
    let width=select(vec3f(2.),abs(weights)/max(d,vec3f(1e-6)),d>vec3f(1e-6));
    return min(width.x,min(width.y,width.z));
}
// Broad studio strip lights reflected by a polished convex surface.
// The highlights travel over the curved shell as the camera moves.
fn gloss(s:Vertex,n:vec3f,v:vec3f,illum:Lighting,edge:f32)->vec3f{
    let r=reflect(-v,n);
    let uv=vec2f(atan2(r.x,r.z+.00001),r.y);
    let glass=s.kind==16u;
    let u=uv.x+.31*uv.y;
    let w=uv.y+.082*cos(u*1.6);
    let top=(1.-smoothstep(.056,.076,abs(w-.871)))*(1.-smoothstep(.78,.89,abs(u+.51)));
    let strip=(1.-smoothstep(.031,.061,abs(u-1.11)))*(1.-smoothstep(.4,.506,abs(w-.34)));
    let left=(1.-smoothstep(.115,.148,abs(u+1.246)))*(1.-smoothstep(.356,.428,abs(w-.329)));
    let lower=1.-smoothstep(.063,.293,abs(w+.536));
    let horizon=smoothstep(.04,.43,w);
    let bounce=vec3f(.166,.216,.336)*horizon+vec3f(.043,.024,.094)*lower;
    let lamp=vec3f(.82,.88,1.)*(.324*top+.23*strip+.128*left);
    let lit=select(s.dye*(.248+.368*illum.fill),s.dye*(.398+.328*illum.fill),glass);
    let varnish=select(.16,.029,glass)+.237*edge;
    let metal=select(.231,.036,glass);
    return lit+varnish*bounce+lamp*select(.38,.159,glass)+metal*illum.shine+edge*vec3f(.123,.159,.229);
}
fn shade(s:Vertex,n:vec3f,v:vec3f,illum:Lighting,mode:f32)->vec3f {
    let edge=pow(1.-saturate(dot(n,v)),3.);
    let grain=hash(floor(s.p*vec3f(1130.,968.,1102.)));
    let wire=abs(fract(s.uv+.5)-.5)/max(fwidth(s.uv),vec2f(.00001));
    let last=1.-dot(s.dye,vec3f(1.))-s.uv.x-s.uv.y;
    let lines=min(triangleLines(s.dye),triangleLines(vec3f(s.uv,last)));
    let eye=inkEye(s,n,v,illum);
    let pitch=length(fwidth(s.uv));
    let diff=illum.fill;
    if(mode>0.5){
        var c=(vec3f(.395,.358,.565)*diff+.14*illum.shine+edge*vec3f(.173,.132,.28));
        if(mode>1.5&&s.kind==7u){c*=.32+.68*smoothstep(.12,.93,lines);}
        if(mode>1.5&&s.kind==1u){c*=.32+.68*smoothstep(.14,.94,min(wire.x,wire.y));}
        return c;
    }
    if(s.kind==16u||s.kind==19u){return gloss(s,n,v,illum,edge);}
    if(s.kind==18u){return s.dye*1.36+.134*sqrt(s.dye);}
    if(s.kind==17u){
        let d=distance(s.uv,vec2f(.5));
        let footprint=min(.33,.51*pitch);
        let core=1.-smoothstep(.352-footprint,.43+footprint,d);
        let haze=1.-smoothstep(.16,.702,d);
        let amount=mix(core,.63,smoothstep(.36,1.27,pitch));
        return s.dye*(.088+2.55*amount+.39*haze)+vec3f(.113,.176,.215)*amount+.005;
    }
    if(s.kind>=8u){return eye;}
    let metal=s.kind==4u;
    let strand=s.kind==6u;
    let pile=s.kind==2u||s.kind==5u||strand||(s.kind==1u && s.uv.y>1.5);
    let fuzz=select(select(1.,.72+.27*grain,pile),s.uv.x,strand);
    let spec=select(select(select(.011,.024,pile),.045,s.kind==5u),.91,metal);
    var c=s.dye*diff*fuzz;
    c+=illum.shine*spec*select(vec3f(1.),s.dye,metal||strand);
    c+=illum.rim*(.065+.53*s.dye)*edge*select(select(.29,.64,pile),.167,strand);
    if(pile){
        c+=sqrt(s.dye)*(.02+.014*grain)*select(1.,.32,strand);
    }
    // A soft shoulder keeps the cream panels readable under a bright key.
    let lit=c*(1.+.19*c)/(1.+.47*c);
    if(!pile){return lit;}
    let peak=max(max(lit.r,lit.g),lit.b);
    let excess=max(0.,peak-.68);
    return lit*((peak-excess+excess/(1.+excess*2.56))/max(.000001,peak));
}
@fragment fn fs_main(s:Vertex)->@location(0) vec4f{
    let n=normalize(s.n);
    let v=normalize(camera.position-s.p);
    var illum=Lighting(lights.ambient*lights.intensity*vec3f(.8,.78,.96),vec3f(0.),vec3f(0.));
    for(var i=0u;i<lights.suns;i++){
        let sun=lights.sun[i];
        let direct=weSunShadow(sun.pad,s.p,n);
        let d=lamp(n,v,sun.direction,sun.color*sun.intensity*direct);
        illum.fill+=d.fill;illum.rim+=d.rim;illum.shine+=d.shine;
    }
    var it=weNearby(s.clip);
    loop{
        let i=weNext(&it);
        if(i==WE_END){break;}
        let l=weLights[i];
        let delta=l.position-s.p;
        let dist=length(delta);
        if(dist>=l.range){continue;}
        let axis=delta/max(dist,1.e-5);
        let light=pow(1.-dist/l.range,2.)*weCone(l,axis)*weShadow(l,s.p,n);
        let d=lamp(n,v,axis,l.color*l.intensity*light);
        illum.fill+=d.fill;illum.rim+=d.rim;illum.shine+=d.shine;
    }
    illum.fill+=weBakedIrradiance(s.p,n);
    let lit=vec4f(shade(s,n,v,illum,select(0.,camera.params[0].a,camera.params[1].a== -999.)),1.);
    if(weDebugLights()){return vec4f(weLightHeatmap(s.clip),1.);}
    return lit;
}
struct Scale {
    span:f32, lengthScale:f32, density:f32, solo:f32,
    inspect:f32, width:f32, taper:f32, bundle:f32,
}
struct Print {
    right:vec3f, span:f32, up:vec3f, depth:f32, eye:vec3f, fill:f32,
    center:vec2f, size:vec2f, sun:vec3f, power:f32, tint:vec3f, rim:f32, base:vec3f, mode:f32,
    shadow:vec4f, point:vec4f, bulb:vec4f,
    box:vec4f, edge:vec4f, flux:vec4f, pile:Scale,
}
@group(1) @binding(0) var<uniform> photo:Print;
@vertex fn printSheet(@location(0) p:vec3f,@location(1) uv:vec2f,@location(2) n:vec3f)->Vertex{
    let xy=(vec2f(dot(p,photo.right),dot(p,photo.up))*photo.span+photo.center)*(2./photo.size)-1.;
    let clip=vec4f(xy,0.5-0.285*photo.depth*dot(p,photo.eye),1.);
    return materialVertex(clip,p,n,uv);
}
@group(1) @binding(1) var photoDepth:texture_depth_2d;
fn lightPoint(p:vec3f)->vec3f{
    let right=normalize(cross(vec3f(0.,1.,0.),photo.sun)+vec3f(0.0000001,0.,0.));
    let up=cross(photo.sun,right);
    return vec3f(dot(p,right)*photo.depth,dot(p,up)*photo.depth,.5-.285*photo.depth*dot(p,photo.sun));
}
@vertex fn printShadow(@location(0) p:vec3f)->@builtin(position) vec4f{
    return vec4f(lightPoint(p),1.);
}
@fragment fn depthOnly(){}
fn photoShadow(p:vec3f,n:vec3f)->f32{
    if (photo.mode>.5 || photo.shadow.x<=0.){return 1.;}
    let size=vec2f(textureDimensions(photoDepth));
    let l=lightPoint(p+n*1.7/(size.x*photo.depth));
    let uv=(l.xy*vec2f(.5,-.5)+.5)*size-.5;
    var sum=0.;
    for(var j=-1;j<=1;j++){
        for(var i=-1;i<=1;i++){
            let ij=clamp(vec2i(round(uv))+vec2i(i,j),vec2i(0),vec2i(size)-1);
            let w=textureLoad(photoDepth,ij,0);
            sum+=smoothstep(.00016,.00082,l.z-w);
        }
    }
    return 1.-sum*(photo.shadow.x/9.);
}
@fragment fn printShade(s:Vertex)->@location(0) vec4f{
    let n=normalize(s.n);
    let d=photo.box.xyz-s.p;
    let e=photo.edge.xyz-s.p;
    let vis=photoShadow(s.p,n);
    let sky=lamp(n,photo.eye,photo.sun,photo.tint*photo.power*vis);
    let key=lamp(n,photo.eye,normalize(d),photo.tint*photo.flux.x*pow(saturate(1.-length(d)/photo.box.w),2.)*vis);
    let back=lamp(n,photo.eye,normalize(e),vec3f(1.,.89,.78)*photo.flux.y*pow(saturate(1.-length(e)/photo.edge.w),2.));
    let delta=photo.point.xyz-s.p;
    let dist=max(.00001,length(delta));
    let intensity=photo.point.w*pow(saturate(1.-dist/max(.01,photo.bulb.w)),2.);
    let local=lamp(n,photo.eye,delta/dist,photo.bulb.rgb*intensity);
    let fill=vec3f(.74,.75,.93)*photo.fill;
    let illum=Lighting(fill+sky.fill+key.fill+back.fill+local.fill,sky.rim+key.rim+back.rim+local.rim,sky.shine+key.shine+back.shine+local.shine);
    let c=shade(s,n,photo.eye,illum,photo.mode);
    return vec4f(pow(max(c*photo.shadow.y,vec3f(0.)),vec3f(1./2.2)),1.);
}

// Combed pile on indexed surfaces, including sculpted and painted heads. The backing and strands
// share the material and both lighting paths, even in a standalone game.
struct Item { model:mat4x4f }
@group(1) @binding(0) var<uniform> scale:Scale;
@group(1) @binding(2) var<storage,read> table:array<f32>;
@group(1) @binding(1) var<uniform> item:Item;
fn random3(seed:u32)->vec3f{
    var a=seed*vec3u(1664525u,22695477u,1103515245u)+vec3u(1013904223u,17u,12345u);
    a^=a>>vec3u(16u);
    a*=vec3u(0x7feb352du);
    a^=a>>vec3u(15u);
    return vec3f(a)*(1./4294967296.);
}
struct Sample { p:vec3f,n:vec3f,comb:vec3f,color:vec3f,mm:f32,style:vec4f,groom:f32 }
fn pointAt(o:u32,t:f32,layer:u32)->Sample{
    let j=u32(table[o]);
    let a=vec3f(table[j],table[j+1u],table[j+2u]);
    var color=unpack4x8unorm(u32(table[j+3u])).bgr;
    let n=vec3f(table[j+5u],table[j+6u],table[j+7u]);
    var material=table[j+4u];
    if(material>0.){
        var b=u32(material);
        material=table[b];
        let flags=u32(table[b+8u]);
        if((flags&2u)!=0u){
            let offset=u32(table[b+9u+32u*(flags&1u)+layer]);
            if(offset!=0u){
                b=offset;
                color=unpack4x8unorm(u32(table[b])).bgr;
            }
        }
        if((u32(table[b+8u])&1u)!=0u){
            let k=b+9u+u32(round(t*31.));
            color=unpack4x8unorm(u32(table[k])).bgr;
        }
        if(table[b+1u]>=0.){
            let side=normalize(cross(select(vec3f(0.,1.,0.),vec3f(0.,0.,1.),abs(n.y)>.98),n));
            let dir=normalize(n+side*table[b+2u]+cross(n,side)*table[b+3u]);
            return Sample(a,n,dir,color,table[b+1u],
                vec4f(table[b+4u],table[b+5u],table[b+6u],table[b+7u]),1.);
        }
    }
    if(material> -2097152.){return Sample(a,n,n,color,0.,vec4f(0.,0.,0.,1.),1.);}
    let mat=u32(-material)-2097152u;
    let xy=vec2f(f32(mat&255u),f32((mat>>8u)&255u))*(2./255.)-1.;
    let z=1.-abs(xy.x)-abs(xy.y);
    let dir=normalize(vec3f(xy-sign(xy)*max(0.,-z),z));
    let mm=f32(mat>>16u);
    return Sample(a,n,dir,color,select(mm,mm-96.,mm>=96.),vec4f(0.,0.,0.,1.),select(0.,1.,mm>=96.));
}
struct Fiber { p:vec3f, n:vec3f, c:vec3f, k:f32 }
fn grow(i:u32,id:u32,axis:vec3f,settings:Scale)->Fiber {
    // An odd stride visits the entire distribution once every 16384 seeds.
    let detailed=i>=3u;
    let local=i-min(i,3u);
    let corner=local%6u;
    let high=corner==2u||corner==3u||corner==5u;
    let t=select(select(0.,1.,i==2u),(f32(local/6u)+select(0.,1.,high))*.125,detailed);
    let j=((id*10007u)&16383u)*3u+select(0u,49152u,detailed);
    // Choose once per root, independent of geometry tessellation, display
    // mode and active layer. All three corners sample the same layer.
    let noise=random3(id+72411u);
    let layer=select(select(0u,1u,noise.x>=.42),2u,noise.x>=.78);
    let a=pointAt(j,t,layer);
    let b=pointAt(j+1u,t,layer);
    let c=pointAt(j+2u,t,layer);
    let r=random3(id);
    let k=random3(id+15363u);
    let u=sqrt(r.x);
    let w=vec3f(1.-u,u*(1.-r.y),u*r.y);
    let n=normalize(a.n*w.x+b.n*w.y+c.n*w.z);
    let p=a.p*w.x+b.p*w.y+c.p*w.z;
    let comb=a.comb*w.x+b.comb*w.y+c.comb*w.z;
    let q=comb-n*dot(comb,n);
    // Keep a common lay within a lock instead of a smooth radial halo.
    let cell=p*123.;
    let lean=.091*sin(vec3f(dot(cell,vec3f(2.72,.54,.39)),dot(cell,vec3f(.19,2.31,.889)),dot(cell,vec3f(.63,.928,1.97))));
    let groom=dot(vec3f(a.groom,b.groom,c.groom),w)>.5;
    // A common tilt within a small tuft keeps the direction legible. Sparse
    // flyaways break the edges without turning the whole surface into noise.
    let tuft=vec3u(vec3i(floor(p*237.)));
    let lock=random3(tuft.x*1367137u+tuft.y*7127u+tuft.z);
    let scatter=select(.041,.194,k.z>.984);
    let combed=comb+lean*.51+.143*(lock-.5)+scatter*(k-.5)+n*max(.0,.052-dot(comb,n));
    let dir=normalize(select(q+lean+.391*(k-.5)+n*(.174+.324*r.z),combed,groom));
    let uncut=(a.mm*w.x+b.mm*w.y+c.mm*w.z)*settings.lengthScale;
    let mm=select(uncut,min(uncut,settings.inspect),settings.inspect>0.);
    let style=a.style*w.x+b.style*w.y+c.style*w.z;
    let lengthFactor=smoothstep(8.,38.,mm);
    let thickness=mix(.000488,.000816,lengthFactor)*(.73+.53*r.z);
    let width=max(select(.000306,thickness,groom)*settings.width*(.72+.30*settings.bundle),.591/settings.span)*max(1.,style.w);
    let side=cross(axis,dir);
    let across=side*inverseSqrt(max(.00001,dot(side,side)));
    let right=select(i==1u,corner==1u||corner==4u||corner==5u,detailed);
    let off=select(-1.,1.,right)*width*across;
    let reach=mm*select(.00071+.00076*k.z,.000861+.000222*k.z+.000091*lock.y,groom);
    var bend=style.z*(lock-.5)*t*t*.29;
    if(detailed){
        let s=normalize(cross(dir,select(vec3f(0.,1.,0.),vec3f(1.,0.,0.),abs(dir.y)>.94)));
        let phase=t*8.+lock.x*6.28;
        bend+=style.x*.16*(s*(sin(phase)-sin(lock.x*6.28))+cross(s,dir)*(cos(phase)-cos(lock.x*6.28)));
        bend+=style.y*.14*t*(random3(id+u32(round(t*8.))*401u)-.5);
    }
    let path=dir*t+bend;
    let strand=path+n*max(0.,.016*t-dot(path,n));
    let allowed=settings.solo<.5 || u32(settings.solo)==layer+1u;
    let present=allowed && noise.y<min(1.,style.w*settings.density) && mm>.025;
    let taper=select(1.-t,1.-t*settings.taper,detailed);
    let x=p+select(vec3f(0.),(off-.00008*n)*taper+reach*strand,present);
    let dye=a.color*w.x+b.color*w.y+c.color*w.z;
    let nap=smoothstep(8.,26.,mm);
    // Longer locks admit less ambient light at the base. Nearby tips share
    // their luster instead of flickering independently as the view changes.
    let mantle=mix((.708+.453*t)*(.843+.261*lock.x+.093*r.z),
        (.357+.826*t)*(.495+.913*lock.x+.105*r.z),nap);
    let bright=select(.615+.211*k.x+.408*t+.173*r.z,mantle,groom);
    let normal=select(n+.36*(k-.5)+.12*dir,
        n+(.113+.738*nap)*(lock-.5)+(.138+.108*nap)*(k-.5)+.067*dir,groom);
    return Fiber(x,normalize(normal),pow(dye,vec3f(2.2)),bright);
}
fn dressedPile(i:u32,id:u32)->Vertex{
    let axis=normalize((vec4f(camera.position-item.model[3].xyz,0.)*item.model).xyz);
    let f=grow(i,id,axis,scale);
    let p=item.model*vec4f(f.p,1.);
    let n=(item.model*vec4f(f.n,0.)).xyz;
    return Vertex(camera.vp*p,p.xyz,n,f.c,vec2f(f.k,0.),6u);
}
@vertex fn worldPile(@builtin(vertex_index) i:u32,@builtin(instance_index) id:u32)->Vertex{
    return dressedPile(i,id);
}
@group(1) @binding(3) var<storage,read> limbSeeds:array<u32>;
@vertex fn limbPile(@builtin(vertex_index) i:u32,@builtin(instance_index) index:u32)->Vertex{
    return dressedPile(i,limbSeeds[index]);
}
@vertex fn printPile(@builtin(vertex_index) i:u32,@builtin(instance_index) id:u32)->Vertex{
    let f=grow(i,id,photo.eye,photo.pile);
    let xy=(vec2f(dot(f.p,photo.right),dot(f.p,photo.up))*photo.span+photo.center)*(2./photo.size)-1.;
    let clip=vec4f(xy,0.5-0.285*photo.depth*dot(f.p,photo.eye),1.);
    return Vertex(clip,f.p,f.n,f.c,vec2f(f.k,0.),6u);
}
