import { useState } from "react";
import type { ShortcutMap, ToolName } from "../types";
const labels: Record<keyof ShortcutMap,string> = {select:"選択",move:"移動",paint:"ペイント",eraser:"消しゴム",shape:"図形",line:"直線",arrow:"矢印",text:"テキスト",settings:"設定"};
export function Settings({shortcuts,backgroundColor,onClose,onSave,onBackgroundChange}:{shortcuts:ShortcutMap;backgroundColor:string;onClose:()=>void;onSave:(s:ShortcutMap)=>void;onBackgroundChange:(c:string)=>void}){
 const [draft,setDraft]=useState<ShortcutMap>({...shortcuts});const [bg,setBg]=useState(backgroundColor);const [capturing,setCapturing]=useState<keyof ShortcutMap|null>(null);
 const setKey=(name:keyof ShortcutMap,e:React.KeyboardEvent)=>{e.preventDefault();e.stopPropagation();let key=e.key.toLowerCase();if(key===" ")key="space";setDraft(d=>({...d,[name]:key}));setCapturing(null)};
 return <div className="modal-backdrop" onPointerDown={onClose}><section className="settings-panel" onPointerDown={e=>e.stopPropagation()}><div className="settings-header"><div><h2>設定</h2><p>ショートカットとホワイトボードの見た目を変更できます。</p></div><button onClick={onClose}>×</button></div>
  <div className="settings-section"><h3>ホワイトボード</h3><div className="background-setting"><span>背景色</span><label><input type="color" value={bg} onChange={e=>setBg(e.target.value)}/><code>{bg}</code></label></div></div>
  <div className="settings-section"><h3>ショートカット</h3><div className="settings-list">{(Object.keys(labels) as (keyof ShortcutMap)[]).map(name=><div className="shortcut-row" key={name}><span>{labels[name]}</span><button className={capturing===name?"shortcut-key capturing":"shortcut-key"} onClick={()=>setCapturing(name)} onKeyDown={e=>setKey(name,e)}>{capturing===name?"キーを押してください":draft[name].toUpperCase()}</button></div>)}</div></div>
  <div className="settings-footer"><button className="secondary-button" onClick={()=>{setDraft({select:"a",move:"v",paint:"p",eraser:"e",shape:"s",line:"l",arrow:"r",text:"t",settings:","});setBg("#eef1f5")}}>初期設定に戻す</button><span/><button className="secondary-button" onClick={onClose}>キャンセル</button><button className="primary-button" onClick={()=>{onSave(draft);onBackgroundChange(bg);onClose()}}>保存</button></div>
 </section></div>
}
