// src/components/SalonProfile.tsx
import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Edit2, Camera, MapPin, Star, Plus, X, Upload, Save, ChevronLeft,
  ChevronRight, Scissors, Trash2, Play, Loader2, Eye, Heart, Clock,
  Image as ImageIcon, MessageCircle, Send, Volume2, VolumeX, Music
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { SalonLocationEditor } from './SalonLocationEditor';
import { ErrorBoundary } from './ErrorBoundary';
import { navStack } from '../lib/navigationStack';

interface SalonProfileProps {
  userId: string;
}

interface Profile {
  id: string;
  user_id: string;
  full_name: string;
  salon_name: string;
  avatar_url: string | null;
  cover_image: string | null;
  description: string;
  address: string;
  latitude: number;
  longitude: number;
  phone: string;
}

interface SalonStats {
  followers: number;
  following: number;
  likes: number;
  totalReviews: number;
  averageRating: number;
}

interface Story {
  id: string;
  profile_id: string;
  image_url: string;
  title: string;
  created_at: string;
  expires_at: string;
  view_count: number;
  like_count: number;
  media_type?: 'image' | 'video';
}

interface PortfolioPost {
  id: string;
  profile_id: string;
  user_id: string;
  image_url: string;
  caption: string;
  media_type: 'image' | 'video';
  like_count: number;
  comment_count: number;
  view_count: number;
  created_at: string;
}

interface PortfolioComment {
  id: string;
  post_id: string;
  profile_id: string | null;
  device_id: string | null;
  author_name: string;
  author_avatar: string | null;
  content: string;
  created_at: string;
}

function isValidCoords(lat?: number | null, lng?: number | null): boolean {
  if (typeof lat !== 'number' || typeof lng !== 'number') return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90) return false;
  if (lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

function storagePathFromUrl(url: string): string | null {
  const marker = '/public-media/';
  const i = url.indexOf(marker);
  if (i === -1) return null;
  return decodeURIComponent(url.slice(i + marker.length).split('?')[0]);
}

function getDeviceId(): string {
  let deviceId = localStorage.getItem('device_id');
  if (!deviceId) {
    deviceId = 'device_' + Date.now() + '_' + Math.random().toString(36).substring(2, 10);
    localStorage.setItem('device_id', deviceId);
  }
  return deviceId;
}

async function fetchProfileRow(uid: string) {
  const { data, error } = await supabase
    .from('profiles')
    .select('*')
    .eq('user_id', uid)
    .order('created_at', { ascending: true })
    .limit(1);

  if (error) return null;
  return data && data.length > 0 ? data[0] : null;
}

async function insertProfileRow(uid: string) {
  const now = new Date().toISOString();
  const { data, error } = await supabase
    .from('profiles')
    .insert({
      user_id: uid,
      full_name: 'Mon Salon',
      salon_name: 'Mon Salon',
      description: '',
      address: '',
      phone: '',
      latitude: 0,
      longitude: 0,
      is_active: true,
      created_at: now,
      updated_at: now,
    })
    .select()
    .single();

  if (error) return null;
  return data;
}

async function deleteExpiredStories() {
  try {
    const expiryDate = new Date(Date.now() - 48 * 60 * 60 * 1000);

    const { data: expiredStories } = await supabase
      .from('stories')
      .select('id, image_url')
      .lt('created_at', expiryDate.toISOString());

    if (!expiredStories || expiredStories.length === 0) return;

    const paths = expiredStories
      .map((s) => storagePathFromUrl(s.image_url))
      .filter((p): p is string => !!p);

    if (paths.length > 0) {
      await supabase.storage.from('public-media').remove(paths);
    }

    await supabase.from('stories').delete().in('id', expiredStories.map((s) => s.id));
  } catch {}
}

async function recordPostView(
  postId: string,
  userId: string | null
): Promise<boolean> {
  try {
    const deviceId = getDeviceId();

    let query = supabase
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

    const { error } = await supabase.from('views').insert(payload);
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

async function fetchRealViewCount(postId: string): Promise<number> {
  try {
    const { count, error } = await supabase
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

async function fetchCommentCount(postId: string): Promise<number> {
  try {
    const { count } = await supabase
      .from('portfolio_comments')
      .select('*', { count: 'exact', head: true })
      .eq('post_id', postId);
    return count || 0;
  } catch {
    return 0;
  }
}

async function captureVideoThumbnail(url: string): Promise<string | null> {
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

// ═══════════════════════════════════════════════════════════════════
// 🔥 STORY VIEWER STYLE INSTAGRAM
// ═══════════════════════════════════════════════════════════════════
function StoryViewer({
  stories,
  onClose,
  currentIndex = 0,
  onStoryDeleted,
  userId,
  onRefreshStories,
}: {
  stories: Story[];
  onClose: () => void;
  currentIndex?: number;
  onStoryDeleted?: (storyId: string) => void;
  userId?: string;
  onRefreshStories?: () => Promise<void>;
}) {
  const [index, setIndex] = useState(currentIndex);
  const [progress, setProgress] = useState(0);
  const [isPaused, setIsPaused] = useState(false);
  const [isImageLoaded, setIsImageLoaded] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [soundOn, setSoundOn] = useState(true);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const viewRegisteredRef = useRef<Set<string>>(new Set());
  const touchStartXRef = useRef<number>(0);
  const touchStartTimeRef = useRef<number>(0);
  const isLongPressRef = useRef<boolean>(false);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    const handle = navStack.push('StoryViewer', () => {
      onClose();
      return true;
    });
    return () => handle.pop();
  }, [onClose]);

  useEffect(() => {
    if (!showDeleteConfirm) return;
    const handle = navStack.push('StoryViewer-DeleteConfirm', () => {
      setShowDeleteConfirm(false);
      return true;
    });
    return () => handle.pop();
  }, [showDeleteConfirm]);

  const getTimeRemaining = (createdAt: string) => {
    const created = new Date(createdAt);
    const diff = 48 * 60 * 60 * 1000 - (Date.now() - created.getTime());
    if (diff <= 0) return 'Expirée';
    const hours = Math.floor(diff / (60 * 60 * 1000));
    const minutes = Math.floor((diff % (60 * 60 * 1000)) / (60 * 1000));
    if (hours > 0) return `${hours}h`;
    return `${minutes}min`;
  };

  useEffect(() => {
    const currentStory = stories[index];
    if (!currentStory?.id) return;
    if (viewRegisteredRef.current.has(currentStory.id)) return;
    viewRegisteredRef.current.add(currentStory.id);
    recordPostView(currentStory.id, userId || null).catch(() => {});
  }, [index, stories, userId]);

  useEffect(() => {
    setIsLoading(true);
    setIsImageLoaded(false);
    setProgress(0);
  }, [index]);

  useEffect(() => {
    const currentStory = stories[index];
    const isCurrentVideo =
      currentStory?.media_type === 'video' ||
      currentStory?.image_url?.match(/\.(mp4|webm|mov|avi)$/i);

    if (isCurrentVideo) return;
    if (isPaused || !isImageLoaded) return;

    const duration = 5000;
    const interval = 50;
    const increment = (interval / duration) * 100;

    timerRef.current = setInterval(() => {
      setProgress((prev) => {
        if (prev >= 100) {
          if (index < stories.length - 1) {
            setIndex((p) => p + 1);
            return 0;
          } else {
            onClose();
            return 100;
          }
        }
        return prev + increment;
      });
    }, interval);

    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
    };
  }, [index, isPaused, isImageLoaded, stories, onClose]);

  const currentStory = stories[index];
  if (!currentStory) return null;

  const isVideo =
    currentStory.media_type === 'video' ||
    currentStory.image_url?.match(/\.(mp4|webm|mov|avi)$/i);

  const goNext = useCallback(() => {
    if (index < stories.length - 1) {
      setIndex((p) => p + 1);
    } else {
      onClose();
    }
  }, [index, stories.length, onClose]);

  const goPrev = useCallback(() => {
    if (index > 0) {
      setIndex((p) => p - 1);
    }
  }, [index]);

  const handleDeleteStory = async () => {
    if (!currentStory || !userId || isDeleting) return;
    setIsDeleting(true);
    try {
      await supabase.from('stories').delete().eq('id', currentStory.id);
      const path = storagePathFromUrl(currentStory.image_url);
      if (path) await supabase.storage.from('public-media').remove([path]).catch(() => {});
      onClose();
      onStoryDeleted?.(currentStory.id);
      if (onRefreshStories) await onRefreshStories();
      setShowDeleteConfirm(false);
    } finally {
      setIsDeleting(false);
    }
  };

  const handleImageLoad = () => {
    setIsImageLoaded(true);
    setIsLoading(false);
  };

  const handleImageError = () => {
    setIsImageLoaded(true);
    setIsLoading(false);
    setTimeout(() => {
      if (index < stories.length - 1) setIndex((p) => p + 1);
      else onClose();
    }, 2000);
  };

  const handleVideoLoad = () => {
    setIsImageLoaded(true);
    setIsLoading(false);
    const v = videoRef.current;
    if (!v) return;
    v.muted = !soundOn;
    v.play().catch(() => {
      v.muted = true;
      setSoundOn(false);
      v.play().catch(() => {});
    });
  };

  const handleVideoTimeUpdate = () => {
    const v = videoRef.current;
    if (!v || !v.duration || isNaN(v.duration) || !isFinite(v.duration)) return;
    setProgress((v.currentTime / v.duration) * 100);
  };

  const handleVideoEnded = () => {
    goNext();
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    const touch = e.touches[0];
    touchStartXRef.current = touch.clientX;
    touchStartTimeRef.current = Date.now();
    isLongPressRef.current = false;

    longPressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      setIsPaused(true);
    }, 200);
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    const touch = e.changedTouches[0];
    const deltaX = touch.clientX - touchStartXRef.current;
    const deltaTime = Date.now() - touchStartTimeRef.current;

    if (isLongPressRef.current) {
      setIsPaused(false);
      isLongPressRef.current = false;
      return;
    }

    if (Math.abs(deltaX) > 50) {
      if (deltaX < 0) goNext();
      else goPrev();
      return;
    }

    if (deltaTime < 300) {
      const screenWidth = window.innerWidth;
      const tapX = touch.clientX;
      if (tapX < screenWidth / 3) goPrev();
      else if (tapX > (screenWidth * 2) / 3) goNext();
    }
  };

  const handleTouchCancel = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    setIsPaused(false);
    isLongPressRef.current = false;
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    touchStartXRef.current = e.clientX;
    touchStartTimeRef.current = Date.now();
    isLongPressRef.current = false;

    longPressTimerRef.current = setTimeout(() => {
      isLongPressRef.current = true;
      setIsPaused(true);
    }, 200);
  };

  const handleMouseUp = (e: React.MouseEvent) => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }

    if (isLongPressRef.current) {
      setIsPaused(false);
      isLongPressRef.current = false;
      return;
    }

    const deltaX = e.clientX - touchStartXRef.current;
    const deltaTime = Date.now() - touchStartTimeRef.current;

    if (Math.abs(deltaX) > 50) {
      if (deltaX < 0) goNext();
      else goPrev();
      return;
    }

    if (deltaTime < 300) {
      const screenWidth = window.innerWidth;
      const tapX = e.clientX;
      if (tapX < screenWidth / 3) goPrev();
      else if (tapX > (screenWidth * 2) / 3) goNext();
    }
  };

  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current);
    };
  }, []);

  return (
    <div
      translate="no"
      className="fixed inset-0 z-[100] bg-black flex flex-col select-none"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchCancel}
      onMouseDown={handleMouseDown}
      onMouseUp={handleMouseUp}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div className="flex gap-1 px-3 pt-3 pb-2 flex-shrink-0 z-30">
        {stories.map((_, i) => (
          <div
            key={i}
            className="flex-1 h-0.5 bg-zinc-600 rounded-full overflow-hidden cursor-pointer"
            onClick={(e) => {
              e.stopPropagation();
              setIndex(i);
            }}
          >
            <div
              className="h-full bg-white transition-none"
              style={{
                width: i < index ? '100%' : i === index ? `${progress}%` : '0%',
              }}
            />
          </div>
        ))}
      </div>

      <div className="flex items-center justify-between px-4 py-2 flex-shrink-0 z-30">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-full bg-zinc-800 overflow-hidden border-2 border-white flex-shrink-0">
            {currentStory.image_url ? (
              <img src={currentStory.image_url} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-indigo-600">
                <Scissors className="w-4 h-4 text-white" />
              </div>
            )}
          </div>
          <div className="text-left min-w-0">
            <p className="text-white font-semibold text-sm truncate">Story</p>
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <span>
                {new Date(currentStory.created_at).toLocaleTimeString('fr-FR', {
                  hour: '2-digit',
                  minute: '2-digit',
                })}
              </span>
              <span className="flex items-center gap-0.5">
                <Clock className="w-3 h-3" />
                <span>{getTimeRemaining(currentStory.created_at)}</span>
              </span>
              <span className="flex items-center gap-0.5">
                <Eye className="w-3 h-3" />
                <span>{currentStory.view_count || 0}</span>
              </span>
              <span className="flex items-center gap-0.5">
                <Heart className="w-3 h-3" />
                <span>{currentStory.like_count || 0}</span>
              </span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-2 flex-shrink-0">
          {isVideo && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                const v = videoRef.current;
                if (!v) return;
                const next = !soundOn;
                setSoundOn(next);
                v.muted = !next;
              }}
              className="text-white/70 hover:text-white transition p-1.5 rounded-full hover:bg-white/10"
            >
              {soundOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
            </button>
          )}
          <button
            onClick={(e) => {
              e.stopPropagation();
              setShowDeleteConfirm(true);
            }}
            disabled={isDeleting}
            className="text-white/70 hover:text-red-400 transition p-1.5 rounded-full hover:bg-red-500/20 disabled:opacity-50"
          >
            <Trash2 className="w-5 h-5" />
          </button>
          <button
            onClick={(e) => {
              e.stopPropagation();
              onClose();
            }}
            className="text-white/70 hover:text-white transition p-1.5 rounded-full hover:bg-white/10"
          >
            <X className="w-6 h-6" />
          </button>
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center px-2 py-1 min-h-0 relative">
        {isLoading && (
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <div className="w-10 h-10 border-3 border-zinc-600 border-t-white rounded-full animate-spin" />
          </div>
        )}
        <div className="relative w-full h-full flex items-center justify-center">
          {isVideo ? (
            <video
              key={currentStory.id}
              ref={videoRef}
              src={currentStory.image_url}
              className="w-full h-full object-contain rounded-lg"
              playsInline
              autoPlay
              preload="auto"
              muted={!soundOn}
              onLoadedData={handleVideoLoad}
              onTimeUpdate={handleVideoTimeUpdate}
              onEnded={handleVideoEnded}
              onError={handleImageError}
              style={{ backgroundColor: 'black' }}
            />
          ) : (
            <img
              key={currentStory.id}
              src={currentStory.image_url}
              alt=""
              className={`w-full h-full object-contain rounded-lg transition-opacity duration-300 ${
                isImageLoaded ? 'opacity-100' : 'opacity-0'
              }`}
              onLoad={handleImageLoad}
              onError={handleImageError}
              draggable={false}
            />
          )}
        </div>
      </div>

      <button
        onClick={(e) => {
          e.stopPropagation();
          goPrev();
        }}
        className="hidden md:flex absolute left-0 top-1/2 -translate-y-1/2 w-12 h-24 items-center justify-start pl-2 text-white/30 hover:text-white/60 transition z-20"
      >
        <ChevronLeft className="w-8 h-8" />
      </button>
      <button
        onClick={(e) => {
          e.stopPropagation();
          goNext();
        }}
        className="hidden md:flex absolute right-0 top-1/2 -translate-y-1/2 w-12 h-24 items-center justify-end pr-2 text-white/30 hover:text-white/60 transition z-20"
      >
        <ChevronRight className="w-8 h-8" />
      </button>

      {showDeleteConfirm && (
        <div
          className="absolute inset-0 bg-black/60 flex items-center justify-center z-40"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="bg-zinc-900 rounded-2xl p-6 max-w-sm w-full mx-4 border border-zinc-700">
            <h3 className="text-white font-bold text-lg mb-2">Supprimer la story ?</h3>
            <p className="text-zinc-400 text-sm mb-4">Cette action est irréversible.</p>
            <div className="flex gap-3">
              <button
                onClick={handleDeleteStory}
                disabled={isDeleting}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white font-semibold py-2.5 rounded-xl transition disabled:opacity-50"
              >
                {isDeleting ? 'Suppression...' : 'Supprimer'}
              </button>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold py-2.5 rounded-xl transition"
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

// ═══════════════════════════════════════════════════════════════════
// 🔥 TIKTOK VIDEO
// ═══════════════════════════════════════════════════════════════════
function TikTokVideo({
  src,
  active,
  soundOn,
  onSoundChange,
  poster,
  preload = 'auto',
}: {
  src: string;
  active: boolean;
  soundOn: boolean;
  onSoundChange: (v: boolean) => void;
  poster?: string;
  preload?: 'none' | 'metadata' | 'auto';
}) {
  const ref = useRef<HTMLVideoElement>(null);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;

    if (active) {
      v.muted = !soundOn;
      const playPromise = v.play();
      if (playPromise && typeof playPromise.catch === 'function') {
        playPromise.catch(() => {
          v.muted = true;
          onSoundChange(false);
          v.play().catch(() => {});
        });
      }
    } else {
      v.pause();
      try {
        v.currentTime = 0;
      } catch {}
      v.muted = true;
    }
  }, [active, soundOn, onSoundChange]);

  useEffect(() => {
    const v = ref.current;
    if (!v) return;
    v.muted = !soundOn;
  }, [soundOn]);

  return (
    <video
      ref={ref}
      src={src}
      poster={poster}
      className="w-full h-full object-contain"
      playsInline
      loop
      preload={preload}
      muted={!soundOn}
      style={{ backgroundColor: 'black' }}
    />
  );
}

