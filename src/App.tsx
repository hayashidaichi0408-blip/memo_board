import { useCallback, useEffect, useMemo, useState } from "react";
import { Board } from "./components/Board";
import { Toolbar } from "./components/Toolbar";
import type { MemoCard, Viewport } from "./types";
import { createCard, loadState, resolveVerticalOverlaps, saveState } from "./utils";
import "./index.css";

const DEFAULT_VIEWPORT: Viewport = { x: 140, y: 90, zoom: 1 };

function App() {
  const initial = useMemo(() => loadState(), []);
  const [cards, setCards] = useState<MemoCard[]>(initial?.cards?.length ? initial.cards : [
    createCard(-120, -80, {
      title: "最初のアイデア",
      content: "<p>ここに詳しい説明を書いてください。</p><p><b>Wordっぽいツールバー</b>から文字色、ハイライト、箇条書き、画像、ペイントを使えます。</p>",
      width: 390,
      expandedHeight: 330,
    }),
    createCard(380, 270, {
      title: "次のメモ",
      content: "<p>右下の角をドラッグすると、横にも縦にも伸ばせます。</p>",
      width: 320,
      expandedHeight: 220,
    }),
  ]);
  const [viewport, setViewport] = useState<Viewport>(initial?.viewport ?? DEFAULT_VIEWPORT);
  const [showGrid, setShowGrid] = useState<boolean>(initial?.showGrid ?? true);

  useEffect(() => { saveState(cards, viewport, showGrid); }, [cards, viewport, showGrid]);

  const addCard = useCallback(() => {
    setCards(current => {
      const offset = current.length * 30;
      return resolveVerticalOverlaps([...current, createCard(80 + offset, 70 + offset, { title: `新しいメモ ${current.length + 1}` })]);
    });
  }, []);

  useEffect(() => {
    const add = () => addCard();
    window.addEventListener("memo:add", add);
    return () => window.removeEventListener("memo:add", add);
  }, [addCard]);

  const zoomBy = (factor: number) => setViewport(v => ({ ...v, zoom: Math.min(2.2, Math.max(0.35, v.zoom * factor)) }));
  const resetView = () => setViewport(DEFAULT_VIEWPORT);
  const clearAll = () => { if (window.confirm("すべてのメモを削除します。この操作は取り消せません。")) setCards([]); };
  const resetDemo = () => {
    if (!window.confirm("サンプルカードを復元しますか？")) return;
    setCards([
      createCard(-120, -80, { title: "最初のアイデア", content: "<p>カード内に文字を書いたり、画像を挿入したり、ペイントできます。</p>", width: 390, expandedHeight: 300 }),
      createCard(380, 270, { title: "次のメモ", content: "<p>▣＋を押すと、このカードの中にさらにカードを作れます。</p>", width: 320, expandedHeight: 230 }),
    ]);
    setViewport(DEFAULT_VIEWPORT);
  };

  return <div className="app-shell">
    <Toolbar zoom={viewport.zoom} showGrid={showGrid} onAdd={addCard} onToggleGrid={() => setShowGrid(v => !v)} onZoomOut={() => zoomBy(0.9)} onZoomIn={() => zoomBy(1.1)} onResetView={resetView} onClear={clearAll} />
    <Board cards={cards} viewport={viewport} showGrid={showGrid} onViewportChange={setViewport} onCardsChange={setCards} />
    <footer className="statusbar">
      <span>自動保存：ON</span><span>メモ {cards.length} 個</span><button type="button" onClick={resetDemo}>サンプルを復元</button><span className="statusbar__spacer" /><span>ブラウザ内に保存</span>
    </footer>
  </div>;
}
export default App;
