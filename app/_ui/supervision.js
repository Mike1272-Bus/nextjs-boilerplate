'use client';
// Contrôle de supervision : l'état et le compte à rebours viennent du serveur.
// Le téléphone ne fait qu'afficher ; recharger la page ou fermer l'app ne change rien au délai.
import { useEffect, useState, useCallback, useRef } from 'react';
import { api } from './base';
import { Feuille } from './anim';
import { Icone } from './icones';

const hhmm = d => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });

export function useSupervision(me) {
  const [sup, setSup] = useState(null);
  const decalage = useRef(0);       // différence horloge serveur / téléphone
  const [, tic] = useState(0);
  const charger = useCallback(async () => {
    if (!me) return;
    try { const j = await api('supervision_etat'); decalage.current = new Date(j.maintenant).getTime() - Date.now(); setSup(j); } catch {}
  }, [me]);
  useEffect(() => {
    charger();
    const t1 = setInterval(charger, 30000);
    const vis = () => { if (document.visibilityState === 'visible') charger(); };
    const verrou = () => charger();
    document.addEventListener('visibilitychange', vis); window.addEventListener('caisse-verrouillee', verrou);
    return () => { clearInterval(t1); document.removeEventListener('visibilitychange', vis); window.removeEventListener('caisse-verrouillee', verrou); };
  }, [charger]);
  useEffect(() => { if (!sup?.active) return; const t = setInterval(() => tic(x => x + 1), 1000); return () => clearInterval(t); }, [sup?.active]);
  if (!sup) return { sup: null, recharger: charger };
  const maintenant = Date.now() + decalage.current;
  const reste = sup.active && sup.echeance ? Math.max(0, Math.round((new Date(sup.echeance).getTime() - maintenant) / 1000)) : null;
  const verrouillee = !!(sup.active && sup.echeance && reste === 0);
  return { sup: { ...sup, reste, verrouillee }, recharger: charger };
}

const duree = s => s >= 60 ? `${Math.floor(s / 60)} min ${String(s % 60).padStart(2, '0')}` : `${s} s`;

