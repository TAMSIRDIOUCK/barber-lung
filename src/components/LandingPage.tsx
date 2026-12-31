// src/components/LandingPage.tsx
import { useEffect, useState } from 'react';
import {
  Scissors, TrendingUp, DollarSign, Users, Printer, Check, ChevronDown,
  Download, Smartphone, Apple, Chrome, X, ArrowRight, CalendarCheck,
  BarChart3, Store, Sparkles, Zap,
} from 'lucide-react';
import { BarberChair3D } from './Authpage';

interface LandingPageProps {
  onGetStarted: () => void;
  onBack?: () => void;
  initialScreen?: 'login' | 'register' | null;
}

function isIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
}
function isMacDesktop() {
  return /Macintosh|MacIntel/i.test(navigator.userAgent) && navigator.maxTouchPoints === 0;
}
function isStandalone() {
  return window.matchMedia('(display-mode: standalone)').matches ||
    (window.navigator as any).standalone === true;
}

function InstallGuide({ platform, onClose }: { platform: 'ios' | 'mac'; onClose: () => void }) {
  const steps = platform === 'ios'
    ? [
        ['Partager', 'Dans Safari, touchez l’icône de partage en bas de l’écran.'],
        ['Sur l’écran d’accueil', 'Faites défiler les options puis choisissez « Sur l’écran d’accueil ».'],
        ['Ajouter', 'Confirmez : LE COUPE apparaîtra sur votre écran d’accueil.'],
      ]
    : [
        ['Ouvrir le menu', 'Dans Chrome ou Edge, ouvrez le menu en haut à droite.'],
        ['Installer LE COUPE', 'Choisissez « Installer LE COUPE » ou « Installer la page comme application » si proposé.'],
        ['Confirmer', 'L’application s’ouvrira ensuite dans sa propre fenêtre.'],
      ];

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/80 px-4 backdrop-blur-sm" onClick={onClose}>
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-white/10 bg-zinc-900 shadow-2xl" onClick={e => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
          <div>
            <p className="font-bold text-white">Installer LE COUPE</p>
            <p className="text-xs text-zinc-500">{platform === 'ios' ? 'iPhone / iPad · Safari' : 'Mac · Chrome / Edge'}</p>
          </div>
          <button onClick={onClose} className="rounded-full bg-white/10 p-2 text-zinc-300"><X className="h-4 w-4" /></button>
        </div>
        <div className="space-y-5 p-5">
          {steps.map(([title, detail], i) => (
            <div key={title} className="flex gap-4">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-yellow-300 font-black text-black">{i + 1}</span>
              <div><p className="text-sm font-bold text-white">{title}</p><p className="mt-1 text-sm leading-6 text-zinc-400">{detail}</p></div>
            </div>
          ))}
        </div>
        <p className="border-t border-white/10 px-5 py-4 text-xs text-zinc-500">L’installation ajoute un raccourci sur votre appareil. Vous pouvez aussi utiliser LE COUPE depuis votre navigateur.</p>
      </div>
    </div>
  );
}

