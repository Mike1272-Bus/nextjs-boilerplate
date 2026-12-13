'use client';
// Mode hors ligne : quand le réseau coupe, la vente est gardée dans le téléphone
// (avec sa date et son heure), puis envoyée toute seule dès que le réseau revient.
import { useEffect, useState, useCallback, useRef } from 'react';

const CLE_FILE = 'ma_ventes_attente';
const CLE_ME = 'ma_me';
const CLE_ARTICLES = 'ma_articles';
const EVT = 'ventes-attente';

const lire = (cle, def) => { try { return JSON.parse(localStorage.getItem(cle) || 'null') ?? def; } catch { return def; } };
const ecrire = (cle, v) => { try { localStorage.setItem(cle, JSON.stringify(v)); return true; } catch { return false; } };

// ---------- Copie locale du profil et des articles (pour ouvrir l'app sans réseau) ----------
export const garderMe = me => ecrire(CLE_ME, { ...me, garde_le: new Date().toISOString() });
export const meGarde = () => lire(CLE_ME, null);
export const oublierCopies = () => { try { localStorage.removeItem(CLE_ME); localStorage.removeItem(CLE_ARTICLES); localStorage.removeItem('ma_tableau'); } catch {} };
export const garderArticles = (uid, articles) => ecrire(CLE_ARTICLES, { uid, articles });
export const articlesGardes = uid => { const c = lire(CLE_ARTICLES, null); return c && c.uid === uid ? c.articles : null; };

// ---------- File des ventes en attente ----------
export const fileVentes = () => lire(CLE_FILE, []);
const ecrireFile = f => { const okk = ecrire(CLE_FILE, f); try { window.dispatchEvent(new Event(EVT)); } catch {} return okk; };
const nouvelleRef = () => (crypto?.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 12));

export function garderVente({ uid, boutique_id, lignes }) {
  const v = { ref: nouvelleRef(), uid, boutique_id, vendu_le: new Date().toISOString(),
    lignes: lignes.map(l => ({ article_id: l.a.id, quantite: l.n, nom: l.a.nom, prix: Number(l.a.prix_vente) || 0 })) };
  v.total = v.lignes.reduce((s, l) => s + l.quantite * l.prix, 0);
  if (!ecrireFile([...fileVentes(), v])) throw new Error('Mémoire du téléphone pleine : la vente n\'a pas pu être gardée.');
  return v;
}

// Le stock affiché tient compte des ventes pas encore envoyées
export function appliquerFile(articles, uid) {
  const f = fileVentes().filter(v => !uid || v.uid === uid);
  if (!f.length || !articles) return articles;
  const moins = {};
  f.forEach(v => v.lignes.forEach(l => { const k = l.article_id + '|' + v.boutique_id; moins[k] = (moins[k] || 0) + l.quantite; }));
  return articles.map(a => {
    const stock = { ...a.stock };
    [...new Set(Object.keys(stock).concat(f.map(v => v.boutique_id)))].forEach(b => { const d = moins[a.id + '|' + b]; if (d) stock[b] = (stock[b] ?? 0) - d; });
    return { ...a, stock };
  });
}

export const erreurReseau = e => !!e?.reseau;

// ---------- Envoi automatique au retour du réseau ----------
export function useVentesAttente(me, api, notif) {
  const uid = me?.user?.id;
  const [attente, setAttente] = useState(0);
  const [enLigne, setEnLigne] = useState(true);
  const enCours = useRef(false);
  const compter = useCallback(() => setAttente(fileVentes().filter(v => v.uid === uid).length), [uid]);

  const envoyer = useCallback(async () => {
    if (!uid || enCours.current) return;
    const mes = fileVentes().filter(v => v.uid === uid);
    if (!mes.length) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    enCours.current = true;
    try {
      const r = await api('ventes_hors_ligne', { ventes: mes.slice(0, 50).map(({ ref, boutique_id, vendu_le, lignes }) => ({ ref, boutique_id, vendu_le, lignes: lignes.map(({ article_id, quantite }) => ({ article_id, quantite })) })) });
      setEnLigne(true);
      const finies = new Set(), refusees = [];
      (r.resultats || []).forEach(x => { if (x.ok) finies.add(x.ref); else if (x.definitif) { finies.add(x.ref); refusees.push(x); } });
      ecrireFile(fileVentes().filter(v => !finies.has(v.ref)));
      const nOk = (r.resultats || []).filter(x => x.ok).length;
      const negatif = (r.resultats || []).some(x => x.ok && x.negatif?.length);
      if (refusees.length) notif(`${refusees.length} vente(s) sans réseau refusée(s) : ${refusees[0].erreur}`, 1);
      else if (nOk) notif(`${nOk} vente(s) faite(s) sans réseau envoyée(s) · stock à jour${negatif ? ' · stock négatif à vérifier' : ''}`, negatif ? 1 : 0);
      if (nOk || refusees.length) window.dispatchEvent(new Event('ventes-envoyees'));
    } catch (e) {
      if (erreurReseau(e)) setEnLigne(false);
      // Les autres erreurs (session, mise à jour, serveur) : les ventes restent gardées, on réessaie plus tard
    } finally { enCours.current = false; compter(); }
  }, [uid, api, notif, compter]);

  useEffect(() => {
    if (!uid) return;
    compter();
    setEnLigne(navigator.onLine !== false);
    envoyer();
    const enl = () => { setEnLigne(true); envoyer(); };
    const hl = () => setEnLigne(false);
    const rok = () => setEnLigne(v => { if (!v) setTimeout(envoyer, 0); return true; });
    const vis = () => { if (document.visibilityState === 'visible') envoyer(); };
    const t = setInterval(envoyer, 30000);
    window.addEventListener('online', enl); window.addEventListener('offline', hl);
    window.addEventListener('reseau-ok', rok); window.addEventListener('reseau-ko', hl);
    window.addEventListener(EVT, compter); document.addEventListener('visibilitychange', vis);
    return () => { clearInterval(t); window.removeEventListener('online', enl); window.removeEventListener('offline', hl); window.removeEventListener('reseau-ok', rok); window.removeEventListener('reseau-ko', hl); window.removeEventListener(EVT, compter); document.removeEventListener('visibilitychange', vis); };
  }, [uid, envoyer, compter]);

  return { attente, enLigne, envoyer, setEnLigne };
}

// Dernier tableau de bord gardé (pour ne pas laisser l'accueil vide sans réseau)
const CLE_TABLEAU = 'ma_tableau';
export const garderTableau = (uid, t) => ecrire(CLE_TABLEAU, { uid, t });
export const tableauGarde = uid => { const c = lire(CLE_TABLEAU, null); return c && c.uid === uid ? c.t : null; };
