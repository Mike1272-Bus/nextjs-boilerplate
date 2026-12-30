'use client';
import { useEffect, useState } from 'react';
// Hermes dans l'app des stores (Google Play, App Store) : accès aux fonctions du téléphone.
// L'app des stores charge le même Hermes en ligne ; ses modules natifs (caméra, notifications, empreinte)
// sont visibles ici par window.Capacitor. Sur le web, chaque fonction retombe sur ce que le navigateur sait faire.

const C = () => (typeof window !== 'undefined' ? window.Capacitor : null);
export const estNatif = () => !!C()?.isNativePlatform?.();
export const plateforme = () => (estNatif() ? C().getPlatform() : 'web'); // 'android' | 'ios' | 'web'
// Sur iPhone (app des stores), Apple interdit d'afficher un prix ou un bouton de paiement de l'abonnement.
export const estIOSNatif = () => plateforme() === 'ios';
// Version React (lue après l'affichage, pour que la page du serveur et celle du téléphone soient identiques)
export function useIOSNatif() { const [v, setV] = useState(false); useEffect(() => { setV(estIOSNatif()); }, []); return v; }
const mod = nom => (estNatif() && C()?.isPluginAvailable?.(nom) ? C().Plugins[nom] : null);

// ---------- Scan des codes-barres ----------
const FORMATS_WEB = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'qr_code'];
export function scanDisponible() {
  if (mod('BarcodeScanner')) return true;
  return typeof window !== 'undefined' && 'BarcodeDetector' in window && !!navigator.mediaDevices?.getUserMedia;
}
export const scanNatif = () => !!mod('BarcodeScanner');
// App des stores : écran de scan du téléphone. Renvoie le code lu, ou null si la personne annule.
export async function scannerNatif() {
  const m = mod('BarcodeScanner');
  if (!m) return null;
  try {
    const perm = await m.requestPermissions?.();
    if (perm && perm.camera && perm.camera !== 'granted' && perm.camera !== 'limited') throw new Error('Autorisez la caméra dans les réglages du téléphone pour scanner.');
    const r = await m.scan({ formats: [] });
    return r?.barcodes?.[0]?.rawValue || null;
  } catch (e) {
    if (/cancel/i.test(String(e?.message || e))) return null;
    throw e;
  }
}
// Navigateur : détecteur de codes-barres intégré (Chrome sur Android, ordinateur)
export async function detecteurWeb() {
  const formats = (await window.BarcodeDetector.getSupportedFormats?.().catch(() => null)) || FORMATS_WEB;
  return new window.BarcodeDetector({ formats: FORMATS_WEB.filter(f => formats.includes(f)) });
}
export const nettoyerCode = v => String(v ?? '').replace(/\s+/g, '').slice(0, 64);

// ---------- Notifications (stock bas, compte rendu, fin d'essai) ----------
// Le jeton du téléphone est envoyé au serveur, qui envoie les alertes par Firebase.
export async function activerNotifications(api) {
  const m = mod('FirebaseMessaging');
  if (!m) return false;
  try {
    const p = await m.requestPermissions();
    if (p?.receive !== 'granted') return false;
    const { token } = await m.getToken();
    if (!token) return false;
    await api('push_inscrire', { token, plateforme: plateforme() });
    return true;
  } catch (e) { console.warn('notifications :', e?.message || e); return false; }
}
export async function oublierNotifications(api) {
  const m = mod('FirebaseMessaging');
  if (!m) return;
  try { const { token } = await m.getToken(); if (token) await api('push_oublier', { token }); await m.deleteToken?.(); } catch {}
}

// ---------- Ouverture par empreinte ou visage ----------
const CLE_EMPREINTE = 'ma_empreinte';
export const empreinteDisponible = async () => {
  const m = mod('NativeBiometric');
  if (!m) return false;
  try { return !!(await m.isAvailable())?.isAvailable; } catch { return false; }
};
export const empreinteActive = () => { try { return localStorage.getItem(CLE_EMPREINTE) === '1'; } catch { return false; } };
export const reglerEmpreinte = on => { try { on ? localStorage.setItem(CLE_EMPREINTE, '1') : localStorage.removeItem(CLE_EMPREINTE); } catch {} };
export async function verifierEmpreinte() {
  const m = mod('NativeBiometric');
  if (!m) return true;
  try { await m.verifyIdentity({ reason: 'Ouvrir Hermes', title: 'Ouvrir Hermes', subtitle: 'Touchez le capteur', negativeButtonText: 'Utiliser mon code PIN' }); return true; }
  catch { return false; }
}
// L'app revient au premier plan (après être passée en arrière-plan)
export function surRetourApp(f) {
  const m = mod('App');
  if (!m) return () => {};
  let h; m.addListener('appStateChange', s => { if (s?.isActive) f(); }).then(x => { h = x; });
  return () => { h?.remove?.(); };
}
