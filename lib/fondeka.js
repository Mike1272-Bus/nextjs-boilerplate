// ---------- Fondeka : paiement Mobile Money des factures My automation ----------
// Doc : https://web.fondeka.com/api-guides (API Business v1).
// Le client reçoit une demande sur son téléphone et la valide avec son code secret.
// Une facture n'est marquée payée qu'après confirmation par Fondeka (message signé + relecture du statut),
// jamais sur la seule parole du client.
import crypto from 'node:crypto';
import { normTel } from './server';

const BASE = (process.env.FONDEKA_API_URL || 'https://api.fondeka.com').replace(/\/+$/, '');

const cle = () => String(process.env.FONDEKA_API_KEY || '').trim();
const business = () => String(process.env.FONDEKA_BUSINESS_ID || '').trim();
export const fondekaActif = () => !!(cle() && /^\d+$/.test(business()));
// La clé choisit l'environnement (LIVE ou SANDBOX) ; les deux utilisent les mêmes adresses
export const fondekaEnvironnement = () => /^fdk_(sandbox_|biz_sandbox_|biz_test_)/.test(cle()) ? 'SANDBOX' : 'LIVE';

// Opérateurs proposés au client → code Fondeka (abonnements en dollars, comptes Mobile Money de RDC)
export const METHODES = {
  mpesa: 'MPESA_DRC',
  airtel: 'AIRTEL_MONEY_DRC',
  orange: 'ORANGE_MONEY_DRC',
  afrimoney: 'AFRIMONEY_DRC'
};
export const NOMS_METHODES = { mpesa: 'M-Pesa', airtel: 'Airtel Money', orange: 'Orange Money', afrimoney: 'Afrimoney' };

// Numéro RDC au format international demandé par Fondeka : +243 suivi de 9 chiffres
export function telFondeka(t) {
  const n = normTel(t);
  return /^243\d{9}$/.test(n) ? '+' + n : null;
}

// Statuts Fondeka → statuts enregistrés dans paiements_fondeka
export const STATUTS = { ACCEPTED: 'accepte', PROCESSING: 'en_cours', COMPLETED: 'reussi', FAILED: 'echoue' };
export const TERMINAUX = ['reussi', 'echoue', 'erreur'];

export class ErreurFondeka extends Error {
  constructor(http, corps) {
    super(corps?.errorCode || `HTTP ${http}`);
    this.http = http; this.code = corps?.errorCode || null; this.corps = corps;
  }
}

async function appel(methode, chemin, corps, idempotence) {
  const headers = { 'X-API-Key': cle(), Accept: 'application/json' };
  if (corps) headers['Content-Type'] = 'application/json';
  if (idempotence) headers['Idempotency-Key'] = idempotence;
  const r = await fetch(`${BASE}/business-api/v1/businesses/${business()}${chemin}`, {
    method: methode, headers, body: corps ? JSON.stringify(corps) : undefined, signal: AbortSignal.timeout(15000), cache: 'no-store'
  });
  const json = await r.json().catch(() => null);
  if (!r.ok) throw new ErreurFondeka(r.status, json);
  return json;
}

// Frais à la charge du client : le montant demandé est ce que My automation reçoit, Fondeka ajoute ses frais.
const demande = ({ montant, methode, tel, reference }) => ({
  amount: Math.round(Number(montant) * 100) / 100,
  currency: 'USD',
  paymentMethodName: METHODES[methode],
  ...(tel ? { accountRef: tel } : {}),
  ...(reference ? { orderReference: reference } : {}),
  feeApplicationMode: 'EXCLUSIVE'
});

export const devis = p => appel('POST', '/collections/quote', demande(p));
export const encaisser = (p, idempotence) => appel('POST', '/collections', demande(p), idempotence);
export const lireTransaction = reference => appel('GET', `/transactions/${encodeURIComponent(reference)}`);

// Message clair pour le client quand Fondeka refuse la demande (les détails techniques restent dans les journaux)
export function messageErreur(err) {
  const c = err?.code || '';
  if (err?.http === 429) return 'Trop de demandes en même temps. Réessayez dans une minute.';
  if (['DESTINATION_REQUIRED', 'INVALID_REQUEST'].includes(c)) return 'Vérifiez le numéro de téléphone, puis réessayez.';
  if (['PAYMENT_METHOD_UNAVAILABLE', 'PAYMENT_METHOD_NOT_FOUND', 'FX_ROUTE_UNAVAILABLE', 'WARNING_MESSAGE', 'MOBILE_MONEY_COUNTRY_NOT_ENABLED',
    'CROSS_BORDER_TRANSACTION_DISABLED'].includes(c)) return 'Ce moyen de paiement n\'est pas disponible pour le moment. Essayez un autre opérateur ou une autre façon de payer.';
  return 'Le paiement en ligne est indisponible pour le moment. Utilisez une autre façon de payer ou contactez My automation au 083 17 10 181.';
}

// ---------- Message signé envoyé par Fondeka (webhook) ----------
// Signature : v1=hex(HMAC-SHA256(secret, horodatage + "." + corps brut)), horodatage accepté à ±300 s.
// Le secret de signature se lit dans FONDEKA_WEBHOOK_SECRET, ou à défaut dans FONDEKA_WEBHOOK.
// Si la valeur est une adresse (https://…) et non le secret, les messages sont refusés et l'erreur est notée dans les journaux.
export function secretWebhook() {
  const nom = process.env.FONDEKA_WEBHOOK_SECRET ? 'FONDEKA_WEBHOOK_SECRET' : 'FONDEKA_WEBHOOK';
  const v = String(process.env[nom] || '').trim();
  if (!v) { console.error('Fondeka : secret de webhook manquant (FONDEKA_WEBHOOK_SECRET). Les confirmations de paiement sont refusées.'); return null; }
  if (/^https?:\/\//i.test(v)) { console.error(`Fondeka : secret de webhook invalide dans ${nom} (c'est une adresse, pas le secret de signature). Les confirmations de paiement sont refusées.`); return null; }
  return v;
}

export function signatureValide(corpsBrut, horodatage, signature, secret = secretWebhook(), maintenant = Date.now()) {
  if (!secret || !/^\d+$/.test(String(horodatage || '')) || !/^v1=[a-f0-9]{64}$/.test(String(signature || ''))) return false;
  if (Math.abs(maintenant / 1000 - Number(horodatage)) > 300) return false;
  const attendu = 'v1=' + crypto.createHmac('sha256', secret).update(Buffer.concat([Buffer.from(`${horodatage}.`, 'utf8'), Buffer.from(corpsBrut)])).digest('hex');
  return crypto.timingSafeEqual(Buffer.from(attendu), Buffer.from(String(signature)));
}
