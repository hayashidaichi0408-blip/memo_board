import { useEffect, useMemo, useState } from "react";
import type { VorthinkUser as User } from "../authTypes";
import type { BoardDocument, SharedUser, SharePermission, ThemeMode, BackgroundPreset } from "../types";
import type { UserPlanProfile } from "../entitlements";
import { FREE_MAX_BOARDS, PREMIUM_MONTHLY_YEN, isPermanentAdmin } from "../entitlements";
import type { Language } from "../types";
import { t } from "../i18n";

type SearchHit = { board: BoardDocument; cardId?: string; cardTitle?: string; snippet: string; match:"boardTitle"|"slideTitle"|"cardTitle"|"content" };
type Props = {
  upgradeRequest?: number;
  boards: BoardDocument[]; currentUser: User; onOpen:(id:string,cardId?:string)=>void; onCreate:()=>void; onCreateSlide:(deckId:string)=>void;
  onRename:(id:string)=>void; onRenameDeck:(deckId:string)=>void; onDelete:(id:string)=>void; onCreateFromSearch:(hits:SearchHit[],mode:"cards"|"slides")=>void;
  onSetLabels:(deckId:string,labels:string[])=>void; onToggleBoardFavorite:(deckId:string)=>void;
  onShare:(deckId:string,email:string,permission:SharePermission)=>Promise<{ok:boolean;message:string}>;
  onRemoveShare:(deckId:string,uid:string)=>Promise<void>; onSignOut:()=>Promise<void>;
  premium:boolean; planProfile:UserPlanProfile|null; planLoading:boolean;
  onGrantPremium:(email:string,days:number)=>Promise<{ok:boolean;message:string}>;
  onUpgrade:()=>Promise<void>;
  theme:ThemeMode; onToggleTheme:()=>void; language:Language; onLanguageChange:(v:Language)=>void; homeBackground:BackgroundPreset; onHomeBackgroundChange:(p:BackgroundPreset)=>void;
};

function groups(boards:BoardDocument[],language:Language){
 const tr=(k:Parameters<typeof t>[1])=>t(language,k);
 const map=new Map<string,BoardDocument[]>();
 for(const b of boards){const id=b.deckId||b.id;const arr=map.get(id)||[];arr.push(b);map.set(id,arr)}
 return [...map.entries()].map(([id,slides])=>({
   id,name:slides[0]?.deckName||slides[0]?.name||tr("untitledBoard"),
   favorite:slides.some(s=>s.favorite===true),
   labels:[...new Set(slides.flatMap(s=>s.labels||[]))],
   sharedWith:(slides[0]?.sharedMembers?.length?slides[0].sharedMembers:slides[0]?.sharedWith)||[],sharedOwner:slides[0]?.sharedOwner,
   readOnly:!!slides[0]?.readOnly,permission:slides[0]?.permission,
   slides:[...slides].sort((a,b)=>(a.slideOrder||1)-(b.slideOrder||1))
 }))
}
function textOf(c:any){return String(c.content||"").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim()}
const permissionLabel=(p:SharePermission|undefined,language:Language)=>p==="invite"?t(language,"permissionInvite"):p==="edit"?t(language,"permissionEdit"):t(language,"permissionView");


function ToolIcon({kind}:{kind:string}){
  if(kind==="select") return <span className="guide-icon select-tool-icon" aria-hidden="true"/>;
  if(kind==="text") return <span className="guide-icon text-tool-icon text-tool-icon-only" aria-hidden="true">T</span>;
  if(kind==="shapeText") return <span className="guide-icon text-shape-tool-icon" aria-hidden="true"><span>T</span></span>;
  if(kind==="eraser") return <span className="guide-icon eraser-icon" aria-hidden="true"/>;
  if(kind==="shape") return <span className="guide-icon shape-tool-main-icon" aria-hidden="true"/>;
  if(kind==="arrow") return <span className="guide-icon guide-arrow-icon" aria-hidden="true">➜</span>;
  if(kind==="line") return <span className="guide-icon guide-line-icon" aria-hidden="true">╱</span>;
  if(kind==="paint") return <span className="guide-icon guide-paint-icon" aria-hidden="true">✎</span>;
  return <span className="guide-icon guide-hand-icon" aria-hidden="true">✋</span>;
}
function ToolGuidePage({theme,language}:{theme:ThemeMode;language:Language}){
 const tr=(k:Parameters<typeof t>[1])=>t(language,k);
 const items=[
  ["select",tr("toolSelect"),tr("guideSelect")],["move",tr("toolMove"),tr("guideMove")],["text",tr("toolText"),tr("guideText")],["shapeText",tr("toolShapeText"),tr("guideShapeText")],["shape",tr("toolShape"),tr("guideShape")],["line",tr("toolLine"),tr("guideLine")],["arrow",tr("toolArrow"),tr("guideArrow")],["paint",tr("toolPaint"),tr("guidePaint")],["eraser",tr("toolEraser"),tr("guideEraser")]
 ];
 return <section className={`tool-guide-page ${theme}`}><div className="tool-guide-page-head"><div><span className="home-eyebrow">VORTHINK GUIDE</span><h1>{tr("guidePageTitle")}</h1><p>{tr("guidePageSub")}</p></div></div><div className="tool-guide-cards">{items.map(([kind,title,desc])=><article className="tool-guide-card" key={kind}><div className="tool-guide-icon-box"><ToolIcon kind={kind}/></div><div><h3>{title}</h3><p>{desc}</p></div></article>)}</div><div className="tool-guide-note"><strong>{tr("rangeSelect")}</strong><span>{tr("rangeSelectDesc")}</span></div></section>;
}

