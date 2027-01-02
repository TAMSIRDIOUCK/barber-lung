// src/components/BookingPage.tsx
import { useState, useEffect, useCallback, useRef } from 'react';
import {
  Scissors, Clock, Phone, User, Calendar, Check, AlertCircle,
  QrCode, RefreshCw, XCircle, Download, Loader, Sparkles, ArrowLeft, Home
} from 'lucide-react';
import { supabase } from '../lib/supabase';
import { checkSalonSubscription, type SubscriptionState } from '../lib/subscription';
import QRCode from 'qrcode';

interface OpeningHour { open: string; close: string; closed: boolean; }
interface EventService { id: string; name: string; price: number; description?: string; }
interface Barber {
  id: string;
  name: string;
  photo: string;
  user_id: string;
  opening_hours: Record<string, OpeningHour> | null;
}
interface SalonSettings {
  id: string; slug: string; salon_name: string; welcome_message: string;
  logo_url: string | null; primary_color: string;
  opening_hours: Record<string, OpeningHour>; user_id: string;
  booking_interval_minutes: number; advance_booking_days: number;
  event_services?: EventService[];
}
interface BookingForm {
  client_name: string; client_phone: string; eventService: EventService | null;
  barberId: string | null; barberName: string; date: string; time: string; note: string;
  paymentMethod: 'wave' | 'orange_money' | null;
}
interface BookingPageProps { slug: string; }

const DAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

function normalizeTime(time: string): string { return time.slice(0, 5); }

function generateTimeSlots(open: string, close: string, intervalMinutes: number, serviceDuration = 60): string[] {
  const slots: string[] = [];
  const toMin = (t: string) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
  const openMin = toMin(open);
  const closeMin = toMin(close);
  const lastStart = closeMin - serviceDuration;
  let cur = openMin;
  while (cur <= lastStart) {
    const h = Math.floor(cur / 60), m = cur % 60;
    slots.push(`${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`);
    cur += intervalMinutes;
  }
  return slots;
}

function getDeviceId(): string {
  let deviceId = localStorage.getItem('device_id');
  if (!deviceId) {
    deviceId = 'device_' + Date.now() + '_' + Math.random().toString(36).substring(2, 10);
    localStorage.setItem('device_id', deviceId);
  }
  return deviceId;
}

function getHoursForDay(
  barber: Barber | null,
  salonHours: Record<string, OpeningHour>,
  dateISO: string
): OpeningHour | null {
  if (!dateISO) return null;
  const dayIndex = new Date(dateISO + 'T00:00:00').getDay();
  const dayKey = DAY_NAMES[dayIndex];
  return barber?.opening_hours?.[dayKey] ?? salonHours[dayKey] ?? null;
}

function isBarberWorkingOnDate(
  barber: Barber,
  salonHours: Record<string, OpeningHour>,
  dateISO: string
): boolean {
  if (!dateISO) return true;
  const hours = getHoursForDay(barber, salonHours, dateISO);
  return !!(hours && !hours.closed);
}

function isValidPhoneNumber(raw: string): boolean {
  const digits = raw.replace(/\D/g, '');
  if (!digits) return false;
  if (digits.length === 9) return true;
  if (digits.startsWith('221') && digits.length === 12) return true;
  if (digits.length >= 10 && digits.length <= 15) return true;
  return false;
}

const POLL_MS = 15000;
const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const baseUrl = import.meta.env.VITE_APP_URL || window.location.origin;
const FUNCTION_URL = `${supabaseUrl}/functions/v1/initiate-unitechpay-booking-payment`;

