// src/lib/videoThumbnail.ts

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

      video.onloadeddata = () => {
        try {
          const target = Math.min(0.1, (video.duration || 1) / 10);
          video.currentTime = isFinite(target) ? target : 0.1;
        } catch {
          cleanup();
          finish(null);
        }
      };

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
          cleanup();
          finish(null);
        }
      };

      video.onerror = () => {
        cleanup();
        finish(null);
      };

      setTimeout(() => {
        cleanup();
        finish(null);
      }, 8000);
    } catch {
      resolve(null);
    }
  });
}

export async function recordPostView(
  postId: string,
  userId: string | null,
  supabaseClient: any
): Promise<boolean> {
  try {
    const deviceId = getDeviceId();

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
    if (existing) return true;

    const payload: any = {
      target_type: 'portfolio',
      target_id: postId,
      profile_id: userId || null,
      device_id: userId ? null : deviceId,
    };

    const { error } = await supabaseClient.from('views').insert(payload);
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

    if (error) return 0;
    return count || 0;
  } catch {
    return 0;
  }
}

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