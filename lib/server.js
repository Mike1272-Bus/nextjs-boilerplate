import { createClient } from '@supabase/supabase-js';
import crypto from 'crypto';
import { pousser, titrePush, textePush } from './push';

const URL = process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL;
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY;

export function db() {
  if (!URL || !KEY) throw new Erreur('La base de données n\'est pas encore connectée.', 503);
  // cache: 'no-store' : sinon Next.js garde en mémoire les lectures faites dans les tâches du soir (GET /api/cron)
  // et peut relire une vieille liste de clients.
  return createClient(URL, KEY, { auth: { persistSession: false }, global: { fetch: (u, o = {}) => fetch(u, { ...o, cache: 'no-store' }) } });
}

export class Erreur extends Error {
  constructor(message, status = 400) { super(message); this.status = status; }
}

const SECRET = process.env.SESSION_SECRET || KEY || 'dev-secret';

export function hashPin(pin) {
  const salt = crypto.randomBytes(16).toString('hex');
  const h = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return `${salt}:${h}`;
}
export function checkPin(pin, stored) {
  const [salt, h] = String(stored || '').split(':');
  if (!salt || !h) return false;
  const test = crypto.scryptSync(String(pin), salt, 32).toString('hex');
  return crypto.timingSafeEqual(Buffer.from(h, 'hex'), Buffer.from(test, 'hex'));
}

export function signSession(data) {
  const body = Buffer.from(JSON.stringify({ ...data, exp: Date.now() + 30 * 24 * 3600e3 })).toString('base64url');
  const sig = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  return `${body}.${sig}`;
}
export function readSession(token) {
  if (!token) return null;
  const [body, sig] = token.split('.');
  if (!body || !sig) return null;
  const good = crypto.createHmac('sha256', SECRET).update(body).digest('base64url');
  if (sig.length !== good.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(good))) return null;
  const data = JSON.parse(Buffer.from(body, 'base64url').toString());
  return data.exp > Date.now() ? data : null;
}

export function normTel(t) {
  let tel = String(t || '').replace(/\D/g, '');
  if (tel.startsWith('00')) tel = tel.slice(2);
  if (tel.startsWith('0')) tel = '243' + tel.slice(1);
  if (tel.length === 9) tel = '243' + tel;
  return tel;
}

export const whatsappActif = () => !!(process.env.WHATSAPP_TOKEN && process.env.WHATSAPP_PHONE_ID);

// suivi = { entreprise_id, sujet, utilisateur_id } : chaque envoi au client est noté dans le journal (envoyé ou échec)
// ---------- Option « Compte rendu WhatsApp » ----------
// Le prix de base (montant_mensuel) ne bouge pas : l'option s'ajoute par-dessus.
export const prixOption = e => (e && e.option_whatsapp ? Number(e.option_whatsapp_prix ?? 1) : 0);
export const prixMensuel = e => Math.round((Number(e?.montant_mensuel ?? 10) + prixOption(e)) * 100) / 100;
// Nom du modèle validé par Meta pour le compte rendu (message envoyé hors de la fenêtre de 24 h)
export const modeleRapport = () => process.env.WHATSAPP_MODELE_RAPPORT || '';
// Paramètres d'un modèle : une ligne, pas de retour à la ligne ni de grands espaces (règle Meta)
const paramModele = v => String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 300) || '—';
export function parametresRapport(entreprise, r) {
  const dv = entreprise.devise || '$';
  const f = n => (Math.round(n * 100) / 100).toLocaleString('fr-FR') + ' ' + dv;
  const jour = new Date(Date.now() + 2 * 3600e3).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });
  const quand = r.periode === 'semaine' ? 'de la semaine' : r.periode === 'mois' ? 'des 30 derniers jours' : 'du ' + jour;
  const vendeur = (r.serveurs || []).filter(v => v.total > 0)[0];
  const acheter = r.bas.length ? r.bas.slice(0, 4).map(b => `${b.article} (${b.quantite})`).join(', ') + (r.bas.length > 4 ? ` et ${r.bas.length - 4} autre(s)` : '') : 'rien, aucune rupture';
  return [quand, entreprise.nom, f(r.total), String(r.nb_articles ?? 0), vendeur ? `${vendeur.nom} (${f(vendeur.total)})` : 'aucun', acheter].map(paramModele);
}

