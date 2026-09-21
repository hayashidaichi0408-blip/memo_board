import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { t } from "./i18n";
import type { AppStore, BoardDocument, BoardImage, BoardLine, BoardShape, BoardText, MemoCard, ShapeKind, ShortcutMap, ToolName, SharePermission, SharedUser, ThemeMode, BackgroundPreset, Point, Language } from "./types";
import { createCard, createDefaultBoard, fileToDataUrl, loadShortcuts, loadStore, loadTheme, loadHomeBackground, loadAutoInvert, makeId, readImageSize, saveShortcuts, saveStore, saveTheme, saveHomeBackground, saveAutoInvert, loadLanguage, saveLanguage } from "./utils";
import { Board } from "./components/Board";
import { cardHeight } from "./utils";
import { Home } from "./components/Home";
import { Toolbar } from "./components/Toolbar";
import { Settings } from "./components/Settings";
import { AuthGate } from "./components/AuthGate";
import { db } from "./firebase";
import { collection, deleteDoc, doc, getDoc, getDocs, getDocFromCache, onSnapshot, setDoc, writeBatch, updateDoc, query, where } from "firebase/firestore";
import type { User } from "firebase/auth";
import { isPermanentAdmin, hasPremiumAccess, canCreateBoard, canCreateSlide, canShare, isOwnedBoardEditable, FREE_MAX_BOARDS, PREMIUM_MONTHLY_YEN, type UserPlanProfile } from "./entitlements";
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

