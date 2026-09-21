import { useMemo, useState } from "react";
import type { User } from "firebase/auth";
import type { BoardDocument, SharedUser, SharePermission, ThemeMode, BackgroundPreset } from "../types";
import type { UserPlanProfile } from "../entitlements";
import { FREE_MAX_BOARDS, PREMIUM_MONTHLY_YEN, isPermanentAdmin } from "../entitlements";
import type { Language } from "../types";
import { t } from "../i18n";

type SearchHit = { board: BoardDocument; cardId?: string; cardTitle?: string; snippet: string; match:"boardTitle"|"slideTitle"|"cardTitle"|"content" };
type Props = {
  boards: BoardDocument[]; currentUser: User; onOpen:(id:string,cardId?:string)=>void; onCreate:()=>void; onCreateSlide:(deckId:string)=>void;
  onRename:(id:string)=>void; onRenameDeck:(deckId:string)=>void; onDelete:(id:string)=>void; onCreateFromSearch:(hits:SearchHit[],mode:"cards"|"slides")=>void;
  onSetLabels:(deckId:string,labels:string[])=>void; onToggleBoardFavorite:(deckId:string)=>void;
  onShare:(deckId:string,email:string,permission:SharePermission)=>Promise<{ok:boolean;message:string}>;
  onRemoveShare:(deckId:string,uid:string)=>Promise<void>; onSignOut:()=>Promise<void>;
  premium:boolean; planProfile:UserPlanProfile|null; planLoading:boolean;
  onGrantPremium:(email:string,days:number)=>Promise<{ok:boolean;message:string}>;
  theme:ThemeMode; onToggleTheme:()=>void; language:Language; onLanguageChange:(v:Language)=>void; homeBackground:BackgroundPreset; onHomeBackgroundChange:(p:BackgroundPreset)=>void;
};

