'use client';
import { useEffect, useState } from 'react';

const post = async (action, body) => {
  const r = await fetch('/api/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ ok: false, erreur: 'Pas de connexion.' }));
};
const NOMS = { mpesa: 'M-Pesa', airtel: 'Airtel Money', orange: 'Orange Money', mtn: 'MTN MoMo', carte: 'Payer en ligne (Fondeka)' };
const COUL = { mpesa: '#e60000', airtel: '#ed1c24', orange: '#ff7900', mtn: '#ffcb05', carte: '#3b4fe4' };
const dateFr = d => d ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(d) ? d + 'T12:00:00Z' : d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
// Paiement Fondeka (demande envoyée sur le téléphone du client)
const OPS = [['mpesa', 'M-Pesa', '#e60000'], ['airtel', 'Airtel Money', '#ed1c24'], ['orange', 'Orange Money', '#ff7900'], ['afrimoney', 'Afrimoney', '#00a651']];
const NOM_OP = Object.fromEntries(OPS.map(([k, n]) => [k, n]));
const EN_COURS = ['cree', 'accepte', 'en_cours'];
const usd = n => `${Number(n).toLocaleString('fr-FR', { minimumFractionDigits: Number(n) % 1 ? 2 : 0, maximumFractionDigits: 2 })} $`;
const telAffiche = t => { const n = String(t || '').replace(/\D/g, '').replace(/^243/, '0'); return n.length === 10 ? `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}` : t; };
const telOk = t => { const n = String(t || '').replace(/\D/g, ''); return /^(0\d{9}|243\d{9}|\d{9})$/.test(n); };

export default function Payer({ params }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState('');
  const [op, setOp] = useState('');
  const [tx, setTx] = useState(''); const [tel, setTel] = useState('');
  const [envoi, setEnvoi] = useState('');
  const [copie, setCopie] = useState('');
  // Fondeka
  const [fop, setFop] = useState('mpesa'); const [ftel, setFtel] = useState('');
  const [prix, setPrix] = useState(null); const [pay, setPay] = useState(null);
  const [fmsg, setFmsg] = useState(''); const [fenvoi, setFenvoi] = useState(false); const [autres, setAutres] = useState(false);
  const [attente, setAttente] = useState(0);

  const charger = async () => {
    const j = await post('facture_lire', { id: params.id });
    if (!j.ok) return setErr(j.erreur || 'Facture introuvable.');
    setD(j); if (!op) setOp(j.moyens[0]?.id || (j.carte ? 'carte' : ''));
    if (j.paiement && EN_COURS.includes(j.paiement.statut) && j.facture.statut !== 'payee') setPay(j.paiement);
  };
  useEffect(() => { charger(); }, []); // eslint-disable-line

  // Frais Fondeka affichés avant de payer (à la charge du client)
  useEffect(() => {
    if (!d?.fondeka || d.facture.statut === 'payee' || pay) return;
    setPrix(null);
    const t = setTimeout(async () => {
      const j = await post('facture_devis', { id: params.id, operateur: fop, telephone: telOk(ftel) ? ftel : '' });
      if (j.ok) setPrix(j);
    }, 500);
    return () => clearTimeout(t);
  }, [d?.fondeka, fop, ftel, pay]); // eslint-disable-line

  // Attente de la validation : l'app relit le statut chez Fondeka toutes les 4 secondes (puis plus lentement)
  useEffect(() => {
    if (!pay || !EN_COURS.includes(pay.statut)) return;
    const t = setTimeout(async () => {
      const j = await post('facture_paiement', { id: params.id, paiement_id: pay.id });
      setAttente(a => a + 1);
      if (!j.ok) return setPay({ ...pay });
      if (j.facture_statut === 'payee') { setPay(null); return charger(); }
      setPay(j.paiement);
    }, attente < 75 ? 4000 : 15000);
    return () => clearTimeout(t);
  }, [pay, attente]); // eslint-disable-line

  const payerFondeka = async () => {
    if (!telOk(ftel)) return setFmsg('Numéro invalide. Exemple : 0812345678.');
    setFmsg(''); setFenvoi(true);
    const j = await post('facture_payer', { id: params.id, operateur: fop, telephone: ftel });
    setFenvoi(false);
    if (!j.ok) return setFmsg(j.erreur);
    setAttente(0); setPay(j.paiement);
  };

  const copier = async t => { try { await navigator.clipboard.writeText(t); setCopie(t); setTimeout(() => setCopie(''), 1500); } catch {} };
  const declarer = async () => {
    setEnvoi('…');
    const j = await post('facture_declarer', { id: params.id, operateur: op, transaction: tx, telephone: tel });
    if (!j.ok) return setEnvoi('❌ ' + j.erreur);
    setEnvoi(''); charger();
  };

  const entete = <div className="haut"><div className="marque"><div className="logo img"><img src="/logo.png" alt="" /></div>My automation</div>
    <h1>{d ? (d.facture.statut === 'payee' ? 'Reçu de paiement' : 'Facture') : 'Paiement'}</h1>
    {d && <p>{d.facture.numero} · {d.client}</p>}</div>;

  if (err) return <div className="login">{entete}<div className="corps"><div className="card"><p style={{ fontWeight: 700 }}>{err}</p><p style={{ marginTop: 8 }}>Contactez My automation : 083 17 10 181</p></div></div></div>;
  if (!d) return <div className="login">{entete}<div className="corps"><div className="card"><p>Chargement…</p></div></div></div>;

  const f = d.facture;
  const moyen = d.moyens.find(m => m.id === op);
  const ligne = (a, b, gras) => <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12, padding: '8px 0', borderBottom: '1px solid #e1e8f3', fontWeight: gras ? 800 : 500 }}><span>{a}</span><span style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>{b}</span></div>;

  return (
    <div className="login">{entete}
      <div className="corps" style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <div className="card">
          {f.statut === 'payee' && <div style={{ background: 'var(--vert-f)', color: 'var(--vert)', borderRadius: 14, padding: '10px 14px', margin: '10px 0 6px' }}>
            <p style={{ fontWeight: 800 }}>✓ Paiement reçu. Merci !</p>
            <p style={{ fontSize: 14 }}>Payée le {dateFr(f.payee_le)}{/^fondeka_/.test(f.operateur || '') ? ` par ${NOM_OP[f.operateur.slice(8)] || 'Mobile Money'}` : ''}</p></div>}
          {f.statut === 'declaree' && <p style={{ fontWeight: 800, color: '#b45309', marginBottom: 8 }}>⏳ Paiement signalé. My automation vérifie et vous confirme très vite.</p>}
          {ligne('Client', d.client)}
          {ligne('Date', dateFr(f.created_at))}
          {ligne(f.libelle, `${Number(f.montant)} $`)}
          {ligne('Total', `${Number(f.montant)} $`, true)}
          {ligne('Référence', f.reference)}
          {f.statut === 'payee' && d.actif_jusqu_au && <p style={{ marginTop: 12, fontWeight: 700 }}>Votre application reste active jusqu'au {dateFr(d.actif_jusqu_au)}.</p>}
        </div>
        {f.statut === 'payee' && d.actif_jusqu_au && <a className="btn bleu" style={{ display: 'block', textAlign: 'center', textDecoration: 'none' }} href="/">Ouvrir mon application</a>}

        {f.statut !== 'payee' && d.fondeka && pay && <div className="card" style={{ textAlign: 'center' }}>
          <div style={{ width: 72, height: 72, borderRadius: 36, background: 'var(--clair)', display: 'grid', placeItems: 'center', margin: '18px auto 10px', fontSize: 32 }}>📱</div>
          {EN_COURS.includes(pay.statut) ? <>
            <h2>Validez sur votre téléphone</h2>
            <p style={{ color: 'var(--gris)', marginTop: 8 }}>Une demande de <b>{usd(pay.total ?? pay.montant)}</b> arrive sur le {telAffiche(pay.telephone)}. Tapez votre code secret {NOM_OP[pay.methode]} pour valider.</p>
            {pay.frais !== null && pay.frais > 0 && <p style={{ color: 'var(--gris)', fontSize: 14, marginTop: 4 }}>{usd(pay.montant)} + {usd(pay.frais)} de frais Fondeka</p>}
            <p style={{ background: 'var(--orange-f)', color: 'var(--orange)', borderRadius: 14, padding: '12px 14px', marginTop: 14, fontWeight: 700 }}>
              {attente < 75 ? '⏳ En attente de votre validation…' : '⏳ Toujours en attente. Si vous avez validé, la confirmation peut prendre quelques minutes.'}</p>
            <p style={{ color: 'var(--gris)', fontSize: 13.5, marginTop: 10 }}>Cette page se met à jour toute seule.</p>
          </> : <>
            <h2>Paiement non abouti</h2>
            <p style={{ color: 'var(--rouge)', marginTop: 8, fontWeight: 600 }}>{pay.message || 'Le paiement n\'a pas été validé. Vous pouvez réessayer.'}</p>
          </>}
          <button type="button" className="btn sec" style={{ marginTop: 14 }} onClick={() => { setPay(null); setAttente(0); }}>{EN_COURS.includes(pay.statut) ? 'Changer de numéro' : 'Réessayer'}</button>
        </div>}

        {f.statut === 'en_attente' && d.fondeka && !pay && <div className="card">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, margin: '12px 0 10px' }}>
            <h2>Payer maintenant</h2><span className="badge" style={{ background: 'var(--vert-f)', color: 'var(--vert)' }}>Confirmation automatique</span></div>
          <div className="chips">{OPS.map(([k, n, c]) => <button type="button" key={k} className={fop === k ? 'on' : ''} onClick={() => setFop(k)}>
            <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 5, background: c, marginRight: 6 }} />{n}</button>)}</div>
          <label>Numéro {NOM_OP[fop]} qui va payer</label>
          <input value={ftel} onChange={e => setFtel(e.target.value)} inputMode="tel" autoComplete="tel" placeholder="ex : 0812345678" />
          <div style={{ marginTop: 12 }}>
            {ligne('Abonnement', usd(f.montant))}
            {ligne('Frais Fondeka', prix?.frais !== null && prix?.frais !== undefined ? usd(prix.frais) : 'environ 5 %')}
            {prix?.total ? ligne('Total à payer', usd(prix.total), true) : null}
          </div>
          <div style={{ height: 14 }} />
          <button type="button" className="btn bleu" onClick={payerFondeka} disabled={fenvoi}>{fenvoi ? 'Envoi…' : `Payer ${prix?.total ? usd(prix.total) : ''} maintenant`.replace('  ', ' ')}</button>
          {fmsg && <p style={{ marginTop: 10, fontWeight: 700, color: 'var(--rouge)' }}>{fmsg}</p>}
          <p style={{ marginTop: 10, color: 'var(--gris)', fontSize: 14 }}>Une demande arrive sur ce téléphone. Tapez votre code secret {NOM_OP[fop]} pour valider. C'est tout.</p>
          <button type="button" onClick={() => setAutres(!autres)} style={{ border: 0, background: 'none', color: 'var(--bleu)', fontWeight: 650, padding: '12px 0 2px', font: 'inherit' }}>
            Autres façons de payer {autres ? '⌃' : '›'}</button>
        </div>}

        {f.statut === 'en_attente' && (!d.fondeka || autres) && !pay && <>
          <div className="card">
            <h2 style={{ marginBottom: 10 }}>{d.moyens.length ? 'Choisissez comment payer' : 'Paiement'}</h2>
            <div className="chips">{d.moyens.map(m => <button type="button" key={m.id} className={op === m.id ? 'on' : ''} onClick={() => setOp(m.id)}>
              <span style={{ display: 'inline-block', width: 10, height: 10, borderRadius: 5, background: COUL[m.id], marginRight: 6 }} />{NOMS[m.id]}</button>)}
              {d.carte && d.moyens.length > 0 && <button type="button" className={op === 'carte' ? 'on' : ''} onClick={() => setOp('carte')}>💳 {NOMS.carte}</button>}</div>

            {moyen && <div style={{ marginTop: 14 }}>
              <p>1. Envoyez <b>{Number(f.montant)} $</b> par {NOMS[moyen.id]} au :</p>
              <button type="button" className="btn sec" style={{ marginTop: 8, fontSize: 22, letterSpacing: '.04em' }} onClick={() => copier(moyen.numero)}>{moyen.numero} {copie === moyen.numero ? '✓ copié' : '📋'}</button>
              <p style={{ marginTop: 6 }}>Nom qui s'affichera à la confirmation : <b>{d.beneficiaire}</b></p>
              <p style={{ marginTop: 10 }}>2. Dans le message du transfert, indiquez la référence :</p>
              <button type="button" className="btn sec" style={{ marginTop: 8 }} onClick={() => copier(f.reference)}>{f.reference} {copie === f.reference ? '✓ copié' : '📋'}</button>
            </div>}
            {op === 'carte' && d.carte && <p style={{ marginTop: 12 }}>1. Payez en toute sécurité sur la page Fondeka :</p>}
            {op === 'carte' && d.carte && <a className="btn" style={{ display: 'block', textAlign: 'center', textDecoration: 'none', marginTop: 14 }} href={d.carte} target="_blank" rel="noreferrer">💳 Payer {Number(f.montant)} $ avec Fondeka →</a>}
            {op === 'carte' && d.carte && <p style={{ marginTop: 10 }}>2. Après le paiement, revenez ici et appuyez sur « J'ai payé ».</p>}
            {!d.carte && d.moyens.length === 0 && <p style={{ marginTop: 10 }}>Contactez My automation au 083 17 10 181 pour payer.</p>}
          </div>

          <div className="card">
            <h2 style={{ marginBottom: 6 }}>3. Vous avez payé ?</h2>
            <label>Numéro qui a payé</label><input value={tel} onChange={e => setTel(e.target.value)} inputMode="tel" placeholder="ex : 0812345678" />
            <label>Code de la transaction (reçu Fondeka ou SMS)</label><input value={tx} onChange={e => setTx(e.target.value)} placeholder="facultatif" />
            <div style={{ height: 12 }} /><button type="button" className="btn vert" onClick={declarer} disabled={!op}>✅ J'ai payé</button>
            {envoi && <p style={{ marginTop: 10, fontWeight: 700 }}>{envoi}</p>}
          </div>
        </>}
        <p style={{ textAlign: 'center', fontSize: 13, opacity: .7 }}>My automation · Lubumbashi · 083 17 10 181</p>
      </div>
    </div>
  );
}
