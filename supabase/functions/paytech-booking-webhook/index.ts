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

    const token = params.get("token") || "";
    const typeEvent = params.get("type_event") || "";
    const customField = params.get("custom_field") || "";
    const apiKeySha = params.get("api_key_sha256") || "";
    const apiSecretSha = params.get("api_secret_sha256") || "";

    const PAYTECH_API_KEY = Deno.env.get("PAYTECH_API_KEY")!;
    const PAYTECH_API_SECRET = Deno.env.get("PAYTECH_API_SECRET")!;

    const expectedKeySha = await sha256(PAYTECH_API_KEY);
    const expectedSecretSha = await sha256(PAYTECH_API_SECRET);

    if (apiKeySha !== expectedKeySha || apiSecretSha !== expectedSecretSha) {
      console.error("[PAYTECH WEBHOOK] Signature invalide");
      return new Response("Signature invalide", { status: 401 });
    }

    let metadata: { request_id?: string } = {};
    try { metadata = JSON.parse(customField); } catch {}

    const requestId = metadata.request_id;
    if (!requestId) return new Response("request_id manquant", { status: 400 });

    const admin = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
      { auth: { persistSession: false, autoRefreshToken: false } }
    );

    if (typeEvent === "sale_complete") {
      const { data: request } = await admin
        .from("booking_requests")
        .select("id, payment_status, salon_user_id, service_name, service_price, client_name, client_phone, booking_date, booking_time, barber_id, barber_name")
        .eq("id", requestId)
        .single();

      if (!request) return new Response("Demande introuvable", { status: 404 });
      if (request.payment_status === "paid") return new Response("Déjà payé", { status: 200 });

      const { data: booking, error: bookingError } = await admin
        .from("bookings")
        .insert({
          request_id: requestId,
          salon_user_id: request.salon_user_id,
          client_name: request.client_name,
          client_phone: request.client_phone,
          service_name: request.service_name,
          service_price: request.service_price,
          barber_id: request.barber_id,
          barber_name: request.barber_name,
          booking_date: request.booking_date,
          booking_time: request.booking_time,
          status: "confirmed",
          payment_status: "paid",
          ticket_number: `LC-${Date.now().toString().slice(-8)}`,
          net_amount: Math.round(request.service_price * 0.85),
        })
        .select()
        .single();

      if (bookingError) {
        console.error("[PAYTECH WEBHOOK] Erreur création booking:", bookingError);
        return new Response("Erreur création réservation", { status: 500 });
      }

      await admin
        .from("booking_requests")
        .update({ payment_status: "paid", request_status: "confirmed" })
        .eq("id", requestId);

      console.log("[PAYTECH WEBHOOK] Réservation confirmée:", booking.id);
    } 
    else if (typeEvent === "sale_canceled" || typeEvent === "sale_failed") {
      await admin
        .from("booking_requests")
        .update({ payment_status: "failed", request_status: "cancelled" })
        .eq("id", requestId);
      console.log("[PAYTECH WEBHOOK] Paiement échoué pour:", requestId);
    }

    return new Response("ok", { status: 200 });

  } catch (error) {
    console.error("[PAYTECH WEBHOOK] Erreur:", error);
    return new Response("Erreur interne", { status: 500 });
  }
});
