// src/App.tsx
import { useState, useEffect, useMemo, useRef } from 'react';
import {
  Scissors, TrendingUp, DollarSign, LogOut, Crown, Menu, X,
  Share2, Check, Shield, CalendarCheck, CheckCircle2, Loader, AlertTriangle,
  Home, KeyRound, BarChart3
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
import { supabase } from './lib/supabase';
import { BARBER_PLANS, BARBER_PRICE_TEXT } from './lib/plans';
import type { AuthUser } from './components/Clientapp';
import PublicHomePage from './components/PublicHomePage';
import SalonProfile from './components/SalonProfile';

type Page = 'home' | 'revenue' | 'expenses' | 'bookings' | 'admin' | 'booking';
type AccountType = 'salon' | 'barber';

interface AppProps {
  authUser: AuthUser | null;
  onLogout: () => void;
  isAuthenticated: boolean;
  onNavigateToAuth: (page: 'login' | 'register') => void;
}

function App({ authUser, onLogout, isAuthenticated, onNavigateToAuth }: AppProps) {
  const [currentPage, setCurrentPage] = useState<Page>('home');
  const [refreshTrigger, setRefreshTrigger] = useState(0);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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

  const [showPublicHome, setShowPublicHome] = useState(true);
  const [bookingSlug, setBookingSlug] = useState<string | null>(null);
  const [ticketNumber, setTicketNumber] = useState<string | null>(null);
  const [showChangePassword, setShowChangePassword] = useState(false);

  // ✅ NOUVEAU : Détection de la route /admin pour accès direct
  const [isAdminRoute, setIsAdminRoute] = useState(false);

  // ✅ Détection de la route /ticket/... pour afficher la TicketPage
  useEffect(() => {
    const path = window.location.pathname;
    const match = path.match(/^\/ticket\/(.+)$/);
    if (match) {
      setTicketNumber(match[1]);
    }

    // ✅ Détection de /admin
    if (path === '/admin' || path.startsWith('/admin/')) {
      setIsAdminRoute(true);
    }
  }, []);

  // Rafraichissement toutes les minutes
  const [, setTick] = useState(0);
  useEffect(() => {
    const interval = setInterval(() => {
      setTick(t => t + 1);
    }, 60000);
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

    const paidFeatures = isBarber
      ? 'a vos reservations'
      : 'a vos revenus, depenses et reservations';
    const priceInfo = isBarber ? ` Offre Barber : ${BARBER_PRICE_TEXT}.` : '';

    if (!authUser.subscription) {
      return {
        show: true,
        message: `Aucun abonnement actif. Souscrivez pour acceder a toutes les fonctionnalites.${priceInfo}`,
      };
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
          const now = new Date();
          const diffMs = expiry.getTime() - now.getTime();
          days = Math.ceil(diffMs / (1000 * 60 * 60 * 24));
        }
      } catch {
        hasValidDate = false;
      }
    }

    const isActiveStatus = status === 'active' || status === 'actif';

    if (!isActiveStatus || !hasValidDate) {
      if (!isActiveStatus) {
        return {
          show: true,
          message: `Votre abonnement est inactif. Souscrivez pour acceder a toutes les fonctionnalites.${priceInfo}`,
        };
      }
      return { show: true, message: 'Votre abonnement doit etre renouvele pour continuer.' };
    }

    if (days <= 0) {
      return {
        show: true,
        message: `Votre abonnement a expire. Renouvelez-le pour acceder ${paidFeatures}.${priceInfo}`,
      };
    }

    if (days <= 5) {
      return { show: true, message: `Votre abonnement expire dans ${days} jour${days > 1 ? 's' : ''}.` };
    }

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
          if (error.code === '42P01' || error.code === 'PGRST205' || error.code === 'PGRST116') {
            console.warn('Table public_banners absente ou inaccessible');
          } else {
            console.warn('Erreur banniere:', error.message);
          }
          setHasActiveBanner(false);
        } else {
          setHasActiveBanner(!!(data && data.length > 0));
        }
      } catch (err) {
        console.warn('Exception checkActiveBanner:', err);
        setHasActiveBanner(false);
      } finally {
        setCheckingBanner(false);
      }
    };
    checkActiveBanner();
  }, []);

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
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;
        if (!authData.user || authData.user.id !== authUser.id) {
          throw new Error('La session utilisateur a changé.');
        }

        const { data, error } = await supabase
          .from('profiles_v3')
          .select('role, account_type, account_type_confirmed')
          .eq('id', authUser.id)
          .maybeSingle();
        if (error) throw error;
        if (cancelled) return;

        const savedType = data?.account_type;
        const typeConfirmed = data?.account_type_confirmed === true;
        const validType: AccountType | null =
          typeConfirmed && (savedType === 'salon' || savedType === 'barber')
            ? savedType
            : null;
        setIsAdmin(data?.role === 'admin');
        setAccountType(validType);
        console.log('[APP] PROFIL SUPABASE :', {
          userId: authUser.id,
          accountType: validType ?? 'NON DÉFINI',
          confirmed: typeConfirmed,
        });
      } catch (error) {
        if (cancelled) return;
        console.error('[APP] Erreur chargement profil :', error);
        setIsAdmin(false);
        setAccountType(null);
        setAccountTypeError('Impossible de vérifier votre profil. Réessayez.');
      } finally {
        if (!cancelled) setCheckingAdmin(false);
      }
    };

    loadUserProfile();
    return () => { cancelled = true; };
  }, [authUser?.id]);

  // ✅ NOUVEAU : Si /admin est détecté et utilisateur admin, on affiche directement la page admin
  useEffect(() => {
    if (isAdminRoute && isAdmin && !isBarber && authUser) {
      setShowPublicHome(false);
      setBookingSlug(null);
      setCurrentPage('admin');
    }
  }, [isAdminRoute, isAdmin, isBarber, authUser]);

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

  useEffect(() => {
    if (isAuthenticated && authUser) {
      setShowPublicHome(false);
      setCurrentPage('home');
      setShowRenewPage(false);
    }
  }, [isAuthenticated, authUser]);

  useEffect(() => {
    if (isBarber && (currentPage === 'revenue' || currentPage === 'expenses' || currentPage === 'admin')) {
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

  const navigateToBooking = (slug: string) => {
    setBookingSlug(slug);
    setShowPublicHome(false);
    setCurrentPage('booking');
    setMobileMenuOpen(false);
    setShowRenewPage(false);
  };

  const navigateToPage = (page: 'publicHome' | 'home' | 'revenue' | 'expenses' | 'bookings' | 'admin') => {
    if (page === 'publicHome') {
      setShowPublicHome(true);
      setBookingSlug(null);
      setCurrentPage('home');
      setMobileMenuOpen(false);
      setShowRenewPage(false);
      return;
    }

    if (page === 'admin') {
      if (!isAdmin || isBarber) return;
      setShowPublicHome(false);
      setBookingSlug(null);
      setCurrentPage('admin');
      setMobileMenuOpen(false);
      setShowRenewPage(false);
      return;
    }

    if (page === 'home') {
      if (!isAuthenticated || !authUser) {
        onNavigateToAuth('login');
        return;
      }
      setShowPublicHome(false);
      setBookingSlug(null);
      setCurrentPage('home');
      setMobileMenuOpen(false);
      setShowRenewPage(false);
      return;
    }

    if (!isAuthenticated || !authUser) {
      onNavigateToAuth('login');
      return;
    }

    if (isBarber && (page === 'revenue' || page === 'expenses')) {
      return;
    }

    const isPaidPage = page === 'revenue' || page === 'expenses' || page === 'bookings';
    if (isPaidPage && !hasActiveSubscription) {
      setRedirectToPage(page);
      setShowRenewPage(true);
      setMobileMenuOpen(false);
      return;
    }

    setShowPublicHome(false);
    setBookingSlug(null);
    setShowRenewPage(false);
    setCurrentPage(page);
    setMobileMenuOpen(false);
  };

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

  const expiryDate = authUser?.subscription?.expires_at
    ? new Date(authUser.subscription.expires_at).toLocaleDateString('fr-FR', {
        day: '2-digit', month: 'short', year: 'numeric'
      })
    : 'N/A';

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
          if (redirectToPage) {
            setCurrentPage(redirectToPage);
            setRedirectToPage(null);
          } else {
            setCurrentPage('home');
          }
          window.location.reload();
        }}
        onNavigateToPage={navigateToPage}
        isAuthenticated={isAuthenticated}
        onNavigateToLogin={handleNavigateToLogin}
      />
    );
  }

  if (showPublicHome) {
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

  if (!authUser && !showPublicHome) {
    onNavigateToAuth('login');
    return (
      <div className="min-h-[100dvh] bg-zinc-950 flex items-center justify-center">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white" />
      </div>
    );
  }

  if (checkingAdmin || !authUser) {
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
                    {isBarber ? 'Espace Barber' : 'Gestion de salon'}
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
          {renewalAlert.show && (
            <div className="bg-yellow-950 border border-yellow-700 text-yellow-300 text-sm rounded-xl px-4 py-3 mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <span className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                {renewalAlert.message}
              </span>
              <button
                onClick={() => setShowRenewPage(true)}
                className="bg-white text-black px-4 py-2 rounded-lg font-bold whitespace-nowrap"
              >
                Payer maintenant
              </button>
            </div>
          )}

          {currentPage === 'home' && (
            <div className="space-y-8">
              <SalonProfile userId={authUser.id} />
              <PromoBanner />
              {!checkingBanner && !hasActiveBanner && (
                <ReferralProgram userId={authUser.id} userName={authUser.fullName || authUser.email} />
              )}
              <ServiceSelector userId={authUser.id} salonName={salonName} authUser={authUser} onConfirm={handleServiceConfirm} />
              <TransactionHistory userId={authUser.id} refreshTrigger={refreshTrigger} />
            </div>
          )}
          {currentPage === 'bookings' && <BookingSettingsPage userId={authUser.id} />}
          {currentPage === 'revenue' && !isBarber && <RevenuePage userId={authUser.id} refreshTrigger={refreshTrigger} />}
          {currentPage === 'expenses' && !isBarber && <ExpensesPage userId={authUser.id} onExpenseAdded={handleExpenseAdded} />}
          {currentPage === 'admin' && !isBarber && <AdminPanel currentUserId={authUser.id} isAdmin={isAdmin} />}
        </main>

        <nav className="fixed bottom-0 left-0 right-0 z-40 bg-black border-t border-zinc-800 pb-[env(safe-area-inset-bottom)]">
          <div className="flex items-center justify-around px-2 py-2 max-w-7xl mx-auto">
            <button onClick={() => navigateToPage('publicHome')} className="flex flex-col items-center gap-0.5 px-2 py-1 group">
              <div className={`p-1 rounded-xl transition-all flex items-center justify-center ${showPublicHome ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                <Home className={`w-5 h-5 ${showPublicHome ? 'text-black' : 'text-zinc-600 group-hover:text-white'}`} />
              </div>
              <span className={`text-[8px] font-medium ${showPublicHome ? 'text-white' : 'text-zinc-600 group-hover:text-white'}`}>Accueil</span>
            </button>

            <button
              onClick={() => navigateToPage('home')}
              className="flex flex-col items-center gap-0.5 px-2 py-1 group"
            >
              <div className={`p-1 rounded-xl transition-all flex items-center justify-center ${currentPage === 'home' && !showPublicHome ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                <Scissors className={`w-5 h-5 ${currentPage === 'home' && !showPublicHome ? 'text-black' : 'text-zinc-600 group-hover:text-white'}`} />
              </div>
              <span className={`text-[8px] font-medium ${currentPage === 'home' && !showPublicHome ? 'text-white' : 'text-zinc-600 group-hover:text-white'}`}>Services</span>
            </button>

            <button
              onClick={() => navigateToPage('bookings')}
              className="flex flex-col items-center gap-0.5 px-2 py-1 group"
            >
              <div className={`p-1 rounded-xl transition-all flex items-center justify-center ${currentPage === 'bookings' ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                <CalendarCheck className={`w-5 h-5 ${currentPage === 'bookings' ? 'text-black' : 'text-zinc-600 group-hover:text-white'}`} />
              </div>
              <span className={`text-[8px] font-medium ${currentPage === 'bookings' ? 'text-white' : 'text-zinc-600 group-hover:text-white'}`}>Reservations</span>
            </button>

            {!isBarber && (
              <button
                onClick={() => navigateToPage('revenue')}
                className="flex flex-col items-center gap-0.5 px-2 py-1 group"
              >
                <div className={`p-1 rounded-xl transition-all flex items-center justify-center ${currentPage === 'revenue' ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                  <TrendingUp className={`w-5 h-5 ${currentPage === 'revenue' ? 'text-black' : 'text-zinc-600 group-hover:text-white'}`} />
                </div>
                <span className={`text-[8px] font-medium ${currentPage === 'revenue' ? 'text-white' : 'text-zinc-600 group-hover:text-white'}`}>Revenus</span>
              </button>
            )}

            {!isBarber && (
              <button
                onClick={() => navigateToPage('expenses')}
                className="flex flex-col items-center gap-0.5 px-2 py-1 group"
              >
                <div className={`p-1 rounded-xl transition-all flex items-center justify-center ${currentPage === 'expenses' ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                  <DollarSign className={`w-5 h-5 ${currentPage === 'expenses' ? 'text-black' : 'text-zinc-600 group-hover:text-white'}`} />
                </div>
                <span className={`text-[8px] font-medium ${currentPage === 'expenses' ? 'text-white' : 'text-zinc-600 group-hover:text-white'}`}>Depenses</span>
              </button>
            )}
          </div>
        </nav>
      </div>
    </RequirePhoneNumber>
  );
}

export default App;