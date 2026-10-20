import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "../supabase";
import { toVorthinkUser, type VorthinkUser } from "../authTypes";
import { loadLanguage } from "../utils";

type Props = { children: (user: VorthinkUser, onLogin: () => Promise<void>) => ReactNode };

export function AuthGate({ children }: Props) {
  const [user, setUser] = useState<VorthinkUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const lang=loadLanguage();

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setUser(data.session?.user ? toVorthinkUser(data.session.user) : null);
      setLoading(false);
    }).catch((e) => {
      if (!mounted) return;
      setError(e instanceof Error ? e.message : "Failed to load the session.");
      setLoading(false);
    });
    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      setUser(session?.user ? toVorthinkUser(session.user) : null);
      setLoading(false);
    });
    return () => { mounted = false; listener.subscription.unsubscribe(); };
  }, []);

  const login = async () => {
    setError("");
    try {
      const { error: signInError } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: window.location.origin },
      });
      if (signInError) throw signInError;
    } catch (e) { setError(e instanceof Error ? e.message : "Google sign-in failed."); }
  };

  if (loading) return <div className="auth-screen"><div className="auth-card">{lang==="ja"?"ログイン状態を確認しています…":lang==="ko"?"로그인 상태를 확인하는 중…":lang==="zh"?"正在检查登录状态…":"Checking your sign-in status…"}</div></div>;
  if (!user) {
    const guestId = `guest-${crypto.randomUUID()}`;
    const guest = { uid: guestId, id: guestId, email: null, user_metadata: {}, app_metadata: {}, aud: "authenticated", created_at: new Date().toISOString(), displayName: null, photoURL: null } as unknown as VorthinkUser;
    return <>{children(guest, login)}</>;
  }
  return <>{children(user, login)}</>;
}

export async function supabaseSignOut() { await supabase.auth.signOut(); }
