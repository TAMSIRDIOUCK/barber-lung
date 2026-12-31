// src/components/AuthPage.tsx
import { useState, useEffect, useRef } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import type * as THREE from 'three';
import { Scissors, ArrowLeft, Eye, EyeOff, Store } from 'lucide-react';
import { supabase } from '../lib/supabase';

const PROFILE_TABLE = import.meta.env.VITE_APP_PROFILE_TABLE ?? 'profiles_v3';
const APP_NAME = 'LE COUPE';
const PENDING_TYPE_KEY = 'pending_account_type';

type Mode = 'login' | 'register' | 'reset';
type AccountType = 'salon' | 'barber';

// ═══════════════════════════════════════════════════════════════════
// Fauteuil de barbier et client en vraie géométrie 3D (Three.js)
// ═══════════════════════════════════════════════════════════════════

function LeatherPart({
  position, size, radius = 0.12, rotation = [0, 0, 0],
}: {
  position: [number, number, number];
  size: [number, number, number];
  radius?: number;
  rotation?: [number, number, number];
}) {
  return (
    <mesh position={position} scale={size} rotation={rotation} castShadow receiveShadow>
      <sphereGeometry args={[1, 40, 32]} />
      <meshPhysicalMaterial
        color="#111114"
        roughness={0.29}
        metalness={0.08}
        clearcoat={0.82}
        clearcoatRoughness={0.2}
      />
    </mesh>
  );
}

function ChromeCylinder({
  position, radius, height, rotation = [0, 0, 0],
}: {
  position: [number, number, number];
  radius: number;
  height: number;
  rotation?: [number, number, number];
}) {
  return (
    <mesh position={position} rotation={rotation} castShadow receiveShadow>
      <cylinderGeometry args={[radius, radius, height, 48]} />
      <meshStandardMaterial color="#aeb4bd" metalness={0.92} roughness={0.19} />
    </mesh>
  );
}

function BarberChairModel() {
  return (
    <group>
      {/* Socle lourd et vérin hydraulique chromés */}
      <mesh position={[0, 0.16, 0]} scale={[0.86, 0.12, 0.68]} castShadow receiveShadow>
        <cylinderGeometry args={[0.72, 0.78, 0.22, 64]} />
        <meshStandardMaterial color="#17191d" metalness={0.82} roughness={0.23} />
      </mesh>
      <mesh position={[0, 0.28, 0]} scale={[0.68, 0.035, 0.52]}>
        <cylinderGeometry args={[0.72, 0.72, 1, 64]} />
        <meshStandardMaterial color="#c5cbd2" metalness={0.95} roughness={0.16} />
      </mesh>
      <ChromeCylinder position={[0, 0.72, 0]} radius={0.105} height={0.82} />
      <ChromeCylinder position={[0, 1.04, 0]} radius={0.18} height={0.12} />

      {/* Colonne et dossier rembourrés */}
      <LeatherPart position={[0, 1.92, -0.34]} size={[0.77, 1.04, 0.23]} rotation={[-0.12, 0, 0]} />
      <LeatherPart position={[0, 2.67, -0.36]} size={[0.39, 0.22, 0.25]} />
      {/* Coutures verticales et boutons capitonnés */}
      {[-0.42, 0, 0.42].map((x) => (
        <group key={x}>
          <mesh position={[x, 1.98, -0.095]}>
            <sphereGeometry args={[0.035, 16, 16]} />
            <meshStandardMaterial color="#55545a" metalness={0.25} roughness={0.5} />
          </mesh>
          <mesh position={[x, 2.3, -0.095]}>
            <sphereGeometry args={[0.035, 16, 16]} />
            <meshStandardMaterial color="#55545a" metalness={0.25} roughness={0.5} />
          </mesh>
        </group>
      ))}
      {/* Assise épaisse */}
      <LeatherPart position={[0, 1.22, 0.05]} size={[0.82, 0.25, 0.68]} />
      {/* Accoudoirs */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <ChromeCylinder
            position={[side * 0.73, 1.15, 0.02]}
            radius={0.045}
            height={0.58}
          />
          <LeatherPart
            position={[side * 0.73, 1.48, 0.03]}
            size={[0.17, 0.12, 0.61]}
            rotation={[0, 0, side * -0.04]}
          />
        </group>
      ))}
      {/* Repose-pieds avant */}
      <mesh position={[0, 0.88, 0.92]} rotation={[0.12, 0, 0]} castShadow>
        <boxGeometry args={[1.12, 0.075, 0.18]} />
        <meshStandardMaterial color="#aeb4bd" metalness={0.95} roughness={0.2} />
      </mesh>
      <ChromeCylinder position={[-0.42, 0.91, 0.66]} radius={0.035} height={0.58} rotation={[Math.PI / 2, 0, 0]} />
      <ChromeCylinder position={[0.42, 0.91, 0.66]} radius={0.035} height={0.58} rotation={[Math.PI / 2, 0, 0]} />
      {/* Levier de réglage */}
      <ChromeCylinder position={[0.82, 0.82, -0.05]} radius={0.025} height={0.52} rotation={[0, 0, -0.9]} />
    </group>
  );
}

