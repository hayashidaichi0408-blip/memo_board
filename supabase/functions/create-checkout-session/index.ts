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

    const successUrl = typeof body?.successUrl === "string" ? body.successUrl : `${req.headers.get("origin") || "https://vorthink.vercel.app"}/#premium-success`;
    const cancelUrl = typeof body?.cancelUrl === "string" ? body.cancelUrl : `${req.headers.get("origin") || "https://vorthink.vercel.app"}/#premium-cancelled`;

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
    if (customerId) {
      try {
        const existingCustomer = await stripe.customers.retrieve(customerId);
        if (existingCustomer.deleted) customerId = undefined;
      } catch (error) {
        // A stale ID can remain in Supabase after a Stripe customer was deleted,
        // or when the Stripe mode/API key changed. Recreate only for missing IDs.
        const stripeError = error as { code?: string; raw?: { code?: string }; statusCode?: number };
        if (stripeError.code === "resource_missing" || stripeError.raw?.code === "resource_missing" || stripeError.statusCode === 404) {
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

    const session = await stripe.checkout.sessions.create({
      mode: "subscription",
      customer: customerId,
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: successUrl,
      cancel_url: cancelUrl,
      client_reference_id: user.id,
      metadata: { user_id: user.id },
      subscription_data: { metadata: { user_id: user.id } },
      allow_promotion_codes: true,
    });

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );
    await admin.from("profiles").update({
      stripe_customer_id: customerId,
      updated_at: new Date().toISOString(),
    }).eq("id", user.id);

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
