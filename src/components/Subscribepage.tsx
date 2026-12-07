import { useState, useEffect, useRef } from 'react';
import {
  Scissors,
  Check,
  LogOut,
  Loader,
  Home,
  TrendingUp,
  DollarSign,
  CalendarCheck,
} from 'lucide-react';

import { supabase } from '../lib/supabase';
import { BARBER_PLANS, BARBER_PRICE_TEXT } from '../lib/plans';
import { AccountTypeSelect, type AccountType } from './AccountTypeSelect';

type NavPage = 'publicHome' | 'home' | 'revenue' | 'expenses' | 'bookings';

interface Plan {
  id: number;
  name: string;
  price: number;
  duration_days: number;
  is_free?: boolean;
  account_type?: AccountType | null;
  badge?: string;
  planKey?: string;
  durationMonths?: number;
}

interface SubscribePageProps {
  userId: string;
  userEmail: string;
  userFullName: string;
  accountType?: AccountType;
  onAccountTypeChosen?: (type: AccountType) => void;
  onSubscribed: () => void;
  onNavigateToPage?: (page: NavPage) => void;
  isAuthenticated?: boolean;
  onNavigateToLogin?: () => void;
}

export function SubscribePage({
  userId,
  userEmail,
  userFullName,
  onAccountTypeChosen,
  onSubscribed,
  onNavigateToPage,
}: SubscribePageProps) {
  const [accountType, setAccountType] = useState<AccountType | null>(null);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [profileUserId, setProfileUserId] = useState<string | null>(null);
  const [plansContext, setPlansContext] = useState<string | null>(null);

  const [editingType, setEditingType] = useState(false);
  const [savingType, setSavingType] = useState(false);
  const [typeError, setTypeError] = useState('');

  const [plans, setPlans] = useState<Plan[]>([]);
  const [freeTrialPlan, setFreeTrialPlan] = useState<Plan | null>(null);
  const [plansLoaded, setPlansLoaded] = useState(false);
  const [plansError, setPlansError] = useState('');

  const [selectedPlan, setSelectedPlan] = useState<Plan | null>(null);
  const [pendingAmount, setPendingAmount] = useState<number | null>(null);

  const [loading, setLoading] = useState(false);
  const [step, setStep] = useState<'choose' | 'pay' | 'pending'>('choose');

  const [error, setError] = useState('');
  const [subscriptionId, setSubscriptionId] = useState<number | null>(null);
  const [hasUsedFreeTrial, setHasUsedFreeTrial] = useState(false);

  const isSubmittingRef = useRef(false);

  const onSubscribedRef = useRef(onSubscribed);
  useEffect(() => {
    onSubscribedRef.current = onSubscribed;
  }, [onSubscribed]);

  const isBarber = accountType === 'barber';
  const salonName = userFullName?.trim() || userEmail || 'LA COUPE';

  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
  const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

  const edgeFunctionUrl = supabaseUrl
    ? `${supabaseUrl.replace(/\/$/, '')}/functions/v1/initiate-unitechpay-payment`
    : null;

  // =====================================================
  // 1. CHARGEMENT DU TYPE DE COMPTE (+ retour de UnitechPay)
  // =====================================================

  useEffect(() => {
    let cancelled = false;

    setProfileLoaded(false);
    setProfileUserId(null);
    setTypeError('');
    setAccountType(null);
    setPlans([]);
    setFreeTrialPlan(null);
    setPlansLoaded(false);
    setPlansContext(null);
    setSelectedPlan(null);
    setPendingAmount(null);
    setHasUsedFreeTrial(false);
    setSubscriptionId(null);
    setStep('choose');

    const loadAccountType = async () => {
      try {
        const { data: authData, error: authError } = await supabase.auth.getUser();
        if (authError) throw authError;

        if (!authData.user || authData.user.id !== userId) {
          throw new Error('Session expirée. Reconnectez-vous.');
        }

        const { data, error: profErr } = await supabase
          .from('profiles_v3')
          .select('account_type, account_type_confirmed')
          .eq('id', userId)
          .maybeSingle();

        if (profErr) throw profErr;
        if (cancelled) return;

        const type = data?.account_type;
        const typeConfirmed = data?.account_type_confirmed === true;

        const validType: AccountType | null =
          typeConfirmed && (type === 'barber' || type === 'salon') ? type : null;

        setAccountType(validType);
        setProfileUserId(userId);

        const returnState = new URLSearchParams(window.location.search).get('paiement');

        if (returnState === 'retour') {
          const { data: pend } = await supabase
            .from('subscriptions')
            .select('id, subscription_plans(price)')
            .eq('user_id', userId)
            .eq('status', 'pending')
            .eq('is_free_trial', false)
            .order('id', { ascending: false })
            .limit(1)
            .maybeSingle();

          if (!cancelled && pend) {
            const planRel = (pend as any).subscription_plans;
            const price = Array.isArray(planRel) ? planRel[0]?.price : planRel?.price;
            setSubscriptionId(pend.id);
            setPendingAmount(Number(price ?? 0));
            setStep('pending');
          }
        } else if (returnState === 'annule') {
          setError('Paiement annulé. Vous pouvez recommencer quand vous voulez.');
        }
      } catch (err) {
        if (cancelled) return;
        setAccountType(null);
        setProfileUserId(userId);
        setTypeError('Impossible de vérifier votre profil.');
      } finally {
        if (!cancelled) setProfileLoaded(true);
      }
    };

    loadAccountType();
    return () => { cancelled = true; };
  }, [userId]);

  // =====================================================
  // 2. CHANGEMENT DU TYPE DE COMPTE
  // =====================================================

  const handleChooseType = async (type: AccountType) => {
    if (savingType) return;
    setTypeError('');
    setSavingType(true);

    try {
      setPlans([]);
      setPlansLoaded(false);
      setSelectedPlan(null);
      setStep('choose');
      setError('');
      setAccountType(null);

      const { error: updErr } = await supabase
        .from('profiles_v3')
        .update({ account_type: type, account_type_confirmed: true })
        .eq('id', userId);

      if (updErr) throw new Error(updErr.message);

      setAccountType(type);
      setEditingType(false);
      onAccountTypeChosen?.(type);
    } catch (e: any) {
      setTypeError(e.message);
      setAccountType(null);
    } finally {
      setSavingType(false);
    }
  };

  // =====================================================
  // 3. CHARGEMENT DES ABONNEMENTS (TYPAGE CORRIGÉ)
  // =====================================================

  useEffect(() => {
    if (!profileLoaded || profileUserId !== userId || !accountType || editingType) return;

    let cancelled = false;
    const currentType = accountType;

    const loadPlans = async () => {
      setPlans([]);
      setFreeTrialPlan(null);
      setSelectedPlan(null);
      setPlansLoaded(false);
      setPlansContext(null);
      setPlansError('');

      try {
        if (currentType === 'salon') {
          const { data: trial } = await supabase
            .from('subscriptions')
            .select('id')
            .eq('user_id', userId)
            .eq('is_free_trial', true)
            .maybeSingle();
          setHasUsedFreeTrial(!!trial);
        } else {
          setHasUsedFreeTrial(false);
        }

        const { data, error: fetchError } = await supabase
          .from('subscription_plans')
          .select('*')
          .eq('account_type', currentType)
          .eq('is_active', true)
          .order('price');

        if (fetchError) throw fetchError;

        const filteredPlans = ((data ?? []) as Plan[]).filter((p) => p.account_type === currentType);
        let finalPlans: Plan[] = [];

        if (currentType === 'barber') {
          const paidPlans = filteredPlans.filter((p) => !p.is_free);
          
          // CORRECTION TYPESCRIPT ICI
          for (const cfg of BARBER_PLANS) {
            const dbPlan = paidPlans.find((p) => (cfg.durationMonths >= 12 ? p.duration_days >= 365 : p.duration_days < 365));
            if (dbPlan) {
              finalPlans.push({
                ...dbPlan,
                name: cfg.name,
                price: cfg.price,
                badge: cfg.badge,
                account_type: 'barber',
                durationMonths: cfg.durationMonths,
              });
            }
          }
        } else if (currentType === 'salon') {
          const trialPlan = filteredPlans.find((p) => p.is_free) ?? null;
          setFreeTrialPlan(trialPlan);

          const paid = filteredPlans.filter((p) => !p.is_free && !/barber/i.test(p.name));
          const monthly = paid.find((p) => p.duration_days < 365);
          const annual = paid.find((p) => p.duration_days >= 365);
          
          if (monthly) finalPlans.push(monthly);
          if (annual) finalPlans.push(annual);
        }

        if (!cancelled) {
          setPlans(finalPlans);
          setPlansContext(`${userId}:${currentType}`);
        }
      } catch (e: any) {
        if (!cancelled) setPlansError(e.message);
      } finally {
        if (!cancelled) setPlansLoaded(true);
      }
    };

    loadPlans();
    return () => { cancelled = true; };
  }, [userId, accountType, profileLoaded, profileUserId, editingType]);

  // =====================================================
  // 4. VÉRIFICATION DU PAIEMENT (polling)
  // =====================================================

  useEffect(() => {
    if (step !== 'pending' || !subscriptionId) return;

    let attempts = 0;
    let cancelled = false;

    const checkSubscription = async () => {
      const { data } = await supabase
        .from('subscriptions')
        .select('status')
        .eq('id', subscriptionId)
        .maybeSingle();

      if (cancelled) return;

      if (data?.status === 'active') {
        onSubscribedRef.current();
      } else if (data?.status === 'cancelled') {
        setStep('choose');
        setError('Tentative annulée.');
      }
    };

    checkSubscription();
    const interval = setInterval(() => {
      attempts++;
      if (attempts >= 60) {
        clearInterval(interval);
        setError('Délai dépassé. Vérifiez votre compte.');
        return;
      }
      checkSubscription();
    }, 5000);

    return () => {
      cancelled = true;
      clearInterval(interval);
    };
  }, [step, subscriptionId]);

  // =====================================================
  // 5. ESSAI GRATUIT
  // =====================================================

  const handleFreeTrial = async () => {
    if (isSubmittingRef.current || !selectedPlan) return;
    isSubmittingRef.current = true;
    setError('');
    setLoading(true);

    try {
      const { data: existingTrial } = await supabase
        .from('subscriptions')
        .select('id')
        .eq('user_id', userId)
        .eq('is_free_trial', true)
        .maybeSingle();

      if (existingTrial) throw new Error('Vous avez déjà utilisé votre essai gratuit.');

      const endDate = new Date(Date.now() + selectedPlan.duration_days * 86400000).toISOString();

      const { error: subErr } = await supabase
        .from('subscriptions')
        .insert({
          user_id: userId,
          plan_id: selectedPlan.id,
          status: 'active',
          is_free_trial: true,
          start_date: new Date().toISOString(),
          end_date: endDate,
          expires_at: endDate,
        });

      if (subErr) throw new Error(subErr.message);
      onSubscribedRef.current();
    } catch (e: any) {
      setError(e.message);
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  // =====================================================
  // 6. PAIEMENT UNITECHPAY (SIMPLIFIÉ)
  // =====================================================

  const handlePay = async () => {
    if (isSubmittingRef.current || !selectedPlan || !edgeFunctionUrl) return;

    isSubmittingRef.current = true;
    setError('');
    setLoading(true);

    let redirecting = false;

    try {
      const { data: { session } } = await supabase.auth.getSession();
      if (!session?.access_token) throw new Error('Session expirée. Reconnectez-vous.');

      const response = await fetch(edgeFunctionUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
          apikey: supabaseAnonKey!,
        },
        body: JSON.stringify({ 
          plan_id: selectedPlan.id,
          salon_name: salonName 
        }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || `Erreur serveur (${response.status})`);
      }

      if (data.checkout_url) {
        redirecting = true;
        window.location.assign(data.checkout_url);
      } else {
        throw new Error('Aucune URL de paiement reçue.');
      }
    } catch (e: any) {
      console.error('[UNITECHPAY] Erreur :', e);
      setError(e.message || 'Erreur lors de la redirection.');
      setLoading(false);
      isSubmittingRef.current = false;
    }
  };

  // =====================================================
  // 7. ANNULATION MANUELLE
  // =====================================================

  const handleCancelPending = async () => {
    if (!subscriptionId || loading) return;
    if (!window.confirm('Annuler cette tentative ?')) return;

    setLoading(true);
    try {
      await supabase.from('subscriptions').update({ status: 'cancelled' }).eq('id', subscriptionId);
      await supabase.from('payments').update({ status: 'cancelled' }).eq('subscription_id', subscriptionId);
      setStep('choose');
      setSubscriptionId(null);
      setError('Tentative annulée.');
    } catch (e: any) {
      setError('Impossible d\'annuler.');
    } finally {
      setLoading(false);
    }
  };

  // =====================================================
  // 8. UI & NAVIGATION
  // =====================================================

  const handleLogout = async () => { await supabase.auth.signOut(); };
  const formatCFA = (val: number) => val.toLocaleString('fr-FR') + ' CFA';

  const handleNavigation = (page: NavPage) => {
    if (onNavigateToPage) onNavigateToPage(page);
    else window.location.href = '/';
  };

  const navItems = [
    { id: 'home', label: 'Accueil', Icon: Home, page: 'publicHome' as NavPage },
    { id: 'services', label: 'Services', Icon: Scissors, page: 'home' as NavPage },
    { id: 'bookings', label: 'Réservations', Icon: CalendarCheck, page: 'bookings' as NavPage },
    { id: 'revenue', label: 'Revenus', Icon: TrendingUp, page: 'revenue' as NavPage, salonOnly: true },
    { id: 'expenses', label: 'Dépenses', Icon: DollarSign, page: 'expenses' as NavPage, salonOnly: true },
  ];

  const visibleNavItems = navItems.filter((item) => !(isBarber && item.salonOnly));

  if (!profileLoaded) {
    return <div className="min-h-screen bg-black flex items-center justify-center"><Loader className="animate-spin text-white" /></div>;
  }

  if (!accountType || editingType) {
    return (
      <AccountTypeSelect
        userFullName={userFullName}
        initialType={accountType}
        saving={savingType}
        error={typeError}
        onConfirm={handleChooseType}
        onCancel={accountType ? () => setEditingType(false) : undefined}
        onLogout={handleLogout}
      />
    );
  }

  const expectedPlansContext = `${userId}:${accountType}`;
  const visiblePlans = plansContext === expectedPlansContext && plansLoaded ? plans : [];
  const pendingDisplayAmount = selectedPlan?.price ?? pendingAmount;

  return (
    <div className="min-h-screen bg-black pb-20">
      <div className="max-w-lg mx-auto px-4 py-12">
        {/* Header */}
        <div className="flex items-center justify-between mb-10">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-white rounded-xl flex items-center justify-center">
              <Scissors className="w-5 h-5 text-black" />
            </div>
            <div>
              <h1 className="text-white font-bold uppercase tracking-wider">{salonName}</h1>
              <p className="text-zinc-500 text-xs">{isBarber ? 'Espace Barber' : 'Gestion de salon'}</p>
            </div>
          </div>
          <button onClick={handleLogout} className="text-zinc-500 hover:text-white transition flex items-center gap-1.5 text-sm">
            <LogOut className="w-4 h-4" /> Déconnexion
          </button>
        </div>

        {/* Step : Choisir */}
        {step === 'choose' && (
          <div>
            <h2 className="text-white text-2xl font-bold mb-2">Choisissez votre abonnement</h2>
            <p className="text-zinc-400 text-sm mb-3">
              {isBarber ? `Formule Barber : ${BARBER_PRICE_TEXT}` : 'Accédez à tous les services avec un abonnement actif.'}
            </p>
            <button onClick={() => setEditingType(true)} className="text-zinc-500 hover:text-white transition text-xs underline mb-8">
              Changer de type de compte
            </button>

            {plansError && <div className="bg-red-950 border border-red-700 text-red-300 text-sm rounded-xl px-4 py-3 mb-4">{plansError}</div>}

            {!plansLoaded && <div className="text-zinc-500 text-sm text-center py-8 animate-pulse">Chargement...</div>}

            {accountType === 'salon' && freeTrialPlan && (
              <button
                onClick={() => { if (!hasUsedFreeTrial) setSelectedPlan(freeTrialPlan); }}
                disabled={hasUsedFreeTrial || loading}
                className={`w-full mb-5 rounded-2xl border-2 p-4 text-left transition ${selectedPlan?.is_free ? 'border-white bg-zinc-900' : 'border-zinc-700 bg-zinc-900'} ${hasUsedFreeTrial ? 'opacity-50' : ''}`}
              >
                <div className="flex justify-between items-center">
                  <div>
                    <p className="text-white font-bold">Essai gratuit</p>
                    <p className="text-zinc-400 text-xs mt-1">{freeTrialPlan.duration_days} jours</p>
                  </div>
                  <span className="text-green-400 font-bold text-sm">{hasUsedFreeTrial ? 'DÉJÀ UTILISÉ' : 'GRATUIT'}</span>
                </div>
              </button>
            )}

            <div className="grid gap-4 mb-8">
              {visiblePlans.map((plan) => {
                const isSelected = selectedPlan?.id === plan.id;
                return (
                  <button
                    key={plan.id}
                    onClick={() => setSelectedPlan(plan)}
                    className={`relative w-full bg-zinc-900 border-2 rounded-2xl p-6 text-left transition ${isSelected ? 'border-white' : 'border-zinc-700'}`}
                  >
                    {plan.badge && <span className="absolute top-4 right-4 bg-white text-black text-xs font-bold px-3 py-1 rounded-full uppercase">{plan.badge}</span>}
                    <div className="flex items-center gap-3 mb-1">
                      <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center ${isSelected ? 'border-white bg-white' : 'border-zinc-600'}`}>
                        {isSelected && <Check className="w-3 h-3 text-black" />}
                      </div>
                      <h3 className="text-white text-xl font-bold">{plan.name}</h3>
                    </div>
                    <p className="text-3xl font-bold text-white ml-8">{formatCFA(plan.price)}</p>
                  </button>
                );
              })}
            </div>

            {error && <div className="bg-red-950 border border-red-700 text-red-300 text-sm rounded-xl px-4 py-3 mb-4">{error}</div>}

            <button
              onClick={() => {
                if (!selectedPlan) return;
                if (selectedPlan.is_free) handleFreeTrial();
                else setStep('pay');
              }}
              disabled={!selectedPlan || loading}
              className="w-full bg-white text-black py-4 rounded-xl font-bold text-base hover:bg-zinc-200 transition disabled:opacity-30"
            >
              {loading ? <Loader className="w-4 h-4 animate-spin mx-auto" /> : selectedPlan?.is_free ? 'Commencer l\'essai' : 'Continuer →'}
            </button>
          </div>
        )}

        {/* Step : Payer */}
        {step === 'pay' && selectedPlan && (
          <div>
            <button onClick={() => setStep('choose')} className="text-zinc-400 mb-6 text-sm">← Retour</button>
            <h2 className="text-white text-2xl font-bold mb-2">Paiement sécurisé</h2>
            <p className="text-zinc-400 text-sm mb-8">
              Abonnement <span className="text-white font-bold">{selectedPlan.name}</span> — {formatCFA(selectedPlan.price)}
            </p>

            {error && <div className="bg-red-950 border border-red-700 text-red-300 text-sm rounded-xl px-4 py-3 mb-4">{error}</div>}

            <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-4 mb-6 flex justify-between items-center">
              <span className="text-zinc-400 text-sm">Total</span>
              <span className="text-white text-xl font-bold">{formatCFA(selectedPlan.price)}</span>
            </div>

            <button
              onClick={handlePay}
              disabled={loading}
              className="w-full bg-white text-black py-4 rounded-xl font-bold text-base hover:bg-zinc-200 transition disabled:opacity-50"
            >
              {loading ? <Loader className="w-4 h-4 animate-spin mx-auto" /> : `Payer ${formatCFA(selectedPlan.price)}`}
            </button>
            <p className="text-center text-zinc-600 text-xs mt-4">Paiement sécurisé avec UnitechPay</p>
          </div>
        )}

        {/* Step : En attente */}
        {step === 'pending' && (
          <div className="text-center py-12">
            <div className="w-16 h-16 bg-yellow-500/20 rounded-full flex items-center justify-center mx-auto mb-6">
              <Loader className="w-8 h-8 text-yellow-400 animate-spin" />
            </div>
            <h2 className="text-white text-2xl font-bold mb-3">Paiement en attente</h2>
            <p className="text-zinc-400 text-sm max-w-sm mx-auto">
              Votre abonnement sera activé après confirmation.
            </p>

            {pendingDisplayAmount && (
              <div className="mt-8 bg-zinc-900 border border-zinc-700 rounded-xl px-6 py-4 inline-block">
                <p className="text-zinc-400 text-xs">Montant</p>
                <p className="text-white text-2xl font-bold">{formatCFA(pendingDisplayAmount)}</p>
              </div>
            )}

            {error && <div className="mt-4 p-3 bg-red-950 border border-red-700 text-red-300 text-sm rounded-xl">{error}</div>}

            <button onClick={() => setStep('choose')} className="mt-8 w-full bg-white text-black py-4 rounded-xl font-bold hover:bg-zinc-200 transition">
              Relancer
            </button>
            <button onClick={handleCancelPending} disabled={loading} className="mt-4 w-full border border-red-700 text-red-400 py-4 rounded-xl font-bold hover:bg-red-950 transition disabled:opacity-50">
              Annuler
            </button>
          </div>
        )}
      </div>

      {/* Navigation */}
      <nav className="fixed bottom-0 left-0 right-0 z-40 bg-black border-t border-zinc-800 pb-[env(safe-area-inset-bottom)]">
        <div className="flex items-center justify-around px-2 py-2 max-w-lg mx-auto">
          {visibleNavItems.map(({ id, label, Icon, page }) => (
            <button key={id} onClick={() => handleNavigation(page)} className="flex flex-col items-center gap-1 px-3 py-1 group">
              <div className={`p-1.5 rounded-xl transition-all ${id === 'home' ? 'bg-white' : 'group-hover:bg-white/10'}`}>
                <Icon className={`w-5 h-5 ${id === 'home' ? 'text-black' : 'text-zinc-600'}`} />
              </div>
              <span className={`text-[8px] font-medium ${id === 'home' ? 'text-white' : 'text-zinc-600'}`}>{label}</span>
            </button>
          ))}
        </div>
      </nav>
    </div>
  );
}