function SeatedClientModel() {
  const skin = '#8b5737';
  const shirt = '#d8d0bd';
  const pants = '#24262c';
  return (
    <group>
      {/* Bassin et buste */}
      <mesh position={[0, 1.55, 0.02]} rotation={[-0.08, 0, 0]} castShadow>
        <capsuleGeometry args={[0.43, 0.62, 8, 24]} />
        <meshStandardMaterial color={shirt} roughness={0.78} />
      </mesh>
      {/* Pantalon : jambes pliées vers le repose-pieds */}
      {[-1, 1].map((side) => (
        <group key={side}>
          <mesh position={[side * 0.25, 0.92, 0.38]} rotation={[0.22, 0, side * 0.04]} castShadow>
            <capsuleGeometry args={[0.19, 0.78, 8, 20]} />
            <meshStandardMaterial color={pants} roughness={0.88} />
          </mesh>
          <mesh position={[side * 0.25, 0.73, 0.91]} rotation={[Math.PI / 2, 0, 0]} castShadow>
            <boxGeometry args={[0.28, 0.16, 0.42]} />
            <meshStandardMaterial color="#17191e" roughness={0.65} />
          </mesh>
          {/* Bras reposant sur les accoudoirs */}
          <mesh position={[side * 0.58, 1.62, 0.12]} rotation={[0, 0, side * -0.52]} castShadow>
            <capsuleGeometry args={[0.115, 0.55, 8, 18]} />
            <meshStandardMaterial color={shirt} roughness={0.8} />
          </mesh>
          <mesh position={[side * 0.73, 1.43, 0.3]} castShadow>
            <sphereGeometry args={[0.12, 24, 20]} />
            <meshStandardMaterial color={skin} roughness={0.72} />
          </mesh>
        </group>
      ))}
      {/* Cou et tête */}
      <mesh position={[0, 2.13, -0.12]} castShadow>
        <cylinderGeometry args={[0.13, 0.16, 0.25, 24]} />
        <meshStandardMaterial color={skin} roughness={0.72} />
      </mesh>
      <mesh position={[0, 2.42, -0.1]} scale={[0.37, 0.48, 0.34]} castShadow>
        <sphereGeometry args={[1, 40, 32]} />
        <meshStandardMaterial color={skin} roughness={0.68} />
      </mesh>
      {/* Cheveux courts et dégradé */}
      <mesh position={[0, 2.72, -0.13]} scale={[0.38, 0.22, 0.35]} castShadow>
        <sphereGeometry args={[1, 40, 24]} />
        <meshStandardMaterial color="#111113" roughness={0.88} />
      </mesh>
      {/* Barbe */}
      <mesh position={[0, 2.2, 0.08]} scale={[0.29, 0.2, 0.25]} castShadow>
        <sphereGeometry args={[1, 32, 24]} />
        <meshStandardMaterial color="#171411" roughness={0.95} />
      </mesh>
      {/* Oreilles */}
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.36, 2.42, -0.08]} scale={[0.09, 0.14, 0.1]}>
          <sphereGeometry args={[1, 20, 16]} />
          <meshStandardMaterial color={skin} roughness={0.75} />
        </mesh>
      ))}
      {/* Nez et sourcils, détails du visage */}
      <mesh position={[0, 2.43, 0.235]} scale={[0.075, 0.12, 0.11]}>
        <sphereGeometry args={[1, 20, 16]} />
        <meshStandardMaterial color={skin} roughness={0.7} />
      </mesh>
      {[-1, 1].map((side) => (
        <mesh key={side} position={[side * 0.14, 2.49, 0.2]} rotation={[0, 0, side * 0.12]}>
          <boxGeometry args={[0.12, 0.025, 0.025]} />
          <meshStandardMaterial color="#171311" />
        </mesh>
      ))}
    </group>
  );
}

