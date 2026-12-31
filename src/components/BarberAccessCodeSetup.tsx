// src/components/BarberAccessCodeSetup.tsx
import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { KeyRound, Check } from 'lucide-react';

interface Props {
  barberUserId: string;
  onDone?: () => void;
}

export function BarberAccessCodeSetup({ barberUserId, onDone }: Props) {
  const [invitation, setInvitation] = useState<any>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      const { data } = await supabase
        .from('barber_invitations')
        .select('*')
        .eq('barber_user_id', barberUserId)
        .eq('status', 'active')
        .maybeSingle();
      if (data) setInvitation(data);
    };
    load();
  }, [barberUserId]);

  const handleSave = async () => {
    if (!invitation) return;
    const c = code.trim();
    if (c.length < 4) { setError('Code trop court (min 4 caractères).'); return; }
    setSaving(true);
    setError('');
    const { error } = await supabase
      .from('barber_invitations')
      .update({ access_code: c, updated_at: new Date().toISOString() })
      .eq('id', invitation.id);
    setSaving(false);
    if (error) { setError(error.message); return; }
    onDone?.();
  };

  if (!invitation) {
    return (
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-6 text-center">
        <p className="text-zinc-400 text-sm">Aucune invitation active. Demandez à votre salon de vous inviter.</p>
      </div>
    );
  }

  return (
    <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-6 space-y-4">
      <div className="flex items-center gap-2">
        <KeyRound className="w-5 h-5 text-white" />
        <h3 className="text-white font-bold text-lg">Définissez votre code d'accès</h3>
      </div>
      <p className="text-zinc-400 text-sm">
        Ce code vous permettra d'accéder à vos réservations et revenus partagés avec le salon.
      </p>
      <input
        type="text"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="Ex: BARB-5678"
        className="w-full bg-zinc-800 border border-zinc-700 text-white rounded-xl px-4 py-3 text-sm focus:outline-none focus:border-white"
      />
      {error && <p className="text-red-400 text-xs">{error}</p>}
      <button
        onClick={handleSave}
        disabled={saving}
        className="w-full bg-white text-black font-bold py-3 rounded-xl hover:bg-zinc-200 transition disabled:opacity-50 flex items-center justify-center gap-2"
      >
        {saving ? 'Enregistrement...' : <><Check className="w-4 h-4" /> Enregistrer mon code</>}
      </button>
    </div>
  );
}