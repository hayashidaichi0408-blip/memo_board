import { supabase } from "./supabase";
import type { BoardDocument, SharePermission, SharedUser } from "./types";
import type { UserPlanProfile } from "./entitlements";

function boardRow(board: BoardDocument, ownerId: string) {
  return {
    id: board.id,
    owner_id: ownerId,
    name: board.name ?? null,
    deck_id: board.deckId ?? null,
    deck_name: board.deckName ?? null,
    slide_title: board.slideTitle ?? null,
    slide_order: board.slideOrder ?? null,
    data: board,
    updated_at: new Date(board.updatedAt || Date.now()).toISOString(),
  };
}

// --- Save bookkeeping (keeps autosave light and prevents accidental cloud deletions) ---
// Signature of the last successfully saved version of each board, so unchanged boards are not re-uploaded.
const savedSignatures = new Map<string, string>();
// Board ids this browser session has actually loaded or saved. Only these may ever be deleted from the cloud,
// so a stale/empty local state (or a board created on another device) can never wipe other cloud boards.
const knownBoardIds = new Map<string, Set<string>>();
function knownSet(ownerId: string) {
  let set = knownBoardIds.get(ownerId);
  if (!set) { set = new Set<string>(); knownBoardIds.set(ownerId, set); }
  return set;
}
// The view position alone is not worth a re-upload of the whole board (images included).
function boardSignature(board: BoardDocument) {
  const { viewport: _viewport, ...rest } = board;
  return JSON.stringify(rest);
}

export async function loadOwnedBoards(ownerId: string): Promise<BoardDocument[]> {
  const { data, error } = await supabase
    .from("boards")
    .select("id,name,deck_id,deck_name,slide_title,slide_order,data,created_at,updated_at")
    .eq("owner_id", ownerId)
    .order("created_at", { ascending: true });
  if (error) throw error;
  const known = knownSet(ownerId);
  for (const row of data ?? []) known.add(String((row as any).id));
  return (data ?? []).map((row: any) => ({
    ...(row.data || {}),
    id: row.id,
    name: row.name ?? row.data?.name ?? "Vorthink",
    deckId: row.deck_id ?? row.data?.deckId,
    deckName: row.deck_name ?? row.data?.deckName,
    slideTitle: row.slide_title ?? row.data?.slideTitle,
    slideOrder: row.slide_order ?? row.data?.slideOrder,
    ownerUid: ownerId,
    createdAt: row.data?.createdAt ?? (Date.parse(row.created_at) || Date.now()),
    updatedAt: row.data?.updatedAt ?? (Date.parse(row.updated_at) || Date.now()),
  })) as BoardDocument[];
}

export async function saveOwnedBoards(ownerId: string, boards: BoardDocument[]) {
  const known = knownSet(ownerId);
  const changed: Array<{ key: string; signature: string; id: string; row: ReturnType<typeof boardRow> }> = [];
  for (const b of boards) {
    const withOwner = { ...b, ownerUid: ownerId };
    const signature = boardSignature(withOwner);
    const key = `${ownerId}:${b.id}`;
    if (savedSignatures.get(key) === signature) continue;
    changed.push({ key, signature, id: b.id, row: boardRow(withOwner, ownerId) });
  }
  if (changed.length) {
    const { error } = await supabase.from("boards").upsert(changed.map((c) => c.row), { onConflict: "id" });
    if (error) throw error;
    for (const c of changed) { savedSignatures.set(c.key, c.signature); known.add(c.id); }
  }
  const keep = new Set(boards.map((b) => b.id));
  const removed = [...known].filter((id) => !keep.has(id));
  for (let i = 0; i < removed.length; i += 50) {
    const chunk = removed.slice(i, i + 50);
    const { error } = await supabase.from("boards").delete().in("id", chunk).eq("owner_id", ownerId);
    if (error) throw error;
    for (const id of chunk) { known.delete(id); savedSignatures.delete(`${ownerId}:${id}`); }
  }
}

export async function loadPlanProfile(uid: string): Promise<UserPlanProfile | null> {
  const { data, error } = await supabase.from("profiles").select("plan,premium_until,stripe_subscription_id,cancel_at_period_end,updated_at").eq("id", uid).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return {
    plan: data.plan,
    premiumUntil: data.premium_until ? Date.parse(data.premium_until) : null,
    stripeSubscriptionId: data.stripe_subscription_id || null,
    cancelAtPeriodEnd: data.cancel_at_period_end === true,
    updatedAt: data.updated_at ? Date.parse(data.updated_at) : undefined,
  };
}

