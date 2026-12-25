// src/lib/navigationStack.ts
// Stack de navigation robuste avec restauration d'état
import { useEffect, useRef } from 'react';

interface StackEntry {
  id: string;
  handler: () => boolean;
  timestamp: number;
  seq: number;
}

class NavigationStack {
  private stack: StackEntry[] = [];
  private listeners: Set<() => void> = new Set();
  private isProcessing = false;
  private seqCounter = 0;

  /**
   * Empile un handler de retour.
   * Retourne un objet `{ pop }` à appeler dans le cleanup du useEffect
   * du composant qui a poussé l'entrée.
   */
  push(id: string, handler: () => boolean): { pop: () => void } {
    const entry: StackEntry = {
      id,
      handler,
      timestamp: Date.now(),
      seq: ++this.seqCounter,
    };
    this.stack.push(entry);
    this.notify();

    return {
      pop: () => {
        const idx = this.stack.findIndex(
          (e) => e.id === id && e.seq === entry.seq
        );
        if (idx !== -1) {
          this.stack.splice(idx, 1);
          this.notify();
        }
      },
    };
  }

  /**
   * Retour arrière : dépile la dernière entrée et exécute son handler.
   * - Retourne `true` si un handler a été exécuté.
   * - Retourne `false` si la stack est vide ou si un back() est déjà en cours
   *   (protection contre les doubles-taps).
   *
   * ⚠️ On dépile AVANT d'exécuter le handler pour garantir un état cohérent
   * même si le handler déclenche un re-render synchrone.
   */
  back(): boolean {
    if (this.isProcessing) return false;
    if (this.stack.length === 0) return false;

    this.isProcessing = true;
    try {
      const last = this.stack[this.stack.length - 1];
      // Dépiler d'abord pour éviter la ré-entrance et les états fantômes
      this.stack.pop();
      this.notify();

      try {
        const handled = last.handler();
        return handled !== false;
      } catch (err) {
        console.error('NavigationStack handler error:', err);
        // Le handler a échoué : on considère le back comme géré
        // (l'entrée est déjà dépilée, l'utilisateur ne doit pas rester bloqué)
        return true;
      }
    } finally {
      this.isProcessing = false;
    }
  }

  /** Vérifie si un handler spécifique est dans la stack. */
  has(id: string): boolean {
    return this.stack.some((e) => e.id === id);
  }

  /** Retire tous les handlers dont l'id commence par le préfixe donné. */
  removeByPrefix(prefix: string): void {
    const before = this.stack.length;
    this.stack = this.stack.filter((e) => !e.id.startsWith(prefix));
    if (this.stack.length !== before) {
      this.notify();
    }
  }

  /** Vide la stack (changements de page majeurs). */
  clear(): void {
    if (this.stack.length === 0) return;
    this.stack = [];
    this.notify();
  }

  /** Nombre d'entrées dans la stack. */
  size(): number {
    return this.stack.length;
  }

  /** S'abonner aux changements de la stack. */
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private notify(): void {
    // Copie pour éviter les mutations pendant l'itération
    const listeners = Array.from(this.listeners);
    listeners.forEach((l) => {
      try {
        l();
      } catch (e) {
        console.error('NavigationStack listener error:', e);
      }
    });
  }

  /** Debug : liste des ids actuellement empilés. */
  debug(): string[] {
    return this.stack.map((e) => e.id);
  }
}

export const navStack = new NavigationStack();

/**
 * Hook utilitaire pour intercepter le bouton retour du navigateur (popstate).
 *
 * ⚠️ À utiliser UNE SEULE FOIS dans un composant racine (App ou layout).
 * Ne PAS appeler dans chaque écran — les écrans doivent utiliser
 * `navStack.push(...)` via useEffect.
 *
 * Comportement :
 * - Appelle `handler()` quand l'utilisateur fait un retour navigateur.
 * - Si le handler retourne `false`, on ne rappelle PAS `history.back()`
 *   (sinon on recule deux fois et on perd l'état). On laisse le navigateur
 *   gérer nativement.
 * - `deps` est là pour compatibilité ascendante : le handler est stocké dans
 *   une ref, donc les changements de closure sont bien pris en compte sans
 *   avoir besoin de re-souscrire. Passer `deps` ne change rien au comportement
 *   mais documente l'intention.
 */
export function useBackButton(
  handler: () => boolean,
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  _deps: unknown[] = []
): void {
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const onPopState = () => {
      try {
        handlerRef.current();
      } catch (e) {
        console.error('useBackButton handler error:', e);
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
}