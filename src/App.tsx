import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { t } from "./i18n";
import type { AppStore, BoardDocument, BoardImage, BoardLine, BoardShape, BoardText, MemoCard, ShapeKind, ShortcutMap, ToolName, SharePermission, SharedUser, ThemeMode, BackgroundPreset, Point, Language } from "./types";
import { createCard, createDefaultBoard, fileToDataUrl, loadShortcuts, loadStore, loadTheme, loadHomeBackground, loadAutoInvert, makeId, readImageSize, saveShortcuts, saveStore, saveTheme, saveHomeBackground, saveAutoInvert, loadLanguage, saveLanguage } from "./utils";
import { Board } from "./components/Board";
import { cardHeight } from "./utils";
import { Home } from "./components/Home";
import { Toolbar } from "./components/Toolbar";
import { Settings } from "./components/Settings";
import { AuthGate, supabaseSignOut } from "./components/AuthGate";
import { PublicViewer, getPublicTokenFromHash } from "./components/PublicViewer";
import { buildTemplateBoard } from "./templates";
import { loadOwnedBoards, saveOwnedBoards, loadPlanProfile, findProfileByEmail, saveShare, updateShareMembers, removeShareMember, loadSharedBoards, loadSharedSlide, loadOwnerSharedSlideUpdates, saveSharedSlide, grantPremiumByEmail, createCheckoutSession, createPublicBoardShare, cancelPremiumSubscription, revokePublicBoardShares } from "./supabaseData";
import type { VorthinkUser } from "./authTypes";
import { isPermanentAdmin, hasPremiumAccess, canCreateBoard, canCreateSlide, canShare, isOwnedBoardEditable, FREE_MAX_BOARDS, FREE_MAX_SLIDES_PER_BOARD, PREMIUM_MONTHLY_YEN, type UserPlanProfile } from "./entitlements";
import "./index.css";
const HOME="__home__";
function clone<T>(x:T):T{return JSON.parse(JSON.stringify(x))}
function sanitizeStore(value: unknown): AppStore {
 const fallback=loadStore();
 if(!value || typeof value!=="object") return fallback;
 const raw=value as Partial<AppStore>;
 const boards=Array.isArray(raw.boards)?raw.boards.filter((b): b is BoardDocument=>!!b && typeof b==="object" && typeof (b as BoardDocument).id==="string"):[];
 if(!boards.length) return fallback;
 return {activeBoardId:typeof raw.activeBoardId==="string"?raw.activeBoardId:null,boards};
}
type SearchHit={board:BoardDocument;cardId?:string;cardTitle?:string;snippet:string;match?:"boardTitle"|"slideTitle"|"cardTitle"|"content"};
function deckSlides(boards:BoardDocument[],deckId?:string){return boards.filter(b=>(b.deckId||b.id)===(deckId||"" )).sort((a,b)=>(a.slideOrder||1)-(b.slideOrder||1));}
function anchorForPoint(card:MemoCard,p:{x:number;y:number}){
 const h=cardHeight(card);
 const ds=[Math.abs(p.y-card.y),Math.abs(p.x-(card.x+card.width)),Math.abs(p.y-(card.y+h)),Math.abs(p.x-card.x)];
 const i=ds.indexOf(Math.min(...ds));
 if(i===0)return {cardId:card.id,side:"top" as const,t:Math.max(0,Math.min(1,(p.x-card.x)/Math.max(1,card.width)))};
 if(i===1)return {cardId:card.id,side:"right" as const,t:Math.max(0,Math.min(1,(p.y-card.y)/Math.max(1,h)))};
 if(i===2)return {cardId:card.id,side:"bottom" as const,t:Math.max(0,Math.min(1,(p.x-card.x)/Math.max(1,card.width)))};
 return {cardId:card.id,side:"left" as const,t:Math.max(0,Math.min(1,(p.y-card.y)/Math.max(1,h)))};
}
type SharedManifest = {
  deckId: string;
  deckName: string;
  ownerUid: string;
  ownerEmail: string;
  ownerName: string;
  ownerPhotoURL: string;
  permission: SharePermission;
  slides: Array<{ id: string; slideTitle?: string; slideOrder?: number; name?: string; updatedAt?: number; cardCount?: number }>;
  updatedAt: number;
  members?: SharedUser[];
};
function sharedBoardId(deckId:string, slideId:string){return `shared:${deckId}:${slideId}`;}
function sharedManifestToBoards(data:SharedManifest):BoardDocument[]{
  return (data.slides||[]).map((s)=>({
    id:sharedBoardId(data.deckId,s.id),
    name:data.deckName,
    deckId:`shared:${data.deckId}`,
    deckName:data.deckName,
    slideTitle:s.slideTitle||s.name||"スライド",
    slideOrder:s.slideOrder||1,
    cards:[], boardStrokes:[], boardImages:[], boardShapes:[], boardLines:[], boardTexts:[],
    viewport:{x:160,y:90,zoom:1}, showGrid:true, backgroundColor:"#eef1f5", updatedAt:s.updatedAt||data.updatedAt,
    sharedOwner:{uid:data.ownerUid,email:data.ownerEmail,displayName:data.ownerName,photoURL:data.ownerPhotoURL},
    sharedWith:data.members||[], sharedMembers:data.members||[], permission:data.permission, readOnly:data.permission==="view"
  }));
}
function toSharedBoard(data:Record<string,unknown>, deckId:string, slideId:string, owner:{uid:string;email:string;displayName:string;photoURL:string}, permission:SharePermission):BoardDocument{
  const members=Array.isArray(data.sharedMembers)?data.sharedMembers as SharedUser[]:[];
  return {...data, sharedWith:members, id:sharedBoardId(deckId,slideId), deckId:`shared:${deckId}`, deckName:String(data.deckName||data.name||"Vorthink"), sharedOwner:owner, sharedMembers:members, permission, readOnly:permission==="view"} as BoardDocument;
}
function withTimeout<T>(promise:Promise<T>,ms:number):Promise<T>{
  return new Promise((resolve,reject)=>{
    const timer=window.setTimeout(()=>reject(new Error("timeout")),ms);
    promise.then(v=>{window.clearTimeout(timer);resolve(v)},e=>{window.clearTimeout(timer);reject(e)});
  });
}

