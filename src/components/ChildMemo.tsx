import { useLayoutEffect, useRef } from "react";
import type { ChildMemo as ChildMemoType, Stroke, Language } from "../types";
import { t } from "../i18n";
import { fileToDataUrl, makeId, sanitizeHtml } from "../utils";

export function ChildMemo({child,onChange,language}:{child:ChildMemoType;onChange:(patch:Partial<ChildMemoType>)=>void;language:Language}){
 const tr=(k:Parameters<typeof t>[1])=>t(language,k);
 const fileRef=useRef<HTMLInputElement>(null);
 const editorRef=useRef<HTMLDivElement>(null);
 const editingRef=useRef(false);
 const savedRange=useRef<Range|null>(null);
 // The editor <div> is unmounted while the small memo is closed, so it comes back empty. Re-fill it every time it opens.
 useLayoutEffect(()=>{
   const el=editorRef.current;
   if(el&&!editingRef.current)el.innerHTML=sanitizeHtml(child.content);
 },[child.content,child.expanded]);
 const rememberSelection=()=>{const el=editorRef.current,sel=window.getSelection();if(el&&sel&&sel.rangeCount){const r=sel.getRangeAt(0);if(el.contains(r.commonAncestorContainer))savedRange.current=r.cloneRange();}};
 const run=(cmd:string,value?:string)=>{const el=editorRef.current;if(!el)return;el.focus();const sel=window.getSelection();if(savedRange.current&&sel){sel.removeAllRanges();sel.addRange(savedRange.current)}document.execCommand(cmd,false,value);rememberSelection();onChange({content:el.innerHTML});};
 const addImage=async(file:File)=>{if(!file.type.startsWith("image/"))return;onChange({images:[...child.images,await fileToDataUrl(file)]});};
 const draw=(e:React.PointerEvent<HTMLButtonElement>)=>{if(e.buttons!==1)return;e.preventDefault();const r=e.currentTarget.closest(".child-body")?.getBoundingClientRect();if(!r)return;const start={x:e.clientX-r.left,y:e.clientY-r.top};const points=[start];
  const move=(ev:PointerEvent)=>{points.push({x:ev.clientX-r.left,y:ev.clientY-r.top});};
  const up=()=>{window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",up);if(points.length>1){const stroke:Stroke={id:makeId("stroke"),points,color:"#20252d",width:3};onChange({strokes:[...child.strokes,stroke]});}};
  window.addEventListener("pointermove",move);window.addEventListener("pointerup",up);
 };
 return <section className={`child-memo ${child.expanded?"is-expanded":""}`}>
   <button className="child-header" type="button" onClick={()=>onChange({expanded:!child.expanded})}><span className="child-arrow">{child.expanded?"⌄":"›"}</span><span className="child-title">{child.title||tr("smallMemo")}</span></button>
   {child.expanded&&<div className="child-body">
     <input className="child-title-edit" value={child.title} onChange={e=>onChange({title:e.target.value})} placeholder={language==="ja"?"小メモのタイトル":language==="ko"?"작은 메모 제목":language==="zh"?"小便签标题":"Small memo title"}/>
     <div className="child-toolbar" onMouseDown={e=>{if((e.target as HTMLElement).tagName!=="INPUT")e.preventDefault()}} onPointerDown={rememberSelection}>
       <button type="button" title="太字" onClick={()=>run("bold")}><b>B</b></button>
       <button type="button" title="斜体" onClick={()=>run("italic")}><i>I</i></button>
       <button type="button" title="下線" onClick={()=>run("underline")}><u>U</u></button>
       <button type="button" title="箇条書き" onClick={()=>run("insertUnorderedList")}>•≡</button>
       <button type="button" title="番号付きリスト" onClick={()=>run("insertOrderedList")}>1≡</button>
       <label title="文字色">A<input type="color" defaultValue="#424954" onChange={e=>run("foreColor",e.target.value)}/></label>
       <label title="ハイライト">●<input type="color" defaultValue="#fff1a8" onChange={e=>run("hiliteColor",e.target.value)}/></label>
     </div>
     <div ref={editorRef} className="child-rich" contentEditable suppressContentEditableWarning onFocus={()=>{editingRef.current=true}} onBlur={()=>{editingRef.current=false;rememberSelection()}} onKeyUp={rememberSelection} onMouseUp={rememberSelection} onInput={e=>onChange({content:e.currentTarget.innerHTML})}/>
     {child.images.map((src,i)=><img className="child-image" key={`${src}-${i}`} src={src} alt=""/>)}
     <div className="child-actions"><button type="button" onClick={()=>fileRef.current?.click()}>▧ {tr("addImage")}</button><button type="button" onPointerDown={draw}>✎ {tr("paint")}</button><input ref={fileRef} hidden type="file" accept="image/*" onChange={e=>{const f=e.target.files?.[0];e.target.value="";if(f)void addImage(f)}}/></div>
     <svg className="child-stroke-layer"><polyline className="child-live-stroke" fill="none" stroke="#20252d" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/>{child.strokes.map(s=><polyline key={s.id} points={s.points.map(p=>`${p.x},${p.y}`).join(" ")} fill="none" stroke={s.color} strokeWidth={s.width} strokeLinecap="round" strokeLinejoin="round"/>)}</svg>
   </div>}
 </section>;
}