function groups(boards:BoardDocument[]){
 const map=new Map<string,BoardDocument[]>();
 for(const b of boards){const id=b.deckId||b.id;const arr=map.get(id)||[];arr.push(b);map.set(id,arr)}
 return [...map.entries()].map(([id,slides])=>({
   id,name:slides[0]?.deckName||slides[0]?.name||"無題のホワイトボード",
   favorite:slides.some(s=>s.favorite===true),
   labels:[...new Set(slides.flatMap(s=>s.labels||[]))],
   sharedWith:slides[0]?.sharedMembers||slides[0]?.sharedWith||[],sharedOwner:slides[0]?.sharedOwner,
   readOnly:!!slides[0]?.readOnly,permission:slides[0]?.permission,
   slides:[...slides].sort((a,b)=>(a.slideOrder||1)-(b.slideOrder||1))
 }))
}
function textOf(c:any){return String(c.content||"").replace(/<[^>]+>/g," ").replace(/\s+/g," ").trim()}
const permissionLabel=(p?:SharePermission)=>p==="invite"?"編集＋招待":p==="edit"?"編集":"閲覧";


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
function ToolGuidePage({theme,language}:{theme:ThemeMode;language:Language}){ const tr=(k:Parameters<typeof t>[1])=>t(language,k);
 const items=[
  ["select","選択ツール","クリックで選択。何もない場所からドラッグすると、薄い青い範囲で複数のオブジェクトをまとめて選択できます。"],
  ["move","移動ツール","キャンバスそのものをドラッグして表示位置を移動します。"],
  ["text","テキスト","自由な位置に通常のテキストを置きます。"],
  ["shapeText","T＋図形","文字入力できる四角形・角丸四角形・円を作ります。文字は中央揃え・太字です。"],
  ["shape","図形","テキストなしの図形を配置します。四角形、三角形、星形などから選べ、縦横を自由に変更できます。"],
  ["line",language==="en"?"Line":language==="ko"?"선":"棒線",tr("guideLine")+" "+(language==="ja"?"カードの端に近づけると接続できます。":"")],
  ["arrow",language==="en"?"Arrow":language==="ko"?"화살표":"矢印",tr("guideArrow")],
  ["paint","ペイント","キャンバス上に自由に線を描きます。"],
  ["eraser","消しゴム","ペイントした線をなぞって消します。"]
 ];
 return <section className={`tool-guide-page ${theme}`}>
   <div className="tool-guide-page-head"><div><span className="home-eyebrow">VORTHINK GUIDE</span><h1>{language==="en"?"How to use the tools":language==="ko"?"도구 사용법":"ツールの使い方"}</h1><p>{language==="en"?"Check how each tool works.":language==="ko"?"각 도구의 사용 방법을 확인할 수 있습니다.":"実際のツールバーのアイコンと同じデザインで、操作方法を確認できます。"}</p></div></div>
   <div className="tool-guide-cards">{items.map(([kind,title,desc])=><article className="tool-guide-card" key={kind}><div className="tool-guide-icon-box"><ToolIcon kind={kind}/></div><div><h3>{title}</h3><p>{desc}</p></div></article>)}</div>
   <div className="tool-guide-note"><strong>範囲選択のポイント</strong><span>選択ツールでキャンバスの空いている場所からドラッグしてください。カーソル位置から薄い青い半透明の範囲が伸び、その範囲に触れたオブジェクトが選択されます。</span></div>
 </section>;
}
export function Home({boards,currentUser,premium,planProfile,planLoading,onOpen,onCreate,onCreateSlide,onRename,onRenameDeck,onDelete,onCreateFromSearch,onSetLabels,onToggleBoardFavorite,onShare,onRemoveShare,onGrantPremium,onSignOut,theme,onToggleTheme,language,onLanguageChange,homeBackground,onHomeBackgroundChange}:Props){
 const [query,setQuery]=useState("");
 const [field,setField]=useState<"boardTitle"|"slideTitle"|"cardTitle"|"content">("cardTitle");
 const [filter,setFilter]=useState<string>("all");
 const [menu,setMenu]=useState<string|null>(null);
 const [labelModal,setLabelModal]=useState<string|null>(null);
 const [shareModal,setShareModal]=useState<string|null>(null);
 const [newLabel,setNewLabel]=useState("");
 const [shareEmail,setShareEmail]=useState("");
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
 const deckGroups=useMemo(()=>groups(boards),[boards]);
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
 }),[deckGroups,filter]);
 const hits=useMemo<SearchHit[]>(()=>{
   const q=query.trim().toLowerCase();if(!q)return[];const out:SearchHit[]=[];
   for(const b of boards){
    if(field==="boardTitle"){const title=b.deckName||b.name;if(title.toLowerCase().includes(q))out.push({board:b,snippet:title,match:field})}
    else if(field==="slideTitle"){const title=b.slideTitle||"スライド1";if(title.toLowerCase().includes(q))out.push({board:b,snippet:`${b.deckName||b.name} — ${title}`,match:field})}
    else for(const c of b.cards){const title=c.title||"無題",content=textOf(c),hay=field==="content"?content:title;if(hay.toLowerCase().includes(q))out.push({board:b,cardId:c.id,cardTitle:title,snippet:content.slice(0,120),match:field})}
   }
   return out;
 },[boards,query,field]);
 const openHit=(h:SearchHit)=>{if(h.match==="boardTitle"){const deck=deckGroups.find(d=>d.id===(h.board.deckId||h.board.id));if(deck)onOpen(deck.slides[0].id);return}onOpen(h.board.id,h.cardId)};
 const currentLabels=(deckId:string)=>deckGroups.find(d=>d.id===deckId)?.labels||[];
 const addLabel=(deckId:string)=>{const name=newLabel.trim();if(!name)return;onSetLabels(deckId,[...currentLabels(deckId),name]);setNewLabel("");};
 const doShare=async(deckId:string)=>{setShareMessage("共有中…");const r=await onShare(deckId,shareEmail,sharePermission);setShareMessage(r.message);if(r.ok)setShareEmail("")};
 const activeShares=shareModal?deckGroups.find(d=>d.id===shareModal)?.sharedWith||[]:[];
 const tr=(k:Parameters<typeof t>[1])=>t(language,k);
 return <div className="home">
   <header className="home-header">
    <div className="home-brand"><img className="home-brand-logo" src={theme==="dark"?"/vorthink-header-dark.png":"/vorthink-header-light.png"} alt="Vorthink" /><div><div className="home-eyebrow">PERSONAL WORKSPACE</div><p>{tr("tagline")}</p></div></div>
    <div className="home-actions">
      <div className={`plan-badge ${premium?"premium":"free"}`}>{premium?`PREMIUM · ¥${PREMIUM_MONTHLY_YEN}/月`:`FREE · ${Math.min(FREE_MAX_BOARDS,deckGroups.filter(d=>!d.readOnly).length)}/${FREE_MAX_BOARDS} ボード`}</div>
      <div className="search-box-large"><select value={field} onChange={e=>setField(e.target.value as typeof field)}><option value="boardTitle">ホワイトボード</option><option value="slideTitle">ページタイトル</option><option value="cardTitle">カードタイトル</option><option value="content">内容</option></select><input value={query} onChange={e=>setQuery(e.target.value)} placeholder={tr("search")}/></div>
      <button className="toolbar-button" title={theme==="dark"?"ライトモード":"ダークモード"} onClick={onToggleTheme}>{theme==="dark"?"☀":"☾"}</button><label className="home-language-control" title={tr("language")}><span>文</span><select value={language} onChange={e=>{const v=e.target.value as Language; (onLanguageChange as any)?.(v)}}><option value="ja">日本語</option><option value="en">English</option><option value="ko">한국어</option></select></label><label className="home-background-control" title={tr("homeBackground")}><span>{tr("background")}</span><select value={homeBackground} onChange={e=>onHomeBackgroundChange(e.target.value as BackgroundPreset)}><option value="plain">無地</option><option value="aurora">オーロラ</option><option value="dots">ドット</option></select></label><button className="primary-button" onClick={onCreate}>{tr("newBoard")}</button>
      <div className="profile-wrap"><button type="button" className="profile-box" onMouseDown={e=>{e.preventDefault();e.stopPropagation();setProfileOpen(v=>!v)}}><span className="profile-avatar">{currentUser.photoURL?<img src={currentUser.photoURL} alt="" style={{width:"100%",height:"100%",borderRadius:"50%",objectFit:"cover"}}/>:(currentUser.displayName||currentUser.email||"U").slice(0,1).toUpperCase()}</span><span className="profile-text"><strong>{currentUser.displayName||"ユーザー"}</strong><span>{currentUser.email||""}</span></span><span>⌄</span></button>{profileOpen&&<div className="profile-menu" role="menu"><div className="profile-menu-head"><strong>Googleアカウント</strong><span>{currentUser.email||""}</span><small>{premium?`プレミアム（月¥${PREMIUM_MONTHLY_YEN}）`:`無料版（最大${FREE_MAX_BOARDS}ホワイトボード）`}</small></div><button type="button" onMouseDown={e=>{e.preventDefault();e.stopPropagation();setProfileOpen(false)}}>{tr("close")}</button><button type="button" className="danger-text" onMouseDown={e=>{e.preventDefault();e.stopPropagation();void onSignOut()}}>{tr("logout")}</button>{isPermanentAdmin(currentUser.email)&&<button type="button" className="admin-profile-button" onMouseDown={e=>{e.preventDefault();e.stopPropagation();setAdminOpen(true);setProfileOpen(false);setAdminMessage("")}}>⚡ 管理者：プレミアム権限を付与</button>}</div>}</div>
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
      <button className={`home-sidebar-button ${filter==="sharedOut"||filter==="sharedLocked"?"active":""}`} onClick={()=>{setGuideOpen(false);setFilter(premium?"sharedOut":"sharedLocked");setSharedPersonQuery("")}}><span>↗</span> {tr("sharedOut")}</button>
      <button className={`home-sidebar-button ${filter==="sharedIn"||filter==="sharedLocked"?"active":""}`} onClick={()=>{setGuideOpen(false);setFilter(premium?"sharedIn":"sharedLocked");setSharedPersonQuery("")}}><span>↙</span> {tr("sharedIn")}</button>
    </aside>
    <main className="home-main">
      {guideOpen ? <ToolGuidePage theme={theme} language={language}/> : <>
      {query.trim()&&<section className="home-search-results"><div className="search-results-head"><strong>{tr("searchResults")} <span>{hits.length}</span>{tr("items")}</strong><button className="toolbar-button" disabled={!hits.length} onClick={()=>setCreateOpen(true)}>検索結果から作成</button></div>{hits.map((h,i)=><button className="home-search-hit" key={`${h.board.id}-${h.cardId||"none"}-${i}`} onClick={()=>openHit(h)}><strong>{h.match==="boardTitle"?h.board.deckName||h.board.name:h.match==="slideTitle"?h.board.slideTitle||"スライド1":h.cardTitle}</strong><span>{h.board.deckName||h.board.name}{h.match!=="boardTitle"?` — ${h.board.slideTitle||"スライド1"}${h.cardTitle?` — ${h.cardTitle}`:""}`:""}</span><small>{h.snippet}</small></button>)}{!hits.length&&<div className="library-empty">{language==="en"?"No matching items.":language==="ko"?"일치하는 항목이 없습니다.":"該当する項目がありません。"}</div>}</section>}
      {(filter==="sharedOut"||filter==="sharedIn"||filter==="sharedLocked")&&<section className="shared-library-page">
        {!premium||filter==="sharedLocked" ? <><div className="shared-premium-banner"><div><span className="home-eyebrow">PREMIUM FEATURE</span><h2>共有機能はプレミアムプランで利用できます</h2><p>共有中・共有されているものを開くにはプレミアムプランが必要です。</p></div><button className="primary-button" onClick={()=>setUpgradePrompt(true)}>プレミアムプランを見る</button></div><div className="shared-locked-grid">{(filter==="sharedIn"?incomingDecks:outgoingDecks).map(deck=><button type="button" className="shared-locked-tile" key={deck.id} onClick={()=>setUpgradePrompt(true)}><div className="shared-locked-preview"><span>🔒</span></div><strong>{deck.name}</strong><small>{filter==="sharedIn"?"共有されています":"共有中"}</small></button>)}{!(filter==="sharedIn"?incomingDecks:outgoingDecks).length&&<div className="library-empty">{tr("sharedNo")}</div>}</div></> : <>
          <div className="shared-page-head"><div><span className="home-eyebrow">{filter==="sharedIn"?"SHARED WITH YOU":"YOUR SHARES"}</span><h2>{filter==="sharedIn"?"共有されているもの":"共有中"}</h2><p>{filter==="sharedIn"?"他のユーザーから共有されたホワイトボードです。":"自分から共有しているホワイトボードです。"}</p></div><div className="shared-page-search"><span>⌕</span><input value={sharedPersonQuery} onChange={e=>setSharedPersonQuery(e.target.value)} placeholder={tr("search")}/></div></div>
          <div className="shared-people-strip">{visiblePeople.map(p=><button type="button" className="shared-person-avatar-button" key={p.uid} onClick={()=>setSharedPersonDetail(p)} title={p.email||p.displayName||"共有ユーザー"}><span className="shared-person-avatar">{p.photoURL?<img src={p.photoURL} alt=""/>:(p.displayName||p.email||"U").slice(0,1).toUpperCase()}</span><span>{p.displayName||p.email}</span></button>)}{!visiblePeople.length&&<span className="shared-empty-inline">該当する共有相手がいません。</span>}</div>
          <div className="shared-board-grid">{visibleSharedDecks.map(deck=><article className="shared-board-tile" key={deck.id}><button type="button" className="shared-board-preview" onClick={()=>onOpen(deck.slides[0].id)}><div className="shared-preview-grid"/><div className="shared-preview-card"/><span className="shared-open-label">{tr("open")}</span></button><div className="shared-tile-footer"><div><strong>{deck.name}</strong><span>{deck.slides.length} スライド · {deck.slides.reduce((n,s)=>n+s.cards.length,0)} メモ</span></div><div className="shared-row-persons">{(filter==="sharedIn"?(deck.sharedOwner?[deck.sharedOwner]:[]):deck.sharedWith).map(u=><button type="button" className="shared-mini-avatar" key={u.uid} onClick={()=>setSharedPersonDetail(u)} title={u.email}>{u.photoURL?<img src={u.photoURL} alt=""/>:(u.displayName||u.email||"U").slice(0,1).toUpperCase()}</button>)}</div></div></article>)}{!visibleSharedDecks.length&&<div className="library-empty">該当する共有ホワイトボードがありません。</div>}</div>
        </>}
      </section>}
      {filter!=="sharedOut"&&filter!=="sharedIn"&&filter!=="sharedLocked"&&<section className="board-library">
       {visibleDecks.map(deck=><article className="board-tile" key={deck.id} style={{zIndex:menu===deck.id?50:1}}>
         <button className="board-preview" type="button" onClick={()=>onOpen(deck.slides[0].id)}><div className="mini-grid"/>{deck.slides[0]?.cards.slice(0,4).map(card=><div key={card.id} className={`mini-card mini-card--${card.color}`} style={{left:`${25+(card.x%130)}px`,top:`${25+(card.y%80)}px`}}>{card.title}</div>)}<span className="slide-count">{deck.readOnly?`共有 · ${permissionLabel(deck.permission)} · `:""}{deck.slides.length} スライド</span></button>
         <div className="board-tile-footer"><div><strong>{deck.name}</strong><span>{deck.slides.length} スライド · {deck.slides.reduce((n,s)=>n+s.cards.length,0)} メモ{deck.labels.length?` · ${deck.labels.join(" / ")}`:""}</span></div><div className="tile-menu">
           {!deck.readOnly&&<button className={`tile-favorite-button ${deck.favorite?"is-favorite":""}`} onClick={()=>onToggleBoardFavorite(deck.id)} title={deck.favorite?"お気に入りから外す":"お気に入りに追加"}>{deck.favorite?"★":"☆"}</button>}
           <div className="tile-menu-pop-wrap"><button className="more-tile-button" onClick={()=>setMenu(v=>v===deck.id?null:deck.id)} title="その他">•••</button>{menu===deck.id&&<div className="board-menu-pop" onPointerDown={e=>e.stopPropagation()}><button disabled={deck.readOnly} onClick={()=>{setMenu(null);onRenameDeck(deck.id)}}>名前を変更</button><button disabled={deck.readOnly} onClick={()=>{setMenu(null);setLabelModal(deck.id)}}>ラベルを付ける</button><button disabled={deck.readOnly||!premium} onClick={()=>{setMenu(null);setShareModal(deck.id);setShareMessage("");setShareEmail("");setSharePermission("view")}}>{premium?"共有する":"共有する（プレミアム）"}</button><button disabled={deck.readOnly} onClick={()=>{setMenu(null);onDelete(deck.slides[0].id)}}>削除</button></div>}</div>
         </div></div>
       </article>)}
       {!visibleDecks.length&&<div className="library-empty">{tr("noBoards")}</div>}
      </section>}
      </>}
    </main>
   </div>
   {labelModal&&<div className="modal-backdrop" onPointerDown={()=>setLabelModal(null)}><div className="search-create-modal" onPointerDown={e=>e.stopPropagation()}><h3>ラベルを付ける</h3><p>既存のラベルを選択するか、新しく作成できます。</p><div className="label-picker">{labels.map(l=><button key={l} className={`label-chip ${currentLabels(labelModal).includes(l)?"active":""}`} onClick={()=>{const now=currentLabels(labelModal);onSetLabels(labelModal,now.includes(l)?now.filter(x=>x!==l):[...now,l])}}>{l}</button>)}</div><div className="share-row"><input value={newLabel} onChange={e=>setNewLabel(e.target.value)} placeholder="新しいラベル…"/><button className="toolbar-button" onClick={()=>addLabel(labelModal)}>作成</button></div><button className="secondary" onClick={()=>setLabelModal(null)}>{tr("close")}</button></div></div>}
   {shareModal&&<div className="modal-backdrop" onPointerDown={()=>setShareModal(null)}><div className="share-modal" onPointerDown={e=>e.stopPropagation()}><div className="share-modal-head"><div><div className="modal-eyebrow">SHARE WORKSPACE</div><h3>ホワイトボードを共有</h3><p>メールアドレスを入力して、相手に権限を設定します。</p></div><button className="modal-close" onClick={()=>setShareModal(null)}>×</button></div><div className="share-form"><label>相手のメールアドレス<input value={shareEmail} onChange={e=>setShareEmail(e.target.value)} placeholder="name@example.com" autoFocus/></label><label>権限<select value={sharePermission} onChange={e=>setSharePermission(e.target.value as SharePermission)}><option value="view">閲覧</option><option value="edit">編集</option><option value="invite">編集＋招待</option></select></label><div className="permission-help"><div><strong>閲覧</strong><span>内容を見るだけ</span></div><div><strong>編集</strong><span>カードやスライドを変更</span></div><div><strong>編集＋招待</strong><span>変更に加えて他の人を招待</span></div></div><button className="share-primary" onClick={()=>doShare(shareModal)}>この権限で共有</button>{shareMessage&&<div className={`share-message ${shareMessage.includes("しました")?"ok":"error"}`}>{shareMessage}</div>}</div><div className="share-existing"><div className="share-existing-head"><strong>現在の共有相手</strong><span>{activeShares.length}人</span></div>{activeShares.length?activeShares.map(u=><div className="share-user" key={u.uid}><span className="share-user-avatar">{u.photoURL?<img src={u.photoURL} alt=""/>:(u.displayName||u.email||"U").slice(0,1).toUpperCase()}</span><div><strong>{u.displayName||u.email}</strong><small>{u.email}</small></div><span className="permission-badge">{permissionLabel(u.permission)}</span><button onClick={()=>onRemoveShare(shareModal,u.uid)}>解除</button></div>):<div className="share-empty">まだ共有相手はいません。</div>}</div></div></div>}
   <>{upgradePrompt&&<div className="modal-backdrop" onPointerDown={()=>setUpgradePrompt(false)}><div className="search-create-modal premium-upgrade-modal" onPointerDown={e=>e.stopPropagation()}><div className="shared-lock-icon">✦</div><h3>プレミアムプランで共有機能を解放</h3><p>共有ボードの閲覧・共有相手の確認・検索が利用できます。</p><div className="plan-badge premium">PREMIUM · ¥{PREMIUM_MONTHLY_YEN}/月</div><button className="primary-button" onClick={()=>setUpgradePrompt(false)}>プレミアムプランに進む</button><button className="secondary" onClick={()=>setUpgradePrompt(false)}>{tr("close")}</button></div></div>}</>{sharedPersonDetail&&<div className="modal-backdrop" onPointerDown={()=>setSharedPersonDetail(null)}><div className="search-create-modal shared-person-detail-modal" onPointerDown={e=>e.stopPropagation()}><div className="shared-detail-avatar">{sharedPersonDetail.photoURL?<img src={sharedPersonDetail.photoURL} alt=""/>:(sharedPersonDetail.displayName||sharedPersonDetail.email||"U").slice(0,1).toUpperCase()}</div><h3>{sharedPersonDetail.displayName||"共有ユーザー"}</h3><p>{sharedPersonDetail.email}</p><div className="shared-detail-list"><strong>{filter==="sharedIn"?"共有元":"共有相手"}</strong>{(filter==="sharedIn"?incomingDecks:outgoingDecks).filter(d=>(filter==="sharedIn"?d.sharedOwner?.uid===sharedPersonDetail.uid:d.sharedWith.some(u=>u.uid===sharedPersonDetail.uid))).map(d=><button key={d.id} type="button" onClick={()=>{setSharedPersonDetail(null);onOpen(d.slides[0].id)}}>{d.name}</button>)}</div><button className="secondary" onClick={()=>setSharedPersonDetail(null)}>{tr("close")}</button></div></div>}
   {adminOpen&&<div className="modal-backdrop" onMouseDown={e=>{if(e.target===e.currentTarget)setAdminOpen(false)}}><div className="search-create-modal admin-modal" onMouseDown={e=>e.stopPropagation()}><h3>⚡ 管理者メニュー</h3><p>ログイン済みアカウントにプレミアム権限を付与できます。付与処理はFirebase側の管理者ルールでも検証されます。</p><label className="admin-field"><span>対象メールアドレス</span><input value={adminEmail} onChange={e=>setAdminEmail(e.target.value)} placeholder="name@example.com" autoComplete="off"/></label><label className="admin-field"><span>有効期間</span><select value={adminDays} onChange={e=>setAdminDays(e.target.value)}><option value="30">30日</option><option value="90">90日</option><option value="365">1年</option><option value="0">期限なし</option></select></label><button type="button" className="admin-grant-button" onMouseDown={async e=>{e.preventDefault();e.stopPropagation();setAdminMessage("処理中…");try{const r=await onGrantPremium(adminEmail,Number(adminDays));setAdminMessage(r.message);if(r.ok)setAdminEmail("")}catch(err){setAdminMessage(err instanceof Error?err.message:"権限付与に失敗しました。")}}}>プレミアム権限を付与</button>{adminMessage&&<div className={`share-message ${adminMessage.includes("しました")?"ok":"error"}`}>{adminMessage}</div>}<button type="button" className="secondary" onMouseDown={e=>{e.preventDefault();e.stopPropagation();setAdminOpen(false)}}>{tr("close")}</button></div></div>}
   {createOpen&&<div className="modal-backdrop" onPointerDown={()=>setCreateOpen(false)}><div className="search-create-modal" onPointerDown={e=>e.stopPropagation()}><h3>検索結果から新しいホワイトボードを作成</h3><p>{hits.length}件の検索結果を使います。</p><button onClick={()=>{onCreateFromSearch(hits.filter(h=>h.cardId),"cards");setCreateOpen(false)}}>カードだけまとめる<br/><small>1枚のスライドに規則的に配置</small></button><button onClick={()=>{onCreateFromSearch(hits.filter(h=>h.cardId),"slides");setCreateOpen(false)}}>スライドごとまとめる<br/><small>該当カードを含むスライドを複製</small></button><button className="secondary" onClick={()=>setCreateOpen(false)}>キャンセル</button></div></div>}
 </div>
}
