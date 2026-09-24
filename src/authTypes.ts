import type { User } from "@supabase/supabase-js";

export type VorthinkUser = User & {
  uid: string;
  displayName: string | null;
  photoURL: string | null;
};

export function toVorthinkUser(user: User): VorthinkUser {
  return Object.assign(user, {
    uid: user.id,
    displayName: (user.user_metadata?.full_name ?? user.user_metadata?.name ?? null) as string | null,
    photoURL: (user.user_metadata?.avatar_url ?? user.user_metadata?.picture ?? null) as string | null,
  });
}
