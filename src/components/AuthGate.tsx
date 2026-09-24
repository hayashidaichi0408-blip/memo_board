import { useEffect, useState, type ReactNode } from "react";
import { supabase } from "../supabase";
import { toVorthinkUser, type VorthinkUser } from "../authTypes";
import { loadLanguage } from "../utils";

type Props = { children: (user: VorthinkUser) => ReactNode };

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
  if (!user) return <div className="auth-screen"><div className="auth-card">
    <img className="auth-brand-icon" src="/vorthink-icon.png" alt="Vorthink" />
    <p className="auth-muted">{lang==="ja"?"Googleアカウントでログインすると、ホワイトボードをアカウントごとに保存できます。":lang==="ko"?"Google 계정으로 로그인하면 화이트보드를 계정별로 저장할 수 있습니다.":lang==="zh"?"使用 Google 账号登录后，白板会按账号保存。":"Sign in with Google to save your whiteboards to your account."}</p>
    {error && <div className="auth-error">{error}</div>}
    <button className="auth-submit" type="button" onClick={login}>G　{lang==="ja"?"Googleでログイン":lang==="ko"?"Google로 로그인":lang==="zh"?"使用 Google 登录":"Sign in with Google"}</button>
  </div></div>;
  return <>{children(user)}</>;
}

export async function supabaseSignOut() { await supabase.auth.signOut(); }
