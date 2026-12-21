// Sky and floor share the two-colour vertex format. Sky vertices are
// already in clip space. Reconstruct the world direction per viewing eye.
struct Camera { vp:mat4x4f, position:vec3f };
struct Sun { direction:vec3f, pad:f32, color:vec3f, intensity:f32 };
struct Lamp { position:vec3f, range:f32, color:vec3f, intensity:f32 };
struct Lights { ambient:vec3f,intensity:f32,suns:u32,lamps:u32,pad:vec2u,sun:array<Sun,4>,lamp:array<Lamp,8> };
@group(0) @binding(0) var<uniform> camera: Camera;
@group(2) @binding(0) var<uniform> lights: Lights;
struct Out {
  @builtin(position) clip:vec4f, @location(0) world:vec3f,
  @location(1) a:vec3f, @location(2) b:vec3f, @location(3) grid:f32,
}
fn decode(rgb:f32)->vec3f {
  let n=u32(abs(rgb));
  return pow(vec3f(f32(n>>16u),f32((n>>8u)&255u),f32(n&255u))/255.,vec3f(2.2));
}
@vertex fn vs_main(@location(0) p:vec3f,@location(1) uv:vec2f,@location(2) n:vec3f)->Out{
  if(n.y<0.){
    // Solve the X, Y and W rows of the perspective projection for a ray.
    // The Z row can be oblique in a mirror, so never use it for this.
    let rows=transpose(camera.vp);
    let x=rows[0].xyz;
    let y=rows[1].xyz;
    let w=rows[3].xyz;
    let forward=cross(x,y);
    let dir=forward+p.x*cross(y,w)+p.y*cross(w,x);
    let ray=select(-dir,dir,dot(w,forward)>0.);
    return Out(vec4f(p.xy,.9999995,1.),ray,decode(uv.x),decode(uv.y),-1.);
  }
  return Out(camera.vp*vec4f(p,1.),p,decode(uv.x),decode(uv.y),n.y);
}
fn lines(p:vec2f,unit:f32,fw:vec2f)->f32{
  let d=abs(fract(p/unit+.5)-.5)*unit/fw;
  let m=(vec2f(1.)-smoothstep(vec2f(.02),vec2f(1.),d))*(vec2f(1.)-smoothstep(vec2f(.15),vec2f(.55),fw/unit));
  return max(m.x,m.y);
}
@fragment fn fs_main(i:Out)->@location(0) vec4f {
  let d=i.world-camera.position;
  let p=i.world.xz;
  let fw=max(fwidth(p),vec2f(.00001));
  if(i.grid<0.){
    let v=normalize(i.world);
    let h=pow(max(0.,1.-max(v.y,0.)),4.)*.88;
    let rim=pow(saturate(1.+v.y),8.);
    let c=mix(i.a,i.b,h)*(.29+.71*rim);
    return vec4f(c,1.);
  }
  let range=length(d);
  let minor=lines(p,.25,fw);
  let major=lines(p,1.,fw);
  let junction=lines(p,5.,fw);
  let line=saturate(.17*minor+.48*major+.36*junction)*select(.0,1.,i.grid>.5);
  var c=mix(i.a,i.b,line);
  var incident=lights.ambient*lights.intensity*.78;
  for(var j=0u;j<lights.suns;j++){
    let l=lights.sun[j];
    incident+=l.color*l.intensity*max(0.,l.direction.y)*.65;
  }
  for(var j=0u;j<lights.lamps;j++){
    let l=lights.lamp[j];
    let diff=l.position-i.world;
    let distance=length(diff);
    incident+=l.color*l.intensity*saturate(diff.y/max(.01,distance))*pow(saturate(1.-distance/max(l.range,.01)),2.);
  }
  let falloff=exp(-.027*dot(p,p));
  c=c*incident*(.69+.38*falloff);
  let horizon=mix(i.a,i.b,.68);
  return vec4f(mix(c,horizon,1.-exp(-range*range*.00087)),1.);
}
