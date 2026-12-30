// ---------- Alerte email à Mike : abonnements qui se terminent demain ----------
// Un seul email récapitulatif, envoyé chaque soir par la tâche de 20h (GET /api/cron), et seulement s'il y a des clients.
// Service gratuit Resend (3 000 emails/mois). Le destinataire est UNIQUEMENT l'adresse ALERTE_EMAIL :
// avec l'expéditeur de test onboarding@resend.dev, Resend refuse d'ailleurs tout autre destinataire que le titulaire du compte.
// Aucun email n'est jamais envoyé à un client.
import { normTel, aujourdhuiLocal, ajouterJoursDate } from './server';
import { creerFacture, lienFacture, APP_URL as APP } from './paiement';

const API = () => (process.env.RESEND_API_URL || 'https://api.resend.com').replace(/\/+$/, '');
export const alerteActive = () => !!(process.env.RESEND_API_KEY && /^\S+@\S+\.\S+$/.test(String(process.env.ALERTE_EMAIL || '').trim()));

const echapper = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const dateFr = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
const estEssai = e => Number(e.frais_installation) === 0 && e.installation_payee_le && e.abonnement_fin
  && Math.round((new Date(e.abonnement_fin) - new Date(e.installation_payee_le)) / 864e5) <= 7;

// Message que Mike peut envoyer au client en un clic (lien WhatsApp pré-rempli). Pas envoyé automatiquement.
export const texteRappelClient = c => `Bonjour${c.patron ? ' ' + c.patron : ''},\n\nVotre ${c.essai ? 'essai gratuit' : 'abonnement'} My automation se termine demain, le ${dateFr(c.fin)}.\n\nPour garder votre application active : ${c.montant} $ par mois.\nVotre facture, avec le paiement Mobile Money : ${c.lien}\n\nVos articles, ventes et clients restent en sécurité.\n\nMike, My automation`;

// Clients dont le dernier jour d'abonnement (ou d'essai) est demain
export async function clientsFinDemain(sb) {
  const demain = ajouterJoursDate(aujourdhuiLocal(), 1);
  const { data } = await sb.from('entreprises').select('id,code,nom,whatsapp_patron,abonnement_fin,abonnement_actif,montant_mensuel,frais_installation,installation_payee,installation_payee_le')
    .eq('abonnement_fin', demain).eq('installation_payee', true).order('nom');
  const out = [];
  for (const e of (data || []).filter(x => x.abonnement_actif !== false)) {
    const { data: p } = await sb.from('utilisateurs').select('nom').eq('entreprise_id', e.id).eq('role', 'patron').order('created_at').limit(1);
    let lien = null;
    try { lien = lienFacture((await creerFacture(sb, e, 'mensuel')).facture_id); } catch (err) { console.warn('alerte : facture', e.code, err?.message || err); }
    const c = { code: e.code, nom: e.nom, patron: p?.[0]?.nom || '', whatsapp: normTel(e.whatsapp_patron) || null, fin: e.abonnement_fin,
      montant: Number(e.montant_mensuel ?? 10), essai: !!estEssai(e), lien };
    c.wa = c.whatsapp && lien ? `https://wa.me/${c.whatsapp}?text=${encodeURIComponent(texteRappelClient(c))}` : null;
    out.push(c);
  }
  return { demain, clients: out };
}

