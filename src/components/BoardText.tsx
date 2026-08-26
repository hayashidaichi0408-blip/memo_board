import { useEffect, useRef } from "react";
import type { BoardText, ToolName } from "../types";

type Props = {
  text: BoardText;
  tool: ToolName;
  selected: boolean;
  onSelect: (id: string) => void;
  onDragStart: (e: React.PointerEvent<HTMLDivElement>, id: string) => void;
  onResizeStart: (e: React.PointerEvent<HTMLDivElement>, id: string) => void;
  onChange: (id: string, p: Partial<BoardText>) => void;
  onDelete: (id: string) => void;
};

export function BoardTextItem({ text, tool, selected, onSelect, onDragStart, onResizeStart, onChange, onDelete }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const editingRef = useRef(false);

  useEffect(() => {
    if (ref.current && !editingRef.current && ref.current.innerText !== text.text) {
      ref.current.innerText = text.text;
    }
    if (ref.current && text.text && !editingRef.current) {
      const needed = ref.current.scrollHeight + 10;
      if (needed > text.height + 4) onChange(text.id, { height: Math.max(text.height, needed) });
    }
  }, [text.text, text.width, text.fontSize, text.bold, text.height, text.id, onChange]);

  const interactive = tool === "select" || tool === "move";

  return (
    <div
      className={`board-text-item ${selected ? "is-selected" : ""}`}
      style={{ left: text.x, top: text.y, width: text.width, height: text.height, fontSize: text.fontSize, color: text.color, fontWeight: text.bold ? 700 : 400 }}
      onPointerDown={(e) => {
        if (interactive) {
          e.stopPropagation();
          onSelect(text.id);
        }
      }}
    >
      <div
        ref={ref}
        className="board-text-content"
        contentEditable={interactive}
        suppressContentEditableWarning
        onPointerDown={(e) => {
          if (tool === "move") e.stopPropagation();
        }}
        onFocus={() => {
          editingRef.current = true;
        }}
        onBlur={() => {
          editingRef.current = false;
        }}
        onInput={(e) => {
          onChange(text.id, { text: (e.currentTarget as HTMLDivElement).innerText });
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") (e.currentTarget as HTMLDivElement).blur();
        }}
      />

      {selected && (
        <>
          <div className="board-text-controls">
            <input title="文字色" type="color" value={text.color} onChange={(e) => onChange(text.id, { color: e.target.value })} />
            <input title="文字サイズ" type="number" min="8" max="96" value={text.fontSize} onChange={(e) => onChange(text.id, { fontSize: Number(e.target.value) || 16 })} />
            <button type="button" onClick={() => onChange(text.id, { bold: !text.bold })}>{text.bold ? "B" : "b"}</button>
            <button type="button" onClick={() => onDelete(text.id)}>×</button>
          </div>
          <div className="board-text-drag" onPointerDown={(e) => onDragStart(e, text.id)}>⠿</div>
          <div className="board-text-resize" onPointerDown={(e) => onResizeStart(e, text.id)} />
        </>
      )}
    </div>
  );
}
