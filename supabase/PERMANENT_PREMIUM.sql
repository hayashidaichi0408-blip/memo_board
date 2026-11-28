-- 永久プレミアム付与（Supabase SQL Editor で実行）。対象メールを書き換えて使う。
-- 事前に該当アカウントで一度Googleログインして profiles 行を作っておくこと。
update public.profiles
set plan = 'admin', premium_until = null, updated_at = now()
where lower(email) = lower('sitememo0@gmail.com');
-- 確認:
select email, plan, premium_until from public.profiles where lower(email) = lower('sitememo0@gmail.com');
