import { createClient } from "npm:@supabase/supabase-js@2.117.1";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const STRIPE_API_VERSION = "2025-03-31.basil";

type StripeSubscription = {
  id: string;
  status?: string;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  customer?: string | { id: string };
  items?: {
    data?: Array<{ current_period_end?: number }>;
  };
};

function getPeriodEndTimestamp(subscription: StripeSubscription): number | null {
  const itemEnds = (subscription.items?.data ?? [])
    .map((item) => item.current_period_end)
    .filter((value): value is number =>
      typeof value === "number" && Number.isFinite(value) && value > 0
    );

  // API 2025-03-31.basil: current_period_end is available on subscription items.
  // Keep the subscription-level field as a backward-compatibility fallback.
  const legacyEnd = subscription.current_period_end;
  if (
    typeof legacyEnd === "number" &&
    Number.isFinite(legacyEnd) &&
    legacyEnd > 0
  ) {
    itemEnds.push(legacyEnd);
  }

  return itemEnds.length ? Math.max(...itemEnds) : null;
}

async function stripeRequest<T>(
  path: string,
  method: "GET" | "POST",
  secretKey: string,
  params?: Record<string, string>,
): Promise<T> {
  const url = new URL(`https://api.stripe.com/v1/${path}`);
  const headers: Record<string, string> = {
    Authorization: `Bearer ${secretKey}`,
    "Stripe-Version": STRIPE_API_VERSION,
  };

  let body: URLSearchParams | undefined;
  if (method === "GET" && params) {
    for (const [key, value] of Object.entries(params)) {
      url.searchParams.set(key, value);
    }
  } else if (method === "POST" && params) {
    headers["Content-Type"] = "application/x-www-form-urlencoded";
    body = new URLSearchParams(params);
  }

  const response = await fetch(url, { method, headers, body });
  const result = await response.json();

  if (!response.ok) {
    console.error("Stripe API error", {
      status: response.status,
      error: result?.error,
    });
    throw new Error(
      result?.error?.message ?? `Stripe API request failed: ${response.status}`,
    );
  }

  return result as T;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  const jsonHeaders = {
    ...corsHeaders,
    "Content-Type": "application/json",
  };

  if (req.method !== "POST") {
    return new Response(JSON.stringify({ error: "Method not allowed" }), {
      status: 405,
      headers: jsonHeaders,
    });
  }

  let stage = "初期化";

  try {
    const authorization = req.headers.get("Authorization");
    if (!authorization) {
      throw new Error("ログイン状態を確認できません。再ログインしてください。");
    }

    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY");

    if (!supabaseUrl || !anonKey || !serviceRoleKey || !stripeSecretKey) {
      throw new Error("サーバー側の環境変数が不足しています。Supabase Secretsを確認してください。");
    }

    stage = "ログイン認証";
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authorization } },
    });
    const {
      data: { user },
      error: authError,
    } = await userClient.auth.getUser();

    if (authError || !user) {
      throw new Error("ログインしてください。");
    }

    stage = "プロフィール取得";
    const admin = createClient(supabaseUrl, serviceRoleKey);
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("plan,stripe_subscription_id,stripe_customer_id,premium_until")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError) throw profileError;
    if (!profile) throw new Error("ユーザープロフィールが見つかりません。");

    let subscriptionId: string | null = profile.stripe_subscription_id ?? null;

    if (!subscriptionId && profile.stripe_customer_id) {
      stage = "Stripe契約検索";
      const list = await stripeRequest<{
        data: StripeSubscription[];
      }>(
        "subscriptions",
        "GET",
        stripeSecretKey,
        {
          customer: profile.stripe_customer_id,
          status: "all",
          limit: "20",
        },
      );

      const eligible = (list.data ?? []).find((sub) =>
        sub.status === "active" || sub.status === "trialing"
      );
      subscriptionId = eligible?.id ?? null;
    }

    if (!subscriptionId) {
      throw new Error("Stripeの有効な契約情報が見つかりません。お問い合わせください。");
    }

    stage = "Stripe契約取得・自動更新停止";
    const subscription = await stripeRequest<StripeSubscription>(
      `subscriptions/${encodeURIComponent(subscriptionId)}`,
      "POST",
      stripeSecretKey,
      { cancel_at_period_end: "true" },
    );

    if (subscription.status !== "active" && subscription.status !== "trialing") {
      throw new Error(`現在のStripe契約状態は ${subscription.status ?? "不明"} です。Stripe管理画面で契約状態をご確認ください。`);
    }

    stage = "契約終了日時の取得";
    let periodEndTimestamp = getPeriodEndTimestamp(subscription);

    // If Stripe omits the item period in its response, use the saved future end date.
    if (periodEndTimestamp === null && profile.premium_until) {
      const savedDate = Date.parse(profile.premium_until);
      if (Number.isFinite(savedDate) && savedDate > Date.now()) {
        periodEndTimestamp = Math.floor(savedDate / 1000);
      }
    }

    if (periodEndTimestamp === null) {
      throw new Error("Stripe側では自動更新停止を受け付けましたが、契約終了日時を取得できませんでした。Stripe管理画面で「期間終了時に解約」となっているか確認してください。");
    }

    const premiumUntilDate = new Date(periodEndTimestamp * 1000);
    if (!Number.isFinite(premiumUntilDate.getTime())) {
      throw new Error("Stripeから取得した契約終了日時が不正です。");
    }
    const premiumUntil = premiumUntilDate.toISOString();

    stage = "プロフィール更新";
    const customerId = typeof subscription.customer === "string"
      ? subscription.customer
      : subscription.customer?.id ?? profile.stripe_customer_id ?? null;

    const { error: updateError } = await admin
      .from("profiles")
      .update({
        plan: "premium",
        premium_until: premiumUntil,
        stripe_customer_id: customerId,
        stripe_subscription_id: subscription.id,
        cancel_at_period_end: subscription.cancel_at_period_end === true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", user.id);

    if (updateError) throw updateError;

    return new Response(JSON.stringify({
      ok: true,
      canceled: subscription.cancel_at_period_end === true,
      premium_until: premiumUntil,
      message: "自動更新を停止しました。お支払い済みの期間が終了するまではプレミアム機能を利用できます。",
    }), { status: 200, headers: jsonHeaders });
  } catch (error) {
    const message = error instanceof Error ? error.message : "解約に失敗しました。";
    console.error("cancel-subscription error", { stage, message });
    return new Response(JSON.stringify({ error: message, stage }), {
      status: 400,
      headers: jsonHeaders,
    });
  }
});
