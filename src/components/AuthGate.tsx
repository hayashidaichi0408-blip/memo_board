import { useEffect, useState, type ReactNode } from "react";
import type { User as SupabaseUser } from "@supabase/supabase-js";
import { supabase } from "../supabase";
import type { VorthinkUser } from "../types";
import { loadLanguage } from "../utils";

type Props = { children: (user: VorthinkUser) => ReactNode };

function toVorthinkUser(user: SupabaseUser): VorthinkUser {
  return {
    uid: user.id,
    email: user.email ?? null,
    displayName: user.user_metadata?.full_name ?? user.user_metadata?.name ?? user.user_metadata?.display_name ?? null,
    photoURL: user.user_metadata?.avatar_url ?? user.user_metadata?.picture ?? user.user_metadata?.photo_url ?? null,
  };
}

export function AuthGate({ children }: Props) {
  const [user, setUser] = useState<VorthinkUser | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const lang = loadLanguage();

  useEffect(() => {
    let mounted = true;
    void supabase.auth.getSession().then(({ data, error: sessionError }) => {
      if (!mounted) return;
      if (sessionError) setError(sessionError.message);
      setUser(data.session?.user ? toVorthinkUser(data.session.user) : null);
      setLoading(false);
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      if (!mounted) return;
      setUser(session?.user ? toVorthinkUser(session.user) : null);
      setLoading(false);
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, []);

  const login = async () => {
    setError("");
    const { error: loginError } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: { redirectTo: window.location.origin },
    });
    if (loginError) setError(loginError.message);
  };

  if (loading) return <div className="auth-screen"><div className="auth-card">{lang === "ja" ? "ログイン状態を確認しています…" : lang === "ko" ? "로그인 상태를 확인하는 중…" : lang === "zh" ? "正在检查登录状态…" : "Checking your sign-in status…"}</div></div>;
  if (!user) return <div className="auth-screen"><div className="auth-card">
    <img className="auth-brand-icon" src="/vorthink-icon.png" alt="Vorthink" />
    <p className="auth-muted">{lang === "ja" ? "Googleアカウントでログインすると、ホワイトボードをアカウントごとに保存できます。" : lang === "ko" ? "Google 계정으로 로그인하면 화이트보드를 계정별로 저장할 수 있습니다." : lang === "zh" ? "使用 Google 账号登录后，白板会按账号保存。" : "Sign in with Google to save your whiteboards to your account."}</p>
    {error && <div className="auth-error">{error}</div>}
    <button className="auth-submit" type="button" onClick={login}>G　{lang === "ja" ? "Googleでログイン" : lang === "ko" ? "Google로 로그인" : lang === "zh" ? "使用 Google 登录" : "Sign in with Google"}</button>
  </div></div>;
  return <>{children(user)}</>;
}

export async function supabaseSignOut() {
  const { error } = await supabase.auth.signOut();
  if (error) throw error;
}
