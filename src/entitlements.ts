import type { BoardDocument } from "./types";

export const FREE_MAX_BOARDS = 3;
export const FREE_MAX_SLIDES_PER_BOARD = 1;
export const PREMIUM_MONTHLY_YEN = 500;
export const PREMIUM_ADMIN_EMAIL = "sitememo0@gmail.com";
export const PERMANENT_PREMIUM_EMAIL = "hayashi.daichi.0408@gmial.com";

export type Plan = "free" | "premium" | "admin";
export type UserPlanProfile = {
  plan?: Plan;
  premiumUntil?: number | null;
  grantedBy?: string;
  updatedAt?: number;
};

export function normalizeEmail(email?: string | null) {
  return (email || "").trim().toLowerCase();
}

export function isPermanentAdmin(email?: string | null) {
  return normalizeEmail(email) === PREMIUM_ADMIN_EMAIL;
}

export function hasPremiumAccess(email: string | null | undefined, profile?: UserPlanProfile | null) {
  if (isPermanentAdmin(email) || normalizeEmail(email) === PERMANENT_PREMIUM_EMAIL) return true;
  if (!profile) return false;
  if (profile.plan === "admin") return true;
  if (profile.plan !== "premium") return false;
  if (profile.premiumUntil == null) return true;
  return profile.premiumUntil > Date.now();
}

/** A "whiteboard" is a deck, not an individual slide document. */
export function deckKey(board: BoardDocument) {
  return board.deckId || board.id;
}

/** Return one representative board per owned whiteboard/deck. */
export function ownedBoards(boards: BoardDocument[], uid: string) {
  const seen = new Set<string>();
  return boards
    .filter((b) => !b.id.startsWith("shared:") && (!b.ownerUid || b.ownerUid === uid))
    .sort((a, b) => (a.createdAt ?? a.updatedAt) - (b.createdAt ?? b.updatedAt))
    .filter((b) => {
      const key = deckKey(b);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

/** Free users may edit every slide belonging to their first three whiteboards.
 * The entitlement is derived from creation order every time; persisted IDs are
 * intentionally not trusted so an old/stale local entitlement cannot lock the
 * wrong board or grant access to a fourth board.
 */
export function isOwnedBoardEditable(
  board: BoardDocument,
  uid: string,
  premium: boolean,
  boards: BoardDocument[],
  _freeEditableBoardIds?: string[],
) {
  if (board.id.startsWith("shared:")) return !board.readOnly;
  if (board.ownerUid && board.ownerUid !== uid) return false;
  if (premium) return true;

  const firstThreeDecks = new Set(
    ownedBoards(boards, uid)
      .slice(0, FREE_MAX_BOARDS)
      .map(deckKey),
  );
  // Free accounts can edit only slide 1 of each of their first three decks.
  // If slide 1 is deleted and the remaining slides are renumbered, slideOrder
  // must be updated by the delete/renumber flow before it becomes editable.
  return firstThreeDecks.has(deckKey(board)) && (board.slideOrder ?? 1) <= 1;
}

/** Count actual whiteboards/decks, not slides. */
export function canCreateBoard(boards: BoardDocument[], uid: string, premium: boolean) {
  return premium || ownedBoards(boards, uid).length < FREE_MAX_BOARDS;
}

export function canCreateSlide(slides: BoardDocument[], premium: boolean) {
  return premium || slides.length < FREE_MAX_SLIDES_PER_BOARD;
}

export function canShare(premium: boolean) {
  return premium;
}
