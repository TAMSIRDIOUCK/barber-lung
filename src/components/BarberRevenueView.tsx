// src/components/BarberRevenueView.tsx
import { useState, useEffect, useCallback } from 'react';
import { Check, X, Loader2, Store, MailOpen, TrendingUp, CalendarCheck, Scissors } from 'lucide-react';
import { supabase } from '../lib/supabase';

type Period = 'day' | 'month' | 'year' | 'all';

interface Invitation {
  id: string;
  barber_id?: string;
  barber_user_id?: string;
  salon_user_id: string;
  status: string;
  commission_rate?: number | null;
  barberName: string;
  salonName: string;
}

interface Cut {
  id: string;
  amount: number;
  service: string;
  date: string;
  invitationId: string;
}

interface Props {
  barberProfileId: string;
  showToast?: (msg: string) => void;
  hasSubscription: boolean;
  onSubscribe: () => void;
}

const PERIODS: { id: Period; label: string }[] = [
  { id: 'day', label: "Aujourd'hui" },
  { id: 'month', label: 'Ce mois' },
  { id: 'year', label: 'Cette année' },
  { id: 'all', label: 'Tout' },
];

const PAGE_SIZE = 1000;

const formatCFA = (n: number) => `${Math.round(n).toLocaleString('fr-FR')} CFA`;

const inPeriod = (date: string, period: Period) => {
  if (period === 'all') return true;
  const d = new Date(date);
  const now = new Date();
  if (d.getFullYear() !== now.getFullYear()) return false;
  if (period === 'year') return true;
  if (d.getMonth() !== now.getMonth()) return false;
  return period === 'month' || d.getDate() === now.getDate();
};

async function fetchCuts(inv: Invitation): Promise<Cut[]> {
  const cuts: Cut[] = [];
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from('transactions')
      .select('id, amount, service_name, transaction_date_sec')
      .eq('user_id', inv.salon_user_id)
      .eq('barber_name', inv.barberName)
      .order('transaction_date_sec', { ascending: false })
      .order('id')
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    (data || []).forEach((t: any) =>
      cuts.push({
        id: String(t.id),
        amount: Number(t.amount) || 0,
        service: t.service_name || 'Prestation',
        date: t.transaction_date_sec,
        invitationId: inv.id,
      })
    );
    if (!data || data.length < PAGE_SIZE) return cuts;
  }
}

