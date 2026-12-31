// src/App.tsx
import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Scissors, TrendingUp, DollarSign, LogOut,
  Share2, Check, CalendarCheck, AlertTriangle,
  Home, KeyRound, UserPlus as UserPlusIcon
} from 'lucide-react';
import { ServiceSelector } from './components/ServiceSelector';
import TransactionHistory from './components/TransactionHistory';
import RevenuePage from './components/RevenuePage';
import ExpensesPage from './components/ExpensesPage';
import AdminPanel from './components/AdminPanel';
import { PromoBanner } from './components/PromoBanner';
import { BookingSettingsPage } from './components/BookingSettingsPage';
import { BookingPage } from './components/BookingPage';
import { TicketPage } from './components/TicketPage';
import { ReferralProgram } from './components/ReferralProgram';
import RequirePhoneNumber from './components/Requirephonenumber';
import { SubscribePage } from './components/Subscribepage';
import { AccountTypeSelect } from './components/AccountTypeSelect';
import { ChangePasswordModal } from './components/ChangePasswordModal';
import { BarberRevenueView } from './components/BarberRevenueView';
import { BarberInvitationsView } from './components/BarberInvitationsView';
import { supabase } from './lib/supabase';
import { BARBER_PRICE_TEXT } from './lib/plans';
import type { AuthUser } from './components/Clientapp';
import PublicHomePage from './components/PublicHomePage';
import SalonProfile from './components/SalonProfile';

type Page =
  | 'home'
  | 'revenue'
  | 'expenses'
  | 'bookings'
  | 'admin'
  | 'booking'
  | 'invitations';

type AccountType = 'salon' | 'barber';

interface AppProps {
  authUser: AuthUser | null;
  onLogout: () => void;
  isAuthenticated: boolean;
  onNavigateToAuth: (page: 'login' | 'register') => void;
}

