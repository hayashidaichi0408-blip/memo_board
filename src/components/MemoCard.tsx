import { useEffect, useRef, useState } from "react";
import type { MemoCard as MemoCardType, Point, Stroke, ToolName, Language } from "../types";
import { t } from "../i18n";
import { CardEditor } from "./CardEditor";
import { ChildMemo } from "./ChildMemo";
import { htmlToText, makeId, pointNearStroke } from "../utils";
const colors:Record<MemoCardType["color"],string>={white:"memo-card--white",blue:"memo-card--blue",yellow:"memo-card--yellow",green:"memo-card--green",pink:"memo-card--pink",purple:"memo-card--purple"};
type Props={card:MemoCardType;selected:boolean;zoom:number;tool:ToolName;paintColor:string;paintWidth:number;onSelect:(id:string)=>void;onChange:(id:string,p:Partial<MemoCardType>)=>void;onToggle:(id:string)=>void;onDelete:(id:string)=>void;onDuplicate:(id:string)=>void;onAddChild:(id:string)=>void;onDragStart:(e:React.PointerEvent<HTMLDivElement>,id:string)=>void;onResizeStart:(e:React.PointerEvent<HTMLDivElement>,id:string)=>void;onPaint:(id:string)=>void;onMeasured:(id:string,height:number)=>void;onZOrder:(id:string,mode:"front"|"back"|"forward"|"backward")=>void;language:Language;};
export function MemoCard({card,selected,zoom,tool,paintColor,paintWidth,onSelect,onChange,onToggle,onDelete,onDuplicate,onAddChild,onDragStart,onResizeStart,onPaint,onMeasured,onZOrder,language}:Props){
 const tr=(k:Parameters<typeof t>[1])=>t(language,k);
 const bodyRef=useRef<HTMLDivElement>(null);const [menuOpen,setMenuOpen]=useState(false);const [drawMode,setDrawMode]=useState<null|"paint"|"eraser">(null);
 // Deliberately do not auto-grow the card to fit its text: resizing shorter is allowed. The editor scrolls instead.

 useEffect(()=>{if(!menuOpen)return;const close=()=>setMenuOpen(false);window.addEventListener("pointerdown",close);return()=>window.removeEventListener("pointerdown",close)},[menuOpen]);
 // When the last open small memo is closed the card shrinks (main memo area keeps the size it had) instead of the main memo growing;
 // opening a small memo again restores the stored card height.
 const [lockH,setLockH]=useState<number|null>(null);
 const anyExpanded=card.children.some(c=>c.expanded);
 const shrink=card.children.length>0&&!anyExpanded&&lockH!=null&&!card.collapsed;
 const changeChild=(id:string,patch:Partial<MemoCardType["children"][number]>)=>{
   if(patch.expanded===true)setLockH(null);
   else if(patch.expanded===false&&card.children.filter(c=>c.expanded).length===1&&card.children.find(c=>c.id===id)?.expanded){
     const ed=bodyRef.current?.querySelector(".card-editor") as HTMLElement|null; setLockH(ed?Math.max(ed.offsetHeight,120):null); /* never lock the main memo to a squeezed size */
   }
   onChange(card.id,{children:card.children.map(c=>c.id===id?{...c,...patch}:c)});
 };
 const toggleDraw=(mode:"paint"|"eraser")=>{setDrawMode(v=>v===mode?null:mode);onPaint(card.id)};
 const addStroke=(stroke:Stroke)=>onChange(card.id,{strokes:[...card.strokes,stroke]});
 const eraseStroke=(pts:Point[])=>{const radius=10;onChange(card.id,{strokes:card.strokes.filter(s=>!pts.some(p=>pointNearStroke(p,s,radius)))})};
 const interactive=tool==="select"||tool==="move";
 return <article className={`memo-card ${colors[card.color]} ${selected?"is-selected":""}`} style={{left:card.x,top:card.y,width:card.width,height:card.collapsed?card.collapsedHeight:(shrink?"auto":card.height),maxHeight:shrink?card.height:undefined,zIndex:50+card.zIndex}} onPointerDown={e=>{if(interactive)onSelect(card.id);if(e.pointerType!=="touch"||!interactive)return;const target=e.target as HTMLElement;const interactiveTarget=target.closest("button,input,textarea,select,a,[contenteditable=true],.rich-editor,.child-memo-list,.resize-handle,.drag-grip,.memo-card-header");if(interactiveTarget)return;if(target===e.currentTarget||target.classList.contains("card-size-note")){onDragStart(e as unknown as React.PointerEvent<HTMLDivElement>,card.id)}}} onContextMenu={e=>{e.preventDefault();setMenuOpen(true)}}>
  <div className="memo-card-header" onPointerDown={e=>{if(!interactive)return;if((e.target as HTMLElement).closest("button,input"))return;onDragStart(e,card.id)}}><button className="collapse-button" type="button" onClick={e=>{e.stopPropagation();onToggle(card.id)}}>{card.collapsed?"＋":"−"}</button><input className="memo-title" value={card.title} onChange={e=>onChange(card.id,{title:e.target.value})} onPointerDown={e=>e.stopPropagation()} placeholder={tr("cardTitle")}/><button className={`header-favorite ${card.favorite?"is-favorite":""}`} type="button" onClick={e=>{e.stopPropagation();onChange(card.id,{favorite:!card.favorite})}}>{card.favorite?"★":"☆"}</button><div className="drag-grip" onPointerDown={e=>{if(interactive)onDragStart(e,card.id)}}>⠿</div><button className="more-button" type="button" onClick={e=>{e.stopPropagation();setMenuOpen(v=>!v)}}>•••</button>
   {menuOpen&&<div className="card-menu" onPointerDown={e=>e.stopPropagation()}><button type="button" onClick={()=>onDuplicate(card.id)}>{tr("duplicate")}</button><button type="button" onClick={()=>onDelete(card.id)}>{tr("delete")}</button><button type="button" onClick={()=>onZOrder(card.id,"front")}>{tr("bringFront")}</button><button type="button" onClick={()=>onZOrder(card.id,"forward")}>{tr("bringForward")}</button><button type="button" onClick={()=>onZOrder(card.id,"backward")}>{tr("sendBackward")}</button><button type="button" onClick={()=>onZOrder(card.id,"back")}>{tr("sendBack")}</button><button type="button" onClick={()=>{const text=[card.title,htmlToText(card.content),...card.children.map(ch=>`【${ch.title}】\n${ch.content.replace(/<[^>]+>/g," ").trim()}`)].filter(Boolean).join("\n\n");navigator.clipboard?.writeText(text).then(()=>window.alert(tr("copyAllText")));}}>{tr("copyAllText")}</button><div className="menu-label">{tr("cardColor")}</div><div className="color-grid">{(Object.keys(colors) as MemoCardType["color"][]).map(c=><button key={c} className={`color-swatch color-swatch--${c}`} type="button" onClick={()=>{onChange(card.id,{color:c});setMenuOpen(false)}}/>)}</div></div>}
  </div>
  {!card.collapsed&&<div ref={bodyRef} className={`memo-card-body ${shrink?"is-shrunk":""}`} style={shrink&&lockH!=null?({["--main-h" as any]:`${lockH}px`}):undefined}>
    <CardEditor html={card.content} images={card.images} lineHeight={card.lineHeight??1.2} onLineHeightChange={n=>onChange(card.id,{lineHeight:n})} onChange={h=>onChange(card.id,{content:h})} onAddImage={src=>onChange(card.id,{images:[...card.images,src]})} onPaint={()=>toggleDraw("paint")} onErase={()=>toggleDraw("eraser")} onAddChild={()=>onAddChild(card.id)} language={language} paintMode={drawMode} strokes={card.strokes} paintColor={paintColor} paintWidth={paintWidth} onPaintStroke={addStroke} onEraseStroke={eraseStroke} onExitPaint={()=>setDrawMode(null)} zoom={zoom}/>
    {card.children.length>0&&<div className="child-memo-list">{card.children.map(child=><ChildMemo key={child.id} child={child} language={language} onChange={p=>changeChild(child.id,p)}/>)}</div>}
    <div className="card-size-note">{tr("autoExpand")}</div>
  </div>}
  <div className="resize-handle" onPointerDown={e=>onResizeStart(e,card.id)} title={tr("resize")}/>{selected&&<div className="selection-badge" style={{transform:`scale(${1/Math.max(zoom,.25)})`}}>{tr("selected")}</div>}
 </article>;
}
