import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// Only load the exact release verified by the supplied kit.
export function originalFactory() {
  const source = readFileSync(
    new URL("../../../Whatever-Fur-Lab-Kit/Whatever-Fur-Lab.html", import.meta.url),
    "utf8",
  );
  if (
    createHash("sha256").update(source).digest("hex") !==
    "fbe7dbb9cbf8aa93b67ffb8d777a527c39de36d87b8e690723ced339edc45350"
  )
    throw Error("Fur Lab source mismatch");
  const script = source.split("<script>")[1].split("renderer();controls();reset(0);")[0];
  return `function original(target){
 "use strict";
 const elements={},window={devicePixelRatio:1},requestAnimationFrame=()=>0,setTimeout=()=>0;
 const document={querySelectorAll:()=>[],getElementById(id){
 if(id==='view')return target;
 return elements[id]??={style:{},classList:{toggle(){},remove(){}},getContext:()=>({clearRect(){},setTransform(){}}),setAttribute(){}}
 }};
 ${script}
 reset(0);projection();
 return {
 fiber, colors, reset,
 get scene(){return scene},get camera(){return camera},get brush(){return brush},
 get strokeCount(){return log.length},save:projectData,load:adopt,undo:undoOnce,redo:redoOnce,
 setOptions(options){
 ({coat,pigment,clip,dragAngle,bandA,bandB,fade,pepper,ramp}={...projectData().palette,...options});
 },
 sample(x,z){swatchAt(x,z);return pigment},
 edit(tool,points,fill=false){
 tab=Object.hasOwn(gtools,tool)?'Groom':'Color';
 const op=recipe(tool,fill),o=prep(op);op.points=points;
 for(const p of points)stamp(o,p);
 commit(op);
 },
 drawCPU(context){soft=context;projection();cpu(32768,6)},
 setup(gl){gpu=makeGPU(gl)},
 draw(q,solo=0,limit=100){
 quality=q;coat=solo;isolate=!!solo;inspect=limit;resize();
 gpu([32768,81920,count][quality],[6,9,13][quality]);dirty=false;
 }
 };
 }`;
}
