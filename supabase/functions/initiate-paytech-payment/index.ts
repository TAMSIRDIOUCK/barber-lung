import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = [
  "https://barber-lunge.vercel.app",
  "http://localhost:5173",
];

function corsFor(req: Request) {
  const origin = req.headers.get("Origin") ?? "";
  return {
    "Access-Control-Allow-Origin": ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0],
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
  };
}

function jsonResponse(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsFor(req), "Content-Type": "application/json" },
  });
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

Deno.serve(async (req: Request) => {
  const origin = req.headers.get("Origin") ?? "";
  
  if (req.method === "OPTIONS") {
    return new Response(null, { status: 200, headers: corsFor(req) });
  }

  if (req.method !== "POST") {
    return jsonResponse(req, { error: "Méthode non autorisée" }, 405);
  }

  if (origin && !ALLOWED_ORIGINS.includes(origin)) {
    return new Response("Origin not allowed", { status: 403, headers: { "Vary": "Origin" } });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL");
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY");
    const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
    const PAYTECH_API_KEY = Deno.env.get("PAYTECH_API_KEY");
    const PAYTECH_API_SECRET = Deno.env.get("PAYTECH_API_SECRET");

    if (!SUPABASE_URL || !ANON_KEY || !SERVICE_ROLE_KEY || !PAYTECH_API_KEY || !PAYTECH_API_SECRET) {
      return jsonResponse(req, { error: "Configuration serveur incomplète" }, 500);
    }

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) {
      return jsonResponse(req, { error: "Authentification requise" }, 401);
    }

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });

    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return jsonResponse(req, { error: "Session invalide" }, 401);
    }

    let body: Record<string, unknown>;
    try {
      const received: unknown = await req.json();
      if (!received || typeof received !== "object" || Array.isArray(received)) {
        return jsonResponse(req, { error: "Corps de requête invalide" }, 400);
      }
      body = received as Record<string, unknown>;
    } catch {
      return jsonResponse(req, { error: "Format JSON invalide" }, 400);
    }

    const rawSubscriptionId = body.subscription_id;
    const subscriptionId = typeof rawSubscriptionId === "string" ? rawSubscriptionId.trim()
      : typeof rawSubscriptionId === "number" ? String(rawSubscriptionId) : "";

    if (!subscriptionId) return jsonResponse(req, { error: "Identifiant d'abonnement invalide" }, 400);

    const rawPhone = typeof body.phone === "string" ? body.phone.trim() : "";
    if (!rawPhone) {
      return jsonResponse(req, { error: "Numéro de téléphone requis" }, 400);
    }

    const firstName = typeof body.firstName === "string" ? body.firstName.trim().slice(0, 50) : "";
    const lastName = typeof body.lastName === "string" ? body.lastName.trim().slice(0, 50) : "";
    const customerName = `${firstName} ${lastName}`.trim() || "Client LA COUPE";

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: sub, error: subError } = await admin
      .from("subscriptions")
      .select("id, user_id, status, plan_id")
      .eq("id", subscriptionId)
      .single();

    if (subError || !sub || sub.user_id !== user.id || sub.status !== "pending") {
      return jsonResponse(req, { error: "Abonnement invalide ou non autorisé" }, 400);
    }

    const { data: plan, error: planError } = await admin
      .from("subscription_plans")
      .select("name, price, is_free, is_active")
      .eq("id", sub.plan_id)
      .single();

    if (planError || !plan || !plan.is_active || plan.is_free || Number(plan.price) <= 0) {
      return jsonResponse(req, { error: "Formule indisponible" }, 400);
    }

    const customerEmail = user.email || (typeof body.email === "string" ? body.email.trim() : "");
    if (!customerEmail || !EMAIL_RE.test(customerEmail)) {
      return jsonResponse(req, { error: "Adresse email invalide" }, 400);
    }

    const safeOrigin = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];

    // ✅ MODE TEST ACTIVÉ POUR L'INTÉGRATION
    const paytechPayload = {
      item_name: `Abonnement ${plan.name} - LA COUPE`,
      item_price: Number(plan.price),
      currency: "XOF",
      ref_command: `SUB-${sub.id}-${Date.now()}`,
      command_name: `Abonnement ${plan.name}`,
      env: "test", // 👈 Passé de "prod" à "test" pour éviter le blocage KYC
      ipn_url: `${SUPABASE_URL}/functions/v1/paytech-webhook`,
      success_url: `${safeOrigin}/auth/callback`,
      cancel_url: `${safeOrigin}/subscribe`,
      custom_field: JSON.stringify({
        subscription_id: sub.id,
        user_id: user.id,
      }),
    };

    console.log("[PAYTECH] Envoi requête (mode test):", {
        subscription_id: sub.id,
        amount: plan.price,
        ref_command: paytechPayload.ref_command
    });

    const paytechRes = await fetch("https://paytech.sn/api/payment/request-payment", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "API_KEY": PAYTECH_API_KEY,
        "API_SECRET": PAYTECH_API_SECRET,
      },
      body: JSON.stringify(paytechPayload),
    });

    const paytechText = await paytechRes.text();
    let paytechData: any = {};
    try {
      paytechData = JSON.parse(paytechText);
    } catch {
      paytechData = { message: paytechText };
    }

    if (!paytechRes.ok || paytechData.success !== 1) {
      console.error("[PAYTECH] Refusé:", { status: paytechRes.status, data: paytechData });
      return jsonResponse(req, {
        error: "PayTech a refusé la création du paiement",
        details: paytechData,
      }, 502);
    }

    const token = paytechData.token;
    const redirectUrl = paytechData.redirect_url;

    if (token) {
      const { data: existingPay } = await admin
        .from("payments")
        .select("id")
        .eq("subscription_id", sub.id)
        .eq("status", "pending")
        .maybeSingle();

      if (existingPay) {
        await admin
          .from("payments")
          .update({ provider_reference: String(token) })
          .eq("id", existingPay.id);
      } else {
        await admin.from("payments").insert({
          user_id: user.id,
          subscription_id: sub.id,
          amount: plan.price,
          provider: "wave",
          status: "pending",
          provider_reference: String(token),
        });
      }
    }

    if (typeof redirectUrl === "string" && redirectUrl.trim()) {
      let safeUrl: URL | null = null;
      try {
        const parsed = new URL(redirectUrl.trim());
        if (parsed.protocol === "https:") {
          safeUrl = parsed;
        }
      } catch {
        safeUrl = null;
      }

      if (!safeUrl) {
        return jsonResponse(req, { error: "PayTech a retourné une URL invalide" }, 502);
      }

      console.log("[PAYTECH] Redirection générée:", safeUrl.toString());

      return jsonResponse(req, {
        success: true,
        checkout_url: safeUrl.toString(),
        payment_reference: token ? String(token) : null,
        payment_pending: true,
        amount: plan.price,
        currency: "XOF",
      });
    }

    return jsonResponse(req, { error: "PayTech n'a pas renvoyé d'URL de redirection" }, 502);

  } catch (error) {
    console.error("Erreur interne PayTech:", error);
    return jsonResponse(req, { error: "Erreur interne" }, 500);
  }
});