import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, 'Content-Type': 'application/json' },
  });

const NET_FEE_RATE = 0.15;
const MIN_PAYOUT_AMOUNT = 500;

// Mapping mode app → UnitechPay
// L'app envoie: wave, orange_money, free_money, expresso, wizall
// UnitechPay attend: wave, orange (Sénégal) ou intl + country/operator
function mapPayoutMode(appMode: string): {
  method: string;
  country?: string;
  operator?: string;
} {
  const m = appMode.toLowerCase();
  if (m === 'wave') return { method: 'wave' };
  if (m === 'orange_money' || m === 'orange') return { method: 'orange' };
  // Autres opérateurs sénégalais (free, expresso, wizall) → intl n'est pas adapté,
  // on les traite en "wave" ou "orange" selon le réseau. À ajuster selon UnitechPay.
  // Pour l'instant, on refuse explicitement les modes non supportés en auto.
  if (m === 'free_money' || m === 'expresso' || m === 'wizall') {
    return { method: 'UNSUPPORTED' };
  }
  return { method: 'UNSUPPORTED' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });

  try {
    const { amount, payout_mode, payout_account } = await req.json();
    const authHeader = req.headers.get('Authorization') ?? '';

    // 1. Vérifier l'utilisateur connecté
    const userClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } }
    );

    const { data: { user }, error: authError } = await userClient.auth.getUser();
    if (authError || !user) {
      return json({ error: 'Non authentifié' }, 401);
    }

    // 2. Validation des paramètres
    const montant = Math.round(Number(amount));
    const compte = String(payout_account ?? '').replace(/\D/g, '');

    if (!montant || montant < MIN_PAYOUT_AMOUNT) {
      return json({ error: `Le montant minimum de retrait est ${MIN_PAYOUT_AMOUNT} CFA` }, 400);
    }
    if (!/^\d{9}$/.test(compte)) {
      return json({ error: 'Numéro de téléphone invalide (9 chiffres sans indicatif)' }, 400);
    }

    const mapped = mapPayoutMode(String(payout_mode ?? ''));
    if (mapped.method === 'UNSUPPORTED') {
      return json({
        error: `Mode de retrait "${payout_mode}" non supporté pour le retrait automatique. Utilisez Wave ou Orange Money, ou contactez le support.`,
      }, 400);
    }

    // 3. Client admin pour lire bookings / payout_requests
    const adminClient = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
    );

    // 4. Calculer le solde disponible (même logique que le frontend)
    const { data: bookings, error: bookingsError } = await adminClient
      .from('bookings')
      .select('status, service_price, net_amount')
      .eq('salon_user_id', user.id);

    if (bookingsError) {
      console.error('Erreur chargement bookings:', bookingsError);
      return json({ error: 'Impossible de calculer le solde' }, 500);
    }

    const totalNetRevenue = (bookings ?? [])
      .filter((b: any) => b.status === 'done' || b.status === 'completed')
      .reduce((sum: number, b: any) => {
        const net = b.net_amount ?? Math.round(b.service_price * (1 - NET_FEE_RATE));
        return sum + net;
      }, 0);

    const { data: payoutRequests, error: payoutsError } = await adminClient
      .from('payout_requests')
      .select('amount, status')
      .eq('user_id', user.id);

    if (payoutsError) {
      console.error('Erreur chargement payout_requests:', payoutsError);
      return json({ error: 'Impossible de calculer le solde' }, 500);
    }

    const takenOrInFlight = (payoutRequests ?? [])
      .filter((p: any) => p.status !== 'failed')
      .reduce((sum: number, p: any) => sum + Number(p.amount), 0);

    const availableBalance = Math.max(0, totalNetRevenue - takenOrInFlight);

    if (montant > availableBalance) {
      return json({
        error: `Solde insuffisant. Disponible: ${availableBalance.toLocaleString()} CFA`,
      }, 400);
    }

    // 5. Créer l'enregistrement payout_requests en statut "created"
    const localRef = `payout_${user.id}_${Date.now()}`;

    const { data: payoutRow, error: insertError } = await adminClient
      .from('payout_requests')
      .insert({
        user_id: user.id,
        amount: montant,
        payout_mode,
        payout_account: compte,
        status: 'created',
        transaction_id: localRef,
        requested_at: new Date().toISOString(),
      })
      .select()
      .single();

    if (insertError) {
      console.error('Erreur insertion payout_requests:', insertError);
      return json({ error: 'Erreur lors de la création de la demande de retrait' }, 500);
    }

    // 6. Appel API UnitechPay : POST /api?action=withdraw_funds
    const UNITECHPAY_BASE = Deno.env.get('UNITECHPAY_BASE_URL') ?? 'https://api.unitech.sn';
    const UNITECHPAY_API_KEY = Deno.env.get('UNITECHPAY_API_KEY') ?? '';
    const url = `${UNITECHPAY_BASE}/api?action=withdraw_funds`;

    const unitechBody: Record<string, unknown> = {
      amount: montant,
      method: mapped.method,
      account: compte,
    };
    if (mapped.method === 'intl') {
      if (mapped.country) unitechBody.country = mapped.country;
      if (mapped.operator) unitechBody.operator = mapped.operator;
    }

    let unitechRes: Response;
    try {
      unitechRes = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${UNITECHPAY_API_KEY}`,
        },
        body: JSON.stringify(unitechBody),
      });
    } catch (fetchErr) {
      console.error('Erreur réseau UnitechPay:', fetchErr);
      await adminClient
        .from('payout_requests')
        .update({
          status: 'failed',
          response_text: `Erreur réseau: ${(fetchErr as Error).message}`,
          completed_at: new Date().toISOString(),
        })
        .eq('id', payoutRow.id);

      return json({ error: 'Impossible de contacter UnitechPay' }, 502);
    }

    const unitechText = await unitechRes.text();
    let unitechData: any = {};
    try {
      unitechData = unitechText ? JSON.parse(unitechText) : {};
    } catch {
      unitechData = { raw: unitechText };
    }

    // UnitechPay peut renvoyer 200 avec success:false → vérifier les deux
    const isSuccess = unitechRes.ok && unitechData?.success === true;

    if (!isSuccess) {
      console.error('Erreur UnitechPay:', unitechRes.status, unitechData);
      await adminClient
        .from('payout_requests')
        .update({
          status: 'failed',
          response_text:
            unitechData?.message ??
            unitechData?.error ??
            unitechText ??
            'Échec UnitechPay',
          completed_at: new Date().toISOString(),
        })
        .eq('id', payoutRow.id);

      return json({
        error: unitechData?.message ?? 'Échec du payout UnitechPay',
        details: unitechData,
      }, 502);
    }

    // 7. Succès : mettre à jour payout_requests
    const data = unitechData.data ?? {};
    await adminClient
      .from('payout_requests')
      .update({
        status: 'success',
        provider_ref: data.reference ?? data.withdrawal_id ?? null,
        response_text: unitechText,
        completed_at: new Date().toISOString(),
      })
      .eq('id', payoutRow.id);

    return json({
      status: 'success',
      success: true,
      reference: data.reference ?? localRef,
      withdrawal_id: data.withdrawal_id ?? null,
      net_amount: data.net_amount ?? null,
      commission: data.commission ?? null,
      message: 'Retrait effectué avec succès',
    });
  } catch (e) {
    console.error('Erreur payout:', e);
    return json({ error: (e as Error).message }, 500);
  }
});