export function BookingPage({ slug }: BookingPageProps) {
  const [settings, setSettings] = useState<SalonSettings | null>(null);
  const [barbers, setBarbers] = useState<Barber[]>([]);
  const [loadingSettings, setLoadingSettings] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof BookingForm, string>>>({});
  const [availableSlots, setAvailableSlots] = useState<string[]>([]);
  const [bookedSlots, setBookedSlots] = useState<string[]>([]);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [subscription, setSubscription] = useState<SubscriptionState | null>(null);
  const [barberUnavailable, setBarberUnavailable] = useState(false);

  const [step, setStep] = useState<'form' | 'pay' | 'success' | 'loading'>('form');
  const [bookingData, setBookingData] = useState<any>(null);
  const [requestId, setRequestId] = useState<string | null>(null);
  const isSubmittingRef = useRef(false);
  const paymentWindowRef = useRef<Window | null>(null);
  const smsSentRef = useRef<Set<string>>(new Set());

  const formRef = useRef<BookingForm>({
    client_name: '', client_phone: '', eventService: null,
    barberId: null, barberName: '', date: '', time: '', note: '', paymentMethod: null,
  });
  const [form, setForm] = useState<BookingForm>(formRef.current);

  useEffect(() => { formRef.current = form; }, [form]);

  // ── Chargement initial ──
  useEffect(() => {
    const load = async () => {
      setLoadingSettings(true);
      try {
        const { data, error } = await supabase
          .from('booking_settings').select('*')
          .eq('slug', slug).eq('is_active', true).maybeSingle();

        if (error || !data) { setNotFound(true); return; }
        setSettings(data);

        if (data.user_id) {
          const sub = await checkSalonSubscription(data.user_id);
          setSubscription(sub);

          const { data: bb } = await supabase
            .from('barbers')
            .select('id, name, photo, user_id, opening_hours')
            .eq('user_id', data.user_id);
          if (bb?.length) setBarbers(bb);
        }
      } catch (err) {
        console.error(err);
        setNotFound(true);
      } finally {
        setLoadingSettings(false);
      }
    };
    load();
  }, [slug]);

  const selectedBarber = barbers.find(b => b.id === form.barberId) || null;

  const isSlotTaken = useCallback(async (date: string, time: string, barberId: string | null) => {
    if (!settings) return false;
    let query = supabase
      .from('bookings')
      .select('id')
      .eq('salon_user_id', settings.user_id)
      .eq('booking_date', date)
      .eq('booking_time', `${time}:00`)
      .not('status', 'eq', 'cancelled');

    if (barberId) query = query.eq('barber_id', barberId);
    const { data, error } = await query.limit(1);
    if (error) {
      console.warn('Erreur vérification créneau:', error.message);
      return false;
    }
    return (data || []).length > 0;
  }, [settings]);

  const sendConfirmationSMS = async (booking: any) => {
    if (!booking?.id) return;
    if (smsSentRef.current.has(booking.id)) return;
    smsSentRef.current.add(booking.id);
    try {
      await supabase.functions.invoke('send-booking-confirmation', { body: { record: booking } });
    } catch (err) {
      console.error('❌ Exception send-booking-confirmation:', err);
    }
  };

  // ── Reprise paiement ──
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const resumeReq = params.get('request_id');
    if (!resumeReq) return;

    setRequestId(resumeReq);
    setStep('loading');

    const loadTicketImmediately = async () => {
      const { data: finalBooking } = await supabase
        .from('bookings').select('*').eq('request_id', resumeReq).maybeSingle();

      if (finalBooking) {
        await showTicket(finalBooking);
        await sendConfirmationSMS(finalBooking);
        return;
      }

      const { data: request } = await supabase
        .from('booking_requests').select('*').eq('id', resumeReq).maybeSingle();

      if (request) {
        const created = await createBookingInBackground(request);
        if (created) {
          await sendConfirmationSMS(created);
          await showTicket(created);
        } else {
          await showTicket({
            id: request.id,
            request_id: request.id,
            ticket_number: `TKT-${Date.now().toString().slice(-8)}`,
            service_name: request.service_name,
            service_price: request.service_price,
            booking_date: request.booking_date,
            booking_time: request.booking_time,
            client_name: request.client_name,
            client_phone: request.client_phone,
            barber_name: request.barber_name,
            salon_user_id: request.salon_user_id,
            status: 'confirmed',
            is_fallback: true,
          });
        }
        return;
      }

      setStep('form');
    };

    loadTicketImmediately();
  }, []);

  const createBookingInBackground = async (request: any) => {
    try {
      const ticketNumber = `TKT-${Date.now().toString().slice(-8)}`;

      const { data: newBooking, error } = await supabase
        .from('bookings')
        .insert({
          salon_user_id: request.salon_user_id,
          request_id: request.id,
          ticket_number: ticketNumber,
          client_name: request.client_name,
          client_phone: request.client_phone,
          service_name: request.service_name,
          service_price: request.service_price,
          net_amount: Math.round(request.service_price * 0.85),
          barber_id: request.barber_id,
          barber_name: request.barber_name,
          booking_date: request.booking_date,
          booking_time: request.booking_time,
          note: request.note,
          status: 'confirmed',
          payment_status: 'paid',
          qr_code: '{}',
        })
        .select()
        .single();

      if (error) {
        if (error.code === '23505') {
          const { data: existing } = await supabase
            .from('bookings').select('*').eq('request_id', request.id).maybeSingle();
          return existing;
        }
        console.error('Erreur création background:', error);
        return null;
      }
      return newBooking;
    } catch (err) {
      console.error('Erreur createBookingInBackground:', err);
      return null;
    }
  };

  const showTicket = async (booking: any) => {
    const ticketNumber = booking.ticket_number || `LC-${Date.now().toString().slice(-8)}`;

    const qrData = JSON.stringify({
      booking_id: booking.id,
      ticket_number: ticketNumber,
      service: booking.service_name,
      date: booking.booking_date,
      time: booking.booking_time,
      client: booking.client_name,
      price: booking.service_price,
    });

    const qr = await QRCode.toDataURL(qrData.slice(0, 200), {
      width: 280, margin: 2, errorCorrectionLevel: 'M',
      color: { dark: '#000000', light: '#FFFFFF' }
    }).catch(() => '');

    setQrCodeUrl(qr);

    setBookingData({
      ...booking,
      ticket_number: ticketNumber,
      salon_name: settings?.salon_name || 'Mon Salon',
    });

    saveToHistory(booking, qrData);
    setStep('success');
    window.history.replaceState({}, '', window.location.pathname);
  };

  const saveToHistory = async (booking: any, qrData: string) => {
    try {
      const deviceId = getDeviceId();
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id || null;

      await supabase.from('booking_history').upsert({
        request_id: booking.request_id || booking.id,
        booking_id: booking.is_fallback ? null : booking.id,
        device_id: deviceId,
        user_id: userId,
        client_name: booking.client_name,
        client_phone: booking.client_phone,
        salon_user_id: booking.salon_user_id,
        salon_name: settings?.salon_name || 'Mon Salon',
        salon_slug: settings?.slug || 'salon',
        service_name: booking.service_name,
        service_price: booking.service_price,
        barber_name: booking.barber_name || null,
        barber_id: null,
        booking_date: booking.booking_date,
        booking_time: booking.booking_time,
        ticket_number: booking.ticket_number,
        qr_code_data: qrData,
        payment_status: 'paid',
      }, { onConflict: 'request_id', ignoreDuplicates: false });
    } catch (err) {
      console.error('Erreur saveToHistory:', err);
    }
  };

  // ✅ refreshSlots : ne désélectionne JAMAIS le coiffeur, affiche un état "indisponible"
  const refreshSlots = useCallback(async (silent = false) => {
    if (!form.date || !settings) {
      setAvailableSlots([]);
      setBookedSlots([]);
      setBarberUnavailable(false);
      return;
    }
    if (!silent) setLoadingSlots(true);
    try {
      const hours = getHoursForDay(selectedBarber, settings.opening_hours, form.date);

      // ✅ Si un coiffeur est sélectionné et qu'il ne travaille pas ce jour :
      //    on NE désélectionne PAS le coiffeur, on marque simplement "indisponible"
      if (selectedBarber && (!hours || hours.closed)) {
        setBarberUnavailable(true);
        setAvailableSlots([]);
        setBookedSlots([]);
        if (form.time) setForm(prev => ({ ...prev, time: '' }));
        return;
      }

      if (!hours || hours.closed) {
        setBarberUnavailable(false);
        setAvailableSlots([]);
        setBookedSlots([]);
        if (form.time) setForm(prev => ({ ...prev, time: '' }));
        return;
      }

      setBarberUnavailable(false);

      let allSlots = generateTimeSlots(
        hours.open,
        hours.close,
        settings.booking_interval_minutes || 90,
        60
      );

      // Filtre les créneaux passés si aujourd'hui
      const now = new Date();
      const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
      if (form.date === todayStr) {
        const nowMinutes = now.getHours() * 60 + now.getMinutes();
        allSlots = allSlots.filter(slot => {
          const [h, m] = slot.split(':').map(Number);
          return h * 60 + m > nowMinutes;
        });
      }

      const { data: bkgs, error } = await supabase
        .from('bookings')
        .select('booking_time, barber_id')
        .eq('salon_user_id', settings.user_id)
        .eq('booking_date', form.date)
        .not('status', 'eq', 'cancelled');

      if (error) console.warn('Erreur chargement créneaux:', error.message);

      const rows = bkgs || [];

      const taken = rows
        .filter(b => {
          if (!form.barberId) return true;
          if (b.barber_id === null) return true;
          return b.barber_id === form.barberId;
        })
        .map(b => normalizeTime(b.booking_time));

      const takenUnique = [...new Set(taken)];

      setBookedSlots(takenUnique);
      setAvailableSlots(allSlots.filter(s => !takenUnique.includes(s)));

      if (form.time && (takenUnique.includes(form.time) || !allSlots.includes(form.time))) {
        setForm(prev => ({ ...prev, time: '' }));
      }
    } catch (err) {
      console.error('refreshSlots:', err);
      setAvailableSlots([]);
    } finally {
      if (!silent) setLoadingSlots(false);
    }
  }, [form.date, form.barberId, form.time, settings, selectedBarber]);

  // ✅ Déclencheur : recharge dès que date, coiffeur ou service change
  useEffect(() => {
    refreshSlots(false);
  }, [form.date, form.barberId, form.eventService?.id, refreshSlots]);

  // ✅ Polling créneaux
  useEffect(() => {
    const id = setInterval(() => {
      if (form.date && settings) refreshSlots(true);
    }, POLL_MS);
    return () => clearInterval(id);
  }, [form.date, settings, refreshSlots]);

  const todayISO = new Date().toISOString().split('T')[0];
  const maxDateISO = (() => {
    if (!settings?.advance_booking_days) return todayISO;
    const d = new Date(); d.setDate(d.getDate() + settings.advance_booking_days);
    return d.toISOString().split('T')[0];
  })();

  const validate = (): boolean => {
    const e: Partial<Record<keyof BookingForm, string>> = {};
    if (!form.client_name?.trim()) e.client_name = 'Requis';
    if (!form.client_phone?.trim()) {
      e.client_phone = 'Requis';
    } else if (!isValidPhoneNumber(form.client_phone)) {
      e.client_phone = 'Numéro de téléphone invalide';
    }
    if (!form.eventService) e.eventService = 'Choisissez un service';
    if (!form.barberId && barbers.length > 0) e.barberId = 'Choisissez un coiffeur';
    if (!form.date) e.date = 'Requis';
    if (!form.time) e.time = 'Requis';
    setErrors(e); setSubmitError('');
    return Object.keys(e).length === 0;
  };

  const goToPayment = async () => {
    if (!validate() || !settings) return;
    if (subscription && !subscription.isActive) {
      setSubmitError('⛔ Les réservations sont désactivées pour ce salon (abonnement inactif).');
      return;
    }

    // ✅ Blocage si le coiffeur sélectionné est indisponible ce jour
    if (selectedBarber && barberUnavailable) {
      setSubmitError('⛔ Ce coiffeur n\'est pas disponible à cette date. Choisissez une autre date ou un autre coiffeur.');
      return;
    }

    setLoadingSlots(true);
    const taken = await isSlotTaken(form.date, form.time, form.barberId);
    setLoadingSlots(false);

    if (taken) {
      setSubmitError('⛔ Ce créneau vient d\'être réservé par un autre client. Veuillez en choisir un autre.');
      await refreshSlots(false);
      setForm(prev => ({ ...prev, time: '' }));
      return;
    }

    setStep('pay');
  };

  const handlePay = async () => {
    if (isSubmittingRef.current) return;
    if (!form.paymentMethod) { setSubmitError('Choisissez un moyen de paiement'); return; }
    if (!settings || !form.eventService) return;

    if (!isValidPhoneNumber(form.client_phone)) {
      setSubmitError('❌ Numéro de téléphone invalide.');
      setStep('form');
      return;
    }

    const sub = await checkSalonSubscription(settings.user_id);
    if (!sub.isActive) {
      setSubmitError(`⛔ Les réservations sont désactivées pour ce salon.`);
      setStep('form');
      return;
    }

    const taken = await isSlotTaken(form.date, form.time, form.barberId);
    if (taken) {
      setSubmitError('⛔ Ce créneau vient d\'être réservé. Veuillez en choisir un autre.');
      setStep('form');
      await refreshSlots(false);
      setForm(prev => ({ ...prev, time: '' }));
      return;
    }

    const price = form.eventService.price;
    const name = form.eventService.name;

    if (!supabaseUrl) {
      setSubmitError('Configuration de paiement manquante côté application.');
      return;
    }

    const paymentWindow = window.open('', '_blank');
    paymentWindowRef.current = paymentWindow;

    isSubmittingRef.current = true;
    setSubmitError('');
    setSubmitting(true);

    try {
      const deviceId = getDeviceId();
      const { data: { session } } = await supabase.auth.getSession();
      const userId = session?.user?.id || null;

      localStorage.setItem('last_client_phone', form.client_phone);
      localStorage.setItem('last_device_id', deviceId);

      const { data: reqRow, error } = await supabase
        .from('booking_requests')
        .insert({
          salon_user_id: settings.user_id,
          client_name: form.client_name.trim(),
          client_phone: form.client_phone.trim(),
          service_name: name,
          service_price: price,
          barber_id: form.barberId || null,
          barber_name: form.barberName || null,
          booking_date: form.date,
          booking_time: form.time,
          note: form.note.trim() || null,
          request_status: 'pending',
          payment_status: 'pending',
          device_id: deviceId,
          user_id: userId,
        })
        .select()
        .single();

      if (error || !reqRow) throw new Error(error?.message || 'Erreur création de la demande');

      setRequestId(reqRow.id);

      const res = await fetch(FUNCTION_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${import.meta.env.VITE_SUPABASE_ANON_KEY}`,
        },
        body: JSON.stringify({
          request_id: reqRow.id,
          phone: form.client_phone.replace(/\s/g, '').replace(/^\+221/, ''),
          method: form.paymentMethod,
          customer_name: form.client_name,
          customer_email: '',
          description: `Réservation ${name}`,
          slug: slug,
          return_url: `${baseUrl}/booking/${slug}?request_id=${reqRow.id}`,
          cancel_url: `${baseUrl}/booking/${slug}`,
        }),
      });

      if (!res.ok) {
        const errorText = await res.text();
        throw new Error(`Erreur serveur: ${res.status} - ${errorText}`);
      }

      const data = await res.json();

      if (data.success && data.checkout_url) {
        if (paymentWindow) paymentWindow.location.href = data.checkout_url;
        else window.location.href = data.checkout_url;
        return;
      }

      throw new Error(data.error || "Erreur lors de l'initiation du paiement");
    } catch (e: any) {
      console.error('❌ Erreur handlePay:', e);
      setSubmitError(e.message ?? 'Erreur lors du paiement');
      if (paymentWindow) paymentWindow.close();
      setStep('form');
    } finally {
      setSubmitting(false);
      isSubmittingRef.current = false;
    }
  };

  const downloadQR = () => {
    if (!qrCodeUrl || !bookingData) return;
    const link = document.createElement('a');
    link.href = qrCodeUrl;
    link.download = `reservation-${bookingData.ticket_number}.png`;
    link.click();
  };

  const resetForm = () => {
    setForm({ client_name: '', client_phone: '', eventService: null, barberId: null, barberName: '', date: '', time: '', note: '', paymentMethod: null });
    setBookingData(null); setStep('form'); setQrCodeUrl(''); setRequestId(null);
    setSubmitError(''); setErrors({}); setBarberUnavailable(false);
  };

  const allSlots = [...new Set([...availableSlots, ...bookedSlots])].sort();
  const noSlots = !!(form.date && !barberUnavailable && availableSlots.length === 0 && !loadingSlots);
  const isDisabled = submitting || loadingSlots || noSlots || barberUnavailable || !form.time;

  const formatCFA = (v: number) => v.toLocaleString('fr-FR') + ' CFA';

  if (loadingSettings) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-white mx-auto mb-4" />
          <p className="text-zinc-500 text-sm">Chargement...</p>
        </div>
      </div>
    );
  }

  if (notFound || !settings) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
        <div className="text-center max-w-sm">
          <Scissors className="w-16 h-16 text-zinc-700 mx-auto mb-4" />
          <h2 className="text-white text-2xl font-bold mb-2">Salon inactif</h2>
          <p className="text-zinc-500 text-sm">Désolé, ce salon n'a pas encore activé son système de réservation.</p>
        </div>
      </div>
    );
  }

  if (subscription && !subscription.isActive) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
        <div className="text-center max-w-sm">
          <AlertCircle className="w-16 h-16 text-red-500 mx-auto mb-4" />
          <h2 className="text-white text-2xl font-bold mb-2">Réservations indisponibles</h2>
          <p className="text-zinc-400 text-sm leading-relaxed">
            Les réservations en ligne de <strong className="text-white">{settings.salon_name}</strong> sont temporairement désactivées.
          </p>
          <p className="text-zinc-600 text-xs mt-1">Contactez le salon directement pour réserver.</p>
        </div>
      </div>
    );
  }

  if (step === 'loading') {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
        <div className="text-center max-w-sm w-full">
          <Loader className="w-12 h-12 text-white mx-auto mb-6 animate-spin" />
          <h2 className="text-white text-2xl font-bold mb-3">Chargement de votre ticket...</h2>
          <p className="text-zinc-400 text-sm">Un instant s'il vous plaît</p>
        </div>
      </div>
    );
  }

  if (step === 'success' && bookingData) {
    const dateFmt = new Date(bookingData.booking_date).toLocaleDateString('fr-FR', {
      weekday: 'long', day: 'numeric', month: 'long', year: 'numeric'
    });

    const netAmount = bookingData.net_amount ?? Math.round(bookingData.service_price * 0.85);

    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-3 sm:p-4">
        <div className="max-w-sm w-full">
          <div className="bg-white rounded-2xl overflow-hidden shadow-2xl">
            <div className="bg-black text-white text-center py-5 sm:py-6 px-4">
              <div className="text-xl sm:text-2xl font-black tracking-widest">LE COUPE</div>
              <div className="text-[10px] sm:text-xs text-zinc-400 tracking-widest mt-1 break-words">
                {bookingData.salon_name}
              </div>
              <div className="inline-block mt-3 border-2 border-white px-3 sm:px-4 py-1.5 sm:py-2 text-base sm:text-lg font-black tracking-widest">
                {bookingData.ticket_number}
              </div>
            </div>
            <div className="px-4 sm:px-6 py-4 sm:py-5 space-y-4">
              <div className="bg-green-50 border border-green-200 rounded-xl p-3 sm:p-4 text-center">
                <p className="text-green-700 text-base sm:text-lg font-semibold mb-1">✅ Paiement confirmé</p>
                <p className="text-green-600 text-xs sm:text-sm">Votre réservation est validée automatiquement</p>
              </div>

              {qrCodeUrl && (
                <div className="bg-white rounded-xl p-3 sm:p-4 text-center border-2 border-blue-300 shadow-lg">
                  <div className="flex items-center justify-center gap-2 mb-2">
                    <QrCode className="w-5 h-5 text-blue-600" />
                    <p className="text-[10px] sm:text-xs font-semibold text-blue-600">QR Code à présenter au salon (faites une capture)</p>
                  </div>
                  <img src={qrCodeUrl} alt="QR Code" className="w-40 h-40 sm:w-48 sm:h-48 mx-auto border-2 border-blue-300 rounded-lg" />
                  <div className="mt-3 bg-zinc-50 border border-zinc-200 rounded-lg py-2 px-2">
                    <p className="text-[10px] text-zinc-500 uppercase tracking-wide">Montant reçu par le salon</p>
                    <p className="text-black font-black text-lg sm:text-xl break-words">{formatCFA(netAmount)}</p>
                    <p className="text-zinc-400 text-[10px]">(après 15% de frais de service)</p>
                  </div>
                </div>
              )}

              <hr className="border-dashed border-zinc-300" />

              <div>
                <p className="text-[10px] tracking-widest text-zinc-500 uppercase">Service</p>
                <p className="font-black text-base mt-0.5 break-words">{bookingData.service_name}</p>
                <p className="text-zinc-500 text-sm">{bookingData.service_price?.toLocaleString()} CFA</p>
              </div>

              {bookingData.barber_name && (
                <div>
                  <p className="text-[10px] tracking-widest text-zinc-500 uppercase">Coiffeur</p>
                  <p className="font-bold text-sm mt-0.5 break-words">{bookingData.barber_name}</p>
                </div>
              )}

              <hr className="border-dashed border-zinc-300" />

              <div className="grid grid-cols-2 gap-3 sm:gap-4">
                <div className="min-w-0">
                  <p className="text-[10px] tracking-widest text-zinc-500 uppercase">Date</p>
                  <p className="font-bold text-sm break-words">{dateFmt}</p>
                </div>
                <div className="min-w-0">
                  <p className="text-[10px] tracking-widest text-zinc-500 uppercase">Heure</p>
                  <p className="font-bold text-sm">{bookingData.booking_time}</p>
                </div>
              </div>

              <div>
                <p className="text-[10px] tracking-widest text-zinc-500 uppercase">Client</p>
                <p className="font-bold text-sm break-words">{bookingData.client_name}</p>
                <p className="text-zinc-500 text-xs">{bookingData.client_phone}</p>
              </div>

              <button
                onClick={downloadQR}
                disabled={!qrCodeUrl}
                className="w-full bg-black text-white py-3 rounded-xl font-semibold text-sm hover:bg-zinc-800 transition disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Download className="w-4 h-4" /> Télécharger le QR Code
              </button>

              <button
                onClick={() => { window.location.href = '/'; }}
                className="w-full border-2 border-black text-black py-3 rounded-xl font-semibold text-sm hover:bg-black hover:text-white transition flex items-center justify-center gap-2"
              >
                <Home className="w-4 h-4" /> Retour à l'accueil
              </button>

              <button
                onClick={resetForm}
                className="w-full border-2 border-zinc-300 text-zinc-500 py-3 rounded-xl font-semibold text-sm hover:bg-zinc-100 transition"
              >
                Faire une autre réservation
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 pb-24">
      <div className="max-w-lg mx-auto px-3 sm:px-4 pt-6">
        <div className="flex items-center gap-3 mb-6">
          {step === 'pay' ? (
            <button onClick={() => setStep('form')} className="p-2 -ml-2 text-white hover:bg-zinc-800 rounded-lg transition">
              <ArrowLeft className="w-5 h-5" />
            </button>
          ) : null}
          <div className="flex-1 min-w-0">
            <h1 className="text-white text-xl font-bold truncate">{settings.salon_name}</h1>
            <p className="text-zinc-500 text-xs truncate">{settings.welcome_message}</p>
          </div>
        </div>

        {step === 'form' && (
          <div className="space-y-5">
            <div>
              <label className="text-white text-sm font-semibold mb-2 flex items-center gap-2">
                <Sparkles className="w-4 h-4" /> Choisissez votre service
              </label>
              <div className="grid gap-2">
                {(settings.event_services || []).map((srv) => (
                  <button
                    key={srv.id}
                    onClick={() => setForm(prev => ({ ...prev, eventService: srv }))}
                    className={`text-left p-4 rounded-xl border-2 transition ${
                      form.eventService?.id === srv.id
                        ? 'border-white bg-zinc-800'
                        : 'border-zinc-700 bg-zinc-900 hover:border-zinc-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex-1 min-w-0">
                        <p className="text-white font-bold text-sm break-words">{srv.name}</p>
                        {srv.description && (
                          <p className="text-zinc-400 text-xs mt-0.5 break-words">{srv.description}</p>
                        )}
                      </div>
                      <p className="text-white font-black text-base flex-shrink-0">{formatCFA(srv.price)}</p>
                    </div>
                  </button>
                ))}
              </div>
              {errors.eventService && <p className="text-red-400 text-xs mt-1">{errors.eventService}</p>}
            </div>

            {barbers.length > 0 && (
              <div>
                <label className="text-white text-sm font-semibold mb-2 flex items-center gap-2">
                  <User className="w-4 h-4" /> Choisissez votre coiffeur
                </label>
                <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-2 gap-2">
                  {barbers.map((b) => {
                    const working = !form.date || isBarberWorkingOnDate(b, settings.opening_hours || {}, form.date);
                    const isSelected = form.barberId === b.id;

                    return (
                      <button
                        key={b.id}
                        onClick={() => setForm(prev => ({
                          ...prev,
                          barberId: b.id,
                          barberName: b.name,
                          time: '',
                        }))}
                        className={`relative flex items-center gap-2 p-3 rounded-xl border-2 transition text-left ${
                          isSelected
                            ? working
                              ? 'border-white bg-zinc-800'
                              : 'border-amber-500 bg-amber-950/30'
                            : working
                              ? 'border-zinc-700 bg-zinc-900 hover:border-zinc-500'
                              : 'border-zinc-800 bg-zinc-900/50 opacity-60'
                        }`}
                      >
                        <div className="w-10 h-10 rounded-full bg-zinc-700 overflow-hidden flex-shrink-0">
                          {b.photo ? (
                            <img src={b.photo} alt={b.name} className="w-full h-full object-cover" />
                          ) : (
                            <div className="w-full h-full flex items-center justify-center">
                              <User className="w-5 h-5 text-zinc-500" />
                            </div>
                          )}
                        </div>
                        <div className="min-w-0">
                          <p className={`text-xs font-semibold break-words ${isSelected ? 'text-white' : working ? 'text-white' : 'text-zinc-500'}`}>
                            {b.name}
                          </p>
                          {!working && (
                            <p className="text-[10px] text-amber-400 font-medium mt-0.5">
                              Indisponible ce jour
                            </p>
                          )}
                          {isSelected && working && (
                            <p className="text-[10px] text-green-400 font-medium mt-0.5">
                              Sélectionné
                            </p>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
                {errors.barberId && <p className="text-red-400 text-xs mt-1">{errors.barberId}</p>}
              </div>
            )}

            <div>
              <label className="text-white text-sm font-semibold mb-2 flex items-center gap-2">
                <Calendar className="w-4 h-4" /> Date du rendez-vous
              </label>
              <input
                type="date"
                min={todayISO}
                max={maxDateISO}
                value={form.date}
                onChange={(e) => setForm(prev => ({ ...prev, date: e.target.value, time: '' }))}
                className="w-full min-h-[52px] bg-zinc-900 border-2 border-zinc-700 text-white rounded-xl px-4 py-3 text-base sm:text-sm appearance-none focus:outline-none focus:border-white transition"
                style={{ WebkitAppearance: 'none' }}
              />
              {errors.date && <p className="text-red-400 text-xs mt-1">{errors.date}</p>}
            </div>

            {/* ✅ Message si le coiffeur sélectionné est indisponible à cette date */}
            {form.date && selectedBarber && barberUnavailable && (
              <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-4 flex items-start gap-3">
                <AlertCircle className="w-5 h-5 text-amber-400 flex-shrink-0 mt-0.5" />
                <div className="flex-1 min-w-0">
                  <p className="text-amber-300 text-sm font-semibold">
                    {selectedBarber.name} n'est pas disponible à cette date
                  </p>
                  <p className="text-amber-200/80 text-xs mt-1">
                    Changez de date ou choisissez un autre coiffeur.
                  </p>
                </div>
              </div>
            )}

            {/* ✅ Créneaux affichés dès que date est choisie et coiffeur disponible */}
            {form.date && !barberUnavailable && (
              <div>
                <div className="flex items-center justify-between mb-2">
                  <label className="text-white text-sm font-semibold flex items-center gap-2">
                    <Clock className="w-4 h-4" /> Heure
                  </label>
                  <button
                    onClick={() => refreshSlots(false)}
                    disabled={loadingSlots}
                    className="text-zinc-400 hover:text-white text-xs flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3 h-3 ${loadingSlots ? 'animate-spin' : ''}`} /> Actualiser
                  </button>
                </div>

                {loadingSlots ? (
                  <div className="flex justify-center py-6">
                    <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-white" />
                  </div>
                ) : noSlots ? (
                  <div className="bg-yellow-500/10 border border-yellow-500/40 rounded-xl p-4 text-center">
                    <XCircle className="w-6 h-6 text-yellow-400 mx-auto mb-2" />
                    <p className="text-yellow-300 text-sm">
                      Aucun créneau disponible pour cette date
                      {form.barberId ? ' avec ce coiffeur' : ''}.
                    </p>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                    {allSlots.map((slot) => {
                      const isBooked = bookedSlots.includes(slot);
                      return (
                        <button
                          key={slot}
                          disabled={isBooked}
                          onClick={() => setForm(prev => ({ ...prev, time: slot }))}
                          className={`min-h-[44px] py-2.5 rounded-lg text-sm font-semibold transition ${
                            isBooked
                              ? 'bg-zinc-800 text-zinc-600 cursor-not-allowed line-through'
                              : form.time === slot
                                ? 'bg-white text-black'
                                : 'bg-zinc-800 text-white hover:bg-zinc-700'
                          }`}
                        >
                          {slot}
                        </button>
                      );
                    })}
                  </div>
                )}
                {errors.time && <p className="text-red-400 text-xs mt-1">{errors.time}</p>}
              </div>
            )}

            <div>
              <label className="text-white text-sm font-semibold mb-2 flex items-center gap-2">
                <User className="w-4 h-4" /> Vos informations
              </label>
              <div className="space-y-2">
                <input
                  type="text"
                  placeholder="Nom complet"
                  value={form.client_name}
                  onChange={(e) => setForm(prev => ({ ...prev, client_name: e.target.value }))}
                  className="w-full min-h-[48px] bg-zinc-900 border-2 border-zinc-700 text-white rounded-xl px-4 py-3 text-base sm:text-sm focus:outline-none focus:border-white transition placeholder:text-zinc-600"
                />
                {errors.client_name && <p className="text-red-400 text-xs">{errors.client_name}</p>}
                <input
                  type="tel"
                  placeholder="Téléphone (ex: 77 000 00 00, 70..., 76...)"
                  value={form.client_phone}
                  onChange={(e) => {
                    setForm(prev => ({ ...prev, client_phone: e.target.value }));
                    if (errors.client_phone) setErrors(prev => ({ ...prev, client_phone: undefined }));
                  }}
                  className={`w-full min-h-[48px] bg-zinc-900 border-2 rounded-xl px-4 py-3 text-base sm:text-sm focus:outline-none transition placeholder:text-zinc-600 ${
                    errors.client_phone ? 'border-red-500 focus:border-red-400' : 'border-zinc-700 focus:border-white'
                  }`}
                />
                {errors.client_phone && <p className="text-red-400 text-xs">{errors.client_phone}</p>}
                <p className="text-zinc-500 text-[11px]">Tous les numéros sont acceptés (77, 78, 70, 75, 76, etc.).</p>
                <textarea
                  placeholder="Note (optionnel)"
                  value={form.note}
                  onChange={(e) => setForm(prev => ({ ...prev, note: e.target.value }))}
                  rows={2}
                  className="w-full bg-zinc-900 border-2 border-zinc-700 text-white rounded-xl px-4 py-3 text-base sm:text-sm focus:outline-none focus:border-white transition placeholder:text-zinc-600 resize-none"
                />
              </div>
            </div>

            {submitError && (
              <div className="bg-red-500/20 border border-red-500 rounded-xl p-4 text-red-300 text-sm">
                {submitError}
              </div>
            )}

            <button
              onClick={goToPayment}
              disabled={isDisabled}
              className="w-full min-h-[52px] bg-white text-black font-bold py-4 rounded-xl text-base hover:bg-zinc-200 transition disabled:opacity-30 disabled:cursor-not-allowed"
            >
              Continuer vers le paiement
            </button>
          </div>
        )}

        {step === 'pay' && form.eventService && (
          <div className="space-y-5">
            <div className="bg-zinc-900 border-2 border-zinc-700 rounded-xl p-4 space-y-3">
              <p className="text-zinc-400 text-xs uppercase tracking-wider">Récapitulatif</p>
              <div className="flex items-center justify-between gap-3">
                <span className="text-white text-sm break-words">{form.eventService.name}</span>
                <span className="text-white font-bold text-base flex-shrink-0">{formatCFA(form.eventService.price)}</span>
              </div>
              {form.barberName && (
                <div className="flex items-center justify-between gap-3">
                  <span className="text-zinc-400 text-sm">Coiffeur</span>
                  <span className="text-white text-sm">{form.barberName}</span>
                </div>
              )}
              <div className="flex items-center justify-between gap-3">
                <span className="text-zinc-400 text-sm">Date</span>
                <span className="text-white text-sm">{form.date} à {form.time}</span>
              </div>
            </div>

            <div>
              <label className="text-white text-sm font-semibold mb-2 flex items-center gap-2">
                <Phone className="w-4 h-4" /> Méthode de paiement
              </label>
              <div className="grid grid-cols-2 gap-2">
                {[
                  { id: 'wave', label: 'Wave' },
                  { id: 'orange_money', label: 'Orange Money' },
                ].map((m) => (
                  <button
                    key={m.id}
                    onClick={() => setForm(prev => ({ ...prev, paymentMethod: m.id as any }))}
                    className={`min-h-[48px] py-3 rounded-xl border-2 font-bold text-sm transition ${
                      form.paymentMethod === m.id
                        ? 'border-white bg-zinc-800 text-white'
                        : 'border-zinc-700 bg-zinc-900 text-zinc-400 hover:border-zinc-500'
                    }`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>

            {submitError && (
              <div className="bg-red-500/20 border border-red-500 rounded-xl p-4 text-red-300 text-sm">
                {submitError}
              </div>
            )}

            <div className="bg-zinc-900 border-2 border-zinc-700 rounded-xl p-4 flex items-center justify-between gap-3">
              <span className="text-zinc-400 text-sm">Total à payer</span>
              <span className="text-white text-xl font-bold flex-shrink-0">{formatCFA(form.eventService.price)}</span>
            </div>

            <button
              onClick={handlePay}
              disabled={submitting || !form.paymentMethod}
              className="w-full min-h-[52px] bg-white text-black font-bold py-4 rounded-xl text-base hover:bg-zinc-200 transition disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center gap-2"
            >
              {submitting ? (
                <><Loader className="w-4 h-4 animate-spin" /> Traitement...</>
              ) : (
                <>Payer {formatCFA(form.eventService.price)}</>
              )}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}