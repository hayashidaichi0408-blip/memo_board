import { useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { auth, googleProvider } from "../firebase";
import { loadLanguage } from "../utils";

type Props = { children: (user: User) => ReactNode };

export function AuthGate({ children }: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const lang=loadLanguage();

  useEffect(() => {
    return onAuthStateChanged(auth, next => {
      setUser(next);
      setLoading(false);
    });
  }, []);

  const login = async () => {
    setError("");
    try { await signInWithPopup(auth, googleProvider); }
    catch (e) { setError(e instanceof Error ? e.message : "Google sign-in failed."); }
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

export async function firebaseSignOut() { await signOut(auth); }