// Bandeau compact (accueil, écran de vente)
export function CaisseBandeau({ sup, ouvrir }) {
  if (!sup?.active) return null;
  if (sup.verrouillee) return (
    <div className="card" role="alert" style={{ background: 'var(--rouge-f)', boxShadow: 'none', display: 'flex', gap: 12, alignItems: 'center' }}>
      <span className="pastille" style={{ background: '#fff', color: 'var(--rouge)' }}><Icone n="non" t={20} /></span>
      <div style={{ flex: 1 }}><b style={{ color: 'var(--rouge)', display: 'block' }}>Caisse en pause</b><span className="muted">Le superviseur doit confirmer sa présence. Stock et rapports restent ouverts.</span></div>
      <button className="btn petit" style={{ width: 'auto', padding: '0 16px' }} onClick={ouvrir}>Valider</button>
    </div>);
  const bientot = sup.reste <= 120;
  return (
    <div className="card" style={{ background: bientot ? 'var(--orange-f)' : 'var(--surface2)', boxShadow: 'none', display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px' }}>
      <span className="pastille" style={{ background: '#fff', color: bientot ? 'var(--orange)' : 'var(--bleu)' }}><Icone n="historique" t={19} /></span>
      <div style={{ flex: 1 }}><b style={{ display: 'block', color: bientot ? 'var(--orange)' : 'var(--bleu)' }} className="num">Prochain contrôle dans {duree(sup.reste)}</b>
        <span className="muted">Contrôle du superviseur toutes les {sup.frequence} min</span></div>
      {bientot && <button className="btn petit sec" style={{ width: 'auto', padding: '0 14px' }} onClick={ouvrir}>Valider</button>}
    </div>);
}

// Fenêtre de vérification : le superviseur choisit son nom et tape son PIN personnel
export function ControleSupervision({ sup, ouvert, fermer, recharger, notif }) {
  const [qui, setQui] = useState(''); const [pin, setPin] = useState(''); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  useEffect(() => { if (ouvert) { setPin(''); setErr(''); } }, [ouvert]);
  const seul = sup?.superviseurs?.length === 1 ? sup.superviseurs[0].id : '';
  useEffect(() => { if (seul) setQui(seul); }, [seul]);
  const valider = async () => {
    setBusy(true); setErr('');
    try { const j = await api('supervision_valider', { utilisateur_id: qui, pin }); notif(`Présence validée par ${j.superviseur} · caisse ouverte`); await recharger(); fermer(); }
    catch (e) { setErr(e.message); setPin(''); await recharger(); } finally { setBusy(false); }
  };
  return (
    <Feuille onClose={fermer}>{ouvert && sup?.active && <>
      <h2>Contrôle du superviseur</h2>
      <p className="muted">{sup.verrouillee ? `Les ventes sont en pause depuis ${hhmm(sup.echeance)}.` : `Prochain contrôle à ${hhmm(sup.echeance)}.`} Après validation, un nouveau cycle de {sup.frequence} minutes commence.</p>
      <label>Superviseur</label>
      <div className="chips">{(sup.superviseurs || []).map(s => <button key={s.id} className={qui === s.id ? 'on' : ''} onClick={() => setQui(s.id)}>{s.nom}</button>)}</div>
      <label htmlFor="pin-sup">Code PIN personnel</label>
      <input id="pin-sup" type="password" inputMode="numeric" maxLength={6} autoComplete="off" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} placeholder="4 à 6 chiffres" />
      {err && <p className="erreur" role="alert"><Icone n="non" t={18} />{err}</p>}
      <div style={{ height: 14 }} />
      <button className="btn" disabled={busy || !qui || pin.length < 4} onClick={valider}>{busy ? 'Vérification…' : 'Valider ma présence'}</button>
      <div style={{ height: 10 }} /><button className="btn sec" onClick={fermer}>Plus tard</button>
      <p className="muted" style={{ marginTop: 12, fontSize: 13 }}>Seules les ventes sont en pause. Stock, rapports, historique et réceptions restent accessibles.</p>
    </>}</Feuille>);
}

const LIB = { validation: 'Présence validée', echec: 'Code incorrect', blocage: 'Saisie bloquée 5 min (trop d\'essais)', activation: 'Contrôle activé', desactivation: 'Contrôle désactivé', frequence: 'Fréquence modifiée' };

// Section « Contrôle de supervision » des paramètres (responsable)
export function ParametresSupervision({ notif, recharger: rechargerSup }) {
  const [cfg, setCfg] = useState(null); const [eq, setEq] = useState([]); const [hist, setHist] = useState(null);
  const [pinPour, setPinPour] = useState(null); const [pin, setPin] = useState('');
  const charger = useCallback(async () => {
    try {
      const [s, e] = await Promise.all([api('supervision_etat'), api('equipe')]);
      setCfg({ active: s.active, frequence: s.frequence }); setEq(e.equipe);
    } catch (e) { notif(e.message, 1); }
  }, [notif]);
  useEffect(() => { charger(); }, [charger]);
  const enregistrer = async (c) => {
    try { await api('supervision_config', c); setCfg(c); notif(c.active ? `Contrôle activé : toutes les ${c.frequence} min` : 'Contrôle désactivé'); rechargerSup?.(); }
    catch (e) { notif(e.message, 1); charger(); }
  };
  const definirPin = async (retirer) => {
    try { await api('superviseur_pin', retirer ? { utilisateur_id: pinPour.id, retirer: true } : { utilisateur_id: pinPour.id, pin }); notif(retirer ? 'Superviseur retiré' : `PIN de supervision défini pour ${pinPour.nom}`); setPinPour(null); setPin(''); charger(); rechargerSup?.(); }
    catch (e) { notif(e.message, 1); }
  };
  const voirHist = async () => { try { setHist((await api('supervision_historique')).controles); } catch (e) { notif(e.message, 1); } };
  if (!cfg) return null;
  return (<>
    <div className="card"><h2>Contrôle de supervision</h2>
      <p className="muted" style={{ marginTop: 4 }}>Toutes les {cfg.frequence} minutes, le superviseur confirme sa présence avec son PIN. Sinon, seules les ventes sont mises en pause.</p>
      <label>Contrôle</label>
      <div className="chips">{[[false, 'Désactivé'], [true, 'Activé']].map(([v, l]) => <button key={l} className={cfg.active === v ? 'on' : ''} onClick={() => enregistrer({ ...cfg, active: v })}>{l}</button>)}</div>
      <label>Fréquence</label>
      <div className="chips">{[15, 30, 45, 60].map(f => <button key={f} className={cfg.frequence === f ? 'on' : ''} onClick={() => enregistrer({ ...cfg, frequence: f })}>{f} min</button>)}</div>
      <label>Superviseurs</label>
      <div className="list">{eq.map(x => <button key={x.id} className="item" onClick={() => { setPinPour(x); setPin(''); }}>
        <div className="t"><b>{x.nom}</b><small>{x.superviseur ? 'PIN de supervision défini' : 'Pas superviseur'}</small></div>
        {x.superviseur ? <span className="badge ok">Superviseur</span> : <Icone n="chevron" t={18} className="chev" />}</button>)}</div>
      <div style={{ height: 8 }} /><button className="btn sec" onClick={voirHist}>Voir l'historique des contrôles</button>
      {hist && (hist.length === 0 ? <p className="muted" style={{ marginTop: 10 }}>Aucun contrôle pour le moment.</p> :
        <div className="list" style={{ marginTop: 8 }}>{hist.slice(0, 50).map(h => <div key={h.id} className="item"><div className="t"><b>{LIB[h.evenement] || h.evenement}</b>
          <small>{new Date(h.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}{h.utilisateurs?.nom ? ' · ' + h.utilisateurs.nom : ''}{h.evenement === 'validation' && h.retard_secondes > 0 ? ` · ${Math.round(h.retard_secondes / 60)} min de retard` : ''}</small></div></div>)}</div>)}
    </div>
    <Feuille onClose={() => setPinPour(null)}>{pinPour && <>
      <h2>PIN de supervision · {pinPour.nom}</h2>
      <p className="muted">Ce code est personnel et différent du PIN de connexion. Il sert à confirmer la présence du superviseur.</p>
      <label>{pinPour.superviseur ? 'Nouveau PIN de supervision' : 'PIN de supervision (4 à 6 chiffres)'}</label>
      <input type="password" inputMode="numeric" maxLength={6} autoComplete="new-password" value={pin} onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
      <div style={{ height: 14 }} /><button className="btn" disabled={pin.length < 4} onClick={() => definirPin(false)}>Enregistrer le PIN</button>
      {pinPour.superviseur && <><div style={{ height: 10 }} /><button className="btn rouge" onClick={() => definirPin(true)}>Ne plus être superviseur</button></>}
    </>}</Feuille>
  </>);
}
