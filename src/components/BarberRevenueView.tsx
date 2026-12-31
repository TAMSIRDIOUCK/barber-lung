// src/components/BarberRevenueView.tsx
import { useState, useEffect, useCallback } from 'react';
import { Loader2, Scissors, Store, TrendingUp, Calendar } from 'lucide-react';
import { supabase } from '../lib/supabase';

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
  status?: string | null;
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

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // ✅ Uniquement les salons ACTIFS pour les revenus
      const { data: invData, error: invErr } = await supabase
        .from('salon_barbers')
        .select('*')
        .eq('barber_id', barberProfileId)
        .eq('status', 'active')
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
        .limit(200);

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

  const getAmount = (b: BookingRow): number =>
    Number(b.total_price ?? b.amount ?? b.price ?? 0) || 0;

  const totalCA = bookings.reduce((sum, b) => sum + getAmount(b), 0);

  const rateForSalon = (salonId?: string | null): number => {
    const inv = invites.find((i) => i.salon_id === salonId);
    return inv ? Number(inv.commission_rate) : 0;
  };

  const totalCommission = bookings.reduce((sum, b) => {
    return sum + (getAmount(b) * rateForSalon(b.salon_id)) / 100;
  }, 0);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="w-6 h-6 text-zinc-500 animate-spin" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Stats globales */}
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

      {/* Salons actifs */}
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4">
        <h3 className="text-white font-bold text-sm mb-3 flex items-center gap-2">
          <Scissors className="w-4 h-4 text-emerald-400" /> Mes salons
        </h3>
        {invites.length === 0 ? (
          <p className="text-zinc-600 text-xs text-center py-3">
            Aucun salon actif. Voir l'onglet « Invitations » pour accepter une invitation.
          </p>
        ) : (
          <div className="space-y-2">
            {invites.map((inv) => {
              const salonBookings = bookings.filter((b) => b.salon_id === inv.salon_id);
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
        )}
      </div>

      {/* Historique des prestations */}
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4">
        <h3 className="text-white font-bold text-sm mb-3 flex items-center gap-2">
          <TrendingUp className="w-4 h-4 text-blue-400" /> Mes prestations
        </h3>
        {bookings.length === 0 ? (
          <p className="text-zinc-600 text-xs text-center py-3">
            Aucune prestation enregistrée à votre nom
          </p>
        ) : (
          <div className="space-y-1.5 max-h-[300px] overflow-y-auto">
            {bookings.map((b) => {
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