function RotatingBarberScene() {
  const group = useRef<THREE.Group>(null);
  useFrame((state, delta) => {
    if (group.current) {
      // Rotation lente pour laisser le client et les détails du fauteuil visibles.
      group.current.rotation.y += delta * 0.65;
      group.current.position.y = 0.04 + Math.sin(state.clock.elapsedTime * 0.8) * 0.018;
    }
  });

  return (
    <>
      <ambientLight intensity={1.65} />
      <hemisphereLight args={['#e8edf5', '#30231d', 1.25]} />
      <spotLight position={[4, 6, 5]} angle={0.62} penumbra={0.9} intensity={18} />
      <pointLight position={[-4, 3, -3]} intensity={9} color="#a9c5ff" />
      <pointLight position={[2, 3, 4]} intensity={8} color="#fff0d8" />
      <directionalLight position={[-3, 4, 4]} intensity={1.6} />
      {/* Le modèle reste centré dans le cadre, sans couper le dossier ni la tête. */}
      <group ref={group} position={[0, 0.02, 0]} scale={0.96}>
        <BarberChairModel />
        <group position={[0, 0, 0.42]}>
          <SeatedClientModel />
        </group>
      </group>
    </>
  );
}

export function BarberChair3D() {
  return (
    <section
      className="relative w-full h-[310px] sm:h-[380px] mb-4 sm:mb-6 overflow-visible"
      style={{ background: 'transparent', border: 'none', outline: 'none', boxShadow: 'none' }}
      aria-label="Fauteuil de barbier 3D avec client"
    >
      <Canvas
        dpr={1}
        camera={{ position: [2.75, 2.55, 5.6], fov: 32, near: 0.1, far: 60 }}
        gl={{
          antialias: false,
          alpha: true,
          powerPreference: 'low-power',
          stencil: false,
          depth: true,
        }}
        onCreated={({ camera, gl, scene }) => {
          camera.lookAt(0, 1.48, 0.12);
          gl.setPixelRatio(1);
          gl.setClearColor(0x000000, 0);
          scene.background = null;
        }}
        style={{
          position: 'absolute',
          inset: 0,
          width: '100%',
          height: '100%',
          background: 'transparent',
          border: 'none',
          outline: 'none',
        }}
      >
        <RotatingBarberScene />
      </Canvas>
    </section>
  );
}

interface PasswordInputProps {
  value: string;
  onChange: (v: string) => void;
  onKeyDown?: (e: React.KeyboardEvent<HTMLInputElement>) => void;
  show: boolean;
  onToggle: () => void;
  placeholder?: string;
  autoComplete?: string;
}

