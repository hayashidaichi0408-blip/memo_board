export type CardColor = "white" | "blue" | "yellow" | "green" | "pink" | "purple";

export type MemoCard = {
  id: string;
  x: number;
  y: number;
  width: number;
  expandedHeight: number;
  collapsedHeight: number;
  title: string;
  content: string;
  collapsed: boolean;
  color: CardColor;
  zIndex: number;
  children?: MemoCard[];
  images?: string[];
  drawing?: string;
};

export type Viewport = { x: number; y: number; zoom: number };

export const CARD_MIN_WIDTH = 220;
export const CARD_MIN_HEIGHT = 84;
export const CARD_DEFAULT_WIDTH = 320;
export const CARD_DEFAULT_EXPANDED_HEIGHT = 220;
export const CARD_DEFAULT_COLLAPSED_HEIGHT = 64;
