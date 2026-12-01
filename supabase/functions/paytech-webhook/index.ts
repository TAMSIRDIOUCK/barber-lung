import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

Deno.serve(async (req: Request) => {
  if (req.method !== "POST") {
    return new Response("Method not allowed", { status: 405 });
  }

  try {
    // ✅ Lire le corps brut (PayTech envoie du x-www-form-urlencoded)
    const rawBody = await req.text();

    console.log("[PAYTECH WEBHOOK] Corps brut reçu:", rawBody);

    const params = new URLSearchParams(rawBody);
    
    const token = params.get("token") || "";
    const apiKeySha = params.get("api_key_sha256") || "";
    const apiSecretSha = params.get("api_secret_sha256") || "";
    const typeEvent = params.get("type_event") || "";
    const customField = params.get("custom_field") || "";

    console.log("[PAYTECH WEBHOOK] Données parsées:", {
        token,
        typeEvent,
        customField
    });

    // Validation de l'authenticité (SHA-256 des clés)
    const PAYTECH_API_KEY = Deno.env.get("PAYTECH_API_KEY")!;
    const PAYTECH_API_SECRET = Deno.env.get("PAYTECH_API_SECRET")!;

    async function sha256(message: string) {
        const msgBuffer = new TextEncoder().encode(message);
        const hashBuffer = await crypto.subtle.digest('SHA-256', msgBuffer);
        const hashArray = Array.from(new Uint8Array(hashBuffer));
        return hashArray.map(b => b.toString(16).padStart(2, '0')).join('');
    }

    const expectedApiKeySha = await sha256(PAYTECH_API_KEY);
    const expectedApiSecretSha = await sha256(PAYTECH_API_SECRET);

    if (apiKeySha !== expectedApiKeySha || apiSecretSha !== expectedApiSecretSha) {
        console.error("[PAYTECH WEBHOOK] Signature invalide");
        return new Response("Signature invalide", { status: 401 });
    }

    // Extraire le subscription_id depuis custom_field
    let subscriptionId: string | null = null;
    try {
        const customData = JSON.parse(customField);
        subscriptionId = customData.subscription_id;
    } catch (e) {
        console.error("[PAYTECH WEBHOOK] Erreur parsing custom_field:", e);
    }

    if (!subscriptionId) {
        console.error("[PAYTECH WEBHOOK] subscription_id manquant");
        return new Response("Subscription ID manquant", { status: 400 });
    }

    const admin = createClient(
        Deno.env.get("SUPABASE_URL")!,
        Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
        { auth: { persistSession: false, autoRefreshToken: false } }
    );

    const { data: sub } = await admin
        .from("subscriptions")
        .select("id, status, plan_id")
        .eq("id", subscriptionId)
        .single();

    if (!sub) {
        console.error("[PAYTECH WEBHOOK] Abonnement introuvable:", subscriptionId);
        return new Response("Abonnement introuvable", { status: 404 });
    }

    // PayTech envoie 'sale_complete' pour un succès
    if (typeEvent === "sale_complete") {
        if (sub.status === "active") {
            return new Response("ok - already active");
        }

        const { data: plan } = await admin
            .from("subscription_plans")
            .select("duration_days")
            .eq("id", sub.plan_id)
            .single();

        const start = new Date();
        const end = new Date(start.getTime() + (plan?.duration_days ?? 30) * 86400000).toISOString();

        // Activer l'abonnement
        const { error: subErr } = await admin.from("subscriptions").update({
            status: "active",
            start_date: start.toISOString(),
            end_date: end,
            expires_at: end,
        }).eq("id", sub.id);

        if (subErr) {
            console.error("[PAYTECH WEBHOOK] Erreur activation:", subErr.message);
            return new Response("Erreur activation", { status: 500 });
        }

        // Mettre à jour le paiement
        await admin.from("payments")
            .update({ status: "completed", provider_reference: token })
            .eq("subscription_id", sub.id)
            .eq("status", "pending");

        console.log("[PAYTECH WEBHOOK] Abonnement activé:", sub.id);
    } 
    // Gérer les échecs et annulations
    else if (typeEvent === "sale_canceled" || typeEvent === "sale_failed") {
        console.log("[PAYTECH WEBHOOK] Paiement échoué/annulé:", typeEvent);
        
        await admin.from("subscriptions")
            .update({ status: "cancelled" })
            .eq("id", sub.id);

        await admin.from("payments")
            .update({ status: "failed" })
            .eq("subscription_id", sub.id)
            .eq("status", "pending");
    }

    return new Response("ok");

  } catch (error: any) {
    console.error("[PAYTECH WEBHOOK] Erreur interne:", error.message);
    return new Response("Erreur interne", { status: 500 });
  }
});
