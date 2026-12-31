// src/components/BarberManager.tsx
import { useState, useEffect, useCallback } from 'react';
import { Plus, MoreHorizontal, Trash2, Edit2, UserPlus, Check, X, Scissors } from 'lucide-react';
import { supabase } from '../lib/supabase';

export interface Barber {
  id: string;
  name: string;
  salon_user_id: string;
  user_id?: string | null;
  status?: string;
  created_at?: string;
}

interface BarberManagerProps {
  userId: string;
  onSelect: (barber: Barber | null) => void;
  selectedBarberName: string | null;
  onInvite?: (barber: { id: string; name: string }) => void;
}

export function BarberManager({ userId, onSelect, selectedBarberName, onInvite }: BarberManagerProps) {
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [deletedBarbers, setDeletedBarbers] = useState<Barber[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editBarber, setEditBarber] = useState<Barber | null>(null);
  const [editName, setEditName] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);

  // ✅ Détecte les colonnes réellement présentes dans la table barbers
  const [availableCols, setAvailableCols] = useState<{
    user_id: boolean;
    status: boolean;
    created_at: boolean;
  }>({ user_id: false, status: false, created_at: false });

  const loadBarbers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // 1. On charge d'abord les colonnes sûres (id, name, salon_user_id)
      const { data, error: fetchError } = await supabase
        .from('barbers')
        .select('id, name, salon_user_id')
        .eq('salon_user_id', userId)
        .order('id');

      if (fetchError) {
        console.error('[BarberManager] Erreur chargement:', fetchError);
        setError(`Impossible de charger les coiffeurs : ${fetchError.message}`);
        return;
      }

      const baseRows = (data || []) as Barber[];

      // 2. On tente de récupérer les colonnes optionnelles une par une
      const cols = { user_id: false, status: false, created_at: false };

      // user_id
      try {
        const { data: dUserId, error: eUserId } = await supabase
          .from('barbers')
          .select('id, user_id')
          .eq('salon_user_id', userId);
        if (!eUserId && dUserId) {
          cols.user_id = true;
          const map = new Map(dUserId.map((r: any) => [r.id, r.user_id]));
          baseRows.forEach((b) => { b.user_id = map.get(b.id) ?? null; });
        } else {
          console.warn('[BarberManager] Colonne user_id absente:', eUserId?.message);
        }
      } catch (e) {
        console.warn('[BarberManager] user_id non lisible:', e);
      }

      // status
      try {
        const { data: dStatus, error: eStatus } = await supabase
          .from('barbers')
          .select('id, status')
          .eq('salon_user_id', userId);
        if (!eStatus && dStatus) {
          cols.status = true;
          const map = new Map(dStatus.map((r: any) => [r.id, r.status]));
          baseRows.forEach((b) => { b.status = map.get(b.id) ?? 'active'; });
        } else {
          console.warn('[BarberManager] Colonne status absente:', eStatus?.message);
        }
      } catch (e) {
        console.warn('[BarberManager] status non lisible:', e);
      }

      // created_at
      try {
        const { data: dCreated, error: eCreated } = await supabase
          .from('barbers')
          .select('id, created_at')
          .eq('salon_user_id', userId);
        if (!eCreated && dCreated) {
          cols.created_at = true;
          const map = new Map(dCreated.map((r: any) => [r.id, r.created_at]));
          baseRows.forEach((b) => { b.created_at = map.get(b.id) ?? undefined; });
        } else {
          console.warn('[BarberManager] Colonne created_at absente:', eCreated?.message);
        }
      } catch (e) {
        console.warn('[BarberManager] created_at non lisible:', e);
      }

      setAvailableCols(cols);

      // 3. Sépare actifs / supprimés (si status existe)
      if (cols.status) {
        setBarbers(baseRows.filter((b) => b.status !== 'deleted'));
        setDeletedBarbers(baseRows.filter((b) => b.status === 'deleted'));
      } else {
        setBarbers(baseRows);
        setDeletedBarbers([]);
      }
    } catch (e: any) {
      console.error('[BarberManager] Exception:', e);
      setError(e?.message || 'Impossible de charger les coiffeurs.');
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    loadBarbers();
  }, [loadBarbers]);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as HTMLElement;
      if (!target.closest('.barber-menu-container')) {
        setActiveMenuId(null);
      }
    };
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  const handleAdd = async () => {
    const name = newName.trim();
    if (!name) {
      setError('Nom requis');
      return;
    }
    setSaving(true);
    setError('');
    try {
      // On n'insère que les colonnes sûres + celles détectées
      const insertPayload: Record<string, any> = {
        name,
        salon_user_id: userId,
      };
      if (availableCols.status) insertPayload.status = 'active';
      if (availableCols.created_at) insertPayload.created_at = new Date().toISOString();

      const { data, error: insertError } = await supabase
        .from('barbers')
        .insert([insertPayload])
        .select()
        .single();

      if (insertError) throw insertError;
      setBarbers((prev) => [...prev, data as Barber]);
      setNewName('');
      setShowAddForm(false);
    } catch (e: any) {
      console.error('[BarberManager] Erreur ajout:', e);
      setError(e?.message || "Impossible d'ajouter le coiffeur.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (barber: Barber) => {
    if (!confirm(`Supprimer "${barber.name}" ?`)) return;
    try {
      if (availableCols.status) {
        const { error: delError } = await supabase
          .from('barbers')
          .update({ status: 'deleted' })
          .eq('id', barber.id);
        if (delError) throw delError;
        setBarbers((prev) => prev.filter((b) => b.id !== barber.id));
        setDeletedBarbers((prev) => [...prev, { ...barber, status: 'deleted' }]);
      } else {
        // Pas de colonne status : suppression définitive
        const { error: delError } = await supabase
          .from('barbers')
          .delete()
          .eq('id', barber.id);
        if (delError) throw delError;
        setBarbers((prev) => prev.filter((b) => b.id !== barber.id));
      }
      if (selectedBarberName === barber.name) onSelect(null);
      setActiveMenuId(null);
    } catch (e: any) {
      console.error('[BarberManager] Erreur suppression:', e);
      setError(e?.message || 'Impossible de supprimer.');
    }
  };

  const handleRestore = async (barber: Barber) => {
    try {
      const { error: resError } = await supabase
        .from('barbers')
        .update({ status: 'active' })
        .eq('id', barber.id);
      if (resError) throw resError;
      setDeletedBarbers((prev) => prev.filter((b) => b.id !== barber.id));
      setBarbers((prev) => [...prev, { ...barber, status: 'active' }]);
    } catch (e: any) {
      console.error('[BarberManager] Erreur restauration:', e);
      setError(e?.message || 'Impossible de restaurer.');
    }
  };

  const handleEditSave = async () => {
    if (!editBarber) return;
    const name = editName.trim();
    if (!name) return;
    setSaving(true);
    try {
      const { error: upError } = await supabase
        .from('barbers')
        .update({ name })
        .eq('id', editBarber.id);
      if (upError) throw upError;
      setBarbers((prev) => prev.map((b) => b.id === editBarber.id ? { ...b, name } : b));
      if (selectedBarberName === editBarber.name) onSelect({ ...editBarber, name });
      setEditBarber(null);
    } catch (e: any) {
      console.error('[BarberManager] Erreur modification:', e);
      setError(e?.message || 'Impossible de modifier.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex justify-center py-6">
        <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-white" />
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {error && (
        <div className="bg-red-950/40 border border-red-800 rounded-xl p-3 text-sm text-red-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button onClick={loadBarbers} className="font-bold underline">Réessayer</button>
        </div>
      )}

      {/* Grille des coiffeurs */}
      <div className="flex flex-wrap gap-4">
        {barbers.map((barber) => {
          const isSelected = selectedBarberName === barber.name;
          const isMenuOpen = activeMenuId === barber.id;

          return (
            <div key={barber.id} className="relative flex flex-col items-center">
              {/* Avatar / bouton sélection */}
              <button
                onClick={() => onSelect(isSelected ? null : barber)}
                className={`relative w-20 h-20 rounded-full flex items-center justify-center transition-all ${
                  isSelected
                    ? 'bg-white text-black ring-2 ring-green-500'
                    : 'bg-zinc-800 text-white hover:bg-zinc-700'
                }`}
              >
                {isSelected ? (
                  <Check className="w-8 h-8" />
                ) : (
                  <Scissors className="w-8 h-8" />
                )}
                {isSelected && (
                  <span className="absolute -bottom-1 -right-1 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center">
                    <Check className="w-4 h-4 text-black" />
                  </span>
                )}
              </button>

              <p className="text-white text-xs font-medium mt-2 max-w-[80px] truncate text-center">
                {barber.name}
              </p>

              <p className="text-zinc-500 text-[10px] mt-0.5">
                {barber.user_id ? 'Compte lié' : 'Non lié'}
              </p>

              {/* Menu 3 points */}
              <div className="barber-menu-container absolute top-0 right-0">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveMenuId(isMenuOpen ? null : barber.id);
                  }}
                  className="p-1 rounded-full hover:bg-zinc-800 transition-colors"
                >
                  <MoreHorizontal className="w-4 h-4 text-zinc-400" />
                </button>

                {isMenuOpen && (
                  <div
                    className="absolute top-full right-0 mt-1 bg-zinc-800 rounded-lg shadow-lg border border-zinc-700 p-1 z-20 min-w-[160px]"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {onInvite && (
                      <button
                        onClick={() => {
                          onInvite({ id: barber.id, name: barber.name });
                          setActiveMenuId(null);
                        }}
                        className="w-full text-left px-3 py-2 text-sm text-white hover:bg-zinc-700 rounded-md transition flex items-center gap-2"
                      >
                        <Plus className="w-3 h-3" /> Inviter par code
                      </button>
                    )}

                    <button
                      onClick={() => {
                        setEditBarber(barber);
                        setEditName(barber.name);
                        setActiveMenuId(null);
                      }}
                      className="w-full text-left px-3 py-2 text-sm text-white hover:bg-zinc-700 rounded-md transition flex items-center gap-2"
                    >
                      <Edit2 className="w-3 h-3" /> Modifier
                    </button>

                    <button
                      onClick={() => {
                        handleDelete(barber);
                        setActiveMenuId(null);
                      }}
                      className="w-full text-left px-3 py-2 text-sm text-red-400 hover:bg-zinc-700 rounded-md transition flex items-center gap-2"
                    >
                      <Trash2 className="w-3 h-3" /> Supprimer
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Bouton + Ajouter */}
        {!showAddForm && (
          <button
            onClick={() => setShowAddForm(true)}
            className="w-20 h-20 rounded-full border-2 border-dashed border-zinc-700 flex flex-col items-center justify-center hover:border-white transition"
          >
            <Plus className="w-6 h-6 text-zinc-400" />
            <span className="text-zinc-400 text-[10px] mt-1">Ajouter</span>
          </button>
        )}
      </div>

      {/* Formulaire d'ajout */}
      {showAddForm && (
        <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-white" />
            <h4 className="text-white font-bold text-sm">Nouveau coiffeur</h4>
          </div>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nom du coiffeur"
            className="w-full bg-zinc-800 text-white rounded-lg px-3 py-2 border border-zinc-600 focus:outline-none focus:border-white"
            autoFocus
          />
          <div className="flex gap-2">
            <button
              onClick={handleAdd}
              disabled={saving || !newName.trim()}
              className="flex-1 bg-white text-black py-2 rounded-lg font-semibold hover:bg-zinc-200 transition disabled:opacity-50"
            >
              {saving ? 'Ajout...' : 'Ajouter'}
            </button>
            <button
              onClick={() => { setShowAddForm(false); setNewName(''); setError(''); }}
              className="flex-1 bg-zinc-800 text-white py-2 rounded-lg font-semibold hover:bg-zinc-700 transition"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Coiffeurs supprimés */}
      {deletedBarbers.length > 0 && availableCols.status && (
        <div className="mt-4">
          <button
            onClick={() => setShowDeleted((v) => !v)}
            className="text-zinc-400 text-xs hover:text-white transition"
          >
            {showDeleted ? '▼' : '▶'} Coiffeurs supprimés ({deletedBarbers.length})
          </button>
          {showDeleted && (
            <div className="mt-2 space-y-2">
              {deletedBarbers.map((b) => (
                <div key={b.id} className="flex items-center justify-between bg-zinc-900 border border-zinc-800 rounded-lg p-2">
                  <span className="text-zinc-400 text-sm">{b.name}</span>
                  <button
                    onClick={() => handleRestore(b)}
                    className="text-xs text-green-400 hover:text-green-300"
                  >
                    Restaurer
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Modal d'édition */}
      {editBarber && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4" onClick={() => setEditBarber(null)}>
          <div className="bg-zinc-900 rounded-2xl p-6 max-w-md w-full border border-zinc-700" onClick={(e) => e.stopPropagation()}>
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-white text-xl font-bold">Modifier le coiffeur</h3>
              <button onClick={() => setEditBarber(null)} className="text-zinc-400 hover:text-white">
                <X className="w-5 h-5" />
              </button>
            </div>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full bg-zinc-800 text-white rounded-lg px-4 py-2 mb-4 border border-zinc-600 focus:outline-none focus:border-white"
              placeholder="Nom"
              autoFocus
            />
            <div className="flex gap-3">
              <button
                onClick={handleEditSave}
                disabled={saving || !editName.trim()}
                className="flex-1 bg-white text-black py-2 rounded-lg font-semibold hover:bg-zinc-200 transition disabled:opacity-50"
              >
                {saving ? 'Sauvegarde...' : 'Sauvegarder'}
              </button>
              <button
                onClick={() => setEditBarber(null)}
                className="flex-1 bg-zinc-700 text-white py-2 rounded-lg font-semibold hover:bg-zinc-600 transition"
              >
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}