function AppInner({user}:{user:User}){
 const pendingHistory=useRef<Record<string,BoardDocument>>({}); const initial=useMemo(()=>sanitizeStore(loadStore()),[]); const [store,setStore]=useState<AppStore>(initial); const cloudState=useRef<"loading"|"ready">("loading"); const [view,setView]=useState(HOME); const [history,setHistory]=useState<BoardDocument[]>([]); const [future,setFuture]=useState<BoardDocument[]>([]); const [focusRequest,setFocusRequest]=useState<{id:string;nonce:number}|null>(null); const [tool,setTool]=useState<ToolName>("select"); const [lineColor,setLineColor]=useState(()=>loadTheme()==="dark"?"#ffffff":"#20252d"); const [theme,setTheme]=useState<ThemeMode>(loadTheme()); const [language,setLanguage]=useState<Language>(loadLanguage()); const tr=(k:Parameters<typeof t>[1])=>t(language,k); const [homeBackground,setHomeBackground]=useState<BackgroundPreset>(loadHomeBackground()); const [autoInvert,setAutoInvert]=useState<boolean>(loadAutoInvert()); const [lineWidth,setLineWidth]=useState(3); const [shortcuts,setShortcuts]=useState<ShortcutMap>(loadShortcuts()); const [settingsOpen,setSettingsOpen]=useState(false); const imageFileRef=useRef<HTMLInputElement>(null); const loadedSharedIds=useRef(new Set<string>()); const [sharedBoards,setSharedBoards]=useState<BoardDocument[]>(()=>{
   try{const raw=localStorage.getItem(`memo-board-shared-cache:${user.uid}`);if(!raw)return [];const parsed=JSON.parse(raw);return Array.isArray(parsed)?parsed.filter((b:any)=>b&&typeof b.id==="string"):[]}catch{return []}
 }); const [profileOpen,setProfileOpen]=useState(false); const [pendingSharedView,setPendingSharedView]=useState<string|null>(null); const [sharedLoadError,setSharedLoadError]=useState<string|null>(null); const viewRef=useRef(view); const pendingSharedViewRef=useRef<string|null>(null); useEffect(()=>{viewRef.current=view;pendingSharedViewRef.current=pendingSharedView},[view,pendingSharedView]); const safeBoards=store.boards.filter((b): b is BoardDocument=>!!b && typeof b.id==="string"); const [planProfile,setPlanProfile]=useState<UserPlanProfile|null>(null); const [planLoading,setPlanLoading]=useState(true); const premium=hasPremiumAccess(user.email,planProfile); const freeEditableBoardIds=safeBoards.filter(b=>!b.id.startsWith("shared:")&&(!b.ownerUid||b.ownerUid===user.uid)).slice().sort((a,b)=>(a.createdAt??a.updatedAt)-(b.createdAt??b.updatedAt)).filter((b,i,a)=>a.findIndex(x=>(x.deckId||x.id)===(b.deckId||b.id))===i).slice(0,FREE_MAX_BOARDS).map(b=>b.id); const entitledSafeBoards=safeBoards.map(b=>b.id.startsWith("shared:")?b:{...b,readOnly:!isOwnedBoardEditable(b,user.uid,premium,safeBoards,freeEditableBoardIds)}); const allBoards=[...entitledSafeBoards,...sharedBoards]; const board=allBoards.find(b=>b.id===view)||null; const editable=!!board && !board.readOnly; const isRequestedSharedView=view!==HOME && view.startsWith("shared:");
 useEffect(()=>{document.documentElement.dataset.theme=theme;saveTheme(theme)},[theme]); useEffect(()=>{document.documentElement.dataset.homeBg=homeBackground;saveHomeBackground(homeBackground)},[homeBackground]); useEffect(()=>{document.documentElement.dataset.autoInvert=autoInvert?"on":"off";saveAutoInvert(autoInvert)},[autoInvert]); useEffect(()=>{document.documentElement.lang=language;saveLanguage(language)},[language]);
 useEffect(()=>{if(!autoInvert)return;setLineColor(c=>{const isDefault=c.toLowerCase()==="#20252d"||c.toLowerCase()==="#ffffff"; return isDefault?(theme==="dark"?"#ffffff":"#20252d"):c})},[theme,autoInvert]);
 useEffect(()=>{const f=(e:Event)=>{const d=(e as CustomEvent).detail as ToolName;if(d)setTool(d)};window.addEventListener("memo:tool",f);return()=>window.removeEventListener("memo:tool",f)},[]);
 useEffect(()=>{
   let cancelled=false;
   const ref=doc(db,"users",user.uid);
   const unsubscribe=onSnapshot(ref,(snap)=>{
     if(cancelled)return;
     setPlanProfile(snap.exists()?(snap.data() as UserPlanProfile):null);
     setPlanLoading(false);
   },(error)=>{console.error("plan profile load failed",error);if(!cancelled){setPlanProfile(null);setPlanLoading(false)}});
   return()=>{cancelled=true;unsubscribe()};
 },[user.uid]);
 useEffect(()=>{
   let cancelled=false;
   cloudState.current="loading";
   (async()=>{
     try{
       const ref=doc(db,"users",user.uid,"app","main");
       const snap=await getDoc(ref);
       if(cancelled)return;
       if(snap.exists()){
         const cloud=sanitizeStore((snap.data() as {store?:unknown}).store);
         const ownedBoardsCloud=cloud.boards.map((b,i)=>({...b,ownerUid:b.ownerUid||user.uid,createdAt:b.createdAt||b.updatedAt||Date.now()+i})); const ownedCloud={...cloud,boards:ownedBoardsCloud,freeEditableBoardIds:cloud.freeEditableBoardIds?.length?cloud.freeEditableBoardIds:ownedBoardsCloud.slice().sort((a,b)=>(a.createdAt??a.updatedAt)-(b.createdAt??b.updatedAt)).slice(0,FREE_MAX_BOARDS).map(b=>b.id)};
         setStore(ownedCloud);
         if(!pendingSharedViewRef.current && !viewRef.current.startsWith("shared:") && cloud.activeBoardId && cloud.boards.some(b=>b.id===cloud.activeBoardId)) setView(cloud.activeBoardId);
       }else{
         const firstBoards=initial.boards.map((b,i)=>({...b,ownerUid:user.uid,createdAt:b.createdAt||Date.now()+i})); const first={...initial,activeBoardId:null,boards:firstBoards,freeEditableBoardIds:firstBoards.slice(0,FREE_MAX_BOARDS).map(b=>b.id)};
         await setDoc(ref,{store:first,updatedAt:Date.now()});
         setStore(first);
       }
       cloudState.current="ready";
     }catch(error){
       console.error("Firestore load failed",error);
       if(!cancelled) cloudState.current="ready";
     }
   })();
   return()=>{cancelled=true;cloudState.current="loading"};
 },[user.uid]);
 useEffect(()=>{
   let cancelled=false;
   let unsubscribe:(()=>void)|undefined;
   const q=query(collection(db,"boardShares"),where("memberUids","array-contains",user.uid));
   unsubscribe=onSnapshot(q,(snap)=>{
     if(cancelled)return;
     const incoming=snap.docs.flatMap(d=>{
       const data=d.data() as Partial<SharedManifest> & {memberUids?:string[]};
       if(!Array.isArray(data.slides))return [];
       return sharedManifestToBoards({deckId:String(data.deckId||d.id),deckName:String(data.deckName||tr("untitled")),ownerUid:String(data.ownerUid||""),ownerEmail:String(data.ownerEmail||""),ownerName:String(data.ownerName||data.ownerEmail||""),ownerPhotoURL:String(data.ownerPhotoURL||""),permission:(data.permission||"view") as SharePermission,slides:data.slides as SharedManifest["slides"],updatedAt:Number(data.updatedAt||Date.now()),members:Array.isArray(data.members)?data.members as SharedUser[]:[]});
     });
     setSharedBoards(prev=>{const map=new Map(prev.map(b=>[b.id,b]));for(const b of incoming)map.set(b.id,map.get(b.id)?.cards.length?map.get(b.id)!:b);return [...map.values()]});
   },(error)=>console.error("boardShares listener failed",error));
   return()=>{cancelled=true;unsubscribe?.()};
 },[user.uid]);
 useEffect(()=>{
   let cancelled=false;
   let unsubscribe:(()=>void)|undefined;
   (async()=>{
     try{
       await setDoc(doc(db,"userDirectory",user.uid),{uid:user.uid,email:(user.email||"").toLowerCase(),displayName:user.displayName||tr("user"),photoURL:user.photoURL||""},{merge:true});
       if(user.email) await setDoc(doc(db,"emailDirectory",user.email.toLowerCase().trim()),{uid:user.uid,email:user.email.toLowerCase().trim(),displayName:user.displayName||tr("user"),photoURL:user.photoURL||""},{merge:true});
       const sharedRef=collection(db,"users",user.uid,"sharedBoards");
       unsubscribe=onSnapshot(sharedRef,(snap)=>{
         if(cancelled)return;
         const incoming=snap.docs.flatMap(d=>{
           const data=d.data() as Partial<SharedManifest> & {slides?:unknown[]};
           // 新形式: 軽いmanifestだけを一覧に使う。旧形式も読み込めるように互換維持。
           if(Array.isArray(data.slides) && data.slides.length && data.slides.every(x=>x&&typeof x==="object" && "cards" in (x as object))) {
             const permission=data.permission||"view";
             return data.slides.map((x:any)=>toSharedBoard(x,String(data.deckId||d.id),String(x.id),{uid:String(data.ownerUid||""),email:String(data.ownerEmail||""),displayName:String(data.ownerName||data.ownerEmail||""),photoURL:String(data.ownerPhotoURL||"")},permission));
           }
           if(Array.isArray(data.slides)) return sharedManifestToBoards({...data,deckId:String(data.deckId||d.id),deckName:String(data.deckName||tr("untitled")),ownerUid:String(data.ownerUid||""),ownerEmail:String(data.ownerEmail||""),ownerName:String(data.ownerName||data.ownerEmail||""),ownerPhotoURL:String(data.ownerPhotoURL||""),permission:(data.permission||"view") as SharePermission,slides:data.slides as SharedManifest["slides"],updatedAt:Number(data.updatedAt||Date.now()),members:Array.isArray(data.members)?data.members as SharedUser[]:[]});
           return [];
         });
         setSharedBoards(prev=>incoming.map(item=>loadedSharedIds.current.has(item.id)?(prev.find(b=>b.id===item.id)||item):item));
         try{const current=sharedBoards;const merged=incoming.map(item=>loadedSharedIds.current.has(item.id)?(current.find(b=>b.id===item.id)||item):item);localStorage.setItem(`memo-board-shared-cache:${user.uid}`,JSON.stringify(merged));}catch(e){console.warn("shared board cache skipped",e)}
       },(error)=>console.error("shared data listener failed",error));
     }catch(error){console.error("shared data load failed",error)}
   })();
   return()=>{cancelled=true;unsubscribe?.()};
 },[user.uid,user.email,user.displayName,user.photoURL]);
 useEffect(()=>{
   const persistLocal=()=>{
     try{saveStore({...store,activeBoardId:editable?board?.id??null:null});}catch{}
   };
   const onVisibility=()=>{if(document.visibilityState==="hidden")persistLocal()};
   window.addEventListener("pagehide",persistLocal);
   document.addEventListener("visibilitychange",onVisibility);
   return()=>{window.removeEventListener("pagehide",persistLocal);document.removeEventListener("visibilitychange",onVisibility)};
 },[store,board?.id,editable]);
 useEffect(()=>{
   saveStore({...store,activeBoardId:editable?board?.id??null:null});
   if(cloudState.current!=="ready" || !editable)return;
   const timer=window.setTimeout(()=>{
     setDoc(doc(db,"users",user.uid,"app","main"),{store:{...store,activeBoardId:board?.id??null},updatedAt:Date.now()}).catch(error=>console.error("Firestore save failed",error));
     const decks=new Map<string,BoardDocument[]>();
     for(const b of store.boards){const d=b.deckId||b.id;if(b.sharedWith?.length){const arr=decks.get(d)||[];arr.push(b);decks.set(d,arr)}}
     for(const [deckId,slides] of decks){
       for(const recipient of slides[0]?.sharedWith||[]){
         const root=doc(db,"users",recipient.uid,"sharedBoards",deckId);
         const manifest:SharedManifest={deckId,deckName:slides[0]?.deckName||slides[0]?.name||tr("untitledBoard"),ownerUid:user.uid,ownerEmail:user.email||"",ownerName:user.displayName||tr("user"),ownerPhotoURL:user.photoURL||"",permission:recipient.permission||"view",members:slides[0]?.sharedWith||[],slides:slides.sort((a,b)=>(a.slideOrder||1)-(b.slideOrder||1)).map(s=>({id:s.id,slideTitle:s.slideTitle,name:s.name,slideOrder:s.slideOrder,updatedAt:s.updatedAt,cardCount:s.cards.length})),updatedAt:Date.now()};
         setDoc(root,manifest,{merge:true}).catch(error=>console.error("shared manifest save failed",error));
         const batch=writeBatch(db);
         for(const slide of slides){const {sharedWith,sharedOwner,permission:oldPermission,readOnly,...cleanSlide}=slide;batch.set(doc(root,"slides",slide.id),{...cleanSlide,ownerUid:user.uid,ownerEmail:user.email||"",ownerName:user.displayName||tr("user"),ownerPhotoURL:user.photoURL||"",permission:recipient.permission||"view",sharedMembers:slides[0]?.sharedWith||[],updatedAt:Date.now()},{merge:true});}
         batch.commit().catch(error=>console.error("shared slide save failed",error));
       }
     }
   },700);
   return()=>window.clearTimeout(timer);
 },[store,board?.id,user.uid,user.email,user.displayName,user.photoURL,editable]);
 useEffect(()=>{
   if(!board?.id.startsWith("shared:") || !editable || pendingSharedView)return;
   const parts=board.id.split(":"); const deckId=parts[1]; const slideId=parts[2];
   const timer=window.setTimeout(()=>{
     const {sharedOwner,readOnly,permission,...copy}=clone(board);
     setDoc(doc(db,"users",user.uid,"sharedBoards",deckId,"slides",slideId),{...copy,ownerUid:sharedOwner?.uid||"",ownerEmail:sharedOwner?.email||"",ownerName:sharedOwner?.displayName||"",ownerPhotoURL:sharedOwner?.photoURL||"",permission:permission||"edit",updatedAt:Date.now()},{merge:true}).catch(error=>console.error("shared edit save failed",error));
   },500);
   return()=>window.clearTimeout(timer);
 },[board,editable,user.uid,pendingSharedView]);
 useEffect(()=>{
   const k=(e:KeyboardEvent)=>{const t=e.target as HTMLElement|null;if(t?.isContentEditable||["INPUT","TEXTAREA","SELECT"].includes(t?.tagName||""))return;if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==="z"){e.preventDefault();e.shiftKey?redo():undo()}};window.addEventListener("keydown",k);return()=>window.removeEventListener("keydown",k)} , [board,history,future]);
 useEffect(()=>{const f=(e:Event)=>{const d=(e as CustomEvent).detail;if(d?.id)setFocusRequest({id:d.id,nonce:d.nonce})};window.addEventListener("memo:focus",f);return()=>window.removeEventListener("memo:focus",f)},[]);
 useEffect(()=>{const hash=new URLSearchParams(location.hash.replace(/^#/,""));const bid=hash.get("board"),cid=hash.get("card");if(bid && !bid.startsWith("shared:") && allBoards.some(b=>b.id===bid)){setView(bid);if(cid)setFocusRequest({id:cid,nonce:Date.now()})}},[allBoards.length]);
 const commit=useCallback((id:string,updater:(b:BoardDocument)=>BoardDocument,historyStep=false)=>{if(id.startsWith("shared:")){setSharedBoards(prev=>{const old=prev.find(b=>b.id===id);if(!old||old.readOnly)return prev;const next={...updater(old),updatedAt:Date.now()};if(!historyStep&&!pendingHistory.current[id])pendingHistory.current[id]=clone(old);if(historyStep){const snapshot=pendingHistory.current[id]??old;if(JSON.stringify(snapshot)!==JSON.stringify(next)){setHistory(h=>[...h.slice(-29),clone(snapshot)]);setFuture([])}delete pendingHistory.current[id]}return prev.map(b=>b.id===id?next:b)});return;}setStore(s=>{const old=s.boards.find(b=>b.id===id);if(!old || old.readOnly)return s;const next={...updater(old),updatedAt:Date.now()};if(!historyStep&&!pendingHistory.current[id])pendingHistory.current[id]=clone(old);if(historyStep){const snapshot=pendingHistory.current[id]??old;if(JSON.stringify(snapshot)!==JSON.stringify(next)){setHistory(h=>[...h.slice(-29),clone(snapshot)]);setFuture([])}delete pendingHistory.current[id]}return {...s,boards:s.boards.map(b=>b.id===id?next:b)}})},[]);
 const updateCards=useCallback((cards:MemoCard[],h=false)=>{if(board&&editable)commit(board.id,b=>({...b,cards}),h)},[board,editable,commit]); const updateViewport=useCallback((v:BoardDocument["viewport"])=>{if(board&&editable)commit(board.id,b=>({...b,viewport:v}),false)},[board,editable,commit]); const updateImages=useCallback((v:BoardImage[],h=false)=>{if(board&&editable)commit(board.id,b=>({...b,boardImages:v}),h)},[board,editable,commit]); const updateShapes=useCallback((v:BoardShape[],h=false)=>{if(board&&editable)commit(board.id,b=>({...b,boardShapes:v}),h)},[board,editable,commit]); const updateLines=useCallback((v:BoardLine[],h=false)=>{if(board&&editable)commit(board.id,b=>({...b,boardLines:v}),h)},[board,editable,commit]); const updateTexts=useCallback((v:BoardText[],h=false)=>{if(board&&editable)commit(board.id,b=>({...b,boardTexts:v}),h)},[board,editable,commit]);
 const setBoardLabels=(deckId:string,labels:string[])=>{setStore(s=>({...s,boards:s.boards.map(b=>(b.deckId||b.id)===deckId?{...b,labels:[...new Set(labels)]}:b)}))};
 const shareBoardByEmail=async(deckId:string,email:string,permission:SharePermission)=>{try{ if(!canShare(premium))return {ok:false,message:tr("premiumShare")};
   const normalized=email.trim().toLowerCase();if(!normalized)return {ok:false,message:language==="en"?"Please enter an email address.":language==="ko"?"이메일 주소를 입력하세요.":language==="zh"?"请输入邮箱地址。":"メールアドレスを入力してください。"};
   const target=await getDoc(doc(db,"emailDirectory",normalized));if(!target.exists())return {ok:false,message:language==="en"?"That email address has not signed in yet.":language==="ko"?"해당 이메일 주소의 사용자가 아직 로그인하지 않았습니다.":language==="zh"?"该邮箱对应的用户尚未登录。":"そのメールアドレスのユーザーがまだログインしていません。"};
   const person=target.data() as {uid:string;email:string;displayName?:string;photoURL?:string};if(person.uid===user.uid)return {ok:false,message:language==="en"?"You cannot share with yourself.":language==="ko"?"자기 자신에게는 공유할 수 없습니다.":language==="zh"?"不能共享给自己。":"自分自身には共有できません。"};
   const shared={uid:person.uid,email:person.email,displayName:person.displayName||person.email,photoURL:person.photoURL||"",permission};
   setStore(s=>({...s,boards:s.boards.map(b=>(b.deckId||b.id)===deckId?{...b,sharedWith:[...(b.sharedWith||[]).filter(x=>x.uid!==shared.uid),shared]}:b)}));
   const slides=store.boards.filter(b=>(b.deckId||b.id)===deckId).sort((a,b)=>(a.slideOrder||1)-(b.slideOrder||1));
   if(!slides.length)return {ok:false,message:language==="en"?"There are no slides to share.":language==="ko"?"공유할 슬라이드가 없습니다.":language==="zh"?"没有可共享的幻灯片。":"共有するスライドがありません。"};
   const recipientRoot=doc(db,"users",shared.uid,"sharedBoards",deckId);
   const manifest:SharedManifest={deckId,deckName:slides[0].deckName||slides[0].name||tr("untitledBoard"),ownerUid:user.uid,ownerEmail:user.email||"",ownerName:user.displayName||tr("user"),ownerPhotoURL:user.photoURL||"",permission,members:slides[0]?.sharedWith||[],slides:slides.map(s=>({id:s.id,slideTitle:s.slideTitle,name:s.name,slideOrder:s.slideOrder,updatedAt:s.updatedAt,cardCount:s.cards.length})),updatedAt:Date.now()};
   // 一覧用manifestは軽量。巨大な画像やペイントを一覧取得時に読み込まない。
   await setDoc(recipientRoot,manifest,{merge:true});
   await setDoc(doc(db,"boardShares",deckId),{deckId,deckName:manifest.deckName,ownerUid:user.uid,ownerEmail:user.email||"",ownerName:user.displayName||tr("user"),ownerPhotoURL:user.photoURL||"",memberUids:[...new Set(slides.flatMap(s=>s.sharedWith||[]).map(x=>x.uid))],members:manifest.members||[],memberPermissions:Object.fromEntries((manifest.members||[]).map(x=>[x.uid,x.permission||"view"])),permission,slides:manifest.slides,updatedAt:Date.now()},{merge:true});
   const batch=writeBatch(db);
   for(const slide of slides){const {sharedWith,sharedOwner,permission:oldPermission,readOnly,...cleanSlide}=slide;batch.set(doc(recipientRoot,"slides",slide.id),{...cleanSlide,ownerUid:user.uid,ownerEmail:user.email||"",ownerName:user.displayName||tr("user"),ownerPhotoURL:user.photoURL||"",permission,sharedMembers:slides[0]?.sharedWith||[],updatedAt:Date.now()},{merge:true});}
   await batch.commit();
   return {ok:true,message:language==="en"?`Shared with ${shared.displayName||shared.email} (${permission==="invite"?"edit + invite":permission==="edit"?"edit":"view"}).`:language==="ko"?`${shared.displayName||shared.email}님에게 ${permission==="invite"?"편집 + 초대":permission==="edit"?"편집":"보기"} 권한으로 공유했습니다.`:language==="zh"?`已与 ${shared.displayName||shared.email} 共享（${permission==="invite"?"编辑 + 邀请":permission==="edit"?"编辑":"查看"}）。`:`${shared.displayName||shared.email} に「${permission==="invite"?"編集＋招待":permission==="edit"?"編集":"閲覧"}」権限で共有しました。`};
 }catch(error){console.error("share failed",error);return {ok:false,message:language==="en"?"Sharing failed. Check the Firebase Firestore rules.":language==="ko"?"공유에 실패했습니다. Firebase Firestore Rules를 확인하세요.":language==="zh"?"共享失败，请检查 Firebase Firestore Rules。":"共有に失敗しました。FirebaseのFirestore Rulesも確認してください。"};}};
 const changeSharePermission=async(deckId:string,uid:string,permission:SharePermission)=>{
   const slides=store.boards.filter(b=>(b.deckId||b.id)===deckId).sort((a,b)=>(a.slideOrder||1)-(b.slideOrder||1));
   const ownerUid=user.uid;
   const first=slides[0];
   if(!first)return;
   const currentMembers=first.sharedWith||[];
   const me=currentMembers.find(x=>x.uid===user.uid);
   const canManage=ownerUid===user.uid || me?.permission==="invite";
   if(uid===ownerUid || !canManage)return;
   const target=currentMembers.find(x=>x.uid===uid);
   if(!target)return;
   const next={...target,permission};
   const members=currentMembers.map(x=>x.uid===uid?next:x);
   setStore(s=>({...s,boards:s.boards.map(b=>(b.deckId||b.id)===deckId?{...b,sharedWith:members}:b)}));
   const central=doc(db,"boardShares",deckId);
   await updateDoc(central,{members,memberUids:[...new Set(members.map(x=>x.uid))],memberPermissions:Object.fromEntries(members.map(x=>[x.uid,x.permission||"view"])),updatedAt:Date.now()});
   const root=doc(db,"users",uid,"sharedBoards",deckId);
   await updateDoc(root,{permission, members, updatedAt:Date.now()}).catch(async()=>{await setDoc(root,{permission,members,updatedAt:Date.now()},{merge:true})});
   const batch=writeBatch(db);
   for(const slide of slides)batch.set(doc(root,"slides",slide.id),{permission,sharedMembers:members,updatedAt:Date.now()},{merge:true});
   await batch.commit();
 };
 const removeShare=async(deckId:string,uid:string)=>{
   const slides=store.boards.filter(b=>(b.deckId||b.id)===deckId);
   const first=slides[0]; if(!first)return;
   const current=first.sharedWith||[];
   const me=current.find(x=>x.uid===user.uid);
   const canManage=user.uid===(first.sharedOwner?.uid||user.uid)||!first.sharedOwner?.uid||me?.permission==="invite";
   if(!canManage || uid===user.uid || uid===first.sharedOwner?.uid)return;
   const members=current.filter(x=>x.uid!==uid);
   setStore(s=>({...s,boards:s.boards.map(b=>(b.deckId||b.id)===deckId?{...b,sharedWith:members}:b)}));
   await updateDoc(doc(db,"boardShares",deckId),{members,memberUids:members.map(x=>x.uid),memberPermissions:Object.fromEntries(members.map(x=>[x.uid,x.permission||"view"])),updatedAt:Date.now()}).catch(()=>{});
   await deleteDoc(doc(db,"users",uid,"sharedBoards",deckId));
 };
 const toggleBoardFavorite=(deckId:string)=>{setStore(s=>({...s,boards:s.boards.map(b=>(b.deckId||b.id)===deckId?{...b,favorite:!(b.favorite??false)}:b)}))};
 const addBoard=()=>{if(!canCreateBoard(store.boards,user.uid,premium)){window.alert(`${tr("free")}: ${FREE_MAX_BOARDS} ${tr("boards")} · Premium ¥${PREMIUM_MONTHLY_YEN}/${tr("premiumPerMonth")}`);return;} const b=createDefaultBoard();b.ownerUid=user.uid;b.createdAt=Date.now();b.name=`${tr("untitledBoard")} ${store.boards.length+1}`;b.deckName=b.name;b.slideTitle=tr("slide1");b.cards=[];setStore(s=>({...s,boards:[...s.boards,b],freeEditableBoardIds:(s.freeEditableBoardIds&&s.freeEditableBoardIds.length?s.freeEditableBoardIds:[...s.boards.filter(x=>!x.id.startsWith("shared:")&&(!x.ownerUid||x.ownerUid===user.uid)).sort((a,c)=>(a.createdAt??a.updatedAt)-(c.createdAt??c.updatedAt)).filter((x,i,a)=>a.findIndex(y=>(y.deckId||y.id)===(x.deckId||x.id))===i).slice(0,FREE_MAX_BOARDS).map(x=>x.id)]).slice(0,FREE_MAX_BOARDS)}));setView(b.id);setHistory([]);setFuture([])};
 const addSlide=(deckId:string)=>{if(!premium){window.alert(`${tr("free")}: 1 ${tr("slide")} per ${tr("board")} · Premium ¥${PREMIUM_MONTHLY_YEN}/${tr("premiumPerMonth")}`);return;} const slides=deckSlides(store.boards,deckId);const base=slides[slides.length-1];const b=base?clone(base):createDefaultBoard();b.id=makeId("board");b.ownerUid=user.uid;b.createdAt=Date.now();b.deckId=deckId;b.deckName=base?.deckName||tr("untitledBoard");b.slideOrder=(slides.at(-1)?.slideOrder||0)+1;b.slideTitle=`${tr("slide")} ${b.slideOrder}`;b.name=b.deckName;b.cards=[];b.boardImages=[];b.boardShapes=[];b.boardLines=[];b.boardTexts=[];b.boardStrokes=[];b.viewport={x:160,y:90,zoom:1};setStore(s=>({...s,boards:[...s.boards,b]}));setView(b.id);setHistory([]);setFuture([])};
 const openBoard=async(id:string,cardId?:string)=>{
   setHistory([]);setFuture([]);setTool("select");setFocusRequest(null);setSharedLoadError(null);
   if(id.startsWith("shared:")){
     const parts=id.split(":"); const deckId=parts[1]; const slideId=parts[2];
     let cached=sharedBoards.find(b=>b.id===id);
     // URL直開きでも、まず軽いプレースホルダーを表示する。Firestoreの応答を待って画面全体を止めない。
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
         const ref=doc(db,"users",user.uid,"sharedBoards",deckId,"slides",slideId);
         let snap;
         try{
           snap=await withTimeout(getDocFromCache(ref),1500);
         }catch{
           snap=await withTimeout(getDoc(ref),6000);
         }
         let data:Record<string,unknown>;
         if(snap.exists()) data=snap.data() as Record<string,unknown>;
         else {
           // 旧バージョンの共有データにも対応。ただし旧root取得も短いタイムアウトで打ち切る。
           const legacy=await withTimeout(getDoc(doc(db,"users",user.uid,"sharedBoards",deckId)),4000);
           if(!legacy.exists())throw new Error("shared slide not found");
           const root=legacy.data() as Record<string,unknown>;
           const legacySlides=Array.isArray(root.slides)?root.slides as Record<string,unknown>[]:[];
           const found=legacySlides.find(x=>String(x.id)===slideId);
           if(!found)throw new Error("shared slide not found");
           data=found;
         }
         const permission=(data.permission as SharePermission)||cached?.permission||"view";
         const loaded=toSharedBoard(data,deckId,slideId,{uid:String(data.ownerUid||cached?.sharedOwner?.uid||""),email:String(data.ownerEmail||cached?.sharedOwner?.email||""),displayName:String(data.ownerName||cached?.sharedOwner?.displayName||""),photoURL:String(data.ownerPhotoURL||cached?.sharedOwner?.photoURL||"")},permission);
         loadedSharedIds.current.add(loaded.id);
         setSharedBoards(prev=>[...prev.filter(b=>b.id!==loaded.id),loaded]);
         try{const raw=localStorage.getItem(`memo-board-shared-cache:${user.uid}`);const arr=raw?JSON.parse(raw):[];const merged=[...arr.filter((b:any)=>b?.id!==loaded.id),loaded];localStorage.setItem(`memo-board-shared-cache:${user.uid}`,JSON.stringify(merged));}catch{}
         setPendingSharedView(null);
         setSharedLoadError(null);
       }catch(error){
         console.error("shared slide load failed",error);
         setPendingSharedView(null);
         setSharedLoadError(language==="en"?"Loading the shared slide is taking longer than expected. Check Firebase Rules, sign-in status, and your network.":language==="ko"?"공유 슬라이드 로딩이 예상보다 오래 걸립니다. Firebase Rules, 로그인 상태 및 네트워크를 확인하세요.":language==="zh"?"共享幻灯片加载时间较长，请检查 Firebase Rules、登录状态和网络。":"共有スライドの取得に時間がかかっています。FirebaseのRules・ログイン状態・ネットワークを確認してください。");
       }
     };
     void loadSlide();
   }else{setPendingSharedView(null);setView(id);}
   if(cardId)setTimeout(()=>setFocusRequest({id:cardId,nonce:Date.now()}),100);
   window.history.replaceState(null,"",`#board=${encodeURIComponent(id)}${cardId?`&card=${encodeURIComponent(cardId)}`:""}`);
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
 const deleteBoard=(id:string)=>{const target=store.boards.find(b=>b.id===id);if(!target)return;const deckId=target.deckId||target.id;const slides=deckSlides(store.boards,deckId);if(slides.length<=1){if(store.boards.length<=1)return window.alert(language==="en"?"The last slide cannot be deleted.":language==="ko"?"마지막 슬라이드는 삭제할 수 없습니다.":language==="zh"?"最后一页不能删除。":"最後の1枚は削除できません。");if(!window.confirm(language==="en"?"Delete this whiteboard?":language==="ko"?"이 화이트보드를 삭제할까요?":language==="zh"?"要删除此白板吗？":"このホワイトボードを削除しますか？"))return;setStore(s=>({...s,boards:s.boards.filter(b=>(b.deckId||b.id)!==deckId)}));setView(HOME)}else{setStore(s=>({...s,boards:s.boards.filter(b=>b.id!==id)}));setView(slides.find(s=>s.id!==id)?.id||HOME)}};
 const addCard=()=>{if(!board)return;const n=board.cards.length;const c=createCard(90+n*34,70+n*34,{title:`${tr("newMemo")} ${n+1}`,zIndex:Math.max(0,...board.cards.map(x=>x.zIndex))+1});updateCards([...board.cards,c],true)};
 const undo=()=>{if(!board||!history.length)return;const prev=clone(history.at(-1)!);const currentViewport=clone(board.viewport);prev.viewport=currentViewport;setHistory(h=>h.slice(0,-1));setFuture(f=>[...f.slice(-29),clone(board)]);setStore(s=>({...s,boards:s.boards.map(b=>b.id===board.id?prev:b)}))}; const redo=()=>{if(!board||!future.length)return;const next=clone(future.at(-1)!);const currentViewport=clone(board.viewport);next.viewport=currentViewport;setFuture(f=>f.slice(0,-1));setHistory(h=>[...h.slice(-29),clone(board)]);setStore(s=>({...s,boards:s.boards.map(b=>b.id===board.id?next:b)}))};
 const addBoardImage=async(e:React.ChangeEvent<HTMLInputElement>)=>{const f=e.target.files?.[0];e.target.value="";if(!f?.type.startsWith("image/")||!board)return;const src=await fileToDataUrl(f);const size=await readImageSize(src);updateImages([...board.boardImages,{id:makeId("image"),src,x:80-board.viewport.x/board.viewport.zoom,y:80-board.viewport.y/board.viewport.zoom,width:size.width,height:size.height}],true)};
 const toggleFavorite=(id:string)=>{if(board)updateCards(board.cards.map(c=>c.id===id?{...c,favorite:!c.favorite}:c),true)};
 const createFromSearch=(hits:SearchHit[],mode:"cards"|"slides")=>{if(!canCreateBoard(store.boards,user.uid,premium)){window.alert(`${tr("free")}: ${FREE_MAX_BOARDS} ${tr("boards")}`);return;} if(mode==="slides"&&!premium){window.alert(tr("premiumShare"));return;} hits=hits.filter(h=>h.cardId);if(!hits.length)return;const deckId=makeId("deck"),deckName=`検索結果 ${new Date().toLocaleString("ja-JP")}`;if(mode==="cards"){const b=createDefaultBoard();b.id=makeId("board");b.ownerUid=user.uid;b.createdAt=Date.now();b.deckId=deckId;b.deckName=deckName;b.name=deckName;b.slideTitle=tr("slide1");b.slideOrder=1;b.cards=hits.map((h,i)=>{const c=clone(h.board.cards.find(c=>c.id===h.cardId)!);c.id=makeId("card");c.x=70+(i%3)*400;c.y=70+Math.floor(i/3)*270;c.title=`${h.board.deckName||h.board.name} - ${h.board.slideTitle||tr("slide1")} - ${c.title}`;c.zIndex=i+1;return c});setStore(s=>({...s,boards:[...s.boards,b]}));setView(b.id)}else{const ids=[...new Set(hits.map(h=>h.board.id))];const newSlides=ids.map((oldId,i)=>{const old=clone(store.boards.find(b=>b.id===oldId)!);old.id=makeId("board");old.ownerUid=user.uid;old.createdAt=Date.now();old.deckId=deckId;old.deckName=deckName;old.name=deckName;old.slideOrder=i+1;old.slideTitle=hits.find(h=>h.board.id===oldId)?.board.slideTitle||`${tr("slide")} ${i+1}`;return old});setStore(s=>({...s,boards:[...s.boards,...newSlides]}));setView(newSlides[0].id)}setHistory([]);setFuture([])};
 if(!board && isRequestedSharedView){return <div className="app-loading-screen"><div className="app-loading-card"><div className="app-loading-spinner"/><strong>{language==="en"?"Preparing shared slide…":language==="ko"?"공유 슬라이드를 준비하는 중…":language==="zh"?"正在准备共享幻灯片…":"共有スライドを準備しています…"}</strong><span>{language==="en"?"If it takes more than a few seconds, try again below.":language==="ko"?"몇 초 이상 걸리면 아래에서 다시 시도하세요.":language==="zh"?"如果超过几秒，请点击下面的重试。":"数秒以上かかる場合は下の再試行を押してください。"}</span><button className="primary-button" onClick={()=>{const h=new URLSearchParams(location.hash.replace(/^#/,""));const bid=h.get("board");if(bid)void openBoard(bid,h.get("card")||undefined)}}>{language==="en"?"Retry":language==="ko"?"다시 시도":language==="zh"?"重试":"再試行"}</button></div></div>}
 if(!board)return <Home boards={allBoards} currentUser={user} premium={premium} planProfile={planProfile} planLoading={planLoading} onOpen={openBoard} onCreate={addBoard} onCreateSlide={addSlide} onRename={renameBoard} onRenameDeck={renameDeck} onDelete={deleteBoard} onCreateFromSearch={createFromSearch} onSetLabels={setBoardLabels} onToggleBoardFavorite={toggleBoardFavorite} onShare={shareBoardByEmail} onRemoveShare={removeShare} onGrantPremium={async(email,days)=>{if(!isPermanentAdmin(user.email))return {ok:false,message:language==="en"?"Admin permission required.":language==="ko"?"관리자 권한이 필요합니다.":language==="zh"?"需要管理员权限。":"管理者権限がありません。"};const normalized=email.trim().toLowerCase();if(!normalized)return {ok:false,message:language==="en"?"Please enter an email address.":language==="ko"?"이메일 주소를 입력하세요.":language==="zh"?"请输入邮箱地址。":"メールアドレスを入力してください。"};let uid="";let targetEmail=normalized;try{const byEmail=await getDoc(doc(db,"emailDirectory",normalized));if(byEmail.exists())uid=String(byEmail.data().uid||"");}catch(err){console.warn("emailDirectory lookup failed",err)}if(!uid){try{const q=query(collection(db,"userDirectory"),where("email","==",normalized));const snap=await getDocs(q);const first=snap.docs[0];if(first)uid=String(first.data().uid||first.id)}catch(err){console.warn("userDirectory lookup failed",err)}}if(!uid)return {ok:false,message:language==="en"?"User not found. The target account must sign in once first.":language==="ko"?"사용자를 찾을 수 없습니다. 대상 계정으로 한 번 로그인해야 합니다.":language==="zh"?"找不到该用户，请先使用目标账号登录一次。":"そのメールアドレスのユーザーが見つかりません。対象アカウントで一度ログインしてください。"};const until=days===0?null:Date.now()+days*24*60*60*1000;await setDoc(doc(db,"users",uid),{plan:"premium",premiumUntil:until,grantedBy:user.email||"",updatedAt:Date.now()},{merge:true});return {ok:true,message:language==="en"?`Premium granted to ${targetEmail}.`:language==="ko"?`${targetEmail}에 프리미엄 권한을 부여했습니다.`:language==="zh"?`已向 ${targetEmail} 授予 Premium 权限。`:`${targetEmail} にプレミアム権限を付与しました。`};}} onSignOut={async()=>{const {firebaseSignOut}=await import("./components/AuthGate");await firebaseSignOut();}} theme={theme} onToggleTheme={()=>setTheme(t=>t==="dark"?"light":"dark")} language={language} onLanguageChange={setLanguage} homeBackground={homeBackground} onHomeBackgroundChange={setHomeBackground}/>;
 const slides=deckSlides(allBoards,board.deckId||board.id);
 return <div className={`app-shell ${board.readOnly?"is-readonly":""}`}><Toolbar boardName={board.slideTitle||board.name} deckName={board.deckName||board.name} zoom={board.viewport.zoom} showGrid={board.showGrid} canUndo={history.length>0} canRedo={future.length>0} tool={tool} lineColor={lineColor} lineWidth={lineWidth} onBack={()=>{setView(HOME);setTool("select");window.history.replaceState(null,"",location.pathname)}} onRename={()=>renameBoard(board.id)} onRenameDeck={()=>renameDeck(board.deckId||board.id)} onAdd={addCard} onAddSlide={()=>addSlide(board.deckId||board.id)} onAddImage={()=>imageFileRef.current?.click()} onToggleGrid={()=>commit(board.id,b=>({...b,showGrid:!b.showGrid}),true)} onZoomOut={()=>updateViewport({...board.viewport,zoom:Math.max(.35,board.viewport.zoom*.9)})} onZoomIn={()=>updateViewport({...board.viewport,zoom:Math.min(4,board.viewport.zoom*1.1)})} onResetView={()=>updateViewport({x:160,y:90,zoom:1})} onUndo={undo} onRedo={redo} onTool={setTool} onLineColor={setLineColor} onLineWidth={setLineWidth} onShape={(s:ShapeKind)=>{setTool("shape");window.dispatchEvent(new CustomEvent("memo:shape",{detail:s}))}} onSettings={()=>setSettingsOpen(true)} theme={theme} language={language} onToggleTheme={()=>setTheme(t=>t==="dark"?"light":"dark")} readOnly={!!board.readOnly} user={user} owner={board.sharedOwner||{uid:user.uid,email:user.email||"",displayName:user.displayName||tr("user"),photoURL:user.photoURL||""}} sharedMembers={board.sharedMembers||board.sharedWith||[]} onChangeSharePermission={async(uid,p)=>{await changeSharePermission(board.deckId||board.id,uid,p)}} onRemoveShare={async(uid)=>{await removeShare(board.deckId||board.id,uid)}}/><input ref={imageFileRef} hidden type="file" accept="image/*" onChange={addBoardImage}/><div className={`board-host board-bg-${board.backgroundPreset||"plain"}`} style={{["--board-color" as any]:(theme==="dark" ? (board.backgroundColor&&board.backgroundColor!=="#eef1f5" ? board.backgroundColor : "#111827") : (board.backgroundColor||"#eef1f5"))}} data-theme={theme}><Board cards={board.cards} boardStrokes={board.boardStrokes} boardImages={board.boardImages} boardShapes={board.boardShapes??[]} boardLines={board.boardLines??[]} boardTexts={board.boardTexts??[]} viewport={board.viewport} showGrid={board.showGrid} tool={tool} lineColor={lineColor} lineWidth={lineWidth} onViewportChange={updateViewport} onCardsChange={updateCards} onBoardStrokesChange={(s,h=false)=>commit(board.id,b=>({...b,boardStrokes:s}),h)} onBoardImagesChange={updateImages} onBoardShapesChange={updateShapes} onBoardLinesChange={updateLines} onBoardTextsChange={updateTexts} onToggleFavorite={toggleFavorite} onFocusRequest={focusRequest} shortcuts={shortcuts} language={language} slides={slides} currentSlideId={board.id} onOpenSlide={openBoard} onRenameSlide={renameBoard} readOnly={!!board.readOnly} autoInvert={autoInvert} theme={theme}/></div>{sharedLoadError&&board.readOnly&&<div className="shared-load-warning"><span>{sharedLoadError}</span><button onClick={()=>{setSharedLoadError(null);void openBoard(board.id)}}>{tr("reload")}</button></div>}{settingsOpen&&<Settings shortcuts={shortcuts} backgroundColor={board.backgroundColor||"#eef1f5"} backgroundPreset={board.backgroundPreset||"plain"} theme={theme} autoInvert={autoInvert} language={language} onLanguageChange={setLanguage} homeBackground={homeBackground} onHomeBackgroundChange={setHomeBackground} onThemeChange={setTheme} onAutoInvert={setAutoInvert} onBackgroundPresetChange={v=>commit(board.id,b=>({...b,backgroundPreset:v}),true)} onClose={()=>setSettingsOpen(false)} onSave={s=>{setShortcuts(s);saveShortcuts(s)}} onBackgroundChange={c=>commit(board.id,b=>({...b,backgroundColor:c}),true)}/>} </div>;
}

export default function App(){
 return <AuthGate>{user=><AppInner user={user}/>}</AuthGate>;
}
