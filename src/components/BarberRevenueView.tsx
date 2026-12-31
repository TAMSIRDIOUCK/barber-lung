// src/components/BarberRevenueView.tsx
import { useState, useEffect, useCallback } from 'react';
import {
  Check, X, Loader2, Scissors, Store, TrendingUp,
  Calendar, Clock, MailOpen,
} from 'lucide-react';
import { supabase } from '../lib/supabase';

type Period = 'day' | 'month' | 'year' | 'all';

interface InviteRow {
  id: string;
  salon_id: string;
  barber_id: string;
  status: 'pending' | 'active' | 'rejected' | 'removed';
  commission_rate: number;
  invited_at: string;
  salon?: { id: string; full_name?: string | null; salon_name?: string | null; avatar_url?: string | null } | null;
}

interface BookingRow {
  id: string;
  salon_id?: string | null;
  barber_id?: string | null;
  total_price?: number | null;
  amount?: number | null;
  price?: number | null;
  created_at: string;
  service_name?: string | null;
  client_name?: string | null;
}

interface BarberRevenueViewProps {
  barberProfileId: string;
  showToast?: (msg: string) => void;
}

export function BarberRevenueView({ barberProfileId, showToast }: BarberRevenueViewProps) {
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [bookings, setBookings] = useState<BookingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [period, setPeriod] = useState<Period>('month');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: invData, error: invErr } = await supabase
        .from('salon_barbers')
        .select('*')
        .eq('barber_id', barberProfileId)
        .order('invited_at', { ascending: false });
      if (invErr) throw invErr;

      const list = (invData || []) as InviteRow[];
      const salonIds = list.map((i) => i.salon_id);
      const salonMap: Record<string, any> = {};
      if (salonIds.length > 0) {
        const { data: salons } = await supabase
          .from('profiles_v3')
          .select('id, full_name, salon_name, avatar_url')
          .in('id', salonIds);
        (salons || []).forEach((s: any) => { salonMap[s.id] = s; });
      }
      setInvites(list.map((i) => ({ ...i, salon: salonMap[i.salon_id] || null })));

      const { data: bkData, error: bkErr } = await supabase
        .from('bookings')
        .select('*')
        .eq('barber_id', barberProfileId)
        .order('created_at', { ascending: false })
        .limit(500);
      if (bkErr) setBookings([]);
      else setBookings((bkData || []) as BookingRow[]);
    } catch (e) {
      console.error('BarberRevenueView load error:', e);
      showToast?.('Erreur chargement');
    } finally {
      setLoading(false);
    }
  }, [barberProfileId, showToast]);

  useEffect(() => { load(); }, [load]);

  const respond = useCallback(async (invite: InviteRow, accept: boolean) => {
    setBusyId(invite.id);
    try {
      const { error } = await supabase
        .from('salon_barbers')
        .update({ status: accept ? 'active' : 'rejected', responded_at: new Date().toISOString() })
        .eq('id', invite.id);
      if (error) throw error;
      setInvites((prev) =>
        prev.map((i) => i.id === invite.id
          ? { ...i, status: accept ? 'active' : 'rejected', responded_at: new Date().toISOString() }
          : i)
      );
      showToast?.(accept ? 'Invitation acceptée' : 'Invitation refusée');
    } catch (e) {
      console.error(e);
      showToast?.('Erreur réponse');
    } finally {
      setBusyId(null);
    }
  }, [showToast]);

  const getAmount = (b: BookingRow): number =>
    Number(b.total_price ?? b.amount ?? b.price ?? 0) || 0;

  // ✅ Filtre des bookings selon la période
  const bookingsInPeriod = bookings.filter((b) => {
    const d = new Date(b.created_at);
    const now = new Date();
    if (period === 'day') {
      return d.toDateString() === now.toDateString();
    }
    if (period === 'month') {
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear();
    }
    if (period === 'year') {
      return d.getFullYear() === now.getFullYear();
    }
    return true;
  });

  const activeInvites = invites.filter((i) => i.status === 'active');
  const pendingInvites = invites.filter((i) => i.status === 'pending');

  const rateForSalon = (salonId?: string | null): number => {
    const inv = activeInvites.find((i) => i.salon_id === salonId);
    return inv ? Number(inv.commission_rate) : 0;
  };

  const totalCA = bookingsInPeriod.reduce((s, b) => s + getAmount(b), 0);
  const totalCommission = bookingsInPeriod.reduce(
    (s, b) => s + (getAmount(b) * rateForSalon(b.salon_id)) / 100,
    0
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="w-6 h-6 text-zinc-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* ═══ INVITATIONS EN ATTENTE ═══ */}
      {pendingInvites.length > 0 && (
        <div className="bg-amber-950/40 border border-amber-700/50 rounded-2xl p-4">
          <h3 className="text-amber-300 font-bold text-sm mb-3 flex items-center gap-2">
            <Clock className="w-4 h-4" /> Invitations en attente ({pendingInvites.length})
          </h3>
          <div className="space-y-2">
            {pendingInvites.map((inv) => (
              <div key={inv.id} className="flex items-center gap-3 bg-zinc-900/70 rounded-xl p-3">
                <div className="w-10 h-10 rounded-full bg-zinc-800 overflow-hidden flex-shrink-0">
                  {inv.salon?.avatar_url
                    ? <img src={inv.salon.avatar_url} alt="" className="w-full h-full object-cover" />
                    : <div className="w-full h-full flex items-center justify-center"><Store className="w-4 h-4 text-zinc-500" /></div>}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-semibold truncate">
                    {inv.salon?.salon_name || inv.salon?.full_name || 'Salon'}
                  </p>
                  <p className="text-zinc-500 text-[10px]">
                    Commission : <b className="text-emerald-400">{inv.commission_rate}%</b>
                  </p>
                </div>
                <div className="flex gap-1">
                  <button onClick={() => respond(inv, true)} disabled={busyId === inv.id}
                    className="p-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50" title="Accepter">
                    {busyId === inv.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  </button>
                  <button onClick={() => respond(inv, false)} disabled={busyId === inv.id}
                    className="p-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg disabled:opacity-50" title="Refuser">
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* ═══ PAS D'INVITATION DU TOUT ═══ */}
      {pendingInvites.length === 0 && activeInvites.length === 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 text-center">
          <MailOpen className="w-10 h-10 text-zinc-700 mx-auto mb-2" />
          <p className="text-zinc-400 text-sm font-semibold">Aucune invitation active</p>
          <p className="text-zinc-600 text-xs mt-1">
            Demandez à un salon de vous inviter pour recevoir des prestations.
          </p>
        </div>
      )}

      {/* ═══ SÉLECTEUR DE PÉRIODE ═══ */}
      <div className="flex items-center gap-2">
        <Calendar className="w-4 h-4 text-zinc-400" />
        {([
          { id: 'day', label: "Aujourd'hui" },
          { id: 'month', label: 'Ce mois' },
          { id: 'year', label: 'Cette année' },
          { id: 'all', label: 'Tout' },
        ] as { id: Period; label: string }[]).map((p) => (
          <button key={p.id} onClick={() => setPeriod(p.id)}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
              period === p.id ? 'bg-white text-black' : 'bg-zinc-800 text-zinc-400 hover:text-white'
            }`}>
            {p.label}
          </button>
        ))}
      </div>

      {/* ═══ KPIs ═══ */}
      <div className="grid grid-cols-2 gap-2">
        <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-3">
          <p className="text-zinc-400 text-[10px] uppercase tracking-wide">CA généré</p>
          <p className="text-white font-bold text-lg">{totalCA.toFixed(0)} FCFA</p>
        </div>
        <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-3">
          <p className="text-zinc-400 text-[10px] uppercase tracking-wide">Ma commission</p>
          <p className="text-emerald-400 font-bold text-lg">{totalCommission.toFixed(0)} FCFA</p>
        </div>
      </div>

      {/* ═══ SALONS ACTIFS ═══ */}
      {activeInvites.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4">
          <h3 className="text-white font-bold text-sm mb-3 flex items-center gap-2">
            <Scissors className="w-4 h-4 text-emerald-400" /> Mes salons
          </h3>
          <div className="space-y-2">
            {activeInvites.map((inv) => {
              const salonBookings = bookingsInPeriod.filter((b) => b.salon_id === inv.salon_id);
              const salonCA = salonBookings.reduce((s, b) => s + getAmount(b), 0);
              const salonCommission = (salonCA * Number(inv.commission_rate)) / 100;
              return (
                <div key={inv.id} className="bg-zinc-800/60 border border-zinc-700 rounded-xl p-3">
                  <div className="flex items-center gap-2">
                    <Store className="w-4 h-4 text-emerald-400" />
                    <p className="text-white text-sm font-semibold flex-1 truncate">
                      {inv.salon?.salon_name || inv.salon?.full_name || 'Salon'}
                    </p>
                    <span className="text-[10px] text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full">
                      {inv.commission_rate}%
                    </span>
                  </div>
                  <div className="flex items-center gap-4 mt-2 text-[11px]">
                    <span className="text-zinc-400">CA : <b className="text-white">{salonCA.toFixed(0)} FCFA</b></span>
                    <span className="text-zinc-400">Ma part : <b className="text-emerald-400">{salonCommission.toFixed(0)} FCFA</b></span>
                    <span className="text-zinc-500">{salonBookings.length} prestation{salonBookings.length > 1 ? 's' : ''}</span>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ═══ PRESTATIONS DE LA PÉRIODE ═══ */}
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4">
        <h3 className="text-white font-bold text-sm mb-3 flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-blue-400" /> Mes prestations ({bookingsInPeriod.length})
        </h3>
        {bookingsInPeriod.length === 0 ? (
          <p className="text-zinc-600 text-xs text-center py-3">Aucune prestation sur cette période</p>
        ) : (
          <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
            {bookingsInPeriod.map((b) => {
              const amount = getAmount(b);
              const rate = rateForSalon(b.salon_id);
              const myPart = (amount * rate) / 100;
              return (
                <div key={b.id} className="flex items-center gap-2 bg-zinc-800/50 rounded-xl px-3 py-2">
                  <Calendar className="w-3.5 h-3.5 text-zinc-500 flex-shrink-0" />
                  <div className="flex-1 min-w-0">
                    <p className="text-white text-xs font-semibold truncate">
                      {b.service_name || b.client_name || 'Prestation'}
                    </p>
                    <p className="text-zinc-500 text-[10px]">
                      {new Date(b.created_at).toLocaleDateString('fr-FR')}
                    </p>
                  </div>
                  <div className="text-right flex-shrink-0">
                    <p className="text-white text-xs font-bold">{amount.toFixed(0)} FCFA</p>
                    <p className="text-emerald-400 text-[10px]">+{myPart.toFixed(0)} FCFA</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}