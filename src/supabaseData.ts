import { supabase } from "./supabase";
import type { AppStore, BoardDocument, SharePermission, SharedUser } from "./types";

export type ProfileRow = {
  id: string;
  email?: string | null;
  display_name?: string | null;
  photo_url?: string | null;
  plan?: "free" | "premium" | "admin" | null;
  premium_until?: string | null;
  updated_at?: string | null;
};

type BoardRow = {
  id: string;
  owner_id: string;
  name?: string | null;
  deck_id?: string | null;
  deck_name?: string | null;
  slide_title?: string | null;
  slide_order?: number | null;
  data?: unknown;
  created_at?: string | null;
  updated_at?: string | null;
};

type BoardShareRow = {
  id: string;
  deck_id: string;
  owner_id: string;
  deck_name?: string | null;
};

type ShareMemberRow = {
  deck_id: string;
  user_id: string;
  permission: SharePermission;
};

type SharedSlideRow = {
  id: string;
  deck_id: string;
  owner_id: string;
  data?: unknown;
  updated_at?: string | null;
};

function asBoard(row: BoardRow): BoardDocument | null {
  if (!row.data || typeof row.data !== "object") return null;
  const data = row.data as Partial<BoardDocument>;
  if (typeof data.id !== "string") return null;
  return {
    ...(data as BoardDocument),
    id: row.id,
    ownerUid: row.owner_id,
    name: row.name ?? data.name ?? "Vorthink",
    deckId: row.deck_id ?? data.deckId,
    deckName: row.deck_name ?? data.deckName,
    slideTitle: row.slide_title ?? data.slideTitle,
    slideOrder: row.slide_order ?? data.slideOrder,
    createdAt: data.createdAt ?? (row.created_at ? Date.parse(row.created_at) : Date.now()),
    updatedAt: row.updated_at ? Date.parse(row.updated_at) : (data.updatedAt ?? Date.now()),
  };
}

export async function getMyProfile(userId: string): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id,email,display_name,photo_url,plan,premium_until,updated_at")
    .eq("id", userId)
    .maybeSingle();
  if (error) throw error;
  return data as ProfileRow | null;
}