// ═══════════════════════════════════════════════════════════════════
// 🔥 PORTFOLIO FEED VIEWER (scroll fluide via IntersectionObserver)
// ═══════════════════════════════════════════════════════════════════
function PortfolioFeedViewer({
  posts,
  initialIndex,
  profile,
  onClose,
  onPostDeleted,
  onPostUpdated,
  videoThumbnails,
}: {
  posts: PortfolioPost[];
  initialIndex: number;
  profile: Profile | null;
  onClose: () => void;
  onPostDeleted: (postId: string) => void;
  onPostUpdated: (postId: string, updates: Partial<PortfolioPost>) => void;
  videoThumbnails: Record<string, string>;
}) {
  const [currentIndex, setCurrentIndex] = useState(initialIndex);
  const [feedSoundOn, setFeedSoundOn] = useState(true);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<PortfolioComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(false);
  const [newComment, setNewComment] = useState('');
  const [postingComment, setPostingComment] = useState(false);
  const [deletingCommentId, setDeletingCommentId] = useState<string | null>(null);
  const commentsEndRef = useRef<HTMLDivElement>(null);

  const feedRef = useRef<HTMLDivElement>(null);
  const viewedPostsRef = useRef<Set<string>>(new Set());
  const observerRef = useRef<IntersectionObserver | null>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);

  const currentPost = posts[currentIndex];

  useEffect(() => {
    const handle = navStack.push('PortfolioFeedViewer', () => {
      onClose();
      return true;
    });
    return () => handle.pop();
  }, [onClose]);

  useEffect(() => {
    if (!showComments) return;
    const handle = navStack.push('PortfolioFeedViewer-Comments', () => {
      setShowComments(false);
      setComments([]);
      return true;
    });
    return () => handle.pop();
  }, [showComments]);

  useEffect(() => {
    if (!showDeleteConfirm) return;
    const handle = navStack.push('PortfolioFeedViewer-DeleteConfirm', () => {
      setShowDeleteConfirm(false);
      return true;
    });
    return () => handle.pop();
  }, [showDeleteConfirm]);

  useEffect(() => {
    const raf1 = requestAnimationFrame(() => {
      const raf2 = requestAnimationFrame(() => {
        const container = feedRef.current;
        if (!container) return;
        const target = itemRefs.current[initialIndex];
        if (target) {
          target.scrollIntoView({
            behavior: 'instant' as ScrollBehavior,
            block: 'start',
          });
        }
      });
      return () => cancelAnimationFrame(raf2);
    });
    return () => cancelAnimationFrame(raf1);
  }, []);

  useEffect(() => {
    const container = feedRef.current;
    if (!container) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let bestEntry: IntersectionObserverEntry | null = null;
        let bestRatio = 0;

        for (const entry of entries) {
          if (entry.isIntersecting && entry.intersectionRatio > bestRatio) {
            bestRatio = entry.intersectionRatio;
            bestEntry = entry;
          }
        }

        if (bestEntry !== null && bestRatio > 0.6) {
          const idx = Number((bestEntry.target as HTMLElement).dataset.index);
          if (!isNaN(idx) && idx !== currentIndex) {
            setCurrentIndex(idx);
            setFeedSoundOn(true);
          }
        }
      },
      {
        root: container,
        threshold: [0, 0.25, 0.5, 0.75, 1],
      }
    );

    observerRef.current = observer;

    itemRefs.current.forEach((el) => {
      if (el) observer.observe(el);
    });

    return () => {
      observer.disconnect();
      observerRef.current = null;
    };
  }, [currentIndex]);

  useEffect(() => {
    if (!currentPost?.id) return;
    if (viewedPostsRef.current.has(currentPost.id)) return;
    viewedPostsRef.current.add(currentPost.id);

    (async () => {
      const recorded = await recordPostView(currentPost.id, profile?.id || null);
      if (recorded) {
        const realCount = await fetchRealViewCount(currentPost.id);
        onPostUpdated(currentPost.id, { view_count: realCount });
      }
    })();
  }, [currentPost?.id, profile?.id, onPostUpdated]);

  const loadComments = useCallback(async (postId: string) => {
    setCommentsLoading(true);
    try {
      const { data, error } = await supabase
        .from('portfolio_comments')
        .select('*')
        .eq('post_id', postId)
        .order('created_at', { ascending: true });

      if (!error) setComments(data || []);
      else setComments([]);
    } finally {
      setCommentsLoading(false);
    }
  }, []);

  useEffect(() => {
    if (showComments && currentPost) loadComments(currentPost.id);
  }, [showComments, currentPost, loadComments]);

  const handleAddComment = useCallback(async () => {
    if (!currentPost || !newComment.trim() || postingComment) return;
    setPostingComment(true);

    try {
      const authorName = profile?.salon_name || profile?.full_name || 'Salon';
      const authorAvatar = profile?.avatar_url || null;

      const { data: inserted, error } = await supabase
        .from('portfolio_comments')
        .insert({
          post_id: currentPost.id,
          profile_id: profile?.id || null,
          device_id: null,
          author_name: authorName,
          author_avatar: authorAvatar,
          content: newComment.trim(),
        })
        .select()
        .single();

      if (error) return;

      setComments((prev) => [...prev, inserted as PortfolioComment]);
      setNewComment('');

      const realCount = await fetchCommentCount(currentPost.id);
      onPostUpdated(currentPost.id, { comment_count: realCount });
    } finally {
      setPostingComment(false);
    }
  }, [currentPost, newComment, postingComment, profile, onPostUpdated]);

  const handleDeleteComment = useCallback(
    async (commentId: string) => {
      if (!currentPost) return;
      setDeletingCommentId(commentId);
      try {
        await supabase.from('portfolio_comments').delete().eq('id', commentId);
        setComments((prev) => prev.filter((c) => c.id !== commentId));
        const realCount = await fetchCommentCount(currentPost.id);
        onPostUpdated(currentPost.id, { comment_count: realCount });
      } finally {
        setDeletingCommentId(null);
      }
    },
    [currentPost, onPostUpdated]
  );

  const handleDeletePost = useCallback(async () => {
    if (!currentPost || isDeleting) return;
    setIsDeleting(true);
    try {
      await supabase.from('portfolio_posts').delete().eq('id', currentPost.id);
      const path = storagePathFromUrl(currentPost.image_url);
      if (path) await supabase.storage.from('public-media').remove([path]).catch(() => {});
      setShowDeleteConfirm(false);
      if (posts.length <= 1) onClose();
      onPostDeleted(currentPost.id);
    } finally {
      setIsDeleting(false);
    }
  }, [currentPost, isDeleting, posts.length, onPostDeleted, onClose]);

  const formatRelativeTime = (dateStr: string): string => {
    try {
      const diff = Date.now() - new Date(dateStr).getTime();
      const seconds = Math.floor(diff / 1000);
      const minutes = Math.floor(seconds / 60);
      const hours = Math.floor(minutes / 60);
      const days = Math.floor(hours / 24);

      if (seconds < 60) return "à l'instant";
      if (minutes < 60) return `il y a ${minutes} min`;
      if (hours < 24) return `il y a ${hours} h`;
      if (days < 7) return `il y a ${days} j`;
      return new Date(dateStr).toLocaleDateString('fr-FR', {
        day: '2-digit',
        month: 'short',
      });
    } catch {
      return '';
    }
  };

  if (!currentPost) return null;

  return (
    <div translate="no" className="fixed inset-0 z-[150] bg-black text-white overflow-hidden">
      <header className="absolute top-0 left-0 right-0 z-40 bg-gradient-to-b from-black/90 to-transparent px-4 pt-4 pb-8 pointer-events-none">
        <div className="flex items-center gap-3 pointer-events-auto">
          <button onClick={onClose} className="p-1 text-white hover:opacity-80">
            <ChevronLeft className="w-6 h-6" />
          </button>
          <div className="flex-1 min-w-0 flex items-center gap-2">
            <div className="w-8 h-8 rounded-full overflow-hidden bg-zinc-800 border border-white/20 flex-shrink-0">
              {profile?.avatar_url ? (
                <img src={profile.avatar_url} alt="" className="w-full h-full object-cover" />
              ) : (
                <div className="w-full h-full flex items-center justify-center">
                  <Scissors className="w-4 h-4 text-white" />
                </div>
              )}
            </div>
            <div className="min-w-0">
              <p className="font-bold text-sm truncate">
                {profile?.salon_name || profile?.full_name || 'Mon Salon'}
              </p>
              <p className="text-[10px] text-white/60 truncate">
                Ma publication • {formatRelativeTime(currentPost.created_at)}
              </p>
            </div>
          </div>

          <button
            onClick={() => setShowDeleteConfirm(true)}
            className="p-2 rounded-full hover:bg-red-500/20 text-white/70 hover:text-red-400 transition flex-shrink-0"
          >
            <Trash2 className="w-5 h-5" />
          </button>
        </div>
      </header>

      <div
        ref={feedRef}
        className="h-full overflow-y-scroll snap-y snap-mandatory"
        style={{
          scrollSnapType: 'y mandatory',
          WebkitOverflowScrolling: 'touch',
          scrollBehavior: 'smooth',
        }}
      >
        {posts.map((post, index) => {
          const isVideo = post.media_type === 'video';
          const isActive = index === currentIndex;
          const poster = videoThumbnails[`post:${post.id}`];

          return (
            <div
              key={post.id}
              ref={(el) => {
                itemRefs.current[index] = el;
              }}
              data-index={index}
              data-feed-item
              className="relative h-full w-full snap-start snap-always flex items-center justify-center"
              style={{ scrollSnapAlign: 'start', height: '100vh' }}
            >
              <div className="absolute inset-0 flex items-center justify-center bg-black">
                {isVideo ? (
                  <TikTokVideo
                    src={post.image_url}
                    active={isActive}
                    soundOn={feedSoundOn}
                    onSoundChange={setFeedSoundOn}
                    preload={isActive || index === currentIndex + 1 ? 'auto' : 'metadata'}
                    poster={poster}
                  />
                ) : (
                  <img
                    src={post.image_url}
                    alt=""
                    className="max-w-full max-h-full object-contain"
                    loading="lazy"
                    draggable={false}
                  />
                )}
              </div>

              <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-transparent to-black/60 pointer-events-none" />

              {isVideo && isActive && (
                <button
                  onClick={() => setFeedSoundOn((s) => !s)}
                  className="absolute top-20 right-4 z-30 p-2.5 rounded-full bg-black/50 backdrop-blur-sm text-white active:scale-95"
                >
                  {feedSoundOn ? <Volume2 className="w-5 h-5" /> : <VolumeX className="w-5 h-5" />}
                </button>
              )}

              <div className="absolute right-3 bottom-32 z-30 flex flex-col items-center gap-5">
                <div className="flex flex-col items-center gap-1">
                  <div className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center">
                    <Heart className="w-7 h-7 text-white/70" />
                  </div>
                  <span className="text-white text-xs font-semibold drop-shadow-lg">
                    {post.like_count || 0}
                  </span>
                </div>

                <button
                  onClick={() => {
                    setCurrentIndex(index);
                    setShowComments(true);
                  }}
                  className="flex flex-col items-center gap-1 active:scale-90 transition"
                >
                  <div className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center">
                    <MessageCircle className="w-7 h-7 text-white" />
                  </div>
                  <span className="text-white text-xs font-semibold drop-shadow-lg">
                    {post.comment_count || 0}
                  </span>
                </button>

                <div className="flex flex-col items-center gap-1">
                  <div className="w-12 h-12 rounded-full bg-black/40 backdrop-blur-sm flex items-center justify-center">
                    <Eye className="w-7 h-7 text-white/70" />
                  </div>
                  <span className="text-white text-xs font-semibold drop-shadow-lg">
                    {post.view_count || 0}
                  </span>
                </div>
              </div>

              <div className="absolute left-3 right-20 bottom-6 z-30">
                {post.caption && (
                  <p className="text-white text-sm leading-snug drop-shadow-lg line-clamp-3 mb-1">
                    {post.caption}
                  </p>
                )}
                <div className="flex items-center gap-1.5 text-white/90 text-xs">
                  <Music className="w-3 h-3" />
                  <span className="drop-shadow-lg truncate">
                    {post.media_type === 'video' ? 'Vidéo' : 'Photo'} •{' '}
                    {formatRelativeTime(post.created_at)}
                  </span>
                </div>
              </div>

              <div className="absolute top-20 left-1/2 -translate-x-1/2 z-20 text-white text-xs font-semibold bg-black/40 backdrop-blur-sm px-3 py-1 rounded-full">
                {index + 1} / {posts.length}
              </div>
            </div>
          );
        })}
      </div>

      {showComments && currentPost && (
        <div
          className="fixed inset-0 z-[160] bg-black/70 flex items-end sm:items-center sm:justify-center"
          onClick={() => setShowComments(false)}
        >
          <div
            className="bg-zinc-950 w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl flex flex-col max-h-[85vh] sm:max-h-[80vh]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-1 bg-zinc-700 rounded-full mx-auto mt-3 sm:hidden flex-shrink-0" />
            <div className="flex items-center justify-between p-4 border-b border-zinc-800 flex-shrink-0">
              <h3 className="font-bold text-white text-base">
                Commentaires ({comments.length})
              </h3>
              <button
                onClick={() => setShowComments(false)}
                className="p-1.5 rounded-full hover:bg-zinc-800 transition"
              >
                <X className="w-5 h-5 text-white" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-4 py-3">
              {commentsLoading ? (
                <div className="flex items-center justify-center py-12">
                  <Loader2 className="w-6 h-6 text-zinc-500 animate-spin" />
                </div>
              ) : comments.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-center">
                  <MessageCircle className="w-12 h-12 text-zinc-700 mb-3" />
                  <p className="text-white font-semibold text-sm">Aucun commentaire</p>
                  <p className="text-zinc-500 text-xs mt-1">
                    Vos clients peuvent commenter vos photos
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {comments.map((comment) => {
                    const isDeleting = deletingCommentId === comment.id;

                    return (
                      <div key={comment.id} className="flex items-start gap-3 group">
                        <div className="w-9 h-9 rounded-full bg-zinc-800 overflow-hidden flex-shrink-0 border border-zinc-700">
                          {comment.author_avatar ? (
                            <img
                              src={comment.author_avatar}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <Scissors className="w-4 h-4 text-zinc-500" />
                            </div>
                          )}
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm leading-relaxed break-words">
                            <span className="font-semibold text-white">
                              {comment.author_name}
                            </span>{' '}
                            <span className="text-zinc-200">{comment.content}</span>
                          </p>
                          <p className="text-[10px] text-zinc-500 mt-0.5">
                            {formatRelativeTime(comment.created_at)}
                          </p>
                        </div>
                        <button
                          onClick={() => handleDeleteComment(comment.id)}
                          disabled={isDeleting}
                          className="text-zinc-600 hover:text-red-400 transition p-1 flex-shrink-0 disabled:opacity-50"
                        >
                          {isDeleting ? (
                            <Loader2 className="w-4 h-4 animate-spin" />
                          ) : (
                            <Trash2 className="w-4 h-4" />
                          )}
                        </button>
                      </div>
                    );
                  })}
                  <div ref={commentsEndRef} />
                </div>
              )}
            </div>

            <div className="border-t border-zinc-800 p-3 flex-shrink-0 bg-zinc-950 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder="Répondre à un client..."
                  value={newComment}
                  onChange={(e) => setNewComment(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleAddComment();
                    }
                  }}
                  disabled={postingComment}
                  maxLength={500}
                  className="flex-1 min-w-0 bg-zinc-800 border border-zinc-700 rounded-full px-4 py-2.5 text-white text-sm placeholder-zinc-500 focus:outline-none focus:border-zinc-500 transition disabled:opacity-50"
                  style={{ fontSize: '16px' }}
                />
                <button
                  onClick={handleAddComment}
                  disabled={!newComment.trim() || postingComment}
                  className="flex-shrink-0 w-11 h-11 rounded-full bg-emerald-600 hover:bg-emerald-700 disabled:opacity-40 disabled:cursor-not-allowed transition active:scale-95 flex items-center justify-center"
                >
                  {postingComment ? (
                    <Loader2 className="w-5 h-5 text-white animate-spin" />
                  ) : (
                    <Send className="w-5 h-5 text-white" />
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showDeleteConfirm && (
        <div className="fixed inset-0 z-[170] bg-black/70 flex items-center justify-center p-4">
          <div className="bg-zinc-900 rounded-2xl p-6 max-w-sm w-full border border-zinc-700 shadow-2xl">
            <h3 className="text-white font-bold text-lg mb-2">
              Supprimer cette publication ?
            </h3>
            <p className="text-zinc-400 text-sm mb-4">
              Cette action est irréversible. Les likes et vues sont conservés dans
              l'historique.
            </p>
            <div className="flex gap-3">
              <button
                onClick={handleDeletePost}
                disabled={isDeleting}
                className="flex-1 bg-red-600 hover:bg-red-700 text-white font-semibold py-2.5 rounded-xl transition disabled:opacity-50 flex items-center justify-center gap-2"
              >
                {isDeleting ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Suppression...
                  </>
                ) : (
                  'Supprimer'
                )}
              </button>
              <button
                onClick={() => setShowDeleteConfirm(false)}
                className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold py-2.5 rounded-xl transition"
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

// ═══════════════════════════════════════════════════════════════════
// 🔥 COMPOSANT PRINCIPAL
// ═══════════════════════════════════════════════════════════════════
export default function SalonProfile({ userId }: SalonProfileProps) {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileLoading, setProfileLoading] = useState(true);
  const [salonStats, setSalonStats] = useState<SalonStats>({
    followers: 0,
    following: 0,
    likes: 0,
    totalReviews: 0,
    averageRating: 0,
  });

  const [stories, setStories] = useState<Story[]>([]);
  const [uploadingStories, setUploadingStories] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<File[]>([]);
  const [filePreviews, setFilePreviews] = useState<
    { file: File; preview: string; type: 'image' | 'video' }[]
  >([]);
  const [uploadProgress, setUploadProgress] = useState(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isUploadingFromGallery, setIsUploadingFromGallery] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string>('');
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [showStoryViewer, setShowStoryViewer] = useState(false);
  const [storyViewerIndex, setStoryViewerIndex] = useState(0);

  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editDescription, setEditDescription] = useState('');
  const [editAvatarFile, setEditAvatarFile] = useState<File | null>(null);
  const [editAvatarPreview, setEditAvatarPreview] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);
  const [, setProfileImageError] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);

  const [showLocationEditor, setShowLocationEditor] = useState(false);

  const [portfolioPosts, setPortfolioPosts] = useState<PortfolioPost[]>([]);
  const [uploadingPortfolio, setUploadingPortfolio] = useState(false);
  const [showPortfolioManager, setShowPortfolioManager] = useState(false);
  const [portfolioDeleteConfirm, setPortfolioDeleteConfirm] = useState<string | null>(null);
  const portfolioInputRef = useRef<HTMLInputElement>(null);

  const [showFeedViewer, setShowFeedViewer] = useState(false);
  const [feedViewerIndex, setFeedViewerIndex] = useState(0);

  const [videoThumbnails, setVideoThumbnails] = useState<Record<string, string>>({});
  const thumbJobsRef = useRef<Set<string>>(new Set());

  const [photosRevealed, setPhotosRevealed] = useState(false);
  const [portfolioManagerPhotosRevealed, setPortfolioManagerPhotosRevealed] = useState(false);

  const MAX_STORIES = 10;
  const MAX_FILE_SIZE = 50 * 1024 * 1024;

  const savedScrollYRef = useRef<number>(0);

  const hasLocation = isValidCoords(profile?.latitude, profile?.longitude);

  const profilePromiseRef = useRef<{ userId: string; promise: Promise<any | null> } | null>(null);

  const ensureProfile = useCallback((uid: string): Promise<any | null> => {
    if (profilePromiseRef.current?.userId === uid) {
      return profilePromiseRef.current.promise;
    }

    const promise = (async () => {
      const existing = await fetchProfileRow(uid);
      if (existing) return existing;

      const created = await insertProfileRow(uid);
      if (created) return created;

      return await fetchProfileRow(uid);
    })().then((p) => {
      if (!p && profilePromiseRef.current?.userId === uid) profilePromiseRef.current = null;
      return p;
    });

    profilePromiseRef.current = { userId: uid, promise };
    return promise;
  }, []);

  const getProfileId = useCallback(
    async (uid: string): Promise<string | null> => {
      const p = await ensureProfile(uid);
      return p?.id || null;
    },
    [ensureProfile]
  );

  const closeEditing = useCallback(() => {
    setIsEditing(false);
    setEditAvatarFile(null);
    setEditAvatarPreview(null);
  }, []);

  const cancelPreview = useCallback(() => {
    setFilePreviews((prev) => {
      prev.forEach((p) => URL.revokeObjectURL(p.preview));
      return [];
    });
    setShowPreviewModal(false);
    setSelectedFiles([]);
  }, []);

  // ═══════════════════════════════════════════════════════════════
  // 🔥 NAVIGATION STACK (ordre : du plus profond au moins profond)
  // ═══════════════════════════════════════════════════════════════

  useEffect(() => {
    if (!showPreviewModal) return;
    const handle = navStack.push('SalonProfile-PreviewModal', () => {
      cancelPreview();
      return true;
    });
    return () => handle.pop();
  }, [showPreviewModal, cancelPreview]);

  useEffect(() => {
    if (!showLocationEditor) return;
    const handle = navStack.push('SalonProfile-LocationEditor', () => {
      setShowLocationEditor(false);
      return true;
    });
    return () => handle.pop();
  }, [showLocationEditor]);

  useEffect(() => {
    if (!showStoryViewer) return;
    const handle = navStack.push('SalonProfile-StoryViewer', () => {
      setShowStoryViewer(false);
      return true;
    });
    return () => handle.pop();
  }, [showStoryViewer]);

  useEffect(() => {
    if (!showFeedViewer) return;
    const handle = navStack.push('SalonProfile-Feed', () => {
      setShowFeedViewer(false);
      return true;
    });
    return () => handle.pop();
  }, [showFeedViewer]);

  useEffect(() => {
    if (!portfolioDeleteConfirm) return;
    const handle = navStack.push('SalonProfile-PortfolioDeleteConfirm', () => {
      setPortfolioDeleteConfirm(null);
      return true;
    });
    return () => handle.pop();
  }, [portfolioDeleteConfirm]);

  useEffect(() => {
    if (!showPortfolioManager) return;
    const handle = navStack.push('SalonProfile-PortfolioManager', () => {
      setShowPortfolioManager(false);
      return true;
    });
    return () => handle.pop();
  }, [showPortfolioManager]);

  useEffect(() => {
    if (!isEditing) return;
    const handle = navStack.push('SalonProfile-Edit', () => {
      closeEditing();
      return true;
    });
    return () => handle.pop();
  }, [isEditing, closeEditing]);

  useEffect(() => {
    if (showFeedViewer) return;
    if (showPortfolioManager) return;

    const timer = setTimeout(() => {
      if (savedScrollYRef.current > 0) {
        window.scrollTo({
          top: savedScrollYRef.current,
          behavior: 'instant' as ScrollBehavior,
        });
      }
    }, 50);

    return () => clearTimeout(timer);
  }, [showFeedViewer, showPortfolioManager]);

  const loadProfile = useCallback(async () => {
    if (!userId) {
      setProfileLoading(false);
      return;
    }

    try {
      const profileData = await ensureProfile(userId);

      if (profileData) {
        setProfile({
          id: profileData.id,
          user_id: profileData.user_id,
          full_name: profileData.full_name || 'Mon Salon',
          salon_name: profileData.salon_name || 'Mon Salon',
          avatar_url: profileData.avatar_url || null,
          cover_image: profileData.cover_image || null,
          description: profileData.description || '',
          address: profileData.address || '',
          latitude: profileData.latitude || 0,
          longitude: profileData.longitude || 0,
          phone: profileData.phone || '',
        });
        setEditName(profileData.full_name || 'Mon Salon');
        setEditDescription(profileData.description || '');
      } else {
        setProfile(null);
      }
    } catch (err) {
      console.error('❌ Erreur chargement profil:', err);
    } finally {
      setProfileLoading(false);
    }
  }, [userId, ensureProfile]);

  const loadStories = useCallback(async () => {
    if (!userId) return;

    const profileId = await getProfileId(userId);
    if (!profileId) return;

    try {
      await deleteExpiredStories();

      const { data, error } = await supabase
        .from('stories')
        .select('*')
        .eq('profile_id', profileId)
        .gte('expires_at', new Date().toISOString())
        .order('created_at', { ascending: false });

      if (!error && data) {
        setStories(data);

        data
          .filter(
            (s: any) =>
              s.media_type === 'video' ||
              s.image_url?.match(/\.(mp4|webm|mov|avi)$/i)
          )
          .forEach(async (s: any) => {
            const key = `story:${s.id}`;
            if (thumbJobsRef.current.has(key)) return;
            thumbJobsRef.current.add(key);
            const thumb = await captureVideoThumbnail(s.image_url);
            if (thumb) setVideoThumbnails((prev) => ({ ...prev, [key]: thumb }));
          });
      }
    } catch (err) {
      console.error('Erreur chargement stories:', err);
    }
  }, [userId, getProfileId]);

  const refreshStories = useCallback(async () => {
    await loadStories();
  }, [loadStories]);

  const loadStats = useCallback(async () => {
    if (!userId) return;

    try {
      const profileId = await getProfileId(userId);
      if (!profileId) return;

      const { count: followersCount } = await supabase
        .from('followers')
        .select('*', { count: 'exact', head: true })
        .eq('following_id', profileId)
        .eq('status', 'active');

      const { count: followingCount } = await supabase
        .from('followers')
        .select('*', { count: 'exact', head: true })
        .eq('follower_id', profileId)
        .eq('status', 'active');

      const { data: myStoryIdsData } = await supabase
        .from('stories')
        .select('id')
        .eq('profile_id', profileId);

      const myStoryIds = (myStoryIdsData || []).map((s: any) => s.id);

      const { data: myPortfolioIdsData } = await supabase
        .from('portfolio_posts')
        .select('id')
        .eq('profile_id', profileId)
        .eq('is_active', true);

      const myPortfolioIds = (myPortfolioIdsData || []).map((p: any) => p.id);

      let storyLikesCount = 0;
      if (myStoryIds.length > 0) {
        const { count, error: likesError } = await supabase
          .from('likes')
          .select('*', { count: 'exact', head: true })
          .eq('target_type', 'story')
          .in('target_id', myStoryIds);

        if (!likesError) storyLikesCount = count || 0;
      }

      let portfolioLikesCount = 0;
      if (myPortfolioIds.length > 0) {
        const { count, error: likesError } = await supabase
          .from('likes')
          .select('*', { count: 'exact', head: true })
          .eq('target_type', 'portfolio')
          .in('target_id', myPortfolioIds);

        if (!likesError) portfolioLikesCount = count || 0;
      }

      const totalLikesCount = storyLikesCount + portfolioLikesCount;

      const { data: reviews } = await supabase
        .from('reviews')
        .select('rating')
        .eq('profile_id', profileId);

      const avgRating =
        reviews && reviews.length > 0
          ? reviews.reduce((sum: number, r: any) => sum + r.rating, 0) /
            reviews.length
          : 0;

      setSalonStats({
        followers: followersCount || 0,
        following: followingCount || 0,
        likes: totalLikesCount,
        totalReviews: reviews?.length || 0,
        averageRating: avgRating,
      });
    } catch (err) {
      console.error('Erreur chargement stats:', err);
    }
  }, [userId, getProfileId]);

  const loadPortfolio = useCallback(async () => {
    if (!userId) return;
    const profileId = await getProfileId(userId);
    if (!profileId) return;

    try {
      const { data, error } = await supabase
        .from('portfolio_posts')
        .select('*')
        .eq('profile_id', profileId)
        .eq('is_active', true)
        .order('created_at', { ascending: false });

      if (error) {
        console.error('Erreur chargement portfolio:', error);
        return;
      }

      const postIds = (data || []).map((p: any) => p.id);

      const likesCountMap: Record<string, number> = {};
      const viewsCountMap: Record<string, number> = {};
      const commentsCountMap: Record<string, number> = {};

      if (postIds.length > 0) {
        const { data: likesData } = await supabase
          .from('likes')
          .select('target_id')
          .eq('target_type', 'portfolio')
          .in('target_id', postIds);

        if (likesData) {
          likesData.forEach((l: any) => {
            likesCountMap[l.target_id] = (likesCountMap[l.target_id] || 0) + 1;
          });
        }

        const { data: viewsData } = await supabase
          .from('views')
          .select('target_id')
          .eq('target_type', 'portfolio')
          .in('target_id', postIds);

        if (viewsData) {
          viewsData.forEach((v: any) => {
            viewsCountMap[v.target_id] = (viewsCountMap[v.target_id] || 0) + 1;
          });
        }

        const { data: commentsData } = await supabase
          .from('portfolio_comments')
          .select('post_id')
          .in('post_id', postIds);

        if (commentsData) {
          commentsData.forEach((c: any) => {
            commentsCountMap[c.post_id] = (commentsCountMap[c.post_id] || 0) + 1;
          });
        }
      }

      const postsWithCounts = (data || []).map((p: any) => ({
        ...p,
        like_count: likesCountMap[p.id] ?? 0,
        view_count: viewsCountMap[p.id] ?? 0,
        comment_count: commentsCountMap[p.id] ?? 0,
      }));

      setPortfolioPosts(postsWithCounts);

      setPhotosRevealed(false);
      setPortfolioManagerPhotosRevealed(false);

      postsWithCounts
        .filter((p: any) => p.media_type === 'video')
        .slice(0, 20)
        .forEach(async (p: any) => {
          const key = `post:${p.id}`;
          if (thumbJobsRef.current.has(key)) return;
          thumbJobsRef.current.add(key);
          const thumb = await captureVideoThumbnail(p.image_url);
          if (thumb) setVideoThumbnails((prev) => ({ ...prev, [key]: thumb }));
        });
    } catch (err) {
      console.error('Erreur chargement portfolio:', err);
    }
  }, [userId, getProfileId]);

  const handlePortfolioUpload = useCallback(
    async (e: React.ChangeEvent<HTMLInputElement>) => {
      const files = e.target.files;
      if (!files || files.length === 0 || !userId) return;

      const profileId = await getProfileId(userId);
      if (!profileId) {
        alert('Profil introuvable');
        return;
      }

      setUploadingPortfolio(true);
      try {
        const uploaded: any[] = [];

        for (const file of Array.from(files)) {
          if (!file.type.startsWith('image/') && !file.type.startsWith('video/'))
            continue;
          if (file.size > 50 * 1024 * 1024) {
            alert(`${file.name} dépasse 50 Mo`);
            continue;
          }

          const ext = file.name.split('.').pop();
          const fileName = `portfolio/${userId}/${Date.now()}_${Math.random()
            .toString(36)
            .slice(2, 8)}.${ext}`;

          const { error: upErr } = await supabase.storage
            .from('public-media')
            .upload(fileName, file, { cacheControl: '3600', upsert: false });

          if (upErr) throw upErr;

          const { data: urlData } = supabase.storage
            .from('public-media')
            .getPublicUrl(fileName);

          uploaded.push({
            profile_id: profileId,
            user_id: userId,
            image_url: urlData.publicUrl,
            media_type: file.type.startsWith('video/') ? 'video' : 'image',
            caption: '',
            like_count: 0,
            comment_count: 0,
            view_count: 0,
          });
        }

        if (uploaded.length > 0) {
          const { error: insertError } = await supabase
            .from('portfolio_posts')
            .insert(uploaded);

          if (insertError) throw insertError;

          await loadPortfolio();
          await loadStats();
          alert(
            `✅ ${uploaded.length} publication${
              uploaded.length > 1 ? 's' : ''
            } ajoutée${uploaded.length > 1 ? 's' : ''} !`
          );
        }
      } catch (err) {
        console.error('Erreur upload portfolio:', err);
        alert("Erreur lors de l'upload");
      } finally {
        setUploadingPortfolio(false);
        if (e.target) e.target.value = '';
      }
    },
    [userId, getProfileId, loadPortfolio, loadStats]
  );

  const handleDeletePortfolioPost = useCallback(
    async (postId: string, imageUrl: string) => {
      try {
        const { error } = await supabase
          .from('portfolio_posts')
          .delete()
          .eq('id', postId);

        if (error) throw error;

        const path = storagePathFromUrl(imageUrl);
        if (path) {
          await supabase.storage.from('public-media').remove([path]).catch(() => {});
        }

        setPortfolioPosts((prev) => prev.filter((p) => p.id !== postId));
        setPortfolioDeleteConfirm(null);
        await loadStats();
      } catch (err) {
        console.error('Erreur suppression:', err);
        alert('Erreur lors de la suppression');
      }
    },
    [loadStats]
  );

  const uploadSelectedStories = useCallback(async () => {
    if (selectedFiles.length === 0 || !userId) return;

    const profileId = await getProfileId(userId);
    if (!profileId) {
      alert('Erreur: impossible de trouver votre profil.');
      return;
    }

    setUploadingStories(true);
    setUploadProgress(0);
    setUploadStatus('Préparation des fichiers...');

    try {
      const totalFiles = selectedFiles.length;

      const uploadPromises = selectedFiles.map(async (file, i) => {
        const fileExt = file.name.split('.').pop();
        const fileName = `stories/${userId}/${Date.now()}_${i}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from('public-media')
          .upload(fileName, file, {
            cacheControl: '3600',
            upsert: true,
          });

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('public-media')
          .getPublicUrl(fileName);

        const mediaType = file.type.startsWith('video/') ? 'video' : 'image';

        const expiresAt = new Date();
        expiresAt.setHours(expiresAt.getHours() + 48);

        return {
          profile_id: profileId,
          image_url: urlData.publicUrl,
          title: '',
          expires_at: expiresAt.toISOString(),
          media_type: mediaType,
          view_count: 0,
          like_count: 0,
          is_active: true,
        };
      });

      setUploadStatus(`Upload de ${totalFiles} fichiers...`);

      const storyData = await Promise.all(uploadPromises);
      setUploadProgress(50);

      setUploadStatus('Publication...');
      const { error: insertError } = await supabase
        .from('stories')
        .insert(storyData);

      if (insertError) throw insertError;

      setUploadProgress(100);
      filePreviews.forEach((p) => URL.revokeObjectURL(p.preview));
      setSelectedFiles([]);
      setFilePreviews([]);
      setShowPreviewModal(false);
      await refreshStories();
      await loadStats();
      setUploadStatus('✅ Terminé !');

      setTimeout(() => {
        setIsUploadingFromGallery(false);
        setUploadingStories(false);
        setUploadProgress(0);
        setUploadStatus('');
      }, 1500);
    } catch (err) {
      console.error('Erreur upload stories:', err);
      setUploadStatus('❌ Erreur');
      setTimeout(() => {
        setIsUploadingFromGallery(false);
        setUploadingStories(false);
        setUploadProgress(0);
        setUploadStatus('');
      }, 2000);
    }
  }, [
    selectedFiles,
    filePreviews,
    userId,
    getProfileId,
    refreshStories,
    loadStats,
  ]);

  const handleSaveProfile = async () => {
    if (!userId || !profile) return;

    if (!isValidCoords(profile.latitude, profile.longitude)) {
      alert('⚠️ Veuillez partager votre position avant de sauvegarder.');
      return;
    }

    setSavingProfile(true);
    try {
      const newName = editName.trim() || profile.full_name;
      const newDescription = editDescription.trim() || profile.description;

      const updateData: Record<string, any> = {
        full_name: newName,
        salon_name: newName,
        description: newDescription,
        updated_at: new Date().toISOString(),
      };

      let avatarUrl = profile.avatar_url;
      if (editAvatarFile) {
        const fileExt = editAvatarFile.name.split('.').pop();
        const timestamp = Date.now();
        const randomStr = Math.random().toString(36).substring(2, 8);
        const fileName = `profiles/${userId}/avatar_${timestamp}_${randomStr}.${fileExt}`;

        const { error: uploadError } = await supabase.storage
          .from('public-media')
          .upload(fileName, editAvatarFile, {
            cacheControl: '3600',
            upsert: true,
          });

        if (uploadError) throw uploadError;

        const { data: urlData } = supabase.storage
          .from('public-media')
          .getPublicUrl(fileName);

        avatarUrl = urlData.publicUrl;
        updateData.avatar_url = avatarUrl;
      }

      const { data: updated, error: updateError } = await supabase
        .from('profiles')
        .update(updateData)
        .eq('user_id', userId)
        .select('id');

      if (updateError) throw updateError;
      if (!updated || updated.length === 0) {
        throw new Error('Aucun profil modifié (vérifiez la politique RLS).');
      }

      setProfile({
        ...profile,
        full_name: newName,
        salon_name: newName,
        description: newDescription,
        avatar_url: avatarUrl,
      });

      setIsEditing(false);
      setEditAvatarFile(null);
      setEditAvatarPreview(null);
      alert('Profil mis à jour avec succès !');
    } catch (err) {
      console.error('❌ Erreur sauvegarde profil:', err);
      alert('Erreur lors de la sauvegarde du profil');
    } finally {
      setSavingProfile(false);
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    if (files.length > MAX_STORIES) {
      alert(`Vous ne pouvez pas sélectionner plus de ${MAX_STORIES} stories à la fois`);
      return;
    }

    const newFiles: File[] = [];
    const newPreviews: { file: File; preview: string; type: 'image' | 'video' }[] = [];

    for (const file of Array.from(files)) {
      if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) continue;
      if (file.size > MAX_FILE_SIZE) {
        alert(`${file.name} dépasse 50 Mo`);
        continue;
      }

      const isVideo = file.type.startsWith('video/');
      newFiles.push(file);
      newPreviews.push({
        file,
        preview: URL.createObjectURL(file),
        type: isVideo ? 'video' : 'image',
      });
    }

    if (newFiles.length > 0) {
      setSelectedFiles((prev) => [...prev, ...newFiles]);
      setFilePreviews((prev) => [...prev, ...newPreviews]);
      setShowPreviewModal(true);
    }

    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const confirmUpload = () => {
    setShowPreviewModal(false);
    setIsUploadingFromGallery(true);
    setUploadProgress(0);
    uploadSelectedStories();
  };

  const removePreviewFile = (index: number) => {
    setFilePreviews((prev) => {
      const removed = prev[index];
      if (removed) URL.revokeObjectURL(removed.preview);
      return prev.filter((_, idx) => idx !== index);
    });
    setSelectedFiles((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleStoryDeleted = async () => {
    await refreshStories();
    await loadStats();
    setShowStoryViewer(false);
  };

  const handleAvatarSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Veuillez sélectionner une image');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      alert("L'image ne doit pas dépasser 5 Mo");
      return;
    }

    if (editAvatarPreview) URL.revokeObjectURL(editAvatarPreview);
    setEditAvatarFile(file);
    setEditAvatarPreview(URL.createObjectURL(file));
  };

  const handleAvatarClick = () => {
    if (isEditing) {
      avatarInputRef.current?.click();
    }
  };

  const openStoryViewer = (index: number) => {
    setStoryViewerIndex(index);
    setShowStoryViewer(true);
  };

  const openGallery = () => {
    fileInputRef.current?.click();
  };

  const handlePostDeleted = useCallback(
    (postId: string) => {
      setPortfolioPosts((prev) => {
        const newList = prev.filter((p) => p.id !== postId);
        if (newList.length === 0) {
          setShowFeedViewer(false);
        } else if (feedViewerIndex >= newList.length) {
          setFeedViewerIndex(newList.length - 1);
        }
        return newList;
      });
      loadStats();
    },
    [feedViewerIndex, loadStats]
  );

  const handlePostUpdated = useCallback(
    (postId: string, updates: Partial<PortfolioPost>) => {
      setPortfolioPosts((prev) =>
        prev.map((p) => (p.id === postId ? { ...p, ...updates } : p))
      );
    },
    []
  );

  useEffect(() => {
    const interval = setInterval(() => {
      deleteExpiredStories();
    }, 5 * 60 * 1000);

    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    if (userId) {
      loadProfile();
      loadStories();
      loadStats();
      loadPortfolio();
    } else {
      setProfileLoading(false);
    }
  }, [userId, loadProfile, loadStories, loadStats, loadPortfolio]);

  const locationEditorNode =
    showLocationEditor && profile ? (
      <ErrorBoundary>
        <SalonLocationEditor
          userId={userId}
          initialLatitude={profile.latitude}
          initialLongitude={profile.longitude}
          initialAddress={profile.address}
          onClose={() => setShowLocationEditor(false)}
          onSaved={(lat: number, lng: number, address?: string) => {
            setProfile((prev) =>
              prev
                ? { ...prev, latitude: lat, longitude: lng, address: address || prev.address }
                : prev
            );
          }}
        />
      </ErrorBoundary>
    ) : null;

  if (profileLoading) {
    return (
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4 mb-4">
        <div className="animate-pulse flex items-center gap-3">
          <div className="w-14 h-14 rounded-full bg-zinc-700" />
          <div className="flex-1 space-y-2">
            <div className="h-4 bg-zinc-700 rounded w-32" />
            <div className="h-3 bg-zinc-700 rounded w-24" />
          </div>
        </div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="bg-zinc-900 border border-zinc-700 rounded-2xl p-4 mb-4 text-center">
        <p className="text-zinc-400 text-sm">Aucun profil trouvé.</p>
        <button
          onClick={async () => {
            profilePromiseRef.current = null;
            setProfileLoading(true);
            await loadProfile();
          }}
          className="mt-2 bg-white text-black text-xs font-semibold px-4 py-2 rounded-lg hover:bg-zinc-200 transition"
        >
          Créer mon profil
        </button>
      </div>
    );
  }

  if (isEditing) {
    return (
      <div
        translate="no"
        className="bg-zinc-900 border border-zinc-700 rounded-2xl overflow-hidden mb-4"
      >
        <div className="p-3 border-b border-zinc-800 flex items-center gap-2">
          <button
            onClick={closeEditing}
            className="text-zinc-400 hover:text-white transition"
          >
            <ChevronLeft className="w-5 h-5" />
          </button>
          <h2 className="text-white font-bold text-base">Modifier le profil</h2>
        </div>

        <div className="p-3 space-y-4">
          <div className="flex items-center gap-3">
            <div
              onClick={handleAvatarClick}
              className="relative cursor-pointer group flex-shrink-0"
            >
              <div className="w-16 h-16 rounded-full bg-zinc-800 border-2 border-zinc-700 overflow-hidden">
                {editAvatarPreview ? (
                  <img
                    src={editAvatarPreview}
                    alt="Nouvel avatar"
                    className="w-full h-full object-cover"
                  />
                ) : profile.avatar_url ? (
                  <img
                    src={profile.avatar_url}
                    alt={profile.salon_name || profile.full_name}
                    className="w-full h-full object-cover"
                    onError={() => setProfileImageError(true)}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-purple-500 to-pink-500">
                    <span className="text-white text-xl font-bold">
                      {(profile.salon_name || profile.full_name || 'S')[0].toUpperCase()}
                    </span>
                  </div>
                )}
              </div>
              <div className="absolute bottom-0 right-0 bg-emerald-500 rounded-full p-1 border-2 border-zinc-900">
                <Camera className="w-3 h-3 text-white" />
              </div>
            </div>
            <div className="flex-1 min-w-0">
              <p className="text-zinc-500 text-xs">Touchez l'avatar pour le changer</p>
            </div>
            <input
              ref={avatarInputRef}
              type="file"
              accept="image/*"
              onChange={handleAvatarSelect}
              className="hidden"
            />
          </div>

          <div>
            <label className="text-zinc-400 text-xs mb-1 block">Nom du salon</label>
            <input
              type="text"
              value={editName}
              onChange={(e) => setEditName(e.target.value)}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-white"
              placeholder="Mon Salon"
            />
          </div>

          <div>
            <label className="text-zinc-400 text-xs mb-1 block">Description</label>
            <textarea
              value={editDescription}
              onChange={(e) => setEditDescription(e.target.value)}
              rows={3}
              className="w-full bg-zinc-800 border border-zinc-700 rounded-xl px-3 py-2 text-white text-sm focus:outline-none focus:border-white resize-none"
              placeholder="Décrivez votre salon..."
            />
          </div>

          <div className="flex gap-2">
            <button
              onClick={handleSaveProfile}
              disabled={savingProfile}
              className="flex-1 bg-white text-black font-semibold py-2.5 rounded-xl active:scale-[0.98] transition disabled:opacity-50 flex items-center justify-center gap-2 text-sm"
            >
              {savingProfile ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Enregistrement...
                </>
              ) : (
                <>
                  <Save className="w-4 h-4" /> Enregistrer
                </>
              )}
            </button>
            <button
              onClick={closeEditing}
              className="px-4 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold py-2.5 rounded-xl transition text-sm"
            >
              Annuler
            </button>
          </div>
        </div>
      </div>
    );
  }

  const photos = portfolioPosts.filter((p) => p.media_type !== 'video');
  const videos = portfolioPosts.filter((p) => p.media_type === 'video');

  // 🔥 Anneau dégradé Instagram
  const storyRingStyle: React.CSSProperties = {
    background:
      'conic-gradient(from 180deg at 50% 50%, #feda75 0deg, #fa7e1e 60deg, #d62976 120deg, #962fbf 200deg, #4f5bd5 280deg, #feda75 360deg)',
  };
  const seenRingStyle: React.CSSProperties = {
    background: '#3f3f46',
  };

  return (
    <div
      translate="no"
      className="bg-zinc-900 border border-zinc-700 rounded-2xl overflow-hidden mb-4"
    >
      <div className="flex items-center gap-3 p-3">
        <div className="relative flex-shrink-0">
          <div className="w-14 h-14 rounded-full overflow-hidden bg-zinc-800 border-2 border-zinc-700">
            {profile.avatar_url ? (
              <img src={profile.avatar_url} alt="" className="w-full h-full object-cover" />
            ) : (
              <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-purple-500 to-pink-500">
                <span className="text-white text-xl font-bold">
                  {(profile.salon_name || profile.full_name || 'S')[0].toUpperCase()}
                </span>
              </div>
            )}
          </div>
          <button
            onClick={() => setIsEditing(true)}
            className="absolute bottom-0 right-0 bg-emerald-500 rounded-full p-1 border-2 border-zinc-900"
          >
            <Camera className="w-3 h-3 text-white" />
          </button>
        </div>

        <div className="flex-1 min-w-0">
          <h2 className="text-white font-bold text-base truncate">
            {profile.salon_name || profile.full_name}
          </h2>
          <p className="text-zinc-400 text-xs truncate">
            {profile.phone || 'Téléphone non renseigné'}
          </p>
          {hasLocation && profile.address && (
            <p className="text-zinc-500 text-[10px] truncate flex items-center gap-1 mt-0.5">
              <MapPin className="w-3 h-3 text-emerald-400 flex-shrink-0" />
              {profile.address}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1 flex-shrink-0">
          <button
            onClick={() => setIsEditing(true)}
            className="p-2 bg-zinc-800 hover:bg-zinc-700 rounded-lg text-white transition"
            title="Modifier"
          >
            <Edit2 className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* ═══ 🔥 STORIES STYLE INSTAGRAM (bandeau circulaire) ═══ */}
      {(stories.length > 0 || true) && (
        <div className="px-3 pb-3">
          <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-none items-start">
            {/* Bulle "+ Ajouter" */}
            <button
              onClick={openGallery}
              disabled={uploadingStories}
              className="flex flex-col items-center gap-1 flex-shrink-0 disabled:opacity-50"
            >
              <div className="relative w-16 h-16 rounded-full p-[2.5px]" style={seenRingStyle}>
                <div className="w-full h-full rounded-full bg-zinc-900 flex items-center justify-center overflow-hidden">
                  <div className="w-[54px] h-[54px] rounded-full bg-zinc-800 flex items-center justify-center border border-zinc-700">
                    <Plus className="w-6 h-6 text-white" />
                  </div>
                </div>
              </div>
              <span className="text-[10px] text-zinc-300 max-w-[68px] truncate">
                Ajouter
              </span>
            </button>

            {/* Stories */}
            {stories.map((story, i) => {
              const isVideoStory =
                story.media_type === 'video' ||
                story.image_url.match(/\.(mp4|webm|mov|avi)$/i);
              const poster = videoThumbnails[`story:${story.id}`];
              const thumbSrc = isVideoStory ? poster : story.image_url;

              return (
                <button
                  key={story.id}
                  onClick={() => openStoryViewer(i)}
                  className="flex flex-col items-center gap-1 flex-shrink-0 active:scale-95 transition"
                >
                  <div
                    className="relative w-16 h-16 rounded-full p-[2.5px]"
                    style={storyRingStyle}
                  >
                    <div className="w-full h-full rounded-full bg-zinc-900 p-[2px]">
                      <div className="w-full h-full rounded-full overflow-hidden bg-zinc-800">
                        {thumbSrc ? (
                          <img
                            src={thumbSrc}
                            alt=""
                            className="w-full h-full object-cover"
                            draggable={false}
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-900">
                            <Play className="w-6 h-6 text-white/70 fill-white/70" />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Badge vidéo */}
                    {isVideoStory && (
                      <div className="absolute bottom-0.5 right-0.5 w-5 h-5 rounded-full bg-black/70 border border-white/30 flex items-center justify-center">
                        <Play className="w-2.5 h-2.5 fill-white text-white ml-[1px]" />
                      </div>
                    )}

                    {/* Badge vues */}
                    <div className="absolute -bottom-0.5 left-1/2 -translate-x-1/2 bg-black/80 border border-white/10 rounded-full px-1.5 py-[1px] flex items-center gap-0.5">
                      <Eye className="w-2.5 h-2.5 text-white" />
                      <span className="text-white text-[9px] font-semibold leading-none">
                        {story.view_count || 0}
                      </span>
                    </div>
                  </div>
                  <span className="text-[10px] text-zinc-300 max-w-[68px] truncate">
                    {new Date(story.created_at).toLocaleTimeString('fr-FR', {
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Stats */}
      <div className="flex items-center gap-3 px-3 py-2 border-y border-zinc-800 text-xs">
        <span className="text-zinc-400">
          <b className="text-white">{salonStats.followers}</b> abonnés
        </span>
        <span className="text-zinc-400">
          <b className="text-white">{salonStats.following}</b> suivis
        </span>
        <span className="text-zinc-400 flex items-center gap-0.5">
          <Star className="w-3 h-3 text-yellow-400 fill-yellow-400" />
          <b className="text-white">{salonStats.averageRating.toFixed(1)}</b>
        </span>
        <span className="text-zinc-400">
          <b className="text-white">{salonStats.totalReviews}</b> avis
        </span>
        <span className="text-zinc-400 flex items-center gap-0.5">
          <Heart className="w-3 h-3 text-red-400 fill-red-400" />
          <b className="text-white">{salonStats.likes}</b>
        </span>
      </div>

      {profile.description && (
        <p className="text-zinc-400 text-xs px-3 py-2 line-clamp-2">
          {profile.description}
        </p>
      )}

      <div className="flex gap-2 px-3 pb-3">
        <button
          onClick={() => setShowPortfolioManager(true)}
          className="flex-1 bg-zinc-800 hover:bg-zinc-700 text-white font-semibold py-2 rounded-xl text-xs flex items-center justify-center gap-1.5 transition"
        >
          <ImageIcon className="w-3.5 h-3.5" /> Portfolio ({portfolioPosts.length})
        </button>
        {!hasLocation && (
          <button
            onClick={() => setShowLocationEditor(true)}
            className="bg-red-500/20 text-red-400 font-semibold py-2 px-3 rounded-xl text-xs flex items-center gap-1"
          >
            <MapPin className="w-3.5 h-3.5" /> Position
          </button>
        )}
      </div>

      {videos.length > 0 && (
        <div className="px-3 pb-3">
          <div className="grid grid-cols-4 gap-1">
            {videos.map((post) => {
              const poster = videoThumbnails[`post:${post.id}`];
              const postIndex = portfolioPosts.findIndex((p) => p.id === post.id);

              return (
                <button
                  key={post.id}
                  onClick={() => {
                    savedScrollYRef.current = window.scrollY;
                    setFeedViewerIndex(postIndex >= 0 ? postIndex : 0);
                    setShowFeedViewer(true);
                  }}
                  className="relative aspect-square bg-zinc-800 rounded-lg overflow-hidden"
                >
                  {poster ? (
                    <img
                      src={poster}
                      alt=""
                      className="w-full h-full object-cover"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-zinc-800 to-zinc-900 flex items-center justify-center">
                      <Play className="w-5 h-5 text-white/60 fill-white/60" />
                    </div>
                  )}

                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="w-6 h-6 rounded-full bg-black/50 flex items-center justify-center">
                      <Play className="w-3 h-3 fill-white text-white ml-0.5" />
                    </div>
                  </div>

                  <div className="absolute bottom-0.5 left-1 flex items-center gap-0.5 text-white text-[8px] drop-shadow">
                    <Heart className="w-2 h-2 fill-white" />
                    {post.like_count || 0}
                  </div>

                  <div className="absolute bottom-0.5 right-1 flex items-center gap-0.5 text-white text-[8px] drop-shadow">
                    <Eye className="w-2 h-2" />
                    {post.view_count || 0}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {photos.length > 0 && (
        <div className="px-3 pb-3">
          {!photosRevealed ? (
            <button
              onClick={() => setPhotosRevealed(true)}
              className="w-full flex items-center justify-between bg-zinc-800 hover:bg-zinc-700 rounded-xl px-3 py-2.5 transition"
            >
              <div className="flex items-center gap-2">
                <div className="w-7 h-7 rounded-full bg-zinc-700 flex items-center justify-center">
                  <ImageIcon className="w-3.5 h-3.5 text-zinc-300" />
                </div>
                <div className="text-left">
                  <p className="text-white text-xs font-semibold">
                    {photos.length} photo{photos.length > 1 ? 's' : ''}
                  </p>
                  <p className="text-zinc-500 text-[10px]">Touchez pour afficher</p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-zinc-400" />
            </button>
          ) : (
            <div>
              <div className="flex items-center justify-between mb-2">
                <p className="text-zinc-400 text-xs">Photos ({photos.length})</p>
                <button
                  onClick={() => setPhotosRevealed(false)}
                  className="flex items-center gap-1 text-[10px] text-zinc-500 hover:text-white transition"
                >
                  <ChevronLeft className="w-3 h-3" /> Masquer
                </button>
              </div>
              <div className="grid grid-cols-4 gap-1">
                {photos.map((post) => {
                  const postIndex = portfolioPosts.findIndex((p) => p.id === post.id);
                  return (
                    <button
                      key={post.id}
                      onClick={() => {
                        savedScrollYRef.current = window.scrollY;
                        setFeedViewerIndex(postIndex >= 0 ? postIndex : 0);
                        setShowFeedViewer(true);
                      }}
                      className="relative aspect-square bg-zinc-800 rounded-lg overflow-hidden"
                    >
                      <img
                        src={post.image_url}
                        alt=""
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                      <div className="absolute bottom-0.5 left-1 flex items-center gap-0.5 text-white text-[8px] drop-shadow">
                        <Heart className="w-2 h-2 fill-white" />
                        {post.like_count || 0}
                      </div>
                      <div className="absolute bottom-0.5 right-1 flex items-center gap-0.5 text-white text-[8px] drop-shadow">
                        <Eye className="w-2 h-2" />
                        {post.view_count || 0}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {showPreviewModal && (
        <div className="fixed inset-0 z-[120] bg-black/90 flex items-center justify-center p-4">
          <div className="bg-zinc-900 rounded-2xl max-w-md w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="text-white font-bold">Aperçu ({filePreviews.length})</h3>
              <button
                onClick={cancelPreview}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2 max-h-[50vh] overflow-y-auto">
              {filePreviews.map((fp, i) => (
                <div
                  key={i}
                  className="relative aspect-square rounded-lg overflow-hidden bg-zinc-800"
                >
                  {fp.type === 'video' ? (
                    <video src={fp.preview} className="w-full h-full object-cover" muted />
                  ) : (
                    <img src={fp.preview} alt="" className="w-full h-full object-cover" />
                  )}
                  <button
                    onClick={() => removePreviewFile(i)}
                    className="absolute top-1 right-1 bg-red-500 rounded-full p-1"
                  >
                    <X className="w-3 h-3 text-white" />
                  </button>
                </div>
              ))}
            </div>

            <button
              onClick={confirmUpload}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-bold py-3 rounded-xl"
            >
              Publier
            </button>
          </div>
        </div>
      )}

      {isUploadingFromGallery && (
        <div className="fixed inset-0 z-[130] bg-black/90 flex items-center justify-center p-4">
          <div className="bg-zinc-900 rounded-2xl p-6 max-w-sm w-full space-y-4">
            <h3 className="text-white font-bold text-center">
              {uploadStatus || 'Upload en cours...'}
            </h3>
            <div className="h-2 bg-zinc-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-500 transition-all"
                style={{ width: `${uploadProgress}%` }}
              />
            </div>
            <p className="text-zinc-400 text-xs text-center">{uploadProgress}%</p>
          </div>
        </div>
      )}

      {showStoryViewer && stories.length > 0 && (
        <StoryViewer
          stories={stories}
          currentIndex={storyViewerIndex}
          onClose={() => setShowStoryViewer(false)}
          onStoryDeleted={handleStoryDeleted}
          userId={userId}
          onRefreshStories={refreshStories}
        />
      )}

      {showPortfolioManager && (
        <div className="fixed inset-0 z-[120] bg-black/90 flex items-center justify-center p-4">
          <div className="bg-zinc-900 rounded-2xl max-w-md w-full p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center">
              <h3 className="text-white font-bold">
                Portfolio ({portfolioPosts.length})
              </h3>
              <button
                onClick={() => setShowPortfolioManager(false)}
                className="text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <input
              ref={portfolioInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              onChange={handlePortfolioUpload}
              className="hidden"
            />
            <button
              onClick={() => portfolioInputRef.current?.click()}
              disabled={uploadingPortfolio}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white font-semibold py-3 rounded-xl flex items-center justify-center gap-2 disabled:opacity-50"
            >
              {uploadingPortfolio ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" /> Upload...
                </>
              ) : (
                <>
                  <Upload className="w-4 h-4" /> Ajouter photo/vidéo
                </>
              )}
            </button>

            {portfolioPosts.filter((p) => p.media_type === 'video').length > 0 && (
              <div>
                <p className="text-zinc-400 text-xs mb-1">Vidéos</p>
                <div className="grid grid-cols-3 gap-2">
                  {portfolioPosts
                    .filter((p) => p.media_type === 'video')
                    .map((post) => {
                      const poster = videoThumbnails[`post:${post.id}`];
                      return (
                        <div
                          key={post.id}
                          className="relative aspect-square bg-zinc-800 rounded-lg overflow-hidden"
                        >
                          {poster ? (
                            <img
                              src={poster}
                              alt=""
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <div className="w-full h-full bg-gradient-to-br from-zinc-800 to-zinc-900 flex items-center justify-center">
                              <Play className="w-7 h-7 text-white/60 fill-white/60" />
                            </div>
                          )}
                          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                            <div className="w-7 h-7 rounded-full bg-black/50 flex items-center justify-center">
                              <Play className="w-3.5 h-3.5 fill-white text-white ml-0.5" />
                            </div>
                          </div>
                          <div className="absolute bottom-1 left-1 flex items-center gap-0.5 text-white text-[9px] drop-shadow">
                            <Eye className="w-2.5 h-2.5" />
                            {post.view_count || 0}
                          </div>
                          <button
                            onClick={() => setPortfolioDeleteConfirm(post.id)}
                            className="absolute top-1 right-1 bg-red-500 rounded-full p-1 z-10"
                          >
                            <Trash2 className="w-3 h-3 text-white" />
                          </button>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {portfolioPosts.filter((p) => p.media_type !== 'video').length > 0 && (
              <div>
                <div className="flex items-center justify-between mb-1">
                  <p className="text-zinc-400 text-xs">
                    Photos ({portfolioPosts.filter((p) => p.media_type !== 'video').length})
                  </p>
                  <button
                    onClick={() =>
                      setPortfolioManagerPhotosRevealed((v) => !v)
                    }
                    className="flex items-center gap-1 text-[10px] text-emerald-400 hover:underline"
                  >
                    {portfolioManagerPhotosRevealed ? (
                      <>
                        <ChevronLeft className="w-3 h-3" /> Masquer
                      </>
                    ) : (
                      <>
                        Afficher <ChevronRight className="w-3 h-3" />
                      </>
                    )}
                  </button>
                </div>

                {!portfolioManagerPhotosRevealed ? (
                  <button
                    onClick={() => setPortfolioManagerPhotosRevealed(true)}
                    className="w-full flex items-center justify-between bg-zinc-800 hover:bg-zinc-700 rounded-xl px-3 py-2.5"
                  >
                    <span className="text-white text-xs font-semibold">
                      Afficher les{' '}
                      {portfolioPosts.filter((p) => p.media_type !== 'video').length}{' '}
                      photo(s)
                    </span>
                    <ChevronRight className="w-4 h-4 text-zinc-400" />
                  </button>
                ) : (
                  <div className="grid grid-cols-3 gap-2">
                    {portfolioPosts
                      .filter((p) => p.media_type !== 'video')
                      .map((post) => (
                        <div
                          key={post.id}
                          className="relative aspect-square bg-zinc-800 rounded-lg overflow-hidden"
                        >
                          <img
                            src={post.image_url}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                          <div className="absolute bottom-1 left-1 flex items-center gap-0.5 text-white text-[9px] drop-shadow">
                            <Eye className="w-2.5 h-2.5" />
                            {post.view_count || 0}
                          </div>
                          <button
                            onClick={() => setPortfolioDeleteConfirm(post.id)}
                            className="absolute top-1 right-1 bg-red-500 rounded-full p-1 z-10"
                          >
                            <Trash2 className="w-3 h-3 text-white" />
                          </button>
                        </div>
                      ))}
                  </div>
                )}
              </div>
            )}

            {portfolioDeleteConfirm && (
              <div className="bg-red-500/10 border border-red-500/30 rounded-xl p-3">
                <p className="text-red-300 text-sm mb-2">
                  Supprimer cette publication ?
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => {
                      const post = portfolioPosts.find(
                        (p) => p.id === portfolioDeleteConfirm
                      );
                      if (post) handleDeletePortfolioPost(post.id, post.image_url);
                    }}
                    className="flex-1 bg-red-600 text-white py-2 rounded-lg text-sm font-semibold"
                  >
                    Confirmer
                  </button>
                  <button
                    onClick={() => setPortfolioDeleteConfirm(null)}
                    className="flex-1 bg-zinc-800 text-white py-2 rounded-lg text-sm font-semibold"
                  >
                    Annuler
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {showFeedViewer && portfolioPosts.length > 0 && (
        <PortfolioFeedViewer
          posts={portfolioPosts}
          initialIndex={Math.min(feedViewerIndex, portfolioPosts.length - 1)}
          profile={profile}
          onClose={() => {
            setShowFeedViewer(false);
            setTimeout(() => {
              if (savedScrollYRef.current > 0) {
                window.scrollTo({
                  top: savedScrollYRef.current,
                  behavior: 'instant' as ScrollBehavior,
                });
              }
            }, 50);
          }}
          onPostDeleted={handlePostDeleted}
          onPostUpdated={handlePostUpdated}
          videoThumbnails={videoThumbnails}
        />
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        onChange={handleFileSelect}
        className="hidden"
      />

      {locationEditorNode}
    </div>
  );
}