export async function envoyerWhatsApp(to, texte, suivi = null, modele = null) {
  // App Hermes des stores : la même alerte arrive aussi en notification sur le téléphone du responsable
  const titre = suivi?.entreprise_id ? titrePush(suivi.sujet) : null;
  if (titre) await pousser(db(), suivi.entreprise_id, { titre, texte: textePush(suivi.sujet, texte), sujet: suivi.sujet });
  const noter = (ok, extra) => suivi?.entreprise_id ? journaliser(suivi.entreprise_id, ok ? 'whatsapp_envoye' : 'whatsapp_echec',
    { sujet: suivi.sujet || 'message', extrait: String(texte || '').slice(0, 160), ...extra }, suivi.utilisateur_id) : null;
  // Alerte téléphone seule (compte rendu sans l'option WhatsApp) : rien à envoyer ni à noter côté WhatsApp
  if (suivi?.pushSeul) return { ok: false, push: !!titre };
  if (!whatsappActif() || !to) { await noter(false, { raison: !to ? 'numero_absent' : 'whatsapp_non_configure' }); return { ok: false }; }
  let r;
  try {
    r = await fetch(`https://graph.facebook.com/v21.0/${process.env.WHATSAPP_PHONE_ID}/messages`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${process.env.WHATSAPP_TOKEN}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(modele?.nom
        ? { messaging_product: 'whatsapp', to: normTel(to), type: 'template',
            template: { name: modele.nom, language: { code: modele.langue || 'fr' }, components: [{ type: 'body', parameters: modele.parametres.map(text => ({ type: 'text', text })) }] } }
        : { messaging_product: 'whatsapp', to: normTel(to), type: 'text', text: { body: texte } })
    });
  } catch (err) {
    await noter(false, { raison: 'reseau', erreur: String(err?.message || err).slice(0, 200) });
    throw err;
  }
  const rep = await r.clone().json().catch(() => null);
  await noter(r.ok, r.ok ? { message_id: rep?.messages?.[0]?.id || null }
    : { raison: 'refus_meta', statut_http: r.status, erreur: String(rep?.error?.message || '').slice(0, 200) });
  return { ok: r.ok };
}

// ---------- Suivi des essais (Customer Success) ----------
// Toute écriture de suivi est tolérante : si elle échoue (base pas encore à jour…), l'app continue normalement.
export async function journaliser(entrepriseId, evenement, details = {}, utilisateurId = null, sb = null) {
  if (!entrepriseId) return;
  try {
    const { error } = await (sb || db()).from('journal_activite').insert({ entreprise_id: entrepriseId, utilisateur_id: utilisateurId || null, evenement, details });
    if (error) console.warn('journal_activite :', error.message);
  } catch (err) { console.warn('journal_activite :', err?.message || err); }
}
export async function suivi(sb, fonction, params) {
  try {
    const { data, error } = await sb.rpc(fonction, params);
    if (error) { console.warn(`${fonction} :`, error.message); return null; }
    return data;
  } catch (err) { console.warn(`${fonction} :`, err?.message || err); return null; }
}