export function emailAlerte({ demain, clients }) {
  const n = clients.length;
  const sujet = n ? `Hermes : ${n} abonnement${n > 1 ? 's se terminent' : ' se termine'} demain (${dateFr(demain)})` : `Hermes : aucun abonnement ne se termine demain`;
  const bloc = c => `
    <tr><td style="padding:16px;border:1px solid #e3e5ea;border-radius:14px;background:#ffffff">
      <div style="font:800 17px/1.3 Arial,sans-serif;color:#0d1650">${echapper(c.nom)} <span style="font-weight:400;color:#5d626e">· ${echapper(c.code)}</span></div>
      <div style="font:14px/1.5 Arial,sans-serif;color:#5d626e;margin-top:4px">${c.essai ? 'Essai gratuit' : 'Abonnement'} · dernier jour demain · ${c.montant} $ / mois${c.patron ? ' · ' + echapper(c.patron) : ''}</div>
      <div style="font:14px/1.5 Arial,sans-serif;color:#0d1650;margin-top:4px">WhatsApp : ${c.whatsapp ? '+' + echapper(c.whatsapp) : 'pas de numéro'}</div>
      <div style="margin-top:12px">
        ${c.wa ? `<a href="${echapper(c.wa)}" style="display:inline-block;background:#0019dd;color:#ffffff;text-decoration:none;font:700 14px Arial,sans-serif;padding:10px 16px;border-radius:999px">Envoyer le rappel sur WhatsApp</a>` : ''}
        ${c.lien ? `<a href="${echapper(c.lien)}" style="display:inline-block;color:#0019dd;font:700 14px Arial,sans-serif;padding:10px 6px">Voir sa facture</a>` : ''}
      </div>
    </td></tr><tr><td style="height:10px"></td></tr>`;
  const html = `<!doctype html><html><body style="margin:0;background:#ebeef7;padding:20px 10px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto">
    <tr><td style="background:#0019dd;border-radius:22px;padding:22px 22px 26px">
      <div style="font:800 15px Arial,sans-serif;color:#5ee8b8">Hermes · My automation</div>
      <div style="font:800 24px/1.2 Arial,sans-serif;color:#ffffff;margin-top:8px">${n ? `${n} client${n > 1 ? 's arrivent' : ' arrive'} au bout demain` : 'Rien à relancer demain'}</div>
      <div style="font:15px/1.4 Arial,sans-serif;color:#c3cbff;margin-top:6px">Dernier jour : ${dateFr(demain)}. Après, l'application se met en pause.</div>
    </td></tr>
    <tr><td style="height:14px"></td></tr>
    ${n ? clients.map(bloc).join('') : `<tr><td style="padding:16px;border-radius:14px;background:#ffffff;font:15px Arial,sans-serif;color:#0d1650">Aucun essai ni abonnement ne se termine demain.</td></tr>`}
    <tr><td style="font:12px/1.5 Arial,sans-serif;color:#5d626e;padding:8px 4px">Email envoyé à toi seul chaque soir à 20h quand un client arrive au bout. Le bouton WhatsApp prépare le message ; c'est toi qui l'envoies.</td></tr>
  </table></body></html>`;
  const text = n ? clients.map(c => `${c.nom} (${c.code}) · ${c.essai ? 'essai' : 'abonnement'} · ${c.montant} $ · WhatsApp ${c.whatsapp ? '+' + c.whatsapp : 'absent'}${c.lien ? '\nFacture : ' + c.lien : ''}`).join('\n\n')
    : 'Aucun essai ni abonnement ne se termine demain.';
  return { sujet, html, text: `Dernier jour : ${dateFr(demain)}\n\n${text}` };
}

