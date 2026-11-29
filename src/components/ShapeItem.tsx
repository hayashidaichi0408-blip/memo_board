import { useEffect, useRef, useState } from "react";
import type { BoardShape, ToolName, Language } from "../types";
import { displayBlackWhite, toStoredColor } from "../utils";

type Props={shape:BoardShape;tool:ToolName;selected:boolean;onSelect:(id:string)=>void;onDragStart:(e:React.PointerEvent<Element>,id:string)=>void;onResizeStart:(e:React.PointerEvent<Element>,id:string)=>void;onChange:(id:string,p:Partial<BoardShape>)=>void;onDelete:(id:string)=>void;theme:"light"|"dark";autoInvert:boolean;language:Language};

const FILL_COLORS=["#ffffff","#eef5ff","#fff9dd","#edf9f1","#fff0f6","#f4efff","#e8eef8","#f1f1f1","#ffe8d6","#e5f7f4","#f0e7ff","#ffe3e3"];

function shapeBody(s:BoardShape,fill:string){
 const common={fill,stroke:"none",strokeWidth:0};
 if(s.kind==="circle"||s.kind==="ellipse") return <ellipse cx={s.width/2} cy={s.height/2} rx={Math.max(1,s.width/2)} ry={Math.max(1,s.height/2)} {...common}/>;
 if(s.kind==="diamond") return <polygon points={`${s.width/2},2 ${s.width-2},${s.height/2} ${s.width/2},${s.height-2} 2,${s.height/2}`} {...common}/>;
 if(s.kind==="triangle") return <polygon points={`${s.width/2},2 ${s.width-2},${s.height-2} 2,${s.height-2}`} {...common}/>;
 if(s.kind==="parallelogram"){const skew=Math.min(s.width*0.22,Math.max(10,s.width/2-4));return <polygon points={`${skew},2 ${s.width-2},2 ${s.width-skew},${s.height-2} 2,${s.height-2}`} {...common}/>;}
 if(s.kind==="hexagon"){const cut=Math.min(s.width*0.18,s.height*0.3);return <polygon points={`${cut},2 ${s.width-cut},2 ${s.width-2},${s.height/2} ${s.width-cut},${s.height-2} ${cut},${s.height-2} 2,${s.height/2}`} {...common}/>;}
 if(s.kind==="star"){const cx=s.width/2,cy=s.height/2,rx=Math.max(2,s.width/2-2),ry=Math.max(2,s.height/2-2),irx=rx*.45,iry=ry*.45,pts=Array.from({length:10},(_,i)=>{const a=-Math.PI/2+i*Math.PI/5,r=i%2?1:0;return `${cx+(r?irx:rx)*Math.cos(a)},${cy+(r?iry:ry)*Math.sin(a)}`}).join(" ");return <polygon points={pts} {...common}/>}
 if(s.kind==="pentagon"){const pts=Array.from({length:5},(_,i)=>{const a=-Math.PI/2+i*2*Math.PI/5;return `${s.width/2+(s.width/2-2)*Math.cos(a)},${s.height/2+(s.height/2-2)*Math.sin(a)}`}).join(" ");return <polygon points={pts} {...common}/>}
 if(s.kind==="cross"){const x=s.width/3,y=s.height/3;return <polygon points={`${x},0 ${2*x},0 ${2*x},${y} ${s.width},${y} ${s.width},${2*y} ${2*x},${2*y} ${2*x},${s.height} ${x},${s.height} ${x},${2*y} 0,${2*y} 0,${y} ${x},${y}`} {...common}/>}
 if(s.kind==="heart"){return <path d={`M ${s.width/2} ${s.height*.9} C ${s.width*.08} ${s.height*.55}, ${s.width*.08} ${s.height*.08}, ${s.width*.3} ${s.height*.08} C ${s.width*.43} ${s.height*.08}, ${s.width/2} ${s.height*.2}, ${s.width/2} ${s.height*.3} C ${s.width/2} ${s.height*.2}, ${s.width*.57} ${s.height*.08}, ${s.width*.7} ${s.height*.08} C ${s.width*.92} ${s.height*.08}, ${s.width*.92} ${s.height*.55}, ${s.width/2} ${s.height*.9} Z`} {...common}/>}
 if(s.kind==="rightArrow"){const y=s.height/2,head=Math.min(s.width*.35,s.height*.65);return <polygon points={`0,${s.height*.3} ${s.width-head},${s.height*.3} ${s.width-head},0 ${s.width},${y} ${s.width-head},${s.height} ${s.width-head},${s.height*.7} 0,${s.height*.7}`} {...common}/>}
 return <rect x={0} y={0} width={Math.max(1,s.width)} height={Math.max(1,s.height)} rx={s.kind==="rounded"?18:0} {...common}/>;
}