export function LandingPage({ onGetStarted, onBack, initialScreen }: LandingPageProps) {
  const [faqOpen, setFaqOpen] = useState<number | null>(0);
  const [deferredPrompt, setDeferredPrompt] = useState<any>(null);
  const [installable, setInstallable] = useState(false);
  const [installed, setInstalled] = useState(false);
  const [guide, setGuide] = useState<'ios' | 'mac' | null>(null);
  const [isIOSDevice, setIsIOSDevice] = useState(false);
  const [isMacDevice, setIsMacDevice] = useState(false);
  const [showAuthButtons, setShowAuthButtons] = useState(false);

  useEffect(() => {
    setIsIOSDevice(isIOS());
    setIsMacDevice(isMacDesktop());
    setShowAuthButtons(!!initialScreen);
    setInstalled(isStandalone());

    const beforeInstall = (event: Event) => {
      event.preventDefault();
      setDeferredPrompt(event);
      setInstallable(true);
    };
    const appInstalled = () => {
      setInstalled(true);
      setInstallable(false);
    };
    window.addEventListener('beforeinstallprompt', beforeInstall);
    window.addEventListener('appinstalled', appInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', beforeInstall);
      window.removeEventListener('appinstalled', appInstalled);
    };
  }, [initialScreen]);

  const handleInstall = async () => {
    if (isIOSDevice) return setGuide('ios');
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const choice = await deferredPrompt.userChoice;
      if (choice?.outcome === 'accepted') setInstalled(true);
      setDeferredPrompt(null);
      setInstallable(false);
      return;
    }
    if (isMacDevice) return setGuide('mac');
    document.getElementById('installation')?.scrollIntoView({ behavior: 'smooth' });
  };

  const features = [
    { Icon: Scissors, title: 'Services et encaissements', text: 'Enregistrez rapidement les coupes, teintures et soins.' },
    { Icon: CalendarCheck, title: 'Réservations', text: 'Organisez les rendez-vous et facilitez les réservations des clients.' },
    { Icon: BarChart3, title: 'Suivi des revenus', text: 'Consultez vos résultats par jour, semaine, mois ou année.' },
    { Icon: DollarSign, title: 'Dépenses et bénéfices', text: 'Suivez les dépenses et comprenez ce que votre activité rapporte.' },
    { Icon: Users, title: 'Gestion de l’équipe', text: 'Retrouvez les profils et les performances de vos coiffeurs.' },
    { Icon: Printer, title: 'Tickets et historique', text: 'Gardez une trace des opérations et imprimez les tickets.' },
  ];

  const faqs = [
    ['À qui s’adresse LE COUPE ?', 'LE COUPE accompagne les salons de coiffure et les barbers indépendants qui souhaitent mieux organiser leur activité.'],
    ['Puis-je utiliser LE COUPE sur téléphone ?', 'Oui. Le site est adapté aux téléphones, tablettes et ordinateurs. Vous pouvez aussi l’installer comme application lorsque votre navigateur le permet.'],
    ['Quelle est la différence entre Barber et Salon ?', 'Le profil Barber donne accès à l’accueil et aux réservations. Le profil Salon donne accès aux outils complets de gestion, selon son abonnement.'],
    ['Comment payer mon abonnement ?', 'Les moyens de paiement proposés comprennent Wave et Orange Money au Sénégal.'],
    ['Mes informations sont-elles privées ?', 'Les espaces et les données des utilisateurs sont protégés par les règles de sécurité de la plateforme.'],
    ['Puis-je arrêter mon abonnement ?', 'Vous pouvez demander l’arrêt ou le non-renouvellement de votre abonnement selon les conditions de votre offre.'],
  ];

  return (
    <div className="min-h-screen overflow-hidden bg-[#080809] text-white selection:bg-yellow-300 selection:text-black">
      {guide && <InstallGuide platform={guide} onClose={() => setGuide(null)} />}

      <nav className="fixed inset-x-0 top-0 z-50 border-b border-white/10 bg-black/75 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-4 sm:px-6">
          <a href="#accueil" className="flex items-center gap-3">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-white text-black"><Scissors className="h-5 w-5" /></span>
            <span className="text-sm font-black tracking-[0.22em]">LE COUPE</span>
          </a>
          <div className="hidden items-center gap-7 text-sm text-zinc-400 md:flex">
            <a href="#fonctionnalites" className="hover:text-white">Fonctionnalités</a>
            <a href="#offres" className="hover:text-white">Offres</a>
            <a href="#faq" className="hover:text-white">Questions</a>
          </div>
          <div className="flex items-center gap-3">
            {onBack && <button onClick={onBack} className="text-sm text-zinc-400 hover:text-white">← Retour</button>}
            {!showAuthButtons && <button onClick={onGetStarted} className="rounded-full bg-white px-5 py-2.5 text-xs font-extrabold text-black hover:bg-yellow-200 sm:text-sm">Connexion <ArrowRight className="ml-1 inline h-4 w-4" /></button>}
          </div>
        </div>
      </nav>

      <main id="accueil">
        <section className="relative mx-auto grid min-h-[720px] max-w-7xl items-center gap-5 px-4 pb-14 pt-24 sm:px-6 lg:grid-cols-2 lg:pt-28">
          <div className="pointer-events-none absolute -left-40 top-24 h-96 w-96 rounded-full bg-yellow-400/10 blur-[120px]" />
          <div className="relative z-10 py-10 text-center lg:text-left">
            <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-yellow-300/20 bg-yellow-300/10 px-4 py-2 text-xs font-semibold text-yellow-200">
              <span className="h-2 w-2 animate-pulse rounded-full bg-yellow-300" /> La gestion pensée pour les barbers et salons
            </div>
            <h1 className="mx-auto max-w-3xl text-5xl font-black leading-[0.98] tracking-[-0.055em] sm:text-6xl lg:mx-0 lg:text-7xl">
              Votre salon.<br /><span className="text-yellow-300">Mieux organisé.</span><br />Plus de visibilité.
            </h1>
            <p className="mx-auto mt-7 max-w-xl text-base leading-8 text-zinc-400 sm:text-lg lg:mx-0">
              Gérez vos services, vos réservations et vos résultats depuis un seul espace simple à utiliser, sur téléphone ou ordinateur.
            </p>
            <div className="mt-9 flex flex-col justify-center gap-3 sm:flex-row lg:justify-start">
              <button onClick={onGetStarted} className="rounded-2xl bg-yellow-300 px-7 py-4 text-sm font-black text-black shadow-lg shadow-yellow-300/10 transition hover:-translate-y-1 hover:bg-yellow-200">
                Commencer gratuitement <ArrowRight className="ml-2 inline h-4 w-4" />
              </button>
              <a href="#fonctionnalites" className="rounded-2xl border border-white/15 bg-white/5 px-7 py-4 text-sm font-bold hover:bg-white/10">Découvrir la plateforme</a>
            </div>
            <div className="mt-9 flex flex-wrap justify-center gap-5 text-xs text-zinc-500 lg:justify-start">
              <span><Check className="mr-1 inline h-4 w-4 text-yellow-300" /> Mobile et ordinateur</span>
              <span><Check className="mr-1 inline h-4 w-4 text-yellow-300" /> Interface simple</span>
              <span><Check className="mr-1 inline h-4 w-4 text-yellow-300" /> Sénégal</span>
            </div>
          </div>

          <div className="relative mx-auto w-full max-w-[580px]">
            <div className="absolute inset-10 rounded-full bg-yellow-300/10 blur-[90px]" />
            <div className="relative overflow-hidden rounded-[2rem] border border-white/10 bg-gradient-to-b from-zinc-900/80 to-black/40 shadow-[0_30px_100px_rgba(0,0,0,0.5)]">
              <div className="flex items-center justify-between border-b border-white/10 px-5 py-4">
                <div><p className="text-[10px] font-bold uppercase tracking-[0.25em] text-zinc-500">LE COUPE</p><p className="mt-1 text-sm font-semibold">Le savoir-faire, avec une meilleure gestion.</p></div>
                <span className="rounded-full border border-yellow-300/20 bg-yellow-300/10 px-3 py-1 text-[10px] font-bold text-yellow-200">360° 3D</span>
              </div>
              <BarberChair3D />
              <div className="grid grid-cols-3 gap-2 border-t border-white/10 p-4">
                <div className="rounded-xl bg-white/[0.04] p-3 text-center"><Scissors className="mx-auto h-4 w-4 text-yellow-300" /><p className="mt-2 text-[10px] text-zinc-300">Services</p></div>
                <div className="rounded-xl bg-white/[0.04] p-3 text-center"><CalendarCheck className="mx-auto h-4 w-4 text-yellow-300" /><p className="mt-2 text-[10px] text-zinc-300">Réservations</p></div>
                <div className="rounded-xl bg-white/[0.04] p-3 text-center"><TrendingUp className="mx-auto h-4 w-4 text-yellow-300" /><p className="mt-2 text-[10px] text-zinc-300">Résultats</p></div>
              </div>
            </div>
            <div className="absolute -bottom-5 -left-2 hidden rounded-2xl border border-white/10 bg-zinc-900/95 px-4 py-3 shadow-xl sm:block">
              <p className="text-xs font-bold"><Sparkles className="mr-1 inline h-4 w-4 text-yellow-300" /> Simple au quotidien</p>
              <p className="mt-1 text-[10px] text-zinc-500">Votre activité au même endroit</p>
            </div>
          </div>
        </section>

        <section className="border-y border-white/5 bg-white/[0.025] px-4 py-7">
          <div className="mx-auto flex max-w-5xl flex-wrap justify-center gap-x-10 gap-y-4 text-xs font-semibold text-zinc-400">
            <span><Smartphone className="mr-2 inline h-4 w-4 text-yellow-300" />Téléphone</span>
            <span><Apple className="mr-2 inline h-4 w-4 text-yellow-300" />iPhone</span>
            <span><Chrome className="mr-2 inline h-4 w-4 text-yellow-300" />Navigateur</span>
            <span><Store className="mr-2 inline h-4 w-4 text-yellow-300" />Salon et Barber</span>
          </div>
        </section>

        <section id="fonctionnalites" className="scroll-mt-24 px-4 py-20 sm:py-28">
          <div className="mx-auto max-w-7xl">
            <div className="mx-auto mb-12 max-w-2xl text-center">
              <p className="text-xs font-black uppercase tracking-[0.3em] text-yellow-300">Tout au même endroit</p>
              <h2 className="mt-4 text-3xl font-black sm:text-5xl">Concentrez-vous sur votre métier.</h2>
              <p className="mt-5 text-sm leading-7 text-zinc-400 sm:text-base">Gardez une vision claire de votre activité sans multiplier les cahiers et les calculs.</p>
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {features.map(({ Icon, title, text }, i) => (
                <article key={title} className="group rounded-3xl border border-white/10 bg-gradient-to-br from-zinc-900 to-zinc-950 p-6 transition hover:-translate-y-1 hover:border-yellow-300/30">
                  <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-yellow-300/20 bg-yellow-300/10 text-yellow-300 group-hover:bg-yellow-300 group-hover:text-black"><Icon className="h-5 w-5" /></div>
                  <p className="mt-6 text-[10px] font-bold tracking-[0.2em] text-zinc-600">0{i + 1}</p>
                  <h3 className="mt-2 text-lg font-bold">{title}</h3>
                  <p className="mt-3 text-sm leading-7 text-zinc-400">{text}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        <section className="px-4 pb-20">
          <div className="mx-auto grid max-w-6xl items-center gap-8 rounded-[2rem] border border-white/10 bg-gradient-to-br from-zinc-900 to-yellow-300/[0.06] p-7 sm:p-12 lg:grid-cols-2">
            <div><p className="text-xs font-black uppercase tracking-[0.25em] text-yellow-300">Deux profils</p><h2 className="mt-4 text-3xl font-black sm:text-4xl">Une formule adaptée à votre activité.</h2><p className="mt-5 text-sm leading-7 text-zinc-400">Que vous travailliez seul ou avec une équipe, choisissez le profil qui correspond à votre façon de travailler.</p></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-2xl border border-purple-300/20 bg-purple-300/[0.06] p-5"><Scissors className="h-6 w-6 text-purple-300" /><h3 className="mt-4 font-bold">Barber indépendant</h3><p className="mt-2 text-sm leading-6 text-zinc-400">Un espace pour gérer votre activité et vos réservations.</p></div>
              <div className="rounded-2xl border border-yellow-300/20 bg-yellow-300/[0.06] p-5"><Users className="h-6 w-6 text-yellow-300" /><h3 className="mt-4 font-bold">Salon de coiffure</h3><p className="mt-2 text-sm leading-6 text-zinc-400">Des outils complets pour suivre les services, l’équipe et les finances.</p></div>
            </div>
          </div>
        </section>

        <section id="offres" className="scroll-mt-24 bg-[#0d0d0f] px-4 py-20 sm:py-28">
          <div className="mx-auto max-w-6xl">
            <div className="mx-auto mb-12 max-w-2xl text-center"><p className="text-xs font-black uppercase tracking-[0.3em] text-yellow-300">Nos offres</p><h2 className="mt-4 text-3xl font-black sm:text-5xl">Des tarifs clairs.</h2><p className="mt-4 text-sm text-zinc-400">Choisissez le forfait qui correspond à votre activité.</p></div>
            <div className="grid gap-5 lg:grid-cols-3">
              <article className="flex flex-col rounded-3xl border border-white/10 bg-zinc-950 p-6 sm:p-7">
                <span className="w-fit rounded-full bg-purple-300/10 px-3 py-1 text-[10px] font-black tracking-widest text-purple-200">BARBER</span><h3 className="mt-5 text-lg font-bold">Mensuel</h3><p className="mt-3 text-4xl font-black">2 000 <span className="text-base font-medium text-zinc-500">FCFA</span></p><p className="mt-1 text-xs text-zinc-500">par mois</p>
                <ul className="my-7 flex-1 space-y-3 text-sm text-zinc-300">{['Espace personnel', 'Accueil et réservations', 'Support Wave et Orange Money'].map(x => <li key={x}><Check className="mr-2 inline h-4 w-4 text-purple-300" />{x}</li>)}<li className="text-zinc-500">— Revenus et dépenses</li></ul>
                <button onClick={onGetStarted} className="w-full rounded-xl border border-white/15 bg-white/5 py-3 text-sm font-bold hover:bg-white/10">Choisir Barber</button>
              </article>
              <article className="relative flex flex-col rounded-3xl border border-purple-300/40 bg-gradient-to-b from-purple-300/[0.09] to-zinc-950 p-6 shadow-2xl shadow-purple-950/20 sm:p-7">
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-purple-300 px-4 py-1 text-[10px] font-black uppercase tracking-widest text-black">Offre annuelle</span><span className="mt-2 w-fit rounded-full bg-purple-300/10 px-3 py-1 text-[10px] font-black tracking-widest text-purple-200">BARBER</span><h3 className="mt-5 text-lg font-bold">Annuel</h3><p className="mt-3 text-4xl font-black">20 000 <span className="text-base font-medium text-zinc-500">FCFA</span></p><p className="mt-1 text-xs text-zinc-500">par an · environ 1 667 FCFA/mois</p>
                <ul className="my-7 flex-1 space-y-3 text-sm text-zinc-300">{['Tout le forfait Barber', 'Accueil et réservations', 'Support prioritaire'].map(x => <li key={x}><Check className="mr-2 inline h-4 w-4 text-purple-300" />{x}</li>)}<li className="text-zinc-500">— Revenus et dépenses</li></ul>
                <button onClick={onGetStarted} className="w-full rounded-xl bg-purple-300 py-3 text-sm font-black text-black hover:bg-purple-200">Choisir Barber annuel</button>
              </article>
              <article className="flex flex-col rounded-3xl border border-yellow-300/30 bg-gradient-to-b from-yellow-300/[0.07] to-zinc-950 p-6 sm:p-7">
                <span className="w-fit rounded-full bg-yellow-300/10 px-3 py-1 text-[10px] font-black tracking-widest text-yellow-200">SALON</span><h3 className="mt-5 text-lg font-bold">Gestion complète</h3><p className="mt-3 text-4xl font-black">5 000 <span className="text-base font-medium text-zinc-500">FCFA</span></p><p className="mt-1 text-xs text-zinc-500">par mois · ou 50 000 FCFA/an</p>
                <ul className="my-7 flex-1 space-y-3 text-sm text-zinc-300">{['Accès complet à la plateforme', 'Services et transactions', 'Revenus et dépenses', 'Gestion de l’équipe', 'Réservations et tickets'].map(x => <li key={x}><Check className="mr-2 inline h-4 w-4 text-yellow-300" />{x}</li>)}</ul>
                <button onClick={onGetStarted} className="w-full rounded-xl bg-yellow-300 py-3 text-sm font-black text-black hover:bg-yellow-200">Choisir Salon</button>
              </article>
            </div>
            <p className="mt-6 text-center text-xs text-zinc-600">Les fonctionnalités accessibles dépendent du profil et de l’abonnement actif.</p>
          </div>
        </section>

        <section id="installation" className="scroll-mt-24 px-4 py-20">
          <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-8 rounded-[2rem] border border-white/10 bg-gradient-to-r from-zinc-900 to-zinc-950 p-7 text-center sm:p-10 lg:flex-row lg:text-left">
            <div className="max-w-xl"><p className="text-xs font-black uppercase tracking-[0.25em] text-yellow-300">Toujours à portée de main</p><h2 className="mt-3 text-2xl font-black sm:text-3xl">Utilisez LE COUPE comme une application.</h2><p className="mt-3 text-sm leading-7 text-zinc-400">Ajoutez un raccourci sur votre téléphone ou ordinateur pour retrouver votre espace plus facilement.</p>{installed && <p className="mt-3 text-xs font-semibold text-green-300"><Check className="mr-1 inline h-4 w-4" /> Application installée sur cet appareil.</p>}{!installed && !installable && <p className="mt-3 text-xs text-zinc-600">L’option dépend du navigateur utilisé.</p>}</div>
            <button onClick={handleInstall} className="shrink-0 rounded-2xl bg-green-500 px-7 py-4 text-sm font-black text-black transition hover:-translate-y-1 hover:bg-green-400"><Download className="mr-2 inline h-5 w-5" />Installer LE COUPE <Zap className="ml-2 inline h-4 w-4" /></button>
          </div>
        </section>

        <section id="faq" className="scroll-mt-24 px-4 py-20 sm:py-24">
          <div className="mx-auto max-w-3xl"><div className="mb-10 text-center"><p className="text-xs font-black uppercase tracking-[0.3em] text-yellow-300">Besoin de précisions ?</p><h2 className="mt-4 text-3xl font-black sm:text-4xl">Questions fréquentes.</h2></div>
            <div className="space-y-3">{faqs.map(([q, a], i) => <div key={q} className="overflow-hidden rounded-2xl border border-white/10 bg-zinc-900/70"><button onClick={() => setFaqOpen(faqOpen === i ? null : i)} className="flex w-full items-center justify-between gap-4 px-5 py-5 text-left"><span className="text-sm font-bold sm:text-base">{q}</span><ChevronDown className={`h-5 w-5 shrink-0 text-zinc-500 transition ${faqOpen === i ? 'rotate-180 text-yellow-300' : ''}`} /></button>{faqOpen === i && <p className="border-t border-white/10 px-5 py-4 text-sm leading-7 text-zinc-400">{a}</p>}</div>)}</div>
          </div>
        </section>

        <section className="px-4 pb-20"><div className="mx-auto max-w-5xl rounded-[2rem] border border-yellow-300/20 bg-gradient-to-br from-yellow-300/10 via-zinc-900 to-zinc-950 px-6 py-14 text-center sm:px-12"><p className="text-xs font-black uppercase tracking-[0.3em] text-yellow-300">Passez à une gestion plus simple</p><h2 className="mx-auto mt-4 max-w-2xl text-3xl font-black sm:text-5xl">Prêt à faire évoluer votre activité ?</h2><p className="mx-auto mt-5 max-w-xl text-sm leading-7 text-zinc-400">Créez votre espace LE COUPE et découvrez les outils conçus pour votre quotidien.</p><button onClick={onGetStarted} className="mt-8 rounded-2xl bg-white px-8 py-4 text-sm font-black text-black hover:-translate-y-1 hover:bg-yellow-200">Commencer maintenant <ArrowRight className="ml-2 inline h-4 w-4" /></button></div></section>
      </main>

      <footer className="border-t border-white/10 px-4 py-9"><div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 sm:flex-row"><div className="flex items-center gap-3"><span className="flex h-9 w-9 items-center justify-center rounded-xl bg-white text-black"><Scissors className="h-4 w-4" /></span><span className="text-xs font-black tracking-[0.22em]">LE COUPE</span></div><p className="text-center text-xs text-zinc-600">Salon de coiffure & Barber · Dakar, Sénégal</p><p className="text-xs text-zinc-700">© {new Date().getFullYear()} LE COUPE. Tous droits réservés.</p></div></footer>
    </div>
  );
}
