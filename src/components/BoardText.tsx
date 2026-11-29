import { useEffect, useRef } from "react";
import type { BoardText, ToolName, Language } from "../types";
import { t } from "../i18n";
import { displayBlackWhite, toStoredColor } from "../utils";

type Props = {
  text: BoardText;
  tool: ToolName;
  selected: boolean;
  onSelect: (id: string) => void;
  onDragStart: (e: React.PointerEvent<HTMLDivElement>, id: string) => void;
  onResizeStart: (e: React.PointerEvent<HTMLDivElement>, id: string) => void;
  onChange: (id: string, p: Partial<BoardText>) => void;
  onDelete: (id: string) => void;
  theme: "light"|"dark";
  autoInvert: boolean;
  language: Language;
};

export function BoardTextItem({ text, tool, selected, onSelect, onDragStart, onResizeStart, onChange, onDelete, theme, autoInvert, language }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const editingRef = useRef(false);
  const lastRenderedText = useRef(text.text);

  useEffect(() => {
    // Never rewrite an actively edited contenteditable element. Replacing its
    // contents is what makes the caret jump to the beginning after each key.
    if (ref.current && !editingRef.current && ref.current.innerText !== text.text) {
      ref.current.innerText = text.text;
      lastRenderedText.current = text.text;
    }
  }, [text.text]);

  const interactive = tool === "select" || tool === "move";
  const displayColor = displayBlackWhite(text.color, theme, autoInvert);

  return (
    <div
      className={`board-text-item ${selected ? "is-selected" : ""}`}
      style={{ left: text.x, top: text.y, width: text.width, height: text.height, fontSize: text.fontSize, color: displayColor, fontWeight: text.bold ? 700 : 400 }}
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
        onFocus={() => { editingRef.current = true; }}
        onBlur={() => { editingRef.current = false; if(ref.current){ const value=ref.current.innerText; lastRenderedText.current=value; onChange(text.id,{text:value}); } }}
        onInput={(e) => {
          const value = e.currentTarget.innerText;
          lastRenderedText.current = value;
          onChange(text.id, { text: value });
        }}
        onKeyDown={(e) => {
          if (e.key === "Escape") (e.currentTarget as HTMLDivElement).blur();
        }}
      />

      {selected && (
        <>
          <div className="board-text-controls" onPointerDown={(e) => e.stopPropagation()}>
            <input title={language==="ja"?"文字色":language==="ko"?"글자 색상":language==="zh"?"文字颜色":"Text color"} type="color" value={displayColor} onChange={(e) => onChange(text.id, { color: toStoredColor(e.target.value, theme, autoInvert) })} />
            <input title={language==="ja"?"文字サイズ":language==="ko"?"글자 크기":language==="zh"?"文字大小":"Text size"} type="number" min="8" max="160" value={text.fontSize} onChange={(e) => onChange(text.id, { fontSize: Number(e.target.value) || 16 })} />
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
