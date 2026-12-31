// src/lib/supabase.ts
import { createClient } from '@supabase/supabase-js';

function getSupabaseClient() {
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY;

  if (!supabaseUrl || !supabaseAnonKey) {
    throw new Error(
      '❌ Les variables d\'environnement VITE_SUPABASE_URL et VITE_SUPABASE_ANON_KEY sont manquantes.\n' +
      'Vérifiez votre fichier .env à la racine du projet.'
    );
  }

  return createClient(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      storage: typeof window !== 'undefined' ? window.localStorage : undefined,
      storageKey: 'le-coupe-auth-token',
      flowType: 'pkce',
      // ❌ PAS de `lock` ici — le SDK gère les sessions sans lock depuis v2.107.0
    },
  });
}

export const supabase = getSupabaseClient();

// ✅ Force le rafraîchissement quand l'utilisateur revient sur l'onglet
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      supabase.auth.getSession().catch(() => {});
    }
  });
}

// ✅ Force le rafraîchissement au retour en ligne
if (typeof window !== 'undefined') {
  window.addEventListener('online', () => {
    supabase.auth.getSession().catch(() => {});
  });
}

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