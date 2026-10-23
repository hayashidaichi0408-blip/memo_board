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
    if (!profile?.stripe_subscription_id) throw new Error("Stripeの契約IDが見つかりません。サポートにお問い合わせください。");
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, { apiVersion: "2025-03-31.basil" });
    // Cancel immediately, not at period end. This stops future recurring charges.
    const subscription = await stripe.subscriptions.cancel(profile.stripe_subscription_id);
    const { error: updateError } = await admin.from("profiles").update({ plan: "free", premium_until: null, stripe_subscription_id: null, updated_at: new Date().toISOString() }).eq("id", user.id);
    if (updateError) throw updateError;
    return new Response(JSON.stringify({ ok: true, canceled: subscription.status === "canceled", message: "解約しました。プレミアム権限をフリープランに変更し、今後の定期支払いを停止しました。" }), { status: 200, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "解約に失敗しました。";
    return new Response(JSON.stringify({ error: message }), { status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" } });
  }
});