export async function findProfileByEmail(email: string) {
  // A profile may exist but be hidden from the browser by profiles RLS.
  // Resolve the target through the restricted SECURITY DEFINER RPC instead.
  const normalizedEmail = email.trim().toLowerCase();
  const { data, error } = await supabase.rpc("find_profile_for_board_share", {
    target_email: normalizedEmail,
  });
  if (error) throw new Error(`ユーザー検索に失敗しました: ${error.message}`);
  const row = Array.isArray(data) ? data[0] : data;
  if (!row || typeof row.id !== "string" || !row.id) return null;
  return { uid: row.id, email: row.email || normalizedEmail, displayName: row.display_name || undefined, photoURL: row.photo_url || undefined };
}

export async function grantPremiumByEmail(email: string, days: number) {
  const target = await findProfileByEmail(email);
  if (!target) return false;
  const premiumUntil = days === 0 ? null : new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
  const { error } = await supabase.from("profiles").update({
    plan: "premium",
    premium_until: premiumUntil,
    updated_at: new Date().toISOString(),
  }).eq("id", target.uid);
  if (error) throw error;
  return true;
}

export async function saveShare(deckId: string, owner: { uid: string; email: string; displayName: string; photoURL: string }, slides: BoardDocument[]) {
  const memberSource = (slides[0]?.sharedMembers?.length ? slides[0].sharedMembers : slides[0]?.sharedWith) || [];
  const members = memberSource.filter((m): m is SharedUser => !!m && typeof m.uid === "string" && m.uid.length > 0 && typeof m.email === "string");
  const deckName = slides[0]?.deckName || slides[0]?.name || "Vorthink";
  // Avoid PostgREST ON CONFLICT targets here: existing deployments may not yet
  // have UNIQUE(deck_id) / UNIQUE(deck_id,user_id) constraints. Read first,
  // then update the matching row or insert a new one.
  const { data: existingShare, error: existingShareError } = await supabase
    .from("board_shares").select("deck_id").eq("deck_id", deckId).limit(1).maybeSingle();
  if (existingShareError) throw existingShareError;
  const sharePayload = { owner_id: owner.uid, deck_name: deckName, updated_at: new Date().toISOString() };
  const shareWrite = existingShare
    ? await supabase.from("board_shares").update(sharePayload).eq("deck_id", deckId)
    : await supabase.from("board_shares").insert({ deck_id: deckId, ...sharePayload });
  if (shareWrite.error) throw shareWrite.error;

  for (const member of members) {
    const { data: existingMember, error: existingMemberError } = await supabase
      .from("board_share_members").select("deck_id,user_id").eq("deck_id", deckId).eq("user_id", member.uid).limit(1).maybeSingle();
    if (existingMemberError) throw existingMemberError;
    const memberPayload = { permission: member.permission || "view" };
    const memberWrite = existingMember
      ? await supabase.from("board_share_members").update(memberPayload).eq("deck_id", deckId).eq("user_id", member.uid)
      : await supabase.from("board_share_members").insert({ deck_id: deckId, user_id: member.uid, ...memberPayload });
    if (memberWrite.error) throw memberWrite.error;
  }

  for (const slide of slides) {
    const data = {
      ...slide,
      sharedOwner: owner,
      sharedMembers: members,
      sharedWith: members,
      permission: slide.sharedWith?.find((m) => m.uid === owner.uid)?.permission || slide.permission || "view",
      readOnly: false,
    };
    const { data: current, error: currentError } = await supabase.from("shared_slides")
      .select("id,data,updated_at").eq("id", slide.id).eq("deck_id", deckId).maybeSingle();
    if (currentError) throw currentError;
    const incomingTime = Number(slide.updatedAt || 0);
    const currentTime = Number(current?.data?.updatedAt || (current?.updated_at ? Date.parse(current.updated_at) : 0) || 0);
    // A stale copy from the owner's browser must not overwrite a newer collaborator edit.
    if (current && currentTime > incomingTime) continue;
    const { error } = await supabase.from("shared_slides").upsert({
      id: slide.id,
      deck_id: deckId,
      owner_id: owner.uid,
      data,
      updated_at: new Date(incomingTime || Date.now()).toISOString(),
    }, { onConflict: "id" });
    if (error) throw error;
  }
}

export async function updateShareMembers(deckId: string, ownerId: string, members: SharedUser[], slides: BoardDocument[]) {
  const { error: deleteError } = await supabase.from("board_share_members").delete().eq("deck_id", deckId);
  if (deleteError) throw deleteError;
  for (const member of members) {
    if (!member || typeof member.uid !== "string" || !member.uid || member.uid === ownerId) continue;
    const { error } = await supabase.from("board_share_members").insert({ deck_id: deckId, user_id: member.uid, permission: member.permission || "view" });
    if (error) throw error;
  }
  for (const slide of slides) {
    const next = { ...slide, sharedOwner: slide.sharedOwner || { uid: ownerId, email: "", displayName: "", photoURL: "" }, sharedMembers: members, sharedWith: members };
    const { error } = await supabase.from("shared_slides").update({ data: next, updated_at: new Date().toISOString() }).eq("id", slide.id).eq("owner_id", ownerId);
    if (error) throw error;
  }
}

