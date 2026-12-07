import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const ALLOWED_ORIGINS = ["https://barber-lunge.vercel.app", "http://localhost:5173"];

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

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 200, headers: corsFor(req) });
  if (req.method !== "POST") return jsonResponse(req, { error: "Méthode non autorisée" }, 405);

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const PAYTECH_API_KEY = Deno.env.get("PAYTECH_API_KEY")!;
    const PAYTECH_API_SECRET = Deno.env.get("PAYTECH_API_SECRET")!;

    const body = await req.json();
    const { request_id, phone, customer_name, description, slug } = body;

    if (!request_id) return jsonResponse(req, { error: "request_id manquant" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: request, error: reqError } = await admin
      .from("booking_requests")
      .select("id, service_price, service_name, salon_user_id, payment_status")
      .eq("id", request_id)
      .single();

    if (reqError || !request) return jsonResponse(req, { error: "Demande introuvable" }, 404);
    if (request.payment_status === "paid") return jsonResponse(req, { error: "Déjà payé" }, 400);

    const refCommand = `BOOK-${request.id}-${Date.now()}`;
    
    const paytechRes = await fetch("https://paytech.sn/api/payment/request-payment", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "API_KEY": PAYTECH_API_KEY,
        "API_SECRET": PAYTECH_API_SECRET,
      },
      body: JSON.stringify({
        item_name: description || request.service_name,
        item_price: Number(request.service_price),
        currency: "XOF",
        ref_command: refCommand,
        command_name: `Réservation ${request.service_name}`,
        env: "prod", // ✅ MODE PRODUCTION ACTIVÉ
        ipn_url: `${SUPABASE_URL}/functions/v1/paytech-booking-webhook`,
        success_url: `https://barber-lunge.vercel.app/booking/${slug || ""}?request_id=${request.id}`,
        cancel_url: `https://barber-lunge.vercel.app/booking/${slug || ""}`,
        custom_field: JSON.stringify({ request_id: request.id, phone }),
      }),
    });

    const paytechData = await paytechRes.json();

    if (!paytechRes.ok || paytechData.success !== 1 || !paytechData.redirect_url) {
      console.error("[PAYTECH] Refus:", paytechData);
      return jsonResponse(req, { error: "PayTech a refusé la création du paiement", details: paytechData }, 502);
    }

    await admin
      .from("booking_requests")
      .update({ payment_reference: paytechData.token })
      .eq("id", request.id);

    return jsonResponse(req, {
      success: true,
      checkout_url: paytechData.redirect_url,
      payment_reference: paytechData.token,
    });

  } catch (error) {
    console.error("[PAYTECH] Erreur interne:", error);
    return jsonResponse(req, { error: "Erreur interne" }, 500);
  }
});