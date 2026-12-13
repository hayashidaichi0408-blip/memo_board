import { useEffect, useState } from "react";
import { Board } from "./Board";
import { loadPublicBoardShare } from "../supabaseData";
import { loadAutoInvert, loadLanguage, loadShortcuts } from "../utils";
import type { BoardDocument, Viewport } from "../types";

/** `#public=<token>` → the token, or null. Tokens are 32+ URL-safe characters. */
export function getPublicTokenFromHash(hash: string) {
  const match = /^#public=([A-Za-z0-9_-]{32,128})$/.exec(hash);
  return match ? match[1] : null;
}

const DEFAULT_VIEWPORT: Viewport = { x: 160, y: 90, zoom: 1 };
const noop = () => {};

/**
 * Read-only viewer for a public share link. No sign-in needed.
 * The data is a snapshot created by the owner (see createPublicBoardShare); nothing here can modify it.
 */
export function PublicViewer({ token }: { token: string }) {
  const [slides, setSlides] = useState<BoardDocument[] | null>(null);
  const [error, setError] = useState("");
  const [currentId, setCurrentId] = useState("");
  const [viewport, setViewport] = useState<Viewport>(DEFAULT_VIEWPORT);
  const language = loadLanguage();
  const theme: "light" | "dark" = document.documentElement.dataset.theme === "dark" ? "dark" : "light";

  useEffect(() => {
    let cancelled = false;
    setSlides(null);
    setError("");
    loadPublicBoardShare(token)
      .then((list) => {
        if (cancelled) return;
        const sorted = [...list].sort((a, b) => (a.slideOrder || 1) - (b.slideOrder || 1));
        if (!sorted.length) {
          setError("このリンクは無効か、公開が停止されています。");
          return;
        }
        setSlides(sorted);
        setCurrentId(sorted[0].id);
        setViewport(sorted[0].viewport ?? DEFAULT_VIEWPORT);
      })
      .catch(() => {
        if (!cancelled) setError("共有ボードを読み込めませんでした。時間をおいて再度お試しください。");
      });
    return () => { cancelled = true; };
  }, [token]);

  if (error) {
    return <div className="auth-screen"><div className="auth-card"><p>{error}</p><p><a href="/">Vorthinkを開く</a></p></div></div>;
  }
  if (!slides) {
    return <div className="auth-screen"><div className="auth-card">共有ボードを読み込んでいます…</div></div>;
  }

  const board = slides.find((s) => s.id === currentId) ?? slides[0];
  const bg = board.backgroundColor;
  const boardColor = theme === "dark"
    ? (!bg || bg === "#ffffff" || bg === "#eef1f5") ? "#10141c" : bg
    : (bg || "#ffffff");

  return (
    <div className="app-shell is-readonly public-viewer">
      <header className="public-viewer-bar">
        <span className="public-viewer-brand">VORTHINK</span>
        <strong className="public-viewer-title">{board.deckName || board.name}</strong>
        <span className="public-viewer-badge">閲覧専用</span>
        <button type="button" className="public-viewer-copy" onClick={() => {
          try { sessionStorage.setItem("vorthink-pending-copy-v1", JSON.stringify(slides)); } catch { /* storage unavailable */ }
          window.location.hash = "#copy";
        }}>このボードをコピーして使う</button>
        <a className="public-viewer-link" href="/">Vorthinkとは</a>
      </header>
      <div
        className={`board-host board-bg-${board.backgroundPreset || "plain"}`}
        style={{ ["--board-color" as any]: boardColor }}
        data-theme={theme}
      >
        <Board
          cards={board.cards ?? []}
          boardStrokes={board.boardStrokes ?? []}
          boardImages={board.boardImages ?? []}
          boardShapes={board.boardShapes ?? []}
          boardLines={board.boardLines ?? []}
          boardTexts={board.boardTexts ?? []}
          viewport={viewport}
          showGrid={!!board.showGrid}
          tool="move"
          lineColor="#222222"
          lineWidth={3}
          onViewportChange={setViewport}
          onCardsChange={noop}
          onBoardStrokesChange={noop}
          onBoardImagesChange={noop}
          onBoardShapesChange={noop}
          onBoardLinesChange={noop}
          onBoardTextsChange={noop}
          onToggleFavorite={noop}
          shortcuts={loadShortcuts()}
          language={language}
          slides={slides}
          currentSlideId={board.id}
          onOpenSlide={(id: string) => {
            const next = slides.find((s) => s.id === id);
            if (!next) return;
            setCurrentId(id);
            setViewport(next.viewport ?? DEFAULT_VIEWPORT);
          }}
          readOnly
          theme={theme}
          autoInvert={loadAutoInvert()}
        />
      </div>
    </div>
  );
}
