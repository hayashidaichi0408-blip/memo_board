import { useRef } from "react";
import type { ChildMemo as ChildMemoType, Stroke } from "../types";
import { fileToDataUrl, makeId } from "../utils";
export function ChildMemo({child,onChange}:{child:ChildMemoType;onChange:(patch:Partial<ChildMemoType>)=>void}){
 const fileRef=useRef<HTMLInputElement>(null);
 const addImage=async(file:File)=>{if(!file.type.startsWith("image/"))return;onChange({images:[...child.images,await fileToDataUrl(file)]});};
 const draw=(e:React.PointerEvent<HTMLDivElement>)=>{if(e.buttons!==1)return;const r=e.currentTarget.getBoundingClientRect();const start={x:e.clientX-r.left,y:e.clientY-r.top};const points=[start];
  const move=(ev:PointerEvent)=>{points.push({x:ev.clientX-r.left,y:ev.clientY-r.top});const svg=e.currentTarget.querySelector(".child-live-stroke") as SVGPolylineElement|null;if(svg)svg.setAttribute("points",points.map(p=>`${p.x},${p.y}`).join(" "));};
  const up=()=>{window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",up);if(points.length>1){const stroke:Stroke={id:makeId("stroke"),points,color:"#20252d",width:3};onChange({strokes:[...child.strokes,stroke]});}};window.addEventListener("pointermove",move);window.addEventListener("pointerup",up);};
 return <section className={`child-memo ${child.expanded?"is-expanded":""}`}>
   <button className="child-header" type="button" onClick={()=>onChange({expanded:!child.expanded})}><span className="child-arrow">{child.expanded?"⌄":"›"}</span><span className="child-title">{child.title||"小メモ"}</span></button>
   {child.expanded&&<div className="child-body">
     <input className="child-title-edit" value={child.title} onChange={e=>onChange({title:e.target.value})} placeholder="小メモのタイトル"/>
     <div className="child-rich" contentEditable suppressContentEditableWarning dangerouslySetInnerHTML={{__html:child.content}} onInput={e=>onChange({content:e.currentTarget.innerHTML})}/>
     {child.images.map((src,i)=><img className="child-image" key={`${src}-${i}`} src={src} alt=""/>) }
     <div className="child-actions"><button type="button" onClick={()=>fileRef.current?.click()}>▧ 画像</button><button type="button" onPointerDown={draw}>✎ ペイント</button><input ref={fileRef} hidden type="file" accept="image/*" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void addImage(f)}}/></div>
     <svg className="child-stroke-layer"><polyline className="child-live-stroke" fill="none" stroke="#20252d" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{child.strokes.map(s=><polyline key={s.id} points={s.points.map(p=>`${p.x},${p.y}`).join(" ")} fill="none" stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round"/>)}</svg>
   </div>}
 </section>;
}
