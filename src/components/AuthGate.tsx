import { useEffect, useState, type ReactNode } from "react";
import { onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
import { auth, googleProvider } from "../firebase";

type Props = { children: (user: User) => ReactNode };

export function AuthGate({ children }: Props) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    return onAuthStateChanged(auth, next => {
      setUser(next);
      setLoading(false);
    });
  }, []);

  const login = async () => {
    setError("");
    try { await signInWithPopup(auth, googleProvider); }
    catch (e) { setError(e instanceof Error ? e.message : "Googleログインに失敗しました。"); }
  };

  if (loading) return <div className="auth-screen"><div className="auth-card">ログイン状態を確認しています…</div></div>;
  if (!user) return <div className="auth-screen"><div className="auth-card">
    <div className="auth-logo">M</div><h1>MEMO BOARD</h1>
    <p className="auth-muted">Googleアカウントでログインすると、ホワイトボードをアカウントごとに保存できます。</p>
    {error && <div className="auth-error">{error}</div>}
    <button className="auth-submit" type="button" onClick={login}>G　Googleでログイン</button>
  </div></div>;
  return <>{children(user)}</>;
}

export async function firebaseSignOut() { await signOut(auth); }
