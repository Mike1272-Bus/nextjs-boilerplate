'use client';
// Écran « Abonnement terminé » : le client choisit son réseau, tape son numéro et paie (Fondeka) sans quitter l'écran.
import { useEffect, useRef, useState } from 'react';
import './abonnement.css';

const post = async (action, body) => {
  const r = await fetch('/api/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ ok: false, erreur: 'Pas de connexion. Vérifiez votre réseau.' }));
};
const OPS = [['mpesa', 'M-Pesa'], ['airtel', 'Airtel Money'], ['orange', 'Orange Money']];
const NOM = Object.fromEntries(OPS);
const EN_COURS = ['cree', 'accepte', 'en_cours'];
const usd = n => Number(n).toLocaleString('fr-FR', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 });
const telOk = t => /^(0\d{9}|243\d{9}|\d{9})$/.test(String(t || '').replace(/\D/g, ''));

const Coche = () => <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12l5 5 9-10" /></svg>;
const Portefeuille = () => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M17 8v-3a1 1 0 0 0 -1 -1h-10a2 2 0 0 0 0 4h12a1 1 0 0 1 1 1v3m0 4v3a1 1 0 0 1 -1 1h-12a2 2 0 0 1 -2 -2v-12" /><path d="M20 12v4h-4a2 2 0 0 1 0 -4h4" /></svg>;
const Bouee = () => <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="4" /><circle cx="12" cy="12" r="9" /><path d="M15 15l3.35 3.35M9 15l-3.35 3.35M5.65 5.65L9 9M18.35 5.65L15 9" /></svg>;

function Tuile({ id, actif, onClick }) {
  return <button type="button" className={'at-tuile' + (actif ? ' on' : '')} onClick={onClick} aria-pressed={!!actif}>
    {actif && <span className="at-coche"><Coche /></span>}
    <span className="at-logo"><img src={`/operateurs/${id}.png`} alt="" /></span>
    <span className="at-nom">{NOM[id]}</span>
  </button>;
}

const WhatsApp = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21l1.65 -3.8a9 9 0 1 1 3.4 2.9l-5.05 .9" /><path d="M9 10a.5 .5 0 0 0 1 0v-1a.5 .5 0 0 0 -1 0v1a5 5 0 0 0 5 5h1a.5 .5 0 0 0 0 -1h-1a.5 .5 0 0 0 0 1" /></svg>;
const Carte = () => <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 8a3 3 0 0 1 3 -3h12a3 3 0 0 1 3 3v8a3 3 0 0 1 -3 3h-12a3 3 0 0 1 -3 -3z" /><path d="M3 10h18M7 15h.01M11 15h2" /></svg>;
const Horloge = () => <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 8v4l3 3" /><path d="M3.05 11a9 9 0 1 1 .5 4m-.5 5v-5h5" /></svg>;
const Tel = () => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 4h4l2 5l-2.5 1.5a11 11 0 0 0 5 5l1.5 -2.5l5 2v4a2 2 0 0 1 -2 2a16 16 0 0 1 -15 -15a2 2 0 0 1 2 -2" /></svg>;
const dateFr = d => { if (!d) return ''; const x = new Date(d + 'T12:00:00Z'); return isNaN(x) ? '' : x.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: 'UTC' }).replace('.', ''); };
// Message clair quand le réseau refuse sans donner de raison
const raison = (p, nom) => p?.message || `${nom || 'Votre réseau'} a refusé le paiement. Vérifiez que votre compte ${nom || 'Mobile Money'} en dollars a assez d'argent, puis réessayez, ou choisissez un autre réseau.`;