function App({ authUser, onLogout, isAuthenticated, onNavigateToAuth }: AppProps) {
  // ✅ Détection de /admin dès l'initialisation
  const isAdminUrl = useMemo(() => {
    const p = window.location.pathname;
    return p === '/admin' || p.startsWith('/admin/');
  }, []);

  const [currentPage, setCurrentPage] = useState<Page>(isAdminUrl ? 'admin' : 'home');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [copied, setCopied] = useState(false);
  const [salonName] = useState<string>('LE COUPE');
  const [isAdmin, setIsAdmin] = useState(false);
  const [checkingAdmin, setCheckingAdmin] = useState(true);

  const [accountType, setAccountType] = useState<AccountType | null>(null);
  const [savingAccountType, setSavingAccountType] = useState(false);
  const [accountTypeError, setAccountTypeError] = useState('');
  const isBarber = accountType === 'barber';

  const [hasActiveBanner, setHasActiveBanner] = useState(false);
  const [checkingBanner, setCheckingBanner] = useState(true);
  const [showRenewPage, setShowRenewPage] = useState(false);
  const [redirectToPage, setRedirectToPage] = useState<Page | null>(null);

  const [showPublicHome, setShowPublicHome] = useState(!isAdminUrl);
  const [bookingSlug, setBookingSlug] = useState<string | null>(null);
  const [ticketNumber, setTicketNumber] = useState<string | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);

  const [sessionRestored, setSessionRestored] = useState(false);

  // ✅ Restauration de session au démarrage (getSession ne lève PAS d'erreur si vide)
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const { data } = await supabase.auth.getSession();
        if (cancelled) return;

        if (data?.session?.user) {
          supabase.auth.getUser().catch(() => {});
        }
      } catch (err) {
        console.warn('[APP] Restauration session ignorée:', err);
      } finally {
        if (!cancelled) setSessionRestored(true);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      console.log('[APP] Auth event:', event, session?.user?.id || 'no user');
    });
    return () => subscription.unsubscribe();
  }, []);

  // ✅ Ticket
  useEffect(() => {
    const path = window.location.pathname;
    const match = path.match(/^\/ticket\/(.+)$/);
    if (match) setTicketNumber(match[1]);
  }, []);

  const [, setTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => setTick(t => t + 1), 60000);
    return () => clearInterval(interval);
  }, []);

  const hasActiveSubscription = useMemo(() => {
    if (!authUser?.subscription) return false;
    const status = authUser.subscription.status?.toLowerCase().trim() || '';
    const isActive = status === 'active' || status === 'actif';
    const expiresAt = authUser.subscription.expires_at;
    const isNotExpired = !expiresAt || new Date(expiresAt) > new Date();
    return isActive && isNotExpired;
  }, [authUser]);

  const renewalAlert = useMemo(() => {
    if (!authUser) return { show: false, message: '' };
    const paidFeatures = isBarber ? 'a vos reservations' : 'a vos revenus, depenses et reservations';
    const priceInfo = isBarber ? ` Offre Barber : ${BARBER_PRICE_TEXT}.` : '';

    if (!authUser.subscription) {
      return { show: true, message: `Aucun abonnement actif. Souscrivez pour acceder a toutes les fonctionnalites.${priceInfo}` };
    }

    const status = (authUser.subscription.status || '').toLowerCase().trim();
    const expiryStr = authUser.subscription.expires_at;

    let days = 0;
    let hasValidDate = false;
    if (expiryStr) {
      try {
        const expiry = new Date(expiryStr);
        if (!isNaN(expiry.getTime())) {
          hasValidDate = true;
          days = Math.ceil((expiry.getTime() - Date.now()) / 86400000);
        }
      } catch { hasValidDate = false; }
    }

    const isActiveStatus = status === 'active' || status === 'actif';
    if (!isActiveStatus || !hasValidDate) {
      if (!isActiveStatus) return { show: true, message: `Votre abonnement est inactif. Souscrivez pour acceder a toutes les fonctionnalites.${priceInfo}` };
      return { show: true, message: 'Votre abonnement doit etre renouvele pour continuer.' };
    }
    if (days <= 0) return { show: true, message: `Votre abonnement a expire. Renouvelez-le pour acceder ${paidFeatures}.${priceInfo}` };
    if (days <= 5) return { show: true, message: `Votre abonnement expire dans ${days} jour${days > 1 ? 's' : ''}.` };
    return { show: false, message: '' };
  }, [authUser, isBarber]);

  useEffect(() => {
    const handlePaymentReturn = async () => {
      const path = window.location.pathname;
      const params = new URLSearchParams(window.location.search);
      const isSuccess = params.get('payment_success') === 'true';
      const isCancelled = params.get('payment_cancelled') === 'true';
      const isUnitechpayReturn = params.get('paiement') === 'retour';
      const subscriptionId = params.get('subscription_id');

      if (path === '/auth/callback' || isSuccess || subscriptionId || isUnitechpayReturn) {
        window.history.replaceState({}, document.title, '/');
        window.location.reload();
      } else if (isCancelled || params.get('paiement') === 'annule') {
        window.history.replaceState({}, document.title, '/');
        window.location.reload();
      }
    };
    handlePaymentReturn();
  }, []);

  useEffect(() => {
    const checkActiveBanner = async () => {
      setCheckingBanner(true);
      try {
        const { data, error } = await supabase
          .from('public_banners')
          .select('id')
          .eq('is_active', true)
          .gte('expiry_date', new Date().toISOString())
          .limit(1);
        if (error) {
          setHasActiveBanner(false);
        } else {
          setHasActiveBanner(!!(data && data.length > 0));
        }
      } catch {
        setHasActiveBanner(false);
      } finally {
        setCheckingBanner(false);
      }
    };
    checkActiveBanner();
  }, []);

  // ✅ Chargement profil (role + account_type)
  useEffect(() => {
    let cancelled = false;
    setCheckingAdmin(true);
    setIsAdmin(false);
    setAccountType(null);
    setAccountTypeError('');

    if (!authUser?.id) {
      setCheckingAdmin(false);
      return () => { cancelled = true; };
    }

    const loadUserProfile = async () => {
      try {
        const { data: sessionData } = await supabase.auth.getSession();
        if (!sessionData?.session?.user) {
          if (!cancelled) {
            console.warn('[APP] Pas de session Supabase active pour charger le profil');
            setIsAdmin(false);
            setAccountType(null);
            setCheckingAdmin(false);
          }
          return;
        }

        const authUid = sessionData.session.user.id;
        if (authUid !== authUser.id) {
          if (!cancelled) {
            console.warn('[APP] Session différente de authUser, on ignore');
            setCheckingAdmin(false);
          }
          return;
        }

        const { data, error } = await supabase
          .from('profiles_v3')
          .select('role, account_type, account_type_confirmed')
          .eq('id', authUid)
          .maybeSingle();

        if (cancelled) return;

        if (error) {
          console.error('[APP] Erreur lecture profil:', error);
        }

        const savedType = data?.account_type;
        const typeConfirmed = data?.account_type_confirmed === true;
        const validType: AccountType | null =
          typeConfirmed && (savedType === 'salon' || savedType === 'barber') ? savedType : null;

        const adminFlag = data?.role === 'admin';
        setIsAdmin(adminFlag);
        setAccountType(validType);

        console.log('[APP] PROFIL SUPABASE :', {
          userId: authUid,
          accountType: validType ?? 'NON DÉFINI',
          confirmed: typeConfirmed,
          isAdmin: adminFlag,
          isAdminUrl,
        });

        if (isAdminUrl) {
          if (validType === 'barber') {
            setShowPublicHome(false);
            setCurrentPage('home');
          } else if (adminFlag || validType === 'salon') {
            setShowPublicHome(false);
            setBookingSlug(null);
            setCurrentPage('admin');
          } else {
            setShowPublicHome(true);
            setCurrentPage('home');
          }
        }
      } catch (error: any) {
        if (cancelled) return;
        if (
          error?.name === 'AuthSessionMissingError' ||
          error?.message?.includes('Auth session missing')
        ) {
          console.warn('[APP] Session absente lors du chargement du profil (normal si déconnecté)');
        } else {
          console.error('[APP] Erreur chargement profil:', error);
        }
        setIsAdmin(false);
        setAccountType(null);
        setAccountTypeError('Impossible de vérifier votre profil. Réessayez.');
      } finally {
        if (!cancelled) setCheckingAdmin(false);
      }
    };

    loadUserProfile();
    return () => { cancelled = true; };
  }, [authUser?.id, isAdminUrl]);

  const handleAccountTypeChosen = async (type: AccountType) => {
    if (!authUser?.id || savingAccountType) return;
    setSavingAccountType(true);
    setAccountTypeError('');
    try {
      const { data: updated, error } = await supabase
        .from('profiles_v3')
        .update({ account_type: type, account_type_confirmed: true })
        .eq('id', authUser.id)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!updated) {
        const { error: upsertError } = await supabase
          .from('profiles_v3')
          .upsert({ id: authUser.id, account_type: type, account_type_confirmed: true }, { onConflict: 'id' });
        if (upsertError) throw upsertError;
      }
      setAccountType(type);
    } catch (error: any) {
      console.error('[APP] Erreur enregistrement type :', error);
      setAccountTypeError(error?.message || "Impossible d'enregistrer votre choix.");
      setAccountType(null);
    } finally {
      setSavingAccountType(false);
    }
  };

  // ✅ Authentification : si /admin, on force la page admin
  useEffect(() => {
    if (isAuthenticated && authUser) {
      setShowPublicHome(false);
      setShowRenewPage(false);
      if (isAdminUrl) {
        setCurrentPage('admin');
      } else {
        setCurrentPage('home');
      }
    }
  }, [isAuthenticated, authUser, isAdminUrl]);

  // ✅ Barber : bloqué uniquement sur 'expenses' ('admin' déjà géré plus haut)
  useEffect(() => {
    if (!isBarber) return;
    if (currentPage === 'expenses') {
      setCurrentPage('home');
    }
  }, [isBarber, currentPage]);

  useEffect(() => {
    if (checkingAdmin || !authUser) return;
    const isPaidPage = currentPage === 'revenue' || currentPage === 'expenses' || currentPage === 'bookings';
    if (isPaidPage && !hasActiveSubscription) {
      setRedirectToPage(currentPage);
      setCurrentPage('home');
      setShowRenewPage(true);
    }
  }, [currentPage, hasActiveSubscription, checkingAdmin, authUser]);

  const handleServiceConfirm = async () => setRefreshTrigger(prev => prev + 1);
  const handleExpenseAdded = () => setRefreshTrigger(prev => prev + 1);

  const navigateToBooking = useCallback((slug: string) => {
    setBookingSlug(slug);
    setShowPublicHome(false);
    setCurrentPage('booking');
    setShowRenewPage(false);
  }, []);

  const navigateToPage = useCallback(
    (page: 'publicHome' | 'home' | 'revenue' | 'expenses' | 'bookings' | 'admin' | 'invitations') => {
      if (page === 'publicHome') {
        setShowPublicHome(true);
        setBookingSlug(null);
        setCurrentPage('home');
        setShowRenewPage(false);
        if (isAdminUrl) window.history.pushState({}, '', '/');
        return;
      }
      if (page === 'admin') {
        if (!isAdmin || isBarber) return;
        setShowPublicHome(false);
        setBookingSlug(null);
        setCurrentPage('admin');
        setShowRenewPage(false);
        window.history.pushState({}, '', '/admin');
        return;
      }
      if (page === 'home') {
        if (!isAuthenticated || !authUser) { onNavigateToAuth('login'); return; }
        setShowPublicHome(false);
        setBookingSlug(null);
        setCurrentPage('home');
        setShowRenewPage(false);
        if (isAdminUrl) window.history.pushState({}, '', '/');
        return;
      }
      if (!isAuthenticated || !authUser) { onNavigateToAuth('login'); return; }

      // ✅ Barber : bloqué uniquement sur 'expenses'
      if (isBarber && page === 'expenses') return;

      // ✅ Nouvelle page dédiée invitations (barber uniquement)
      if (page === 'invitations') {
        if (!isBarber) return;
        setShowPublicHome(false);
        setBookingSlug(null);
        setCurrentPage('invitations');
        setShowRenewPage(false);
        return;
      }

      const isPaidPage = page === 'revenue' || page === 'expenses' || page === 'bookings';
      if (isPaidPage && !hasActiveSubscription) {
        setRedirectToPage(page);
        setShowRenewPage(true);
        return;
      }
      setShowPublicHome(false);
      setBookingSlug(null);
      setShowRenewPage(false);
      setCurrentPage(page);
    },
    [isAdmin, isBarber, isAuthenticated, authUser, hasActiveSubscription, isAdminUrl, onNavigateToAuth]
  );

  const handleNavigateToLogin = () => onNavigateToAuth('login');
  const handleNavigateToRegister = () => onNavigateToAuth('register');

  const handleShare = async () => {
    const url = window.location.origin;
    try {
      if (navigator.share) {
        await navigator.share({ title: 'LE COUPE', text: 'Gerez votre salon comme un pro avec LE COUPE', url });
      } else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      }
    } catch {}
  };

  if (ticketNumber) {
    return <TicketPage ticketNumber={ticketNumber} />;
  }

  if (currentPage === 'booking' && bookingSlug) {
    return (
      <div className="min-h-screen bg-zinc-950">
        <BookingPage slug={bookingSlug} />
      </div>
    );
  }

  if (showRenewPage && authUser && !checkingAdmin && accountType) {
    return (
      <SubscribePage
        userId={authUser.id}
        userEmail={authUser.email}
        userFullName={authUser.fullName || ''}
        accountType={accountType ?? undefined}
        onAccountTypeChosen={handleAccountTypeChosen}
        onSubscribed={() => {
          setShowRenewPage(false);
          setCurrentPage(redirectToPage || 'home');
          setRedirectToPage(null);
          window.location.reload();
        }}
        onNavigateToPage={navigateToPage}
        isAuthenticated={isAuthenticated}
        onNavigateToLogin={handleNavigateToLogin}
      />
    );
  }

  // ✅ /admin sans session → spinner
  if (isAdminUrl && !authUser) {
    return (
      <div className="min-h-[100dvh] bg-zinc-950 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white" />
      </div>
    );
  }

  if (showPublicHome && !isAdminUrl) {
    return (
      <PublicHomePage
        onNavigateToBooking={navigateToBooking}
        onNavigateToLogin={handleNavigateToLogin}
        onNavigateToRegister={handleNavigateToRegister}
        isAuthenticated={isAuthenticated}
        currentUserId={authUser?.id || null}
        onNavigateToPage={navigateToPage}
      />
    );
  }

  if (!sessionRestored || checkingAdmin || !authUser) {
    return (
      <div className="min-h-[100dvh] bg-zinc-950 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white" />
      </div>
    );
  }

  if (!accountType) {
    return (
      <AccountTypeSelect
        userFullName={authUser.fullName || authUser.email}
        initialType={null}
        saving={savingAccountType}
        error={accountTypeError}
        onConfirm={handleAccountTypeChosen}
        onLogout={onLogout}
      />
    );
  }

  // ✅ Garde-fou : /admin accessible uniquement aux salons/admins
  if (isAdminUrl && isBarber) {
    window.history.replaceState({}, '', '/');
    setShowPublicHome(false);
    setCurrentPage('home');
  }

  return (
    <RequirePhoneNumber userId={authUser.id}>
      {showChangePassword && (
        <ChangePasswordModal onClose={() => setShowChangePassword(false)} />
      )}

      <div className="min-h-[100dvh] bg-zinc-950 overflow-x-hidden">
        <header className="bg-black border-b border-zinc-800 sticky top-0 z-40">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
            <div className="flex items-center justify-between h-16">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 bg-white rounded-xl flex items-center justify-center">
                  <Scissors className="w-5 h-5 text-black" />
                </div>
                <div>
                  <h1 className="text-white font-bold text-lg leading-tight">{salonName}</h1>
                  <p className="text-zinc-500 text-[10px]">
                    {isAdmin && currentPage === 'admin' ? 'Administration' : isBarber ? 'Espace Barber' : 'Gestion de salon'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 sm:gap-2">
                <button onClick={handleShare} className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition" title="Partager">
                  {copied ? <Check className="w-5 h-5 text-green-400" /> : <Share2 className="w-5 h-5" />}
                </button>
                <button onClick={() => setShowChangePassword(true)} className="p-2 text-zinc-400 hover:text-white rounded-lg hover:bg-zinc-800 transition" title="Changer le mot de passe">
                  <KeyRound className="w-5 h-5" />
                </button>
                <button onClick={onLogout} className="p-2 text-zinc-400 hover:text-red-400 rounded-lg hover:bg-zinc-800 transition" title="Se déconnecter">
                  <LogOut className="w-5 h-5" />
                </button>
              </div>
            </div>
          </div>
        </header>

        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-[calc(4rem+env(safe-area-inset-bottom))] w-full overflow-x-hidden">
          {renewalAlert.show && currentPage !== 'admin' && (
            <div className="bg-yellow-950 border border-yellow-700 text-yellow-300 text-sm rounded-xl px-4 py-3 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {renewalAlert.message}
              </span>
              <button onClick={() => setShowRenewPage(true)} className="bg-white text-black px-4 py-2 rounded-lg font-bold whitespace-nowrap">
                Payer maintenant
              </button>
            </div>
          )}

          {currentPage === 'home' && (
            <div className="space-y-8">
              {!isBarber && (
                <>
                  <SalonProfile userId={authUser.id} />
                  <PromoBanner />
                  {!checkingBanner && !hasActiveBanner && (
                    <ReferralProgram userId={authUser.id} userName={authUser.fullName || authUser.email} />
                  )}
                  <ServiceSelector userId={authUser.id} salonName={salonName} authUser={authUser} onConfirm={handleServiceConfirm} />
                  <TransactionHistory userId={authUser.id} refreshTrigger={refreshTrigger} />
                </>
              )}
              {isBarber && (
                <div className="text-center py-12 text-zinc-500 text-sm">
                  Utilisez l'onglet <span className="text-emerald-400 font-semibold">Mes revenus</span> pour voir vos commissions et invitations.
                </div>
              )}
            </div>
          )}

          {currentPage === 'bookings' && <BookingSettingsPage userId={authUser.id} />}

          {/* ✅ REVENUS : BarberRevenueView inchangé pour barber */}
          {currentPage === 'revenue' && (
            isBarber ? (
              <BarberRevenueView
                barberProfileId={authUser.id}
                showToast={(msg: string) => console.log('[barber]', msg)}
              />
            ) : (
              <RevenuePage userId={authUser.id} refreshTrigger={refreshTrigger} />
            )
          )}

          {/* ✅ INVITATIONS : page dédiée pour le barber */}
          {currentPage === 'invitations' && isBarber && (
            <BarberInvitationsView
              barberProfileId={authUser.id}
              showToast={(msg: string) => console.log('[barber]', msg)}
            />
          )}

          {currentPage === 'expenses' && !isBarber && <ExpensesPage userId={authUser.id} onExpenseAdded={handleExpenseAdded} />}
          {currentPage === 'admin' && !isBarber && <AdminPanel currentUserId={authUser.id} isAdmin={isAdmin} />}
        </main>

        {currentPage !== 'admin' && (
          <nav className="fixed bottom-0 left-0 right-0 z-40 bg-black border-t border-zinc-800 pb-[env(safe-area-inset-bottom)]">
            <div className="flex items-center justify-around px-2 py-2 max-w-7xl mx-auto">
              <button onClick={() => navigateToPage('publicHome')} className="flex flex-col items-center gap-0.5 px-2 py-1 group">
                <div className={`p-1 rounded-xl transition-all flex items-center justify-center ${showPublicHome ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                  <Home className={`w-5 h-5 ${showPublicHome ? 'text-black' : 'text-zinc-600 group-hover:text-white'}`} />
                </div>
                <span className={`text-[8px] font-medium ${showPublicHome ? 'text-white' : 'text-zinc-600 group-hover:text-white'}`}>Accueil</span>
              </button>

              <button onClick={() => navigateToPage('home')} className="flex flex-col items-center gap-0.5 px-2 py-1 group">
                <div className={`p-1 rounded-xl transition-all flex items-center justify-center ${currentPage === 'home' && !showPublicHome ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                  <Scissors className={`w-5 h-5 ${currentPage === 'home' && !showPublicHome ? 'text-black' : 'text-zinc-600 group-hover:text-white'}`} />
                </div>
                <span className={`text-[8px] font-medium ${currentPage === 'home' && !showPublicHome ? 'text-white' : 'text-zinc-600 group-hover:text-white'}`}>Services</span>
              </button>

              <button onClick={() => navigateToPage('bookings')} className="flex flex-col items-center gap-0.5 px-2 py-1 group">
                <div className={`p-1 rounded-xl transition-all flex items-center justify-center ${currentPage === 'bookings' ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                  <CalendarCheck className={`w-5 h-5 ${currentPage === 'bookings' ? 'text-black' : 'text-zinc-600 group-hover:text-white'}`} />
                </div>
                <span className={`text-[8px] font-medium ${currentPage === 'bookings' ? 'text-white' : 'text-zinc-600 group-hover:text-white'}`}>Reservations</span>
              </button>

              {/* ✅ Revenus : visible pour salon ET barber */}
              <button onClick={() => navigateToPage('revenue')} className="flex flex-col items-center gap-0.5 px-2 py-1 group">
                <div className={`p-1 rounded-xl transition-all flex items-center justify-center ${currentPage === 'revenue' ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                  <TrendingUp className={`w-5 h-5 ${currentPage === 'revenue' ? 'text-black' : 'text-zinc-600 group-hover:text-white'}`} />
                </div>
                <span className={`text-[8px] font-medium ${currentPage === 'revenue' ? 'text-white' : 'text-zinc-600 group-hover:text-white'}`}>
                  {isBarber ? 'Mes revenus' : 'Revenus'}
                </span>
              </button>

              {/* ✅ Invitations : visible UNIQUEMENT pour le barber */}
              {isBarber && (
                <button onClick={() => navigateToPage('invitations')} className="flex flex-col items-center gap-0.5 px-2 py-1 group">
                  <div className={`p-1 rounded-xl transition-all flex items-center justify-center ${currentPage === 'invitations' ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                    <UserPlusIcon className={`w-5 h-5 ${currentPage === 'invitations' ? 'text-black' : 'text-zinc-600 group-hover:text-white'}`} />
                  </div>
                  <span className={`text-[8px] font-medium ${currentPage === 'invitations' ? 'text-white' : 'text-zinc-600 group-hover:text-white'}`}>Invitations</span>
                </button>
              )}

              {/* ✅ Dépenses : uniquement pour salon */}
              {!isBarber && (
                <button onClick={() => navigateToPage('expenses')} className="flex flex-col items-center gap-0.5 px-2 py-1 group">
                  <div className={`p-1 rounded-xl transition-all flex items-center justify-center ${currentPage === 'expenses' ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                    <DollarSign className={`w-5 h-5 ${currentPage === 'expenses' ? 'text-black' : 'text-zinc-600 group-hover:text-white'}`} />
                  </div>
                  <span className={`text-[8px] font-medium ${currentPage === 'expenses' ? 'text-white' : 'text-zinc-600 group-hover:text-white'}`}>Depenses</span>
                </button>
              )}
            </div>
          </nav>
        )}
      </div>
    </RequirePhoneNumber>
  );
}

export default App;