export function Home({upgradeRequest=0,boards,currentUser,premium,planProfile,planLoading,onOpen,onCreate,onCreateSlide,onRename,onRenameDeck,onDelete,onCreateFromSearch,onSetLabels,onToggleBoardFavorite,onShare,onRemoveShare,onGrantPremium,onUpgrade,onSignOut,theme,onToggleTheme,language,onLanguageChange,homeBackground,onHomeBackgroundChange}:Props){
 const [query,setQuery]=useState("");
 const [field,setField]=useState<"boardTitle"|"slideTitle"|"cardTitle"|"content">("cardTitle");
 const [filter,setFilter]=useState<string>("all");
 const [menu,setMenu]=useState<string|null>(null);
 const [labelModal,setLabelModal]=useState<string|null>(null);
 const [shareModal,setShareModal]=useState<string|null>(null);
 const [newLabel,setNewLabel]=useState("");
 const [shareEmail,setShareEmail]=useState("");
 const [boardSort,setBoardSort]=useState<"created"|"used">("created");
 const [recentEmails,setRecentEmails]=useState<string[]>(()=>{try{return JSON.parse(localStorage.getItem("memo-share-recent-emails")||"[]")}catch{return []}});
 const [teamOpen,setTeamOpen]=useState(false); const [teamName,setTeamName]=useState(""); const [teamEmails,setTeamEmails]=useState(""); const [teams,setTeams]=useState<Array<{name:string;emails:string[]}>>(()=>{try{return JSON.parse(localStorage.getItem("memo-share-teams")||"[]")}catch{return []}});
 const [sharePermission,setSharePermission]=useState<SharePermission>("view");
 const [shareMessage,setShareMessage]=useState("");
 const [profileOpen,setProfileOpen]=useState(false);
 const [sharedPersonQuery,setSharedPersonQuery]=useState("");
 const [sharedPersonDetail,setSharedPersonDetail]=useState<SharedUser|null>(null);
 const [createOpen,setCreateOpen]=useState(false);
 const [adminEmail,setAdminEmail]=useState("");
 const [adminDays,setAdminDays]=useState("30");
 const [adminMessage,setAdminMessage]=useState("");
 const [adminOpen,setAdminOpen]=useState(false); const [guideOpen,setGuideOpen]=useState(false); const [upgradePrompt,setUpgradePrompt]=useState(false);
 useEffect(()=>{if(upgradeRequest>0)setUpgradePrompt(true)},[upgradeRequest]);
 const tr=(k:Parameters<typeof t>[1])=>t(language,k);
 const deckGroups=useMemo(()=>groups(boards,language),[boards,language]);
 const labels=useMemo(()=>[...new Set(deckGroups.flatMap(d=>d.labels))].sort(),[deckGroups]);
 const outgoingDecks=useMemo(()=>deckGroups.filter(d=>!d.sharedOwner&&d.sharedWith.length>0),[deckGroups]);
 const incomingDecks=useMemo(()=>deckGroups.filter(d=>!!d.sharedOwner),[deckGroups]);
 const sharedPeople=useMemo(()=>{const source=filter==="sharedIn"?incomingDecks:outgoingDecks;const m=new Map<string,SharedUser>();for(const d of source){if(filter==="sharedIn"){if(d.sharedOwner&&d.sharedOwner.uid!==currentUser.uid)m.set(d.sharedOwner.uid,d.sharedOwner);}else for(const u of d.sharedWith){if(u.uid!==currentUser.uid)m.set(u.uid,u)}}return [...m.values()].sort((a,b)=>(a.displayName||a.email||"").localeCompare(b.displayName||b.email||""))},[filter,incomingDecks,outgoingDecks,currentUser.uid]);
 const visiblePeople=useMemo(()=>{const q=sharedPersonQuery.trim().toLowerCase();if(!q)return sharedPeople;return sharedPeople.filter(p=>(p.email||"").toLowerCase().includes(q)||(p.displayName||"").toLowerCase().includes(q))},[sharedPeople,sharedPersonQuery]);
 const visibleSharedDecks=useMemo(()=>{const source=filter==="sharedIn"?incomingDecks:outgoingDecks;const q=sharedPersonQuery.trim().toLowerCase();if(!q)return source;return source.filter(d=>{const people=filter==="sharedIn"?(d.sharedOwner?[d.sharedOwner]:[]):d.sharedWith;return people.some(p=>(p.email||"").toLowerCase().includes(q)||(p.displayName||"").toLowerCase().includes(q))})},[filter,incomingDecks,outgoingDecks,sharedPersonQuery]);
 const visibleDecks=useMemo(()=>deckGroups.filter(d=>{
   if(filter==="all")return true;
   if(filter==="favorite")return d.favorite===true;
   if(filter.startsWith("label:"))return d.labels.includes(filter.slice(6));
   return true;
 }).sort((a,b)=>boardSort==="created"?(a.slides[0].createdAt??a.slides[0].updatedAt)-(b.slides[0].createdAt??b.slides[0].updatedAt):(b.slides[0].lastOpenedAt??b.slides[0].updatedAt)-(a.slides[0].lastOpenedAt??a.slides[0].updatedAt)),[deckGroups,filter,boardSort]);
 const hits=useMemo<SearchHit[]>(()=>{
   const q=query.trim().toLowerCase();if(!q)return[];const out:SearchHit[]=[];
   for(const b of boards){
    if(field==="boardTitle"){const title=b.deckName||b.name;if(title.toLowerCase().includes(q))out.push({board:b,snippet:title,match:field})}
    else if(field==="slideTitle"){const title=b.slideTitle||tr("slide1");if(title.toLowerCase().includes(q))out.push({board:b,snippet:`${b.deckName||b.name} — ${title}`,match:field})}
    else for(const c of b.cards){const title=c.title||tr("untitled"),content=textOf(c),hay=field==="content"?content:title;if(hay.toLowerCase().includes(q))out.push({board:b,cardId:c.id,cardTitle:title,snippet:content.slice(0,120),match:field})}
   }
   return out;
 },[boards,query,field]);
 const openHit=(h:SearchHit)=>{if(h.match==="boardTitle"){const deck=deckGroups.find(d=>d.id===(h.board.deckId||h.board.id));if(deck)onOpen(deck.slides[0].id);return}onOpen(h.board.id,h.cardId)};
 const currentLabels=(deckId:string)=>deckGroups.find(d=>d.id===deckId)?.labels||[];
 const addLabel=(deckId:string)=>{const name=newLabel.trim();if(!name)return;onSetLabels(deckId,[...currentLabels(deckId),name]);setNewLabel("");};
 const doShare=async(deckId:string)=>{const emails=shareEmail.split(/[;,\s]+/).map(x=>x.trim().toLowerCase()).filter(x=>x.includes("@"));if(!emails.length){setShareMessage("メールアドレスを入力してください。");return;}setShareMessage(tr("sharing"));let last={ok:true,message:""};for(const email of [...new Set(emails)]){last=await onShare(deckId,email,sharePermission);if(!last.ok)break;}setShareMessage(last.ok?`${emails.length}件の共有処理が完了しました。`:last.message);if(last.ok){setRecentEmails(prev=>{const next=[...new Set([...emails,...prev])].slice(0,20);try{localStorage.setItem("memo-share-recent-emails",JSON.stringify(next))}catch{}return next});setShareEmail("")}};
 const saveTeam=()=>{const name=teamName.trim();const emails=[...new Set(teamEmails.split(/[;,\s]+/).map(x=>x.trim().toLowerCase()).filter(x=>x.includes("@")))];if(!name||!emails.length)return;setTeams(prev=>{const next=[...prev.filter(t=>t.name.toLowerCase()!==name.toLowerCase()),{name,emails}];try{localStorage.setItem("memo-share-teams",JSON.stringify(next))}catch{}return next});setTeamName("");setTeamEmails("");setTeamOpen(false)};
 const suggestions=useMemo(()=>{const q=shareEmail.trim().toLowerCase();if(!q)return[];return recentEmails.filter(e=>e.includes(q)).slice(0,5)},[shareEmail,recentEmails]);
 const activeShares=shareModal?deckGroups.find(d=>d.id===shareModal)?.sharedWith||[]:[];
 return <div className="home">
   <header className="home-header">
    <div className="home-brand"><img className="home-brand-logo" src={theme==="dark"?"/vorthink-header-dark.png":"/vorthink-header-light.png"} alt="Vorthink" /><div><div className="home-eyebrow">PERSONAL WORKSPACE</div><p>{tr("tagline")}</p></div></div>
    <div className="home-actions">
      <div className={`plan-badge ${premium?"premium":"free"}`}>{premium?`PREMIUM · ¥${PREMIUM_MONTHLY_YEN}/${tr("premiumPerMonth")}`:`FREE · ${Math.min(FREE_MAX_BOARDS,deckGroups.filter(d=>!d.readOnly).length)}/${FREE_MAX_BOARDS} ${tr("boards")}`}</div>
      <div className="search-box-large"><select value={field} onChange={e=>setField(e.target.value as typeof field)}><option value="boardTitle">{tr("board")}</option><option value="slideTitle">{tr("pageTitle")}</option><option value="cardTitle">{tr("cardTitle")}</option><option value="content">{tr("content")}</option></select><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={tr("search")}/></div>
      <button className="toolbar-button" title={theme==="dark"?tr("lightMode"):tr("darkMode")} onClick={onToggleTheme}>{theme==="dark"?"☀":"☾"}</button><label className="home-language-control" title={tr("language")}><span>🌐</span><select value={language} onChange={e=>{const v=e.target.value as Language; onLanguageChange(v)}}><option value="ja">{tr("japanese")}</option><option value="en">{tr("english")}</option><option value="ko">{tr("korean")}</option><option value="zh">{tr("chinese")}</option></select></label><label className="home-background-control" title={tr("homeBackground")}><span>{tr("background")}</span><select value={homeBackground} onChange={e=>onHomeBackgroundChange(e.target.value as BackgroundPreset)}><option value="plain">{tr("plain")}</option><option value="aurora">{tr("aurora")}</option><option value="dots">{tr("dots")}</option></select></label><button className="primary-button" onClick={onCreate}>{tr("newBoard")}</button>
      <div className="profile-wrap"><button type="button" className="profile-box" onMouseDown={e=>{e.preventDefault();e.stopPropagation();setProfileOpen(v=>!v)}}><span className="profile-avatar">{currentUser.photoURL?<img src={currentUser.photoURL} alt="" style={{width:"100%",height:"100%",borderRadius:"50%",objectFit:"cover"}}/>:(currentUser.displayName||currentUser.email||"U").slice(0,1).toUpperCase()}</span><span className="profile-text"><strong>{currentUser.displayName||tr("user")}</strong><span>{currentUser.email||""}</span></span><span>⌄</span></button>{profileOpen&&<div className="profile-menu" role="menu"><div className="profile-menu-head"><strong>{tr("googleAccount")}</strong><span>{currentUser.email||""}</span><small>{premium?`Premium (¥${PREMIUM_MONTHLY_YEN}/${tr("premiumPerMonth")})`:`${tr("free")} (${FREE_MAX_BOARDS} ${tr("boards")})`}</small></div><button type="button" onMouseDown={e=>{e.preventDefault();e.stopPropagation();setProfileOpen(false)}}>{tr("close")}</button><button type="button" className="danger-text" onMouseDown={e=>{e.preventDefault();e.stopPropagation();void onSignOut()}}>{tr("logout")}</button><>{!premium&&<button type="button" className="primary-button profile-upgrade-button" onMouseDown={e=>{e.preventDefault();e.stopPropagation();setProfileOpen(false);void onUpgrade()}}>{tr("continuePremium")}</button>}{isPermanentAdmin(currentUser.email)&&<button type="button" className="admin-profile-button" onMouseDown={e=>{e.preventDefault();e.stopPropagation();setAdminOpen(true);setProfileOpen(false);setAdminMessage("")}}>⚡ {tr("grantPremium")}</button>}</></div>}</div>
    </div>
   </header>
   <div className="home-layout">
    <aside className="home-sidebar">
      <div className="home-sidebar-title">{tr("library")}</div>
      <button className={`home-sidebar-button ${filter==="all"?"active":""}`} onClick={()=>{setGuideOpen(false);setFilter("all")}}><span>▦</span> {tr("all")} <span className="count">{deckGroups.length}</span></button>
      <button className={`home-sidebar-button ${filter==="favorite"?"active":""}`} onClick={()=>{setGuideOpen(false);setFilter("favorite")}}><span>☆</span> {tr("favorite")}</button><button className={`home-sidebar-button ${guideOpen?"active":""}`} onClick={()=>setGuideOpen(true)}><span className="tool-guide-sidebar-icon">T</span> {tr("toolGuide")}</button>
      <div className="home-sidebar-title">{tr("labelsTitle")}</div>
      <div className="label-list">{labels.map(l=><button key={l} className={`home-sidebar-button ${filter===`label:${l}`?"active":""}`} onClick={()=>{setGuideOpen(false);setFilter(`label:${l}`)}}><span className="label-dot"/> {l}</button>)}{!labels.length&&<div className="sidebar-hint">{tr("labelsHint")}</div>}</div>
      <div className="home-sidebar-title">{tr("share")}</div>
      <button className={`home-sidebar-button ${filter==="sharedOut"||filter==="sharedLocked"?"active":""}`} onClick={()=>{setGuideOpen(false);setFilter("sharedOut");setSharedPersonQuery("")}}><span>↗</span> {tr("sharedOut")}</button>
      <button className={`home-sidebar-button ${filter==="sharedIn"||filter==="sharedLocked"?"active":""}`} onClick={()=>{setGuideOpen(false);setFilter("sharedIn");setSharedPersonQuery("")}}><span>↙</span> {tr("sharedIn")}</button>
    </aside>
    <main className="home-main">
      {guideOpen ? <ToolGuidePage theme={theme} language={language}/> : <>
      {query.trim()&&<section className="home-search-results"><div className="search-results-head"><strong>{tr("searchResults")} <span>{hits.length}</span>{tr("items")}</strong><button className="toolbar-button" disabled={!hits.length} onClick={()=>setCreateOpen(true)}>{tr("create")}</button></div>{hits.map((h,i)=><button className="home-search-hit" key={`${h.board.id}-${h.cardId||"none"}-${i}`} onClick={()=>openHit(h)}><strong>{h.match==="boardTitle"?h.board.deckName||h.board.name:h.match==="slideTitle"?h.board.slideTitle||tr("slide1"):h.cardTitle}</strong><span>{h.board.deckName||h.board.name}{h.match!=="boardTitle"?` — ${h.board.slideTitle||tr("slide1")}${h.cardTitle?` — ${h.cardTitle}`:""}`:""}</span><small>{h.snippet}</small></button>)}{!hits.length&&<div className="library-empty">{tr("noMatch")}</div>}</section>}
      {(filter==="sharedOut"||filter==="sharedIn"||filter==="sharedLocked")&&<section className="shared-library-page">
        {!premium||filter==="sharedLocked" ? <><div className="shared-premium-banner"><div><span className="home-eyebrow">PREMIUM FEATURE</span><h2>{tr("sharedFeatureTitle")}</h2><p>{tr("sharedFeatureDesc")}</p></div><button className="primary-button" onClick={()=>setUpgradePrompt(true)}>{tr("premiumView")}</button></div><div className="shared-locked-grid">{(filter==="sharedIn"?incomingDecks:outgoingDecks).map(deck=><button type="button" className="shared-locked-tile" key={deck.id} onClick={()=>setUpgradePrompt(true)}><div className="shared-locked-preview"><span>🔒</span></div><strong>{deck.name}</strong><small>{filter==="sharedIn"?tr("sharedWithTitle"):tr("sharedByTitle")}</small></button>)}{!(filter==="sharedIn"?incomingDecks:outgoingDecks).length&&<div className="library-empty">{tr("sharedNo")}</div>}</div></> : <>
          <div className="shared-page-head"><div><span className="home-eyebrow">{filter==="sharedIn"?tr("sharedWithTitle"):tr("sharedByTitle")}</span><h2>{filter==="sharedIn"?tr("sharedWithTitle"):tr("sharedByTitle")}</h2><p>{filter==="sharedIn"?tr("sharedWithDesc"):tr("sharedByDesc")}</p></div><div className="shared-page-search"><span>⌕</span><input value={sharedPersonQuery} onChange={e=>setSharedPersonQuery(e.target.value)} placeholder={tr("search")}/></div></div>
          <div className="shared-people-strip">{visiblePeople.map(p=><button type="button" className="shared-person-avatar-button" key={p.uid} onClick={()=>setSharedPersonDetail(p)} title={p.email||p.displayName||tr("sharedUser")}><span className="shared-person-avatar">{p.photoURL?<img src={p.photoURL} alt=""/>:(p.displayName||p.email||"U").slice(0,1).toUpperCase()}</span><span>{p.displayName||p.email}</span></button>)}{!visiblePeople.length&&<span className="shared-empty-inline">{tr("sharedNoMatch")}</span>}</div>
          <div className="shared-board-grid">{visibleSharedDecks.map(deck=><article className="shared-board-tile" key={deck.id}><button type="button" className="shared-board-preview" onClick={()=>onOpen(deck.slides[0].id)}><div className="shared-preview-grid"/><div className="shared-preview-card"/>{deck.slides[0]?.ownerPlanFree&&<span className="shared-plan-lock">🔒</span>}<span className="shared-open-label">{deck.slides[0]?.ownerPlanFree?"プラン変更によりロック中":tr("open")}</span></button><div className="shared-tile-footer"><div><strong>{deck.name}</strong><span>{deck.slides.length} {tr("slideCount")} · {deck.slides.reduce((n,s)=>n+s.cards.length,0)} {tr("memoCount")}</span></div><div className="shared-row-persons">{(filter==="sharedIn"?(deck.sharedOwner?[deck.sharedOwner]:[]):deck.sharedWith).map(u=><button type="button" className="shared-mini-avatar" key={u.uid} onClick={()=>setSharedPersonDetail(u)} title={u.email}>{u.photoURL?<img src={u.photoURL} alt=""/>:(u.displayName||u.email||"U").slice(0,1).toUpperCase()}</button>)}</div></div></article>)}{!visibleSharedDecks.length&&<div className="library-empty">{tr("sharedBoardNoMatch")}</div>}</div>
        </>}
      </section>}
      {filter!=="sharedOut"&&filter!=="sharedIn"&&filter!=="sharedLocked"&&<section className="board-library">
       <div className="board-sort-control"><label>並べ替え</label><select value={boardSort} onChange={e=>setBoardSort(e.target.value as "created"|"used")}><option value="created">作成日時が古い順</option><option value="used">最後に使用した順</option></select></div>
       {visibleDecks.map(deck=><article className="board-tile" key={deck.id} style={{zIndex:menu===deck.id?50:1}}>
         <button className="board-preview" type="button" onClick={()=>onOpen(deck.slides[0].id)}><div className="mini-grid"/>{deck.slides[0]?.cards.slice(0,4).map(card=><div key={card.id} className={`mini-card mini-card--${card.color}`} style={{left:`${25+(card.x%130)}px`,top:`${25+(card.y%80)}px`}}>{card.title}</div>)}<span className="slide-count">{deck.readOnly?`🔗 ${tr("shared")} · ${permissionLabel(deck.permission,language)} · `:""}{deck.slides.length} {tr("slideCount")}</span></button>
         <div className="board-tile-footer"><div><strong>{deck.name}</strong><span>{deck.slides.length} {tr("slideCount")} · {deck.slides.reduce((n,s)=>n+s.cards.length,0)} {tr("memoCount")}{deck.labels.length?` · ${deck.labels.join(" / ")}`:""}</span></div><div className="tile-menu">
           {!deck.readOnly&&<button className={`tile-favorite-button ${deck.favorite?"is-favorite":""}`} onClick={()=>onToggleBoardFavorite(deck.id)} title={deck.favorite?tr("favoriteRemove"):tr("favoriteAdd")}>{deck.favorite?"★":"☆"}</button>}
           <div className="tile-menu-pop-wrap"><button className="more-tile-button" onClick={()=>setMenu(v=>v===deck.id?null:deck.id)} title={tr("other")}>•••</button>{menu===deck.id&&<div className="board-menu-pop" onPointerDown={e=>e.stopPropagation()}><button disabled={!!(deck.slides[0]?.id.startsWith("shared:")||(deck.slides[0]?.ownerUid&&deck.slides[0]?.ownerUid!==currentUser.uid))} onClick={()=>{setMenu(null);onRenameDeck(deck.id)}}>{tr("rename")}</button><button disabled={!!(deck.slides[0]?.id.startsWith("shared:")||(deck.slides[0]?.ownerUid&&deck.slides[0]?.ownerUid!==currentUser.uid))} onClick={()=>{setMenu(null);setLabelModal(deck.id)}}>{tr("addLabel")}</button><button disabled={deck.readOnly||!premium} onClick={()=>{setMenu(null);setShareModal(deck.id);setShareMessage("");setShareEmail("");setSharePermission("view")}}>{premium?tr("shareBoard"):tr("sharePremium")}</button><button disabled={!!(deck.slides[0]?.id.startsWith("shared:")||(deck.slides[0]?.ownerUid&&deck.slides[0]?.ownerUid!==currentUser.uid))} onClick={()=>{setMenu(null);onDelete(deck.slides[0].id)}}>{tr("delete")}</button></div>}</div>
         </div></div>
       </article>)}
       {!visibleDecks.length&&<div className="library-empty">{tr("noBoards")}</div>}
      </section>}
      </>}
    </main>
   </div>
   {labelModal&&<div className="modal-backdrop" onPointerDown={()=>setLabelModal(null)}><div className="search-create-modal" onPointerDown={e=>e.stopPropagation()}><h3>{tr("labelModalTitle")}</h3><p>{tr("labelModalDesc")}</p><div className="label-picker">{labels.map(l=><button key={l} className={`label-chip ${currentLabels(labelModal).includes(l)?"active":""}`} onClick={()=>{const now=currentLabels(labelModal);onSetLabels(labelModal,now.includes(l)?now.filter(x=>x!==l):[...now,l])}}>{l}</button>)}</div><div className="share-row"><input value={newLabel} onChange={e=>setNewLabel(e.target.value)} placeholder={tr("newLabel")}/><button className="toolbar-button" onClick={()=>addLabel(labelModal)}>{tr("create")}</button></div><button className="secondary" onClick={()=>setLabelModal(null)}>{tr("close")}</button></div></div>}
   {teamOpen&&<div className="modal-backdrop" onPointerDown={()=>setTeamOpen(false)}><div className="search-create-modal team-create-modal" onPointerDown={e=>e.stopPropagation()}><h3>チームを作成</h3><p>チーム名とメンバーのメールアドレスを登録できます。共有欄でチーム名を検索すると、全員をまとめて共有できます。</p><label>チーム名<input value={teamName} onChange={e=>setTeamName(e.target.value)} placeholder="例：デザインチーム"/></label><label>メンバーのメールアドレス<input value={teamEmails} onChange={e=>setTeamEmails(e.target.value)} placeholder="a@example.com, b@example.com"/></label><button className="primary-button" onClick={saveTeam}>チームを保存</button>{teams.map(team=><div className="team-saved-row" key={team.name}><span><strong>{team.name}</strong><small>{team.emails.join(", ")}</small></span><button onClick={()=>{setTeamName(team.name);setTeamEmails(team.emails.join(", "));}}>編集</button><button onClick={()=>setTeams(prev=>{const next=prev.filter(t=>t.name!==team.name);try{localStorage.setItem("memo-share-teams",JSON.stringify(next))}catch{}return next})}>削除</button></div>)}<button className="secondary" onClick={()=>setTeamOpen(false)}>閉じる</button></div></div>}
   {shareModal&&<div className="modal-backdrop" onPointerDown={()=>setShareModal(null)}><div className="share-modal" onPointerDown={e=>e.stopPropagation()}><div className="share-modal-head"><div><div className="modal-eyebrow">SHARE WORKSPACE</div><h3>{tr("shareModalTitle")}</h3><p>{tr("shareModalDesc")}</p></div><button className="modal-close" onClick={()=>setShareModal(null)}>×</button></div><div className="share-form"><label>{tr("recipientEmail")}<input value={shareEmail} onChange={e=>setShareEmail(e.target.value)} placeholder="name@example.com またはチーム名" autoFocus autoComplete="off"/><div className="share-suggestions">{suggestions.map(email=><button type="button" key={email} onClick={()=>setShareEmail(email)}>{email}</button>)}{teams.filter(team=>shareEmail.trim()&&team.name.toLowerCase().includes(shareEmail.trim().toLowerCase())).slice(0,5).map(team=><button type="button" key={team.name} onClick={()=>setShareEmail(team.emails.join(", "))}>👥 {team.name}（{team.emails.length}人）</button>)}</div></label><button type="button" className="team-create-button" onClick={()=>setTeamOpen(true)}>＋ チームを作成・管理</button><label>{tr("permission")}<select value={sharePermission} onChange={e=>setSharePermission(e.target.value as SharePermission)}><option value="view">{tr("permissionView")}</option><option value="edit">{tr("permissionEdit")}</option><option value="invite">{tr("permissionInvite")}</option></select></label><div className="permission-help"><div><strong>{tr("permissionView")}</strong><span>{tr("permissionViewDesc")}</span></div><div><strong>{tr("permissionEdit")}</strong><span>{tr("permissionEditDesc")}</span></div><div><strong>{tr("permissionInvite")}</strong><span>{tr("permissionInviteDesc")}</span></div></div><button className="share-primary" onClick={()=>doShare(shareModal)}>{tr("shareWithPermission")}</button>{shareMessage&&<div className={`share-message ${shareMessage===tr("sharing")?false:shareMessage.length>0 && !shareMessage.includes("failed")?"ok":"error"}`}>{shareMessage}</div>}</div><div className="share-existing"><div className="share-existing-head"><strong>{tr("currentShares")}</strong><span>{activeShares.length}{tr("people")}</span></div>{activeShares.length?activeShares.map(u=><div className="share-user" key={u.uid}><span className="share-user-avatar">{u.photoURL?<img src={u.photoURL} alt=""/>:(u.displayName||u.email||"U").slice(0,1).toUpperCase()}</span><div><strong>{u.displayName||u.email}</strong><small>{u.email}</small></div><span className="permission-badge">{permissionLabel(u.permission,language)}</span><button onClick={async()=>{try{await onRemoveShare(shareModal,u.uid);setShareMessage("共有を解除しました。")}catch(error){setShareMessage(error instanceof Error?`共有解除に失敗しました: ${error.message}`:"共有解除に失敗しました。Supabaseの権限設定を確認してください。")}}}>{tr("remove")}</button></div>):<div className="share-empty">{tr("noShares")}</div>}</div></div></div>}
   <>{upgradePrompt&&<div className="modal-backdrop" onPointerDown={()=>setUpgradePrompt(false)}><div className="search-create-modal premium-upgrade-modal" onPointerDown={e=>e.stopPropagation()}><div className="shared-lock-icon">✦</div><h3>{tr("premiumUpgradeTitle")}</h3><p>{tr("premiumUpgradeDesc")}</p><div className="plan-badge premium">PREMIUM · ¥{PREMIUM_MONTHLY_YEN}/{tr("premiumPerMonth")}</div><button className="primary-button" onClick={()=>{setUpgradePrompt(false);void onUpgrade()}}>{tr("continuePremium")}</button><button className="secondary" onClick={()=>setUpgradePrompt(false)}>{tr("close")}</button></div></div>}</>{sharedPersonDetail&&<div className="modal-backdrop" onPointerDown={()=>setSharedPersonDetail(null)}><div className="search-create-modal shared-person-detail-modal" onPointerDown={e=>e.stopPropagation()}><div className="shared-detail-avatar">{sharedPersonDetail.photoURL?<img src={sharedPersonDetail.photoURL} alt=""/>:(sharedPersonDetail.displayName||sharedPersonDetail.email||"U").slice(0,1).toUpperCase()}</div><h3>{sharedPersonDetail.displayName||tr("sharedUser")}</h3><p>{sharedPersonDetail.email}</p><div className="shared-detail-list"><strong>{filter==="sharedIn"?tr("sharedFrom"):tr("sharedPartner")}</strong>{(filter==="sharedIn"?incomingDecks:outgoingDecks).filter(d=>(filter==="sharedIn"?d.sharedOwner?.uid===sharedPersonDetail.uid:d.sharedWith.some(u=>u.uid===sharedPersonDetail.uid))).map(d=><button key={d.id} type="button" onClick={()=>{setSharedPersonDetail(null);onOpen(d.slides[0].id)}}>{d.name}</button>)}</div><button className="secondary" onClick={()=>setSharedPersonDetail(null)}>{tr("close")}</button></div></div>}
   {adminOpen&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setAdminOpen(false)}}><div className="search-create-modal admin-modal" onMouseDown={e=>e.stopPropagation()}><h3>⚡ {tr("adminMenu")}</h3><p>{tr("adminDesc")}</p><label className="admin-field"><span>{tr("targetEmail")}</span><input value={adminEmail} onChange={e=>setAdminEmail(e.target.value)} placeholder="name@example.com" autoComplete="off"/></label><label className="admin-field"><span>{tr("validity")}</span><select value={adminDays} onChange={e=>setAdminDays(e.target.value)}><option value="30">{tr("days30")}</option><option value="90">{tr("days90")}</option><option value="365">{tr("year1")}</option><option value="0">{tr("unlimited")}</option></select></label><button type="button" className="admin-grant-button" onMouseDown={async e=>{e.preventDefault();e.stopPropagation();setAdminMessage(tr("processing"));try{const r=await onGrantPremium(adminEmail,Number(adminDays));setAdminMessage(r.message);if(r.ok)setAdminEmail("")}catch(err){setAdminMessage(err instanceof Error?err.message:tr("noMatch"))}}}>{tr("grantPremium")}</button>{adminMessage&&<div className={`share-message ${adminMessage===tr("processing")?false:adminMessage.length>0?"ok":"error"}`}>{adminMessage}</div>}<button type="button" className="secondary" onMouseDown={e=>{e.preventDefault();e.stopPropagation();setAdminOpen(false)}}>{tr("close")}</button></div></div>}
   {createOpen&&<div className="modal-backdrop" onPointerDown={()=>setCreateOpen(false)}><div className="search-create-modal" onPointerDown={e=>e.stopPropagation()}><h3>{tr("createFromSearch")}</h3><p>{hits.length}{tr("useSearchResults")}</p><button onClick={()=>{onCreateFromSearch(hits.filter(h=>h.cardId),"cards");setCreateOpen(false)}}>{tr("collectCards")}<br/><small>{tr("collectCardsDesc")}</small></button><button onClick={()=>{onCreateFromSearch(hits.filter(h=>h.cardId),"slides");setCreateOpen(false)}}>{tr("collectSlides")}<br/><small>{tr("collectSlidesDesc")}</small></button><button className="secondary" onClick={()=>setCreateOpen(false)}>{tr("cancel")}</button></div></div>}
 </div>
}
