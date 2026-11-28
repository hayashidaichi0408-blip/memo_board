-- 永久プレミアム付与（Supabase SQL Editor で実行）。
-- RLS（共有・共有スライド）は plan = 'premium' だけを許可しているため、'admin' ではなく 'premium' + 期限なしにする。
-- 事前に該当アカウントで一度Googleログインして profiles 行を作っておくこと。
update public.profiles
set plan = 'premium', premium_until = null, cancel_at_period_end = false, updated_at = now()
where lower(email) = lower('sitememo0@gmail.com');
select email, plan, premium_until from public.profiles where lower(email) = lower('sitememo0@gmail.com');
