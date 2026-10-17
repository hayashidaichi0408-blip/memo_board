import { useMemo, useState } from "react";
import type { BoardDocument, MemoCard, Language } from "../types";
import { sortFavoriteCards } from "../utils";
import { t } from "../i18n";

type Props = { cards: MemoCard[]; slides?: BoardDocument[]; currentSlideId?: string; onFocus:(id:string)=>void; onOpenSlide?:(id:string,cardId?:string)=>void; onToggleFavorite:(id:string)=>void; onRenameSlide?:(id:string)=>void; onAddSlide?:()=>void; readOnly?:boolean; language:Language };
function textOf(c:MemoCard){return c.content.replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim()}
export function Sidebar({cards,slides=[],currentSlideId,onFocus,onOpenSlide,onToggleFavorite,onRenameSlide,onAddSlide,readOnly,language}:Props){
 const tr=(k:Parameters<typeof t>[1])=>t(language,k); const [open,setOpen]=useState<Record<string,boolean>>({}); const [slideMenu,setSlideMenu]=useState<string|null>(null); const [q,setQ]=useState(""); const [field,setField]=useState<"slideTitle"|"cardTitle"|"content">("cardTitle");
 const sorted=useMemo(()=>sortFavoriteCards(cards),[cards]); const slideList=[...slides].sort((a,b)=>(a.slideOrder||1)-(b.slideOrder||1));
 const hits=useMemo(()=>{const query=q.trim().toLowerCase();if(!query)return [];return slideList.flatMap(s=>s.cards.flatMap(c=>{const hay=field==="slideTitle"?(s.slideTitle||tr("slide1")):field==="content"?textOf(c):c.title;return hay.toLowerCase().includes(query)?[{slide:s,card:c}]:[]}))},[q,field,slideList,language]);
 return <aside className="sidebar">
   <div className="sidebar-search"><div className="sidebar-search-title">{tr("search")}</div><div className="sidebar-search-row"><select value={field} onChange={e=>setField(e.target.value as any)}><option value="slideTitle">{tr("pageTitle")}</option><option value="cardTitle">{tr("cardTitle")}</option><option value="content">{tr("content")}</option></select><input value={q} onChange={e=>setQ(e.target.value)} placeholder={tr("searchBoard")}/></div></div>
   <div className="sidebar-slides-heading"><div className="sidebar-slides-title">{tr("slide")}</div><button className="sidebar-add-slide" type="button" disabled={readOnly} onClick={onAddSlide} title={tr("addSlide")}>スライド＋</button></div>
   <div className="sidebar-slides">{slideList.map((s,i)=><div key={s.id} className={`slide-nav-item ${s.id===currentSlideId?"active":""}`}><button className="slide-nav-main" type="button" onClick={()=>onOpenSlide?.(s.id)}><span>{i+1}</span><span>{s.slideTitle||s.name||`${tr("slide")} ${i+1}`}</span></button><div className="slide-nav-menu-wrap"><button className="slide-nav-menu" type="button" title={tr("slideMenu")} onClick={()=>setSlideMenu(v=>v===s.id?null:s.id)}>•••</button>{slideMenu===s.id&&<div className="slide-nav-menu-pop" onPointerDown={e=>e.stopPropagation()}><button onClick={()=>{onRenameSlide?.(s.id);setSlideMenu(null)}}>{tr("rename")}</button></div>}</div></div>)}</div>
   {q.trim()?<div className="sidebar-search-results">{hits.map(h=><button key={`${h.slide.id}-${h.card.id}`} className="sidebar-result" onClick={()=>onOpenSlide?.(h.slide.id,h.card.id)}><strong>{h.card.title||tr("untitled")}</strong><small>{h.slide.slideTitle||tr("slide")} — {h.card.title}</small></button>)}{!hits.length&&<div className="sidebar-empty">{tr("noResults")}</div>}</div>:<>
     <div className="sidebar-title">{tr("boardMemos")}</div>
     <div className="sidebar-list">
       {sorted.map(card=><div className="sidebar-item" key={card.id}>
         <div className="sidebar-row">
           {card.children.length?<button className="sidebar-chevron-button" type="button" onClick={()=>setOpen(v=>({...v,[card.id]:!v[card.id]}))}>{open[card.id]?"⌄":"›"}</button>:<span className="sidebar-chevron-spacer"/>}
           <button className="sidebar-main" type="button" onClick={()=>onFocus(card.id)}><span className="sidebar-card-dot"/><span className="sidebar-card-title">{card.title||tr("untitled")}</span></button>
           <button className={`favorite-button ${card.favorite?"is-favorite":""}`} type="button" onClick={()=>onToggleFavorite(card.id)} title={card.favorite?tr("favoriteRemove"):tr("favoriteAdd")}>{card.favorite?"★":"☆"}</button>
         </div>
         {card.children.length&&open[card.id]?<div className="sidebar-children">{card.children.map(ch=><button key={ch.id} className="sidebar-child" type="button" onClick={()=>onFocus(card.id)}>↳ {ch.title||tr("smallMemo")}</button>)}</div>:null}
       </div>)}
       {!sorted.length&&<div className="sidebar-empty">{tr("noMemos")}</div>}
     </div>
   </>}

 </aside>
}