export function BarberRevenueView({ barberProfileId, showToast, hasSubscription, onSubscribe }: Props) {
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [cuts, setCuts] = useState<Cut[]>([]);
  const [bookingDates, setBookingDates] = useState<string[]>([]);
  const [period, setPeriod] = useState<Period>('month');
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [code, setCode] = useState('');
  const [codeError, setCodeError] = useState('');
  const [creatingCode, setCreatingCode] = useState(false);
  const [barberPhoto, setBarberPhoto] = useState<string>('');

  // ✅ Lecture du code via RPC SECURITY DEFINER
  const loadCode = useCallback(async () => {
    try {
      const { data, error: rpcError } = await supabase.rpc('get_my_barber_code');
      if (rpcError) return;
      if (data && String(data).trim().length > 0) {
        setCode(String(data));
      }
    } catch {
      // ignore
    }
  }, []);

  const createCode = async () => {
    setCodeError('');
    setCreatingCode(true);
    try {
      const { data, error: rpcError } = await supabase.rpc('generate_my_barber_code');
      if (rpcError || !data) {
        setCodeError("Le code n'a pas pu être créé. Réessayez.");
      } else {
        setCode(String(data));
      }
    } catch {
      setCodeError("Le code n'a pas pu être créé. Réessayez.");
    } finally {
      setCreatingCode(false);
    }
  };

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // 1. Invitations par barber_user_id
      const { data, error: invError } = await supabase
        .from('barber_invitations')
        .select('*, barbers(name, photo)')
        .eq('barber_user_id', barberProfileId)
        .in('status', ['pending', 'active']);

      let rows: any[] = [];
      if (!invError && data) {
        rows = data as any[];
      } else if (invError) {
        console.warn('[BarberRevenueView] barber_invitations:', invError);
      }

      // 2. ✅ Fallback : si aucune invitation, chercher dans barbers (barber_user_id)
      if (rows.length === 0) {
        const { data: bRows, error: bErr } = await supabase
          .from('barbers')
          .select('id, name, photo, user_id, barber_user_id')
          .eq('barber_user_id', barberProfileId);

        if (!bErr && bRows && bRows.length > 0) {
          rows = (bRows as any[]).map((b) => ({
            id: `fallback-${b.id}`,
            barber_id: b.id,
            barber_user_id: barberProfileId,
            salon_user_id: b.user_id,
            status: 'active',
            barbers: { name: b.name, photo: b.photo },
          }));
        }
      }

      // 3. Noms des salons
      const salonNames: Record<string, string> = {};
      const salonIds = [...new Set(rows.map((r) => r.salon_user_id).filter(Boolean))];
      if (salonIds.length > 0) {
        const { data: salons } = await supabase
          .from('profiles_v3')
          .select('id, salon_name, full_name')
          .in('id', salonIds);
        (salons || []).forEach((s: any) => {
          salonNames[s.id] = s.salon_name || s.full_name || 'Salon';
        });
      }

      const list: Invitation[] = rows.map((r) => {
        const barber = Array.isArray(r.barbers) ? r.barbers[0] : r.barbers;
        return {
          ...r,
          barberName: barber?.name ?? '',
          salonName: salonNames[r.salon_user_id] || 'Salon',
        };
      });
      setInvitations(list);

      // 4. Photo du barber
      try {
        const { data: barberRow } = await supabase
          .from('barbers')
          .select('photo')
          .eq('barber_user_id', barberProfileId)
          .maybeSingle();
        if (barberRow?.photo) setBarberPhoto(barberRow.photo);
      } catch {
        // ignore
      }

      // 5. Coupes via transactions
      const active = list.filter((i) => i.status === 'active');
      setCuts((await Promise.all(active.map(fetchCuts))).flat());

      // 6. Réservations
      if (active.length > 0) {
        const barberIds = active.map((i) => i.barber_id).filter(Boolean) as string[];
        let bookings: any[] = [];
        if (barberIds.length > 0) {
          const { data: bk, error: bkError } = await supabase
            .from('bookings')
            .select('id, created_at, status, barber_id')
            .in('barber_id', barberIds)
            .eq('status', 'confirmed');
          if (!bkError && bk) bookings = bk;
        }
        setBookingDates((bookings || []).map((b: any) => b.created_at));
      } else {
        setBookingDates([]);
      }
    } catch (e) {
      console.error('BarberRevenueView :', e);
      setError('Impossible de charger vos revenus.');
    } finally {
      setLoading(false);
    }
  }, [barberProfileId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { loadCode(); }, [loadCode]);

  const respond = async (inv: Invitation, accept: boolean) => {
    setBusyId(inv.id);
    setError('');
    try {
      const { data, error: upError } = await supabase
        .from('barber_invitations')
        .update({ status: accept ? 'active' : 'rejected' })
        .eq('id', inv.id)
        .select('id');
      if (upError) throw upError;
      if (!data || data.length === 0) throw new Error('Aucune ligne modifiée');
      showToast?.(accept ? 'Invitation acceptée' : 'Invitation refusée');
      await load();
    } catch (e) {
      console.error(e);
      setError("Votre réponse n'a pas été enregistrée. Réessayez.");
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-10">
        <Loader2 className="w-6 h-6 text-zinc-500 animate-spin" />
      </div>
    );
  }

  const pending = invitations.filter((i) => i.status === 'pending');
  const active = invitations.filter((i) => i.status === 'active');
  const shown = cuts
    .filter((c) => inPeriod(c.date, period))
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
  const total = shown.reduce((s, c) => s + c.amount, 0);
  const bookingCount = bookingDates.filter((d) => inPeriod(d, period)).length;

  const hasRate = active.some((i) => i.commission_rate != null);
  const share = shown.reduce((s, c) => {
    const rate = Number(active.find((i) => i.id === c.invitationId)?.commission_rate ?? 0);
    return s + (c.amount * rate) / 100;
  }, 0);

  return (
    <div className="space-y-5">
      <h2 className="text-white text-2xl font-bold">Mes revenus</h2>

      {error && (
        <div className="bg-red-950/40 border border-red-800 rounded-xl p-3 text-sm text-red-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button onClick={load} className="font-bold underline">Réessayer</button>
        </div>
      )}

      {/* Code */}
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4">
        <p className="text-white font-semibold">Mon code d'invitation</p>
        <p className="text-zinc-400 text-sm mb-3">Donnez ce code à votre salon pour qu'il vous invite.</p>
        {code ? (
          <p className="text-white text-2xl font-bold tracking-widest text-center select-all">{code}</p>
        ) : (
          <button
            onClick={createCode}
            disabled={creatingCode}
            className="w-full bg-white text-black py-2 rounded-lg font-bold disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {creatingCode ? 'Création...' : 'Créer mon code'}
          </button>
        )}
        {codeError && <p className="text-red-400 text-sm mt-2">{codeError}</p>}
        <button onClick={() => { load(); loadCode(); }} className="text-zinc-400 text-xs underline mt-3">
          Actualiser les invitations
        </button>
      </div>

      {pending.map((inv) => (
        <div key={inv.id} className="bg-amber-950/40 border border-amber-700/50 rounded-2xl p-4">
          <p className="text-white font-semibold">{inv.salonName} vous invite</p>
          <p className="text-zinc-400 text-sm mb-3">Acceptez pour voir vos revenus dans ce salon.</p>
          <div className="flex gap-2">
            <button
              onClick={() => respond(inv, true)}
              disabled={busyId !== null}
              className="flex-1 flex items-center justify-center gap-2 bg-emerald-600 text-white py-2 rounded-lg font-bold disabled:opacity-50"
            >
              {busyId === inv.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              Accepter
            </button>
            <button
              onClick={() => respond(inv, false)}
              disabled={busyId !== null}
              className="flex-1 flex items-center justify-center gap-2 bg-zinc-800 text-zinc-300 py-2 rounded-lg font-bold disabled:opacity-50"
            >
              <X className="w-4 h-4" /> Refuser
            </button>
          </div>
        </div>
      ))}

      {invitations.length === 0 && !error && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center">
          <MailOpen className="w-10 h-10 text-zinc-600 mx-auto mb-2" />
          <p className="text-zinc-300 text-sm font-semibold">Aucune invitation</p>
          <p className="text-zinc-500 text-xs mt-1">Créez votre code et donnez-le à votre salon.</p>
        </div>
      )}

      {!hasSubscription && (
        <div className="bg-yellow-950 border border-yellow-700 rounded-2xl p-4 text-center">
          <p className="text-yellow-200 text-sm mb-3">Activez votre abonnement pour voir vos revenus.</p>
          <button onClick={onSubscribe} className="bg-white text-black px-4 py-2 rounded-lg font-bold">
            S'abonner
          </button>
        </div>
      )}

      {hasSubscription && active.length > 0 && (
        <>
          <div className="flex items-center gap-3">
            {barberPhoto ? (
              <img src={barberPhoto} alt="Photo" className="w-10 h-10 rounded-full object-cover border border-zinc-700" />
            ) : (
              <div className="w-10 h-10 rounded-full bg-zinc-800 flex items-center justify-center">
                <Scissors className="w-5 h-5 text-zinc-400" />
              </div>
            )}
            <p className="text-zinc-400 text-sm flex items-center gap-2">
              <Store className="w-4 h-4" /> {active.map((i) => i.salonName).join(', ')}
            </p>
          </div>

          <div className="grid grid-cols-4 gap-1 bg-zinc-900 p-1 rounded-xl">
            {PERIODS.map((p) => (
              <button
                key={p.id}
                onClick={() => setPeriod(p.id)}
                className={`py-2 rounded-lg text-xs font-semibold ${
                  period === p.id ? 'bg-white text-black' : 'text-zinc-400'
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="bg-green-950 border border-green-700 rounded-2xl p-4">
              <p className="text-green-200 text-sm flex items-center gap-1">
                <TrendingUp className="w-4 h-4" /> Revenus générés
              </p>
              <p className="text-white text-3xl font-bold">{formatCFA(total)}</p>
              {hasRate && <p className="text-green-300 text-sm mt-1">Ma part : {formatCFA(share)}</p>}
            </div>

            <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4 flex flex-col justify-between">
              <p className="text-zinc-400 text-xs flex items-center gap-1">
                <CalendarCheck className="w-4 h-4" /> Réservations confirmées
              </p>
              <p className="text-white text-3xl font-bold">{bookingCount}</p>
            </div>
          </div>

          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4">
            <p className="text-zinc-400 text-xs mb-1">Coupes / Prestations</p>
            <p className="text-white text-xl font-bold">{shown.length}</p>
          </div>

          <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4">
            <h3 className="text-white font-bold text-sm mb-3">Détail des prestations</h3>
            {shown.length === 0 ? (
              <p className="text-zinc-500 text-sm">Aucune prestation sur cette période.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto">
                {shown.map((c) => (
                  <div key={`${c.invitationId}-${c.id}`} className="flex justify-between gap-3 text-sm border-b border-zinc-800 pb-2 last:border-0">
                    <div className="min-w-0">
                      <p className="text-white truncate">{c.service}</p>
                      <p className="text-zinc-500 text-xs">{new Date(c.date).toLocaleString('fr-FR')}</p>
                    </div>
                    <p className="text-white font-bold whitespace-nowrap">{formatCFA(c.amount)}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}