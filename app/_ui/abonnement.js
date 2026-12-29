'use client';
// Écran « Abonnement terminé » : le client choisit son réseau, tape son numéro et paie (Fondeka) sans quitter l'écran.
import { useEffect, useState } from 'react';
import './abonnement.css';

const post = async (action, body) => {
  const r = await fetch('/api/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ ok: false, erreur: 'Pas de connexion. Vérifiez votre réseau.' }));
};
const OPS = [['airtel', 'Airtel Money'], ['mpesa', 'M-Pesa'], ['orange', 'Orange Money']];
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
    <span className="at-usd">USD</span>
    <span className="at-logo"><img src={`/operateurs/${id}.png`} alt="" /></span>
    <span className="at-nom">{NOM[id]}</span>
  </button>;
}

export default function AbonnementTermine({ factureId, montant, nomBoutique, onPaye, onChangerCompte }) {
  const [d, setD] = useState(null);           // facture_lire
  const [op, setOp] = useState('');           // réseau choisi
  const [tel, setTel] = useState('');
  const [prix, setPrix] = useState(null);     // devis Fondeka
  const [pay, setPay] = useState(null);       // paiement en cours
  const [msg, setMsg] = useState('');
  const [envoi, setEnvoi] = useState(false);
  const [tours, setTours] = useState(0);

  const lire = async () => {
    const j = await post('facture_lire', { id: factureId });
    if (!j.ok) return setMsg(j.erreur || 'Facture introuvable.');
    setD(j);
    if (j.facture.statut === 'payee') return onPaye();
    if (j.paiement && EN_COURS.includes(j.paiement.statut)) { setPay(j.paiement); setOp(j.paiement.methode); }
  };
  useEffect(() => { lire(); }, []); // eslint-disable-line

  // Frais affichés avant de payer (à la charge du client)
  useEffect(() => {
    if (!d?.fondeka || pay) return;
    const t = setTimeout(async () => {
      const j = await post('facture_devis', { id: factureId, operateur: op || 'mpesa', telephone: telOk(tel) ? tel : '' });
      if (j.ok) setPrix(j);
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

  const payer = async () => {
    if (!telOk(tel)) return setMsg(`Numéro ${NOM[op]} invalide. Exemple : 0812345678.`);
    setMsg(''); setEnvoi(true);
    const j = await post('facture_payer', { id: factureId, operateur: op, telephone: tel });
    setEnvoi(false);
    if (!j.ok) return setMsg(j.erreur);
    setTours(0); setPay(j.paiement);
  };

  const base = Number(d?.facture?.montant ?? montant ?? 0);
  const frais = prix?.frais ?? null;
  const total = prix?.total ?? null;
  const echec = pay && ['echoue', 'erreur'].includes(pay.statut);
  const attend = pay && EN_COURS.includes(pay.statut);

  return <div className="at">
    <div className="at-fond" />
    <header className="at-haut">
      <div className="at-marque"><img src="/logo-hermes-h.svg" alt="" /><div><small>{nomBoutique || 'Votre boutique'}</small><b>Hermes</b></div></div>
      <h1>Abonnement terminé</h1>
      <p>{attend ? 'Validez la demande sur votre téléphone' : op ? 'Dernière étape : votre numéro' : 'Choisissez comment payer pour rouvrir Hermes'}</p>
    </header>

    <section className="at-montant">
      <div className="at-l"><span>Montant à payer</span><em>USD</em></div>
      <b>{usd(total ?? base)}</b>
      <small>{frais !== null ? `Abonnement 1 mois ${usd(base)} $ + frais Mobile Money ${usd(frais)} $` : `Abonnement 1 mois ${usd(base)} $, frais Mobile Money en plus`}</small>
    </section>

    <section className="at-feuille">
      <i className="at-poignee" />
      {d && !d.fondeka ? <>
        <h2>Payer votre abonnement</h2>
        <p className="at-info">Le paiement par Mobile Money n'est pas encore ouvert ici. Ouvrez votre facture pour voir les autres façons de payer.</p>
        <a className="at-payer" href={`/payer/${factureId}`}><Portefeuille />Ouvrir ma facture</a>
      </> : attend ? <>
        <h2>Validez sur votre téléphone</h2>
        <div className="at-attente"><span className="at-rond"><img src={`/operateurs/${pay.methode}.png`} alt="" /></span>
          <p>Une demande de <b>{usd(pay.total ?? total ?? base)} $</b> est arrivée sur votre téléphone {NOM[pay.methode] || ''}. Tapez votre code pour valider. Hermes se rouvre tout seul.</p></div>
        <div className="at-points"><i /><i /><i /></div>
      </> : !op ? <>
        <h2>Moyens de paiement</h2>
        <h3>Mobile Money</h3>
        <div className="at-grille">{OPS.map(([id]) => <Tuile key={id} id={id} onClick={() => { setOp(id); setMsg(''); }} />)}</div>
        <div className="at-sur"><span><Bouee /></span><div><b>Paiement sécurisé par Fondeka</b><small>Vous validez sur votre téléphone, rien d'autre</small></div></div>
      </> : <>
        <h2>Payer avec {NOM[op]}<button type="button" onClick={() => { setOp(''); setMsg(''); setPay(null); }}>Changer</button></h2>
        <div className="at-ligne">
          <Tuile id={op} actif />
          <label className="at-champ"><span>Numéro {NOM[op]}</span>
            <div><em>+243</em><input value={tel} onChange={e => setTel(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="81 234 5678" /></div></label>
        </div>
        <div className="at-detail">
          <div><span>Abonnement 1 mois</span><b>{usd(base)} $</b></div>
          <div><span>Frais Mobile Money</span><b>{frais !== null ? `${usd(frais)} $` : '…'}</b></div>
        </div>
        {echec && <p className="at-err">{pay.message || 'Le paiement n\'a pas abouti.'} Vous pouvez réessayer.</p>}
        <button type="button" className="at-payer" onClick={payer} disabled={envoi}><Portefeuille />{envoi ? 'Envoi…' : `Payer ${usd(total ?? base)} $`}</button>
        <p className="at-aide">Une demande arrive sur votre téléphone : tapez votre code {NOM[op]} pour valider. Hermes se rouvre tout seul.</p>
      </>}
      {msg && <p className="at-err">{msg}</p>}
      <div className="at-liens">
        <a href="https://wa.me/243831710181">Contacter My automation</a>
        <button type="button" onClick={onChangerCompte}>Changer de compte</button>
      </div>
      <p className="at-pied">Vos données sont gardées pendant la pause</p>
    </section>
  </div>;
}
