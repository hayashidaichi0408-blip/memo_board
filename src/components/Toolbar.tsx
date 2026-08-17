type Props = {
  zoom: number;
  showGrid: boolean;
  onAdd: () => void;
  onToggleGrid: () => void;
  onZoomOut: () => void;
  onZoomIn: () => void;
  onResetView: () => void;
  onClear: () => void;
};

export function Toolbar({ zoom, showGrid, onAdd, onToggleGrid, onZoomOut, onZoomIn, onResetView, onClear }: Props) {
  return <header className="toolbar">
    <div className="toolbar__brand"><span className="toolbar__logo">M</span><div><div className="toolbar__title">MEMO BOARD</div><div className="toolbar__subtitle">自由配置ノート</div></div></div>
    <div className="toolbar__group">
      <button className="primary-button" type="button" onClick={onAdd}>＋ メモを追加</button>
      <button className={showGrid ? "active-button" : "toolbar-button"} type="button" onClick={onToggleGrid}>▦ マス目</button>
    </div>
    <div className="toolbar__group toolbar__zoom">
      <button className="toolbar-button" type="button" onClick={onZoomOut}>−</button>
      <span>{Math.round(zoom * 100)}%</span>
      <button className="toolbar-button" type="button" onClick={onZoomIn}>＋</button>
      <button className="toolbar-button toolbar-button--wide" type="button" onClick={onResetView}>中央へ</button>
    </div>
    <button className="danger-button" type="button" onClick={onClear}>全削除</button>
  </header>;
}
