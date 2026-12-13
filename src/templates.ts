import type { BoardDocument, BoardLine, BoardText, CardColor, LineAnchor, MemoCard } from "./types";
import { createCard, createDefaultBoard, makeId } from "./utils";

export type TemplateId = "brainstorm" | "reading" | "planning";
export type TemplateInfo = { id: TemplateId; title: string; description: string };

export const TEMPLATES: TemplateInfo[] = [
  { id: "brainstorm", title: "ブレインストーミング", description: "テーマを中心に置いて、思いついたことを周りに広げる。まずは量を出すためのボード。" },
  { id: "reading", title: "読書メモ", description: "本の要点・心に残った一文・自分の経験・明日の行動を、順に書いてつなげる。" },
  { id: "planning", title: "企画の整理", description: "目的・ターゲット・課題・アイデア・やること・リスクを1枚で見渡す。" },
];

const p = (...lines: string[]) => lines.map((l) => `<p>${l}</p>`).join("");
const ul = (...items: string[]) => `<ul>${items.map((i) => `<li>${i}</li>`).join("")}</ul>`;

type Spec = { key: string; x: number; y: number; w: number; h: number; title: string; html: string; color: CardColor };
type Arrow = { from: string; to: string; fromSide: LineAnchor["side"]; toSide: LineAnchor["side"] };

function anchorPoint(c: MemoCard, side: LineAnchor["side"]) {
  switch (side) {
    case "top": return { x: c.x + c.width / 2, y: c.y };
    case "bottom": return { x: c.x + c.width / 2, y: c.y + c.height };
    case "left": return { x: c.x, y: c.y + c.height / 2 };
    default: return { x: c.x + c.width, y: c.y + c.height / 2 };
  }
}

function build(name: string, specs: Spec[], arrows: Arrow[], texts: Omit<BoardText, "id" | "bold">[] = []): BoardDocument {
  const b = createDefaultBoard();
  const ids = new Map<string, MemoCard>();
  b.cards = specs.map((s) => {
    const c = createCard(s.x, s.y, { title: s.title, content: s.html, width: s.w, height: s.h, color: s.color });
    ids.set(s.key, c);
    return c;
  });
  const lines: BoardLine[] = arrows.map((a) => {
    const from = ids.get(a.from)!, to = ids.get(a.to)!;
    return {
      id: makeId("line"), arrow: true, color: "#20252d", width: 3,
      points: [anchorPoint(from, a.fromSide), anchorPoint(to, a.toSide)],
      startAnchor: { cardId: from.id, side: a.fromSide, t: 0.5 },
      endAnchor: { cardId: to.id, side: a.toSide, t: 0.5 },
    };
  });
  b.boardLines = lines;
  b.boardTexts = texts.map((t) => ({ ...t, id: makeId("text"), bold: true }));
  b.name = name; b.deckName = name; b.slideTitle = "スライド1";
  b.viewport = { x: 60, y: 60, zoom: 0.9 };
  return b;
}

export function buildTemplateBoard(id: string): BoardDocument | null {
  if (id === "brainstorm") {
    return build("テンプレート：ブレインストーミング", [
      { key: "theme", x: 420, y: 250, w: 340, h: 200, title: "テーマ", color: "yellow", html: p("ここに考えたいテーマを1行で書く。", "例：新しいサービスの名前を決めたい") },
      { key: "a", x: 40, y: 40, w: 300, h: 190, title: "アイデア①", color: "white", html: p("思いついたことを、そのまま書く。") },
      { key: "b", x: 840, y: 40, w: 300, h: 190, title: "アイデア②", color: "white", html: p("つながる話は、線や矢印で結ぶ。") },
      { key: "c", x: 40, y: 470, w: 300, h: 190, title: "アイデア③", color: "white", html: p("カードは足りなければ増やす。") },
      { key: "d", x: 840, y: 470, w: 300, h: 190, title: "アイデア④", color: "white", html: p("どんなに小さな案でも置く。") },
      { key: "pick", x: 420, y: 520, w: 340, h: 190, title: "気になった案", color: "green", html: ul("残したい案を選ぶ", "選んだ理由を一言添える") },
    ], [
      { from: "theme", to: "a", fromSide: "left", toSide: "right" },
      { from: "theme", to: "b", fromSide: "right", toSide: "left" },
      { from: "theme", to: "c", fromSide: "left", toSide: "right" },
      { from: "theme", to: "d", fromSide: "right", toSide: "left" },
      { from: "theme", to: "pick", fromSide: "bottom", toSide: "top" },
    ], [{ text: "ルール：まず量を出す。ダメ出しは後で。", x: 330, y: -10, width: 520, height: 40, fontSize: 22, color: "#20252d" }]);
  }
  if (id === "reading") {
    return build("テンプレート：読書メモ", [
      { key: "info", x: 40, y: 40, w: 340, h: 210, title: "本の基本情報", color: "blue", html: p("タイトル：", "著者：", "読んだ日：", "この本を読んだ理由：") },
      { key: "points", x: 450, y: 40, w: 380, h: 260, title: "要点3つ", color: "yellow", html: ul("1つ目", "2つ目", "3つ目") },
      { key: "quote", x: 900, y: 40, w: 340, h: 210, title: "心に残った一文", color: "pink", html: p("ページ数と、そのまま書き写した一文。", "なぜ引っかかったかも一言。") },
      { key: "mine", x: 450, y: 360, w: 380, h: 240, title: "自分の経験とつなげる", color: "green", html: p("似た出来事、反対の経験、疑問に思ったこと。") },
      { key: "action", x: 900, y: 330, w: 340, h: 210, title: "明日からやること", color: "purple", html: ul("小さく、具体的に1つだけ決める") },
    ], [
      { from: "info", to: "points", fromSide: "right", toSide: "left" },
      { from: "points", to: "quote", fromSide: "right", toSide: "left" },
      { from: "points", to: "mine", fromSide: "bottom", toSide: "top" },
      { from: "mine", to: "action", fromSide: "right", toSide: "left" },
    ]);
  }
  if (id === "planning") {
    return build("テンプレート：企画の整理", [
      { key: "goal", x: 40, y: 40, w: 320, h: 210, title: "目的", color: "yellow", html: p("何のためにやるのか。", "うまくいったら、何が変わるか。") },
      { key: "target", x: 430, y: 40, w: 320, h: 210, title: "ターゲット", color: "blue", html: p("誰のためのものか。", "その人は今、何に困っているか。") },
      { key: "problem", x: 820, y: 40, w: 320, h: 210, title: "課題", color: "pink", html: ul("いま足りないもの", "ボトルネックになっていること") },
      { key: "idea", x: 820, y: 320, w: 320, h: 230, title: "やり方", color: "green", html: ul("案①", "案②", "選ぶ基準：") },
      { key: "todo", x: 430, y: 320, w: 320, h: 230, title: "やること", color: "purple", html: ul("今週やる", "来週以降", "担当・期限") },
      { key: "risk", x: 40, y: 320, w: 320, h: 230, title: "リスク", color: "white", html: ul("うまくいかない場合", "事前に確認しておくこと") },
    ], [
      { from: "goal", to: "target", fromSide: "right", toSide: "left" },
      { from: "target", to: "problem", fromSide: "right", toSide: "left" },
      { from: "problem", to: "idea", fromSide: "bottom", toSide: "top" },
      { from: "idea", to: "todo", fromSide: "left", toSide: "right" },
      { from: "todo", to: "risk", fromSide: "left", toSide: "right" },
    ]);
  }
  return null;
}