export async function ensureMyProfile(profile: {
  id: string;
  email?: string | null;
  displayName?: string | null;
  photoURL?: string | null;
}) {
  const { error } = await supabase.from("profiles").upsert({
    id: profile.id,
    email: profile.email ?? null,
    display_name: profile.displayName ?? null,
    photo_url: profile.photoURL ?? null,
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

export async function loadMyBoards(userId: string): Promise<BoardDocument[]> {
  const { data, error } = await supabase
    .from("boards")
    .select("id,owner_id,name,deck_id,deck_name,slide_title,slide_order,data,created_at,updated_at")
    .eq("owner_id", userId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  return (data as BoardRow[]).map(asBoard).filter((b): b is BoardDocument => !!b);
}

export async function saveMyStore(userId: string, store: AppStore) {
  const boards = store.boards.filter((b) => !b.id.startsWith("shared:") && (!b.ownerUid || b.ownerUid === userId));
  const rows = boards.map((board) => ({
    id: board.id,
    owner_id: userId,
    name: board.name,
    deck_id: board.deckId ?? null,
    deck_name: board.deckName ?? null,
    slide_title: board.slideTitle ?? null,
    slide_order: board.slideOrder ?? null,
    data: { ...board, ownerUid: userId },
    created_at: new Date(board.createdAt ?? board.updatedAt ?? Date.now()).toISOString(),
    updated_at: new Date(board.updatedAt ?? Date.now()).toISOString(),
  }));

  if (rows.length) {
    const { error } = await supabase.from("boards").upsert(rows);
    if (error) throw error;
  }

  const { data: existing, error: existingError } = await supabase
    .from("boards")
    .select("id")
    .eq("owner_id", userId);
  if (existingError) throw existingError;
  const keep = new Set(rows.map((r) => r.id));
  const deletedIds = (existing as Array<{ id: string }>).map((r) => r.id).filter((id) => !keep.has(id));
  if (deletedIds.length) {
    const { error } = await supabase.from("boards").delete().eq("owner_id", userId).in("id", deletedIds);
    if (error) throw error;
  }
}

async function getProfiles(ids: string[]) {
  if (!ids.length) return new Map<string, ProfileRow>();
  const { data, error } = await supabase
    .from("profiles")
    .select("id,email,display_name,photo_url,plan,premium_until,updated_at")
    .in("id", ids);
  if (error) throw error;
  return new Map((data as ProfileRow[]).map((p) => [p.id, p]));
}

export async function loadSharedBoards(userId: string): Promise<BoardDocument[]> {
  const { data: memberships, error: memberError } = await supabase
    .from("board_share_members")
    .select("deck_id,user_id,permission")
    .eq("user_id", userId);
  if (memberError) throw memberError;
  const memberRows = memberships as ShareMemberRow[];
  if (!memberRows.length) return [];

  const deckIds = [...new Set(memberRows.map((m) => m.deck_id))];
  const { data: shares, error: shareError } = await supabase
    .from("board_shares")
    .select("id,deck_id,owner_id,deck_name")
    .in("deck_id", deckIds);
  if (shareError) throw shareError;
  const shareRows = shares as BoardShareRow[];
  const ownerIds = [...new Set(shareRows.map((s) => s.owner_id))];
  const profiles = await getProfiles(ownerIds);

  const { data: slides, error: slideError } = await supabase
    .from("shared_slides")
    .select("id,deck_id,owner_id,data,updated_at")
    .in("deck_id", deckIds);
  if (slideError) throw slideError;

  const byDeck = new Map<string, ShareMemberRow[]>();
  for (const m of memberRows) byDeck.set(m.deck_id, [...(byDeck.get(m.deck_id) ?? []), m]);
  const shareByDeck = new Map<string, BoardShareRow>();
  for (const s of shareRows) if (!shareByDeck.has(s.deck_id)) shareByDeck.set(s.deck_id, s);

  return (slides as SharedSlideRow[]).flatMap((row) => {
    const share = shareByDeck.get(row.deck_id);
    const permission = byDeck.get(row.deck_id)?.find((m) => m.user_id === userId)?.permission ?? "view";
    const owner = profiles.get(row.owner_id ?? share?.owner_id ?? "");
    if (!row.data || typeof row.data !== "object") return [];
    const data = row.data as BoardDocument;
    return [{
      ...data,
      id: `shared:${row.deck_id}:${row.id}`,
      deckId: `shared:${row.deck_id}`,
      deckName: share?.deck_name ?? data.deckName ?? data.name ?? "Vorthink",
      sharedOwner: {
        uid: row.owner_id ?? share?.owner_id ?? "",
        email: owner?.email ?? "",
        displayName: owner?.display_name ?? owner?.email ?? "",
        photoURL: owner?.photo_url ?? "",
      },
      sharedMembers: byDeck.get(row.deck_id)?.map((m) => ({
        uid: m.user_id,
        email: profiles.get(m.user_id)?.email ?? "",
        displayName: profiles.get(m.user_id)?.display_name ?? profiles.get(m.user_id)?.email ?? "",
        photoURL: profiles.get(m.user_id)?.photo_url ?? "",
        permission: m.permission,
      })) ?? [],
      sharedWith: byDeck.get(row.deck_id)?.map((m) => ({
        uid: m.user_id,
        email: profiles.get(m.user_id)?.email ?? "",
        displayName: profiles.get(m.user_id)?.display_name ?? profiles.get(m.user_id)?.email ?? "",
        photoURL: profiles.get(m.user_id)?.photo_url ?? "",
        permission: m.permission,
      })) ?? [],
      permission,
      readOnly: permission === "view",
      updatedAt: row.updated_at ? Date.parse(row.updated_at) : data.updatedAt,
    } as BoardDocument];
  });
}

export async function findProfileByEmail(email: string): Promise<ProfileRow | null> {
  const { data, error } = await supabase
    .from("profiles")
    .select("id,email,display_name,photo_url,plan,premium_until,updated_at")
    .eq("email", email.toLowerCase().trim())
    .maybeSingle();
  if (error) throw error;
  return data as ProfileRow | null;
}

export async function shareDeck(
  owner: { uid: string; email?: string | null; displayName?: string | null; photoURL?: string | null },
  deckId: string,
  deckName: string,
  slides: BoardDocument[],
  recipient: SharedUser,
) {
  const now = new Date().toISOString();
  const { data: existingShare, error: findError } = await supabase
    .from("board_shares")
    .select("id")
    .eq("deck_id", deckId)
    .eq("owner_id", owner.uid)
    .limit(1)
    .maybeSingle();
  if (findError) throw findError;

  if (existingShare?.id) {
    const { error } = await supabase.from("board_shares").update({ deck_name: deckName, updated_at: now }).eq("id", existingShare.id);
    if (error) throw error;
  } else {
    const { error } = await supabase.from("board_shares").insert({ deck_id: deckId, owner_id: owner.uid, deck_name: deckName, updated_at: now });
    if (error) throw error;
  }

  const { error: memberError } = await supabase.from("board_share_members").upsert({
    deck_id: deckId,
    user_id: recipient.uid,
    permission: recipient.permission ?? "view",
  }, { onConflict: "deck_id,user_id" });
  if (memberError) throw memberError;

  const rows = slides.map((slide) => {
    const { sharedWith, sharedOwner, permission: oldPermission, readOnly, ...cleanSlide } = slide;
    return {
      id: slide.id,
      deck_id: deckId,
      owner_id: owner.uid,
      data: {
        ...cleanSlide,
        ownerUid: owner.uid,
        ownerEmail: owner.email ?? "",
        ownerName: owner.displayName ?? "",
        ownerPhotoURL: owner.photoURL ?? "",
        permission: recipient.permission ?? "view",
        sharedMembers: [recipient],
      },
      updated_at: now,
    };
  });
  if (rows.length) {
    const { error } = await supabase.from("shared_slides").upsert(rows);
    if (error) throw error;
  }
}

export async function changeDeckMemberPermission(deckId: string, uid: string, permission: SharePermission) {
  const { error } = await supabase.from("board_share_members").update({ permission }).eq("deck_id", deckId).eq("user_id", uid);
  if (error) throw error;
}

export async function removeDeckMember(deckId: string, uid: string) {
  const { error } = await supabase.from("board_share_members").delete().eq("deck_id", deckId).eq("user_id", uid);
  if (error) throw error;
}

export async function saveSharedSlide(userId: string, board: BoardDocument) {
  if (!board.id.startsWith("shared:")) return;
  const parts = board.id.split(":");
  const deckId = parts[1];
  const slideId = parts[2];
  if (!deckId || !slideId) return;
  const { sharedOwner, readOnly, permission, ...clean } = board;
  const { error } = await supabase.from("shared_slides").upsert({
    id: slideId,
    deck_id: deckId,
    owner_id: sharedOwner?.uid || userId,
    data: { ...clean, permission: permission ?? "edit", ownerUid: sharedOwner?.uid || "", ownerEmail: sharedOwner?.email || "", ownerName: sharedOwner?.displayName || "", ownerPhotoURL: sharedOwner?.photoURL || "" },
    updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}
