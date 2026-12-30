'use client';
// App des stores : Hermes s'ouvre avec l'empreinte ou le visage (si la personne l'a activé dans « Mon profil »),
// et le téléphone du responsable s'inscrit aux alertes.
import { useEffect, useState, useCallback } from 'react';
import { api } from './base';
import { estNatif, empreinteActive, verifierEmpreinte, surRetourApp, activerNotifications } from './natif';

const Empreinte = () => <svg width="70" height="70" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true">
  <path d="M12 11c0 3.5-1 6.5-3 9" /><path d="M8.5 8.5A4.5 4.5 0 0 1 16.5 11c0 2.2-.3 4.2-1 6" /><path d="M5.5 6.5A8 8 0 0 1 20 11c0 1.4-.1 2.7-.4 4" /><path d="M4 10.5c-.2 2.8.1 5.2.8 7" /><path d="M12 14.5c-.3 2.2-1 4.1-2.2 5.8" /><path d="M15.5 13.5c-.1 2.8-.7 5.2-1.8 7.3" /></svg>;

export function VerrouEmpreinte({ me, onPin }) {
  const [verrou, setVerrou] = useState(false);
  const essayer = useCallback(async () => { if (await verifierEmpreinte()) setVerrou(false); }, []);
  useEffect(() => {
    if (!estNatif() || !empreinteActive()) return;
    setVerrou(true);
    // Revenu dans l'app après plus de 30 secondes ailleurs : on redemande l'empreinte
    let quitte = 0;
    const cache = () => { if (document.hidden) quitte = Date.now(); };
    document.addEventListener('visibilitychange', cache);
    const off = surRetourApp(() => { if (empreinteActive() && quitte && Date.now() - quitte > 30000) setVerrou(true); });
    return () => { document.removeEventListener('visibilitychange', cache); off(); };
  }, []);
  useEffect(() => { if (verrou) essayer(); }, [verrou, essayer]);

  // Alertes sur le téléphone du responsable : inscription une fois par ouverture (sauf s'il les a coupées)
  useEffect(() => {
    if (!estNatif() || me?.user?.role !== 'patron') return;
    try { if (localStorage.getItem('ma_alertes') === '0' || sessionStorage.getItem('ma_push')) return; sessionStorage.setItem('ma_push', '1'); } catch {}
    activerNotifications(api);
  }, [me?.user?.role]);

  if (!verrou) return null;
  return (
    <div className="verrou" role="dialog" aria-label="Ouvrir Hermes">
      <img className="verrou-logo" src="/logo-512.png" alt="" />
      <p className="verrou-bj">Bon retour,</p>
      <h1>{me?.user?.nom}</h1>
      <p className="verrou-bq">{me?.entreprise?.nom}</p>
      <button className="verrou-emp" onClick={essayer} aria-label="Ouvrir avec l'empreinte"><Empreinte /></button>
      <b className="verrou-msg">Touchez le capteur</b><span className="verrou-msg2">pour ouvrir Hermes</span>
      <button className="verrou-pin" onClick={onPin}>Utiliser mon code PIN</button>
    </div>
  );
}
