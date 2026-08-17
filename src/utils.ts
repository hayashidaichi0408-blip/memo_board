import {
  CARD_DEFAULT_COLLAPSED_HEIGHT,
  CARD_DEFAULT_EXPANDED_HEIGHT,
  CARD_DEFAULT_WIDTH,
  CARD_MIN_HEIGHT,
  CARD_MIN_WIDTH,
  type MemoCard,
} from "./types";

export const STORAGE_KEY = "memo-site-state-v2";

export function makeId() {
  return `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

export function createCard(x = 0, y = 0, overrides: Partial<MemoCard> = {}): MemoCard {
  return {
    id: makeId(),
    x,
    y,
    width: CARD_DEFAULT_WIDTH,
    expandedHeight: CARD_DEFAULT_EXPANDED_HEIGHT,
    collapsedHeight: CARD_DEFAULT_COLLAPSED_HEIGHT,
    title: "新しいメモ",
    content: "",
    collapsed: false,
    color: "white",
    zIndex: 1,
    children: [],
    images: [],
    ...overrides,
  };
}

export function getCardHeight(card: MemoCard) {
  return card.collapsed ? card.collapsedHeight : card.expandedHeight;
}

export function clampCard(card: MemoCard): MemoCard {
  return {
    ...card,
    width: Math.max(card.width, CARD_MIN_WIDTH),
    expandedHeight: Math.max(card.expandedHeight, CARD_MIN_HEIGHT + 40),
    collapsedHeight: Math.max(card.collapsedHeight, CARD_MIN_HEIGHT),
  };
}

export function walkCards(cards: MemoCard[], fn: (card: MemoCard, parent?: MemoCard) => void, parent?: MemoCard) {
  for (const card of cards) {
    fn(card, parent);
    if (card.children?.length) walkCards(card.children, fn, card);
  }
}

export function findParent(cards: MemoCard[], id: string, parent?: MemoCard): MemoCard | null {
  for (const card of cards) {
    if (card.id === id) return parent ?? null;
    if (card.children?.length) {
      const found = findParent(card.children, id, card);
      if (found) return found;
    }
  }
  return null;
}

export function findCard(cards: MemoCard[], id: string): MemoCard | null {
  for (const card of cards) {
    if (card.id === id) return card;
    const found = card.children ? findCard(card.children, id) : null;
    if (found) return found;
  }
  return null;
}

export function updateCardTree(cards: MemoCard[], id: string, patch: Partial<MemoCard>): MemoCard[] {
  return cards.map((card) => {
    if (card.id === id) return clampCard({ ...card, ...patch });
    if (card.children?.length) return { ...card, children: updateCardTree(card.children, id, patch) };
    return card;
  });
}

export function updateCardTreeById(cards: MemoCard[], id: string, updater: (card: MemoCard) => MemoCard): MemoCard[] {
  return cards.map((card) => {
    if (card.id === id) return clampCard(updater(card));
    if (card.children?.length) return { ...card, children: updateCardTreeById(card.children, id, updater) };
    return card;
  });
}

export function addChildCard(cards: MemoCard[], parentId: string, child: MemoCard): MemoCard[] {
  return cards.map((card) => {
    if (card.id === parentId) return { ...card, children: [...(card.children ?? []), child] };
    if (card.children?.length) return { ...card, children: addChildCard(card.children, parentId, child) };
    return card;
  });
}

export function removeCardTree(cards: MemoCard[], id: string): MemoCard[] {
  const kept: MemoCard[] = [];
  for (const card of cards) {
    if (card.id === id) continue;
    kept.push(card.children?.length ? { ...card, children: removeCardTree(card.children, id) } : card);
  }
  return kept;
}

export function resolveVerticalOverlaps(cards: MemoCard[]): MemoCard[] {
  const next = cards.map(clampCard);
  for (let pass = 0; pass < Math.max(8, next.length * 2); pass++) {
    let changed = false;
    const sorted = [...next].sort((a, b) => a.y - b.y || a.x - b.x);
    for (let i = 0; i < sorted.length; i++) {
      const upper = sorted[i];
      const upperBottom = upper.y + getCardHeight(upper);
      for (let j = i + 1; j < sorted.length; j++) {
        const lower = sorted[j];
        const xOverlap = upper.x < lower.x + lower.width && upper.x + upper.width > lower.x;
        const yOverlap = upper.y < lower.y + getCardHeight(lower) && upperBottom > lower.y;
        if (xOverlap && yOverlap && lower.y < upperBottom + 24) {
          const target = upperBottom + 24;
          const delta = target - lower.y;
          const item = next.find((c) => c.id === lower.id);
          if (item) { item.y += delta; lower.y += delta; changed = true; }
        }
      }
    }
    if (!changed) break;
  }
  return next;
}

export function saveState(cards: MemoCard[], viewport: { x: number; y: number; zoom: number }, showGrid: boolean) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ cards, viewport, showGrid })); } catch { /* storage may be full */ }
}

export function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return JSON.parse(raw);
  } catch { return null; }
}

export function estimateContentHeight(html: string, width: number) {
  const text = html
    .replace(/<img[^>]*>/gi, "\n[image]\n")
    .replace(/<br\s*\/?>(?=.)/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .trim();
  const charsPerLine = Math.max(12, Math.floor((width - 44) / 8));
  const lines = Math.max(1, text.split(/\n/).reduce((sum, line) => sum + Math.max(1, Math.ceil(line.length / charsPerLine)), 0));
  const images = (html.match(/<img/gi) ?? []).length;
  return Math.min(4000, 125 + lines * 24 + images * 190);
}
