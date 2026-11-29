import type { AppStore, BoardDocument, BoardImage, BoardShape, ChildMemo, MemoCard, Point, Stroke } from "./types";
import { CARD_DEFAULT_COLLAPSED_HEIGHT, CARD_DEFAULT_HEIGHT, CARD_DEFAULT_WIDTH, CARD_MIN_HEIGHT, CARD_MIN_WIDTH } from "./types";
export const STORAGE_KEY = "memo-board-v5-store";
export const SHORTCUT_KEY = "memo-board-shortcuts-v1";
export const THEME_KEY = "vorthink-theme-v1";
export const HOME_BG_KEY = "vorthink-home-bg-v1";
export const AUTO_INVERT_KEY = "vorthink-auto-invert-bw-v1";
export function makeId(prefix="id") { return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2,9)}`; }
export function createChild(overrides: Partial<ChildMemo> = {}): ChildMemo { return { id: makeId("child"), title:"小メモ", content:"", expanded:false, images:[], strokes:[], lineHeight:1.35, ...overrides }; }
export function createCard(x=0,y=0,overrides:Partial<MemoCard>={}):MemoCard { return { id:makeId("card"), x,y,width:CARD_DEFAULT_WIDTH,height:CARD_DEFAULT_HEIGHT,collapsedHeight:CARD_DEFAULT_COLLAPSED_HEIGHT,title:"新しいメモ",content:"",collapsed:false,color:"white",zIndex:1,favorite:false,children:[],images:[],strokes:[],lineHeight:1.2,...overrides }; }
export function createDefaultBoard():BoardDocument { const id=makeId("board"), deckId=makeId("deck"); return { id,name:"最初のホワイトボード",deckId,deckName:"最初のホワイトボード",slideTitle:"スライド1",slideOrder:1,createdAt:Date.now(),cards:[createCard(80,70,{title:"最初のアイデア",content:"",width:430,height:330}),createCard(620,430,{title:"次のメモ",content:"<p>カードは自由な場所に置けます。</p>",width:340,height:230})],boardStrokes:[],boardImages:[],viewport:{x:160,y:90,zoom:1},showGrid:true,boardShapes:[],boardLines:[],boardTexts:[],backgroundColor:"#eef1f5",backgroundPreset:"plain",updatedAt:Date.now(),labels:[],sharedWith:[]}; }
export function defaultStore():AppStore { const b=createDefaultBoard(); return {activeBoardId:null,boards:[b]}; }
function migrateBoard(b: any): BoardDocument { const deckId=typeof b.deckId==="string"?b.deckId:(typeof b.id==="string"?`deck-${b.id}`:makeId("deck")); const deckName=typeof b.deckName==="string"?b.deckName:(typeof b.name==="string"?b.name:"無題のホワイトボード"); const slideTitle=typeof b.slideTitle==="string"?b.slideTitle:"スライド1"; return {...b, createdAt:typeof b.createdAt==="number"?b.createdAt:(typeof b.updatedAt==="number"?b.updatedAt:Date.now()), ownerUid:typeof b.ownerUid==="string"?b.ownerUid:undefined, labels:Array.isArray(b.labels)?b.labels.filter((x:any)=>typeof x==="string"):[], sharedWith:Array.isArray(b.sharedWith)?b.sharedWith.filter((x:any)=>x&&typeof x.uid==="string"&&typeof x.email==="string"):[], deckId,deckName,slideTitle,slideOrder:typeof b.slideOrder==="number"?b.slideOrder:1, boardImages:Array.isArray(b.boardImages)?b.boardImages:[], boardShapes:Array.isArray(b.boardShapes)?b.boardShapes:[], boardLines:Array.isArray(b.boardLines)?b.boardLines:[], boardTexts:Array.isArray(b.boardTexts)?b.boardTexts:[], backgroundColor:typeof b.backgroundColor==="string"?b.backgroundColor:"#eef1f5", backgroundPreset:(b.backgroundPreset==="aurora"||b.backgroundPreset==="dots"||b.backgroundPreset==="plain")?b.backgroundPreset:"plain", cards:(b.cards||[]).map((c:any)=>({...c,content:(c.content==="<p>ここに詳しい説明を書いてください。</p>"||c.content==="ここに詳しい説明を書いてください。")?"":c.content,lineHeight:typeof c.lineHeight==="number"?c.lineHeight:1.2,images:Array.isArray(c.images)?c.images:[],strokes:Array.isArray(c.strokes)?c.strokes:[],children:(c.children||[]).map((ch:any)=>({...ch,lineHeight:typeof ch.lineHeight==="number"?ch.lineHeight:1.35,images:Array.isArray(ch.images)?ch.images:[],strokes:Array.isArray(ch.strokes)?ch.strokes:[]}))}))}; }
export function loadStore():AppStore { try { const raw=localStorage.getItem(STORAGE_KEY) || localStorage.getItem("memo-board-v4-store"); if(!raw)return defaultStore(); const p=JSON.parse(raw); if(!p?.boards?.length)return defaultStore(); return {...p,boards:p.boards.map(migrateBoard)}; } catch { return defaultStore(); } }
export function saveStore(store:AppStore){ try{localStorage.setItem(STORAGE_KEY,JSON.stringify(store));}catch{ /* browser storage can fill with photos */ } }
export function loadShortcuts(){ const defaults={select:"a",move:"v",paint:"p",eraser:"e",shape:"s",shapeText:"g",line:"l",arrow:"r",text:"t",zoom:"z",settings:","}; try{const raw=localStorage.getItem(SHORTCUT_KEY);return raw?{...defaults,...JSON.parse(raw)}:defaults}catch{return defaults;} }
export function saveShortcuts(value:ReturnType<typeof loadShortcuts>){try{localStorage.setItem(SHORTCUT_KEY,JSON.stringify(value));}catch{}}
export function loadTheme():"light"|"dark"{try{return localStorage.getItem(THEME_KEY)==="dark"?"dark":"light"}catch{return "light"}}
export function saveTheme(value:"light"|"dark"){try{localStorage.setItem(THEME_KEY,value)}catch{}}
export function loadHomeBackground():"aurora"|"dots"|"plain"{try{const v=localStorage.getItem(HOME_BG_KEY);return v==="aurora"||v==="dots"||v==="plain"?v:"plain"}catch{return "plain"}}
export function saveHomeBackground(value:"aurora"|"dots"|"plain"){try{localStorage.setItem(HOME_BG_KEY,value)}catch{}}
export function loadAutoInvert():boolean{try{const v=localStorage.getItem(AUTO_INVERT_KEY);return v===null?true:v!=="false"}catch{return true}}
export function saveAutoInvert(value:boolean){try{localStorage.setItem(AUTO_INVERT_KEY,String(value))}catch{}}
export function cardHeight(card:MemoCard){return card.collapsed?card.collapsedHeight:Math.max(card.height,CARD_MIN_HEIGHT);}
export function childHeight(child:ChildMemo){return child.expanded?150:48;}
export function normalizeCard(card:MemoCard){return {...card,width:Math.max(CARD_MIN_WIDTH,card.width),height:Math.max(CARD_MIN_HEIGHT,card.height)};}

export function shiftObjectsForCardResize<T extends {x:number;y:number;width:number;height:number}>(items:T[], target:MemoCard, oldWidth:number, newWidth:number, oldHeight:number, newHeight:number){
 const dx=newWidth-oldWidth, dy=newHeight-oldHeight;
 if(!dx && !dy)return items;
 const oldRight=target.x+oldWidth, oldBottom=target.y+oldHeight;
 return items.map(item=>{
   let x=item.x,y=item.y;
   const overlapsY=item.y < target.y+oldHeight && item.y+item.height > target.y;
   const overlapsX=item.x < target.x+oldWidth && item.x+item.width > target.x;
   if(dx && overlapsY && item.x>=oldRight-2)x+=dx;
   if(dy && overlapsX && item.y>=oldBottom-2)y+=dy;
   return {...item,x,y};
 });
}
export function resizeCardsAndObjects(cards:MemoCard[], images:BoardImage[], shapes:BoardShape[], targetId:string, newWidth:number,newHeight:number){
 const target=cards.find(c=>c.id===targetId); if(!target)return {cards,images,shapes};
 const width=Math.max(CARD_MIN_WIDTH,newWidth), height=Math.max(CARD_MIN_HEIGHT,newHeight);
 const nextCard={...target,width,height};
 const nextCards=cards.map(c=>c.id===targetId?nextCard:c);
 return {cards:nextCards,images:shiftObjectsForCardResize(images,target,target.width,width,target.height,height),shapes:shiftObjectsForCardResize(shapes,target,target.width,width,target.height,height)};
}
export function sortFavoriteCards(cards:MemoCard[]){return [...cards].sort((a,b)=>Number(b.favorite)-Number(a.favorite)||a.y-b.y);}
export function fileToDataUrl(file:File):Promise<string>{return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsDataURL(file);});}
export function readImageSize(src:string):Promise<{width:number;height:number}>{return new Promise(resolve=>{const img=new Image();img.onload=()=>{const max=360;const scale=Math.min(1,max/(img.naturalWidth||max));resolve({width:(img.naturalWidth||max)*scale,height:(img.naturalHeight||260)*scale});};img.onerror=()=>resolve({width:280,height:190});img.src=src;});}
export function pointNearStroke(p:Point, stroke:Stroke, radius:number){for(const q of stroke.points){if(Math.hypot(p.x-q.x,p.y-q.y)<=radius)return true;}return false;}

/** Colour the user picked (what they want to SEE) -> colour to store. black<->white swapping is its own inverse, so
 *  in dark mode a picked white is stored as the dark default and shown white again by displayBlackWhite. */
export function toStoredColor(picked:string,theme:"light"|"dark",enabled:boolean):string{ return displayBlackWhite(picked,theme,enabled); }
export function displayBlackWhite(color:string,theme:"light"|"dark",enabled:boolean):string{
 if(!enabled || theme!=="dark") return color;
 const v=color.trim().toLowerCase().replace(/\s+/g,"");
 if(v==="#20252d"||v==="#000"||v==="#000000"||v==="rgb(32,37,45)") return "#ffffff";
 if(v==="#fff"||v==="#ffffff"||v==="#fffefe"||v==="#fefefe") return "#20252d";
 return color;
}


export function detectLanguage(): "ja"|"en"|"ko"|"zh" {
 const langs = typeof navigator !== "undefined" ? navigator.languages?.length ? navigator.languages : [navigator.language] : [];
 for (const raw of langs) { const l=(raw||"").toLowerCase(); if(l.startsWith("ja")) return "ja"; if(l.startsWith("ko")) return "ko"; if(l.startsWith("zh")) return "zh"; if(l.startsWith("en")) return "en"; }
 return "en";
}
export function loadLanguage(): "ja"|"en"|"ko"|"zh" {
 try { const v=localStorage.getItem("vorthink-language"); if(v==="ja"||v==="en"||v==="ko"||v==="zh") return v; } catch {}
 return detectLanguage();
}
export function saveLanguage(v:"ja"|"en"|"ko"|"zh"){try{localStorage.setItem("vorthink-language",v)}catch{}}

/* ------------------------------------------------------------------ *
 * HTML sanitizer for rich-text card content.
 * Card bodies are stored as HTML and are shown to other people (shared
 * boards / public links). Rendering them unsanitized would allow stored
 * XSS, so every place that writes stored HTML back into the DOM goes
 * through this allow-list sanitizer. Formatting made by the editor
 * (bold / colour / highlight / lists / tables / images) is preserved.
 * ------------------------------------------------------------------ */
const SAFE_TAGS = new Set(["a","b","strong","i","em","u","s","strike","del","ins","mark","sub","sup","span","font","p","div","br","hr","ul","ol","li","blockquote","pre","code","h1","h2","h3","h4","h5","h6","table","thead","tbody","tfoot","tr","td","th","colgroup","col","caption","img"]);
const DROP_TAGS = new Set(["script","style","iframe","object","embed","link","meta","base","form","input","button","select","textarea","svg","math","template","noscript","audio","video","source","frame","frameset","applet","title","head"]);
const SAFE_STYLE_PROPS = new Set(["color","background","background-color","font","font-size","font-weight","font-style","font-family","text-decoration","text-decoration-line","text-align","line-height","width","height","max-width","min-width","max-height","min-height","margin","margin-top","margin-right","margin-bottom","margin-left","padding","padding-top","padding-right","padding-bottom","padding-left","border","border-top","border-right","border-bottom","border-left","border-color","border-style","border-width","border-collapse","border-radius","table-layout","vertical-align","display","white-space","list-style-type","word-break","overflow-wrap"]);
const UNSAFE_STYLE_VALUE = /url\s*\(|expression|javascript:|@import|behavior|binding|[<>\\]/i;
const SAFE_DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp|bmp|avif);base64,[a-z0-9+/=\s]+$/i;

function cleanStyle(value: string): string {
  const out: string[] = [];
  for (const decl of value.split(";")) {
    const i = decl.indexOf(":");
    if (i < 1) continue;
    const prop = decl.slice(0, i).trim().toLowerCase();
    const val = decl.slice(i + 1).trim();
    if (!SAFE_STYLE_PROPS.has(prop) || !val || val.length > 200 || UNSAFE_STYLE_VALUE.test(val)) continue;
    out.push(`${prop}: ${val}`);
  }
  return out.join("; ");
}

function cleanAttributes(el: Element, tag: string) {
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    const value = attr.value;
    let keep = false;
    if (name === "style") {
      const cleaned = cleanStyle(value);
      if (cleaned) { el.setAttribute("style", cleaned); keep = true; }
    } else if (tag === "img" && name === "src") {
      keep = SAFE_DATA_IMAGE.test(value.trim()) || /^https:\/\//i.test(value.trim());
    } else if (tag === "img" && (name === "alt" || name === "width" || name === "height")) {
      keep = name === "alt" || /^\d{1,5}$/.test(value);
    } else if (tag === "a" && name === "href") {
      keep = /^(https?:|mailto:)/i.test(value.trim());
    } else if ((tag === "td" || tag === "th") && (name === "colspan" || name === "rowspan")) {
      keep = /^\d{1,3}$/.test(value);
    } else if (tag === "font" && (name === "color" || name === "size")) {
      keep = /^[#a-z0-9(),.% -]{1,40}$/i.test(value);
    } else if (tag === "ol" && name === "start") {
      keep = /^\d{1,5}$/.test(value);
    }
    if (!keep && el.hasAttribute(attr.name)) el.removeAttribute(attr.name);
  }
  if (tag === "a") { el.setAttribute("rel", "noopener noreferrer"); el.setAttribute("target", "_blank"); }
}

function cleanChildren(parent: Node) {
  for (const child of Array.from(parent.childNodes)) {
    if (child.nodeType === 3) continue; // text
    if (child.nodeType !== 1) { parent.removeChild(child); continue; } // comments, PIs, etc.
    const el = child as Element;
    const tag = el.tagName.toLowerCase();
    if (DROP_TAGS.has(tag)) { parent.removeChild(el); continue; }
    if (!SAFE_TAGS.has(tag)) {
      // Unknown wrapper: keep its (cleaned) contents, drop the element itself.
      cleanChildren(el);
      while (el.firstChild) parent.insertBefore(el.firstChild, el);
      parent.removeChild(el);
      continue;
    }
    cleanAttributes(el, tag);
    cleanChildren(el);
  }
}

export function sanitizeHtml(input: unknown): string {
  if (typeof input !== "string" || !input) return "";
  if (typeof DOMParser === "undefined") return input.replace(/[<>&]/g, (c) => (c === "<" ? "&lt;" : c === ">" ? "&gt;" : "&amp;"));
  // DOMParser creates an inert document: no scripts run and no images are fetched while parsing.
  const doc = new DOMParser().parseFromString(input, "text/html");
  cleanChildren(doc.body);
  return doc.body.innerHTML;
}

/** Plain text of stored HTML, computed without ever inserting it into the live DOM. */
export function htmlToText(input: unknown): string {
  if (typeof input !== "string" || !input) return "";
  if (typeof DOMParser === "undefined") return input.replace(/<[^>]+>/g, " ");
  return (new DOMParser().parseFromString(input, "text/html").body.textContent || "").trim();
}
