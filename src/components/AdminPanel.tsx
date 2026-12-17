// src/components/AdminPanel.tsx
import { useState, useEffect, useRef, useMemo } from 'react';
import {
  Users, Search, X, CheckCircle, XCircle, Eye, Shield,
  UserCheck, UserX, TrendingUp, DollarSign, Activity, RefreshCw,
  Phone, Calendar, Send, Sparkles, Star, Rocket, AlertTriangle,
  CreditCard, Plus, Edit2, Trash2, Image, Video, Save, Globe,
  EyeOff, Upload, FileImage, FileVideo, CalendarCheck, Gift,
  Crown, BarChart3, Download, Filter, PieChart, Wallet
} from 'lucide-react';
import { supabase } from '../lib/supabase';

// ─── Types ────────────────────────────────────────────────────────────────────

interface UserProfile {
  id: string;
  email: string;
  phone: string;
  full_name: string;
  role: 'user' | 'admin';
  is_active: boolean;
  created_at: string;
  salon_name?: string;
}

interface UserStats {
  user_id: string;
  transaction_count: number;
  total_revenue: number;
  expense_count: number;
  total_expenses: number;
  last_transaction_date: string | null;
  completed_bookings_count: number;
  total_booking_revenue: number;
}

interface UserSubscription {
  id: string;
  plan_name: string;
  status: string;
  expires_at: string;
  start_date: string;
  is_free_trial: boolean;
  price?: number;
}

interface Banner {
  id: number;
  type: 'image' | 'video';
  url: string;
  is_active: boolean;
  expiry_date: string;
  created_at: string;
}

interface Referral {
  id: string;
  referrer_user_id: string;
  referred_name: string;
  referred_phone: string;
  status: 'pending' | 'rewarded';
  created_at: string;
  referrer_name?: string;
  referrer_email?: string;
}

interface SalonAnalytics {
  user_id: string;
  salon_name: string;
  email: string;
  phone: string;
  plan_name: string;
  subscription_status: string;
  subscription_price: number;
  subscription_expires_at: string;
  bookings_count: number;
  bookings_revenue: number;
  services_count: number;
  services_revenue: number;
  total_revenue: number;
  subscription_revenue: number;
}

interface AdminPanelProps {
  currentUserId: string;
  isAdmin: boolean;
}

type Period = 'today' | '7d' | '30d' | '90d' | 'year' | 'all';

const PERIOD_LABELS: Record<Period, string> = {
  today: "Aujourd'hui",
  '7d': '7 jours',
  '30d': '30 jours',
  '90d': '90 jours',
  year: 'Cette année',
  all: 'Tout',
};

const PLAN_PRICES: Record<string, number> = { Mensuel: 5000, Annuel: 50000, Gratuit: 0 };

function getPeriodStart(period: Period): Date | null {
  const now = new Date();
  switch (period) {
    case 'today':
      return new Date(now.getFullYear(), now.getMonth(), now.getDate());
    case '7d':
      return new Date(now.getTime() - 7 * 86400000);
    case '30d':
      return new Date(now.getTime() - 30 * 86400000);
    case '90d':
      return new Date(now.getTime() - 90 * 86400000);
    case 'year':
      return new Date(now.getFullYear(), 0, 1);
    case 'all':
    default:
      return null;
  }
}

