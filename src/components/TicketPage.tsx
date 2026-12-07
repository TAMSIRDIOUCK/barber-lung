// src/components/TicketPage.tsx
import { useState, useEffect } from 'react';
import { QrCode, Download, Home, Scissors } from 'lucide-react';
import { supabase } from '../lib/supabase';
import QRCode from 'qrcode';

interface TicketPageProps {
  ticketNumber: string;
}

export function TicketPage({ ticketNumber }: TicketPageProps) {
  const [loading, setLoading] = useState(true);
  const [booking, setBooking] = useState<any>(null);
  const [qrCodeUrl, setQrCodeUrl] = useState('');
  const [notFound, setNotFound] = useState(false);

  useEffect(() => {
    const loadTicket = async () => {
      setLoading(true);
      try {
        const { data, error } = await supabase
          .from('bookings')
          .select('*')
          .eq('ticket_number', ticketNumber)
          .maybeSingle();

        if (error || !data) {
          setNotFound(true);
          return;
        }

        setBooking(data);

        // Générer le QR Code
        const qrData = JSON.stringify({
          booking_id: data.id,
          ticket_number: data.ticket_number,
          service: data.service_name,
          date: data.booking_date,
          time: data.booking_time,
          client: data.client_name,
          price: data.service_price,
        });

        const qr = await QRCode.toDataURL(qrData.slice(0, 200), {
          width: 400,
          margin: 2,
          errorCorrectionLevel: 'M',
          color: { dark: '#000000', light: '#FFFFFF' },
        });

        setQrCodeUrl(qr);
      } catch (err) {
        console.error('Erreur chargement ticket:', err);
        setNotFound(true);
      } finally {
        setLoading(false);
      }
    };

    loadTicket();
  }, [ticketNumber]);

  const downloadQR = () => {
    if (!qrCodeUrl || !booking) return;
    const link = document.createElement('a');
    link.href = qrCodeUrl;
    link.download = `ticket-${booking.ticket_number}.png`;
    link.click();
  };

  const formatCFA = (v: number) => v.toLocaleString('fr-FR') + ' CFA';

  if (loading) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center">
        <div className="animate-spin rounded-full h-10 w-10 border-b-2 border-white" />
      </div>
    );
  }

  if (notFound || !booking) {
    return (
      <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
        <div className="text-center max-w-sm">
          <Scissors className="w-16 h-16 text-zinc-700 mx-auto mb-4" />
          <h2 className="text-white text-2xl font-bold mb-2">Ticket introuvable</h2>
          <p className="text-zinc-500 text-sm">Ce ticket n'existe pas ou a été annulé.</p>
          <button
            onClick={() => { window.location.href = '/'; }}
            className="mt-6 bg-white text-black px-6 py-3 rounded-xl font-bold"
          >
            Retour à l'accueil
          </button>
        </div>
      </div>
    );
  }

  const dateFmt = new Date(booking.booking_date).toLocaleDateString('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric',
  });

  return (
    <div className="min-h-screen bg-zinc-950 flex items-center justify-center p-4">
      <div className="max-w-sm w-full">
        <div className="bg-white rounded-2xl overflow-hidden shadow-2xl">
          {/* En-tête */}
          <div className="bg-black text-white text-center py-6 px-4">
            <div className="text-2xl font-black tracking-widest">LE COUPE</div>
            <div className="inline-block mt-3 border-2 border-white px-4 py-2 text-lg font-black tracking-widest">
              {booking.ticket_number}
            </div>
          </div>

          {/* Corps */}
          <div className="px-6 py-5 space-y-4">
            <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-center">
              <p className="text-green-700 text-lg font-semibold">✅ Ticket valide</p>
              <p className="text-green-600 text-xs mt-1">Présentez ce QR Code au salon</p>
            </div>

            {qrCodeUrl && (
              <div className="bg-white rounded-xl p-4 text-center border-2 border-blue-300 shadow-lg">
                <div className="flex items-center justify-center gap-2 mb-2">
                  <QrCode className="w-5 h-5 text-blue-600" />
                  <p className="text-xs font-semibold text-blue-600">QR Code à scanner</p>
                </div>
                <img
                  src={qrCodeUrl}
                  alt="QR Code"
                  className="w-64 h-64 mx-auto border-2 border-blue-300 rounded-lg"
                />
              </div>
            )}

            <hr className="border-dashed border-zinc-300" />

            <div>
              <p className="text-[10px] tracking-widest text-zinc-500 uppercase">Service</p>
              <p className="font-black text-base mt-0.5">{booking.service_name}</p>
              <p className="text-zinc-500 text-sm">{booking.service_price?.toLocaleString()} CFA</p>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div>
                <p className="text-[10px] tracking-widest text-zinc-500 uppercase">Date</p>
                <p className="font-bold text-sm">{dateFmt}</p>
              </div>
              <div>
                <p className="text-[10px] tracking-widest text-zinc-500 uppercase">Heure</p>
                <p className="font-bold text-sm">{booking.booking_time}</p>
              </div>
            </div>

            <div>
              <p className="text-[10px] tracking-widest text-zinc-500 uppercase">Client</p>
              <p className="font-bold text-sm">{booking.client_name}</p>
              <p className="text-zinc-500 text-xs">{booking.client_phone}</p>
            </div>

            <button
              onClick={downloadQR}
              className="w-full bg-black text-white py-3 rounded-xl font-semibold text-sm hover:bg-zinc-800 transition flex items-center justify-center gap-2"
            >
              <Download className="w-4 h-4" /> Télécharger le QR Code
            </button>

            <button
              onClick={() => { window.location.href = '/'; }}
              className="w-full border-2 border-black text-black py-3 rounded-xl font-semibold text-sm hover:bg-black hover:text-white transition flex items-center justify-center gap-2"
            >
              <Home className="w-4 h-4" /> Retour à l'accueil
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}