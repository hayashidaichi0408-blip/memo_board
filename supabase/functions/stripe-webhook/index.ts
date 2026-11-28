import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.1";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";

type SubscriptionPeriodData = {
  id: string;
  status?: string;
  metadata?: Record<string, string>;
  cancel_at_period_end?: boolean;
  current_period_end?: number;
  customer: string | { id: string };
  items?: {
    data?: Array<{ current_period_end?: number }>;
  };
};

function getPeriodEndTimestamp(subscription: SubscriptionPeriodData): number | null {
  const itemEnds = (subscription.items?.data ?? [])
    .map((item) => item.current_period_end)
    .filter((value): value is number =>
      typeof value === "number" && Number.isFinite(value) && value > 0
    );

  // API 2025-03-31.basil: prefer the period end on subscription items.
  // Keep the old subscription-level field as a compatibility fallback.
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

function toIsoPeriodEnd(subscription: SubscriptionPeriodData): string {
  const timestamp = getPeriodEndTimestamp(subscription);
  if (timestamp === null) {
    throw new Error(`契約 ${subscription.id} の current_period_end をStripeから取得できませんでした。`);
  }

  const date = new Date(timestamp * 1000);
  if (!Number.isFinite(date.getTime())) {
    throw new Error(`契約 ${subscription.id} の契約終了日時が不正です。`);
  }

  return date.toISOString();
}

function getCustomerId(customer: string | { id: string }): string {
  return typeof customer === "string" ? customer : customer.id;
}

Deno.serve(async (req) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  try {
    const signature = req.headers.get("stripe-signature");
    const webhookSecret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
    const stripeSecretKey = Deno.env.get("STRIPE_SECRET_KEY");
    const supabaseUrl = Deno.env.get("SUPABASE_URL");
    const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");

    if (!signature || !webhookSecret || !stripeSecretKey || !supabaseUrl || !serviceRoleKey) {
      return new Response("Missing webhook configuration", { status: 400 });
    }

    const body = await req.text();
    const stripe = new Stripe(stripeSecretKey, {
      apiVersion: "2025-03-31.basil",
    });
    const event = await stripe.webhooks.constructEventAsync(
      body,
      signature,
      webhookSecret,
      undefined,
      Stripe.createSubtleCryptoProvider(),
    );

    const admin = createClient(supabaseUrl, serviceRoleKey);

    const updatePremium = async (
      userId: string,
      customerId: string | null,
      subscriptionId: string,
      premiumUntil: string,
      cancelAtPeriodEnd = false,
    ) => {
      const { error } = await admin.from("profiles").update({
        plan: "premium",
        premium_until: premiumUntil,
        stripe_customer_id: customerId,
        stripe_subscription_id: subscriptionId,
        cancel_at_period_end: cancelAtPeriodEnd,
        updated_at: new Date().toISOString(),
      }).eq("id", userId);

      if (error) throw error;
    };

    const updateFree = async (
      userId: string,
      customerId?: string | null,
      subscriptionId?: string | null,
    ) => {
      const { error } = await admin.from("profiles").update({
        plan: "free",
        premium_until: null,
        stripe_customer_id: customerId ?? undefined,
        stripe_subscription_id: subscriptionId ?? null,
        cancel_at_period_end: false,
        updated_at: new Date().toISOString(),
      }).eq("id", userId);

      if (error) throw error;
    };

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.user_id || session.client_reference_id;
      const subscriptionId = typeof session.subscription === "string"
        ? session.subscription
        : session.subscription?.id;
      const customerId = typeof session.customer === "string"
        ? session.customer
        : session.customer?.id ?? null;

      if (userId && subscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const subscriptionData = subscription as unknown as SubscriptionPeriodData;
        const premiumUntil = toIsoPeriodEnd(subscriptionData);

        await updatePremium(
          userId,
          customerId,
          subscription.id,
          premiumUntil,
          subscriptionData.cancel_at_period_end === true,
        );
      }
    }

    if (event.type === "customer.subscription.updated") {
      const subscription = event.data.object as unknown as SubscriptionPeriodData;
      const userId = subscription.metadata?.user_id;

      if (userId) {
        const customerId = getCustomerId(subscription.customer);
        const active = subscription.status === "active" || subscription.status === "trialing";

        if (active) {
          const premiumUntil = toIsoPeriodEnd(subscription);
          await updatePremium(
            userId,
            customerId,
            subscription.id,
            premiumUntil,
            subscription.cancel_at_period_end === true,
          );
        } else if (
          subscription.status === "canceled" ||
          subscription.status === "unpaid" ||
          subscription.status === "incomplete_expired"
        ) {
          await updateFree(userId, customerId, subscription.id);
        }
      }
    }

    if (event.type === "customer.subscription.deleted") {
      const subscription = event.data.object as unknown as SubscriptionPeriodData;
      const userId = subscription.metadata?.user_id;

      if (userId) {
        await updateFree(
          userId,
          getCustomerId(subscription.customer),
          subscription.id,
        );
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    console.error("stripe-webhook error", message);
    return new Response(`Webhook Error: ${message}`, { status: 400 });
  }
});
