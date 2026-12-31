// src/components/BarberInvitationsView.tsx
import { useState, useEffect, useCallback } from 'react';
import { Check, X, Loader2, Store, Clock, MailOpen, UserPlus } from 'lucide-react';
import { supabase } from '../lib/supabase';

interface InviteRow {
  id: string;
  salon_id: string;
  barber_id: string;
  status: 'pending' | 'active' | 'rejected' | 'removed';
  commission_rate: number;
  invited_at: string;
  responded_at?: string | null;
  salon?: {
    id: string;
    full_name?: string | null;
    salon_name?: string | null;
    avatar_url?: string | null;
  } | null;
}

interface BarberInvitationsViewProps {
  barberProfileId: string;
  showToast?: (msg: string) => void;
}

export function BarberInvitationsView({
  barberProfileId,
  showToast,
}: BarberInvitationsViewProps) {
  const [invites, setInvites] = useState<InviteRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: invData, error } = await supabase
        .from('salon_barbers')
        .select('*')
        .eq('barber_id', barberProfileId)
        .order('invited_at', { ascending: false });

      if (error) throw error;

      const list = (invData || []) as InviteRow[];
      const salonIds = list.map((i) => i.salon_id);
      const salonMap: Record<string, any> = {};
      if (salonIds.length > 0) {
        const { data: salons } = await supabase
          .from('profiles_v3')
          .select('id, full_name, salon_name, avatar_url')
          .in('id', salonIds);
        (salons || []).forEach((s: any) => {
          salonMap[s.id] = s;
        });
      }

      setInvites(list.map((i) => ({ ...i, salon: salonMap[i.salon_id] || null })));
    } catch (e) {
      console.error('BarberInvitationsView load error:', e);
      showToast?.('Erreur chargement');
    } finally {
      setLoading(false);
    }
  }, [barberProfileId, showToast]);

  useEffect(() => {
    load();
  }, [load]);

  const respond = useCallback(
    async (invite: InviteRow, accept: boolean) => {
      setBusyId(invite.id);
      try {
        const { error } = await supabase
          .from('salon_barbers')
          .update({
            status: accept ? 'active' : 'rejected',
            responded_at: new Date().toISOString(),
          })
          .eq('id', invite.id);

        if (error) throw error;

        setInvites((prev) =>
          prev.map((i) =>
            i.id === invite.id
              ? { ...i, status: accept ? 'active' : 'rejected', responded_at: new Date().toISOString() }
              : i
          )
        );
        showToast?.(accept ? 'Invitation acceptée' : 'Invitation refusée');
      } catch (e) {
        console.error(e);
        showToast?.('Erreur réponse');
      } finally {
        setBusyId(null);
      }
    },
    [showToast]
  );

  if (loading) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 className="w-6 h-6 text-zinc-500 animate-spin" />
      </div>
    );
  }

  const pending = invites.filter((i) => i.status === 'pending');
  const active = invites.filter((i) => i.status === 'active');
  const rejected = invites.filter((i) => i.status === 'rejected');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-white text-xl font-bold flex items-center gap-2">
          <UserPlus className="w-5 h-5 text-emerald-400" /> Mes salons
        </h2>
        <span className="text-zinc-500 text-xs">{invites.length} au total</span>
      </div>

      {pending.length > 0 && (
        <div className="bg-amber-950/40 border border-amber-700/50 rounded-2xl p-4">
          <h3 className="text-amber-300 font-bold text-sm mb-3 flex items-center gap-2">
            <Clock className="w-4 h-4" /> Invitations en attente ({pending.length})
          </h3>
          <div className="space-y-2">
            {pending.map((inv) => (
              <div key={inv.id} className="flex items-center gap-3 bg-zinc-900/70 rounded-xl p-3">
                <div className="w-10 h-10 rounded-full bg-zinc-800 overflow-hidden flex-shrink-0">
                  {inv.salon?.avatar_url ? (
                    <img src={inv.salon.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Store className="w-4 h-4 text-zinc-500" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-semibold truncate">
                    {inv.salon?.salon_name || inv.salon?.full_name || 'Salon'}
                  </p>
                  <p className="text-zinc-500 text-[10px]">
                    Commission proposée : <b className="text-emerald-400">{inv.commission_rate}%</b>
                  </p>
                </div>
                <div className="flex gap-1">
                  <button
                    onClick={() => respond(inv, true)}
                    disabled={busyId === inv.id}
                    className="p-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg disabled:opacity-50"
                    title="Accepter"
                  >
                    {busyId === inv.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
                  </button>
                  <button
                    onClick={() => respond(inv, false)}
                    disabled={busyId === inv.id}
                    className="p-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded-lg disabled:opacity-50"
                    title="Refuser"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {active.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4">
          <h3 className="text-white font-bold text-sm mb-3 flex items-center gap-2">
            <Store className="w-4 h-4 text-emerald-400" /> Salons actifs ({active.length})
          </h3>
          <div className="space-y-2">
            {active.map((inv) => (
              <div key={inv.id} className="flex items-center gap-3 bg-zinc-800/60 border border-zinc-700 rounded-xl p-3">
                <div className="w-10 h-10 rounded-full bg-zinc-800 overflow-hidden flex-shrink-0">
                  {inv.salon?.avatar_url ? (
                    <img src={inv.salon.avatar_url} alt="" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <Store className="w-4 h-4 text-zinc-500" />
                    </div>
                  )}
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-white text-sm font-semibold truncate">
                    {inv.salon?.salon_name || inv.salon?.full_name || 'Salon'}
                  </p>
                  <p className="text-zinc-500 text-[10px]">
                    Commission : <b className="text-emerald-400">{inv.commission_rate}%</b>
                  </p>
                </div>
                <span className="text-[10px] text-emerald-400 bg-emerald-500/15 px-2 py-0.5 rounded-full">
                  Actif
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {rejected.length > 0 && (
        <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4">
          <h3 className="text-zinc-400 font-bold text-xs mb-3 flex items-center gap-2">
            <X className="w-3.5 h-3.5" /> Refusées ({rejected.length})
          </h3>
          <div className="space-y-1.5">
            {rejected.map((inv) => (
              <div key={inv.id} className="flex items-center gap-2 bg-zinc-800/40 rounded-xl px-3 py-2 opacity-70">
                <Store className="w-3.5 h-3.5 text-zinc-500" />
                <p className="text-zinc-400 text-xs flex-1 truncate">
                  {inv.salon?.salon_name || inv.salon?.full_name || 'Salon'}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {pending.length === 0 && active.length === 0 && rejected.length === 0 && (
        <div className="bg-zinc-900 border border-zinc-800 rounded-2xl p-8 text-center">
          <MailOpen className="w-10 h-10 text-zinc-700 mx-auto mb-3" />
          <p className="text-zinc-400 text-sm font-semibold">Aucune invitation active</p>
          <p className="text-zinc-600 text-xs mt-1">
            Demandez à un salon de vous inviter pour recevoir des prestations.
          </p>
        </div>
      )}
    </div>
  );
}