export async function removeShareMember(deckId: string, uid: string) {
  const { error } = await supabase.from("board_share_members").delete().eq("deck_id", deckId).eq("user_id", uid);
  if (error) throw error;
}

export async function loadSharedBoards(uid: string): Promise<BoardDocument[]> {
  const { data: memberRows, error: memberError } = await supabase.from("board_share_members").select("deck_id,permission").eq("user_id", uid);
  if (memberError) throw memberError;
  const permissionByDeck = new Map((memberRows ?? []).map((r: any) => [String(r.deck_id), String(r.permission || "view") as SharePermission]));
  if (permissionByDeck.size === 0) return [];
  const { data: shareRows, error: shareRowsError } = await supabase.from("board_shares").select("deck_id,owner_id").in("deck_id", [...permissionByDeck.keys()]);
  if (shareRowsError) console.warn("Could not load share owner metadata; continuing with shared board access.", shareRowsError);
  const ownerByDeck = new Map((shareRows ?? []).map((r: any) => [String(r.deck_id), String(r.owner_id || "")]));
  const ownerIds = [...new Set([...ownerByDeck.values()].filter(Boolean))];
  const { data: ownerProfiles, error: ownerProfilesError } = ownerIds.length
    ? await supabase.from("profiles").select("id,plan,premium_until").in("id", ownerIds)
    : { data: [], error: null as any };
  if (ownerProfilesError) console.warn("Could not load share owner plan; shared boards will be locked until the owner plan can be verified.", ownerProfilesError);
  const ownerPlanById = new Map((ownerProfiles ?? []).map((p: any) => [String(p.id), p.plan === "admin" || (p.plan === "premium" && (!p.premium_until || Date.parse(p.premium_until) > Date.now()))]));
  const { data, error } = await supabase.from("shared_slides")
    .select("id,deck_id,owner_id,data,updated_at")
    .in("deck_id", [...permissionByDeck.keys()])
    .order("updated_at", { ascending: false });
  if (error) throw error;
  return (data ?? []).map((row: any) => {
    const d = row.data || {};
    const members = Array.isArray(d.sharedMembers) ? d.sharedMembers : Array.isArray(d.sharedWith) ? d.sharedWith : [];
    const owner = d.sharedOwner || { uid: row.owner_id || "", email: "", displayName: "", photoURL: "" };
    const permission = permissionByDeck.get(String(row.deck_id)) || "view" as SharePermission;
    const ownerId = ownerByDeck.get(String(row.deck_id)) || String(row.owner_id || "");
    const ownerPlanFree = ownerPlanById.has(ownerId) ? !ownerPlanById.get(ownerId) : false;
    return {
      ...d,
      id: `shared:${row.deck_id}:${row.id}`,
      deckId: `shared:${row.deck_id}`,
      sharedOwner: owner,
      sharedMembers: members,
      sharedWith: members,
      permission,
      ownerPlanFree,
      readOnly: ownerPlanFree || permission === "view",
      updatedAt: d.updatedAt || Date.parse(row.updated_at) || Date.now(),
    } as BoardDocument;
  });
}

/** Fetch the latest shared slide copies owned by the current user. Owners use this to reflect edits made by collaborators. */
export async function loadOwnerSharedSlideUpdates(ownerId: string, deckIds: string[], knownTimes?: Record<string, number>) {
  if (!deckIds.length) return [] as Array<{ id: string; deckId: string; data: BoardDocument; updatedAt: number }>;
  // Light check first (no slide data / images). Only slides newer than the local copy are downloaded in full.
  const { data: metas, error: metaError } = await supabase.from("shared_slides")
    .select("id,deck_id,updated_at")
    .eq("owner_id", ownerId)
    .in("deck_id", deckIds);
  if (metaError) throw metaError;
  const staleIds = (metas ?? [])
    .filter((m: any) => {
      const known = knownTimes?.[`${m.deck_id}:${m.id}`];
      return known === undefined || (Date.parse(m.updated_at) || 0) > known;
    })
    .map((m: any) => String(m.id));
  if (!staleIds.length) return [] as Array<{ id: string; deckId: string; data: BoardDocument; updatedAt: number }>;
  const { data, error } = await supabase.from("shared_slides")
    .select("id,deck_id,data,updated_at")
    .eq("owner_id", ownerId)
    .in("deck_id", deckIds)
    .in("id", staleIds);
  if (error) throw error;
  return (data ?? []).map((row: any) => ({
    id: String(row.id),
    deckId: String(row.deck_id),
    data: row.data as BoardDocument,
    updatedAt: Date.parse(row.updated_at) || 0,
  }));
}

