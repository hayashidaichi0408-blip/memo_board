import { useEffect, useState } from "react";
import type { MemoCard } from "../types";
import { createCard, getCardHeight } from "../utils";
import { CardEditor } from "./CardEditor";
import { PaintDialog } from "./PaintDialog";

type Props = {
  card: MemoCard;
  selected: boolean;
  zoom: number;
  onSelect: (id: string) => void;
  onChange: (id: string, patch: Partial<MemoCard>) => void;
  onToggle: (id: string) => void;
  onDelete: (id: string) => void;
  onDuplicate: (id: string) => void;
  onAddChild: (id: string) => void;
  onDragStart: (event: React.PointerEvent<HTMLDivElement>, id: string) => void;
  onResizeStart: (event: React.PointerEvent<HTMLDivElement>, id: string) => void;
  nested?: boolean;
};

const colorClass: Record<MemoCard["color"], string> = {
  white: "memo-card--white", blue: "memo-card--blue", yellow: "memo-card--yellow",
  green: "memo-card--green", pink: "memo-card--pink", purple: "memo-card--purple",
};

export function MemoCardView(props: Props) {
  const { card, selected, zoom, onSelect, onChange, onToggle, onDelete, onDuplicate, onAddChild, onDragStart, onResizeStart, nested } = props;
  const [menuOpen, setMenuOpen] = useState(false);
  const [paintOpen, setPaintOpen] = useState(false);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const height = getCardHeight(card);
  const children = card.children ?? [];

  useEffect(() => { if (!menuOpen) return; const close = () => setMenuOpen(false); window.addEventListener("pointerdown", close); return () => window.removeEventListener("pointerdown", close); }, [menuOpen]);

  const addPaint = (dataUrl: string) => { onChange(card.id, { drawing: dataUrl, content: `${card.content}<p><img src="${dataUrl}" alt="ペイント" /></p>` }); setPaintOpen(false); };

  const childAreaHeight = Math.max(130, ...children.map((child) => child.y + getCardHeight(child) + 20));

  return (
    <article className={`memo-card ${colorClass[card.color]} ${selected ? "is-selected" : ""} ${nested ? "memo-card--nested" : ""}`}
      style={{ left: card.x, top: card.y, width: card.width, height, zIndex: selected ? Math.max(card.zIndex, 1000) : card.zIndex }}
      onPointerDown={() => onSelect(card.id)}
      onContextMenu={(event) => { event.preventDefault(); setMenuOpen(true); }}>
      <div className="memo-card__header" onPointerDown={(event) => { if ((event.target as HTMLElement).closest("input,button")) return; onDragStart(event, card.id); }}>
        <button className="collapse-button" type="button" title={card.collapsed ? "展開" : "折りたたむ"} onClick={(e) => { e.stopPropagation(); onToggle(card.id); }}>{card.collapsed ? "＋" : "−"}</button>
        <input className="memo-card__title" value={card.title} onChange={(e) => onChange(card.id, { title: e.target.value })} onPointerDown={(e) => e.stopPropagation()} placeholder="タイトル" />
        <button className="child-button" type="button" title="この中にカードを追加" onClick={(e) => { e.stopPropagation(); onAddChild(card.id); }}>▣＋</button>
        <div className="drag-handle" title="ドラッグして移動" onPointerDown={(e) => onDragStart(e, card.id)}>⋮⋮</div>
        <button className="more-button" type="button" title="メニュー" onClick={(e) => { e.stopPropagation(); setMenuOpen(v => !v); }}>⋯</button>
        {menuOpen && <div className="card-menu" onPointerDown={(e) => e.stopPropagation()}>
          <button type="button" onClick={() => { onDuplicate(card.id); setMenuOpen(false); }}>複製</button>
          <button type="button" onClick={() => { onAddChild(card.id); setMenuOpen(false); }}>この中にカードを追加</button>
          <button type="button" onClick={() => { onDelete(card.id); setMenuOpen(false); }}>削除</button>
          <div className="menu-label">カード色</div>
          <div className="color-grid">{(Object.keys(colorClass) as MemoCard["color"][]).map(color => <button key={color} type="button" className={`color-swatch color-swatch--${color}`} onClick={() => { onChange(card.id, { color }); setMenuOpen(false); }} />)}</div>
        </div>}
      </div>

      {!card.collapsed && <div className="memo-card__body">
        <CardEditor html={card.content} onChange={(content) => onChange(card.id, { content })} onPaint={() => setPaintOpen(true)} />
        {children.length > 0 && <div className="nested-section" style={{ height: childAreaHeight }}>
          <div className="nested-section__label">このカードの中のカード</div>
          {children.map(child => <MemoCardView key={child.id} {...props} card={child} nested />)}
        </div>}
        <div className="memo-card__footer"><span>文字は内容に合わせて自動拡張</span><span>{Math.round(card.width)}px</span></div>
      </div>}

      <div className="resize-handle" onPointerDown={(e) => { e.stopPropagation(); onResizeStart(e, card.id); }} title="縦横にサイズ変更" />
      {selected && <div className="selection-badge" style={{ transform: `scale(${1 / Math.max(zoom, 0.25)})` }}>選択中</div>}

      {paintOpen && <PaintDialog initial={card.drawing} onClose={() => setPaintOpen(false)} onSave={addPaint} />}
      {imagePreview && <div className="image-lightbox" onPointerDown={() => setImagePreview(null)}><img src={imagePreview} alt="プレビュー" /></div>}
    </article>
  );
}
