// Alertes sur le téléphone (app Hermes des stores) par Firebase Cloud Messaging.
// Gratuit. Il faut seulement la clé du compte de service Firebase dans Vercel :
//   FIREBASE_SERVICE_ACCOUNT = contenu du fichier JSON téléchargé dans Firebase (Paramètres du projet > Comptes de service).
// Sans cette clé, rien n'est envoyé et l'app continue normalement.
import crypto from 'node:crypto';

let jeton = null;
const compte = () => {
  try {
    const c = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || 'null');
    return c?.client_email && c?.private_key && c?.project_id ? c : null;
  } catch { return null; }
};
export const pushActif = () => !!compte();

async function acces(c) {
  if (jeton && jeton.fin > Date.now() + 60e3) return jeton.v;
  const now = Math.floor(Date.now() / 1000);
  const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
  const tete = b64({ alg: 'RS256', typ: 'JWT' });
  const corps = b64({ iss: c.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud: 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 });
  const signature = crypto.sign('RSA-SHA256', Buffer.from(`${tete}.${corps}`), c.private_key).toString('base64url');
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${tete}.${corps}.${signature}` }),
    signal: AbortSignal.timeout(8000)
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error('Firebase a refusé la clé : ' + (j.error_description || j.error || r.status));
  jeton = { v: j.access_token, fin: Date.now() + (j.expires_in || 3600) * 1000 };
  return jeton.v;
}

// Titre court selon le sujet du message (les mêmes sujets que les messages WhatsApp)
const TITRES = [[/^stock_bas/, 'Stock bas'], [/^stock_negatif/, 'Stock à recompter'], [/^rapport_jour/, 'Compte rendu du jour'],
  [/^rapport_semaine/, 'Compte rendu de la semaine'], [/^rappel_essai/, 'Votre essai Hermes'], [/^rappel_abonnement/, 'Votre abonnement Hermes']];
export const titrePush = sujet => TITRES.find(([r]) => r.test(sujet || ''))?.[1] || null;

// Texte WhatsApp → texte de notification : sans gras, sans émoji, sans signature, sur une ligne
export function textePush(sujet, texte) {
  if (/^rappel_/.test(sujet || '')) {
    // Pas de prix ni de lien de paiement dans la notification (règle Apple) : juste l'information utile
    const m = String(texte).match(/se termine (aujourd'hui|dans \d+ jours?)/);
    const quoi = /^rappel_essai/.test(sujet) ? 'Votre essai gratuit' : 'Votre abonnement';
    return `${quoi} ${m ? 'se termine ' + m[1] : 'se termine bientôt'}. Vos données restent en sécurité.`;
  }
  return String(texte || '')
    .replace(/\p{Extended_Pictographic}|\uFE0F/gu, '')
    .replace(/[*_~]/g, '')
    .replace(/—\s*My automation\s*$/i, '')
    .split('\n').map(l => l.trim()).filter(Boolean).join(' · ')
    .replace(/\s+/g, ' ').trim().slice(0, 240);
}

// Envoie une alerte aux téléphones des responsables (ou des rôles donnés) d'une entreprise
export async function pousser(sb, entrepriseId, { titre, texte, sujet = 'message', roles = ['patron'] }) {
  const c = compte();
  if (!c || !entrepriseId || !titre) return { envoyes: 0 };
  try {
    const { data: users } = await sb.from('utilisateurs').select('id').eq('entreprise_id', entrepriseId).eq('actif', true).in('role', roles);
    const ids = (users || []).map(u => u.id);
    if (!ids.length) return { envoyes: 0 };
    const { data: apps, error } = await sb.from('appareils_push').select('id,token').in('utilisateur_id', ids);
    if (error || !apps?.length) return { envoyes: 0 };
    const acc = await acces(c);
    let envoyes = 0;
    await Promise.all(apps.map(async a => {
      const r = await fetch(`https://fcm.googleapis.com/v1/projects/${c.project_id}/messages:send`, {
        method: 'POST', headers: { Authorization: `Bearer ${acc}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: { token: a.token, notification: { title: titre, body: texte }, data: { sujet: String(sujet) },
          android: { priority: 'HIGH', notification: { color: '#0019dd' } }, apns: { payload: { aps: { sound: 'default' } } } } }),
        signal: AbortSignal.timeout(8000)
      }).catch(() => null);
      if (r?.ok) { envoyes++; return; }
      // Téléphone désinstallé ou jeton périmé : on l'oublie
      const j = r ? await r.json().catch(() => null) : null;
      const code = j?.error?.details?.find?.(d => d.errorCode)?.errorCode || j?.error?.status;
      if (r && (r.status === 404 || code === 'UNREGISTERED')) await sb.from('appareils_push').delete().eq('id', a.id);
    }));
    return { envoyes };
  } catch (e) { console.warn('alerte téléphone :', e?.message || e); return { envoyes: 0 }; }
}