// forcer = true : envoi même sans client (bouton de test dans /admin)
export async function envoyerAlerte(sb, { forcer = false } = {}) {
  if (!alerteActive()) return { envoye: false, raison: 'non_configure' };
  const donnees = await clientsFinDemain(sb);
  if (!donnees.clients.length && !forcer) return { envoye: false, raison: 'aucun_client', demain: donnees.demain };
  const m = emailAlerte(donnees);
  const r = await fetch(`${API()}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.ALERTE_EXPEDITEUR || 'Hermes <onboarding@resend.dev>', to: [String(process.env.ALERTE_EMAIL).trim()],
      subject: m.sujet, html: m.html, text: m.text }),
    signal: AbortSignal.timeout(10000), cache: 'no-store'
  });
  const rep = await r.json().catch(() => null);
  if (!r.ok) {
    console.error('Alerte email refusée par Resend :', r.status, rep?.name || '', rep?.message || '');
    return { envoye: false, raison: 'refus_resend', statut: r.status, message: String(rep?.message || '').slice(0, 200), clients: donnees.clients.length };
  }
  return { envoye: true, clients: donnees.clients.length, demain: donnees.demain };
}

// Email à Mike quand un client crée son compte seul (écran « Créer mon compte »). Silencieux si l'email n'est pas réglé.
export async function alerteNouveauCompte(c) {
  if (!alerteActive()) return { envoye: false, raison: 'non_configure' };
  const fin = c.fin ? dateFr(c.fin) : '';
  const wa = c.whatsapp ? `https://wa.me/${normTel(c.whatsapp)}` : null;
  const html = `<!doctype html><html><body style="margin:0;background:#ebeef7;padding:20px 10px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto">
    <tr><td style="background:#0019dd;border-radius:22px;padding:22px 22px 26px">
      <div style="font:800 15px Arial,sans-serif;color:#5ee8b8">Hermes · nouveau compte</div>
      <div style="font:800 24px/1.2 Arial,sans-serif;color:#ffffff;margin-top:8px">${echapper(c.nom)} vient de créer son compte</div>
      <div style="font:15px/1.4 Arial,sans-serif;color:#c3cbff;margin-top:6px">Essai gratuit jusqu'au ${echapper(fin)}.</div>
    </td></tr>
    <tr><td style="height:14px"></td></tr>
    <tr><td style="padding:16px;border-radius:14px;background:#ffffff;font:15px/1.6 Arial,sans-serif;color:#0d1650">
      Code entreprise : <b>${echapper(c.code)}</b><br>Responsable : ${echapper(c.responsable)}<br>WhatsApp : ${c.whatsapp ? '+' + echapper(normTel(c.whatsapp)) : 'absent'}
      ${wa ? `<div style="margin-top:12px"><a href="${echapper(wa)}" style="display:inline-block;background:#0019dd;color:#ffffff;text-decoration:none;font:700 14px Arial,sans-serif;padding:10px 16px;border-radius:999px">Lui écrire sur WhatsApp</a></div>` : ''}
    </td></tr>
    <tr><td style="font:12px/1.5 Arial,sans-serif;color:#5d626e;padding:8px 4px">Le compte apparaît aussi dans /admin/essais.</td></tr>
  </table></body></html>`;
  const r = await fetch(`${API()}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.ALERTE_EXPEDITEUR || 'Hermes <onboarding@resend.dev>', to: [String(process.env.ALERTE_EMAIL).trim()],
      subject: `Hermes : nouveau compte, ${c.nom} (${c.code})`, html,
      text: `${c.nom} vient de créer son compte Hermes.\nCode : ${c.code}\nResponsable : ${c.responsable}\nWhatsApp : ${c.whatsapp ? '+' + normTel(c.whatsapp) : 'absent'}\nEssai jusqu'au ${fin}` }),
    signal: AbortSignal.timeout(10000), cache: 'no-store'
  });
  if (!r.ok) console.error('Alerte nouveau compte refusée par Resend :', r.status);
  return { envoye: r.ok };
}

// ---------- Alerte email à Mike : un client a demandé la suppression de son compte (depuis l'app) ----------
export async function alerteSuppressionCompte(c) {
  if (!alerteActive()) return { envoye: false, raison: 'non_configure' };
  const texte = c.tout
    ? `${c.nom} (code ${c.code}) a demandé la suppression de son compte Hermes depuis l'application.\nDemandé par : ${c.responsable}\nLe compte est déjà coupé (plus personne ne peut se connecter). Effacez ses données dans les 30 jours.`
    : `${c.responsable}, membre de ${c.nom} (code ${c.code}), a supprimé son accès à Hermes depuis l'application.\nSon accès est coupé. Le reste de l'entreprise continue normalement.`;
  const html = `<!doctype html><html><body style="margin:0;background:#ebeef7;padding:20px 10px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto">
    <tr><td style="background:#0019dd;border-radius:22px;padding:22px"><div style="font:800 15px Arial,sans-serif;color:#5ee8b8">Hermes · suppression de compte</div>
    <div style="font:800 22px/1.25 Arial,sans-serif;color:#ffffff;margin-top:8px">${echapper(c.tout ? `${c.nom} a demandé la suppression de son compte` : `${c.responsable} a supprimé son accès`)}</div></td></tr>
    <tr><td style="height:14px"></td></tr>
    <tr><td style="padding:16px;border-radius:14px;background:#ffffff;font:15px/1.6 Arial,sans-serif;color:#0d1650">${echapper(texte).replace(/\n/g, '<br>')}</td></tr></table></body></html>`;
  const r = await fetch(`${API()}/emails`, {
    method: 'POST', headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.ALERTE_EXPEDITEUR || 'Hermes <onboarding@resend.dev>', to: [String(process.env.ALERTE_EMAIL).trim()],
      subject: `Hermes : suppression de compte, ${c.nom} (${c.code})`, html, text: texte }),
    signal: AbortSignal.timeout(10000), cache: 'no-store'
  }).catch(() => null);
  return { envoye: !!r?.ok };
}

