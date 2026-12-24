// src/lib/supabase.ts
import { createClient } from '@supabase/supabase-js';

function getSupabaseClient() {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      '❌ Les variables d\'environnement VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY sont manquantes.\n' +
      'Vérifiez votre fichier .env à la racine du projet.\n\n' +
      'Déverrouillage GitHub détecté ? Rendez-vous sur: https://github.com/TAMSIRDIOUCK/barber-lung/actions'
    );
  }

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      // ✅ Session stockée dans localStorage → survit aux mises à jour,
      //    rechargements, redéploiements, fermeture du navigateur
      persistSession: true,

      // ✅ Rafraîchit automatiquement le JWT avant expiration
      autoRefreshToken: true,

      // ✅ Détecte les sessions dans l'URL (magic links, OAuth)
      detectSessionInUrl: true,

      // ✅ Stockage explicite (localStorage par défaut dans le navigateur)
      storage: typeof window !== 'undefined' ? window.localStorage : undefined,

      // ✅ Clé stable pour éviter les conflits entre environnements
      storageKey: 'le-coupe-auth-token',

      // ✅ Flow PKCE (plus sécurisé pour les SPA)
      flowType: 'pkce',
    },
  });
}

export const supabase = getSupabaseClient();

export interface Service {
  id: string;
  name: string;
  base_price: number;
  with_teinture_price: number;
  category: string;
  created_at: string;
}

export interface Transaction {
  id: string;
  service_id: string;
  service_name: string;
  amount: number;
  with_teinture: boolean;
  with_soin?: boolean;
  transaction_date: string;
  created_at: string;
}

export interface Receipt {
  id: string;
  transaction_id: string;
  receipt_number: string;
  is_printed: boolean;
  created_at: string;
}

export interface Expense {
  id: string;
  name: string;
  amount: number;
  expense_date: string;
  created_at: string;
}