import { useEffect, useRef, useState } from "react";
import type { Point, Stroke, Language } from "../types";
import { t } from "../i18n";
import { fileToDataUrl, makeId, sanitizeHtml } from "../utils";

function smoothPath(points:Point[]){
  if(!points.length)return "";
  if(points.length===1)return `M ${points[0].x} ${points[0].y}`;
  let d=`M ${points[0].x} ${points[0].y}`;
  for(let i=1;i<points.length-1;i++){
    const a=points[i],b=points[i+1];
    d+=` Q ${a.x} ${a.y} ${(a.x+b.x)/2} ${(a.y+b.y)/2}`;
  }
  const a=points.at(-2)!,b=points.at(-1)!;
  return d+` Q ${a.x} ${a.y} ${b.x} ${b.y}`;
}

function StrokeLayer({strokes,live,liveColor,liveWidth,eraser}:{strokes:Stroke[];live:Point[];liveColor:string;liveWidth:number;eraser:boolean}){
  const render=(s:Stroke,color=s.color,width=s.width,eraser=false)=><path className={eraser?"eraser-live":""} d={smoothPath(s.points)} fill="none" stroke={color} strokeWidth={width} strokeLinecap="round" strokeLinejoin="round"/>;
  return <svg className="card-editor-paint-layer" aria-hidden="true">{strokes.map(s=>s.points.length>0&&render(s))}{live.length>0&&render({id:"live",points:live,color:liveColor,width:liveWidth},liveColor,liveWidth,eraser)}</svg>;
}

type Props={
  html:string;images:string[];onChange:(h:string)=>void;onAddImage:(s:string)=>void;onPaint:()=>void;onErase:()=>void;onAddChild:()=>void;
  lineHeight?:number;onLineHeightChange:(n:number)=>void;paintMode:null|"paint"|"eraser";strokes:Stroke[];
  onExitPaint:()=>void;paintColor:string;paintWidth:number;onPaintStroke:(s:Stroke)=>void;onEraseStroke:(points:Point[])=>void;zoom?:number;language:Language;
};