function AppInner({user,onLogin}:{user:VorthinkUser;onLogin:()=>Promise<void>}){
 const isGuest=user.uid.startsWith("guest-");
 const pendingHistory=useRef<Record<string,BoardDocument>>({}); const initial=useMemo(()=>isGuest?({activeBoardId:null,boards:[]} as AppStore):sanitizeStore(loadStore()),[isGuest]); const [store,setStore]=useState<AppStore>(initial); const cloudState=useRef<"loading"|"ready"|"error">("loading"); const [view,setView]=useState(HOME); const [premiumProposalRequest,setPremiumProposalRequest]=useState(0); const [premiumProposalOpen,setPremiumProposalOpen]=useState(false); const [history,setHistory]=useState<BoardDocument[]>([]); const [future,setFuture]=useState<BoardDocument[]>([]); const [focusRequest,setFocusRequest]=useState<{id:string;nonce:number}|null>(null); const [tool,setTool]=useState<ToolName>("select"); const [lineColor,setLineColor]=useState(()=>loadTheme()==="dark"?"#ffffff":"#20252d"); const [theme,setTheme]=useState<ThemeMode>(loadTheme()); const [language,setLanguage]=useState<Language>(loadLanguage()); const tr=(k:Parameters<typeof t>[1])=>t(language,k); const [homeBackground,setHomeBackground]=useState<BackgroundPreset>(loadHomeBackground()); const [defaultBoardBackground,setDefaultBoardBackground]=useState<{color:string;preset:BackgroundPreset}|null>(()=>{try{const raw=localStorage.getItem("vorthink-default-board-background");if(!raw)return null;const v=JSON.parse(raw);return typeof v?.color==="string"&&["plain","dots","aurora"].includes(v?.preset)?v:null}catch{return null}}); const [autoInvert,setAutoInvert]=useState<boolean>(loadAutoInvert()); const [lineWidth,setLineWidth]=useState(3); const [shortcuts,setShortcuts]=useState<ShortcutMap>(loadShortcuts()); const [settingsOpen,setSettingsOpen]=useState(false); const imageFileRef=useRef<HTMLInputElement>(null); const loadedSharedIds=useRef(new Set<string>()); const [sharedBoards,setSharedBoards]=useState<BoardDocument[]>(()=>{
   try{const raw=localStorage.getItem(`memo-board-shared-cache:${user.uid}`);if(!raw)return [];const parsed=JSON.parse(raw);return Array.isArray(parsed)?parsed.filter((b:any)=>b&&typeof b.id==="string"):[]}catch{return []}
 }); const [profileOpen,setProfileOpen]=useState(false); const [pendingSharedView,setPendingSharedView]=useState<string|null>(null); const [sharedLoadError,setSharedLoadError]=useState<string|null>(null); const viewRef=useRef(view); const pendingSharedViewRef=useRef<string|null>(null); useEffect(()=>{viewRef.current=view;pendingSharedViewRef.current=pendingSharedView},[view,pendingSharedView]); const safeBoards=store.boards.filter((b): b is BoardDocument=>!!b && typeof b.id==="string"); const [planProfile,setPlanProfile]=useState<UserPlanProfile|null>(null); const [planLoading,setPlanLoading]=useState(true); const premium=hasPremiumAccess(user.email,planProfile); const freeEditableBoardIds=safeBoards.filter(b=>!b.id.startsWith("shared:")&&(!b.ownerUid||b.ownerUid===user.uid)).slice().sort((a,b)=>(a.createdAt??a.updatedAt)-(b.createdAt??b.updatedAt)).filter((b,i,a)=>a.findIndex(x=>(x.deckId||x.id)===(b.deckId||b.id))===i).slice(0,FREE_MAX_BOARDS).map(b=>b.id); const entitledSafeBoards=safeBoards.map(b=>b.id.startsWith("shared:")?b:{...b,readOnly:!isOwnedBoardEditable(b,user.uid,premium,safeBoards,freeEditableBoardIds)}); const allBoards=[...entitledSafeBoards,...sharedBoards]; const board=allBoards.find(b=>b.id===view)||null; const editable=!!board && !board.readOnly; const isRequestedSharedView=view!==HOME && view.startsWith("shared:");
 useEffect(()=>{document.documentElement.dataset.theme=theme;saveTheme(theme)},[theme]); useEffect(()=>{document.documentElement.dataset.homeBg=homeBackground;saveHomeBackground(homeBackground)},[homeBackground]); useEffect(()=>{if(defaultBoardBackground)localStorage.setItem("vorthink-default-board-background",JSON.stringify(defaultBoardBackground));else localStorage.removeItem("vorthink-default-board-background")},[defaultBoardBackground]); useEffect(()=>{document.documentElement.dataset.autoInvert=autoInvert?"on":"off";saveAutoInvert(autoInvert)},[autoInvert]); useEffect(()=>{document.documentElement.lang=language;saveLanguage(language)},[language]);
 useEffect(()=>{if(!autoInvert)return;setLineColor(c=>{const isDefault=c.toLowerCase()==="#20252d"||c.toLowerCase()==="#ffffff"; return isDefault?(theme==="dark"?"#ffffff":"#20252d"):c})},[theme,autoInvert]);
 useEffect(()=>{const f=(e:Event)=>{const d=(e as CustomEvent).detail as ToolName;if(d)setTool(d)};window.addEventListener("memo:tool",f);return()=>window.removeEventListener("memo:tool",f)},[]);
 useEffect(()=>{
   if(isGuest){setPlanProfile(null);setPlanLoading(false);return;}
   let cancelled=false;
   loadPlanProfile(user.uid).then(profile=>{if(cancelled)return;setPlanProfile(profile);setPlanLoading(false)}).catch(error=>{console.error("Supabase profile load failed",error);if(!cancelled){setPlanProfile(null);setPlanLoading(false)}});
   return()=>{cancelled=true};
 },[user.uid,isGuest]);
 useEffect(()=>{
   if(isGuest){cloudState.current="ready";return;}
   let cancelled=false;
   cloudState.current="loading";
   (async()=>{
     try{
       const loaded=await loadOwnedBoards(user.uid);
       if(cancelled)return;
       if(loaded.length){
         const normalized=loaded.map((b,i)=>({...b,ownerUid:user.uid,createdAt:b.createdAt||b.updatedAt||Date.now()+i}));
         const next:AppStore={activeBoardId:normalized.some(b=>b.id===initial.activeBoardId)?initial.activeBoardId:null,boards:normalized};
         setStore(next);
         if(!pendingSharedViewRef.current && !viewRef.current.startsWith("shared:") && next.activeBoardId)setView(next.activeBoardId);
       }else{
         const firstBoards=initial.boards.map((b,i)=>({...b,ownerUid:user.uid,createdAt:b.createdAt||Date.now()+i}));
         const first:AppStore={...initial,activeBoardId:null,boards:firstBoards};
         await saveOwnedBoards(user.uid,firstBoards);
         setStore(first);
       }
       cloudState.current="ready";
     }catch(error){
       console.error("Supabase board load failed",error);
       // Do NOT mark the cloud as ready after a failed load: autosave would otherwise overwrite the
       // cloud with this device's (possibly stale/empty) local copy. Editing keeps working locally.
       if(!cancelled)cloudState.current="error";
     }
   })();
   return()=>{cancelled=true;cloudState.current="loading"};
 },[user.uid,isGuest]);
 useEffect(()=>{
   if(isGuest){setSharedBoards([]);return;}
   let cancelled=false;
   // Load shared-board metadata for every signed-in user. Free users see the
   // shared board in their library but it remains locked by openBoard().
   loadSharedBoards(user.uid).then(incoming=>{
     if(cancelled)return;
     const visible = premium ? incoming : incoming.map(b=>({...b, readOnly:true}));
     setSharedBoards(visible);
     try{localStorage.setItem(`memo-board-shared-cache:${user.uid}`,JSON.stringify(visible))}catch{}
   }).catch(error=>console.error("Supabase shared data load failed",error));
   return()=>{cancelled=true};
 },[user.uid,premium,isGuest]);
 const storeRef = useRef(store); storeRef.current = store;
 useEffect(()=>{
   if (!premium) return;
   let cancelled = false;
   const syncOwnerSharedEdits = async () => {
     if (document.hidden) return; // do not poll while the tab is in the background
     const currentBoards = storeRef.current.boards;
     const sharedDecks = [...new Set(currentBoards
       .filter(b => !b.id.startsWith("shared:") && (!b.ownerUid || b.ownerUid === user.uid) && (b.sharedMembers?.length || b.sharedWith?.length))
       .map(b => b.deckId || b.id))];
     if (!sharedDecks.length) return;
     const knownTimes: Record<string, number> = {};
     for (const b of currentBoards) knownTimes[`${b.deckId || b.id}:${b.id}`] = Number(b.updatedAt || 0);
     try {
       const remote = await loadOwnerSharedSlideUpdates(user.uid, sharedDecks, knownTimes);
       if (cancelled || !remote.length) return;
       setStore(current => {
         let changed = false;
         const boards = current.boards.map(local => {
           if (local.id.startsWith("shared:") || (local.ownerUid && local.ownerUid !== user.uid)) return local;
           const row = remote.find(r => r.id === local.id && r.deckId === (local.deckId || local.id));
           if (!row || !row.data) return local;
           const localTime = Number(local.updatedAt || 0);
           const remoteTime = Math.max(Number(row.data.updatedAt || 0), Number(row.updatedAt || 0));
           if (remoteTime <= localTime) return local;
           changed = true;
           return { ...local, ...row.data, id: local.id, ownerUid: user.uid, deckId: local.deckId || row.deckId, updatedAt: remoteTime };
         });
         return changed ? { ...current, boards } : current;
       });
     } catch (error) { console.error("Owner shared edit sync failed", error); }
   };
   void syncOwnerSharedEdits();
   const timer = window.setInterval(() => { void syncOwnerSharedEdits(); }, 2500);
   return () => { cancelled = true; window.clearInterval(timer); };
 }, [premium, user.uid]);
 useEffect(()=>{
   const persistLocal=()=>{
     if(isGuest)return;
     try{saveStore({...store,activeBoardId:editable?board?.id??null:null});}catch{}
   };
   const onVisibility=()=>{if(document.visibilityState==="hidden")persistLocal()};
   window.addEventListener("pagehide",persistLocal);
   document.addEventListener("visibilitychange",onVisibility);
   return()=>{window.removeEventListener("pagehide",persistLocal);document.removeEventListener("visibilitychange",onVisibility)};
 },[store,board?.id,editable,isGuest]);
 useEffect(()=>{
   if(isGuest)return;
   // Debounce the (large) localStorage write: it used to run on every pan/zoom/drag frame.
   const localTimer=window.setTimeout(()=>saveStore({...store,activeBoardId:editable?board?.id??null:null}),300);
   if(cloudState.current!=="ready")return()=>window.clearTimeout(localTimer);
   const timer=window.setTimeout(()=>{
     saveOwnedBoards(user.uid,store.boards).catch(error=>console.error("Supabase save failed",error));
     const decks=new Map<string,BoardDocument[]>();
     for(const b of store.boards){const d=b.deckId||b.id;const memberSource=(Array.isArray(b.sharedMembers)&&b.sharedMembers.length?b.sharedMembers:b.sharedWith)||[];const validMembers=memberSource.filter(m=>!!m&&typeof m.uid==="string"&&m.uid.length>0&&typeof m.email==="string");if(validMembers.length){const arr=decks.get(d)||[];arr.push({...b,sharedWith:validMembers,sharedMembers:validMembers});decks.set(d,arr)}}
     if(premium){
       for(const [deckId,slides] of decks){
         void saveShare(deckId,{uid:user.uid,email:user.email||"",displayName:user.displayName||tr("user"),photoURL:user.photoURL||""},slides).catch(error=>console.error("Supabase shared save failed",error));
       }
     }
   },700);
   return()=>{window.clearTimeout(timer);window.clearTimeout(localTimer)};
 },[store,board?.id,user.uid,user.email,user.displayName,user.photoURL,editable,premium,isGuest]);
 useEffect(()=>{
   if(!premium || !board?.id.startsWith("shared:") || !editable || pendingSharedView)return;
   const timer=window.setTimeout(()=>{
     saveSharedSlide(board,user.uid).catch(error=>console.error("Supabase shared edit save failed",error));
   },500);
   return()=>window.clearTimeout(timer);
 },[board,editable,user.uid,pendingSharedView,premium]);
 useEffect(()=>{
   const k=(e:KeyboardEvent)=>{const t=e.target as HTMLElement|null;if(t?.isContentEditable||["INPUT","TEXTAREA","SELECT"].includes(t?.tagName||""))return;if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="z"){e.preventDefault();e.shiftKey?redo():undo()}};window.addEventListener("keydown",k);return()=>window.removeEventListener("keydown",k)} , [board,history,future]);
 useEffect(()=>{const f=(e:Event)=>{const d=(e as CustomEvent).detail;if(d?.id)setFocusRequest({id:d.id,nonce:d.nonce})};window.addEventListener("memo:focus",f);return()=>window.removeEventListener("memo:focus",f)},[]);
 useEffect(()=>{const hash=new URLSearchParams(location.hash.replace(/^#/,""));const bid=hash.get("board"),cid=hash.get("card");if(bid && !bid.startsWith("shared:") && allBoards.some(b=>b.id===bid)){setView(bid);if(cid)setFocusRequest({id:cid,nonce:Date.now()})}},[allBoards.length]);
 const commit=useCallback((id:string,updater:(b:BoardDocument)=>BoardDocument,historyStep=false)=>{if(id.startsWith("shared:")){setSharedBoards(prev=>{const old=prev.find(b=>b.id===id);if(!old||old.readOnly)return prev;const next={...updater(old),updatedAt:Date.now()};if(!historyStep&&!pendingHistory.current[id])pendingHistory.current[id]=clone(old);if(historyStep){const snapshot=pendingHistory.current[id]??old;if(JSON.stringify(snapshot)!==JSON.stringify(next)){setHistory(h=>[...h.slice(-29),clone(snapshot)]);setFuture([])}delete pendingHistory.current[id]}return prev.map(b=>b.id===id?next:b)});return;}setStore(s=>{const old=s.boards.find(b=>b.id===id);if(!old || old.readOnly)return s;const next={...updater(old),updatedAt:Date.now()};if(!historyStep&&!pendingHistory.current[id])pendingHistory.current[id]=clone(old);if(historyStep){const snapshot=pendingHistory.current[id]??old;if(JSON.stringify(snapshot)!==JSON.stringify(next)){setHistory(h=>[...h.slice(-29),clone(snapshot)]);setFuture([])}delete pendingHistory.current[id]}return {...s,boards:s.boards.map(b=>b.id===id?next:b)}})},[]);
 const updateCards=useCallback((cards:MemoCard[],h=false)=>{if(board&&editable)commit(board.id,b=>({...b,cards}),h)},[board,editable,commit]); const updateViewport=useCallback((v:BoardDocument["viewport"])=>{
   if(!board)return;
   if(board.id.startsWith("shared:")) { setSharedBoards(prev=>prev.map(b=>b.id===board.id?{...b,viewport:v}:b)); return; }
   setStore(s=>({...s,boards:s.boards.map(b=>b.id===board.id?{...b,viewport:v}:b)}));
 },[board]); const updateImages=useCallback((v:BoardImage[],h=false)=>{if(board&&editable)commit(board.id,b=>({...b,boardImages:v}),h)},[board,editable,commit]); const updateShapes=useCallback((v:BoardShape[],h=false)=>{if(board&&editable)commit(board.id,b=>({...b,boardShapes:v}),h)},[board,editable,commit]); const updateLines=useCallback((v:BoardLine[],h=false)=>{if(board&&editable)commit(board.id,b=>({...b,boardLines:v}),h)},[board,editable,commit]); const updateTexts=useCallback((v:BoardText[],h=false)=>{if(board&&editable)commit(board.id,b=>({...b,boardTexts:v}),h)},[board,editable,commit]);
 const setBoardLabels=(deckId:string,labels:string[])=>{setStore(s=>({...s,boards:s.boards.map(b=>(b.deckId||b.id)===deckId?{...b,labels:[...new Set(labels)]}:b)}))};
 const shareBoardByEmail=async(deckId:string,email:string,permission:SharePermission)=>{try{
   if(!canShare(premium))return {ok:false,message:tr("premiumShare")};
   const normalized=email.trim().toLowerCase();
   if(!normalized)return {ok:false,message:language==="en"?"Please enter an email address.":language==="ko"?"이메일 주소를 입력하세요.":language==="zh"?"请输入邮箱地址。":"メールアドレスを入力してください。"};
   const person=await findProfileByEmail(normalized);
   if(!person || typeof person.uid!=="string" || !person.uid)return {ok:false,message:language==="en"?"That email address has not signed in yet.":language==="ko"?"해당 이메일 주소의 사용자가 아직 로그인하지 않았습니다.":language==="zh"?"该邮箱对应的用户尚未登录。":"そのメールアドレスのユーザーがまだログインしていません。"};
   if(person.uid===user.uid)return {ok:false,message:language==="en"?"You cannot share with yourself.":language==="ko"?"자기 자신에게는 공유할 수 없습니다.":language==="zh"?"不能共享给自己。":"自分自身には共有できません。"};
   const shared={uid:person.uid,email:person.email||normalized,displayName:person.displayName||person.email||normalized,photoURL:person.photoURL||"",permission};
   const slides=store.boards.filter(b=>(b.deckId||b.id)===deckId).sort((a,b)=>(a.slideOrder||1)-(b.slideOrder||1));
   if(!slides.length)return {ok:false,message:language==="en"?"There are no slides to share.":language==="ko"?"공유할 슬라이드가 없습니다.":language==="zh"?"没有可共享的幻灯片。":"共有するスライドがありません。"};
   const existingMembers=(slides[0].sharedMembers?.length?slides[0].sharedMembers:slides[0].sharedWith)||[];
   const members=[...existingMembers.filter(x=>x.uid!==shared.uid),shared];
   setStore(s=>({...s,boards:s.boards.map(b=>(b.deckId||b.id)===deckId?{...b,sharedWith:members,sharedMembers:members,sharedOwner:{uid:user.uid,email:user.email||"",displayName:user.displayName||tr("user"),photoURL:user.photoURL||""}}:b)}));
   const nextSlides=slides.map(s=>({...s,sharedWith:members,sharedMembers:members,sharedOwner:{uid:user.uid,email:user.email||"",displayName:user.displayName||tr("user"),photoURL:user.photoURL||""}}));
   await saveShare(deckId,{uid:user.uid,email:user.email||"",displayName:user.displayName||tr("user"),photoURL:user.photoURL||""},nextSlides);
   return {ok:true,message:language==="en"?`Shared with ${shared.displayName||shared.email} (${permission==="invite"?"edit + invite":permission==="edit"?"edit":"view"}).`:language==="ko"?`${shared.displayName||shared.email}님에게 ${permission==="invite"?"편집 + 초대":permission==="edit"?"편집":"보기"} 권한으로 공유했습니다.`:language==="zh"?`已与 ${shared.displayName||shared.email} 共享（${permission==="invite"?"编辑 + 邀请":permission==="edit"?"编辑":"查看"}）。`:`${shared.displayName||shared.email} に「${permission==="invite"?"編集＋招待":permission==="edit"?"編集":"閲覧"}」権限で共有しました。`};
 }catch(error){console.error("share failed",error);return {ok:false,message:language==="en"?"Sharing failed. Check Supabase policies.":language==="ko"?"공유에 실패했습니다. Supabase 정책을 확인하세요.":language==="zh"?"共享失败，请检查 Supabase Policy。":"共有に失敗しました。SupabaseのPolicyを確認してください。"};}};
 const changeSharePermission=async(deckId:string,uid:string,permission:SharePermission)=>{
   const slides=store.boards.filter(b=>(b.deckId||b.id)===deckId).sort((a,b)=>(a.slideOrder||1)-(b.slideOrder||1));
   const first=slides[0];if(!first)return;
   const current=(first.sharedMembers?.length?first.sharedMembers:first.sharedWith)||[];
   const me=current.find(x=>x.uid===user.uid);
   const canManage=me?.permission==="invite" || !first.sharedOwner || first.sharedOwner.uid===user.uid || first.ownerUid===user.uid;
   if(uid===user.uid||!canManage)return;
   const members=current.map(x=>x.uid===uid?{...x,permission}:x);
   setStore(s=>({...s,boards:s.boards.map(b=>(b.deckId||b.id)===deckId?{...b,sharedWith:members,sharedMembers:members}:b)}));
   await updateShareMembers(deckId,user.uid,members,slides.map(s=>({...s,sharedWith:members,sharedMembers:members})));
 };
 const removeShare=async(deckId:string,uid:string)=>{
   const slides=store.boards.filter(b=>(b.deckId||b.id)===deckId);
   const first=slides[0];if(!first)return;
   const current=(first.sharedMembers?.length?first.sharedMembers:first.sharedWith)||[];
   const me=current.find(x=>x.uid===user.uid);
   const canManage=user.uid===(first.ownerUid||first.sharedOwner?.uid)||me?.permission==="invite";
   if(!canManage||uid===user.uid||uid===first.sharedOwner?.uid)return;
   const members=current.filter(x=>x.uid!==uid);
   setStore(s=>({...s,boards:s.boards.map(b=>(b.deckId||b.id)===deckId?{...b,sharedWith:members,sharedMembers:members}:b)}));
   await removeShareMember(deckId,uid);
   await updateShareMembers(deckId,user.uid,members,slides.map(s=>({...s,sharedWith:members,sharedMembers:members})));
 };
 const toggleBoardFavorite=(deckId:string)=>{setStore(s=>({...s,boards:s.boards.map(b=>(b.deckId||b.id)===deckId?{...b,favorite:!(b.favorite??false)}:b)}))};
 const upgradeToPremium=async()=>{
   if(isGuest){await onLogin();return;}
   if(premium)return;
   try{
     const url=await createCheckoutSession();
     window.location.href=url;
   }catch(error){
     console.error("Stripe Checkout failed",error);
     window.alert(language==="en"?"Could not start Stripe Checkout.":language==="ko"?"Stripe Checkout을 시작할 수 없습니다.":language==="zh"?"无法启动 Stripe Checkout。":"Stripeの決済画面を開けませんでした。");
   }
 };

 const cancelPlan = async () => {
   const result = await cancelPremiumSubscription();

   if (result.ok) {
     const refreshedProfile = await loadPlanProfile(user.uid);
     setPlanProfile(refreshedProfile);
   }

   return result;
 };

 // `source`: a template id, a ready-made board (copy of a shared board), or nothing (blank board). onClick passes an event, which is ignored.
 const addBoard=(source?:unknown)=>{if(!canCreateBoard(store.boards,user.uid,premium)){setView(HOME);setPremiumProposalRequest(n=>n+1);return;} const tpl=typeof source==="string"?buildTemplateBoard(source):(source&&typeof source==="object"&&Array.isArray((source as BoardDocument).cards)?(source as BoardDocument):null);const b=tpl??createDefaultBoard();b.ownerUid=user.uid;b.createdAt=Date.now();if(!tpl){b.name=`${tr("untitledBoard")} ${store.boards.length+1}`;b.deckName=b.name;b.slideTitle=tr("slide1");b.cards=[];}setStore(s=>({...s,boards:[...s.boards,b],freeEditableBoardIds:(s.freeEditableBoardIds&&s.freeEditableBoardIds.length?s.freeEditableBoardIds:[...s.boards.filter(x=>!x.id.startsWith("shared:")&&(!x.ownerUid||x.ownerUid===user.uid)).sort((a,c)=>(a.createdAt??a.updatedAt)-(c.createdAt??c.updatedAt)).filter((x,i,a)=>a.findIndex(y=>(y.deckId||y.id)===(x.deckId||x.id))===i).slice(0,FREE_MAX_BOARDS).map(x=>x.id)]).slice(0,FREE_MAX_BOARDS)}));setView(b.id);setHistory([]);setFuture([])};
 // Entry points that create a board right after load: template links (#template=<id>) and "copy this shared board" (#copy).
 const entryHandledRef=useRef("");
 useEffect(()=>{
   const run=()=>{
     const hash=window.location.hash;
     if(entryHandledRef.current===hash)return;
     const tpl=/^#template=([a-z]+)$/.exec(hash);
     if(tpl&&buildTemplateBoard(tpl[1])){entryHandledRef.current=hash;window.history.replaceState(null,"",window.location.pathname);addBoard(tpl[1]);return;}
     if(hash==="#copy"){
       entryHandledRef.current=hash;window.history.replaceState(null,"",window.location.pathname);
       try{
         const raw=sessionStorage.getItem("vorthink-pending-copy-v1");sessionStorage.removeItem("vorthink-pending-copy-v1");
         const slides=raw?JSON.parse(raw) as BoardDocument[]:[];
         if(!Array.isArray(slides)||!slides.length)return;
         const deckId=makeId("deck"),now=Date.now();
         const copies=slides.filter(x=>x&&Array.isArray(x.cards)).map((x,idx)=>({...x,id:makeId("board"),deckId,deckName:`${x.deckName||x.name}（コピー）`,name:`${x.deckName||x.name}（コピー）`,slideOrder:idx+1,ownerUid:user.uid,createdAt:now,updatedAt:now,sharedWith:[],sharedMembers:[],sharedOwner:undefined,permission:undefined,readOnly:false,ownerPlanFree:undefined,labels:[],favorite:false}) as BoardDocument);
         if(!copies.length)return;
         const [first,...rest]=copies;
         addBoard(first);
         if(premium&&rest.length)setStore(s=>({...s,boards:[...s.boards,...rest]}));
       }catch{/* ignore a broken copy payload */}
     }
   };
   run();window.addEventListener("hashchange",run);return()=>window.removeEventListener("hashchange",run);
   // eslint-disable-next-line react-hooks/exhaustive-deps
 },[]);
 const addSlide=(deckId:string)=>{const slides=deckSlides(store.boards,deckId);if(!canCreateSlide(slides,premium)){setView(HOME);setPremiumProposalRequest(n=>n+1);return;}const base=slides[slides.length-1];const b=base?clone(base):createDefaultBoard();b.id=makeId("board");b.ownerUid=user.uid;b.createdAt=Date.now();b.deckId=deckId;b.deckName=base?.deckName||tr("untitledBoard");b.slideOrder=(slides.at(-1)?.slideOrder||0)+1;b.slideTitle=`${tr("slide")} ${b.slideOrder}`;b.name=b.deckName;b.cards=[];b.boardImages=[];b.boardShapes=[];b.boardLines=[];b.boardTexts=[];b.boardStrokes=[];b.viewport={x:160,y:90,zoom:1};setStore(s=>({...s,boards:[...s.boards,b]}));setView(b.id);setHistory([]);setFuture([])};
 const openBoard=async(id:string,cardId?:string)=>{
   const lockedByOwnerPlan=sharedBoards.some(b=>b.id===id&&b.ownerPlanFree);
   if(lockedByOwnerPlan){window.alert(language==="en"?"This board is locked because the person who shared it is on the Free plan. You cannot view or edit it.":language==="ko"?"공유한 사용자가 무료 플랜으로 변경하여 이 보드는 잠겼습니다. 열거나 편집할 수 없습니다.":language==="zh"?"由于分享者已改为免费方案，此白板已锁定，无法查看或编辑。":"共有した人がフリープランになったため、このホワイトボードはロックされています。閲覧・編集できません。");setView(HOME);return;}
   if(!id.startsWith("shared:")){setStore(s=>({...s,boards:s.boards.map(b=>(b.deckId||b.id)===(s.boards.find(x=>x.id===id)?.deckId||id)?{...b,lastOpenedAt:Date.now()}:b)}));}
   setHistory([]);setFuture([]);setTool("select");setFocusRequest(null);setSharedLoadError(null);
   if(id.startsWith("shared:")){
     if(!premium){
       window.alert(tr("premiumShare"));
       setView(HOME);
       return;
     }
     const parts=id.split(":"); const deckId=parts[1]; const slideId=parts[2];
     let cached=sharedBoards.find(b=>b.id===id);
     // URL直開きでも、まず軽いプレースホルダーを表示する。Supabaseの応答を待って画面全体を止めない。
     if(!cached){
       const placeholder:BoardDocument={
         id, name:"共有ホワイトボード", deckId:`shared:${deckId}`, deckName:"共有ホワイトボード",
         slideTitle:"共有スライド", slideOrder:1, cards:[], boardStrokes:[], boardImages:[], boardShapes:[], boardLines:[], boardTexts:[],
         viewport:{x:160,y:90,zoom:1}, showGrid:true, backgroundColor:"#eef1f5", updatedAt:Date.now(),
         sharedOwner:{uid:"",email:"",displayName:"",photoURL:""}, permission:"view", readOnly:true
       };
       setSharedBoards(prev=>prev.some(b=>b.id===id)?prev:[...prev,placeholder]);
       cached=placeholder;
     }
     setPendingSharedView(cached.cards.length?null:id);
     setView(id);
     const loadSlide=async()=>{
       try{
         const loaded=await loadSharedSlide(deckId,slideId,user.uid);
         if(!loaded)throw new Error("shared slide not found");
         loadedSharedIds.current.add(loaded.id);
         setSharedBoards(prev=>[...prev.filter(b=>b.id!==loaded.id),loaded]);
         try{const raw=localStorage.getItem(`memo-board-shared-cache:${user.uid}`);const arr=raw?JSON.parse(raw):[];const merged=[...arr.filter((b:any)=>b?.id!==loaded.id),loaded];localStorage.setItem(`memo-board-shared-cache:${user.uid}`,JSON.stringify(merged));}catch{}
         setPendingSharedView(null);setSharedLoadError(null);
       }catch(error){
         console.error("shared slide load failed",error);
         setPendingSharedView(null);
         setSharedLoadError(language==="en"?"Loading the shared slide failed. Check Supabase RLS policies and sign-in status.":language==="ko"?"공유 슬라이드 로딩에 실패했습니다. Supabase RLS 정책과 로그인 상태를 확인하세요.":language==="zh"?"共享幻灯片加载失败，请检查 Supabase RLS Policy 和登录状态。":"共有スライドの取得に失敗しました。SupabaseのRLS Policyとログイン状態を確認してください。");
       }
     };
     void loadSlide();
   }else{setPendingSharedView(null);setView(id);}
   if(cardId)setTimeout(()=>setFocusRequest({id:cardId,nonce:Date.now()}),100);
   window.window.history.replaceState(null,"",`#board=${encodeURIComponent(id)}${cardId?`&card=${encodeURIComponent(cardId)}`:""}`);
 };
 // 共有URLをブラウザへ直接貼り付けた場合もHomeを経由せず開く。
 useEffect(()=>{
   const hash=new URLSearchParams(location.hash.replace(/^#/,""));
   const bid=hash.get("board");
   const cid=hash.get("card")||undefined;
   if(bid?.startsWith("shared:") && view===HOME){ void openBoard(bid,cid); }
 },[]);
 const renameBoard=(id:string)=>{const b=store.boards.find(x=>x.id===id);if(!b)return;const name=window.prompt(tr("pageTitle"),b.slideTitle||b.name);if(!name?.trim())return;commit(id,x=>({...x,slideTitle:name.trim()}),true)};
 const renameDeck=(deckId:string)=>{const b=store.boards.find(x=>(x.deckId||x.id)===deckId);if(!b)return;const name=window.prompt(tr("board"),b.deckName||b.name);if(!name?.trim())return;setStore(s=>({...s,boards:s.boards.map(x=>(x.deckId||x.id)===deckId?{...x,deckName:name.trim(),name:name.trim()}:x)}))};
 const deleteBoard=(id:string)=>{const target=store.boards.find(b=>b.id===id);if(!target||target.id.startsWith("shared:")||(target.ownerUid&&target.ownerUid!==user.uid))return;const deckId=target.deckId||target.id;const ok=window.confirm(language==="en"?"Delete this whiteboard and all its slides?":language==="ko"?"이 화이트보드와 모든 슬라이드를 삭제할까요?":language==="zh"?"要删除此白板及其所有幻灯片吗？":"このホワイトボードとすべてのスライドを削除しますか？");if(!ok)return;setStore(s=>({...s,boards:s.boards.filter(b=>(b.deckId||b.id)!==deckId)}));if(store.boards.some(b=>(b.deckId||b.id)===deckId&&b.id===view))setView(HOME);};
 const addCard=()=>{if(!board)return;const n=board.cards.length;const c=createCard(90+n*34,70+n*34,{title:`${tr("newMemo")} ${n+1}`,zIndex:Math.max(0,...board.cards.map(x=>x.zIndex))+1});updateCards([...board.cards,c],true)};
 const undo=()=>{if(!board||!history.length)return;const prev=clone(history.at(-1)!);const currentViewport=clone(board.viewport);prev.viewport=currentViewport;setHistory(h=>h.slice(0,-1));setFuture(f=>[...f.slice(-29),clone(board)]);setStore(s=>({...s,boards:s.boards.map(b=>b.id===board.id?prev:b)}))}; const redo=()=>{if(!board||!future.length)return;const next=clone(future.at(-1)!);const currentViewport=clone(board.viewport);next.viewport=currentViewport;setFuture(f=>f.slice(0,-1));setHistory(h=>[...h.slice(-29),clone(board)]);setStore(s=>({...s,boards:s.boards.map(b=>b.id===board.id?next:b)}))};
 const addBoardImage=async(e:React.ChangeEvent<HTMLInputElement>)=>{const f=e.target.files?.[0];e.target.value="";if(!f?.type.startsWith("image/")||!board)return;const src=await fileToDataUrl(f);const size=await readImageSize(src);updateImages([...board.boardImages,{id:makeId("image"),src,x:80-board.viewport.x/board.viewport.zoom,y:80-board.viewport.y/board.viewport.zoom,width:size.width,height:size.height}],true)};
 const toggleFavorite=(id:string)=>{if(board)updateCards(board.cards.map(c=>c.id===id?{...c,favorite:!c.favorite}:c),true)};
 const createFromSearch=(hits:SearchHit[],mode:"cards"|"slides")=>{if(!canCreateBoard(store.boards,user.uid,premium)|| (mode==="slides"&&!premium)){setView(HOME);setPremiumProposalRequest(n=>n+1);return;} hits=hits.filter(h=>h.cardId);if(!hits.length)return;const deckId=makeId("deck"),deckName=`検索結果 ${new Date().toLocaleString("ja-JP")}`;if(mode==="cards"){const b=createDefaultBoard();b.id=makeId("board");b.ownerUid=user.uid;b.createdAt=Date.now();b.deckId=deckId;b.deckName=deckName;b.name=deckName;b.slideTitle=tr("slide1");b.slideOrder=1;b.cards=hits.map((h,i)=>{const c=clone(h.board.cards.find(c=>c.id===h.cardId)!);c.id=makeId("card");c.x=70+(i%3)*400;c.y=70+Math.floor(i/3)*270;c.title=`${h.board.deckName||h.board.name} - ${h.board.slideTitle||tr("slide1")} - ${c.title}`;c.zIndex=i+1;return c});setStore(s=>({...s,boards:[...s.boards,b]}));setView(b.id)}else{const ids=[...new Set(hits.map(h=>h.board.id))];const newSlides=ids.map((oldId,i)=>{const old=clone(store.boards.find(b=>b.id===oldId)!);old.id=makeId("board");old.ownerUid=user.uid;old.createdAt=Date.now();old.deckId=deckId;old.deckName=deckName;old.name=deckName;old.slideOrder=i+1;old.slideTitle=hits.find(h=>h.board.id===oldId)?.board.slideTitle||`${tr("slide")} ${i+1}`;return old});setStore(s=>({...s,boards:[...s.boards,...newSlides]}));setView(newSlides[0].id)}setHistory([]);setFuture([])};
 if(!board && isRequestedSharedView){return <div className="app-loading-screen"><div className="app-loading-card"><div className="app-loading-spinner"/><strong>{language==="en"?"Preparing shared slide…":language==="ko"?"공유 슬라이드를 준비하는 중…":language==="zh"?"正在准备共享幻灯片…":"共有スライドを準備しています…"}</strong><span>{language==="en"?"If it takes more than a few seconds, try again below.":language==="ko"?"몇 초 이상 걸리면 아래에서 다시 시도하세요.":language==="zh"?"如果超过几秒，请点击下面的重试。":"数秒以上かかる場合は下の再試行を押してください。"}</span><button className="primary-button" onClick={()=>{const h=new URLSearchParams(location.hash.replace(/^#/,""));const bid=h.get("board");if(bid)void openBoard(bid,h.get("card")||undefined)}}>{language==="en"?"Retry":language==="ko"?"다시 시도":language==="zh"?"重试":"再試行"}</button></div></div>}
 if(!board)return <Home
  isGuest={isGuest}
  onLogin={onLogin}
  upgradeRequest={premiumProposalRequest}
  boards={allBoards}
  currentUser={user}
  premium={premium}
  planProfile={planProfile}
  planLoading={planLoading}
  onOpen={openBoard}
  onCreate={()=>addBoard()}
  onCreateFromTemplate={(id:string)=>addBoard(id)}
  onCreateSlide={addSlide}
  onRename={renameBoard}
  onRenameDeck={renameDeck}
  onDelete={deleteBoard}
  onCreateFromSearch={createFromSearch}
  onSetLabels={setBoardLabels}
  onToggleBoardFavorite={toggleBoardFavorite}
  onShare={shareBoardByEmail}
  onCreatePublicShare={async (deckId: string) => {
    const slides = store.boards
      .filter(b => (b.deckId || b.id) === deckId)
      .sort((a, b) => (a.slideOrder || 1) - (b.slideOrder || 1));

    if (!slides.length) {
      throw new Error("共有するボードがありません。");
    }

    const token = crypto.randomUUID().replace(/-/g, "");

    await createPublicBoardShare(
      token,
      deckId,
      slides[0].deckName || slides[0].name,
      slides.map(b => ({
        ...b,
        readOnly: true,
        permission: "view"
      }))
    );

    return `${window.location.origin}/#public=${token}`;
  }}
  onRevokePublicShare={async (deckId: string) => { await revokePublicBoardShares(deckId); }}
  onRemoveShare={removeShare}
  onChangeSharePermission={changeSharePermission}
  onUpgrade={upgradeToPremium}
  onCancelPlan={cancelPlan}
  onGrantPremium={async(email,days)=>{
    if(!isPermanentAdmin(user.email))return {ok:false,message:language==="en"?"Admin permission required.":language==="ko"?"관리자 권한이 필요합니다.":language==="zh"?"需要管理员权限。":"管理者権限がありません。"};
    const target=email.trim().toLowerCase();
    if(!target)return {ok:false,message:language==="en"?"Please enter an email address.":language==="ko"?"이메일 주소를 입력하세요.":language==="zh"?"请输入邮箱地址。":"メールアドレスを入力してください。"};
    try{
      const ok=await grantPremiumByEmail(target,days);
      if(!ok)return {ok:false,message:language==="en"?"User not found. The target account must sign in once first.":language==="ko"?"사용자를 찾을 수 없습니다. 대상 계정으로 한 번 로그인해야 합니다.":language==="zh"?"找不到该用户，请先使用目标账号登录一次。":"そのメールアドレスのユーザーが見つかりません。対象アカウントで一度ログインしてください。"};
      return {ok:true,message:language==="en"?`Premium granted to ${target}.`:language==="ko"?`${target}에 프리미엄 권한을 부여했습니다.`:language==="zh"?`已向 ${target} 授予 Premium 权限。`:`${target} にプレミアム権限を付与しました。`};
    }catch(error){
      return {ok:false,message:error instanceof Error?error.message:tr("noMatch")};
    }
  }}
  onSignOut={supabaseSignOut}
  theme={theme}
  onToggleTheme={()=>setTheme(t=>t==="dark"?"light":"dark")}
  language={language}
  onLanguageChange={setLanguage}
  homeBackground={homeBackground}
  onHomeBackgroundChange={setHomeBackground}
/>; const slides=deckSlides(allBoards,board.deckId||board.id);
 return <div className={`app-shell ${board.readOnly?"is-readonly":""}`}>{isGuest&&<div className="guest-session-notice guest-board-notice" role="status">{language==="en"?"Your notes will not be saved after you leave this site.":language==="ko"?"사이트를 나가면 메모가 저장되지 않습니다.":language==="zh"?"离开网站后，笔记不会保存。":"サイトを離れるとメモは保存されません。"}<button type="button" onClick={()=>void onLogin()}>{language==="en"?"Log in to save":language==="ko"?"로그인하고 저장":language==="zh"?"登录以保存":"ログインして保存"}</button></div>}<Toolbar boardName={board.slideTitle||board.name} deckName={board.deckName||board.name} zoom={board.viewport.zoom} showGrid={board.showGrid} canUndo={history.length>0} canRedo={future.length>0} tool={tool} lineColor={lineColor} lineWidth={lineWidth} onBack={()=>{setView(HOME);setTool("select");window.window.history.replaceState(null,"",location.pathname)}} onRename={()=>renameBoard(board.id)} onRenameDeck={()=>renameDeck(board.deckId||board.id)} onAdd={addCard} onAddSlide={()=>addSlide(board.deckId||board.id)} onAddImage={()=>imageFileRef.current?.click()} onToggleGrid={()=>commit(board.id,b=>({...b,showGrid:!b.showGrid}),true)} onZoomOut={()=>updateViewport({...board.viewport,zoom:Math.max(.35,board.viewport.zoom*.9)})} onZoomIn={()=>updateViewport({...board.viewport,zoom:Math.min(4,board.viewport.zoom*1.1)})} onResetView={()=>updateViewport({x:160,y:90,zoom:1})} onUndo={undo} onRedo={redo} onTool={setTool} onLineColor={setLineColor} onLineWidth={setLineWidth} onShape={(s:ShapeKind)=>{setTool("shape");window.dispatchEvent(new CustomEvent("memo:shape",{detail:s}))}} onSettings={()=>setSettingsOpen(true)} theme={theme} language={language} onToggleTheme={()=>{const next=theme==="dark"?"light":"dark";if(!defaultBoardBackground)commit(board.id,b=>({...b,backgroundColor:next==="dark"?"#10141c":"#ffffff"}),true);setTheme(next)}} readOnly={!!board.readOnly} user={user} owner={board.sharedOwner||{uid:user.uid,email:user.email||"",displayName:user.displayName||tr("user"),photoURL:user.photoURL||""}} sharedMembers={board.sharedMembers||board.sharedWith||[]} onChangeSharePermission={async(uid,p)=>{await changeSharePermission(board.deckId||board.id,uid,p)}} onRemoveShare={async(uid)=>{await removeShare(board.deckId||board.id,uid)}}/><input ref={imageFileRef} hidden type="file" accept="image/*" onChange={addBoardImage}/><div className={`board-host board-bg-${defaultBoardBackground?.preset||board.backgroundPreset||"plain"}`} style={{["--board-color" as any]:(defaultBoardBackground?.color || (theme==="dark"?((!board.backgroundColor||board.backgroundColor==="#ffffff"||board.backgroundColor==="#eef1f5")?"#10141c":board.backgroundColor):(board.backgroundColor||"#ffffff")))}} data-theme={theme}><Board cards={board.cards} boardStrokes={board.boardStrokes} boardImages={board.boardImages} boardShapes={board.boardShapes??[]} boardLines={board.boardLines??[]} boardTexts={board.boardTexts??[]} viewport={board.viewport} showGrid={board.showGrid} tool={tool} lineColor={lineColor} lineWidth={lineWidth} onViewportChange={updateViewport} onCardsChange={updateCards} onBoardStrokesChange={(s,h=false)=>commit(board.id,b=>({...b,boardStrokes:s}),h)} onBoardImagesChange={updateImages} onBoardShapesChange={updateShapes} onBoardLinesChange={updateLines} onBoardTextsChange={updateTexts} onToggleFavorite={toggleFavorite} onFocusRequest={focusRequest} shortcuts={shortcuts} language={language} slides={slides} currentSlideId={board.id} onOpenSlide={openBoard} onRenameSlide={renameBoard} onAddSlide={()=>addSlide(board.deckId||board.id)} readOnly={!!board.readOnly} autoInvert={autoInvert} theme={theme}/></div>{board.readOnly&&<div className={`readonly-premium-banner ${isRequestedSharedView?"shared-permission-note":""}`}><span>{isRequestedSharedView?(board.permission==="view"?"共有者によって閲覧のみに制限されています。":"この共有ボードは現在編集できません。"):"無料プランでは、このボードは編集できません。"}</span>{!isRequestedSharedView&&!premium&&<button type="button" onClick={()=>setPremiumProposalOpen(true)}>プレミアムプランに加入</button>}</div>}{sharedLoadError&&board.readOnly&&<div className="shared-load-warning"><span>{sharedLoadError}</span><button onClick={()=>{setSharedLoadError(null);void openBoard(board.id)}}>{tr("reload")}</button></div>}{settingsOpen&&<Settings shortcuts={shortcuts} backgroundColor={board.backgroundColor||"#eef1f5"} backgroundPreset={board.backgroundPreset||"plain"} theme={theme} autoInvert={autoInvert} language={language} onLanguageChange={setLanguage} homeBackground={homeBackground} onHomeBackgroundChange={setHomeBackground} onThemeChange={v=>{if(!defaultBoardBackground)commit(board.id,b=>({...b,backgroundColor:v==="dark"?"#10141c":"#ffffff"}),true);setTheme(v)}} onAutoInvert={setAutoInvert} onBackgroundPresetChange={v=>commit(board.id,b=>({...b,backgroundPreset:v}),true)} onClose={()=>setSettingsOpen(false)} onSave={s=>{setShortcuts(s);saveShortcuts(s)}} onBackgroundChange={c=>commit(board.id,b=>({...b,backgroundColor:c}),true)} defaultBackground={defaultBoardBackground} onSetDefaultBackground={setDefaultBoardBackground} onClearDefaultBackground={()=>{setDefaultBoardBackground(null);commit(board.id,b=>({...b,backgroundColor:theme==="dark"?"#10141c":"#ffffff",backgroundPreset:"plain"}),true)}}/>}{premiumProposalOpen&&<div className="modal-backdrop" onPointerDown={()=>setPremiumProposalOpen(false)}><div className="search-create-modal premium-upgrade-modal" onPointerDown={e=>e.stopPropagation()}><div className="shared-lock-icon">✦</div><h3>プレミアムプランのご案内</h3><p>プレミアムに加入すると、ホワイトボードとスライドを追加でき、編集制限や共有機能の制限が解除されます。</p><div className="plan-badge premium">PREMIUM · ¥{PREMIUM_MONTHLY_YEN}/月</div><p className="premium-legal-note">月額¥{PREMIUM_MONTHLY_YEN}（税込）。加入後は1か月ごとに自動更新されます。解約は右上のアカウント →「プランについて」→「自動更新を停止」からいつでも行えます。<br/><a href="/terms.html" target="_blank" rel="noopener noreferrer">利用規約</a>・<a href="/tokushoho.html" target="_blank" rel="noopener noreferrer">特定商取引法に基づく表記</a></p><button className="primary-button" onClick={()=>void upgradeToPremium()}>プレミアムプランに加入</button><button className="secondary" onClick={()=>setPremiumProposalOpen(false)}>あとで</button></div></div>} </div>;
}

export default function App(){
 // Public view-only links (#public=<token>) are shown without any sign-in.
 const [publicToken,setPublicToken]=useState(()=>getPublicTokenFromHash(window.location.hash));
 useEffect(()=>{const onHash=()=>setPublicToken(getPublicTokenFromHash(window.location.hash));window.addEventListener("hashchange",onHash);return()=>window.removeEventListener("hashchange",onHash)},[]);
 if(publicToken)return <PublicViewer token={publicToken}/>;
 return <AuthGate>{(user,onLogin)=><AppInner user={user} onLogin={onLogin}/>}</AuthGate>;
}
