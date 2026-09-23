import { useState } from "react";
import type { SharePermission, SharedUser, Language } from "../types";
import { t } from "../i18n";

type Props={currentUser:{uid:string;displayName?:string|null;email?:string|null;photoURL?:string|null};owner:SharedUser;members:SharedUser[];onChangePermission:(uid:string,p:SharePermission)=>Promise<void>;onRemove:(uid:string)=>Promise<void>;language:Language};
const label=(p:SharePermission|undefined,lang:Language)=>p==="invite"?t(lang,"permissionInvite"):p==="edit"?t(lang,"permissionEdit"):t(lang,"permissionView");
function Avatar({u,size=30}:{u:SharedUser|Props["currentUser"];size?:number}){const name=u.displayName||u.email||"U";return <span className="collab-avatar" style={{width:size,height:size}}>{u.photoURL?<img src={u.photoURL} alt=""/>:name.slice(0,1).toUpperCase()}</span>}
export function Collaborators({currentUser,owner,members,onChangePermission,onRemove,language}:Props){
 const tr=(k:Parameters<typeof t>[1])=>t(language,k); const [open,setOpen]=useState(false); const all=[owner,...members.filter(m=>m.uid!==owner.uid&&m.uid!==currentUser.uid),currentUser as SharedUser]; const unique=Array.from(new Map(all.map(u=>[u.uid,u])).values());
 return <div className="collab-wrap">
   <button className="collab-stack" title={tr("collaboratorMembers")} onClick={()=>setOpen(v=>!v)}>{unique.slice(0,5).map((u,i)=><span key={u.uid} style={{marginLeft:i? -8:0,zIndex:10-i}}><Avatar u={u}/></span>)}{unique.length>5&&<span className="collab-more">+{unique.length-5}</span>}</button>
   {open&&<div className="collab-pop" onPointerDown={e=>e.stopPropagation()}>
     <div className="collab-head"><strong>{tr("collaboratorMembers")}</strong><button onClick={()=>setOpen(false)}>{tr("close")}</button></div>
     <div className="collab-list">{unique.map(u=>{const isOwner=u.uid===owner.uid; const isMe=u.uid===currentUser.uid; const member=members.find(m=>m.uid===u.uid); const perm=isOwner?undefined:member?.permission; return <div className="collab-row" key={u.uid}><Avatar u={u}/><div className="collab-info"><strong>{u.displayName||u.email||tr("user")}{isMe&&<small>{tr("you")}</small>}</strong><span>{u.email||""}</span></div>{isOwner?<span className="owner-badge">{tr("owner")}</span>:<select value={perm||"view"} disabled={isMe&&currentUser.uid!==owner.uid} onChange={e=>void onChangePermission(u.uid,e.target.value as SharePermission)}><option value="view">{tr("permissionView")}</option><option value="edit">{tr("permissionEdit")}</option><option value="invite">{tr("permissionInvite")}</option></select>}{!isOwner&&!isMe&&<button className="collab-remove" title={tr("shareCancel")} onClick={()=>void onRemove(u.uid)}>×</button>}</div>})}</div>
   </div>}
 </div>
}
