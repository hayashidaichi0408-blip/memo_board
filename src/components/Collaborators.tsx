import { useState } from "react";
import type { SharePermission, SharedUser } from "../types";

type Props={
  currentUser:{uid:string;displayName?:string|null;email?:string|null;photoURL?:string|null};
  owner:SharedUser;
  members:SharedUser[];
  onChangePermission:(uid:string,p:SharePermission)=>Promise<void>;
  onRemove:(uid:string)=>Promise<void>;
};
const label=(p?:SharePermission)=>p==="invite"?"編集＋招待":p==="edit"?"編集":"閲覧";
function Avatar({u,size=30}:{u:SharedUser|Props["currentUser"];size?:number}){const name=u.displayName||u.email||"U";return <span className="collab-avatar" style={{width:size,height:size}}>{u.photoURL?<img src={u.photoURL} alt=""/>:name.slice(0,1).toUpperCase()}</span>}
export function Collaborators({currentUser,owner,members,onChangePermission,onRemove}:Props){
 const [open,setOpen]=useState(false); const all=[owner,...members.filter(m=>m.uid!==owner.uid&&m.uid!==currentUser.uid),currentUser as SharedUser];
 const unique=Array.from(new Map(all.map(u=>[u.uid,u])).values());
 return <div className="collab-wrap">
   <button className="collab-stack" title="共有メンバー" onClick={()=>setOpen(v=>!v)}>{unique.slice(0,5).map((u,i)=><span key={u.uid} style={{marginLeft:i? -8:0,zIndex:10-i}}><Avatar u={u}/></span>)}{unique.length>5&&<span className="collab-more">+{unique.length-5}</span>}</button>
   {open&&<div className="collab-pop" onPointerDown={e=>e.stopPropagation()}>
     <div className="collab-head"><strong>共有メンバー</strong><button onClick={()=>setOpen(false)}>×</button></div>
     <div className="collab-list">{unique.map(u=>{const isOwner=u.uid===owner.uid; const isMe=u.uid===currentUser.uid; const member=members.find(m=>m.uid===u.uid); const perm=isOwner?undefined:member?.permission; return <div className="collab-row" key={u.uid}><Avatar u={u}/><div className="collab-info"><strong>{u.displayName||u.email||"ユーザー"}{isMe&&<small>あなた</small>}</strong><span>{u.email||""}</span></div>{isOwner?<span className="owner-badge">オーナー</span>:<select value={perm||"view"} disabled={isMe&&currentUser.uid!==owner.uid} onChange={e=>void onChangePermission(u.uid,e.target.value as SharePermission)}><option value="view">閲覧</option><option value="edit">編集</option><option value="invite">編集＋招待</option></select>}{!isOwner&&!isMe&&<button className="collab-remove" title="共有解除" onClick={()=>void onRemove(u.uid)}>×</button>}</div>})}</div>
   </div>}
 </div>
}