export default function AbonnementTermine({ factureId, montant, nomBoutique, fin, onPaye, onChangerCompte }) {
  const [d, setD] = useState(null);           // facture_lire
  const [op, setOp] = useState('');           // réseau choisi
  const [tel, setTel] = useState('');
  const [prix, setPrix] = useState(null);     // devis Fondeka (seulement avec un numéro valide)
  const [pay, setPay] = useState(null);       // paiement en cours
  const [msg, setMsg] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [tours, setTours] = useState(0);
  const reseaux = useRef(null);
  const [lien, setLien] = useState(false);     // paiement par le lien Fondeka : formulaire « J'ai payé »
  const [ref, setRef] = useState('');
  const [signale, setSignale] = useState(false);

  const lire = async () => {
    const j = await post('facture_lire', { id: factureId });
    if (!j.ok) return setMsg(j.erreur || 'Facture introuvable.');
    setD(j);
    if (j.facture.statut === 'payee') return onPaye();
    setSignale(j.facture.statut === 'declaree');
    if (j.facture.statut === 'en_attente' && j.facture.operateur === 'refuse') { setLien(true); setRef(j.facture.transaction || ''); }
    if (j.paiement && EN_COURS.includes(j.paiement.statut) && j.facture.statut !== 'declaree') { setPay(j.paiement); setOp(j.paiement.methode); }
  };
  useEffect(() => { lire(); }, []); // eslint-disable-line

  // Frais exacts avant de payer (à la charge du client) : Fondeka les calcule seulement avec le réseau et le numéro
  useEffect(() => {
    setPrix(null);
    if (!d?.fondeka || pay || !op || !telOk(tel)) return;
    const t = setTimeout(async () => {
      const j = await post('facture_devis', { id: factureId, operateur: op, telephone: tel });
      if (j.ok && j.frais !== null) setPrix(j);
    }, 400);
    return () => clearTimeout(t);
  }, [d?.fondeka, op, tel, pay]); // eslint-disable-line

  // Attente de la validation sur le téléphone
  useEffect(() => {
    if (!pay || !EN_COURS.includes(pay.statut)) return;
    const t = setTimeout(async () => {
      const j = await post('facture_paiement', { id: factureId, paiement_id: pay.id });
      setTours(n => n + 1);
      if (!j.ok) return setPay({ ...pay });
      if (j.facture_statut === 'payee') return onPaye();
      setPay(j.paiement);
    }, tours < 75 ? 4000 : 15000);
    return () => clearTimeout(t);
  }, [pay, tours]); // eslint-disable-line

  // Paiement signalé : on regarde toutes les 20 s si My automation a confirmé (Hermes se rouvre) ou refusé
  useEffect(() => {
    if (!signale) return;
    const t = setInterval(lire, 20000);
    return () => clearInterval(t);
  }, [signale]); // eslint-disable-line

  const ouvrirLien = () => { window.open(d.carte, '_blank', 'noopener'); setLien(true); setMsg(''); };
  const declarer = async () => {
    const r = ref.trim();
    if (!/^[A-Za-z0-9-]{4,40}$/.test(r)) return setMsg('Tapez la référence de la transaction. Elle commence souvent par TX.');
    setMsg(''); setEnvoi(true);
    const j = await post('facture_declarer', { id: factureId, operateur: 'fondeka_lien', transaction: r });
    setEnvoi(false);
    if (!j.ok) return setMsg(j.erreur);
    if (j.statut === 'payee') return onPaye();
    setSignale(true); setD(x => x && ({ ...x, facture: { ...x.facture, statut: 'declaree', operateur: 'fondeka_lien', transaction: r } }));
  };

  const payer = async () => {
    if (!op) { setMsg('Choisissez votre réseau.'); return reseaux.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    if (!telOk(tel)) return setMsg(`Numéro ${NOM[op]} invalide. Exemple : 0812345678.`);
    setMsg(''); setEnvoi(true);
    const j = await post('facture_payer', { id: factureId, operateur: op, telephone: tel });
    setEnvoi(false);
    if (!j.ok) return setMsg(j.erreur);
    setTours(0); setPay(j.paiement);
  };
  const choisir = id => { setOp(id); setMsg(''); if (pay && !EN_COURS.includes(pay.statut)) setPay(null); };

  const base = Number(d?.facture?.montant ?? montant ?? 0);
  const frais = prix?.frais ?? null;
  const total = prix?.total ?? null;
  const echec = pay && ['echoue', 'erreur'].includes(pay.statut);
  const attend = pay && EN_COURS.includes(pay.statut);
  const jour = dateFr(fin);

  return <div className="at">
    <header className="at-haut">
      <div className="at-barre">
        <div className="at-marque"><img src="/logo-carton.png" alt="" /><div><small>{nomBoutique || 'Votre boutique'}</small><b>Hermes</b></div></div>
        <span className="at-badge">Terminé</span>
      </div>
      <div className="at-tete">
        <div className="at-somme">
          <p>{jour ? `Abonnement terminé le ${jour}` : 'Abonnement terminé'}</p>
          <b>{usd(total ?? base)} $</b>
          <small>{frais !== null ? `1 mois · ${usd(base)} $ + ${usd(frais)} $ de frais` : `1 mois · ${usd(base)} $ + frais Mobile Money`}</small>
        </div>
        <img className="at-illu" src="/paiement-cartes.webp" alt="" />
      </div>
      <div className="at-actions">
        <button type="button" className="at-pil on" onClick={() => reseaux.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}><Portefeuille />Payer maintenant</button>
        <a className="at-pil" href="https://wa.me/243831710181"><WhatsApp />Aide</a>
        <a className="at-pil rond" href="tel:+243831710181" aria-label="Appeler My automation"><Tel /></a>
      </div>
    </header>

    <section className="at-carte" ref={reseaux}>
      {signale ? <>
        <h2>Paiement signalé</h2>
        <div className="at-attente"><span className="at-rond at-horloge"><Horloge /></span>
          <p>My automation vérifie votre paiement{d?.facture?.transaction ? <> (référence <b>{d.facture.transaction}</b>)</> : ''}. Hermes se rouvre tout seul dès la confirmation. Vous pouvez fermer l'écran en attendant.</p></div>
        <div className="at-points"><i /><i /><i /></div>
      </> : lien && d?.carte ? <>
        <h2>Vous avez payé par le lien ?<button type="button" onClick={() => { setLien(false); setMsg(''); }}>Retour</button></h2>
        {d.facture?.operateur === 'refuse' && <p className="at-err">Paiement non trouvé avec la référence {d.facture.transaction || 'donnée'}. Vérifiez la référence, ou contactez My automation.</p>}
        <label className="at-champ"><span>Référence de la transaction</span>
          <div><input value={ref} onChange={e => setRef(e.target.value.toUpperCase())} autoCapitalize="characters" autoComplete="off" placeholder="TX281245042079" /></div></label>
        <p className="at-astuce">Elle est dans le SMS ou dans l'app Fondeka, elle commence souvent par TX.</p>
        <button type="button" className="at-payer" onClick={declarer} disabled={envoi}>{envoi ? 'Envoi…' : 'J\'ai payé'}</button>
        <button type="button" className="at-lien" onClick={ouvrirLien}>Pas encore payé ? Ouvrir le lien</button>
      </> : d && !d.fondeka ? <>
        <h2>Payer votre abonnement</h2>
        {d.carte ? <><p className="at-info">Payez par le lien Fondeka, puis revenez ici pour dire que vous avez payé.</p>
          <button type="button" className="at-payer" onClick={ouvrirLien}><Carte />Payer par lien Fondeka</button></>
          : <><p className="at-info">Le paiement par Mobile Money n'est pas encore ouvert ici. Ouvrez votre facture pour voir les autres façons de payer.</p>
          <a className="at-payer" href={`/payer/${factureId}`}><Portefeuille />Ouvrir ma facture</a></>}
      </> : attend ? <>
        <h2>Validez sur votre téléphone</h2>
        <div className="at-attente"><span className="at-rond"><img src={`/operateurs/${pay.methode}.png`} alt="" /></span>
          <p>Une demande de <b>{usd(pay.total ?? total ?? base)} $</b> est arrivée sur votre téléphone {NOM[pay.methode] || ''}. Tapez votre code pour valider. Hermes se rouvre tout seul.</p></div>
        <div className="at-points"><i /><i /><i /></div>
      </> : <>
        <h2>Choisissez votre réseau<em>Payé en USD</em></h2>
        <div className="at-grille">{OPS.map(([id]) => <Tuile key={id} id={id} actif={op === id} onClick={() => choisir(id)} />)}</div>
        <label className="at-champ"><span>Numéro {op ? NOM[op] : 'Mobile Money'}</span>
          <div><em>+243</em><input value={tel} onChange={e => setTel(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="81 234 5678" /><Tel /></div></label>
        {d?.carte && <><div className="at-ou"><span>ou</span></div>
          <button type="button" className="at-par-lien" onClick={ouvrirLien}><Carte />Payer par lien Fondeka</button></>}
      </>}
    </section>

    {!attend && !lien && !signale && d?.fondeka !== false && <section className="at-carte at-recap">
      <div><span>Abonnement Hermes · 1 mois</span><b>{usd(base)} $</b></div>
      <div><span>Frais Mobile Money</span><b>{frais !== null ? `${usd(frais)} $` : op && telOk(tel) ? '…' : 'avec votre numéro'}</b></div>
      <div className="at-total"><span>Total</span><b>{usd(total ?? base)} $</b></div>
    </section>}

    <div className="at-bas">
      {echec && !msg && !lien && !signale && <p className="at-err">{raison(pay, NOM[pay.methode])}</p>}
      {msg && <p className="at-err">{msg}</p>}
      {!attend && !lien && !signale && d?.fondeka !== false && <button type="button" className="at-payer" onClick={payer} disabled={envoi}><Portefeuille />{envoi ? 'Envoi…' : `Payer ${usd(total ?? base)} $`}</button>}
      {!attend && !lien && !signale && op && <p className="at-aide">Une demande arrive sur votre téléphone : tapez votre code {NOM[op]} pour valider. Hermes se rouvre tout seul.</p>}
      <div className="at-liens">
        <a href="https://wa.me/243831710181">Contacter My automation</a>
        <button type="button" onClick={onChangerCompte}>Changer de compte</button>
      </div>
      <p className="at-pied">Vos données sont gardées pendant la pause</p>
    </div>
  </div>;
}
