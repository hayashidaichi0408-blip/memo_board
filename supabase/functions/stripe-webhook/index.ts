import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.1";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";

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

    if (!signature || !webhookSecret) {
      throw new Error("Missing Stripe webhook signature or STRIPE_WEBHOOK_SECRET");
    }
    if (!stripeSecretKey || !supabaseUrl || !serviceRoleKey) {
      throw new Error("Missing required Stripe or Supabase environment variables");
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

    // Newer Stripe API versions can expose the billing period on subscription items
    // instead of the subscription object. Support both response shapes.
    const getPremiumUntil = (subscription: Stripe.Subscription): string => {
      const raw = subscription as unknown as {
        current_period_end?: number | null;
        items?: { data?: Array<{ current_period_end?: number | null }> };
      };

      const periodEnd =
        raw.current_period_end ??
        raw.items?.data?.find(
          (item) => typeof item.current_period_end === "number",
        )?.current_period_end;

      if (typeof periodEnd !== "number" || !Number.isFinite(periodEnd) || periodEnd <= 0) {
        throw new Error(
          `Subscription ${subscription.id} has no valid current period end`,
        );
      }

      const date = new Date(periodEnd * 1000);
      if (Number.isNaN(date.getTime())) {
        throw new Error(
          `Subscription ${subscription.id} has an invalid current period end`,
        );
      }

      return date.toISOString();
    };

    const saveProfile = async (
      userId: string,
      values: {
        plan: "free" | "premium";
        premium_until: string | null;
        stripe_customer_id?: string | null;
        stripe_subscription_id?: string | null;
        updated_at: string;
      },
    ) => {
      const { error } = await admin
        .from("profiles")
        .update(values)
        .eq("id", userId);

      if (error) {
        throw new Error(`Could not update profile ${userId}: ${error.message}`);
      }
    };

    const updatePremium = async (
      userId: string,
      customerId: string | null,
      subscriptionId: string,
      premiumUntil: string,
    ) => {
      await saveProfile(userId, {
        plan: "premium",
        premium_until: premiumUntil,
        stripe_customer_id: customerId,
        stripe_subscription_id: subscriptionId,
        updated_at: new Date().toISOString(),
      });
    };

    const updateFree = async (
      userId: string,
      customerId: string | null,
      subscriptionId: string,
    ) => {
      await saveProfile(userId, {
        plan: "free",
        premium_until: null,
        stripe_customer_id: customerId,
        stripe_subscription_id: subscriptionId,
        updated_at: new Date().toISOString(),
      });
    };

    if (event.type === "checkout.session.completed") {
      const session = event.data.object as Stripe.Checkout.Session;
      const userId = session.metadata?.user_id || session.client_reference_id;
      const subscriptionId =
        typeof session.subscription === "string"
          ? session.subscription
          : session.subscription?.id;
      const customerId =
        typeof session.customer === "string"
          ? session.customer
          : session.customer?.id ?? null;

      if (userId && subscriptionId) {
        const subscription = await stripe.subscriptions.retrieve(subscriptionId);
        const premiumUntil = getPremiumUntil(subscription);
        await updatePremium(userId, customerId, subscription.id, premiumUntil);
      } else {
        throw new Error(
          "Checkout session is missing the user ID or subscription ID",
        );
      }
    }

    if (event.type === "customer.subscription.updated") {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = subscription.metadata?.user_id;
      const customerId =
        typeof subscription.customer === "string"
          ? subscription.customer
          : subscription.customer.id;

      if (userId) {
        const active =
          subscription.status === "active" || subscription.status === "trialing";

        if (active) {
          const premiumUntil = getPremiumUntil(subscription);
          await updatePremium(userId, customerId, subscription.id, premiumUntil);
        } else if (
          subscription.status === "canceled" ||
          subscription.status === "unpaid" ||
          subscription.status === "incomplete_expired"
        ) {
          await updateFree(userId, customerId, subscription.id);
        }
      } else {
        console.warn(
          `Subscription ${subscription.id} has no user_id metadata; profile was not changed`,
        );
      }
    }

    if (event.type === "customer.subscription.deleted") {
      const subscription = event.data.object as Stripe.Subscription;
      const userId = subscription.metadata?.user_id;
      const customerId =
        typeof subscription.customer === "string"
          ? subscription.customer
          : subscription.customer.id;

      if (userId) {
        await updateFree(userId, customerId, subscription.id);
      } else {
        console.warn(
          `Deleted subscription ${subscription.id} has no user_id metadata; profile was not changed`,
        );
      }
    }

    return new Response(JSON.stringify({ received: true }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error("Stripe webhook processing failed:", error);
    return new Response(
      `Webhook Error: ${error instanceof Error ? error.message : "unknown"}`,
      { status: 400 },
    );
  }
});
