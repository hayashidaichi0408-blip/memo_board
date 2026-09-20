import { useRef, useState } from "react";
import type { MemoCard, Point, Stroke, Viewport } from "../types";
import { makeId } from "../utils";
function smooth(points:Point[]){if(!points.length)return "";if(points.length===1)return `M ${points[0].x} ${points[0].y}`;let d=`M ${points[0].x} ${points[0].y}`;for(let i=1;i<points.length-1;i++){const a=points[i],b=points[i+1];d+=` Q ${a.x} ${a.y} ${(a.x+b.x)/2} ${(a.y+b.y)/2}`;}const a=points.at(-2)!,b=points.at(-1)!;return d+` Q ${a.x} ${a.y} ${b.x} ${b.y}`;}
type Props={strokes:Stroke[];viewport:Viewport;active:boolean;mode:"paint"|"eraser";color:string;width:number;cards:MemoCard[];onChange:(s:Stroke[])=>void;onErase:(points:Point[])=>void};
export function PaintOverlay({strokes,viewport,active,mode,color,width,cards,onChange,onErase}:Props){
 const liveRef=useRef<Point[]>([]);const [live,setLive]=useState<Point[]>([]);
 const worldPoint=(e:React.PointerEvent<SVGSVGElement>):Point=>{const r=e.currentTarget.getBoundingClientRect();return{x:(e.clientX-r.left-viewport.x)/viewport.zoom,y:(e.clientY-r.top-viewport.y)/viewport.zoom}};
 const screenPoints=(pts:Point[])=>pts.map(p=>`${viewport.x+p.x*viewport.zoom},${viewport.y+p.y*viewport.zoom}`).join(" ");
 const renderStroke=(s:Stroke,liveStroke=false)=><path className={liveStroke&&mode==="eraser"?"eraser-live":""} d={smooth(s.points.map(p=>({x:viewport.x+p.x*viewport.zoom,y:viewport.y+p.y*viewport.zoom})))} fill="none" stroke={liveStroke?color:s.color} strokeWidth={(liveStroke?width:s.width)*viewport.zoom} strokeLinecap="round" strokeLinejoin="round"/>;
 const end=()=>{const pts=liveRef.current;if(pts.length>1){if(mode==="paint")onChange([...strokes,{id:makeId("stroke"),points:pts,color,width}]);else onErase(pts)}liveRef.current=[];setLive([])};
 const capture=<svg className={`paint-capture ${active?"is-active":""}`} onPointerDown={e=>{if(!active)return;const p=worldPoint(e);const inside=cards.some(c=>p.x>=c.x&&p.x<=c.x+c.width&&p.y>=c.y&&p.y<=c.y+(c.collapsed?c.collapsedHeight:c.height));if(inside)return;e.currentTarget.setPointerCapture(e.pointerId);liveRef.current=[p];setLive([p])}} onPointerMove={e=>{if(!active||!liveRef.current.length)return;const p=worldPoint(e);liveRef.current=[...liveRef.current,p];setLive([...liveRef.current])}} onPointerUp={end} onPointerCancel={end}><rect x="0" y="0" width="100%" height="100%" fill="transparent"/></svg>;
 return <><svg className="paint-display" aria-hidden="true">{strokes.map(s=><g key={s.id}>{renderStroke(s)}</g>)}{live.length>1&&renderStroke({id:"live",points:live,color,width},true)}</svg>{capture}</>;
}
