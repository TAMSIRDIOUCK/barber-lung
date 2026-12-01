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
    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return jsonResponse(req, { error: "Auth requise" }, 401);

    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const PAYTECH_API_KEY = Deno.env.get("PAYTECH_API_KEY")!;
    const PAYTECH_API_SECRET = Deno.env.get("PAYTECH_API_SECRET")!;

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user } } = await userClient.auth.getUser();
    if (!user) return jsonResponse(req, { error: "Session invalide" }, 401);

    const { amount, payout_mode, payout_account } = await req.json();

    if (!amount || amount < 500) return jsonResponse(req, { error: "Montant minimum 500 CFA" }, 400);
    if (!payout_account) return jsonResponse(req, { error: "Numéro de retrait requis" }, 400);

    const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: payout, error: insertError } = await admin
      .from("payout_requests")
      .insert({
        user_id: user.id,
        amount: Number(amount),
        payout_mode,
        payout_account,
        status: "pending",
      })
      .select()
      .single();

    if (insertError) throw insertError;
    
    const payoutRes = await fetch("https://paytech.sn/api/payment/send-payment", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "API_KEY": PAYTECH_API_KEY,
        "API_SECRET": PAYTECH_API_SECRET,
      },
      body: JSON.stringify({
        amount: Number(amount),
        currency: "XOF",
        ref_command: `PAYOUT-${payout.id}-${Date.now()}`,
        command_name: `Retrait LA COUPE`,
        payout_mode: payout_mode,
        payout_account: payout_account,
        ipn_url: `${SUPABASE_URL}/functions/v1/paytech-payout-webhook`,
      }),
    });

    const payoutData = await payoutRes.json();

    if (!payoutRes.ok || payoutData.success !== 1) {
      await admin.from("payout_requests").update({ 
        status: "failed", 
        response_text: JSON.stringify(payoutData) 
      }).eq("id", payout.id);

      return jsonResponse(req, { 
        error: payoutData.message || "PayTech a refusé le retrait",
        details: payoutData 
      }, 502);
    }

    await admin.from("payout_requests").update({
      status: "processing",
      provider_ref: payoutData.token || payoutData.reference,
    }).eq("id", payout.id);

    return jsonResponse(req, {
      success: true,
      status: "processing",
      payout_id: payout.id,
    });

  } catch (error: any) {
    console.error("[PAYTECH PAYOUT] Erreur:", error);
    return jsonResponse(req, { error: error.message || "Erreur interne" }, 500);
  }
});