export async function loadSharedSlide(deckId: string, slideId: string, uid: string): Promise<BoardDocument | null> {
  const { data: memberRow, error: memberError } = await supabase.from("board_share_members").select("permission").eq("deck_id", deckId).eq("user_id", uid).maybeSingle();
  if (memberError) throw memberError;
  const currentPermission = (memberRow?.permission || "view") as SharePermission;
  const { data, error } = await supabase.from("shared_slides").select("id,deck_id,data,updated_at").eq("id", slideId).eq("deck_id", deckId).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  const d: any = data.data || {};
  const members = Array.isArray(d.sharedMembers) ? d.sharedMembers : Array.isArray(d.sharedWith) ? d.sharedWith : [];
  const permission = currentPermission;
  return { ...d, id: `shared:${deckId}:${slideId}`, deckId: `shared:${deckId}`, sharedMembers: members, sharedWith: members, permission, readOnly: permission === "view" } as BoardDocument;
}

export async function saveSharedSlide(board: BoardDocument, uid: string) {
  const parts = board.id.split(":");
  const deckId = parts[1];
  const slideId = parts[2];
  const data = { ...board, id: slideId, deckId, readOnly: false };
  const { error } = await supabase.from("shared_slides").update({ data, updated_at: new Date().toISOString() }).eq("id", slideId).eq("deck_id", deckId);
  if (error) throw error;
}


/** The price is decided on the server (env STRIPE_PRICE_ID), so changing a price never needs a code change. */
export async function createCheckoutSession() {
  const origin = window.location.origin;
  const { data, error } = await supabase.functions.invoke("create-checkout-session", {
    body: {
      successUrl: `${origin}/#premium-success`,
      cancelUrl: `${origin}/#premium-cancelled`,
    },
  });
  if (error) throw error;
  const url = data?.url;
  if (typeof url !== "string" || !url) throw new Error("Stripe Checkout URL was not returned.");
  return url;
}

/** Create a public, read-only snapshot. Public visitors never receive edit permissions. */
export async function createPublicBoardShare(token: string, deckId: string, deckName: string, slides: BoardDocument[]) {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("共有リンクを作成するにはログインしてください。");
  // A public snapshot must never carry private data: collaborator emails/uids, the owner's identity or internal ids.
  const payload = slides.map((slide) => {
    const { sharedMembers: _m, sharedWith: _w, sharedOwner: _o, ownerUid: _u, ownerPlanFree: _p, ...publicSlide } = slide;
    return { ...publicSlide, readOnly: true, permission: "view" as const };
  });
  // Tokens are generated freshly for each public link, so INSERT is sufficient.
  // Avoid the on_conflict query parameter, which can fail while PostgREST's schema cache is stale.
  const { error } = await supabase.from("public_board_shares").insert({
    token, owner_id: user.id, deck_id: deckId, deck_name: deckName, slides: payload, updated_at: new Date().toISOString(),
  });
  if (error) throw error;
}

/** Public RPC returns only the row matching the unguessable token. */
/** Disable every public (view-only) link of one whiteboard. Already distributed URLs stop working immediately. */
export async function revokePublicBoardShares(deckId: string) {
  const { data: { user }, error: userError } = await supabase.auth.getUser();
  if (userError) throw userError;
  if (!user) throw new Error("ログインしてください。");
  const { error } = await supabase.from("public_board_shares").delete().eq("owner_id", user.id).eq("deck_id", deckId);
  if (error) throw error;
}
export async function loadPublicBoardShare(token: string): Promise<BoardDocument[]> {
  const { data, error } = await supabase.rpc("get_public_board_share", { p_token: token });
  if (error) throw error;
  const slides = Array.isArray(data) ? data : Array.isArray((data as any)?.slides) ? (data as any).slides : [];
  return slides.filter((slide: any) => slide && typeof slide.id === "string").map((slide: BoardDocument) => ({ ...slide, readOnly: true, permission: "view" }));
}

/** Stops renewal at the end of the already-paid billing period. */
export async function cancelPremiumSubscription(): Promise<{ok:boolean;message:string}> {
  const { data, error } = await supabase.functions.invoke("cancel-subscription", { body: {} });
  if (error) throw error;
  if (data?.error) throw new Error(String(data.error));
  return { ok: data?.ok === true, message: String(data?.message || "解約処理が完了しました。") };
}