// Email à Mike quand un client signale avoir payé (par le lien Fondeka ou un autre moyen) : il confirme dans /admin.
// Silencieux si l'email n'est pas réglé. Jamais d'email au client.
const MOYEN = { fondeka_lien: 'lien Fondeka', mpesa: 'M-Pesa', airtel: 'Airtel Money', orange: 'Orange Money', mtn: 'MTN', carte: 'carte' };
export async function alertePaiementDeclare(c) {
  if (!alerteActive()) return { envoye: false, raison: 'non_configure' };
  const admin = `${APP()}/admin`;
  const moyen = MOYEN[c.operateur] || c.operateur || '?';
  const montant = `${Number(c.montant)} $`;
  const html = `<!doctype html><html><body style="margin:0;background:#eaf7f1;padding:20px 10px">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto">
    <tr><td style="background:#0b8a5e;border-radius:22px;padding:22px 22px 26px">
      <div style="font:800 15px Arial,sans-serif;color:#d6fbee">Hermes · paiement à confirmer</div>
      <div style="font:800 24px/1.2 Arial,sans-serif;color:#ffffff;margin-top:8px">${echapper(c.nom)} dit avoir payé ${echapper(montant)}</div>
      <div style="font:15px/1.4 Arial,sans-serif;color:#d6fbee;margin-top:6px">${c.type === 'installation' ? 'Installation' : 'Abonnement 1 mois'} · par ${echapper(moyen)}</div>
    </td></tr>
    <tr><td style="height:14px"></td></tr>
    <tr><td style="padding:16px;border-radius:14px;background:#ffffff;font:15px/1.6 Arial,sans-serif;color:#0d1650">
      Code entreprise : <b>${echapper(c.code)}</b><br>Référence : <b>${echapper(c.transaction || 'non donnée')}</b>
      <div style="margin-top:10px;color:#5d626e">Vérifie dans Fondeka que l'argent est arrivé avec cette référence, puis confirme ou refuse dans /admin, rubrique Paiements.</div>
      <div style="margin-top:12px"><a href="${echapper(admin)}" style="display:inline-block;background:#5ee8b8;color:#00117a;text-decoration:none;font:700 14px Arial,sans-serif;padding:10px 16px;border-radius:999px">Ouvrir /admin</a></div>
    </td></tr>
    <tr><td style="font:12px/1.5 Arial,sans-serif;color:#5d626e;padding:8px 4px">L'abonnement ne repart que quand tu appuies sur Confirmer.</td></tr>
  </table></body></html>`;
  const r = await fetch(`${API()}/emails`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.ALERTE_EXPEDITEUR || 'Hermes <onboarding@resend.dev>', to: [String(process.env.ALERTE_EMAIL).trim()],
      subject: `Hermes : paiement à confirmer, ${c.nom} (${montant})`, html,
      text: `${c.nom} (${c.code}) dit avoir payé ${montant} par ${moyen}.\nRéférence : ${c.transaction || 'non donnée'}\nVérifie dans Fondeka, puis confirme ou refuse dans ${admin} (rubrique Paiements).` }),
    signal: AbortSignal.timeout(10000), cache: 'no-store'
  });
  if (!r.ok) console.error('Alerte paiement signalé refusée par Resend :', r.status);
  return { envoye: r.ok };
}
