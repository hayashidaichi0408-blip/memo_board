import { useEffect, useRef, useState } from "react";
import type { BoardShape, ToolName } from "../types";

type Props={shape:BoardShape;tool:ToolName;selected:boolean;onSelect:(id:string)=>void;onDragStart:(e:React.PointerEvent<Element>,id:string)=>void;onResizeStart:(e:React.PointerEvent<Element>,id:string)=>void;onChange:(id:string,p:Partial<BoardShape>)=>void;onDelete:(id:string)=>void};

const FILL_COLORS=["#ffffff","#eef5ff","#fff9dd","#edf9f1","#fff0f6","#f4efff","#e8eef8","#f1f1f1","#ffe8d6","#e5f7f4","#f0e7ff","#ffe3e3"];

function shapeBody(s:BoardShape){
 const common={fill:s.fill,stroke:"none",strokeWidth:0};
 if(s.kind==="circle"||s.kind==="ellipse") return <ellipse cx={s.width/2} cy={s.height/2} rx={Math.max(1,s.width/2)} ry={Math.max(1,s.height/2)} {...common}/>;
 if(s.kind==="diamond") return <polygon points={`${s.width/2},2 ${s.width-2},${s.height/2} ${s.width/2},${s.height-2} 2,${s.height/2}`} {...common}/>;
 if(s.kind==="triangle") return <polygon points={`${s.width/2},2 ${s.width-2},${s.height-2} 2,${s.height-2}`} {...common}/>;
 return <rect x={0} y={0} width={Math.max(1,s.width)} height={Math.max(1,s.height)} rx={s.kind==="rounded"?18:0} {...common}/>;
}

export function ShapeItem({shape,tool,selected,onSelect,onDragStart,onResizeStart,onChange,onDelete}:Props){
 const [colorMenu,setColorMenu]=useState(false);
 const textRef=useRef<HTMLDivElement>(null);
 const editingRef=useRef(false);
 const interactive=tool==="select"||tool==="move";
 const isRectangle=shape.kind==="rectangle";
 useEffect(()=>{if(isRectangle && textRef.current && !editingRef.current && textRef.current.innerText!==shape.text) textRef.current.innerText=shape.text||"";},[shape.text,isRectangle]);
 useEffect(()=>{if(!colorMenu)return;const close=()=>setColorMenu(false);window.addEventListener("pointerdown",close);return()=>window.removeEventListener("pointerdown",close)},[colorMenu]);
 return <div
   className={`shape-item ${selected?"is-selected":""}`}
   style={{left:shape.x,top:shape.y,width:shape.width,height:shape.height,transform:`rotate(${shape.rotation}deg)`}}
   onPointerDown={e=>{if(interactive)onSelect(shape.id)}}
   onContextMenu={e=>{e.preventDefault();if(isRectangle)setColorMenu(true)}}
 >
   <svg width="100%" height="100%" viewBox={`0 0 ${shape.width} ${shape.height}`} onPointerDown={e=>{if(interactive)onDragStart(e,shape.id)}}>{shapeBody(shape)}</svg>
   {isRectangle&&<div
     ref={textRef}
     className="shape-text-editor"
     contentEditable={interactive}
     suppressContentEditableWarning
     style={{color:shape.textColor||"#20252d"}}
     onPointerDown={e=>{e.stopPropagation();if(tool==="move")e.preventDefault()}}
     onFocus={()=>{editingRef.current=true}}
     onBlur={()=>{editingRef.current=false}}
     onInput={e=>onChange(shape.id,{text:e.currentTarget.innerText})}
   />}
   {colorMenu&&isRectangle&&<div className="shape-color-menu" onPointerDown={e=>e.stopPropagation()}>
     <div className="shape-color-title">四角形の色</div>
     <div className="shape-color-grid">{FILL_COLORS.map(c=><button key={c} type="button" className="shape-color-swatch" style={{background:c}} title={c} onClick={()=>{onChange(shape.id,{fill:c});setColorMenu(false)}}/>)}</div>
   </div>}
   {selected&&<>
     <div className="shape-controls" onPointerDown={e=>e.stopPropagation()}>
       <button type="button" title="削除" onClick={()=>onDelete(shape.id)}>×</button>
     </div>
     <div className="shape-resize" onPointerDown={e=>onResizeStart(e,shape.id)}/>
   </>}
 </div>
}
