// src/components/BarberRevenuePage.tsx
import { useState, useEffect, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import { TrendingUp, TrendingDown, Calendar } from 'lucide-react';

interface Props {
  barberUserId: string;
}

export default function BarberRevenuePage({ barberUserId }: Props) {
  const [stats, setStats] = useState({
    totalRevenue: 0,
    totalBookings: 0,
    totalCuts: 0,
    salonName: '',
  });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const { data: invitations } = await supabase
        .from('barber_invitations')
        .select('barber_id, salon_user_id, barbers(name)')
        .eq('barber_user_id', barberUserId)
        .eq('status', 'active');

      const barberIds = (invitations || []).map((i: any) => i.barber_id);
      if (barberIds.length === 0) {
        setStats({ totalRevenue: 0, totalBookings: 0, totalCuts: 0, salonName: '' });
        setLoading(false);
        return;
      }

      const { data: transactions } = await supabase
        .from('transactions')
        .select('amount, barber_name, barber_id')
        .in('barber_id', barberIds);

      const totalRevenue = (transactions || []).reduce((s, t: any) => s + Number(t.amount), 0);
      const totalCuts = (transactions || []).length;

      const { data: bookings } = await supabase
        .from('bookings')
        .select('id, barber_id, service_price, status')
        .in('barber_id', barberIds)
        .eq('status', 'confirmed');

      const totalBookings = (bookings || []).length;

      // ✅ Correction : la relation `barbers(name)` est inférée comme un tableau
      const firstBarber = invitations?.[0]?.barbers;
      const salonName = Array.isArray(firstBarber)
        ? (firstBarber[0] as any)?.name ?? ''
        : (firstBarber as any)?.name ?? '';

      setStats({ totalRevenue, totalBookings, totalCuts, salonName });
    } catch (err) {
      console.error('BarberRevenuePage error:', err);
    } finally {
      setLoading(false);
    }
  }, [barberUserId]);

  useEffect(() => { load(); }, [load]);

  if (loading) return <p className="text-zinc-500 text-sm py-8 text-center">Chargement...</p>;

  return (
    <div className="space-y-5">
      <h2 className="text-white text-2xl font-bold">Mes revenus</h2>
      {stats.salonName && <p className="text-zinc-400 text-sm">Salon : {stats.salonName}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="bg-gradient-to-br from-green-800 to-green-950 border border-green-500 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-green-100 text-xs uppercase">Revenus</h3>
            <TrendingUp className="w-5 h-5 text-green-400" />
          </div>
          <p className="text-white text-xl font-bold">{stats.totalRevenue.toLocaleString('fr-FR')} CFA</p>
        </div>
        <div className="bg-gradient-to-br from-zinc-700 to-zinc-900 border border-zinc-600 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-zinc-300 text-xs uppercase">Coupes</h3>
            <Calendar className="w-5 h-5 text-zinc-400" />
          </div>
          <p className="text-white text-xl font-bold">{stats.totalCuts}</p>
        </div>
        <div className="bg-gradient-to-br from-blue-800 to-blue-950 border border-blue-500 rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <h3 className="text-blue-100 text-xs uppercase">Réservations</h3>
            <TrendingDown className="w-5 h-5 text-blue-400" />
          </div>
          <p className="text-white text-xl font-bold">{stats.totalBookings}</p>
        </div>
      </div>
    </div>
  );
}