function PasswordInput({
  value, onChange, onKeyDown, show, onToggle,
  placeholder = '••••••••',
  autoComplete = 'current-password',
}: PasswordInputProps) {
  return (
    <div className="relative">
      <input
        type={show ? 'text' : 'password'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKeyDown}
        placeholder={placeholder}
        autoComplete={autoComplete}
        className="w-full bg-zinc-800 text-white rounded-xl px-4 py-3 pr-12 border border-zinc-600 focus:outline-none focus:border-white transition"
      />
      <button
        type="button"
        onClick={onToggle}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-500 hover:text-white transition"
        tabIndex={-1}
      >
        {show ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
      </button>
    </div>
  );
}

interface AuthPageProps {
  onBack?: () => void;
  onAuthSuccess?: () => void;
}

const getBaseUrl = (): string => {
  // Utilise d'abord le domaine réellement ouvert dans le navigateur/PWA.
  // Cela évite de renvoyer Google vers un ancien domaine défini dans .env.
  if (typeof window !== 'undefined' && window.location.origin && !window.location.origin.includes('chrome-error')) {
    return window.location.origin.replace(/\/$/, '');
  }

  const explicitUrl = import.meta.env.VITE_APP_URL;
  if (explicitUrl) return explicitUrl.replace(/\/$/, '');

  if (import.meta.env.DEV) {
    return 'http://localhost:5173';
  }

  console.warn('⚠️ Impossible de déterminer l\'URL de base, utilisation de la valeur par défaut');
  return 'https://barber-lunge.vercel.app';
};

const validatePhoneNumber = (phone: string): boolean => {
  const cleanPhone = phone.replace(/\s/g, '');
  const phoneRegex = /^(77|78|76|70|75)[0-9]{7}$/;
  return phoneRegex.test(cleanPhone);
};

const formatPhoneNumber = (phone: string): string => {
  const clean = phone.replace(/\s/g, '');
  if (clean.length === 9) {
    return `${clean.slice(0, 2)} ${clean.slice(2, 5)} ${clean.slice(5, 7)} ${clean.slice(7, 9)}`;
  }
  return phone;
};

const translateError = (msg: string): string => {
  if (!msg) return 'Une erreur est survenue';
  if (msg.includes('already registered') || msg.includes('User already registered'))
    return 'Cet email est déjà utilisé. Connectez-vous ou réinitialisez votre mot de passe.';
  if (msg.includes('Password should be at least'))
    return 'Mot de passe trop court (6 caractères minimum).';
  if (msg.includes('Invalid login') || msg.includes('invalid_credentials'))
    return 'Email ou mot de passe incorrect.';
  if (msg.includes('Email not confirmed'))
    return 'Email non confirmé. Vérifiez votre boîte mail.';
  if (msg.includes('signup is disabled') || msg.includes('Signups not allowed'))
    return 'Les inscriptions sont désactivées.';
  if (msg.includes('rate limit'))
    return 'Trop de tentatives. Attendez quelques minutes.';
  if (msg.includes('Refresh Token Not Found') || msg.includes('Invalid Refresh Token'))
    return 'Session expirée. Veuillez vous reconnecter.';
  return msg;
};

const isAccountType = (v: unknown): v is AccountType => v === 'salon' || v === 'barber';

const readPendingType = (): AccountType | null => {
  try {
    const v = sessionStorage.getItem(PENDING_TYPE_KEY);
    return isAccountType(v) ? v : null;
  } catch {
    return null;
  }
};

const clearPendingType = () => {
  try { sessionStorage.removeItem(PENDING_TYPE_KEY); } catch { /* ignore */ }
};

const ensureProfile = async (
  userId: string,
  name: string,
  phoneNum: string,
  emailAddr: string,
  type?: unknown
) => {
  const t: AccountType | null = isAccountType(type) ? type : readPendingType();

  try {
    const { data: existing } = await supabase
      .from(PROFILE_TABLE)
      .select('id, account_type')
      .eq('id', userId)
      .maybeSingle();

    if (!existing) {
      const now = new Date().toISOString();
      const { error: insertErr } = await supabase.from(PROFILE_TABLE).upsert(
        {
          id: userId,
          full_name: name,
          phone: phoneNum,
          email: emailAddr,
          ...(t ? { account_type: t } : {}),
          created_at: now,
          updated_at: now,
        },
        { onConflict: 'id', ignoreDuplicates: true }
      );
      if (insertErr) console.error('ensureProfile insert error:', insertErr);
      else if (t) clearPendingType();
    } else if (!(existing as any).account_type && t) {
      const { error: updErr } = await supabase
        .from(PROFILE_TABLE)
        .update({ account_type: t })
        .eq('id', userId);
      if (updErr) console.error('ensureProfile update error:', updErr);
      else clearPendingType();
    }
  } catch (err) {
    console.error('ensureProfile error:', err);
  }
};

const profileFromUser = async (user: {
  id: string;
  email?: string | null;
  user_metadata?: Record<string, any>;
}) => {
  const meta = user.user_metadata ?? {};
  const name = meta.full_name || meta.name || user.email?.split('@')[0] || '';
  await ensureProfile(user.id, name, meta.phone || '', user.email || '', meta.account_type);
};

export function AuthPage({ onBack, onAuthSuccess }: AuthPageProps) {
  const [mode, setMode] = useState<Mode>('login');
  const [accountType, setAccountType] = useState<AccountType | null>(null);
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [success, setSuccess] = useState('');
  const [showVerification, setShowVerification] = useState(false);
  const [verifEmail, setVerifEmail] = useState('');
  const [isProcessingCallback, setIsProcessingCallback] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const handleOAuthCallback = async () => {
      const params = new URLSearchParams(window.location.search);
      const code = params.get('code');
      const oauthError = params.get('error');
      const errorDescription = params.get('error_description');

      if (oauthError) {
        console.error('❌ Erreur OAuth:', oauthError, errorDescription);
        setError(`Erreur de connexion: ${errorDescription || oauthError}`);
        window.history.replaceState({}, document.title, window.location.pathname);
        setLoading(false);
        setIsProcessingCallback(false);
        return;
      }

      if (!code) return;

      setIsProcessingCallback(true);
      setLoading(true);

      try {
        // Échange explicitement le code OAuth contre une session Supabase.
        // Le retour se fait sur la racine de l'application, pas sur /auth/callback.
        const { data, error: exchangeError } = await supabase.auth.exchangeCodeForSession(code);

        if (exchangeError) throw exchangeError;
        if (!data.session?.user) {
          throw new Error('La session Google n’a pas pu être créée.');
        }

        await profileFromUser(data.session.user);
        if (cancelled) return;

        // Retire le code OAuth de l'adresse puis déclenche la navigation
        // normale de l'application vers son écran d'accueil connecté.
        window.history.replaceState({}, document.title, window.location.pathname);
        setIsProcessingCallback(false);
        setLoading(false);
        onAuthSuccess?.();
      } catch (err: any) {
        if (cancelled) return;
        console.error('❌ Erreur de retour Google:', err);
        setError(translateError(err?.message ?? 'Erreur lors de la connexion Google.'));
        window.history.replaceState({}, document.title, window.location.pathname);
        setIsProcessingCallback(false);
        setLoading(false);
      }
    };

    void handleOAuthCallback();
    return () => { cancelled = true; };
  }, [onAuthSuccess]);

  useEffect(() => {
    const checkSession = async () => {
      const { data: { session } } = await supabase.auth.getSession();
      if (session && onAuthSuccess) {
        onAuthSuccess();
      }
    };
    checkSession();

    const { data: { subscription } } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === 'SIGNED_IN' && session) {
        if (session.user) await profileFromUser(session.user);
        onAuthSuccess?.();
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, [onAuthSuccess]);

  const handleGoogleLogin = async () => {
    setError('');
    setLoading(true);

    try {
      if (mode === 'register' && accountType) {
        try { sessionStorage.setItem(PENDING_TYPE_KEY, accountType); } catch { /* ignore */ }
      }

      if (window.location.hash || window.location.search.includes('code')) {
        window.history.replaceState({}, document.title, window.location.pathname);
      }

      const redirectUrl = `${getBaseUrl()}/`;

      const { error: e } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: redirectUrl,
          queryParams: {
            access_type: 'offline',
            prompt: 'consent',
          },
          scopes: 'email profile',
        },
      });

      if (e) {
        console.error('❌ Erreur Google:', e);
        setError(translateError(e.message));
        setLoading(false);
        return;
      }
    } catch (e: any) {
      console.error('❌ Exception Google:', e);
      setError(translateError(e?.message ?? ''));
      setLoading(false);
    }
  };

  const handleReset = async () => {
    setError(''); setSuccess('');
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return setError('Email requis');
    if (!cleanEmail.includes('@')) return setError('Email invalide');

    setLoading(true);
    try {
      const redirectUrl = `${getBaseUrl()}/`;
      const { error: e } = await supabase.auth.resetPasswordForEmail(cleanEmail, {
        redirectTo: redirectUrl,
      });
      if (e) return setError(translateError(e.message));

      setSuccess(
        `📧 Un lien de réinitialisation a été envoyé à ${cleanEmail}.\n\n` +
        `Cliquez sur le lien dans l'email pour définir votre nouveau mot de passe.\n\n` +
        `💡 Si vous ne recevez rien, vérifiez vos spams.`
      );

      setTimeout(() => {
        switchMode('login');
      }, 5000);
    } catch (e: any) {
      setError(translateError(e?.message ?? ''));
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async () => {
    const cleanEmail = email.trim().toLowerCase();
    const cleanName = fullName.trim();
    const cleanPhone = phone.trim();

    if (!accountType) return setError('Choisissez votre type de compte (Salon ou Barber)');
    if (!cleanName) return setError(accountType === 'barber' ? 'Votre nom est requis' : 'Nom du salon requis');
    if (!cleanEmail) return setError('Email requis');
    if (!cleanEmail.includes('@')) return setError('Email invalide');
    if (!cleanPhone) return setError('Numéro de téléphone requis');
    if (!validatePhoneNumber(cleanPhone)) {
      return setError('Numéro de téléphone invalide. Format attendu: 77 123 45 67 ou 771234567');
    }
    if (!password) return setError('Mot de passe requis');
    if (password.length < 6) return setError('Mot de passe trop court (6 caractères minimum)');
    if (password !== confirmPassword) return setError('Les mots de passe ne correspondent pas');

    setLoading(true);
    try {
      const redirectUrl = `${getBaseUrl()}/`;
      const { data, error: e } = await supabase.auth.signUp({
        email: cleanEmail,
        password,
        options: {
          data: { full_name: cleanName, phone: cleanPhone, account_type: accountType },
          emailRedirectTo: redirectUrl,
        },
      });

      if (e) {
        console.error('Erreur inscription:', e);
        if (e.message.includes('User already registered')) {
          setError('Cet email existe déjà. Veuillez vous connecter.');
          setMode('login');
        } else {
          setError(translateError(e.message));
        }
        setLoading(false);
        return;
      }

      if (data.user && data.session) {
        await ensureProfile(data.user.id, cleanName, cleanPhone, cleanEmail, accountType);
      } else if (data.user) {
        await ensureProfile(data.user.id, cleanName, cleanPhone, cleanEmail, accountType);
        setVerifEmail(cleanEmail);
        setShowVerification(true);
        setSuccess(`Un email de confirmation a été envoyé à ${cleanEmail}. Vérifiez votre boîte mail.`);
      } else {
        setError("Erreur lors de l'inscription. Veuillez réessayer.");
      }
    } catch (e: any) {
      console.error('Exception inscription:', e);
      setError(translateError(e?.message ?? ''));
    } finally {
      setLoading(false);
    }
  };

  const handleLogin = async () => {
    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail) return setError('Email requis');
    if (!cleanEmail.includes('@')) return setError('Email invalide');
    if (!password) return setError('Mot de passe requis');

    setLoading(true);
    setError('');
    try {
      const { data, error: e } = await supabase.auth.signInWithPassword({
        email: cleanEmail,
        password,
      });

      if (e) {
        if (e.message.includes('Email not confirmed')) {
          setVerifEmail(cleanEmail);
          setShowVerification(true);
        } else if (e.message.includes('Invalid login credentials')) {
          setError('Email ou mot de passe incorrect.');
        } else {
          setError(translateError(e.message));
        }
        setLoading(false);
        return;
      }

      if (data.user) {
        await ensureProfile(
          data.user.id,
          data.user.user_metadata?.full_name ?? cleanEmail.split('@')[0],
          data.user.user_metadata?.phone ?? '',
          cleanEmail,
          data.user.user_metadata?.account_type
        );
        onAuthSuccess?.();
      }
    } catch (e: any) {
      setError(translateError(e?.message ?? ''));
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = () => {
    setError(''); setSuccess('');
    if (mode === 'reset') return handleReset();
    if (mode === 'register') return handleRegister();
    return handleLogin();
  };

  const handleEnter = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter') handleSubmit();
  };

  const resendConfirmation = async () => {
    if (!verifEmail) return;
    setLoading(true);
    try {
      const redirectUrl = `${getBaseUrl()}/`;
      const { error: resendErr } = await supabase.auth.resend({
        type: 'signup',
        email: verifEmail,
        options: { emailRedirectTo: redirectUrl },
      });
      if (resendErr) setError(translateError(resendErr.message));
      else setSuccess(`Email renvoyé à ${verifEmail}`);
    } catch (e: any) {
      setError(translateError(e?.message ?? ''));
    } finally {
      setLoading(false);
    }
  };

  const switchMode = (m: Mode) => {
    setMode(m); setError(''); setSuccess('');
    setShowVerification(false);
    setPassword(''); setConfirmPassword('');
    setShowPassword(false); setShowConfirmPassword(false);
  };

  if (isProcessingCallback) {
    return (
      <div className="min-h-screen bg-black flex items-center justify-center">
        <div className="text-white text-center">
          <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-white mx-auto mb-4"></div>
          <p>Connexion en cours...</p>
          <p className="text-zinc-500 text-sm mt-2">Veuillez patienter</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen w-full bg-black flex items-center justify-start sm:justify-center px-4 py-5 sm:py-8 overflow-x-hidden">
      <div className="w-full max-w-md py-1 sm:py-3">
        {onBack && (
          <button onClick={onBack}
            className="flex items-center gap-2 text-zinc-500 hover:text-white transition text-sm mb-5 sm:mb-7">
            <ArrowLeft className="w-4 h-4" /> Retour à l'accueil
          </button>
        )}

        <div className="text-center mb-3 sm:mb-4">
          <div className="inline-flex items-center justify-center w-14 h-14 sm:w-16 sm:h-16 bg-white rounded-2xl mb-3 sm:mb-4 shadow-[0_8px_30px_rgba(255,255,255,0.08)]">
            <Scissors className="w-7 h-7 sm:w-8 sm:h-8 text-black" />
          </div>
          <h1 className="text-white text-[27px] sm:text-3xl font-bold tracking-tight uppercase">{APP_NAME}</h1>
          <p className="text-zinc-500 text-sm mt-1">Salon de Coiffure — Dakar, Sénégal</p>
        </div>

        {/* ✅ Fauteuil de barbier 3D réaliste + client assis qui tourne */}
        <BarberChair3D />

        <div className="bg-gradient-to-b from-zinc-900 to-[#101012] border border-white/10 rounded-2xl p-5 sm:p-7 shadow-[0_18px_55px_rgba(0,0,0,0.4)]">
          {!showVerification && mode !== 'reset' && (
            <div className="flex mb-6 bg-zinc-800 rounded-xl p-1">
              {(['login', 'register'] as Mode[]).map((m) => (
                <button key={m} onClick={() => switchMode(m)}
                  className={`flex-1 py-2.5 rounded-lg text-sm font-bold transition ${
                    mode === m ? 'bg-white text-black' : 'text-zinc-400 hover:text-white'
                  }`}>
                  {m === 'login' ? 'Connexion' : 'Créer un compte'}
                </button>
              ))}
            </div>
          )}

          {mode === 'reset' && !showVerification && (
            <div className="mb-6">
              <h2 className="text-white text-xl font-bold mb-1">Mot de passe oublié</h2>
              <p className="text-zinc-400 text-sm">
                Entrez votre email — vous recevrez un lien pour définir un nouveau mot de passe.
              </p>
            </div>
          )}

          {showVerification && (
            <div className="p-4 bg-blue-950 border border-blue-700 rounded-xl">
              <h2 className="text-white text-lg font-bold mb-2">✉️ Confirmez votre email</h2>
              <p className="text-blue-200 text-sm mb-1">
                Un email de confirmation a été envoyé à <strong>{verifEmail}</strong>.
              </p>
              <p className="text-blue-300 text-xs mb-4">
                Cliquez sur le lien pour activer votre compte. Vérifiez vos spams si besoin.
              </p>
              <button onClick={resendConfirmation} disabled={loading}
                className="w-full bg-blue-600 hover:bg-blue-500 text-white py-2 rounded-lg text-sm font-medium transition disabled:opacity-50 mb-2">
                {loading ? 'Envoi...' : "Renvoyer l'email"}
              </button>
              <button onClick={() => { setShowVerification(false); switchMode('login'); }}
                className="w-full text-zinc-400 hover:text-white text-sm transition py-2">
                ← Retour à la connexion
              </button>
              {success && (
                <div className="mt-3 bg-green-950 border border-green-700 text-green-300 text-xs rounded-lg px-3 py-2">
                  {success}
                </div>
              )}
              {error && (
                <div className="mt-3 bg-red-950 border border-red-700 text-red-300 text-xs rounded-lg px-3 py-2">
                  {error}
                </div>
              )}
            </div>
          )}

          {!showVerification && (
            <>
              {mode !== 'reset' && (
                <>
                  <button onClick={handleGoogleLogin} disabled={loading}
                    className="w-full flex items-center justify-center gap-3 bg-zinc-800 hover:bg-zinc-700 text-white py-3 rounded-xl font-medium text-sm transition disabled:opacity-50 mb-4">
                    <svg width="18" height="18" viewBox="0 0 18 18">
                      <path fill="#4285F4" d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.874 2.684-6.615z"/>
                      <path fill="#34A853" d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z"/>
                      <path fill="#FBBC05" d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707s.102-1.167.282-1.707V4.961H.957C.347 6.175 0 7.548 0 9s.348 2.825.957 4.039l3.007-2.332z"/>
                      <path fill="#EA4335" d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.961L3.964 7.293C4.672 5.163 6.656 3.58 9 3.58z"/>
                    </svg>
                    Continuer avec Google
                  </button>
                  <div className="flex items-center gap-3 mb-4">
                    <div className="flex-1 h-px bg-zinc-700" />
                    <span className="text-zinc-500 text-xs">ou</span>
                    <div className="flex-1 h-px bg-zinc-700" />
                  </div>
                </>
              )}

              <div className="space-y-4">
                {mode === 'register' && (
                  <>
                    <div>
                      <label className="text-zinc-400 text-xs font-bold uppercase tracking-wider mb-1.5 block">
                        Vous êtes <span className="text-red-400">*</span>
                      </label>
                      <div className="grid grid-cols-2 gap-3">
                        {([
                          { id: 'salon', label: 'Salon', Icon: Store },
                          { id: 'barber', label: 'Barber', Icon: Scissors },
                        ] as const).map(({ id, label, Icon }) => (
                          <button
                            key={id}
                            type="button"
                            onClick={() => setAccountType(id)}
                            className={`flex items-center justify-center gap-2 py-3 rounded-xl border-2 font-bold text-sm transition ${
                              accountType === id
                                ? 'border-white bg-white text-black'
                                : 'border-zinc-700 text-zinc-400 hover:border-zinc-500'
                            }`}
                          >
                            <Icon className="w-4 h-4" /> {label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <label className="text-zinc-400 text-xs font-bold uppercase tracking-wider mb-1.5 block">
                        {accountType === 'barber' ? 'Votre nom' : 'Nom du salon'}{' '}
                        <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="text"
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder={accountType === 'barber' ? 'Ex: Moussa Barber' : 'Ex: Salon RELAX COUPE'}
                        className="w-full bg-zinc-800 text-white rounded-xl px-4 py-3 border border-zinc-600 focus:outline-none focus:border-white transition"
                      />
                    </div>
                    <div>
                      <label className="text-zinc-400 text-xs font-bold uppercase tracking-wider mb-1.5 block">
                        Téléphone <span className="text-red-400">*</span>
                      </label>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        onBlur={() => {
                          if (phone.trim()) {
                            const formatted = phone.replace(/\s/g, '');
                            if (validatePhoneNumber(formatted)) {
                              setPhone(formatPhoneNumber(formatted));
                            }
                          }
                        }}
                        placeholder="77 123 45 67"
                        className="w-full bg-zinc-800 text-white rounded-xl px-4 py-3 border border-zinc-600 focus:outline-none focus:border-white transition"
                      />
                      <p className="text-zinc-500 text-xs mt-1">
                        Format: 77 123 45 67 ou 771234567
                      </p>
                    </div>
                  </>
                )}

                <div>
                  <label className="text-zinc-400 text-xs font-bold uppercase tracking-wider mb-1.5 block">
                    Email <span className="text-red-400">*</span>
                  </label>
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    onKeyDown={handleEnter}
                    placeholder="vous@email.com"
                    autoComplete="email"
                    className="w-full bg-zinc-800 text-white rounded-xl px-4 py-3 border border-zinc-600 focus:outline-none focus:border-white transition"
                  />
                </div>

                {mode !== 'reset' && (
                  <>
                    <div>
                      <div className="flex justify-between items-center mb-1.5">
                        <label className="text-zinc-400 text-xs font-bold uppercase tracking-wider">
                          Mot de passe <span className="text-red-400">*</span>
                          {mode === 'register' && (
                            <span className="text-zinc-600 normal-case font-normal ml-1">(6 min.)</span>
                          )}
                        </label>
                        {mode === 'login' && (
                          <button
                            type="button"
                            onClick={() => switchMode('reset')}
                            className="text-zinc-500 hover:text-white text-xs transition"
                          >
                            Mot de passe oublié ?
                          </button>
                        )}
                      </div>
                      <PasswordInput
                        value={password}
                        onChange={setPassword}
                        onKeyDown={handleEnter}
                        show={showPassword}
                        onToggle={() => setShowPassword(prev => !prev)}
                        autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                      />
                    </div>

                    {mode === 'register' && (
                      <div>
                        <label className="text-zinc-400 text-xs font-bold uppercase tracking-wider mb-1.5 block">
                          Confirmer le mot de passe <span className="text-red-400">*</span>
                        </label>
                        <PasswordInput
                          value={confirmPassword}
                          onChange={setConfirmPassword}
                          onKeyDown={handleEnter}
                          show={showConfirmPassword}
                          onToggle={() => setShowConfirmPassword(prev => !prev)}
                          autoComplete="new-password"
                        />
                      </div>
                    )}
                  </>
                )}

                {error && (
                  <div className="bg-red-950 border border-red-700 text-red-300 text-sm rounded-xl px-4 py-3">
                    {error}
                  </div>
                )}

                {success && (
                  <div className="bg-green-950 border border-green-700 text-green-300 text-sm rounded-xl px-4 py-3 whitespace-pre-line">
                    {success}
                  </div>
                )}

                <button onClick={handleSubmit} disabled={loading}
                  className="w-full bg-white text-black py-4 rounded-xl font-bold text-base hover:bg-zinc-200 transition disabled:opacity-50 mt-2">
                  {loading
                    ? 'Chargement...'
                    : mode === 'login'
                    ? 'Se connecter'
                    : mode === 'register'
                    ? "S'inscrire"
                    : 'Envoyer le lien de réinitialisation'}
                </button>

                {mode === 'reset' && (
                  <button onClick={() => switchMode('login')}
                    className="w-full text-zinc-500 hover:text-white text-sm transition py-2">
                    ← Retour à la connexion
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}