export const ESSAI_JOURS = 7;
export const PROLONGATION_ESSAI_MAX = 3;
export const aujourdhuiLocal = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
export const ajouterJoursDate = (base, n) => { const d = new Date(base + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ecartJours = (a, b) => Math.round((Date.parse(a + 'T00:00:00Z') - Date.parse(b + 'T00:00:00Z')) / 864e5);
// En essai gratuit = installation offerte et pas encore de mois payé (fin ≤ début + 7 jours)
export const enEssai = e => !!(e && e.installation_payee && Number(e.frais_installation) === 0 && e.installation_payee_le && e.abonnement_fin && e.abonnement_fin <= ajouterJoursDate(e.installation_payee_le, ESSAI_JOURS));

const MSG_PROLONGATION = {
  PROLONGATION_SANS_RAISON: 'Prolongation d\'essai refusée : écris la raison (ex. « attend son salaire »).',
  PROLONGATION_DEJA_FAITE: 'Cet essai a déjà été prolongé une fois. Une seule prolongation est permise.',
  PROLONGATION_TROP_LONGUE: `Un essai se prolonge de ${PROLONGATION_ESSAI_MAX} jours au maximum.`
};
// Change la date de fin d'abonnement d'une entreprise (e = sa ligne actuelle).
// Essai : prolongation seulement avec une raison écrite, une seule fois, 3 jours maximum. Jamais automatique.
export async function changerFinAbonnement(sb, e, nouvelleFin, raison, source = 'admin') {
  if ((nouvelleFin || null) === (e.abonnement_fin || null)) return { jours: 0 };
  const why = String(raison ?? '').trim().slice(0, 300);
  // 1) Règle vérifiée ici aussi, pour qu'elle tienne même si la base n'a pas encore reçu la mise à jour du 13/12
  if (enEssai(e)) {
    if (!nouvelleFin) throw new Erreur(MSG_PROLONGATION.PROLONGATION_TROP_LONGUE);
    const jours = ecartJours(nouvelleFin, e.abonnement_fin > aujourdhuiLocal() ? e.abonnement_fin : aujourdhuiLocal());
    if (jours > 0 && why.length < 5) throw new Erreur(MSG_PROLONGATION.PROLONGATION_SANS_RAISON);
    if (jours > PROLONGATION_ESSAI_MAX) throw new Erreur(MSG_PROLONGATION.PROLONGATION_TROP_LONGUE);
  }
  // 2) Changement + enregistrement de la prolongation en une seule opération dans la base
  const { data, error } = await sb.rpc('cs_changer_fin', { p_entreprise: e.id, p_nouvelle_fin: nouvelleFin || null, p_raison: why || null, p_source: source });
  if (!error) return { jours: data?.[0]?.jours_prolonges || 0 };
  const code = /PROLONGATION_[A-Z_]+/.exec(error.message)?.[0];
  if (code && MSG_PROLONGATION[code]) throw new Erreur(MSG_PROLONGATION[code]);
  // 3) Base pas encore à jour : on change la date comme avant (sans historique)
  if (!/cs_changer_fin|function|schema cache/i.test(error.message)) throw new Erreur(error.message);
  console.warn('cs_changer_fin indisponible :', error.message);
  const { error: err2 } = await sb.from('entreprises').update({ abonnement_fin: nouvelleFin || null }).eq('id', e.id);
  if (err2) throw new Erreur(err2.message);
  return { jours: 0 };
}

// Journée de travail : par défaut minuit → minuit (Lubumbashi, UTC+2).
// Avec debut_journee = 9, la journée va de 9h00 à 8h59 le lendemain.
const FUSEAU = 2 * 3600e3;
export const heureDebut = e => { const h = Math.round(Number(e?.debut_journee) || 0); return h >= 0 && h <= 23 ? h : 0; };
// Date (AAAA-MM-JJ) de la journée de travail à laquelle appartient un instant
export const jourMetier = (t, e) => new Date(new Date(t).getTime() + FUSEAU - heureDebut(e) * 3600e3).toISOString().slice(0, 10);
// Instant (ISO UTC) où commence une journée de travail donnée
export const debutJour = (date, e) => new Date(Date.parse(date + 'T00:00:00Z') - FUSEAU + heureDebut(e) * 3600e3).toISOString();
export const decalerJour = (date, n) => { const d = new Date(date + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };

export function debutPeriode(periode, e) {
  const auj = jourMetier(Date.now(), e);
  return debutJour(periode === 'mois' ? decalerJour(auj, -29) : periode === 'semaine' ? decalerJour(auj, -6) : auj, e);
}
// Une vente annulée ne compte plus dans les chiffres
export const venteValide = m => m.type === 'vente' && !m.annule_le;

export async function construireRapport(sb, entreprise, periode = 'jour') {
  const depuis = debutPeriode(periode, entreprise);
  let [{ data: boutiques }, { data: mvts }, { data: articles }] = await Promise.all([
    sb.from('boutiques').select('id,nom').eq('entreprise_id', entreprise.id).eq('actif', true).order('created_at'),
    sb.from('mouvements').select('*').eq('entreprise_id', entreprise.id).eq('type', 'vente').gte('created_at', depuis),
    sb.from('articles').select('id,nom,seuil_alerte,prix_achat').eq('entreprise_id', entreprise.id).eq('actif', true)
  ]);
  mvts = (mvts || []).filter(venteValide);
  const { data: stocks } = await sb.from('stocks').select('article_id,boutique_id,quantite')
    .in('boutique_id', (boutiques || []).map(b => b.id).concat(['00000000-0000-0000-0000-000000000000']));
  const artMap = Object.fromEntries((articles || []).map(a => [a.id, a]));
  const parBoutique = (boutiques || []).map(b => {
    const v = (mvts || []).filter(m => m.boutique_id === b.id);
    return { id: b.id, nom: b.nom, total: v.reduce((s, m) => s + Number(m.montant), 0), nb: v.reduce((s, m) => s + m.quantite, 0) };
  });
  const top = {}, montants = {};
  (mvts || []).forEach(m => { top[m.article_id] = (top[m.article_id] || 0) + m.quantite; montants[m.article_id] = (montants[m.article_id] || 0) + Number(m.montant || 0); });
  const meilleurs = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5)
    .map(([id, q]) => ({ article_id: id, nom: artMap[id]?.nom || '?', quantite: q, montant: montants[id] || 0 }));
  // Bénéfice estimé : prix de vente encaissé moins prix d'achat, seulement pour les articles qui ont un prix d'achat
  let benefice = 0, avecAchat = 0;
  (mvts || []).forEach(m => { const pa = artMap[m.article_id]?.prix_achat; if (pa != null) { benefice += Number(m.montant || 0) - m.quantite * Number(pa); avecAchat++; } });
  const bIds = new Set((boutiques || []).map(b => b.id));
  const bas = (stocks || []).filter(s => artMap[s.article_id] && bIds.has(s.boutique_id) && s.quantite <= artMap[s.article_id].seuil_alerte)
    .map(s => ({ article_id: s.article_id, article: artMap[s.article_id].nom, boutique: boutiques.find(b => b.id === s.boutique_id)?.nom, quantite: s.quantite }));
  const total = parBoutique.reduce((s, b) => s + b.total, 0);
  // Classement des vendeurs / serveurs : qui vend le plus, et qui tient le service de nuit (0h-6h, heure de Lubumbashi)
  const { data: equipe } = await sb.from('utilisateurs').select('id,nom,role,actif').eq('entreprise_id', entreprise.id);
  const heureLocale = d => (new Date(d).getUTCHours() + 2) % 24;
  const parVendeur = {};
  (equipe || []).filter(x => x.actif !== false).forEach(x => { parVendeur[x.id] = { id: x.id, nom: x.nom, role: x.role, total: 0, nb: 0, ventes: 0, nuit: 0 }; });
  mvts.forEach(m => {
    const v = parVendeur[m.utilisateur_id] || (parVendeur[m.utilisateur_id] = { id: m.utilisateur_id, nom: (equipe || []).find(x => x.id === m.utilisateur_id)?.nom || 'Ancien vendeur', role: 'vendeur', total: 0, nb: 0, ventes: 0, nuit: 0 });
    const mt = Number(m.montant) || 0;
    v.total += mt; v.nb += m.quantite; v.ventes += 1;
    if (heureLocale(m.created_at) < 6) v.nuit += mt;
  });
  const serveurs = Object.values(parVendeur).filter(v => v.role !== 'patron' || v.total > 0).sort((a, b) => b.total - a.total || b.nb - a.nb);
  return { periode, total, parBoutique, meilleurs, bas, serveurs, nb_ventes: (mvts || []).length, nb_articles: (mvts || []).reduce((t, m) => t + m.quantite, 0), benefice: avecAchat ? benefice : null };
}

export function texteRapport(entreprise, r) {
  const dv = entreprise.devise || '$';
  const f = n => Math.round(n * 100) / 100 + ' ' + dv;
  let t = `📊 *Compte rendu ${r.periode === 'mois' ? 'des 30 derniers jours' : r.periode === 'semaine' ? 'de la semaine' : 'du jour'} – ${entreprise.nom}*\n\n`;
  t += `💰 Ventes totales : *${f(r.total)}*\n\n`;
  r.parBoutique.forEach(b => { t += `🏬 ${b.nom} : ${f(b.total)} (${b.nb} article(s))\n`; });
  const best = [...r.parBoutique].sort((a, b) => b.total - a.total)[0];
  if (best && best.total > 0) t += `\n🏆 Meilleure boutique : ${best.nom}\n`;
  const actifs = (r.serveurs || []).filter(v => v.total > 0);
  if (actifs.length) t += `\n🏆 Meilleur vendeur : *${actifs[0].nom}* (${f(actifs[0].total)})\n` + actifs.slice(1, 3).map((v, i) => `${i + 2}. ${v.nom} : ${f(v.total)}`).join('\n') + (actifs.length > 1 ? '\n' : '');
  if (r.meilleurs.length) t += `\n🔥 Plus vendus : ${r.meilleurs.map(m => `${m.nom} (${m.quantite})`).join(', ')}\n`;
  t += r.bas.length ? `\n⚠️ *À commander :*\n${r.bas.map(b => b.quantite < 0 ? `• ${b.article} – ${b.boutique} : stock à ${b.quantite}, à recompter (ventes faites sans réseau)` : `• ${b.article} – ${b.boutique} : il reste ${b.quantite}`).join('\n')}` : '\n✅ Aucune rupture';
  return t + '\n\n— My automation';
}

// ---------- Lien permanent avec n8n ----------
// Chaque événement important part vers le webhook n8n de My automation.
export async function notifierN8n(evenement, entreprise, donnees = {}) {
  const url = process.env.N8N_WEBHOOK_URL;
  if (!url) return;
  try {
    await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-myauto-key': process.env.N8N_KEY || '' },
      body: JSON.stringify({ evenement, date: new Date().toISOString(),
        entreprise: entreprise ? { code: entreprise.code, nom: entreprise.nom, whatsapp_patron: entreprise.whatsapp_patron } : null, ...donnees }),
      signal: AbortSignal.timeout(4000)
    });
  } catch { /* n8n injoignable : l'app continue de fonctionner */ }
}

export function abonnementValide(e) {
  if (!e || e.abonnement_actif === false) return false;
  if (!e.abonnement_fin) return true;
  const aujourdhui = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  return e.abonnement_fin >= aujourdhui;
}
export const couleurOk = c => /^#[0-9a-fA-F]{6}$/.test(String(c || ''));
