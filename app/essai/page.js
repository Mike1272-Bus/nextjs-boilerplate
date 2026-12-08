'use client';
import { useEffect, useRef, useState } from 'react';
import { Icone } from '../_ui/icones';

// Page de la pub : vidéo, problèmes réglés, cibles, prix, puis inscription avec tri automatique
const WA = '243831710181';
const VIDEO = process.env.NEXT_PUBLIC_ESSAI_VIDEO || '';
const PIXEL = process.env.NEXT_PUBLIC_META_PIXEL_ID || '';
const fbq = (...a) => { try { window.fbq && window.fbq(...a); } catch {} };

const post = async (action, body) => {
  const r = await fetch('/api/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ ok: false, erreur: 'Pas de connexion. Réessayez.' }));
};

const PROBLEMES = [
  ['stock', 'Le stock qui disparaît', 'Chaque vente retire l\'article du stock. Vous savez à tout moment ce qui reste, boutique par boutique.'],
  ['panier', 'Des ventes notées en 3 secondes', 'Le vendeur touche l\'article, le total se calcule tout seul. Plus de cahier.'],
  ['cloche', 'Plus de rupture surprise', 'L\'application vous prévient avant qu\'un article manque.'],
  ['rapport', 'Le compte rendu chaque soir', 'Ventes du jour, meilleur vendeur, articles à commander, directement sur WhatsApp.'],
  ['clients', 'Vos vendeurs sous contrôle', 'Chacun vend avec son code. Vous voyez qui vend, combien, et à quelle heure.']
];
const CIBLES = ['Boutiques et alimentations', 'Dépôts et grossistes', 'Bars, terrasses et restaurants', 'Cosmétiques et pharmacies', 'Habits et chaussures', 'Quincailleries'];
const TYPES = [['boutique', 'Boutique / alimentation'], ['depot', 'Dépôt / grossiste'], ['bar', 'Bar / restaurant / terrasse'], ['cosmetique', 'Cosmétiques / pharmacie'], ['habits', 'Habits / chaussures'], ['autre', 'Autre commerce'], ['aucun', 'Je n\'ai pas de commerce']];
const ARTICLES = [['moins_20', 'Moins de 20'], ['20_100', '20 à 100'], ['plus_100', 'Plus de 100']];
const PRIX = [['oui', 'Oui'], ['essayer', 'Je veux d\'abord essayer'], ['non', 'Non']];

function Choix({ options, value, onChange, nom }) {
  return <div className="lp-choix" role="radiogroup" aria-label={nom}>{options.map(([v, l]) =>
    <button type="button" key={v} role="radio" aria-checked={value === v} className={value === v ? 'on' : ''} onClick={() => onChange(v)}>{l}</button>)}</div>;
}

export default function Essai() {
  const [f, setF] = useState({ entreprise: '', responsable: '', whatsapp: '', type: '', articles: '', prix: '', site: '' });
  const [msg, setMsg] = useState(''); const [envoi, setEnvoi] = useState(false); const [res, setRes] = useState(null);
  const form = useRef(null);
  const set = k => e => setF({ ...f, [k]: e.target.value });

  useEffect(() => {
    if (!PIXEL || window.fbq) return;
    /* eslint-disable */
    !function (f, b, e, v, n, t, s) { if (f.fbq) return; n = f.fbq = function () { n.callMethod ? n.callMethod.apply(n, arguments) : n.queue.push(arguments) }; if (!f._fbq) f._fbq = n; n.push = n; n.loaded = !0; n.version = '2.0'; n.queue = []; t = b.createElement(e); t.async = !0; t.src = v; s = b.getElementsByTagName(e)[0]; s.parentNode.insertBefore(t, s) }(window, document, 'script', 'https://connect.facebook.net/en_US/fbevents.js');
    /* eslint-enable */
    window.fbq('init', PIXEL); window.fbq('track', 'PageView');
  }, []);

  const versForm = () => form.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  const envoyer = async e => {
    e.preventDefault(); setMsg('');
    if (!f.type || !f.articles || !f.prix) { setMsg('Répondez aux 3 questions pour continuer.'); return; }
    setEnvoi(true);
    const j = await post('essai_inscrire', f);
    setEnvoi(false);
    if (!j.ok) { setMsg(j.erreur || 'Une erreur est survenue. Réessayez.'); return; }
    fbq('track', 'Lead');
    if (j.qualifie) { fbq('track', 'CompleteRegistration'); try { localStorage.setItem('ma_login', JSON.stringify({ code: j.code, nom: j.nom })); } catch {} }
    setRes(j); window.scrollTo(0, 0);
  };

  if (res) return (
    <main className="lp">
      <section className="lp-hero court"><div className="lp-marque"><img src="/logo.png" alt="" />My automation</div>
        <h1>{res.qualifie ? 'Votre essai est ouvert' : 'Merci pour votre intérêt'}</h1>
        <p>{res.qualifie ? `7 jours gratuits, jusqu'au ${new Date(res.essai_fin + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}.` : 'Nous avons bien noté vos réponses.'}</p></section>
      <div className="lp-corps">
        {res.qualifie ? <>
          <div className="lp-carte">
            <h2>Vos codes de connexion</h2>
            <p className="muted">Notez-les ou faites une capture d'écran. Gardez votre PIN pour vous.</p>
            <dl className="lp-codes"><div><dt>Code de l'entreprise</dt><dd>{res.code}</dd></div><div><dt>Votre nom</dt><dd>{res.nom}</dd></div><div><dt>Code PIN</dt><dd>{res.pin}</dd></div></dl>
            <a className="btn" href="/">Ouvrir mon application</a>
          </div>
          <div className="lp-carte clair"><b>La suite</b><p>Mike vous appelle pour installer vos articles avec vous. L'installation est gratuite.</p>
            <a className="btn sec" href={`https://wa.me/${WA}?text=${encodeURIComponent(`Bonjour Mike, je viens d'ouvrir mon essai My automation.\n\nCommerce : ${f.entreprise}\nCode : ${res.code}`)}`}><Icone n="whatsapp" t={20} />Écrire à Mike sur WhatsApp</a></div>
        </> : <div className="lp-carte">
          <p>My automation est fait pour les commerces qui vendent et gèrent du stock : boutiques, dépôts, bars, grossistes.</p>
          <p style={{ marginTop: 10 }}>Si votre situation change, ou pour une question, écrivez-nous.</p>
          <a className="btn sec" style={{ marginTop: 14 }} href={`https://wa.me/${WA}`}><Icone n="whatsapp" t={20} />Nous écrire sur WhatsApp</a>
        </div>}
      </div>
    </main>
  );

  return (
    <main className="lp">
      <section className="lp-hero">
        <div className="lp-marque"><img src="/logo.png" alt="" />My automation</div>
        <img className="lp-illus" src="/illus-connexion.webp" alt="" width="640" height="601" />
        <h1>Votre stock et vos ventes, sous contrôle depuis votre téléphone</h1>
        <p>Pour les boutiques, dépôts et grossistes de Lubumbashi.</p>
        <button className="btn lp-cta" onClick={versForm}>Essayer 7 jours gratuits</button>
        <small>Puis 10 $ par mois. Sans engagement.</small>
      </section>

      <div className="lp-corps">
        {VIDEO && <div className="lp-video"><video src={VIDEO} controls playsInline preload="metadata" poster="/illus-connexion.webp" /></div>}

        <section><h2 className="lp-titre">Ce que l'application règle pour vous</h2>
          <div className="lp-liste">{PROBLEMES.map(([ic, t, d]) => <div key={t} className="lp-pb"><span className="lp-ic"><Icone n={ic} t={24} /></span><div><b>{t}</b><p>{d}</p></div></div>)}</div></section>

        <section className="lp-carte bleu"><h2>On s'adapte à votre façon de travailler</h2>
          <p>Une boutique ou plusieurs dépôts, des vendeurs ou des serveurs, un service de jour ou de nuit : on règle l'application selon votre commerce, pas l'inverse.</p></section>

        <section><h2 className="lp-titre">Pour qui ?</h2>
          <div className="lp-cibles">{CIBLES.map(c => <span key={c}>{c}</span>)}</div></section>

        <section className="lp-prix">
          <div className="lp-prix-h"><span>Essai gratuit</span><b>7 jours</b></div>
          <div className="lp-prix-l"><Icone n="ok" t={20} /><p>Puis <b>10 $ par mois</b>, soit moins de 1 000 FC par jour</p></div>
          <div className="lp-prix-l"><Icone n="ok" t={20} /><p><b>Installation gratuite</b> : on met vos articles dans l'application avec vous</p></div>
          <div className="lp-prix-l"><Icone n="ok" t={20} /><p>Sans engagement : vous arrêtez quand vous voulez</p></div>
        </section>

        <form ref={form} className="lp-carte lp-form" onSubmit={envoyer}>
          <h2>Ouvrir mon essai gratuit</h2>
          <p className="muted">1 minute. Votre compte s'ouvre tout de suite.</p>
          <label htmlFor="e">Nom de votre commerce</label><input id="e" value={f.entreprise} onChange={set('entreprise')} placeholder="ex : Boutique Mama Neema" required />
          <label htmlFor="r">Votre nom</label><input id="r" value={f.responsable} onChange={set('responsable')} placeholder="ex : Patrick" autoComplete="name" required />
          <label htmlFor="w">Votre numéro WhatsApp</label><input id="w" value={f.whatsapp} onChange={set('whatsapp')} placeholder="ex : 0812345678" inputMode="tel" autoComplete="tel" required />
          <input className="lp-piege" tabIndex={-1} autoComplete="off" value={f.site} onChange={set('site')} aria-hidden="true" />
          <label>Quel est votre commerce ?</label><Choix nom="Type de commerce" options={TYPES} value={f.type} onChange={v => setF({ ...f, type: v })} />
          <label>Combien d'articles différents vendez-vous ?</label><Choix nom="Nombre d'articles" options={ARTICLES} value={f.articles} onChange={v => setF({ ...f, articles: v })} />
          <label>Après les 7 jours, 10 $ par mois vous convient ?</label><Choix nom="Prix" options={PRIX} value={f.prix} onChange={v => setF({ ...f, prix: v })} />
          {msg && <p className="erreur" role="alert"><Icone n="non" t={18} />{msg}</p>}
          <button className="btn lp-cta" disabled={envoi} style={{ marginTop: 18 }}>{envoi ? 'Ouverture…' : 'Ouvrir mon essai gratuit'}</button>
        </form>

        <a className="btn sec lp-wa" href={`https://wa.me/${WA}?text=${encodeURIComponent('Bonjour, je veux en savoir plus sur l\'application My automation pour mon commerce.')}`}><Icone n="whatsapp" t={20} />Je préfère en parler sur WhatsApp</a>
        <p className="lp-pied">My automation · Lubumbashi</p>
      </div>
    </main>
  );
}
