import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

async function sha256(message: string): Promise<string> {
  const msgBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest("SHA-256", msgBuffer);
  return Array.from(new Uint8Array(hashBuffer)).map(b => b.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") return new Response("Method not allowed", { status: 405 });

  try {
    const rawBody = await req.text();
    const params = new URLSearchParams(rawBody);

    const apiKeySha = params.get("api_key_sha256") || "";
    const apiSecretSha = params.get("api_secret_sha256") || "";
    const typeEvent = params.get("type_event") || "";
    const refCommand = params.get("ref_command") || "";

    const PAYTECH_API_KEY = Deno.env.get("PAYTECH_API_KEY")!;
    const PAYTECH_API_SECRET = Deno.env.get("PAYTECH_API_SECRET")!;

    const expectedKeySha = await sha256(PAYTECH_API_KEY);
    const expectedSecretSha = await sha256(PAYTECH_API_SECRET);

    if (apiKeySha !== expectedKeySha || apiSecretSha !== expectedSecretSha) {
      return new Response("Signature invalide", { status: 401 });
    }

    const payoutId = refCommand.split("-")[1];
    if (!payoutId) return new Response("ref_command invalide", { status: 400 });

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    if (typeEvent === "transfer_success" || typeEvent === "payout_success") {
      await admin.from("payout_requests").update({
        status: "success",
        completed_at: new Date().toISOString(),
      }).eq("id", payoutId);
    } else if (typeEvent === "transfer_failed" || typeEvent === "payout_failed") {
      await admin.from("payout_requests").update({
        status: "failed",
        response_text: rawBody,
      }).eq("id", payoutId);
    }

    return new Response("ok", { status: 200 });

  } catch (error) {
    console.error("[PAYTECH PAYOUT WEBHOOK] Erreur:", error);
    return new Response("Erreur interne", { status: 500 });
  }
});
