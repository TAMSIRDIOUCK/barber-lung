// src/lib/navigationStack.ts
// Stack de navigation robuste avec restauration d'état

interface StackEntry {
  id: string;
  handler: () => boolean;
  timestamp: number;
}

class NavigationStack {
  private stack: StackEntry[] = [];
  private listeners: Set<() => void> = new Set();
  private isProcessing = false;

  push(id: string, handler: () => boolean): { pop: () => void } {
    const entry: StackEntry = {
      id,
      handler,
      timestamp: Date.now(),
    };
    this.stack.push(entry);
    this.notify();

    return {
      pop: () => {
        const idx = this.stack.findIndex((e) => e.id === id && e.timestamp === entry.timestamp);
        if (idx !== -1) {
          this.stack.splice(idx, 1);
          this.notify();
        }
      },
    };
  }

  // Retour arrière : exécute le dernier handler
  back(): boolean {
    if (this.isProcessing) return false;
    if (this.stack.length === 0) return false;

    this.isProcessing = true;
    try {
      const last = this.stack[this.stack.length - 1];
      const handled = last.handler();
      if (handled) {
        this.stack.pop();
        this.notify();
      }
      return handled;
    } finally {
      this.isProcessing = false;
    }
  }

  // Vérifie si un handler spécifique est dans la stack
  has(id: string): boolean {
    return this.stack.some((e) => e.id === id);
  }

  // Retire tous les handlers d'un certain préfixe
  removeByPrefix(prefix: string): void {
    this.stack = this.stack.filter((e) => !e.id.startsWith(prefix));
    this.notify();
  }

  // Vide la stack (pour les changements de page majeurs)
  clear(): void {
    this.stack = [];
    this.notify();
  }

  // Nombre d'éléments
  size(): number {
    return this.stack.length;
  }

  // S'abonner aux changements
  subscribe(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  private notify(): void {
    this.listeners.forEach((l) => {
      try {
        l();
      } catch (e) {
        console.error('NavigationStack listener error:', e);
      }
    });
  }

  // Debug
  debug(): string[] {
    return this.stack.map((e) => e.id);
  }
}

export const navStack = new NavigationStack();

// Hook pour intercepter le bouton retour du navigateur
export function useBackButton(handler: () => boolean, deps: any[] = []): void {
  // À utiliser dans un composant racine
  // On push un état dans l'historique
  const handlerRef = useRef(handler);
  handlerRef.current = handler;

  useEffect(() => {
    const onPopState = (e: PopStateEvent) => {
      const handled = handlerRef.current();
      if (!handled) {
        // Laisser le navigateur revenir en arrière
        window.history.back();
      }
    };

    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
}

import { useEffect, useRef } from 'react';