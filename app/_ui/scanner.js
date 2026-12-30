'use client';
// Scanner un code-barres avec la caméra.
// - App des stores : écran de scan du téléphone (module natif).
// - Navigateur : caméra + détecteur intégré au navigateur (Chrome sur Android et ordinateur).
// Si aucun des deux n'existe (ex. Safari sur iPhone), le bouton n'apparaît pas.
import { useEffect, useRef, useState } from 'react';
import { scanDisponible, scanNatif, scannerNatif, detecteurWeb, nettoyerCode } from './natif';

const IconeScan = ({ t = 20 }) => <svg viewBox="0 0 24 24" width={t} height={t} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
  <path d="M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2" /><path d="M8 9v6M11 9v6M14 9v6M17 9v6" /></svg>;

// Caméra plein écran (navigateur). Avec « continu », la caméra reste ouverte pour scanner l'article suivant.
function CameraScan({ titre, continu, onCode, onClose }) {
  const video = useRef(null);
  const [erreur, setErreur] = useState('');
  const [dernier, setDernier] = useState(null); // { ok, titre, texte }
  const vu = useRef({ code: '', t: 0 });
  const cb = useRef({ onCode, onClose }); cb.current = { onCode, onClose };
  useEffect(() => {
    let flux, arret = false, det;
    (async () => {
      try {
        det = await detecteurWeb();
        flux = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (arret) return flux.getTracks().forEach(t => t.stop());
        video.current.srcObject = flux; await video.current.play().catch(() => {});
        const boucle = async () => {
          if (arret) return;
          try {
            const r = video.current?.readyState >= 2 ? await det.detect(video.current) : [];
            const code = nettoyerCode(r?.[0]?.rawValue);
            const now = Date.now();
            if (code && !(code === vu.current.code && now - vu.current.t < 2000)) {
              vu.current = { code, t: now };
              navigator.vibrate?.(60);
              const res = await cb.current.onCode(code);
              if (!continu) { arret = true; return cb.current.onClose(); }
              setDernier(res || null);
            }
          } catch {}
          setTimeout(boucle, 180);
        };
        boucle();
      } catch (e) {
        setErreur(/Permission|NotAllowed/i.test(String(e?.name || e?.message)) ? 'Autorisez la caméra pour scanner les articles.' : 'La caméra ne peut pas s\'ouvrir sur cet appareil.');
      }
    })();
    return () => { arret = true; flux?.getTracks().forEach(t => t.stop()); };
  }, [continu]);
  return (
    <div className="scan" role="dialog" aria-label={titre}>
      <video ref={video} playsInline muted />
      <div className="scan-haut"><button onClick={onClose} aria-label="Fermer"><svg viewBox="0 0 24 24" width="18" height="18" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="M6 6l12 12M18 6 6 18" /></svg></button><b>{titre}</b><span /></div>
      <div className="scan-cadre"><i /><i /><i /><i /><b /></div>
      <p className="scan-aide">{erreur || 'Placez le code-barres dans le cadre'}</p>
      {continu && <div className="scan-feuille">
        {dernier ? <><span className={'scan-etat' + (dernier.ok ? '' : ' non')}>{dernier.ok ? 'Ajouté au panier' : 'Code inconnu'}</span><b>{dernier.titre}</b>{dernier.texte && <small>{dernier.texte}</small>}</>
          : <small>Scannez les articles du client un par un.</small>}
        <button className="btn" onClick={onClose}>{dernier?.ok ? 'Voir le panier' : 'Fermer'}</button>
      </div>}
    </div>
  );
}

// Bouton « Scanner ». onCode(code) renvoie { ok, titre, texte } pour l'affichage en mode continu.
export function BoutonScan({ titre = 'Scanner un article', continu = false, onCode, notif, className = 'btn-scan', libelle = 'Scanner' }) {
  const [dispo, setDispo] = useState(false);
  const [ouvert, setOuvert] = useState(false);
  useEffect(() => { setDispo(scanDisponible()); }, []);
  if (!dispo) return null;
  const lancer = async () => {
    if (!scanNatif()) return setOuvert(true);
    try {
      // App des stores : on enchaîne les scans tant que la personne ne ferme pas l'écran
      for (let i = 0; i < 50; i++) {
        const code = nettoyerCode(await scannerNatif());
        if (!code) break;
        const r = await onCode(code);
        if (r?.titre) notif?.(r.ok ? `${r.titre} ajouté au panier` : `${r.titre}. ${r.texte || ''}`, r.ok ? 0 : 1);
        if (!continu) break;
      }
    } catch (e) { notif?.(e.message || 'Scan impossible', 1); }
  };
  return <>
    <button type="button" className={className} onClick={lancer} aria-label={titre}><IconeScan />{libelle && <span>{libelle}</span>}</button>
    {ouvert && <CameraScan titre={titre} continu={continu} onCode={onCode} onClose={() => setOuvert(false)} />}
  </>;
}
