import type { BoardLine, Point, ToolName, Language } from "../types";
import { displayBlackWhite, toStoredColor } from "../utils";
function bbox(points:Point[],pad=16){if(!points.length)return{x:0,y:0,w:1,h:1};const xs=points.map(p=>p.x),ys=points.map(p=>p.y);const x=Math.min(...xs)-pad,y=Math.min(...ys)-pad;return{x,y,w:Math.max(8,Math.max(...xs)-Math.min(...xs)+pad*2),h:Math.max(8,Math.max(...ys)-Math.min(...ys)+pad*2)}}
function path(points:Point[],b:{x:number;y:number}){return points.map((p,i)=>`${i?"L":"M"} ${p.x-b.x} ${p.y-b.y}`).join(" ")}
type Props={line:BoardLine;tool:ToolName;selected:boolean;onSelect:(id:string)=>void;onDragStart:(e:React.PointerEvent<Element>,id:string)=>void;onResizeStart:(e:React.PointerEvent<Element>,id:string)=>void;onChange:(id:string,p:Partial<BoardLine>)=>void;onDelete:(id:string)=>void;theme:"light"|"dark";autoInvert:boolean;language:Language};
export function LineItem({line,tool,selected,onSelect,onDragStart,onResizeStart,onChange,onDelete,theme,autoInvert,language}:Props){
 const b=bbox(line.points);
 const arrowSize=Math.max(12,line.width*4.6);
 const displayColor=displayBlackWhite(line.color,theme,autoInvert);
 const arrowHalf=arrowSize/2;
 const interactive=tool==="select"||tool==="move";
 return <div
   className={`line-item ${selected?"is-selected":""}`}
   style={{left:b.x,top:b.y,width:b.w,height:b.h}}
   onPointerDown={e=>{
     if(!interactive)return;
     e.preventDefault();
     e.stopPropagation();
     try{e.currentTarget.setPointerCapture(e.pointerId)}catch{}
     onDragStart(e,line.id);
   }}
 >
   <svg width="100%" height="100%" viewBox={`0 0 ${b.w} ${b.h}`} preserveAspectRatio="none">
     <defs><marker id={`arrow-${line.id}`} markerWidth={arrowSize} markerHeight={arrowSize} refX={arrowSize*0.9} refY={arrowHalf} orient="auto" markerUnits="userSpaceOnUse"><path d={`M 0 0 L ${arrowSize} ${arrowHalf} L 0 ${arrowSize} Z`} fill={displayColor}/></marker></defs>
     <path d={path(line.points,b)} fill="none" stroke={displayColor} strokeWidth={line.width} strokeLinecap={line.arrow?"butt":"round"} strokeLinejoin="round" markerEnd={line.arrow?`url(#arrow-${line.id})`:undefined}/>
   </svg>
   {selected&&<><div className="line-controls" onPointerDown={e=>e.stopPropagation()}><input title={language==="ja"?"線色":language==="ko"?"선 색상":language==="zh"?"线条颜色":"Line color"} type="color" value={displayColor} onChange={e=>onChange(line.id,{color:toStoredColor(e.target.value,theme,autoInvert)})}/><select title={language==="ja"?"太さ":language==="ko"?"굵기":language==="zh"?"粗细":"Width"} value={line.width} onChange={e=>onChange(line.id,{width:Number(e.target.value)})}><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="5">5</option><option value="8">8</option><option value="12">12</option></select><button title={language==="ja"?"接続解除":language==="ko"?"연결 해제":language==="zh"?"取消连接":"Disconnect"} onClick={()=>onChange(line.id,{startAnchor:undefined,endAnchor:undefined})}>⛓</button><button title={language==="ja"?"削除":language==="ko"?"삭제":language==="zh"?"删除":"Delete"} onClick={()=>onDelete(line.id)}>×</button></div><div className="line-resize" onPointerDown={e=>onResizeStart(e,line.id)}/></>}
 </div>
}