export function ShapeItem({shape,tool,selected,onSelect,onDragStart,onResizeStart,onChange,onDelete,theme,autoInvert,language}:Props){
 const [colorMenu,setColorMenu]=useState(false);
 const [editing,setEditing]=useState(false);
 const textRef=useRef<HTMLDivElement>(null);
 const editingRef=useRef(false);
 const lastText=useRef(shape.text||"");
 const interactive=tool==="select"||tool==="move";
 const hasText=shape.textMode===true;
 const displayFill=displayBlackWhite(shape.fill,theme,autoInvert);
 const displayTextColor=displayBlackWhite(shape.textColor||"#20252d",theme,autoInvert);
 useEffect(()=>{
   if(textRef.current && !editingRef.current){
     const next=shape.text||"";
     if(textRef.current.innerText!==next){ textRef.current.innerText=next; }
     lastText.current=next;
   }
 },[shape.text,hasText]);
 useEffect(()=>{if(!colorMenu)return;const close=()=>setColorMenu(false);window.addEventListener("pointerdown",close);return()=>window.removeEventListener("pointerdown",close)},[colorMenu]);
 return <div
   className={`shape-item ${selected?"is-selected":""} ${hasText?"shape-item-with-text":""}`}
   style={{left:shape.x,top:shape.y,width:shape.width,height:shape.height,transform:`rotate(${shape.rotation}deg)`}}
   onPointerDown={e=>{if(interactive)onSelect(shape.id)}}
   onContextMenu={e=>{e.preventDefault();setColorMenu(true)}}
   onDoubleClick={e=>{if(!hasText||!interactive)return;const target=e.target as HTMLElement;if(!target.closest(".shape-text-editor"))return;e.preventDefault();e.stopPropagation();editingRef.current=true;setEditing(true);onSelect(shape.id);requestAnimationFrame(()=>{const el=textRef.current;if(!el)return;el.focus();const sel=window.getSelection();if(sel){sel.removeAllRanges();const r=document.createRange();r.selectNodeContents(el);r.collapse(false);sel.addRange(r)}})}}
 >
   <svg width="100%" height="100%" viewBox={`0 0 ${shape.width} ${shape.height}`} onPointerDown={e=>{if(interactive)onDragStart(e,shape.id)}}>{shapeBody(shape,displayFill)}</svg>
   {hasText&&<div
     ref={textRef}
     className={`shape-text-editor ${editing?"is-editing":""}`}
     contentEditable={editing}
     suppressContentEditableWarning
     style={{color:displayTextColor,fontSize:shape.textFontSize||22,fontWeight:800}}
     onPointerDown={e=>{
       if(editing){e.stopPropagation();return;}
       if(interactive){e.stopPropagation();onDragStart(e,shape.id);}
     }}
     
     onFocus={()=>{editingRef.current=true;setEditing(true)}}
     onBlur={()=>{editingRef.current=false;setEditing(false)}}
     onInput={e=>{const value=e.currentTarget.innerText;lastText.current=value;onChange(shape.id,{text:value})}}
     onKeyDown={e=>{e.stopPropagation()}}
   />}
   {colorMenu&&<div className="shape-color-menu" onPointerDown={e=>e.stopPropagation()}>
     <div className="shape-color-title">{hasText?(language==="ja"?"付箋の色":language==="ko"?"메모 색상":language==="zh"?"便签颜色":"Memo color"):(language==="ja"?"図形の色":language==="ko"?"도형 색상":language==="zh"?"图形颜色":"Shape color")}</div>
     <div className="shape-color-grid">{FILL_COLORS.map(c=><button key={c} type="button" className="shape-color-swatch" style={{background:c}} title={c} onClick={()=>{onChange(shape.id,{fill:toStoredColor(c,theme,autoInvert)});setColorMenu(false)}}/>)}</div>
     <label className="shape-color-custom">{language==="ja"?"自由に選ぶ":language==="ko"?"직접 선택":language==="zh"?"自定义":"Custom"}<input type="color" value={displayFill} onChange={e=>onChange(shape.id,{fill:toStoredColor(e.target.value,theme,autoInvert)})}/></label>
   </div>}
   {selected&&<>
     <div className="shape-controls" onPointerDown={e=>e.stopPropagation()}>
       <input className="shape-fill-color" title={language==="ja"?"付箋・図形の色":language==="ko"?"메모·도형 색상":language==="zh"?"便签·图形颜色":"Fill color"} type="color" value={displayFill} onChange={e=>onChange(shape.id,{fill:toStoredColor(e.target.value,theme,autoInvert)})}/>
       {hasText&&<input className="shape-text-color" title={language==="ja"?"文字色":language==="ko"?"글자 색상":language==="zh"?"文字颜色":"Text color"} type="color" value={displayTextColor} onChange={e=>onChange(shape.id,{textColor:toStoredColor(e.target.value,theme,autoInvert)})}/>}
       {hasText&&<input className="shape-font-size" title={language==="ja"?"文字サイズ":language==="ko"?"글자 크기":language==="zh"?"文字大小":"Text size"} type="number" min="8" max="160" value={shape.textFontSize||22} onChange={e=>onChange(shape.id,{textFontSize:Number(e.target.value)||22})}/>} 
       <button type="button" title={language==="ja"?"削除":language==="ko"?"삭제":language==="zh"?"删除":"Delete"} onClick={()=>onDelete(shape.id)}>×</button>
     </div>
     <div className="shape-resize" onPointerDown={e=>onResizeStart(e,shape.id)}/>
   </>}
 </div>
}
