import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.1";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response(JSON.stringify({ error: "Method not allowed" }), { status: 405, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization) throw new Error("ログイン状態を確認できません。再ログインしてください。");
    const client = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, { global: { headers: { Authorization: authorization } } });
    const { data: { user }, error: authError } = await client.auth.getUser();
    if (authError || !user) throw new Error("ログインしてください。");
    const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);
    const { data: profile, error: profileError } = await admin.from("profiles").select("plan,stripe_subscription_id,stripe_customer_id").eq("id", user.id).maybeSingle();
    if (profileError) throw profileError;
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, { apiVersion: "2025-03-31.basil" });
    let subscriptionId = profile?.stripe_subscription_id || null;
    // Recover the subscription from the saved Stripe customer if the webhook did not save its ID.
    if (!subscriptionId && profile?.stripe_customer_id) {
      const subscriptions = await stripe.subscriptions.list({ customer: profile.stripe_customer_id, status: "active", limit: 10 });
      subscriptionId = subscriptions.data[0]?.id || null;
    }
    if (!subscriptionId) throw new Error("Stripeの契約情報がアカウントに紐づいていません。お問い合わせください。");
    // Stop renewal at the end of the current paid billing period.
    const subscription = await stripe.subscriptions.update(subscriptionId, { cancel_at_period_end: true });
    const premiumUntil = new Date(subscription.current_period_end * 1000).toISOString();
    const { error: updateError } = await admin.from("profiles").update({
      plan: "premium",
      premium_until: premiumUntil,
      stripe_subscription_id: subscription.id,
      cancel_at_period_end: true,
      updated_at: new Date().toISOString(),
    }).eq("id", user.id);
    if (updateError) throw updateError;
    return new Response(JSON.stringify({ ok: true, canceled: subscription.cancel_at_period_end, premium_until: premiumUntil, message: "自動更新を停止しました。お支払い済みの期間が終了するまではプレミアム機能を利用できます。" }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "解約に失敗しました。";
    return new Response(JSON.stringify({ error: message }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
