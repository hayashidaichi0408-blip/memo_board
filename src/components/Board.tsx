import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { MemoCardView } from "./MemoCard";
import type { MemoCard, Viewport } from "../types";
import { addChildCard, createCard, estimateContentHeight, findCard, getCardHeight, removeCardTree, resolveVerticalOverlaps, updateCardTree, updateCardTreeById } from "../utils";

type Props = {
  cards: MemoCard[];
  viewport: Viewport;
  showGrid: boolean;
  onViewportChange: (viewport: Viewport) => void;
  onCardsChange: (cards: MemoCard[]) => void;
};
type Interaction =
  | { type: "pan"; startClientX: number; startClientY: number; startViewportX: number; startViewportY: number }
  | { type: "drag"; id: string; startClientX: number; startClientY: number; startX: number; startY: number }
  | { type: "resize"; id: string; startClientX: number; startClientY: number; startWidth: number; startHeight: number }
  | null;

const MIN_ZOOM = 0.35;
const MAX_ZOOM = 2.2;

function plainLength(html: string) { return html.replace(/<[^>]*>/g, " ").replace(/&[^;]+;/g, " ").length; }

export function Board({ cards, viewport, showGrid, onViewportChange, onCardsChange }: Props) {
  const boardRef = useRef<HTMLDivElement>(null);
  const interaction = useRef<Interaction>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selectedCard = useMemo(() => selectedId ? findCard(cards, selectedId) : null, [cards, selectedId]);

  const selectCard = useCallback((id: string) => {
    setSelectedId(id);
    const maxZ = cards.reduce((max, card) => Math.max(max, card.zIndex), 0);
    onCardsChange(updateCardTree(cards, id, { zIndex: maxZ + 1 }));
  }, [cards, onCardsChange]);

  const changeCard = useCallback((id: string, patch: Partial<MemoCard>) => {
    onCardsChange(updateCardTreeById(cards, id, (card) => {
      let next = { ...card, ...patch };
      if (typeof patch.content === "string") {
        next.expandedHeight = Math.max(next.expandedHeight, estimateContentHeight(patch.content, next.width));
      }
      return next;
    }));
  }, [cards, onCardsChange]);

  const toggleCollapse = useCallback((id: string) => {
    const before = findCard(cards, id);
    if (!before) return;
    const oldHeight = getCardHeight(before);
    const changed = updateCardTree(cards, id, { collapsed: !before.collapsed });
    const after = findCard(changed, id)!;
    const delta = getCardHeight(after) - oldHeight;
    if (!delta) { onCardsChange(changed); return; }

    const parent = findParentSafe(cards, id);
    if (parent) {
      const next = updateCardTree(changed, parent.id, (p) => ({
        ...p,
        children: (p.children ?? []).map(sibling => {
          if (sibling.id === id) return sibling;
          const horizontal = sibling.x < before.x + before.width && sibling.x + sibling.width > before.x;
          const below = sibling.y >= before.y + oldHeight - 8;
          return horizontal && below ? { ...sibling, y: sibling.y + delta } : sibling;
        }),
      }));
      onCardsChange(next);
      return;
    }

    const next = changed.map(card => {
      if (card.id === id) return card;
      const horizontal = card.x < before.x + before.width && card.x + card.width > before.x;
      const below = card.y >= before.y + oldHeight - 8;
      return horizontal && below ? { ...card, y: card.y + delta } : card;
    });
    onCardsChange(resolveVerticalOverlaps(next));
  }, [cards, onCardsChange]);

  const deleteCard = useCallback((id: string) => {
    const answer = window.confirm("このカードを削除しますか？");
    if (!answer) return;
    onCardsChange(removeCardTree(cards, id));
    setSelectedId(v => v === id ? null : v);
  }, [cards, onCardsChange]);

  const duplicateCard = useCallback((id: string) => {
    const source = findCard(cards, id);
    if (!source) return;
    const clone: MemoCard = JSON.parse(JSON.stringify(source));
    clone.id = `${source.id}-copy-${Date.now().toString(36)}`;
    clone.x += 28; clone.y += getCardHeight(source) + 28; clone.title = `${source.title} のコピー`;
    const parent = findParentSafe(cards, id);
    const next = parent ? addChildCard(cards, parent.id, clone) : [...cards, clone];
    onCardsChange(parent ? next : resolveVerticalOverlaps(next));
    setSelectedId(clone.id);
  }, [cards, onCardsChange]);

  const addChild = useCallback((parentId: string) => {
    const parent = findCard(cards, parentId);
    if (!parent) return;
    const child = createCard(16, 58, { width: Math.max(230, Math.min(300, parent.width - 32)), title: "子メモ", content: "" });
    const next = addChildCard(cards, parentId, child);
    // Make sure the parent has room to show the new nested card.
    onCardsChange(updateCardTree(next, parentId, { expandedHeight: Math.max(parent.expandedHeight, 58 + getCardHeight(child) + 70) }));
    setSelectedId(child.id);
  }, [cards, onCardsChange]);

  const beginDrag = (event: React.PointerEvent<HTMLDivElement>, id: string) => {
    event.preventDefault(); event.stopPropagation(); selectCard(id);
    const card = findCard(cards, id); if (!card) return;
    interaction.current = { type: "drag", id, startClientX: event.clientX, startClientY: event.clientY, startX: card.x, startY: card.y };
    window.getSelection()?.removeAllRanges();
  };

  const beginResize = (event: React.PointerEvent<HTMLDivElement>, id: string) => {
    event.preventDefault(); event.stopPropagation(); selectCard(id);
    const card = findCard(cards, id); if (!card) return;
    interaction.current = { type: "resize", id, startClientX: event.clientX, startClientY: event.clientY, startWidth: card.width, startHeight: card.expandedHeight };
  };

  const beginPan = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.button !== 0) return;
    const target = event.target as HTMLElement;
    if (target.closest(".memo-card, .toolbar, button, input, textarea, [contenteditable='true']")) return;
    interaction.current = { type: "pan", startClientX: event.clientX, startClientY: event.clientY, startViewportX: viewport.x, startViewportY: viewport.y };
  };

  useEffect(() => {
    const move = (event: PointerEvent) => {
      const current = interaction.current; if (!current) return;
      if (current.type === "pan") {
        onViewportChange({ ...viewport, x: current.startViewportX + event.clientX - current.startClientX, y: current.startViewportY + event.clientY - current.startClientY });
        return;
      }
      const dx = (event.clientX - current.startClientX) / viewport.zoom;
      const dy = (event.clientY - current.startClientY) / viewport.zoom;
      if (current.type === "drag") {
        onCardsChange(updateCardTree(cards, current.id, { x: current.startX + dx, y: current.startY + dy }));
      } else if (current.type === "resize") {
        const target = findCard(cards, current.id); if (!target) return;
        const newWidth = Math.max(220, current.startWidth + dx);
        const newHeight = Math.max(145, current.startHeight + dy);
        let next = updateCardTree(cards, current.id, { width: newWidth, expandedHeight: newHeight });
        const parent = findParentSafe(cards, current.id);
        const siblings = parent ? (findCard(next, parent.id)?.children ?? []) : next;
        const isTopLevel = !parent;
        const oldRight = target.x + current.startWidth;
        const newRight = target.x + newWidth;
        const horizontalShift = Math.max(0, newRight - oldRight);
        const oldBottom = target.y + current.startHeight;
        const newBottom = target.y + newHeight;
        const verticalShift = Math.max(0, newBottom - oldBottom);

        const shiftList = (list: MemoCard[]) => list.map(item => {
          if (item.id === current.id) return item;
          const lane = item.y < target.y + current.startHeight && item.y + getCardHeight(item) > target.y;
          const wasToRight = item.x >= oldRight - 2;
          const horizontal = lane && wasToRight && horizontalShift > 0 ? { ...item, x: item.x + horizontalShift } : item;
          const horizontalWithWidth = horizontal.x < target.x + newWidth && horizontal.x + horizontal.width > target.x;
          if (horizontalWithWidth && item.y >= oldBottom - 2 && verticalShift > 0) return { ...horizontal, y: item.y + verticalShift };
          return horizontal;
        });

        if (isTopLevel) next = shiftList(next);
        else next = updateCardTree(next, parent!.id, p => ({ ...p, children: shiftList(p.children ?? []) }));
        onCardsChange(next);
      }
    };
    const up = () => { interaction.current = null; };
    window.addEventListener("pointermove", move); window.addEventListener("pointerup", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); };
  }, [cards, onCardsChange, onViewportChange, viewport, selectCard]);

  const handleWheel = (event: React.WheelEvent<HTMLDivElement>) => {
    event.preventDefault();
    const rect = boardRef.current?.getBoundingClientRect(); if (!rect) return;
    const cursorWorldX = (event.clientX - rect.left - viewport.x) / viewport.zoom;
    const cursorWorldY = (event.clientY - rect.top - viewport.y) / viewport.zoom;
    const factor = event.deltaY > 0 ? 0.9 : 1.1;
    const zoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, viewport.zoom * factor));
    onViewportChange({ x: event.clientX - rect.left - cursorWorldX * zoom, y: event.clientY - rect.top - cursorWorldY * zoom, zoom });
  };

  const recenter = () => {
    const rect = boardRef.current?.getBoundingClientRect(); if (!rect) return;
    const card = cards[0];
    onViewportChange(card ? { x: rect.width / 2 - card.x - card.width / 2, y: rect.height / 2 - card.y - getCardHeight(card) / 2, zoom: 1 } : { x: rect.width / 2, y: rect.height / 2, zoom: 1 });
  };

  const worldStyle = { transform: `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})` };

  return <main ref={boardRef} className={`board ${showGrid ? "board--grid" : "board--plain"}`} onPointerDown={beginPan} onWheel={handleWheel}>
    <div className="board__hint"><strong>操作</strong><span>空白をドラッグ：移動</span><span>ホイール：ズーム</span><span>カードの⋮⋮：移動</span><span>右下：縦横サイズ変更</span><span>▣＋：カード内カード</span></div>
    <div className="board-world" style={worldStyle}>
      {cards.map(card => <MemoCardView key={card.id} card={card} selected={card.id === selectedId} zoom={viewport.zoom} onSelect={selectCard} onChange={changeCard} onToggle={toggleCollapse} onDelete={deleteCard} onDuplicate={duplicateCard} onAddChild={addChild} onDragStart={beginDrag} onResizeStart={beginResize} />)}
      {cards.length === 0 && <div className="empty-state"><div className="empty-state__icon">＋</div><h2>最初のメモを置いてみよう</h2><p>右上からメモを追加できます。カードの中にもカードを作れます。</p></div>}
    </div>
    {selectedCard && <div className="selection-info"><span>{selectedCard.title || "無題"}</span><span>選択中</span></div>}
    <button className="mobile-center-button" type="button" onClick={recenter}>◎</button>
  </main>;
}


function findParentSafe(cards: MemoCard[], id: string, parent?: MemoCard): MemoCard | null {
  for (const card of cards) {
    if (card.id === id) return parent ?? null;
    if (card.children?.length) {
      const found = findParentSafe(card.children, id, card);
      if (found) return found;
    }
  }
  return null;
}
