import { createClient } from "https://esm.sh/@supabase/supabase-js@2.117.1";
import Stripe from "https://esm.sh/stripe@17.7.0?target=deno";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405, headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) throw new Error("Missing authorization header");

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: authHeader } } },
    );
    const { data: { user }, error: userError } = await supabase.auth.getUser();
    if (userError || !user) throw new Error("You must be signed in.");

    const stripe = new Stripe(Deno.env.get("STRIPE_SECRET_KEY")!, {
      apiVersion: "2025-03-31.basil",
    });

    const body = await req.json().catch(() => ({}));
    const priceId = body?.priceId || Deno.env.get("STRIPE_PRICE_ID");
    if (priceId !== Deno.env.get("STRIPE_PRICE_ID")) throw new Error("Invalid price ID");

    // Only redirect back to our own site: never trust URLs sent by the browser.
    const ALLOWED_ORIGINS = (Deno.env.get("ALLOWED_ORIGINS") || "https://www.vorthink.com,https://vorthink.vercel.app")
      .split(",").map((v) => v.trim()).filter(Boolean);
    const safeUrl = (value: unknown, fallbackPath: string) => {
      const fallback = `${ALLOWED_ORIGINS[0]}/${fallbackPath}`;
      if (typeof value !== "string") return fallback;
      try {
        const url = new URL(value);
        return ALLOWED_ORIGINS.includes(url.origin) ? url.toString() : fallback;
      } catch {
        return fallback;
      }
    };
    const successUrl = safeUrl(body?.successUrl, "#premium-success");
    const cancelUrl = safeUrl(body?.cancelUrl, "#premium-cancelled");

    const { data: profile } = await supabase
      .from("profiles")
      .select("stripe_customer_id,plan")
      .eq("id", user.id)
      .maybeSingle();

    if (profile?.plan === "premium" || profile?.plan === "admin") {
      return new Response(JSON.stringify({ error: "Already premium" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    let customerId = profile?.stripe_customer_id || undefined;

    // A customer ID saved in Supabase may belong to a different Stripe mode
    // (test/live), or the Stripe customer may have been deleted. Verify it
    // before using it; create a replacement only when it is missing/deleted.
    if (customerId) {
      try {
        const existingCustomer = await stripe.customers.retrieve(customerId);
        if (existingCustomer.deleted) customerId = undefined;
      } catch (error) {
        const stripeError = error as { code?: string; statusCode?: number };
        if (stripeError.code === "resource_missing" || stripeError.statusCode === 404) {
          customerId = undefined;
        } else {
          throw error;
        }
      }
    }

    if (!customerId) {
      const customer = await stripe.customers.create({
        email: user.email || undefined,
        name: user.user_metadata?.full_name || undefined,
        metadata: { user_id: user.id },
      });
      customerId = customer.id;
    }

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    const createCheckoutSession = (customer: string) => stripe.checkout.sessions.create({
      mode: "subscription",
      customer,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      client_reference_id: user.id,
      metadata: { user_id: user.id },
      subscription_data: { metadata: { user_id: user.id } },
      allow_promotion_codes: true,
      // Stripe turns Managed Payments (Stripe = seller of record, adds its own tax line and +3.5% fee) on by default.
      // Vorthink sells as itself, so keep it off. Tax is also left off (no automatic_tax) because the seller is tax-exempt.
      ...({ managed_payments: { enabled: false } } as Record<string, unknown>),
    });

    let session;
    try {
      session = await createCheckoutSession(customerId);
    } catch (error) {
      // Extra safeguard: if Stripe rejects the saved customer during Checkout,
      // create a fresh customer and retry exactly once for resource_missing.
      const stripeError = error as { code?: string; statusCode?: number; param?: string };
      if (stripeError.code !== "resource_missing" || stripeError.param !== "customer") {
        throw error;
      }

      const replacementCustomer = await stripe.customers.create({
        email: user.email || undefined,
        name: user.user_metadata?.full_name || undefined,
        metadata: { user_id: user.id },
      });
      customerId = replacementCustomer.id;

      const { error: profileUpdateError } = await admin.from("profiles").update({
        stripe_customer_id: customerId,
        updated_at: new Date().toISOString(),
      }).eq("id", user.id);
      if (profileUpdateError) throw profileUpdateError;

      session = await createCheckoutSession(customerId);
    }

    const { error: profileUpdateError } = await admin.from("profiles").update({
      stripe_customer_id: customerId,
      updated_at: new Date().toISOString(),
    }).eq("id", user.id);
    if (profileUpdateError) throw profileUpdateError;

    return new Response(JSON.stringify({ url: session.url }), {
      status: 200,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (error) {
    console.error(error);
    return new Response(JSON.stringify({ error: error instanceof Error ? error.message : "Checkout failed" }), {
      status: 400,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