function toISODate(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function AdminPanel({ currentUserId, isAdmin }: AdminPanelProps) {

  // ── State ──────────────────────────────────────────────────────────────────
  const [tab, setTab] = useState<'users' | 'analytics'>('analytics');

  const [users, setUsers] = useState<UserProfile[]>([]);
  const [userStats, setUserStats] = useState<Record<string, UserStats>>({});
  const [userSubscriptions, setUserSubscriptions] = useState<Record<string, UserSubscription>>({});
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'all' | 'active' | 'inactive' | 'expiring'>('all');
  const [selectedUser, setSelectedUser] = useState<UserProfile | null>(null);
  const [showDetailsModal, setShowDetailsModal] = useState(false);
  const [processingId, setProcessingId] = useState<string | null>(null);
  const [updatingSubscription, setUpdatingSubscription] = useState<string | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'error' } | null>(null);
  const [messageText, setMessageText] = useState('');
  const [showMessageModal, setShowMessageModal] = useState(false);
  const [openWhatsAppMenu, setOpenWhatsAppMenu] = useState<string | null>(null);

  // ── Période Analytics ──
  const [analyticsPeriod, setAnalyticsPeriod] = useState<Period>('30d');

  // Banner
  const [banners, setBanners] = useState<Banner[]>([]);
  const [bannerLoading, setBannerLoading] = useState(false);
  const [editingBanner, setEditingBanner] = useState<Banner | null>(null);
  const [showBannerModal, setShowBannerModal] = useState(false);

  // Referrals
  const [referrals, setReferrals] = useState<Referral[]>([]);
  const [referralsLoading, setReferralsLoading] = useState(false);

  // Upload
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [filePreviewUrl, setFilePreviewUrl] = useState<string>('');
  const [uploadProgress, setUploadProgress] = useState(0);
  const [isUploading, setIsUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [bannerForm, setBannerForm] = useState<{ type: 'image' | 'video'; expiry_days: number }>({
    type: 'image',
    expiry_days: 1,
  });

  const [globalStats, setGlobalStats] = useState({
    totalUsers: 0, totalTransactions: 0, totalRevenue: 0, totalExpenses: 0,
    activeUsers: 0, inactiveUsers: 0, expiredSubscriptions: 0, expiringSoon: 0,
    totalCompletedBookings: 0, totalBookingRevenue: 0, totalReferrals: 0, rewardedReferrals: 0,
    totalServices: 0, totalServicesRevenue: 0,
    mrr: 0, totalSubscriptionRevenue: 0, activePaidSubs: 0, activeSubs: 0,
  });

  // ── Analytics par salon ──
  const [salonAnalytics, setSalonAnalytics] = useState<SalonAnalytics[]>([]);

  const APP_URL = 'https://barber-lunge.vercel.app';
  const APP_NAME = 'LE COUPE';

  // ── Helpers ────────────────────────────────────────────────────────────────

  const showToastMsg = (message: string, type: 'success' | 'error') => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  };

  const getDaysRemaining = (expiresAt: string): number => {
    if (!expiresAt) return 0;
    const end = new Date(expiresAt);
    const today = new Date();
    const diffTime = end.getTime() - today.getTime();
    const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
    return diffDays > 0 ? diffDays : 0;
  };

  const formatExpiryDate = (expiresAt: string): string => {
    if (!expiresAt) return 'N/A';
    return new Date(expiresAt).toLocaleDateString('fr-FR', {
      day: '2-digit', month: 'short', year: 'numeric'
    });
  };

  const formatCFA = (v: number) => v.toLocaleString('fr-FR') + ' CFA';

  // ── Effects ────────────────────────────────────────────────────────────────

  useEffect(() => {
    if (!isAdmin) return;
    loadAllData();
  }, [isAdmin, analyticsPeriod]);

  useEffect(() => {
    const handleClickOutside = () => setOpenWhatsAppMenu(null);
    document.addEventListener('click', handleClickOutside);
    return () => document.removeEventListener('click', handleClickOutside);
  }, []);

  useEffect(() => {
    if (!showBannerModal) {
      if (filePreviewUrl?.startsWith('blob:')) URL.revokeObjectURL(filePreviewUrl);
      setFilePreviewUrl('');
      setSelectedFile(null);
      setUploadProgress(0);
    }
  }, [showBannerModal]);

  // ── File select ────────────────────────────────────────────────────────────

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const isImage = file.type.startsWith('image/');
    const isVideo = file.type.startsWith('video/');
    if (!isImage && !isVideo) { showToastMsg('Format non supporté.', 'error'); return; }
    if (file.size > 50 * 1024 * 1024) { showToastMsg('Fichier trop lourd (max 50 Mo)', 'error'); return; }
    const detectedType: 'image' | 'video' = isImage ? 'image' : 'video';
    setBannerForm(prev => ({ ...prev, type: detectedType }));
    if (filePreviewUrl?.startsWith('blob:')) URL.revokeObjectURL(filePreviewUrl);
    setSelectedFile(file);
    setFilePreviewUrl(URL.createObjectURL(file));
  };

  // ── Data loaders ───────────────────────────────────────────────────────────

  const loadBanners = async () => {
    setBannerLoading(true);
    try {
      const { data, error } = await supabase
        .from('public_banners').select('*').order('created_at', { ascending: false });
      if (error) throw error;
      setBanners(data || []);
    } catch (err) { console.error('Erreur bannières:', err); }
    finally { setBannerLoading(false); }
  };

  const loadReferrals = async () => {
    setReferralsLoading(true);
    try {
      const { data: referralsData, error } = await supabase
        .from('referrals').select('*').order('created_at', { ascending: false });
      if (error) throw error;

      const referralsWithNames: Referral[] = [];
      for (const ref of (referralsData || [])) {
        try {
          const { data: profile } = await supabase
            .from('profiles_v3').select('full_name, email')
            .eq('id', ref.referrer_user_id).maybeSingle();
          referralsWithNames.push({
            id: ref.id,
            referrer_user_id: ref.referrer_user_id,
            referred_name: ref.referred_name || 'Inconnu',
            referred_phone: ref.referred_phone || '',
            status: ref.status || 'pending',
            created_at: ref.created_at,
            referrer_name: profile?.full_name || 'Parrain inconnu',
            referrer_email: profile?.email || '',
          });
        } catch {}
      }
      setReferrals(referralsWithNames);
    } catch (err) {
      console.error('Erreur parrainages:', err);
      setReferrals([]);
    } finally { setReferralsLoading(false); }
  };

  const loadAllData = async () => {
    setLoading(true);
    try {
      // 1. Utilisateurs
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles_v3').select('*').eq('role', 'user')
        .order('created_at', { ascending: false });
      if (profilesError) throw profilesError;

      const usersList = (profiles || []).map(p => ({
        ...p,
        email: p.email || `${p.id.slice(0, 8)}...`,
        phone: p.phone || '',
      }));
      setUsers(usersList);

      const userIds = usersList.map(u => u.id);
      if (userIds.length === 0) { setLoading(false); return; }

      // 2. Abonnements
      const { data: subscriptions } = await supabase
        .from('subscriptions')
        .select('id, user_id, plan_id, status, expires_at, start_date, is_free_trial')
        .in('user_id', userIds)
        .order('created_at', { ascending: false });

      // 3. Plans
      const { data: plans } = await supabase
        .from('subscription_plans').select('id, name, price, duration_days');
      const planMap = new Map();
      plans?.forEach(p => planMap.set(p.id, p));

      // 4. Map abonnements
      const subsMap: Record<string, UserSubscription> = {};
      let expiredCount = 0;
      let expiringCount = 0;
      let activePaidSubs = 0;
      let activeSubs = 0;
      let mrr = 0;
      let totalSubscriptionRevenue = 0;

      const today = new Date();
      const alertWindow = new Date();
      alertWindow.setDate(today.getDate() + 7);

      userIds.forEach(userId => {
        const userSubs = subscriptions?.filter(s => s.user_id === userId) || [];
        const latestSub = userSubs.length > 0 ? userSubs[0] : null;

        if (latestSub) {
          const plan = latestSub.plan_id ? planMap.get(latestSub.plan_id) : null;
          const price = Number(plan?.price) || 0;

          if (latestSub.expires_at) {
            const end = new Date(latestSub.expires_at);
            if (!isNaN(end.getTime())) {
              if (end < today) expiredCount++;
              else if (end <= alertWindow) expiringCount++;
            }
          }

          if (latestSub.status === 'active') {
            activeSubs++;
            if (price > 0) {
              activePaidSubs++;
              // MRR = prix mensualisé
              if ((plan?.name || '').toLowerCase().includes('annuel')) {
                mrr += price / 12;
              } else {
                mrr += price;
              }
            }
          }

          subsMap[userId] = {
            id: latestSub.id || '',
            plan_name: plan?.name || 'Gratuit',
            status: latestSub.status || 'inactive',
            expires_at: latestSub.expires_at || '',
            start_date: latestSub.start_date || '',
            is_free_trial: latestSub.is_free_trial || false,
            price,
          };
        } else {
          subsMap[userId] = {
            id: '', plan_name: 'Aucun', status: 'none',
            expires_at: '', start_date: '', is_free_trial: false, price: 0,
          };
        }
      });

      setUserSubscriptions(subsMap);

      // 5. Stats par utilisateur + période
      const periodStart = getPeriodStart(analyticsPeriod);
      const periodStartISO = periodStart ? toISODate(periodStart) : null;

      const statsMap: Record<string, UserStats> = {};
      const analyticsMap: Record<string, SalonAnalytics> = {};
      let totalCompletedBookings = 0;
      let totalBookingRevenue = 0;
      let totalServices = 0;
      let totalServicesRevenue = 0;

      try {
        const { data: allTransactions } = await supabase
          .from('transactions')
          .select('user_id, amount, transaction_date_sec')
          .in('user_id', userIds);

        const { data: allExpenses } = await supabase
          .from('expenses').select('user_id, amount').in('user_id', userIds);

        // Réservations terminées
        let bookingsQuery = supabase
          .from('bookings')
          .select('salon_user_id, net_amount, service_price, booking_date, status')
          .in('salon_user_id', userIds)
          .eq('status', 'done');

        if (periodStartISO) bookingsQuery = bookingsQuery.gte('booking_date', periodStartISO);
        const { data: allBookings } = await bookingsQuery;

        // Services réalisés (via transactions ou table services si disponible)
        // On utilise les transactions de type 'service' si le champ existe, sinon tout le CA hors réservations
        let servicesQuery = supabase
          .from('transactions')
          .select('user_id, amount, transaction_date_sec')
          .in('user_id', userIds);
        if (periodStartISO) {
          servicesQuery = servicesQuery.gte('transaction_date_sec', periodStartISO);
        }
        const { data: serviceTx } = await servicesQuery;

        const bookingCounts: Record<string, number> = {};
        const bookingRevenues: Record<string, number> = {};
        allBookings?.forEach(b => {
          bookingCounts[b.salon_user_id] = (bookingCounts[b.salon_user_id] || 0) + 1;
          const amount = b.net_amount || b.service_price || 0;
          bookingRevenues[b.salon_user_id] = (bookingRevenues[b.salon_user_id] || 0) + amount;
        });

        const serviceCounts: Record<string, number> = {};
        const serviceRevenues: Record<string, number> = {};
        serviceTx?.forEach(t => {
          serviceCounts[t.user_id] = (serviceCounts[t.user_id] || 0) + 1;
          serviceRevenues[t.user_id] = (serviceRevenues[t.user_id] || 0) + (Number(t.amount) || 0);
        });

        userIds.forEach(userId => {
          const userTransactions = allTransactions?.filter(t => t.user_id === userId) || [];
          const userExpenses = allExpenses?.filter(e => e.user_id === userId) || [];

          const transactionCount = userTransactions.length;
          const totalRevenue = userTransactions.reduce((s, t) => s + (Number(t.amount) || 0), 0);
          const expenseCount = userExpenses.length;
          const totalExpenses = userExpenses.reduce((s, e) => s + (Number(e.amount) || 0), 0);

          const completedBookingsCount = bookingCounts[userId] || 0;
          const bookingRevenue = bookingRevenues[userId] || 0;
          const servicesCount = serviceCounts[userId] || 0;
          const servicesRevenue = serviceRevenues[userId] || 0;

          totalCompletedBookings += completedBookingsCount;
          totalBookingRevenue += bookingRevenue;
          totalServices += servicesCount;
          totalServicesRevenue += servicesRevenue;

          statsMap[userId] = {
            user_id: userId,
            transaction_count: transactionCount,
            total_revenue: totalRevenue,
            expense_count: expenseCount,
            total_expenses: totalExpenses,
            last_transaction_date: userTransactions.length > 0
              ? userTransactions[0]?.transaction_date_sec
              : null,
            completed_bookings_count: completedBookingsCount,
            total_booking_revenue: bookingRevenue,
          };

          const u = usersList.find(x => x.id === userId);
          const sub = subsMap[userId];
          analyticsMap[userId] = {
            user_id: userId,
            salon_name: u?.salon_name || u?.full_name || 'Sans nom',
            email: u?.email || '',
            phone: u?.phone || '',
            plan_name: sub?.plan_name || 'Aucun',
            subscription_status: sub?.status || 'none',
            subscription_price: sub?.price || 0,
            subscription_expires_at: sub?.expires_at || '',
            bookings_count: completedBookingsCount,
            bookings_revenue: bookingRevenue,
            services_count: servicesCount,
            services_revenue: servicesRevenue,
            total_revenue: bookingRevenue + servicesRevenue,
            subscription_revenue: sub?.status === 'active' ? (sub?.price || 0) : 0,
          };
        });

        // Revenus d'abonnement dans la période (approx. via subscriptions.start_date)
        let subRevenueInPeriod = 0;
        subscriptions?.forEach(s => {
          if (s.status === 'active' && s.start_date) {
            if (!periodStartISO || s.start_date >= periodStartISO) {
              const plan = s.plan_id ? planMap.get(s.plan_id) : null;
              subRevenueInPeriod += Number(plan?.price) || 0;
            }
          }
        });
        totalSubscriptionRevenue = subRevenueInPeriod;
      } catch (err) {
        console.error('Erreur statistiques:', err);
      }

      setUserStats(statsMap);
      setSalonAnalytics(Object.values(analyticsMap));

      // 6. Stats globales
      const activeUsers = usersList.filter(u => u.is_active).length;
      const inactiveUsers = usersList.filter(u => !u.is_active).length;
      let totalTransactions = 0, totalRevenue = 0, totalExpenses = 0;
      Object.values(statsMap).forEach(s => {
        totalTransactions += s.transaction_count;
        totalRevenue += s.total_revenue;
        totalExpenses += s.total_expenses;
      });

      const { count: referralCount } = await supabase
        .from('referrals').select('*', { count: 'exact', head: true });
      const { count: rewardedCount } = await supabase
        .from('referrals').select('*', { count: 'exact', head: true }).eq('status', 'rewarded');

      setGlobalStats({
        totalUsers: usersList.length,
        totalTransactions,
        totalRevenue,
        totalExpenses,
        activeUsers,
        inactiveUsers,
        expiredSubscriptions: expiredCount,
        expiringSoon: expiringCount,
        totalCompletedBookings,
        totalBookingRevenue,
        totalReferrals: referralCount || 0,
        rewardedReferrals: rewardedCount || 0,
        totalServices,
        totalServicesRevenue,
        mrr,
        totalSubscriptionRevenue,
        activePaidSubs,
        activeSubs,
      });

      await loadBanners();
      await loadReferrals();
    } catch (err) {
      console.error('Erreur chargement:', err);
      showToastMsg('Erreur lors du chargement des données', 'error');
    } finally {
      setLoading(false);
    }
  };

  // ── Export CSV ─────────────────────────────────────────────────────────────

  const exportAnalyticsCSV = () => {
    const headers = [
      'Salon', 'Email', 'Téléphone', 'Plan', 'Statut abo', 'Prix abo',
      'Expiration', 'Réservations', 'CA Réservations', 'Services', 'CA Services',
      'CA Total', 'Revenu Abonnement',
    ];
    const rows = salonAnalytics.map(s => [
      s.salon_name, s.email, s.phone, s.plan_name, s.subscription_status,
      s.subscription_price, s.subscription_expires_at,
      s.bookings_count, s.bookings_revenue, s.services_count, s.services_revenue,
      s.total_revenue, s.subscription_revenue,
    ]);
    const csv = [headers, ...rows].map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n');
    const blob = new Blob(['\ufeff' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analytics-${analyticsPeriod}-${Date.now()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToastMsg('Export CSV généré', 'success');
  };

  // ── Gestion ────────────────────────────────────────────────────────────────

  const toggleSubscriptionStatus = async (userId: string, currentStatus: string) => {
    const newStatus = currentStatus === 'active' ? 'inactive' : 'active';
    const action = newStatus === 'active' ? 'activer' : 'désactiver';
    if (!confirm(`Voulez-vous vraiment ${action} l'abonnement de cet utilisateur ?`)) return;

    setUpdatingSubscription(userId);
    try {
      const { data: subData } = await supabase
        .from('subscriptions').select('id, status')
        .eq('user_id', userId).order('created_at', { ascending: false })
        .limit(1).maybeSingle();

      if (!subData) {
        const { data: planData } = await supabase
          .from('subscription_plans').select('id').eq('name', 'Gratuit')
          .limit(1).maybeSingle();
        const planId = planData?.id || 1;
        await supabase.from('subscriptions').insert({
          user_id: userId, plan_id: planId, status: newStatus,
          start_date: new Date().toISOString(),
          expires_at: new Date(Date.now() + 30 * 86400000).toISOString(),
          is_free_trial: false,
          created_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        });
      } else {
        await supabase.from('subscriptions')
          .update({ status: newStatus, updated_at: new Date().toISOString() })
          .eq('id', subData.id);
      }
      showToastMsg(`Abonnement ${action}`, 'success');
      await loadAllData();
    } catch (err) {
      console.error(err);
      showToastMsg('Erreur modification abonnement', 'error');
    } finally { setUpdatingSubscription(null); }
  };

  const toggleUserStatus = async (userId: string, currentStatus: boolean) => {
    if (!confirm(`Voulez-vous vraiment ${currentStatus ? 'désactiver' : 'activer'} ce compte ?`)) return;
    setProcessingId(userId);
    try {
      const { error } = await supabase
        .from('profiles_v3').update({ is_active: !currentStatus })
        .eq('id', userId).eq('role', 'user');
      if (error) throw error;
      setUsers(prev => prev.map(u => u.id === userId ? { ...u, is_active: !currentStatus } : u));
      showToastMsg(`Compte ${!currentStatus ? 'activé' : 'désactivé'}`, 'success');
      loadAllData();
    } catch (err) {
      console.error(err);
      showToastMsg('Erreur statut', 'error');
    } finally { setProcessingId(null); }
  };

  const saveBanner = async () => {
    if (!selectedFile && !editingBanner) { showToastMsg('Veuillez sélectionner un fichier', 'error'); return; }
    setBannerLoading(true); setIsUploading(true); setUploadProgress(10);
    try {
      let finalUrl = editingBanner?.url || '';
      if (selectedFile) {
        setUploadProgress(30);
        const fileExt = selectedFile.name.split('.').pop();
        const fileName = `banners/${Date.now()}_${Math.random().toString(36).slice(2)}.${fileExt}`;
        const { error: uploadError } = await supabase.storage.from('public-media').upload(fileName, selectedFile);
        if (uploadError) throw uploadError;
        setUploadProgress(80);
        const { data: urlData } = supabase.storage.from('public-media').getPublicUrl(fileName);
        finalUrl = urlData.publicUrl;
      }
      setUploadProgress(90);
      const expiryDate = new Date();
      expiryDate.setDate(expiryDate.getDate() + bannerForm.expiry_days);

      if (editingBanner) {
        await supabase.from('public_banners')
          .update({ type: bannerForm.type, url: finalUrl, expiry_date: expiryDate.toISOString() })
          .eq('id', editingBanner.id);
        showToastMsg('Bannière mise à jour', 'success');
      } else {
        await supabase.from('public_banners').insert({
          type: bannerForm.type, url: finalUrl,
          expiry_date: expiryDate.toISOString(), is_active: true, created_by: currentUserId,
        });
        showToastMsg('Bannière publiée', 'success');
      }
      setUploadProgress(100);
      await loadBanners();
      setShowBannerModal(false); setEditingBanner(null);
      setSelectedFile(null); setFilePreviewUrl('');
      setBannerForm({ type: 'image', expiry_days: 1 });
    } catch (err: any) {
      console.error(err);
      showToastMsg(err?.message || 'Erreur sauvegarde', 'error');
    } finally { setBannerLoading(false); setIsUploading(false); setUploadProgress(0); }
  };

  const toggleBannerStatus = async (bannerId: number, currentStatus: boolean) => {
    setBannerLoading(true);
    try {
      if (!currentStatus) await supabase.from('public_banners').update({ is_active: false }).neq('id', bannerId);
      await supabase.from('public_banners').update({ is_active: !currentStatus }).eq('id', bannerId);
      showToastMsg(`Bannière ${!currentStatus ? 'activée' : 'désactivée'}`, 'success');
      await loadBanners();
    } catch (err) { console.error(err); showToastMsg('Erreur statut bannière', 'error'); }
    finally { setBannerLoading(false); }
  };

  const deleteBanner = async (bannerId: number) => {
    if (!confirm('Supprimer cette bannière ?')) return;
    setBannerLoading(true);
    try {
      await supabase.from('public_banners').delete().eq('id', bannerId);
      showToastMsg('Bannière supprimée', 'success');
      await loadBanners();
    } catch (err) { console.error(err); showToastMsg('Erreur suppression', 'error'); }
    finally { setBannerLoading(false); }
  };

  const updateReferralStatus = async (referralId: string, newStatus: 'pending' | 'rewarded') => {
    try {
      await supabase.from('referrals').update({
        status: newStatus,
        rewarded_at: newStatus === 'rewarded' ? new Date().toISOString() : null,
      }).eq('id', referralId);
      showToastMsg(`Parrainage ${newStatus === 'rewarded' ? 'récompensé' : 'en attente'}`, 'success');
      loadReferrals(); loadAllData();
    } catch (err) { console.error(err); showToastMsg('Erreur parrainage', 'error'); }
  };

  const refreshData = async () => {
    await loadAllData();
    showToastMsg('Données actualisées', 'success');
  };

  // ── WhatsApp ───────────────────────────────────────────────────────────────

  const formatPhoneForWhatsApp = (phone: string): string => {
    let cleaned = phone.replace(/\s/g, '').replace(/^\+?221/, '');
    if (!['77','78','76','70','75'].some(p => cleaned.startsWith(p))) cleaned = '77' + cleaned;
    return `221${cleaned}`;
  };

  const sendWhatsAppMessage = (
    phone: string, userName: string, sub: UserSubscription, stats?: UserStats,
    type: 'marketing' | 'reminder' | 'payment_reminder' | 'early_reminder' | 'referral_invite' | 'booking_promo' | 'reactivation' | 'annual_upsell' | 'congratulations' = 'marketing'
  ) => {
    if (!phone) { showToastMsg('Pas de numéro', 'error'); return; }
    const num = formatPhoneForWhatsApp(phone);
    const messages: Record<string, string> = {
      marketing: `*${APP_NAME}* - La gestion de salon réinventée 💈`,
      reminder: `*${APP_NAME}* - 📊 Votre activité en chiffres`,
      payment_reminder: `*${APP_NAME}* - ⚠️ Action requise`,
      early_reminder: `*${APP_NAME}* - ⏰ Expire bientôt`,
      referral_invite: `*${APP_NAME}* - 🎁 Gagnez 1 000 FCFA`,
      booking_promo: `*${APP_NAME}* - 📅 Activez vos réservations`,
      reactivation: `*${APP_NAME}* - On pense à vous 💈`,
      annual_upsell: `*${APP_NAME}* - 💡 Économisez cette année`,
      congratulations: `*${APP_NAME}* - 🏆 Bravo !`,
    };
    window.open(`https://wa.me/${num}?text=${encodeURIComponent(messages[type] || messages.marketing)}`, '_blank');
    showToastMsg(`WhatsApp ouvert pour ${userName}`, 'success');
    setOpenWhatsAppMenu(null);
  };

  const sendCustomMessage = (phone: string, message: string) => {
    if (!phone) { showToastMsg('Pas de numéro', 'error'); return; }
    window.open(`https://wa.me/${formatPhoneForWhatsApp(phone)}?text=${encodeURIComponent(message)}`, '_blank');
    showToastMsg('WhatsApp ouvert', 'success');
    setShowMessageModal(false);
    setOpenWhatsAppMenu(null);
  };

  // ── Filtres ────────────────────────────────────────────────────────────────

  const filteredUsers = useMemo(() => users.filter(user => {
    const matchesSearch = searchTerm === '' ||
      user.full_name?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.email?.toLowerCase().includes(searchTerm.toLowerCase()) ||
      user.phone?.toLowerCase().includes(searchTerm.toLowerCase());
    const sub = userSubscriptions[user.id];
    const isExpiring = sub?.expires_at &&
      new Date(sub.expires_at) <= new Date(Date.now() + 7 * 86400000) &&
      new Date(sub.expires_at) > new Date();
    const matchesStatus =
      filterStatus === 'all' ||
      (filterStatus === 'active' && user.is_active) ||
      (filterStatus === 'inactive' && !user.is_active) ||
      (filterStatus === 'expiring' && isExpiring);
    return matchesSearch && matchesStatus;
  }), [users, searchTerm, filterStatus, userSubscriptions]);

  const whatsappMenuItems = [
    { type: 'payment_reminder' as const, icon: <CreditCard className="w-3 h-3 text-red-400" />, label: '⚠️ Rappel paiement urgent' },
    { type: 'early_reminder' as const, icon: <AlertTriangle className="w-3 h-3 text-orange-400" />, label: '⏰ Expire dans 7 jours' },
    { type: 'booking_promo' as const, icon: <CalendarCheck className="w-3 h-3 text-sky-400" />, label: '📅 Promo réservations' },
    { type: 'referral_invite' as const, icon: <Gift className="w-3 h-3 text-amber-400" />, label: '🎁 Parrainage 1 000 FCFA' },
    { type: 'annual_upsell' as const, icon: <TrendingUp className="w-3 h-3 text-green-400" />, label: '💡 Passer au plan Annuel' },
    { type: 'congratulations' as const, icon: <Star className="w-3 h-3 text-yellow-400" />, label: '🏆 Félicitations' },
    { type: 'reactivation' as const, icon: <RefreshCw className="w-3 h-3 text-purple-400" />, label: '💬 Réactivation' },
    { type: 'marketing' as const, icon: <Sparkles className="w-3 h-3 text-yellow-400" />, label: '✨ Marketing' },
    { type: 'reminder' as const, icon: <Rocket className="w-3 h-3 text-blue-400" />, label: '📊 Relance stats' },
  ];

  if (!isAdmin) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-center">
          <Shield className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-white text-xl font-bold mb-2">Accès refusé</h2>
          <p className="text-zinc-400">Vous n'avez pas les droits d'administrateur</p>
        </div>
      </div>
    );
  }

  // ── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="space-y-6 px-4 sm:px-0">

      {toast && (
        <div className={`fixed top-4 right-4 z-50 px-4 py-3 rounded-xl shadow-lg text-white text-sm ${toast.type === 'success' ? 'bg-green-600' : 'bg-red-600'}`}>
          {toast.message}
        </div>
      )}

      {/* En-tête */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
        <div>
          <h2 className="text-white text-2xl sm:text-3xl font-bold flex items-center gap-3">
            <Shield className="w-8 h-8 text-green-500" /> Administration
          </h2>
          <p className="text-zinc-500 text-sm mt-1">Vue globale de l'application</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={refreshData} className="flex items-center gap-2 px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-white rounded-xl transition">
            <RefreshCw className="w-4 h-4" /> Rafraîchir
          </button>
        </div>
      </div>

      {/* Onglets */}
      <div className="flex gap-2 border-b border-zinc-800">
        <button onClick={() => setTab('analytics')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold border-b-2 transition ${
            tab === 'analytics' ? 'border-white text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
          }`}>
          <BarChart3 className="w-4 h-4" /> Analytics & Revenus
        </button>
        <button onClick={() => setTab('users')}
          className={`flex items-center gap-2 px-4 py-2 text-sm font-semibold border-b-2 transition ${
            tab === 'users' ? 'border-white text-white' : 'border-transparent text-zinc-500 hover:text-zinc-300'
          }`}>
          <Users className="w-4 h-4" /> Utilisateurs & Gestion
        </button>
      </div>

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* ONGLET ANALYTICS */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {tab === 'analytics' && (
        <>
          {/* Barre période + export */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 flex-wrap">
              <Filter className="w-4 h-4 text-zinc-400" />
              {(['today', '7d', '30d', '90d', 'year', 'all'] as Period[]).map(p => (
                <button key={p} onClick={() => setAnalyticsPeriod(p)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition ${
                    analyticsPeriod === p ? 'bg-white text-black' : 'bg-zinc-800 text-zinc-400 hover:text-white'
                  }`}>
                  {PERIOD_LABELS[p]}
                </button>
              ))}
            </div>
            <button onClick={exportAnalyticsCSV}
              className="flex items-center gap-2 px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-sm font-semibold">
              <Download className="w-4 h-4" /> Export CSV
            </button>
          </div>

          {/* KPIs principaux */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-gradient-to-br from-emerald-900/40 to-emerald-800/20 border border-emerald-500/40 rounded-xl p-4">
              <div className="flex items-center gap-2 text-emerald-400 mb-2">
                <Wallet className="w-4 h-4" /> <span className="text-xs">MRR (récurrent mensuel)</span>
              </div>
              <p className="text-white text-2xl font-bold">{formatCFA(Math.round(globalStats.mrr))}</p>
              <p className="text-emerald-500 text-[10px] mt-1">{globalStats.activePaidSubs} abonnements payants actifs</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-4">
              <div className="flex items-center gap-2 text-blue-400 mb-2">
                <CreditCard className="w-4 h-4" /> <span className="text-xs">Revenus abonnements ({PERIOD_LABELS[analyticsPeriod]})</span>
              </div>
              <p className="text-white text-2xl font-bold">{formatCFA(globalStats.totalSubscriptionRevenue)}</p>
              <p className="text-zinc-500 text-[10px] mt-1">{globalStats.activeSubs} abonnements actifs</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-4">
              <div className="flex items-center gap-2 text-amber-400 mb-2">
                <CalendarCheck className="w-4 h-4" /> <span className="text-xs">CA Réservations ({PERIOD_LABELS[analyticsPeriod]})</span>
              </div>
              <p className="text-white text-2xl font-bold">{formatCFA(globalStats.totalBookingRevenue)}</p>
              <p className="text-zinc-500 text-[10px] mt-1">{globalStats.totalCompletedBookings} réservations terminées</p>
            </div>

            <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-4">
              <div className="flex items-center gap-2 text-purple-400 mb-2">
                <Activity className="w-4 h-4" /> <span className="text-xs">CA Services ({PERIOD_LABELS[analyticsPeriod]})</span>
              </div>
              <p className="text-white text-2xl font-bold">{formatCFA(globalStats.totalServicesRevenue)}</p>
              <p className="text-zinc-500 text-[10px] mt-1">{globalStats.totalServices} services réalisés</p>
            </div>
          </div>

          {/* KPIs secondaires */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-4">
              <div className="flex items-center gap-2 text-zinc-400 mb-1"><Users className="w-4 h-4" /><span className="text-xs">Utilisateurs</span></div>
              <p className="text-white font-bold text-xl">{globalStats.totalUsers}</p>
              <p className="text-green-400 text-[10px]">{globalStats.activeUsers} actifs · {globalStats.inactiveUsers} inactifs</p>
            </div>
            <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-4">
              <div className="flex items-center gap-2 text-orange-400 mb-1"><AlertTriangle className="w-4 h-4" /><span className="text-xs">Expire bientôt</span></div>
              <p className="text-white font-bold text-xl">{globalStats.expiringSoon}</p>
              <p className="text-red-400 text-[10px]">{globalStats.expiredSubscriptions} expirés</p>
            </div>
            <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-4">
              <div className="flex items-center gap-2 text-amber-400 mb-1"><Gift className="w-4 h-4" /><span className="text-xs">Parrainages</span></div>
              <p className="text-white font-bold text-xl">{globalStats.totalReferrals}</p>
              <p className="text-amber-500 text-[10px]">{globalStats.rewardedReferrals} récompensés</p>
            </div>
            <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-4">
              <div className="flex items-center gap-2 text-emerald-400 mb-1"><DollarSign className="w-4 h-4" /><span className="text-xs">CA Total ({PERIOD_LABELS[analyticsPeriod]})</span></div>
              <p className="text-white font-bold text-xl">{formatCFA(globalStats.totalRevenue)}</p>
              <p className="text-zinc-500 text-[10px]">{globalStats.totalTransactions} transactions</p>
            </div>
          </div>

          {/* Tableau analytique par salon */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-zinc-800 flex items-center justify-between flex-wrap gap-2">
              <div>
                <h3 className="text-white font-bold flex items-center gap-2">
                  <PieChart className="w-5 h-5 text-emerald-400" /> Performance par salon
                </h3>
                <p className="text-zinc-500 text-xs mt-1">Période : {PERIOD_LABELS[analyticsPeriod]}</p>
              </div>
              <span className="text-zinc-400 text-xs">{salonAnalytics.length} salons</span>
            </div>

            {loading ? (
              <div className="text-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white mx-auto" /></div>
            ) : salonAnalytics.length === 0 ? (
              <div className="text-center py-12 text-zinc-500 text-sm">Aucune donnée pour cette période</div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-zinc-800/50">
                    <tr className="text-zinc-400 text-xs uppercase">
                      <th className="px-4 py-3 text-left">Salon</th>
                      <th className="px-4 py-3 text-center">Plan</th>
                      <th className="px-4 py-3 text-center">Réservations</th>
                      <th className="px-4 py-3 text-right">CA Réservations</th>
                      <th className="px-4 py-3 text-center">Services</th>
                      <th className="px-4 py-3 text-right">CA Services</th>
                      <th className="px-4 py-3 text-right">CA Total</th>
                      <th className="px-4 py-3 text-right">Revenu Abo</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800">
                    {salonAnalytics
                      .sort((a, b) => b.total_revenue - a.total_revenue)
                      .map(s => (
                        <tr key={s.user_id} className="hover:bg-zinc-800/30 transition">
                          <td className="px-4 py-3">
                            <p className="text-white font-medium">{s.salon_name}</p>
                            <p className="text-zinc-500 text-xs">{s.email}</p>
                          </td>
                          <td className="px-4 py-3 text-center">
                            <span className={`px-2 py-0.5 rounded-lg text-xs font-medium ${
                              s.subscription_status === 'active'
                                ? 'bg-green-500/20 text-green-400'
                                : s.subscription_status === 'inactive'
                                  ? 'bg-red-500/20 text-red-400'
                                  : 'bg-zinc-600/20 text-zinc-400'
                            }`}>
                              {s.plan_name}
                            </span>
                          </td>
                          <td className="px-4 py-3 text-center text-white font-semibold">{s.bookings_count}</td>
                          <td className="px-4 py-3 text-right text-emerald-400 font-semibold">{formatCFA(s.bookings_revenue)}</td>
                          <td className="px-4 py-3 text-center text-white font-semibold">{s.services_count}</td>
                          <td className="px-4 py-3 text-right text-purple-400 font-semibold">{formatCFA(s.services_revenue)}</td>
                          <td className="px-4 py-3 text-right text-white font-bold">{formatCFA(s.total_revenue)}</td>
                          <td className="px-4 py-3 text-right text-blue-400 font-semibold">{formatCFA(s.subscription_revenue)}</td>
                        </tr>
                      ))}
                  </tbody>
                  <tfoot className="bg-zinc-800/50 border-t-2 border-zinc-700">
                    <tr className="text-white font-bold">
                      <td className="px-4 py-3">TOTAL</td>
                      <td className="px-4 py-3"></td>
                      <td className="px-4 py-3 text-center">{globalStats.totalCompletedBookings}</td>
                      <td className="px-4 py-3 text-right text-emerald-400">{formatCFA(globalStats.totalBookingRevenue)}</td>
                      <td className="px-4 py-3 text-center">{globalStats.totalServices}</td>
                      <td className="px-4 py-3 text-right text-purple-400">{formatCFA(globalStats.totalServicesRevenue)}</td>
                      <td className="px-4 py-3 text-right">{formatCFA(globalStats.totalBookingRevenue + globalStats.totalServicesRevenue)}</td>
                      <td className="px-4 py-3 text-right text-blue-400">{formatCFA(globalStats.totalSubscriptionRevenue)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {/* ONGLET UTILISATEURS */}
      {/* ═══════════════════════════════════════════════════════════════════════ */}
      {tab === 'users' && (
        <>
          {/* Bannières */}
          <div className="bg-zinc-900 border border-zinc-700 rounded-xl p-6">
            <div className="flex justify-between items-center mb-4">
              <div>
                <h3 className="text-white font-bold text-lg flex items-center gap-2">
                  <Globe className="w-5 h-5 text-green-400" /> Bannière publicitaire
                </h3>
                <p className="text-zinc-500 text-xs mt-1">La bannière active s'affiche sur la page d'accueil</p>
              </div>
              <button
                onClick={() => { setEditingBanner(null); setSelectedFile(null); setFilePreviewUrl(''); setBannerForm({ type: 'image', expiry_days: 1 }); setShowBannerModal(true); }}
                className="px-4 py-2 bg-green-600 hover:bg-green-700 text-white rounded-xl text-sm font-medium transition flex items-center gap-2">
                <Plus className="w-4 h-4" /> Nouvelle bannière
              </button>
            </div>

            {bannerLoading ? (
              <div className="text-center py-8"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-white mx-auto" /></div>
            ) : banners.length === 0 ? (
              <div className="text-center py-8 border border-dashed border-zinc-700 rounded-xl">
                <Image className="w-12 h-12 text-zinc-600 mx-auto mb-2" />
                <p className="text-zinc-500 text-sm">Aucune bannière</p>
              </div>
            ) : (
              <div className="space-y-3">
                {banners.map((banner) => {
                  const isExpired = new Date(banner.expiry_date) < new Date();
                  return (
                    <div key={banner.id} className={`border rounded-xl p-4 transition ${banner.is_active && !isExpired ? 'border-green-500 bg-green-950/20' : isExpired ? 'border-red-500 bg-red-950/20' : 'border-zinc-700'}`}>
                      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                        <div className="flex-1">
                          <div className="flex items-center gap-2 mb-2">
                            {banner.type === 'image' ? <Image className="w-4 h-4 text-blue-400" /> : <Video className="w-4 h-4 text-red-400" />}
                            <span className="text-white text-sm font-medium">{banner.type === 'image' ? 'Image' : 'Vidéo'}</span>
                            {banner.is_active && !isExpired && <span className="px-2 py-0.5 bg-green-500/20 text-green-400 text-xs rounded-full">Active</span>}
                            {isExpired && <span className="px-2 py-0.5 bg-red-500/20 text-red-400 text-xs rounded-full">Expirée</span>}
                          </div>
                          <div className="mt-2 mb-2 max-w-[200px] rounded-lg overflow-hidden bg-zinc-800">
                            {banner.type === 'image'
                              ? <img src={banner.url} alt="Aperçu" className="w-full h-20 object-cover" />
                              : <video src={banner.url} className="w-full h-20 object-cover" muted />}
                          </div>
                          <p className="text-zinc-600 text-xs">Expire le : {new Date(banner.expiry_date).toLocaleDateString('fr-FR')}</p>
                        </div>
                        <div className="flex gap-2">
                          <button onClick={() => toggleBannerStatus(banner.id, banner.is_active)} disabled={isExpired}
                            className={`p-2 rounded-lg transition ${banner.is_active ? 'bg-red-500/20 text-red-400 hover:bg-red-500/30' : 'bg-green-500/20 text-green-400 hover:bg-green-500/30'} ${isExpired ? 'opacity-50 cursor-not-allowed' : ''}`}>
                            {banner.is_active ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                          </button>
                          <button onClick={() => {
                            setEditingBanner(banner); setSelectedFile(null); setFilePreviewUrl('');
                            const daysDiff = Math.ceil((new Date(banner.expiry_date).getTime() - Date.now()) / 86400000);
                            setBannerForm({ type: banner.type, expiry_days: daysDiff > 0 ? daysDiff : 1 });
                            setShowBannerModal(true);
                          }} className="p-2 rounded-lg bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 transition">
                            <Edit2 className="w-4 h-4" />
                          </button>
                          <button onClick={() => deleteBanner(banner.id)} className="p-2 rounded-lg bg-red-500/20 text-red-400 hover:bg-red-500/30 transition">
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Filtres utilisateurs */}
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="flex-1 relative">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-500" />
              <input type="text" placeholder="Rechercher..." value={searchTerm} onChange={e => setSearchTerm(e.target.value)}
                className="w-full pl-9 pr-4 py-2 bg-zinc-800 border border-zinc-700 rounded-xl text-white focus:outline-none focus:border-white transition" />
            </div>
            <select value={filterStatus} onChange={e => setFilterStatus(e.target.value as any)}
              className="px-4 py-2 bg-zinc-800 border border-zinc-700 rounded-xl text-white focus:outline-none focus:border-white transition">
              <option value="all">Tous les statuts</option>
              <option value="active">Actifs</option>
              <option value="inactive">Inactifs</option>
              <option value="expiring">Expire bientôt</option>
            </select>
          </div>

          {/* Tableau utilisateurs */}
          {loading ? (
            <div className="text-center py-12"><div className="animate-spin rounded-full h-8 w-8 border-b-2 border-white mx-auto" /></div>
          ) : filteredUsers.length === 0 ? (
            <div className="text-center py-12"><Users className="w-12 h-12 text-zinc-600 mx-auto mb-3" /><p className="text-zinc-500">Aucun utilisateur</p></div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left">
                <thead className="border-b border-zinc-800">
                  <tr className="text-zinc-500 text-sm">
                    <th className="pb-3">Utilisateur</th>
                    <th className="pb-3">Contact</th>
                    <th className="pb-3">Abonnement</th>
                    <th className="pb-3">Expiration</th>
                    <th className="pb-3 text-center">Jours</th>
                    <th className="pb-3 text-center">Réserv.</th>
                    <th className="pb-3 text-center">CA Réserv.</th>
                    <th className="pb-3">Statut</th>
                    <th className="pb-3">Gérer Abo</th>
                    <th className="pb-3">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800">
                  {filteredUsers.map((user) => {
                    const stats = userStats[user.id];
                    const sub = userSubscriptions[user.id];
                    const isCurrentUser = user.id === currentUserId;
                    const expiryDate = sub?.expires_at || '';
                    const endDateFormatted = formatExpiryDate(expiryDate);
                    const daysLeft = getDaysRemaining(expiryDate);
                    const isExpiringSoon = daysLeft > 0 && daysLeft <= 7 && sub?.status === 'active';
                    const isExpired = daysLeft === 0 && expiryDate !== '' && sub?.status === 'active';

                    return (
                      <tr key={user.id} className="hover:bg-zinc-900/50 transition">
                        <td className="py-3">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-8 bg-zinc-800 rounded-full flex items-center justify-center">
                              <span className="text-white text-sm font-bold uppercase">{(user.full_name || user.email || 'U')[0]}</span>
                            </div>
                            <div>
                              <p className="text-white font-medium">{user.full_name || 'Sans nom'}</p>
                              <p className="text-zinc-500 text-xs">{user.id.slice(0, 8)}...</p>
                            </div>
                          </div>
                        </td>
                        <td className="py-3">
                          {user.phone
                            ? <div className="flex items-center gap-2"><Phone className="w-3 h-3 text-green-400" /><span className="text-zinc-300 text-sm">{user.phone}</span></div>
                            : <span className="text-zinc-600 text-sm">Non renseigné</span>}
                        </td>
                        <td className="py-3">
                          <span className={`px-2 py-1 rounded-lg text-xs font-medium ${
                            sub?.status === 'active' ? 'bg-green-500/20 text-green-400'
                              : sub?.status === 'inactive' ? 'bg-red-500/20 text-red-400'
                                : 'bg-zinc-600/20 text-zinc-400'
                          }`}>
                            {sub?.plan_name || 'Aucun'}
                          </span>
                        </td>
                        <td className="py-3">
                          <div className="flex items-center gap-1">
                            <Calendar className="w-3 h-3 text-zinc-500" />
                            <span className={`text-sm ${isExpiringSoon ? 'text-orange-400 font-semibold' : isExpired ? 'text-red-400 font-semibold' : 'text-zinc-300'}`}>
                              {endDateFormatted}
                            </span>
                          </div>
                        </td>
                        <td className="py-3 text-center">
                          {sub?.status === 'active' && daysLeft > 0 ? (
                            <span className={`text-lg font-bold ${isExpiringSoon ? 'text-orange-400' : 'text-white'}`}>{daysLeft}</span>
                          ) : sub?.status === 'active' && daysLeft === 0 ? (
                            <span className="text-red-400 text-xs">Expiré</span>
                          ) : <span className="text-zinc-500 text-xs">-</span>}
                        </td>
                        <td className="py-3 text-center">
                          <span className="text-white font-bold">{stats?.completed_bookings_count || 0}</span>
                        </td>
                        <td className="py-3 text-center">
                          <span className="text-emerald-400 text-sm font-semibold">{formatCFA(stats?.total_booking_revenue || 0)}</span>
                        </td>
                        <td className="py-3">
                          <button onClick={() => toggleUserStatus(user.id, user.is_active)}
                            disabled={processingId === user.id || isCurrentUser}
                            className={`flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium border ${
                              user.is_active ? 'bg-green-500/20 text-green-400 border-green-500' : 'bg-red-500/20 text-red-400 border-red-500'
                            } ${isCurrentUser ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}>
                            {user.is_active ? <CheckCircle className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
                            {user.is_active ? 'Actif' : 'Inactif'}
                          </button>
                        </td>
                        <td className="py-3">
                          {sub?.id && sub.id !== '' ? (
                            <button onClick={() => toggleSubscriptionStatus(user.id, sub.status)}
                              disabled={updatingSubscription === user.id}
                              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition flex items-center gap-1 ${
                                sub.status === 'active' ? 'bg-yellow-500/20 text-yellow-400 hover:bg-yellow-500/30' : 'bg-green-500/20 text-green-400 hover:bg-green-500/30'
                              } ${updatingSubscription === user.id ? 'opacity-50 cursor-not-allowed' : ''}`}>
                              {updatingSubscription === user.id ? <RefreshCw className="w-3 h-3 animate-spin" /> : (sub.status === 'active' ? 'Désactiver' : 'Activer')}
                            </button>
                          ) : <span className="text-zinc-500 text-xs">Aucun</span>}
                        </td>
                        <td className="py-3">
                          <div className="relative">
                            <button onClick={e => { e.stopPropagation(); setOpenWhatsAppMenu(openWhatsAppMenu === user.id ? null : user.id); }}
                              className="p-1.5 rounded-lg bg-green-600 hover:bg-green-700 transition">
                              <Send className="w-4 h-4 text-white" />
                            </button>
                            {openWhatsAppMenu === user.id && (
                              <div className="absolute top-full right-0 mt-1 bg-zinc-800 rounded-lg shadow-lg border border-zinc-700 p-2 z-50 min-w-[240px]">
                                <p className="text-zinc-500 text-[10px] px-3 py-1 uppercase tracking-wider">Messages WhatsApp</p>
                                {whatsappMenuItems.map(({ type, icon, label }) => (
                                  <button key={type}
                                    onClick={() => sendWhatsAppMessage(user.phone, user.full_name || user.email, sub, stats, type)}
                                    className="w-full text-left px-3 py-2 text-xs text-white hover:bg-zinc-700 rounded-md transition flex items-center gap-2">
                                    {icon} {label}
                                  </button>
                                ))}
                                <div className="border-t border-zinc-700 mt-1 pt-1">
                                  <button onClick={() => { setSelectedUser(user); setMessageText(''); setShowMessageModal(true); setOpenWhatsAppMenu(null); }}
                                    className="w-full text-left px-3 py-2 text-xs text-white hover:bg-zinc-700 rounded-md transition flex items-center gap-2">
                                    <Star className="w-3 h-3 text-purple-400" /> ✍️ Message personnalisé
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}

          {/* Parrainages */}
          <div className="bg-zinc-900 border border-zinc-800 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-zinc-800">
              <h3 className="text-white font-bold flex items-center gap-2">
                <Gift className="w-5 h-5 text-emerald-400" /> Parrainages ({referrals.length})
              </h3>
              <p className="text-zinc-500 text-xs mt-1">Gestion des filleuls et récompenses (1000 CFA)</p>
            </div>
            {referralsLoading ? (
              <div className="text-center py-8"><div className="animate-spin rounded-full h-6 w-6 border-b-2 border-white mx-auto" /></div>
            ) : referrals.length === 0 ? (
              <div className="text-center py-8"><Gift className="w-12 h-12 text-zinc-600 mx-auto mb-2" /><p className="text-zinc-500 text-sm">Aucun parrainage</p></div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-zinc-800/50">
                    <tr className="text-zinc-400 text-xs">
                      <th className="px-4 py-3 text-left">Parrain</th>
                      <th className="px-4 py-3 text-left">Filleul</th>
                      <th className="px-4 py-3 text-left">Téléphone</th>
                      <th className="px-4 py-3 text-center">Statut</th>
                      <th className="px-4 py-3 text-center">Date</th>
                      <th className="px-4 py-3 text-center">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-800">
                    {referrals.map(ref => (
                      <tr key={ref.id} className="hover:bg-zinc-800/30 transition">
                        <td className="px-4 py-3 text-white">{ref.referrer_name || 'N/A'}</td>
                        <td className="px-4 py-3 text-white">{ref.referred_name}</td>
                        <td className="px-4 py-3 text-zinc-300">{ref.referred_phone}</td>
                        <td className="px-4 py-3 text-center">
                          <span className={`inline-flex px-2 py-1 rounded-full text-xs font-medium ${ref.status === 'rewarded' ? 'bg-green-500/20 text-green-400' : 'bg-yellow-500/20 text-yellow-400'}`}>
                            {ref.status === 'rewarded' ? '✅ Récompensé' : '⏳ En attente'}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-center text-zinc-400 text-xs">{new Date(ref.created_at).toLocaleDateString('fr-FR')}</td>
                        <td className="px-4 py-3 text-center">
                          {ref.status === 'pending' ? (
                            <button onClick={() => updateReferralStatus(ref.id, 'rewarded')}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs rounded-lg transition flex items-center gap-1 mx-auto">
                              <Gift className="w-3 h-3" /> Récompenser (1000 CFA)
                            </button>
                          ) : <span className="text-zinc-600 text-xs">Déjà récompensé</span>}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </>
      )}

      {/* ── Modals ── */}
      {showBannerModal && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 rounded-2xl max-w-md w-full p-6 border border-zinc-700 max-h-[90vh] overflow-y-auto">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-bold text-white">{editingBanner ? 'Modifier la bannière' : 'Nouvelle bannière'}</h3>
              <button onClick={() => setShowBannerModal(false)} className="text-zinc-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Fichier <span className="text-red-400">*</span></label>
                <input ref={fileInputRef} type="file" accept="image/*,video/*" onChange={handleFileSelect} className="hidden" />
                <button type="button" onClick={() => fileInputRef.current?.click()}
                  className="w-full border-2 border-dashed border-zinc-600 hover:border-zinc-400 rounded-xl p-6 flex flex-col items-center gap-3 transition text-center">
                  {selectedFile ? (
                    <>
                      {bannerForm.type === 'image' ? <FileImage className="w-8 h-8 text-blue-400" /> : <FileVideo className="w-8 h-8 text-red-400" />}
                      <div>
                        <p className="text-white text-sm font-medium truncate max-w-[260px]">{selectedFile.name}</p>
                        <p className="text-zinc-500 text-xs">{(selectedFile.size / 1048576).toFixed(1)} Mo</p>
                      </div>
                      <span className="text-zinc-400 text-xs underline">Changer de fichier</span>
                    </>
                  ) : editingBanner ? (
                    <>
                      <Upload className="w-8 h-8 text-zinc-500" />
                      <p className="text-zinc-400 text-sm">Cliquez pour remplacer le fichier actuel</p>
                    </>
                  ) : (
                    <>
                      <Upload className="w-8 h-8 text-zinc-500" />
                      <p className="text-white text-sm font-medium">Cliquez pour sélectionner</p>
                      <p className="text-zinc-500 text-xs">Image ou Vidéo max 50 Mo</p>
                    </>
                  )}
                </button>
              </div>

              {(filePreviewUrl || editingBanner?.url) && (
                <div className="bg-zinc-800 rounded-lg p-3">
                  <p className="text-zinc-500 text-xs mb-2">Aperçu :</p>
                  <div className="rounded-lg overflow-hidden bg-zinc-700 max-h-[150px] flex items-center justify-center">
                    {bannerForm.type === 'image' || (filePreviewUrl && !selectedFile?.type.startsWith('video'))
                      ? <img src={filePreviewUrl || editingBanner?.url} alt="Aperçu" className="max-w-full max-h-[150px] object-contain" />
                      : <video src={filePreviewUrl || editingBanner?.url} className="max-w-full max-h-[150px] object-contain" controls muted />}
                  </div>
                </div>
              )}

              <div>
                <label className="block text-sm font-medium text-gray-300 mb-2">Durée de la campagne (jours)</label>
                <div className="flex items-center gap-2">
                  <input type="number" min="1" max="365" value={bannerForm.expiry_days}
                    onChange={e => setBannerForm({ ...bannerForm, expiry_days: parseInt(e.target.value) || 1 })}
                    className="flex-1 p-3 rounded-xl bg-zinc-800 text-white border border-zinc-700 focus:outline-none focus:border-white transition" />
                  {[1, 7, 30].map(d => (
                    <button key={d} type="button" onClick={() => setBannerForm({ ...bannerForm, expiry_days: d })}
                      className="px-3 py-2 rounded-lg bg-zinc-800 text-white text-sm hover:bg-zinc-700 transition">
                      {d}j
                    </button>
                  ))}
                </div>
              </div>

              {isUploading && (
                <div className="bg-zinc-800 rounded-xl p-3">
                  <div className="flex items-center justify-between text-sm mb-1">
                    <span className="text-zinc-400">Upload...</span>
                    <span className="text-white">{uploadProgress}%</span>
                  </div>
                  <div className="h-1.5 bg-zinc-700 rounded-full overflow-hidden">
                    <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${uploadProgress}%` }} />
                  </div>
                </div>
              )}

              <div className="flex gap-3 pt-2">
                <button onClick={saveBanner} disabled={bannerLoading || (!selectedFile && !editingBanner)}
                  className="flex-1 bg-white text-black py-3 rounded-xl font-semibold hover:bg-zinc-200 transition disabled:opacity-50 flex items-center justify-center gap-2">
                  {bannerLoading
                    ? <><div className="animate-spin rounded-full h-4 w-4 border-b-2 border-black" /> Sauvegarde...</>
                    : <><Save className="w-4 h-4" /> {editingBanner ? 'Mettre à jour' : 'Publier'}</>}
                </button>
                <button onClick={() => setShowBannerModal(false)} className="flex-1 bg-zinc-800 text-white py-3 rounded-xl font-semibold hover:bg-zinc-700 transition">
                  Annuler
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {showDetailsModal && selectedUser && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto">
            <div className="sticky top-0 bg-zinc-900 border-b border-zinc-800 p-6 flex justify-between items-center">
              <h3 className="text-xl font-bold text-white">Détails</h3>
              <button onClick={() => setShowDetailsModal(false)} className="text-zinc-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div><label className="text-zinc-500 text-xs">Nom</label><p className="text-white">{selectedUser.full_name || 'Non renseigné'}</p></div>
                <div><label className="text-zinc-500 text-xs">Email</label><p className="text-white">{selectedUser.email}</p></div>
                <div><label className="text-zinc-500 text-xs">Téléphone</label><p className="text-white">{selectedUser.phone || 'Non renseigné'}</p></div>
                <div><label className="text-zinc-500 text-xs">Statut</label><p className={selectedUser.is_active ? 'text-green-400' : 'text-red-400'}>{selectedUser.is_active ? 'Actif' : 'Inactif'}</p></div>
              </div>

              {userSubscriptions[selectedUser.id] && (
                <div className="border-t border-zinc-800 pt-4">
                  <h4 className="text-white font-bold mb-3 flex items-center gap-2">
                    <Calendar className="w-4 h-4 text-orange-400" /> Abonnement
                  </h4>
                  <div className="bg-zinc-800/50 rounded-xl p-4">
                    <div className="grid grid-cols-2 gap-4">
                      <div><p className="text-zinc-500 text-xs">Plan</p><p className="text-white font-semibold">{userSubscriptions[selectedUser.id]?.plan_name || 'Aucun'}</p></div>
                      <div><p className="text-zinc-500 text-xs">Statut</p><p className={`font-semibold ${userSubscriptions[selectedUser.id]?.status === 'active' ? 'text-green-400' : 'text-red-400'}`}>{userSubscriptions[selectedUser.id]?.status || 'Inactif'}</p></div>
                      <div><p className="text-zinc-500 text-xs">Expiration</p><p className="text-white">{formatExpiryDate(userSubscriptions[selectedUser.id]?.expires_at || '')}</p></div>
                      <div><p className="text-zinc-500 text-xs">Jours restants</p><p className="text-white">{getDaysRemaining(userSubscriptions[selectedUser.id]?.expires_at || '')}</p></div>
                    </div>
                  </div>
                </div>
              )}

              <div className="border-t border-zinc-800 pt-4">
                <h4 className="text-white font-bold mb-3 flex items-center gap-2"><CalendarCheck className="w-4 h-4 text-emerald-400" /> Réservations terminées</h4>
                <div className="bg-emerald-950/30 border border-emerald-500/30 rounded-xl p-4 text-center">
                  <p className="text-emerald-400 text-4xl font-bold">{userStats[selectedUser.id]?.completed_bookings_count || 0}</p>
                  <p className="text-emerald-500/70 text-xs mt-1">réservations validées</p>
                  <p className="text-emerald-500/70 text-sm mt-2 font-semibold">{formatCFA(userStats[selectedUser.id]?.total_booking_revenue || 0)}</p>
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {showMessageModal && selectedUser && (
        <div className="fixed inset-0 bg-black/80 flex items-center justify-center z-50 p-4">
          <div className="bg-zinc-900 rounded-2xl max-w-md w-full p-6">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-xl font-bold text-white">Message à {selectedUser.full_name || selectedUser.email}</h3>
              <button onClick={() => setShowMessageModal(false)} className="text-zinc-400 hover:text-white"><X className="w-5 h-5" /></button>
            </div>
            <textarea value={messageText} onChange={e => setMessageText(e.target.value)}
              placeholder="Votre message personnalisé..." rows={5}
              className="w-full p-3 rounded-xl bg-zinc-800 text-white border border-zinc-700 focus:outline-none focus:border-white mb-4" />
            <div className="flex gap-3">
              <button onClick={() => sendCustomMessage(selectedUser.phone, messageText)} disabled={!messageText.trim()}
                className="flex-1 bg-green-600 hover:bg-green-700 text-white py-2 rounded-xl font-semibold transition disabled:opacity-50">
                Envoyer via WhatsApp
              </button>
              <button onClick={() => setShowMessageModal(false)}
                className="flex-1 bg-zinc-800 text-white py-2 rounded-xl font-semibold hover:bg-zinc-700 transition">
                Annuler
              </button>
            </div>
          </div>
        </div>
      )}

    </div>
  );
}