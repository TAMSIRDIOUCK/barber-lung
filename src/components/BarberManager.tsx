// src/components/BarberManager.tsx
import { useState, useEffect, useCallback } from 'react';
import { Plus, MoreHorizontal, Trash2, Edit2, UserPlus, Check, X, Scissors } from 'lucide-react';
import { supabase } from '../lib/supabase';

export interface Barber {
  id: string;
  name: string;
  photo?: string | null;
  user_id?: string | null;
  status?: string;
  created_at?: string;
  [key: string]: any;
}

interface BarberManagerProps {
  userId: string;
  onSelect: (barber: Barber | null) => void;
  selectedBarberName: string | null;
  onInvite?: (barber: { id: string; name: string }) => void;
}

// Colonnes candidates pour identifier le salon propriétaire
const SALON_COL_CANDIDATES = [
  'user_id',          // ✅ colonne réelle dans ta table barbers
  'salon_user_id',
  'salon_id',
  'owner_id',
  'salon_owner_id',
  'created_by',
];

export function BarberManager({ userId, onSelect, selectedBarberName, onInvite }: BarberManagerProps) {
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [deletedBarbers, setDeletedBarbers] = useState<Barber[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [showAddForm, setShowAddForm] = useState(false);
  const [newName, setNewName] = useState('');
  const [newPhoto, setNewPhoto] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [editBarber, setEditBarber] = useState<Barber | null>(null);
  const [editName, setEditName] = useState('');
  const [editPhoto, setEditPhoto] = useState('');
  const [showDeleted, setShowDeleted] = useState(false);

  const [salonCol, setSalonCol] = useState<string | null>(null);
  const [hasStatus, setHasStatus] = useState(false);
  const [hasPhoto, setHasPhoto] = useState(false);
  const [hasCreatedAt, setHasCreatedAt] = useState(false);

  const loadBarbers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const { data, error: fetchError } = await supabase
        .from('barbers')
        .select('*')
        .order('id');

      if (fetchError) {
        console.error('[BarberManager] Erreur chargement:', fetchError);
        setError(`Impossible de charger les coiffeurs : ${fetchError.message}`);
        return;
      }

      const allRows = (data || []) as any[];
      if (allRows.length === 0) {
        setBarbers([]);
        setDeletedBarbers([]);
        return;
      }

      const keys = Object.keys(allRows[0]);
      setHasStatus(keys.includes('status'));
      setHasPhoto(keys.includes('photo'));
      setHasCreatedAt(keys.includes('created_at'));

      // Détecte la colonne du salon (user_id en priorité)
      const foundSalonCol = SALON_COL_CANDIDATES.find((c) => keys.includes(c)) || null;
      setSalonCol(foundSalonCol);

      console.log('[BarberManager] Colonnes barbers:', keys);
      console.log('[BarberManager] Colonne salon détectée:', foundSalonCol);

      // Filtre : on garde les barbers dont la colonne salon = userId.
      // Si aucun match mais que user_id est vide/NULL, on considère qu'ils appartiennent au salon
      // (utile pour les barbers créés sans compte lié).
      let mine = foundSalonCol
        ? allRows.filter((b) => String(b[foundSalonCol]) === String(userId))
        : allRows;

      // Fallback : si aucun barber trouvé par user_id, on affiche ceux qui n'ont pas de user_id
      // (créés par le salon avant liaison)
      if (mine.length === 0 && foundSalonCol) {
        mine = allRows.filter((b) => !b[foundSalonCol] || String(b[foundSalonCol]).trim() === '');
      }

      if (hasStatus) {
        setBarbers(mine.filter((b) => b.status !== 'deleted'));
        setDeletedBarbers(mine.filter((b) => b.status === 'deleted'));
      } else {
        setBarbers(mine);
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
    if (!salonCol) {
      setError("Impossible de déterminer la colonne du salon dans la table barbers.");
      return;
    }
    setSaving(true);
    setError('');
    try {
      const payload: Record<string, any> = {
        name,
        [salonCol]: userId,
      };
      if (hasPhoto && newPhoto.trim()) payload.photo = newPhoto.trim();
      if (hasStatus) payload.status = 'active';
      if (hasCreatedAt) payload.created_at = new Date().toISOString();

      const { data, error: insertError } = await supabase
        .from('barbers')
        .insert([payload])
        .select()
        .single();

      if (insertError) throw insertError;
      setBarbers((prev) => [...prev, data as Barber]);
      setNewName('');
      setNewPhoto('');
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
      if (hasStatus) {
        const { error: delError } = await supabase
          .from('barbers')
          .update({ status: 'deleted' })
          .eq('id', barber.id);
        if (delError) throw delError;
        setBarbers((prev) => prev.filter((b) => b.id !== barber.id));
        setDeletedBarbers((prev) => [...prev, { ...barber, status: 'deleted' }]);
      } else {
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
      const updates: Record<string, any> = { name };
      if (hasPhoto && editPhoto.trim()) updates.photo = editPhoto.trim();

      const { error: upError } = await supabase
        .from('barbers')
        .update(updates)
        .eq('id', editBarber.id);
      if (upError) throw upError;
      setBarbers((prev) => prev.map((b) => b.id === editBarber.id ? { ...b, ...updates } : b));
      if (selectedBarberName === editBarber.name) onSelect({ ...editBarber, ...updates });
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
    <div className="space-y-4">
      {error && (
        <div className="bg-red-950/40 border border-red-800 rounded-xl p-3 text-sm text-red-300 flex items-center justify-between gap-3">
          <span>{error}</span>
          <button onClick={loadBarbers} className="font-bold underline">Réessayer</button>
        </div>
      )}

      {/* ✅ Grille responsive : 2 colonnes mobile, 3 tablette, 4 desktop */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-4">
        {barbers.map((barber) => {
          const isSelected = selectedBarberName === barber.name;
          const isMenuOpen = activeMenuId === barber.id;

          return (
            <div
              key={barber.id}
              className={`relative bg-zinc-900 border rounded-2xl p-3 transition-all ${
                isSelected
                  ? 'border-green-500 bg-green-950/20 ring-2 ring-green-500/50'
                  : 'border-zinc-700 hover:border-zinc-500'
              }`}
            >
              {/* Bouton sélection : photo + nom */}
              <button
                onClick={() => onSelect(isSelected ? null : barber)}
                className="w-full flex flex-col items-center text-center"
              >
                <div className="relative w-16 h-16 sm:w-20 sm:h-20 rounded-full overflow-hidden bg-zinc-800 flex items-center justify-center">
                  {barber.photo ? (
                    <img
                      src={barber.photo}
                      alt={barber.name}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <Scissors className="w-7 h-7 sm:w-8 sm:h-8 text-zinc-400" />
                  )}
                  {isSelected && (
                    <span className="absolute -bottom-1 -right-1 w-6 h-6 bg-green-500 rounded-full flex items-center justify-center border-2 border-zinc-900">
                      <Check className="w-3.5 h-3.5 text-black" />
                    </span>
                  )}
                </div>

                <p className="text-white text-xs sm:text-sm font-semibold mt-2 max-w-full truncate">
                  {barber.name}
                </p>

                {barber.user_id ? (
                  <span className="mt-1 text-[10px] px-2 py-0.5 rounded-full bg-green-950/40 text-green-400">
                    Compte lié
                  </span>
                ) : (
                  <span className="mt-1 text-[10px] px-2 py-0.5 rounded-full bg-zinc-800 text-zinc-500">
                    Sans compte
                  </span>
                )}
              </button>

              {/* Menu 3 points bien positionné dans le coin supérieur droit */}
              <div className="barber-menu-container absolute top-2 right-2">
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveMenuId(isMenuOpen ? null : barber.id);
                  }}
                  className="p-1.5 rounded-full bg-zinc-800/80 hover:bg-zinc-700 transition-colors"
                  aria-label="Options"
                >
                  <MoreHorizontal className="w-4 h-4 text-zinc-300" />
                </button>

                {isMenuOpen && (
                  <div
                    className="absolute top-full right-0 mt-1 bg-zinc-800 rounded-lg shadow-xl border border-zinc-700 p-1 z-30 w-44"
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
                        <Plus className="w-3.5 h-3.5 text-green-400" /> Inviter par code
                      </button>
                    )}

                    <button
                      onClick={() => {
                        setEditBarber(barber);
                        setEditName(barber.name);
                        setEditPhoto(barber.photo || '');
                        setActiveMenuId(null);
                      }}
                      className="w-full text-left px-3 py-2 text-sm text-white hover:bg-zinc-700 rounded-md transition flex items-center gap-2"
                    >
                      <Edit2 className="w-3.5 h-3.5" /> Modifier
                    </button>

                    <button
                      onClick={() => {
                        handleDelete(barber);
                        setActiveMenuId(null);
                      }}
                      className="w-full text-left px-3 py-2 text-sm text-red-400 hover:bg-zinc-700 rounded-md transition flex items-center gap-2"
                    >
                      <Trash2 className="w-3.5 h-3.5" /> Supprimer
                    </button>
                  </div>
                )}
              </div>
            </div>
          );
        })}

        {/* Carte + Ajouter responsive */}
        {!showAddForm && (
          <button
            onClick={() => setShowAddForm(true)}
            className="min-h-[140px] rounded-2xl border-2 border-dashed border-zinc-700 flex flex-col items-center justify-center hover:border-white hover:bg-zinc-900/50 transition"
          >
            <Plus className="w-7 h-7 text-zinc-400" />
            <span className="text-zinc-400 text-xs mt-1 font-medium">Ajouter</span>
          </button>
        )}
      </div>

      {/* Formulaire d'ajout */}
      {showAddForm && (
        <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4 space-y-3">
          <div className="flex items-center gap-2">
            <UserPlus className="w-5 h-5 text-white" />
            <h4 className="text-white font-bold text-sm">Nouveau coiffeur</h4>
          </div>
          <input
            type="text"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            placeholder="Nom du coiffeur"
            className="w-full bg-zinc-800 text-white rounded-lg px-3 py-2.5 border border-zinc-600 focus:outline-none focus:border-white text-sm"
            autoFocus
          />
          {hasPhoto && (
            <input
              type="url"
              value={newPhoto}
              onChange={(e) => setNewPhoto(e.target.value)}
              placeholder="URL de la photo (optionnel)"
              className="w-full bg-zinc-800 text-white rounded-lg px-3 py-2.5 border border-zinc-600 focus:outline-none focus:border-white text-sm"
            />
          )}
          {newPhoto.trim() && (
            <div className="flex justify-center">
              <img
                src={newPhoto}
                alt="Aperçu"
                className="w-16 h-16 rounded-full object-cover border border-zinc-700"
                onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
              />
            </div>
          )}
          <div className="flex gap-2">
            <button
              onClick={handleAdd}
              disabled={saving || !newName.trim()}
              className="flex-1 bg-white text-black py-2.5 rounded-lg font-semibold hover:bg-zinc-200 transition disabled:opacity-50 text-sm"
            >
              {saving ? 'Ajout...' : 'Ajouter'}
            </button>
            <button
              onClick={() => { setShowAddForm(false); setNewName(''); setNewPhoto(''); setError(''); }}
              className="flex-1 bg-zinc-800 text-white py-2.5 rounded-lg font-semibold hover:bg-zinc-700 transition text-sm"
            >
              Annuler
            </button>
          </div>
        </div>
      )}

      {/* Coiffeurs supprimés */}
      {deletedBarbers.length > 0 && hasStatus && (
        <div className="mt-2">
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
              className="w-full bg-zinc-800 text-white rounded-lg px-4 py-2.5 mb-3 border border-zinc-600 focus:outline-none focus:border-white"
              placeholder="Nom"
              autoFocus
            />
            {hasPhoto && (
              <input
                type="url"
                value={editPhoto}
                onChange={(e) => setEditPhoto(e.target.value)}
                className="w-full bg-zinc-800 text-white rounded-lg px-4 py-2.5 mb-3 border border-zinc-600 focus:outline-none focus:border-white"
                placeholder="URL de la photo (optionnel)"
              />
            )}
            {hasPhoto && editPhoto.trim() && (
              <div className="flex justify-center mb-3">
                <img
                  src={editPhoto}
                  alt="Aperçu"
                  className="w-16 h-16 rounded-full object-cover border border-zinc-700"
                  onError={(e) => { (e.target as HTMLImageElement).style.display = 'none'; }}
                />
              </div>
            )}
            <div className="flex gap-3">
              <button
                onClick={handleEditSave}
                disabled={saving || !editName.trim()}
                className="flex-1 bg-white text-black py-2.5 rounded-lg font-semibold hover:bg-zinc-200 transition disabled:opacity-50"
              >
                {saving ? 'Sauvegarde...' : 'Sauvegarder'}
              </button>
              <button
                onClick={() => setEditBarber(null)}
                className="flex-1 bg-zinc-700 text-white py-2.5 rounded-lg font-semibold hover:bg-zinc-600 transition"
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