export function CardEditor({html,onChange,onAddImage,onPaint,onErase,onAddChild,lineHeight=1.2,onLineHeightChange,paintMode,strokes,paintColor,paintWidth,onPaintStroke,onEraseStroke,onExitPaint,zoom=1,language}:Props){
  const tr=(k:Parameters<typeof t>[1])=>t(language,k);
  const editorRef=useRef<HTMLDivElement>(null);
  const editingRef=useRef(false);
  const fileRef=useRef<HTMLInputElement>(null);
  const liveRef=useRef<Point[]>([]);
  const imageDragRef=useRef<{startX:number;startY:number;width:number;height:number;img:HTMLImageElement;corner:boolean}|null>(null);
  const [live,setLive]=useState<Point[]>([]);
  // The text-formatting toolbar is hidden by default; the choice is remembered on this device.
  const [toolbarOpen,setToolbarOpenState]=useState(()=>{try{return localStorage.getItem("vorthink-editor-toolbar-v1")==="open"}catch{return false}});
  const setToolbarOpen=(v:boolean)=>{setToolbarOpenState(v);try{localStorage.setItem("vorthink-editor-toolbar-v1",v?"open":"closed")}catch{}};
  const toolbarLabelShow=language==="ja"?"ツールバーを表示":language==="ko"?"도구 모음 표시":language==="zh"?"显示工具栏":"Show toolbar";
  const toolbarLabelHide=language==="ja"?"ツールバーを非表示":language==="ko"?"도구 모음 숨기기":language==="zh"?"隐藏工具栏":"Hide toolbar";
  const [fontColor,setFontColor]=useState("#252933");
  const [highlight,setHighlight]=useState("#fff1a8");
  const [selectedImage,setSelectedImage]=useState<HTMLImageElement|null>(null);
  const [,setImageTick]=useState(0);

  useEffect(()=>{
    // Stored HTML may come from other people (shared boards): never write it into the DOM unsanitized.
    if(editorRef.current && !editingRef.current && editorRef.current.innerHTML!==html)editorRef.current.innerHTML=sanitizeHtml(html);
  },[html]);

  const command=(name:string,value?:string)=>{
    editorRef.current?.focus();
    document.execCommand(name,false,value);
    if(editorRef.current)onChange(editorRef.current.innerHTML);
  };

  const insertImageWithReasonableSize=(src:string)=>{
    const editor=editorRef.current;
    if(!editor)return;
    editor.focus();
    document.execCommand("insertImage",false,src);
    const imgs=Array.from(editor.querySelectorAll("img"));
    const img=imgs.at(-1) as HTMLImageElement|undefined;
    if(img){
      img.style.maxWidth="none";
      img.style.height="auto";
      img.style.display="block";
      img.style.margin="8px 0";
      const available=Math.max(180,editor.clientWidth-30);
      const natural=img.naturalWidth||available;
      const initialWidth=Math.min(natural,available);
      img.style.width=`${initialWidth}px`;
      img.style.borderRadius="9px";
      setSelectedImage(img);
    }
    onChange(editor.innerHTML);
  };

  const insertTable=()=>{
    const rowInput=window.prompt(language==="ja"?"表の行数（1〜12）":"Number of rows (1–12)","3");if(rowInput===null)return;
    const colInput=window.prompt(language==="ja"?"表の列数（1〜10）":"Number of columns (1–10)","3");if(colInput===null)return;
    const rows=Math.max(1,Math.min(12,Number(rowInput)||3));
    const cols=Math.max(1,Math.min(10,Number(colInput)||3));
    const table=`<table style="border-collapse:collapse;width:100%;table-layout:fixed;margin:8px 0"><tbody>${Array.from({length:rows},(_,r)=>`<tr>${Array.from({length:cols},(_,c)=>`<td style="border:1px solid #9aa3b2;padding:7px;min-width:40px;vertical-align:top">${r===0?`見出し${c+1}`:"　"}</td>`).join("")}</tr>`).join("")}</tbody></table><p><br></p>`;
    const editor=editorRef.current;if(!editor)return;editor.focus();document.execCommand("insertHTML",false,table);onChange(editor.innerHTML);
  };

  const chooseImage=async(e:React.ChangeEvent<HTMLInputElement>)=>{
    const f=e.target.files?.[0];
    e.target.value="";
    if(!f?.type.startsWith("image/"))return;
    const src=await fileToDataUrl(f);
    onAddImage(src);
    insertImageWithReasonableSize(src);
  };

  // The editor lives inside the zoomed board. Convert screen pixels back to the editor's
  // unscaled coordinate system so ink stays exactly under the pointer at every zoom.
  const localPoint=(e:React.PointerEvent<SVGSVGElement>):Point=>{
    const svg=e.currentTarget;
    const r=svg.getBoundingClientRect();
    const w=Math.max(1,r.width);
    const h=Math.max(1,r.height);
    return {x:((e.clientX-r.left)/Math.max(.001,r.width))*w,y:((e.clientY-r.top)/Math.max(.001,r.height))*h};
  };

  const beginPaint=(e:React.PointerEvent<SVGSVGElement>)=>{
    if(!paintMode)return;
    e.preventDefault();e.stopPropagation();e.currentTarget.setPointerCapture(e.pointerId);
    const p=localPoint(e);liveRef.current=[p];setLive([p]);
  };
  const movePaint=(e:React.PointerEvent<SVGSVGElement>)=>{
    if(!paintMode||!liveRef.current.length)return;
    e.preventDefault();
    const p=localPoint(e);
    liveRef.current=[...liveRef.current,p];
    setLive([...liveRef.current]);
  };
  const endPaint=()=>{
    const pts=liveRef.current;
    if(pts.length>1){
      if(paintMode==="paint")onPaintStroke({id:makeId("stroke"),points:pts,color:paintColor,width:paintWidth});
      else onEraseStroke(pts);
    }
    liveRef.current=[];setLive([]);
  };

  const imageRect=()=>{
    if(!selectedImage||!editorRef.current)return null;
    const er=editorRef.current.getBoundingClientRect();
    const ir=selectedImage.getBoundingClientRect();
    const z=Math.max(0.001,zoom);
    // Both the editor and the image live inside the zoomed whiteboard. getBoundingClientRect()
    // returns screen pixels, while the resize handles use the editor's unscaled CSS coordinates.
    return {left:(ir.left-er.left)/z+editorRef.current.scrollLeft,top:(ir.top-er.top)/z+editorRef.current.scrollTop,width:ir.width/z,height:ir.height/z};
  };
  const rect=imageRect();
  const startImageResize=(e:React.PointerEvent<HTMLDivElement>)=>{
    if(!selectedImage)return;
    e.preventDefault();e.stopPropagation();
    const target=e.currentTarget;
    target.setPointerCapture?.(e.pointerId);
    imageDragRef.current={startX:e.clientX,startY:e.clientY,width:selectedImage.getBoundingClientRect().width/Math.max(.001,zoom),height:selectedImage.getBoundingClientRect().height/Math.max(.001,zoom),img:selectedImage,corner:true};
  };
  useEffect(()=>{
    const move=(e:PointerEvent)=>{
      const d=imageDragRef.current;
      if(!d)return;
      e.preventDefault();
      const dx=(e.clientX-d.startX)/Math.max(.001,zoom);
      const dy=(e.clientY-d.startY)/Math.max(.001,zoom);
      // Keep resizing continuous. Do not call React/onChange during the drag:
      // rerendering the contenteditable replaces the <img> node and makes the
      // handle appear to stop after the first movement. Commit only on pointerup.
      const delta=(dx+dy)*0.22;
      const width=Math.max(80,d.width+delta);
      d.img.style.width=`${width}px`;
      d.img.style.maxWidth="none";
      d.img.style.height="auto";
      d.img.style.display="block";
      setImageTick(v=>v+1);
    };
    const up=()=>{
      const d=imageDragRef.current;
      if(d && editorRef.current)onChange(editorRef.current.innerHTML);
      imageDragRef.current=null;
    };
    window.addEventListener("pointermove",move);window.addEventListener("pointerup",up);
    return()=>{window.removeEventListener("pointermove",move);window.removeEventListener("pointerup",up)};
  },[onChange,zoom]);

  return <div className="card-editor">
    <div className="rich-editor-wrap">
      <div
        ref={editorRef}
        className={`rich-editor ${paintMode?"paint-text-disabled":""}`}
        style={{lineHeight}}
        contentEditable={!paintMode}
        suppressContentEditableWarning
        data-placeholder={language==="ja"?"ここに詳しい説明を書いてください…":language==="ko"?"여기에 자세한 설명을 입력하세요…":language==="zh"?"在这里输入详细说明…":"Write a detailed description here…"}
        onClick={e=>{const t=e.target as HTMLElement;if(t.tagName==="IMG")setSelectedImage(t as HTMLImageElement);else setSelectedImage(null)}}
        onFocus={()=>{editingRef.current=true}}
        onBlur={()=>{editingRef.current=false;if(editorRef.current)onChange(editorRef.current.innerHTML)}}
        onInput={()=>editorRef.current&&onChange(editorRef.current.innerHTML)}
        onDrop={async e=>{if(paintMode)return;e.preventDefault();e.stopPropagation();const f=e.dataTransfer.files?.[0];if(f?.type.startsWith("image/")){const src=await fileToDataUrl(f);onAddImage(src);insertImageWithReasonableSize(src)}}}
        onDragOver={e=>{e.preventDefault();e.stopPropagation()}}
      />

      {paintMode&&<svg className="card-editor-paint-capture" onPointerDown={beginPaint} onPointerMove={movePaint} onPointerUp={endPaint} onPointerCancel={endPaint}>
        <rect x="0" y="0" width="100%" height="100%" fill="transparent"/>
      </svg>}
      <StrokeLayer strokes={strokes} live={live} liveColor={paintColor} liveWidth={paintWidth} eraser={paintMode==="eraser"}/>
      {paintMode&&<div className="paint-direct-badge">{paintMode==="paint"?tr("paintModeHelp"):tr("eraserModeHelp")}</div>}

      {rect&&selectedImage&&<div className="inline-image-corner-resize" data-corner="true" style={{left:rect.left+rect.width-9,top:rect.top+rect.height-9}} onPointerDown={startImageResize} title={language==="ja"?"画像の大きさを変更":language==="ko"?"이미지 크기 변경":language==="zh"?"调整图片大小":"Resize image"}/>}
    </div>
    {toolbarOpen&&<div className="editor-toolbar">
      <button type="button" title={language==="ja"?"太字":"Bold"} onClick={()=>command("bold")}><b>B</b></button>
      <button type="button" title={language==="ja"?"斜体":"Italic"} onClick={()=>command("italic")}><i>I</i></button>
      <button type="button" title={language==="ja"?"下線":"Underline"} onClick={()=>command("underline")}><u>U</u></button>
      <span className="editor-divider"/>
      <label className="mini-color" title={language==="ja"?"文字色":language==="ko"?"글자 색상":language==="zh"?"文字颜色":"Text color"}>A<input value={fontColor} type="color" onChange={e=>{setFontColor(e.target.value);command("foreColor",e.target.value)}}/></label>
      <label className="mini-color mini-color--highlight" title={language==="ja"?"ハイライト":language==="ko"?"하이라이트":language==="zh"?"高亮":"Highlight"}>●<input value={highlight} type="color" onChange={e=>{setHighlight(e.target.value);command("hiliteColor",e.target.value)}}/></label>
      <label className="line-height-icon" title="行間">↕<select aria-label="行間" value={lineHeight} onChange={e=>onLineHeightChange(Number(e.target.value))}><option value="0.55">0.55</option><option value="0.7">0.70</option><option value="0.9">0.90</option><option value="1.1">1.10</option><option value="1.4">1.40</option><option value="1.8">1.80</option><option value="2.3">2.30</option></select></label>
      <span className="editor-divider"/>
      <button type="button" title={tr("addImage")} onClick={()=>fileRef.current?.click()}>▧</button>
      <button type="button" className={paintMode==="paint"?"editor-active-tool":""} title={tr("paint")} onClick={onPaint}>✎</button>
      <button type="button" className={paintMode==="eraser"?"editor-active-tool":""} title={tr("eraser")} onClick={onErase}><span className="eraser-icon" aria-hidden="true" /></button>
      <button type="button" title={language==="ja"?"表を挿入":"Insert table"} onClick={insertTable}>▦</button>
      <button type="button" className="child-add-button" title={language==="ja"?"小メモを追加":language==="ko"?"작은 메모 추가":language==="zh"?"添加小便签":"Add small memo"} onClick={onAddChild}>＋</button>
      <button type="button" className="editor-toolbar-toggle" title={toolbarLabelHide} aria-label={toolbarLabelHide} onClick={()=>setToolbarOpen(false)}>
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M3 3l18 18"/><path d="M10.6 6.1A10.7 10.7 0 0 1 12 6c6 0 9.5 6 9.5 6a17 17 0 0 1-3 3.6"/><path d="M6.6 6.6A17 17 0 0 0 2.5 12S6 18 12 18c1.4 0 2.6-.3 3.7-.8"/><path d="M9.9 9.9a3 3 0 0 0 4.2 4.2"/></svg>
      </button>
    </div>}
    <input ref={fileRef} type="file" accept="image/*" hidden onChange={chooseImage}/>
    {!toolbarOpen&&<button type="button" className="editor-toolbar-show" title={toolbarLabelShow} aria-label={toolbarLabelShow} onPointerDown={e=>e.stopPropagation()} onClick={()=>setToolbarOpen(true)}>
      <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z"/><circle cx="12" cy="12" r="3"/></svg>
    </button>}
  </div>;
}
