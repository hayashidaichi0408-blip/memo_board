import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.1";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";

Deno.serve(async (req) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  try {
    const signature = req.headers.get("stripe-signature");
    const secret = Deno.env.get("STRIPE_WEBHOOK_SECRET");
    if (!signature || !secret) return new Response("Missing webhook configuration", { status: 400 });

    const body = await req.text();
    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
      apiVersion: "2025-03-31.basil",
    });
    const event = await stripe.webhooks.constructEventAsync(
      body,
      signature,
      secret,
      undefined,
      Stripe.createSubtleCryptoProvider(),
    );

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const updatePremium = async (userId: string, customerId: string | null, subscriptionId: string | null, premiumUntil: string | null, cancelAtPeriodEnd = false) => {
      await admin.from("profiles").update({
        plan: "premium",
        premium_until: premiumUntil,
        stripe_customer_id: customerId,
        stripe_subscription_id: subscriptionId,
        cancel_at_period_end: cancelAtPeriodEnd,
        updated_at: new Date().toISOString(),
      }).eq("id", userId);
    };

    const updateFree = async (userId: string, customerId?: string | null, subscriptionId?: string | null) => {
      await admin.from("profiles").update({
        plan: "free",
        premium_until: null,
        stripe_customer_id: customerId ?? undefined,
        stripe_subscription_id: subscriptionId ?? null,
        cancel_at_period_end: false,
        updated_at: new Date().toISOString(),
      }).eq("id", userId);
    };

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.user_id || session.client_reference_id;
      const subscriptionId = typeof session.subscription === "string" ? session.subscription : session.subscription?.id;
      const customerId = typeof session.customer === "string" ? session.customer : session.customer?.id || null;
      if (userId && subscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const until = new Date(subscription.current_period_end * 1000).toISOString();
        await updatePremium(userId, customerId, subscription.id, until);
      }
    }

    if (event.type === "customer.subscription.updated") {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = subscription.metadata?.user_id;
      if (userId) {
        const active = subscription.status === "active" || subscription.status === "trialing";
        if (active) {
          const until = new Date(subscription.current_period_end * 1000).toISOString();
          await updatePremium(userId, typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id, subscription.id, until, subscription.cancel_at_period_end);
        } else if (subscription.status === "canceled" || subscription.status === "unpaid" || subscription.status === "incomplete_expired") {
          await updateFree(userId, typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id, subscription.id);
        }
      }
    }

    if (event.type === "customer.subscription.deleted") {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = subscription.metadata?.user_id;
      if (userId) {
        await updateFree(userId, typeof subscription.customer === "string" ? subscription.customer : subscription.customer.id, subscription.id);
      }
    }

    return new Response(JSON.stringify({ received: true }), { status: 200 });
  } catch (error) {
    console.error(error);
    return new Response(`Webhook Error: ${error instanceof Error ? error.message : "unknown"}`, { status: 400 });
  }
});
