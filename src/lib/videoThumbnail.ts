// src/lib/videoThumbnail.ts

/**
 * ─────────────────────────────────────────────────────────────
 *  Utilitaires partagés pour les vidéos & les vues
 * ─────────────────────────────────────────────────────────────
 */

/**
 * Récupère (ou génère) un identifiant d'appareil stable stocké en localStorage.
 * Utilisé pour compter les likes / vues / commentaires des visiteurs non connectés.
 */
export function getDeviceId(): string {
  let deviceId = localStorage.getItem('device_id');
  if (!deviceId) {
    deviceId =
      'device_' +
      Date.now() +
      '_' +
      Math.random().toString(36).substring(2, 10);
    localStorage.setItem('device_id', deviceId);
  }
  return deviceId;
}

/**
 * Capture la première frame d'une vidéo en dataURL JPEG (poster).
 *
 * ✅ Utilise `crossOrigin = "anonymous"` pour éviter le canvas "tainted"
 *    (à condition que le bucket Supabase autorise CORS — voir note ci-dessous).
 * ✅ Timeout de 8s pour ne jamais bloquer l'UI.
 * ✅ Nettoie toujours le <video> temporaire (pause + removeAttribute + load).
 * ✅ Retourne `null` en cas d'échec → le composant affichera un placeholder.
 *
 * @param url URL publique de la vidéo (ex: Supabase Storage publicUrl)
 * @returns dataURL JPEG (base64) ou null
 */
export async function captureVideoThumbnail(url: string): Promise<string | null> {
  return new Promise((resolve) => {
    let settled = false;

    const finish = (result: string | null) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    try {
      const video = document.createElement('video');
      video.crossOrigin = 'anonymous';
      video.muted = true;
      video.playsInline = true;
      video.preload = 'auto';
      video.src = url;

      const cleanup = () => {
        try {
          video.pause();
          video.removeAttribute('src');
          video.load();
        } catch {}
      };

      // La première frame est disponible
      video.onloadeddata = () => {
        try {
          const duration = video.duration || 1;
          const target = Math.min(0.1, duration / 10);
          video.currentTime = Number.isFinite(target) ? target : 0.1;
        } catch {
          cleanup();
          finish(null);
        }
      };

      // Le seek est terminé → on peut dessiner dans le canvas
      video.onseeked = () => {
        try {
          const canvas = document.createElement('canvas');
          canvas.width = video.videoWidth || 360;
          canvas.height = video.videoHeight || 640;

          const ctx = canvas.getContext('2d');
          if (!ctx) {
            cleanup();
            return finish(null);
          }

          ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
          const dataUrl = canvas.toDataURL('image/jpeg', 0.72);

          cleanup();
          finish(dataUrl);
        } catch {
          // Souvent : SecurityError (canvas tainted) si CORS mal configuré
          cleanup();
          finish(null);
        }
      };

      video.onerror = () => {
        cleanup();
        finish(null);
      };

      // Sécurité : ne jamais attendre plus de 8 secondes
      setTimeout(() => {
        cleanup();
        finish(null);
      }, 8000);
    } catch {
      // Erreur synchrone (rare)
      resolve(null);
    }
  });
}

/**
 * Enregistre une vue réelle dans la table `views`.
 *
 * ⚠️ Important : la contrainte UNIQUE avec des colonnes NULL ne fonctionne
 * pas comme attendu en PostgreSQL (deux NULL sont considérés DISTINCTS).
 * On vérifie donc d'abord l'existence de la vue, puis on insère si besoin.
 *
 * @param postId     ID du post portfolio
 * @param userId     ID du profil (si connecté) ou null
 * @param supabase   Client Supabase (passé en paramètre pour éviter les imports circulaires)
 * @returns true si la vue est enregistrée (ou déjà existante), false sinon
 */
export async function recordPostView(
  postId: string,
  userId: string | null,
  supabaseClient: any
): Promise<boolean> {
  try {
    const deviceId = getDeviceId();

    // 1) Vérifier si la vue existe déjà
    let query = supabaseClient
      .from('views')
      .select('id')
      .eq('target_type', 'portfolio')
      .eq('target_id', postId);

    if (userId) {
      query = query.eq('profile_id', userId).is('device_id', null);
    } else {
      query = query.is('profile_id', null).eq('device_id', deviceId);
    }

    const { data: existing } = await query.limit(1).maybeSingle();
    if (existing) return true; // Déjà comptée → pas de doublon

    // 2) Insérer la nouvelle vue
    const payload: {
      target_type: string;
      target_id: string;
      profile_id: string | null;
      device_id: string | null;
    } = {
      target_type: 'portfolio',
      target_id: postId,
      profile_id: userId || null,
      device_id: userId ? null : deviceId,
    };

    const { error } = await supabaseClient.from('views').insert(payload);

    // 23505 = violation de contrainte UNIQUE → vue déjà présente (course)
    if (error && error.code !== '23505') {
      console.error('Erreur recordPostView:', error);
      return false;
    }

    return true;
  } catch (e) {
    console.error('Exception recordPostView:', e);
    return false;
  }
}

/**
 * Récupère le nombre réel de vues d'un post depuis la table `views`.
 */
export async function fetchRealViewCount(
  postId: string,
  supabaseClient: any
): Promise<number> {
  try {
    const { count, error } = await supabaseClient
      .from('views')
      .select('*', { count: 'exact', head: true })
      .eq('target_type', 'portfolio')
      .eq('target_id', postId);

    if (error) {
      console.warn('Erreur fetchRealViewCount:', error);
      return 0;
    }
    return count || 0;
  } catch {
    return 0;
  }
}

/**
 * Récupère le nombre réel de commentaires d'un post.
 */
export async function fetchCommentCount(
  postId: string,
  supabaseClient: any
): Promise<number> {
  try {
    const { count } = await supabaseClient
      .from('portfolio_comments')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', postId);
    return count || 0;
  } catch {
    return 0;
  }
}