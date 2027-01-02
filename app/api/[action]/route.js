import crypto from 'node:crypto';
import { NextResponse } from 'next/server';
import { cookies, headers } from 'next/headers';
import {
  db, Erreur, hashPin, checkPin, signSession, readSession, normTel,
  whatsappActif, envoyerWhatsApp, construireRapport, texteRapport,
  notifierN8n, abonnementValide, couleurOk, jourMetier, debutJour, decalerJour, heureDebut, venteValide,
  journaliser, suivi, enEssai, ESSAI_JOURS, changerFinAbonnement, prixMensuel, prixOption
} from '../../../lib/server';
import { creerFacture, appliquerPaiement, suivreFondeka, lirePaiementFondeka, ajusterFactureMois } from '../../../lib/paiement';
import { alerteActive, envoyerAlerte, alerteNouveauCompte, alerteSuppressionCompte, alertePaiementDeclare } from '../../../lib/alerte';
import { fondekaActif, fondekaEnvironnement, METHODES, telFondeka, devis, encaisser, messageErreur, STATUTS, TERMINAUX } from '../../../lib/fondeka';

export const dynamic = 'force-dynamic';
const COOKIE = 'ma_session';

function ok(data) { return NextResponse.json({ ok: true, ...data }); }

async function session(sb) {
  const s = readSession(cookies().get(COOKIE)?.value);
  if (!s) throw new Erreur('Session expirée, reconnectez-vous.', 401);
  const { data: u } = await sb.from('utilisateurs').select('id,nom,role,boutique_id,entreprise_id,actif').eq('id', s.uid).single();
  if (!u || !u.actif) throw new Erreur('Compte désactivé.', 401);
  const { data: e } = await sb.from('entreprises').select('*').eq('id', u.entreprise_id).single();
  if (!abonnementValide(e)) {
    const err = new Erreur('Abonnement suspendu. Contactez My automation pour le réactiver.', 402);
    err.couleurs = { couleur: e?.couleur, couleur2: e?.couleur2 };
    // Abonnement simplement arrivé à sa date de fin (pas suspendu à la main) : le client peut payer lui-même pour rentrer.
    if (e && e.installation_payee && e.abonnement_actif !== false && prixMensuel(e) > 0) {
      try { err.facture = (await creerFacture(sb, e, 'mensuel')).facture_id; err.montant = prixMensuel(e); err.nom = e.nom; err.fin = e.abonnement_fin || null; }
      catch (x) { console.warn('facture abonnement expiré :', x?.message || x); }
    }
    throw err;
  }
  return { u, e };
}
// ---------- Contrôle de supervision : seules les opérations de caisse sont verrouillées ----------
const caisseOuverte = e => !e.supervision_active || !e.supervision_echeance || Date.now() < new Date(e.supervision_echeance).getTime();
const MSG_VERROU = 'Caisse verrouillée : le superviseur doit valider sa présence pour reprendre les ventes.';
const verrouCaisse = e => { if (!caisseOuverte(e)) throw new Erreur(MSG_VERROU, 423); };
const erreurBase = (error, prefixe = '') => {
  if (/CAISSE_VERROUILLEE/.test(error.message)) return new Erreur(MSG_VERROU, 423);
  return new Erreur(prefixe + error.message.replace(/^.*?:\s*/, ''));
};
const imageValide = v => {
  if (v === null || v === undefined || v === '') return null;
  const t = String(v);
  if (!/^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(t)) throw new Erreur('Image non reconnue. Choisissez une photo.');
  if (t.length > 150000) throw new Erreur('Image trop lourde. Choisissez une autre photo.');
  return t;
};
const colonneManquante = error => /photo|logo|column/i.test(error.message) ? new Erreur('Mise à jour de la base nécessaire : contactez My automation.', 409) : erreurBase(error);
const patron = u => { if (u.role !== 'patron') throw new Erreur('Réservé au responsable.', 403); };
const txt = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const num = v => (v === '' || v === null || v === undefined || isNaN(Number(v))) ? null : Number(v);

// ---------- Limite d'essais (connexion et clé admin) ----------
// Les compteurs sont dans la table essais_connexion (empreintes seulement, jamais de PIN, de nom ni d'adresse en clair).
const LIMITES = {
  compte: { max: 5, fenetre: 15, blocage: 15 },   // 5 erreurs sur un même code + nom → 15 min
  reseau: { max: 30, fenetre: 15, blocage: 15 },  // 30 erreurs en 15 min depuis le même réseau → 15 min (beaucoup de téléphones partagent une adresse)
  admin: { max: 10, fenetre: 15, blocage: 60 }    // 10 erreurs de clé admin en 15 min → 1 heure
};
const MSG_CONNEXION = 'Code entreprise, nom ou code PIN incorrect.';
const empreinte = v => crypto.createHash('sha256').update(String(v) + ':' + (process.env.SESSION_SECRET || '')).digest('hex').slice(0, 32);
const adresseReseau = () => String(headers().get('x-forwarded-for') || headers().get('x-real-ip') || '').split(',')[0].trim();
const empreinteReseau = () => empreinte(adresseReseau());
const heureFr = d => new Date(d).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Lubumbashi' });
const egalSecret = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a ?? '')).digest(), y = crypto.createHash('sha256').update(String(b)).digest();
  return crypto.timingSafeEqual(x, y);
};
// Si la table n'est pas encore installée, on laisse passer (et on le signale dans les journaux) pour ne jamais bloquer les clients.
async function verifierBlocage(sb, cles, message) {
  for (const cle of cles) {
    const { data, error } = await sb.rpc('essai_bloque', { p_cle: cle });
    if (error) { console.error('limite d\'essais indisponible :', error.message); return; }
    if (data) throw new Erreur(`${message} Réessayez après ${heureFr(data)}.`, 429);
  }
}
async function compterEchec(sb, cle, l) {
  const { data, error } = await sb.rpc('essai_echec', { p_cle: cle, p_max: l.max, p_fenetre: l.fenetre, p_blocage: l.blocage });
  if (error) { console.error('limite d\'essais indisponible :', error.message); return null; }
  return data || null;
}
// Code entreprise tel qu'il est enregistré (majuscules, sans espaces). Recherche exacte, jamais de motif (% _ *).
const codeEntreprise = v => txt(v, 40).toUpperCase().replace(/\s+/g, '');
const memeNom = (a, b) => txt(a, 80).toLowerCase().replace(/\s+/g, ' ') === txt(b, 80).toLowerCase().replace(/\s+/g, ' ');
const PIN_LEURRE = hashPin('000000');

// ---------- Outils admin ----------
async function admin(sb, b) {
  const cle = 'admin:' + empreinteReseau();
  await verifierBlocage(sb, [cle], 'Trop d\'essais avec la clé administrateur.');
  const attendu = process.env.ADMIN_KEY || '';
  if (!attendu || !egalSecret(b.admin_key, attendu)) {
    const fin = await compterEchec(sb, cle, LIMITES.admin);
    if (fin) throw new Erreur(`Trop d'essais avec la clé administrateur. Réessayez après ${heureFr(fin)}.`, 429);
    throw new Erreur('Clé administrateur incorrecte.', 403);
  }
}
const aujourdhui = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
const ajouterJours = (base, n) => { const d = new Date(base + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const avecEssai = e => ({ ...e, essai: enEssai(e), essai_debut: enEssai(e) ? e.installation_payee_le : null });
const CHAMPS_ADMIN = 'id,code,nom,devise,whatsapp_patron,couleur,couleur2,abonnement_actif,abonnement_fin,frais_installation,montant_mensuel,lien_paiement_installation,lien_paiement_mensuel,installation_payee,installation_payee_le,option_whatsapp,option_whatsapp_prix,option_whatsapp_le';
const lienOk = v => /^https?:\/\/\S+$/i.test(String(v || '').trim());
const OPERATEURS = ['mpesa', 'airtel', 'orange', 'mtn'];
// Lien Fondeka général de l'abonnement, choisi selon le prix de la boutique (le montant est fixé dans le lien)
const cleMensuel = m => 'fondeka_mensuel_' + String(Math.round(Number(m) * 100) / 100).replace('.', '_');
const lienMensuel = (p, m) => p[cleMensuel(m)] || (Number(m) === 10 ? p.fondeka_mensuel : null) || null;
const numFacture = f => `MA-${new Date(f.created_at).getUTCFullYear()}-${String(f.numero).padStart(4, '0')}`;
async function lireParametres(sb) {
  const { data } = await sb.from('parametres').select('valeur').eq('cle', 'paiement').maybeSingle();
  return data?.valeur || {};
}
function champsPaiement(b) {
  const m = {};
  const fi = num(b.frais_installation), mm = num(b.montant_mensuel);
  if (fi !== null && fi >= 0) m.frais_installation = fi;
  if (mm !== null && mm >= 0) m.montant_mensuel = mm;
  for (const k of ['lien_paiement_installation', 'lien_paiement_mensuel']) {
    if (b[k] === '') m[k] = null;
    else if (lienOk(b[k])) m[k] = String(b[k]).trim().slice(0, 500);
    else if (b[k] !== undefined && b[k] !== null) throw new Erreur('Lien de paiement invalide (il doit commencer par https://).');
  }
  return m;
}

// ---------- Paiement Fondeka : outils ----------
const vuePaiement = p => p && ({ id: p.id, methode: p.methode, telephone: p.telephone, montant: Number(p.montant), frais: p.frais === null ? null : Number(p.frais),
  total: p.total === null ? null : Number(p.total), statut: p.statut, message: ['echoue', 'erreur'].includes(p.statut) ? (p.message_echec || null) : null });
const methodeFondeka = o => { if (!METHODES[o]) throw new Erreur('Choisissez votre opérateur.'); return o; };
async function facturePayable(sb, b) {
  if (!fondekaActif()) throw new Erreur('Le paiement en ligne n\'est pas encore activé. Utilisez une autre façon de payer.');
  const id = txt(b.id, 40);
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Erreur('Facture introuvable.', 404);
  const { data: f } = await sb.from('factures').select('id,numero,type,montant,statut,entreprise_id').eq('id', id).maybeSingle();
  if (!f || f.statut === 'annulee') throw new Erreur('Facture introuvable.', 404);
  if (f.statut === 'payee') throw new Erreur('Cette facture est déjà payée. Merci !');
  if (!(Number(f.montant) > 0)) throw new Erreur('Montant de la facture invalide. Contactez My automation.');
  return { f };
}

async function boutiqueAutorisee(sb, u, e, boutiqueId) {
  const id = u.role === 'vendeur' && u.boutique_id ? u.boutique_id : boutiqueId;
  const { data } = await sb.from('boutiques').select('id,nom').eq('id', id).eq('entreprise_id', e.id).single();
  if (!data) throw new Erreur('Choisissez une boutique.');
  return data;
}

// Création d'un client (entreprise, boutiques, responsable, essai) : utilisée par /admin et par « Créer mon compte »
async function creerClient(sb, b) {
  const code = txt(b.code, 40).toUpperCase().replace(/\s+/g, '');
  if (!code || !txt(b.nom) || !txt(b.patron_nom) || !/^\d{4,6}$/.test(String(b.patron_pin))) throw new Erreur('Code, nom, responsable et PIN (4 à 6 chiffres) obligatoires.');
  const modules = Array.isArray(b.modules) && b.modules.length ? b.modules : ['stock', 'arrivage'];
  // Par défaut : installation offerte + essai gratuit de 7 jours, puis abonnement mensuel
  const essai = b.essai !== false;
  const payee = essai || b.installation_payee === true;
  const fin = essai ? ajouterJours(aujourdhui(), ESSAI_JOURS)
    : /^\d{4}-\d{2}-\d{2}$/.test(b.abonnement_fin || '') ? b.abonnement_fin : (payee ? ajouterJours(aujourdhui(), 30) : null);
  if (essai) b = { ...b, frais_installation: 0 };
  const { data: e, error } = await sb.from('entreprises').insert({ code, nom: txt(b.nom), modules, whatsapp_patron: normTel(b.whatsapp) || null, devise: b.devise === '$' ? '$' : 'FC',
    couleur: couleurOk(b.couleur) ? b.couleur : '#3b4fe4', couleur2: couleurOk(b.couleur2) ? b.couleur2 : '#5667e7',
    ...champsPaiement(b),
    // Tant que l'installation n'est pas payée, l'app reste bloquée (écran « en pause »)
    installation_payee: payee, installation_payee_le: payee ? aujourdhui() : null,
    abonnement_actif: payee, abonnement_fin: fin }).select(CHAMPS_ADMIN).single();
  if (error) throw new Erreur(error.code === '23505' ? 'Ce code entreprise existe déjà.' : error.message);
  const noms = String(b.boutiques || 'Boutique 1').split(',').map(s => s.trim()).filter(Boolean);
  await sb.from('boutiques').insert(noms.map(nom => ({ nom, entreprise_id: e.id })));
  const { data: pat, error: errP } = await sb.from('utilisateurs').insert({ entreprise_id: e.id, nom: txt(b.patron_nom), role: 'patron', pin_hash: hashPin(b.patron_pin) }).select('id').single();
  if (errP) throw new Erreur(errP.message);
  // Suivi : ouverture de la période (essai de 7 jours, ou payant si l'installation est déjà payée)
  if (payee) await suivi(sb, 'cs_ouvrir_cycle', { p_entreprise: e.id, p_type: essai ? 'essai' : 'payant', p_debut: e.installation_payee_le, p_fin: e.abonnement_fin });
  notifierN8n('nouveau_client', e, { modules, boutiques: noms, frais_installation: e.frais_installation, montant_mensuel: e.montant_mensuel,
    lien_paiement: e.lien_paiement_installation, installation_payee: payee });
  const { id, ...ent } = e;
  return { id, uid: pat.id, code, entreprise: { ...avecEssai(ent), patron_nom: txt(b.patron_nom) } };
}

// Code entreprise trouvé à partir du nom : premier mot utile (sans « boutique », « ets »…) + un chiffre. Ex. : Boutique Kapenda → KAPENDA7
const MOTS_VIDES = new Set(['BOUTIQUE', 'BOUTIQUES', 'ETS', 'ETABLISSEMENT', 'ETABLISSEMENTS', 'MAGASIN', 'SHOP', 'STORE', 'SARL', 'SARLU', 'SPRL', 'SAS', 'SA',
  'LA', 'LE', 'LES', 'L', 'DE', 'DU', 'DES', 'D', 'ET', 'CHEZ', 'MAISON', 'ALIMENTATION', 'SUPERMARCHE', 'DEPOT', 'GROUPE', 'THE']);
function racineCode(nom) {
  const mots = String(nom || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().replace(/[^A-Z0-9]+/g, ' ').trim().split(' ').filter(Boolean);
  const m = mots.find(x => !MOTS_VIDES.has(x) && x.length >= 2) || mots.find(x => x.length >= 2) || 'HERMES';
  return m.slice(0, 7);
}
async function codeLibre(sb, nom) {
  const r = racineCode(nom);
  for (let i = 0; i < 12; i++) {
    const code = r + (i < 8 ? 2 + Math.floor(Math.random() * 8) : 10 + Math.floor(Math.random() * 90));
    const { data } = await sb.from('entreprises').select('id').eq('code', code).limit(1);
    if (!data?.length) return code;
  }
  throw new Erreur('Impossible de créer le code pour le moment. Réessayez.', 500);
}
const dateFrCourte = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : '';

const actions = {
  async login(sb, b) {
    const code = codeEntreprise(b.code), nom = txt(b.nom, 80), pin = String(b.pin ?? '');
    const cleCompte = 'compte:' + empreinte(code + '|' + nom.toLowerCase().replace(/\s+/g, ' '));
    const cleReseau = 'reseau:' + empreinteReseau();
    await verifierBlocage(sb, [cleCompte, cleReseau], 'Trop d\'essais de connexion.');
    let u = null;
    if (code && nom && /^\d{4,6}$/.test(pin)) {
      const { data: e, error: err } = await sb.from('entreprises').select('id').eq('code', code).maybeSingle();
      if (err) { console.error('login, base :', err.message); throw new Erreur('Erreur du serveur, réessayez.', 500); }
      if (e) {
        const { data: users } = await sb.from('utilisateurs').select('id,nom,pin_hash,actif').eq('entreprise_id', e.id);
        u = (users || []).find(x => x.actif && memeNom(x.nom, nom) && checkPin(pin, x.pin_hash)) || null;
      } else checkPin(pin, PIN_LEURRE); // même temps de réponse, que le code existe ou non
    }
    if (!u) {
      const [f1, f2] = await Promise.all([compterEchec(sb, cleCompte, LIMITES.compte), compterEchec(sb, cleReseau, LIMITES.reseau)]);
      const fin = f1 || f2;
      if (fin) throw new Erreur(`Trop d'essais de connexion. Réessayez après ${heureFr(fin)}.`, 429);
      throw new Erreur(MSG_CONNEXION);
    }
    await sb.rpc('essai_reussi', { p_cle: cleCompte }).then(({ error }) => { if (error) console.error('limite d\'essais indisponible :', error.message); });
    cookies().set(COOKIE, signSession({ uid: u.id }), { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 30 * 24 * 3600 });
    return {};
  },
  async logout() { cookies().delete(COOKIE); return {}; },

  // ---------- App des stores : alertes sur le téléphone ----------
  async push_inscrire(sb, b) {
    const { u, e } = await session(sb);
    const token = txt(b.token, 4096);
    if (token.length < 20) throw new Erreur('Jeton de notification invalide.');
    const plateforme = ['android', 'ios'].includes(b.plateforme) ? b.plateforme : 'android';
    const { error } = await sb.from('appareils_push').upsert({ token, plateforme, utilisateur_id: u.id, entreprise_id: e.id, vu_le: new Date().toISOString() }, { onConflict: 'token' });
    if (error) throw erreurBase(error);
    return {};
  },
  async push_oublier(sb, b) {
    const { u } = await session(sb);
    await sb.from('appareils_push').delete().eq('token', txt(b.token, 4096)).eq('utilisateur_id', u.id);
    return {};
  },

  // ---------- Supprimer mon compte (exigé par Apple et Google) ----------
  // Responsable : tout le compte de l'entreprise est coupé tout de suite, et Mike est prévenu pour effacer les données.
  // Vendeur : seul son accès est supprimé.
  async compte_supprimer(sb, b) {
    const { u, e } = await session(sb);
    const { data: moi } = await sb.from('utilisateurs').select('pin_hash').eq('id', u.id).single();
    if (!moi || !checkPin(b.pin, moi.pin_hash)) throw new Erreur('Code PIN incorrect.');
    const tout = u.role === 'patron';
    if (tout) {
      const { error } = await sb.from('entreprises').update({ abonnement_actif: false, suppression_demandee_le: new Date().toISOString() }).eq('id', e.id);
      if (error && /suppression_demandee_le/.test(error.message)) await sb.from('entreprises').update({ abonnement_actif: false }).eq('id', e.id);
      else if (error) throw erreurBase(error);
      await sb.from('utilisateurs').update({ actif: false }).eq('entreprise_id', e.id);
      await sb.from('appareils_push').delete().eq('entreprise_id', e.id);
    } else {
      await sb.from('utilisateurs').update({ actif: false }).eq('id', u.id);
      await sb.from('appareils_push').delete().eq('utilisateur_id', u.id);
    }
    await journaliser(e.id, 'suppression_compte', { tout }, u.id, sb);
    await alerteSuppressionCompte({ nom: e.nom, code: e.code, responsable: u.nom, tout }).catch(() => {});
    cookies().delete(COOKIE);
    return { tout };
  },

  async me(sb) {
    const { u, e } = await session(sb);
    // Suivi des essais : « app ouverte », une seule fois par utilisateur et par jour
    await suivi(sb, 'cs_app_ouverte', { p_entreprise: e.id, p_utilisateur: u.id });
    const { data: boutiques } = await sb.from('boutiques').select('id,nom').eq('entreprise_id', e.id).eq('actif', true).order('created_at');
    const { data: ph } = await sb.from('utilisateurs').select('photo').eq('id', u.id).maybeSingle();
    return { user: { id: u.id, nom: u.nom, role: u.role, boutique_id: u.boutique_id, photo: ph?.photo || null },
      entreprise: { nom: e.nom, modules: e.modules, devise: e.devise, whatsapp_patron: e.whatsapp_patron, rapport: e.rapport,
        couleur: e.couleur, couleur2: e.couleur2, logo: e.logo || null, abonnement_fin: e.abonnement_fin, essai: enEssai(e), montant_mensuel: e.montant_mensuel ?? 10, debut_journee: heureDebut(e),
        option_whatsapp: !!e.option_whatsapp, option_whatsapp_prix: Number(e.option_whatsapp_prix ?? 1), option_dispo: 'option_whatsapp' in e, montant_total: prixMensuel(e) },
      boutiques, whatsapp: whatsappActif() };
  },

  // ---------- Tableau de bord (chiffres réels des 7 derniers jours) ----------
  async tableau(sb) {
    const { u, e } = await session(sb);
    const { data: bqs } = await sb.from('boutiques').select('id').eq('entreprise_id', e.id).eq('actif', true);
    const ids = u.role === 'vendeur' && u.boutique_id ? [u.boutique_id] : (bqs || []).map(x => x.id);
    const jour = t => jourMetier(t, e);
    const now = Date.now(), aujourdhui = jour(now);
    const debut = debutJour(decalerJour(aujourdhui, -6), e);
    const [{ data: mv }, { data: arts }] = await Promise.all([
      ids.length ? sb.from('mouvements').select('*').eq('entreprise_id', e.id).eq('type', 'vente').in('boutique_id', ids).gte('created_at', debut) : { data: [] },
      sb.from('articles').select('id,nom,seuil_alerte').eq('entreprise_id', e.id).eq('actif', true)
    ]);
    const jours = [...Array(7)].map((_, i) => decalerJour(aujourdhui, i - 6));
    const serie = jours.map(d => ({ date: d, total: 0, nb: 0 }));
    const top = {};
    (mv || []).filter(venteValide).forEach(m => { const j = serie.find(x => x.date === jour(m.created_at)); if (j) { j.total += Number(m.montant); j.nb += m.quantite; }
      if (jour(m.created_at) === aujourdhui) top[m.article_id] = (top[m.article_id] || 0) + m.quantite; });
    const am = Object.fromEntries((arts || []).map(a => [a.id, a]));
    const t = Object.entries(top).sort((a, b) => b[1] - a[1])[0];
    const { data: st } = ids.length ? await sb.from('stocks').select('article_id,quantite').in('boutique_id', ids) : { data: [] };
    const bas = (st || []).filter(x => am[x.article_id] && x.quantite <= am[x.article_id].seuil_alerte).length;
    return { serie, aujourdhui: serie[6], hier: serie[5], semaine: serie.reduce((s, x) => s + x.total, 0),
      top: t ? { nom: am[t[0]]?.nom, quantite: t[1] } : null, stock_bas: bas, nb_articles: (arts || []).length };
  },

  // ---------- Articles (gérés par le client) ----------
  async articles(sb) {
    const { e } = await session(sb);
    const [{ data: articles }, { data: boutiques }] = await Promise.all([
      sb.from('articles').select('*').eq('entreprise_id', e.id).eq('actif', true).order('nom'),
      sb.from('boutiques').select('id').eq('entreprise_id', e.id).eq('actif', true)
    ]);
    const ids = (boutiques || []).map(x => x.id);
    // Tant que la migration du 07/12 n'est pas faite, on retombe sur les colonnes de base (l'app continue de marcher)
    let { data: stocks, error: errSt } = ids.length ? await sb.from('stocks').select('article_id,boutique_id,quantite,renouv_actif,renouv_cible,renouv_heure').in('boutique_id', ids) : { data: [] };
    if (errSt) ({ data: stocks } = await sb.from('stocks').select('article_id,boutique_id,quantite').in('boutique_id', ids));
    const st = {}, rn = {};
    (stocks || []).forEach(s => {
      (st[s.article_id] ||= {})[s.boutique_id] = s.quantite;
      if (s.renouv_actif || (s.renouv_cible !== null && s.renouv_cible !== undefined)) (rn[s.article_id] ||= {})[s.boutique_id] = { actif: s.renouv_actif, cible: s.renouv_cible, heure: String(s.renouv_heure || '08:00').slice(0, 5) };
    });
    return { articles: (articles || []).map(a => ({ ...a, stock: st[a.id] || {}, renouv: rn[a.id] || {} })) };
  },
  async article_save(sb, b) {
    const { u, e } = await session(sb); patron(u);
    const row = { nom: txt(b.nom, 120), categorie: txt(b.categorie, 60) || null, unite: txt(b.unite, 30) || 'pièce',
      prix_vente: num(b.prix_vente) ?? 0, prix_achat: num(b.prix_achat), seuil_alerte: Math.max(0, Math.round(num(b.seuil_alerte) ?? 5)) };
    if (!row.nom) throw new Erreur('Donnez un nom à l\'article.');
    // Photo facultative : envoyée seulement si elle change (null = retirer)
    if (b.photo !== undefined) row.photo = b.photo ? imageValide(b.photo) : null;
    // Code-barres (facultatif) : unique dans l'entreprise
    if (b.code_barre !== undefined) row.code_barre = String(b.code_barre ?? '').replace(/\s+/g, '').slice(0, 64) || null;
    const ecrire = r => b.id ? sb.from('articles').update(r).eq('id', b.id).eq('entreprise_id', e.id).select('id').single()
      : sb.from('articles').insert({ ...r, entreprise_id: e.id }).select('id').single();
    let { data, error } = await ecrire(row);
    if (error && /code_barre/.test(error.message) && error.code !== '23505') {
      // Base pas encore à jour : on enregistre sans le code-barres plutôt que de bloquer l'article
      if (row.code_barre) throw new Erreur('Mise à jour de la base nécessaire pour les codes-barres : contactez My automation.', 409);
      delete row.code_barre; ({ data, error } = await ecrire(row));
    }
    if (error?.code === '23505') throw new Erreur('Ce code-barres est déjà utilisé par un autre article.');
    if (error) throw ('photo' in row ? colonneManquante(error) : new Erreur(error.message));
    return { id: data?.id || b.id };
  },
  async article_delete(sb, b) {
    const { u, e } = await session(sb); patron(u);
    await sb.from('articles').update({ actif: false }).eq('id', b.id).eq('entreprise_id', e.id);
    return {};
  },

  // ---------- Ventes / réceptions ----------
  async mouvement(sb, b) {
    const { u, e } = await session(sb);
    const type = b.type === 'reception' ? 'reception' : 'vente';
    if (type === 'vente') verrouCaisse(e);
    const bq = await boutiqueAutorisee(sb, u, e, b.boutique_id);
    const qte = Math.round(Number(b.quantite));
    const { data, error } = await sb.rpc('enregistrer_mouvement', {
      p_entreprise: e.id, p_boutique: bq.id, p_article: b.article_id, p_utilisateur: u.id, p_type: type, p_quantite: qte
    });
    if (error) throw erreurBase(error);
    const r = data[0];
    const { data: art } = await sb.from('articles').select('nom').eq('id', b.article_id).single();
    notifierN8n(type, e, { boutique: bq.nom, vendeur: u.nom, article: art?.nom, quantite: qte,
      montant: Number(r.montant), stock_restant: r.stock_restant });
    let alerte = false;
    if (type === 'vente' && r.stock_restant <= r.seuil) {
      alerte = true;
      const a = art;
      notifierN8n('stock_bas', e, { boutique: bq.nom, article: a?.nom, stock_restant: r.stock_restant, seuil: r.seuil });
      envoyerWhatsApp(e.whatsapp_patron, `⚠️ *Stock bas – ${bq.nom}*\n${a?.nom} : il reste ${r.stock_restant}.\nPensez à réapprovisionner.\n— My automation`, { entreprise_id: e.id, sujet: 'stock_bas' }).catch(() => {});
    }
    return { stock_restant: r.stock_restant, montant: Number(r.montant), alerte };
  },
  // Panier : plusieurs articles (Fanta + Coca + Sprite…) validés en une seule fois
  async panier(sb, b) {
    const { u, e } = await session(sb);
    const type = b.type === 'reception' ? 'reception' : 'vente';
    if (type === 'vente') verrouCaisse(e);
    const bq = await boutiqueAutorisee(sb, u, e, b.boutique_id);
    const lignes = (Array.isArray(b.lignes) ? b.lignes : []).map(l => ({ article_id: l.article_id, quantite: Math.round(Number(l.quantite)) }))
      .filter(l => l.article_id && l.quantite > 0).slice(0, 50);
    if (!lignes.length) throw new Erreur('Le panier est vide.');
    const ids = [...new Set(lignes.map(l => l.article_id))];
    const [{ data: arts }, { data: sts }] = await Promise.all([
      sb.from('articles').select('id,nom,seuil_alerte').eq('entreprise_id', e.id).eq('actif', true).in('id', ids),
      sb.from('stocks').select('article_id,quantite').eq('boutique_id', bq.id).in('article_id', ids)
    ]);
    const am = Object.fromEntries((arts || []).map(a => [a.id, a]));
    const sm = Object.fromEntries((sts || []).map(s => [s.article_id, s.quantite]));
    // Vérifier tout le panier AVANT d'enregistrer, pour ne jamais valider à moitié
    const besoin = {};
    for (const l of lignes) {
      if (!am[l.article_id]) throw new Erreur('Un article du panier n\'existe plus. Rechargez la page.');
      besoin[l.article_id] = (besoin[l.article_id] || 0) + l.quantite;
    }
    if (type === 'vente') for (const id of ids) if (besoin[id] > (sm[id] || 0)) throw new Erreur(`Stock insuffisant pour ${am[id].nom} : il reste ${sm[id] || 0}.`);
    let total = 0, nb = 0; const alertes = [], detail = [];
    for (const id of ids) {
      const { data, error } = await sb.rpc('enregistrer_mouvement', { p_entreprise: e.id, p_boutique: bq.id, p_article: id, p_utilisateur: u.id, p_type: type, p_quantite: besoin[id] });
      if (error) { if (/CAISSE_VERROUILLEE/.test(error.message)) throw erreurBase(error); throw new Erreur(`${am[id].nom} : ${error.message.replace(/^.*?:\s*/, '')}${detail.length ? ' (les articles précédents sont enregistrés)' : ''}`); }
      const r = data[0];
      total += Number(r.montant); nb += besoin[id];
      detail.push({ article: am[id].nom, quantite: besoin[id], montant: Number(r.montant), stock_restant: r.stock_restant });
      if (type === 'vente' && r.stock_restant <= r.seuil) alertes.push({ article: am[id].nom, stock_restant: r.stock_restant, seuil: r.seuil });
    }
    notifierN8n(type, e, { boutique: bq.nom, vendeur: u.nom, articles: detail, montant: total });
    for (const a of alertes) {
      notifierN8n('stock_bas', e, { boutique: bq.nom, ...a });
      envoyerWhatsApp(e.whatsapp_patron, `⚠️ *Stock bas – ${bq.nom}*\n${a.article} : il reste ${a.stock_restant}.\nPensez à réapprovisionner.\n— My automation`, { entreprise_id: e.id, sujet: 'stock_bas' }).catch(() => {});
    }
    return { total, nb, detail, alertes: alertes.length };
  },
  // Ventes faites sans réseau : envoyées par le téléphone au retour du réseau.
  // Chaque vente a une référence unique : renvoyée deux fois, elle n'est comptée qu'une fois.
  // Le stock peut passer en négatif (deux vendeurs ont vendu le dernier article sans réseau) : le responsable est prévenu.
  async ventes_hors_ligne(sb, b) {
    const { u, e } = await session(sb);
    const ventes = (Array.isArray(b.ventes) ? b.ventes : []).slice(0, 50);
    const resultats = [];
    for (const v of ventes) {
      const ref = txt(v?.ref, 80);
      if (!/^[A-Za-z0-9-]{8,80}$/.test(ref)) { resultats.push({ ref, ok: false, definitif: true, erreur: 'Vente illisible.' }); continue; }
      try {
        const bq = await boutiqueAutorisee(sb, u, e, v.boutique_id);
        const besoin = {};
        (Array.isArray(v.lignes) ? v.lignes : []).slice(0, 50).forEach(l => {
          const q = Math.round(Number(l?.quantite));
          if (l?.article_id && q > 0) besoin[l.article_id] = (besoin[l.article_id] || 0) + q;
        });
        const ids = Object.keys(besoin);
        if (!ids.length) throw new Erreur('Vente vide.');
        const t = Date.parse(v.vendu_le);
        const vendu_le = new Date(isNaN(t) ? Date.now() : t).toISOString();
        const { data: arts } = await sb.from('articles').select('id,nom').eq('entreprise_id', e.id).in('id', ids);
        const am = Object.fromEntries((arts || []).map(a => [a.id, a]));
        let total = 0, nb = 0; const detail = [], negatif = [], bas = [];
        for (const id of ids) {
          if (!am[id]) throw new Erreur('Un article de la vente n\'existe plus.');
          const { data, error } = await sb.rpc('enregistrer_vente_hors_ligne', { p_entreprise: e.id, p_boutique: bq.id, p_article: id, p_utilisateur: u.id,
            p_quantite: besoin[id], p_ref: `${ref}:${id}`, p_vendu_le: vendu_le });
          if (error) {
            if (/function|schema cache/i.test(error.message)) throw new Erreur('Mise à jour de la base nécessaire : contactez My automation.', 503);
            throw new Erreur(`${am[id].nom} : ${error.message.replace(/^.*?:\s*/, '')}`);
          }
          const r = data[0];
          if (r.deja) continue;
          total += Number(r.montant); nb += besoin[id];
          detail.push({ article: am[id].nom, quantite: besoin[id], montant: Number(r.montant), stock_restant: r.stock_restant });
          if (r.stock_restant < 0) negatif.push({ article: am[id].nom, stock_restant: r.stock_restant });
          else if (r.stock_restant <= r.seuil) bas.push({ article: am[id].nom, stock_restant: r.stock_restant, seuil: r.seuil });
        }
        if (detail.length) {
          notifierN8n('vente', e, { boutique: bq.nom, vendeur: u.nom, articles: detail, montant: total, hors_ligne: true, vendu_le });
          for (const a of bas) {
            notifierN8n('stock_bas', e, { boutique: bq.nom, ...a });
            envoyerWhatsApp(e.whatsapp_patron, `⚠️ *Stock bas – ${bq.nom}*\n${a.article} : il reste ${a.stock_restant}.\nPensez à réapprovisionner.\n— My automation`, { entreprise_id: e.id, sujet: 'stock_bas' }).catch(() => {});
          }
          for (const a of negatif) {
            notifierN8n('stock_negatif', e, { boutique: bq.nom, ...a });
            envoyerWhatsApp(e.whatsapp_patron, `⚠️ *Stock à vérifier – ${bq.nom}*\n${a.article} : le stock est à ${a.stock_restant}.\nDes ventes faites sans réseau ont dépassé le stock. Comptez cet article et corrigez le stock.\n— My automation`, { entreprise_id: e.id, sujet: 'stock_negatif' }).catch(() => {});
          }
        }
        resultats.push({ ref, ok: true, total, nb, negatif });
      } catch (err) {
        // Base pas à jour ou erreur du serveur : on arrête, le téléphone garde les ventes et réessaiera
        if (!(err instanceof Erreur) || err.status >= 500) { resultats.push({ ref, ok: false, definitif: false, erreur: err instanceof Erreur ? err.message : 'Erreur du serveur.' }); break; }
        resultats.push({ ref, ok: false, definitif: true, erreur: err.message });
      }
    }
    return { resultats };
  },
  async inventaire(sb, b) {
    // Le responsable fixe la quantité réelle (comptage de départ ou correction)
    const { u, e } = await session(sb); patron(u);
    const bq = await boutiqueAutorisee(sb, u, e, b.boutique_id);
    const { data: a } = await sb.from('articles').select('id').eq('id', b.article_id).eq('entreprise_id', e.id).single();
    if (!a) throw new Erreur('Article introuvable.');
    const q = Math.max(0, Math.round(Number(b.quantite) || 0));
    const { data: old } = await sb.from('stocks').select('quantite').eq('article_id', a.id).eq('boutique_id', bq.id).maybeSingle();
    await sb.from('stocks').upsert({ article_id: a.id, boutique_id: bq.id, quantite: q, updated_at: new Date().toISOString() });
    await sb.from('mouvements').insert({ entreprise_id: e.id, boutique_id: bq.id, article_id: a.id, utilisateur_id: u.id, type: 'correction', quantite: q - (old?.quantite || 0) });
    return {};
  },
  async historique(sb) {
    const { u, e } = await session(sb);
    let q = sb.from('mouvements').select('*,articles(nom),utilisateurs!mouvements_utilisateur_id_fkey(nom)')
      .eq('entreprise_id', e.id).order('created_at', { ascending: false }).limit(60);
    if (u.role === 'vendeur' && u.boutique_id) q = q.eq('boutique_id', u.boutique_id);
    const { data } = await q;
    return { mouvements: data || [] };
  },
  // Le responsable annule une vente (erreur de saisie) : le stock revient, la vente reste barrée dans l'historique
  async vente_annuler(sb, b) {
    const { u, e } = await session(sb); patron(u);
    verrouCaisse(e);
    const { data, error } = await sb.rpc('annuler_vente', { p_entreprise: e.id, p_mouvement: b.id, p_utilisateur: u.id });
    if (error) {
      if (/function|schema cache/i.test(error.message)) throw new Erreur('Mise à jour de la base nécessaire : contactez My automation.', 500);
      throw erreurBase(error);
    }
    return { stock_restant: data?.[0]?.stock_restant };
  },
  async rapport(sb, b) {
    const { u, e } = await session(sb); patron(u);
    const rapport = await construireRapport(sb, e, ['semaine', 'mois'].includes(b.periode) ? b.periode : 'jour');
    // Photos des articles (si la colonne existe) pour l'écran : sans effet sur le compte rendu WhatsApp
    const ids = [...new Set([...rapport.meilleurs, ...rapport.bas].map(x => x.article_id).filter(Boolean))];
    if (ids.length) { const { data, error } = await sb.from('articles').select('id,photo').in('id', ids); if (!error) rapport.photos = Object.fromEntries((data || []).filter(x => x.photo).map(x => [x.id, x.photo])); }
    // Texte prêt à partager soi-même sur WhatsApp (gratuit, sans l'option)
    return { rapport, texte: texteRapport(e, rapport) };
  },
  async rapport_envoyer(sb, b) {
    const { u, e } = await session(sb); patron(u);
    const r = await construireRapport(sb, e, ['semaine', 'mois'].includes(b.periode) ? b.periode : 'jour');
    const texte = texteRapport(e, r);
    if (!e.option_whatsapp) throw new Erreur('Activez le compte rendu WhatsApp dans Paramètres pour le recevoir automatiquement.');
    const res = await envoyerWhatsApp(e.whatsapp_patron, texte, { entreprise_id: e.id, sujet: 'rapport_manuel', utilisateur_id: u.id });
    return { envoye: res.ok, texte };
  },

  // ---------- Option « Compte rendu WhatsApp » : le client l'active ou l'arrête lui-même ----------
  async option_whatsapp(sb, b) {
    const { u, e } = await session(sb); patron(u);
    if (!('option_whatsapp' in e)) throw new Erreur('Cette option arrive bientôt : contactez My automation.', 409);
    const actif = b.actif === true;
    const maj = { option_whatsapp: actif, option_whatsapp_le: new Date().toISOString() };
    if (actif) {
      const tel = normTel(b.whatsapp_patron ?? e.whatsapp_patron);
      if (!tel) throw new Erreur('Écrivez d\'abord le numéro WhatsApp qui recevra le compte rendu.');
      maj.whatsapp_patron = tel;
    }
    const { data, error } = await sb.from('entreprises').update(maj).eq('id', e.id).select('*').single();
    if (error) throw new Erreur(error.message);
    await ajusterFactureMois(sb, data);
    await journaliser(e.id, actif ? 'option_whatsapp_activee' : 'option_whatsapp_arretee', { prix: prixOption({ ...data, option_whatsapp: true }), total: prixMensuel(data) }, u.id);
    notifierN8n(actif ? 'option_whatsapp_activee' : 'option_whatsapp_arretee', data, { total: prixMensuel(data) });
    return { option_whatsapp: actif, montant_total: prixMensuel(data) };
  },

  // ---------- Paramètres ----------
  async parametres_save(sb, b) {
    const { u, e } = await session(sb); patron(u);
    const { error } = await sb.from('entreprises').update({ whatsapp_patron: normTel(b.whatsapp_patron) || null, rapport: ['soir', 'semaine', 'les_deux'].includes(b.rapport) ? b.rapport : 'soir', devise: b.devise === '$' ? '$' : 'FC' }).eq('id', e.id);
    if (error) throw new Erreur(error.message);
    const h = Math.round(Number(b.debut_journee));
    if (b.debut_journee !== undefined && h >= 0 && h <= 23 && h !== heureDebut(e)) {
      const { error: err } = await sb.from('entreprises').update({ debut_journee: h }).eq('id', e.id);
      if (err) throw new Erreur('Heure de début : mise à jour de la base nécessaire, contactez My automation.', 500);
    }
    return {};
  },
  async boutique_save(sb, b) {
    const { u, e } = await session(sb); patron(u);
    const nom = txt(b.nom, 80); if (!nom) throw new Erreur('Nom de la boutique ?');
    if (b.id) await sb.from('boutiques').update({ nom }).eq('id', b.id).eq('entreprise_id', e.id);
    else await sb.from('boutiques').insert({ nom, entreprise_id: e.id });
    return {};
  },
  async boutique_delete(sb, b) {
    const { u, e } = await session(sb); patron(u);
    await sb.from('boutiques').update({ actif: false }).eq('id', b.id).eq('entreprise_id', e.id);
    return {};
  },
  async equipe(sb) {
    const { u, e } = await session(sb); patron(u);
    let { data, error } = await sb.from('utilisateurs').select('id,nom,role,boutique_id,pin_supervision_hash,photo').eq('entreprise_id', e.id).eq('actif', true).order('created_at');
    if (error) ({ data, error } = await sb.from('utilisateurs').select('id,nom,role,boutique_id,pin_supervision_hash').eq('entreprise_id', e.id).eq('actif', true).order('created_at'));
    if (error) ({ data } = await sb.from('utilisateurs').select('id,nom,role,boutique_id').eq('entreprise_id', e.id).eq('actif', true).order('created_at'));
    return { equipe: (data || []).map(({ pin_supervision_hash, ...x }) => ({ ...x, superviseur: !!pin_supervision_hash })) };
  },
  // ---------- Photo de profil (chacun la sienne) et logo de la boutique (responsable) ----------
  async photo_save(sb, b) {
    const { u } = await session(sb);
    const photo = imageValide(b.photo);
    const { error } = await sb.from('utilisateurs').update({ photo }).eq('id', u.id);
    if (error) throw colonneManquante(error);
    return { photo };
  },
  async logo_save(sb, b) {
    const { u, e } = await session(sb); patron(u);
    const logo = imageValide(b.logo);
    const { error } = await sb.from('entreprises').update({ logo }).eq('id', e.id);
    if (error) throw colonneManquante(error);
    return { logo };
  },
  async utilisateur_save(sb, b) {
    const { u, e } = await session(sb); patron(u);
    const nom = txt(b.nom, 80); if (!nom) throw new Erreur('Nom du vendeur ?');
    const row = { nom, role: b.role === 'patron' ? 'patron' : 'vendeur', boutique_id: b.boutique_id || null };
    if (b.pin) { if (!/^\d{4,6}$/.test(String(b.pin))) throw new Erreur('Le code PIN doit avoir 4 à 6 chiffres.'); row.pin_hash = hashPin(b.pin); }
    if (b.id) await sb.from('utilisateurs').update(row).eq('id', b.id).eq('entreprise_id', e.id);
    else { if (!row.pin_hash) throw new Erreur('Choisissez un code PIN.'); await sb.from('utilisateurs').insert({ ...row, entreprise_id: e.id }); }
    return {};
  },
  async utilisateur_delete(sb, b) {
    const { u, e } = await session(sb); patron(u);
    if (b.id === u.id) throw new Erreur('Vous ne pouvez pas supprimer votre propre compte.');
    await sb.from('utilisateurs').update({ actif: false }).eq('id', b.id).eq('entreprise_id', e.id);
    return {};
  },

  // ---------- Contrôle de supervision ----------
  async supervision_etat(sb) {
    const { e } = await session(sb);
    const { data: sup } = await sb.from('utilisateurs').select('id,nom').eq('entreprise_id', e.id).eq('actif', true).not('pin_supervision_hash', 'is', null).order('nom');
    return { active: !!e.supervision_active, frequence: e.supervision_frequence || 45, echeance: e.supervision_echeance,
      maintenant: new Date().toISOString(), verrouillee: !caisseOuverte(e), bloque_jusqu: e.supervision_bloque_jusqu, superviseurs: sup || [] };
  },
  async supervision_valider(sb, b) {
    const { e } = await session(sb);
    if (!e.supervision_active) throw new Erreur('Le contrôle de supervision n\'est pas activé.');
    const pin = String(b.pin || '');
    const { data: s } = await sb.from('utilisateurs').select('id,nom,pin_supervision_hash').eq('id', txt(b.utilisateur_id, 40)).eq('entreprise_id', e.id).eq('actif', true).maybeSingle();
    if (!s?.pin_supervision_hash) throw new Erreur('Choisissez votre nom de superviseur.');
    const bon = /^\d{4,6}$/.test(pin) && checkPin(pin, s.pin_supervision_hash);
    const { data, error } = await sb.rpc('supervision_valider', { p_entreprise: e.id, p_utilisateur: s.id, p_pin_ok: bon });
    if (error) {
      const m = /TROP_ESSAIS:(\d\d:\d\d)/.exec(error.message);
      if (m) throw new Erreur(`Trop d'essais. Réessayez après ${m[1]}.`, 429);
      throw erreurBase(error);
    }
    const r = data[0];
    if (!r.ok) {
      if (r.bloque_jusqu) throw new Erreur(`Code incorrect. Trop d'essais : saisie bloquée 5 minutes.`, 429);
      throw new Erreur(`Code incorrect. Encore ${r.essais_restants} essai(s).`, 401);
    }
    return { echeance: r.echeance, superviseur: s.nom, maintenant: new Date().toISOString() };
  },
  async supervision_config(sb, b) {
    const { u, e } = await session(sb); patron(u);
    const freq = Number(b.frequence);
    if (![15, 30, 45, 60].includes(freq)) throw new Erreur('Fréquence : 15, 30, 45 ou 60 minutes.');
    const active = b.active === true;
    if (active) {
      const { count } = await sb.from('utilisateurs').select('id', { count: 'exact', head: true }).eq('entreprise_id', e.id).eq('actif', true).not('pin_supervision_hash', 'is', null);
      if (!count) throw new Erreur('Définissez d\'abord le PIN d\'au moins un superviseur.');
    }
    const { data, error } = await sb.rpc('supervision_configurer', { p_entreprise: e.id, p_active: active, p_frequence: freq, p_utilisateur: u.id });
    if (error) throw erreurBase(error);
    return data[0];
  },
  async superviseur_pin(sb, b) {
    const { u, e } = await session(sb); patron(u);
    const { data: x } = await sb.from('utilisateurs').select('id').eq('id', txt(b.utilisateur_id, 40)).eq('entreprise_id', e.id).eq('actif', true).maybeSingle();
    if (!x) throw new Erreur('Membre introuvable.');
    if (b.retirer === true) {
      await sb.from('utilisateurs').update({ pin_supervision_hash: null }).eq('id', x.id).eq('entreprise_id', e.id);
      return {};
    }
    if (!/^\d{4,6}$/.test(String(b.pin || ''))) throw new Erreur('PIN de supervision : 4 à 6 chiffres.');
    await sb.from('utilisateurs').update({ pin_supervision_hash: hashPin(String(b.pin)) }).eq('id', x.id).eq('entreprise_id', e.id);
    return {};
  },
  async supervision_historique(sb) {
    const { u, e } = await session(sb); patron(u);
    const { data } = await sb.from('supervision_controles').select('id,evenement,retard_secondes,created_at,utilisateurs(nom)').eq('entreprise_id', e.id).order('created_at', { ascending: false }).limit(100);
    return { controles: data || [] };
  },

  // ---------- Renouvellement automatique du stock ----------
  async article_renouvellement(sb, b) {
    const { u, e } = await session(sb); patron(u);
    const { data: a } = await sb.from('articles').select('id').eq('id', txt(b.article_id, 40)).eq('entreprise_id', e.id).maybeSingle();
    if (!a) throw new Erreur('Article introuvable.');
    const bq = await boutiqueAutorisee(sb, u, e, b.boutique_id);
    const actif = b.actif === true;
    const cible = b.cible === '' || b.cible === null || b.cible === undefined ? null : Math.round(Number(b.cible));
    if (cible !== null && (!Number.isFinite(cible) || cible < 0 || cible > 1000000)) throw new Erreur('Quantité prévue : un nombre entre 0 et 1 000 000.');
    if (actif && cible === null) throw new Erreur('Indiquez la quantité prévue chaque matin.');
    const heure = /^([01]\d|2[0-3]):[0-5]\d$/.test(String(b.heure || '')) ? b.heure : '08:00';
    await sb.from('stocks').upsert({ article_id: a.id, boutique_id: bq.id, quantite: 0 }, { onConflict: 'article_id,boutique_id', ignoreDuplicates: true });
    const { error } = await sb.from('stocks').update({ renouv_actif: actif, renouv_cible: cible, renouv_heure: heure }).eq('article_id', a.id).eq('boutique_id', bq.id);
    if (error) throw new Erreur(/column|schema cache/i.test(error.message) ? 'Mise à jour de la base nécessaire : contactez My automation.' : error.message, 409);
    return { actif, cible, heure };
  },
  async renouvellement_journal(sb) {
    const { u, e } = await session(sb); patron(u);
    const { data } = await sb.from('renouvellement_executions').select('jour,heure,statut,nb_renouveles,nb_ecarts,details,erreur,updated_at').eq('entreprise_id', e.id).order('jour', { ascending: false }).order('heure', { ascending: false }).limit(14);
    return { executions: data || [] };
  },

  // ---------- Nouvel arrivage ----------
  async clients(sb) {
    const { e } = await session(sb);
    const { data } = await sb.from('clients').select('*').eq('entreprise_id', e.id).order('nom');
    return { clients: data || [] };
  },
  async client_save(sb, b) {
    const { e } = await session(sb);
    const row = { nom: txt(b.nom, 80), telephone: normTel(b.telephone), rayon: txt(b.rayon, 40) || null,
      preferences: Array.isArray(b.preferences) ? b.preferences.map(x => txt(x, 60)).filter(Boolean) : [], taille: txt(b.taille, 30) || null };
    if (!row.nom || row.telephone.length < 9) throw new Erreur('Nom et numéro WhatsApp obligatoires.');
    if (b.id) await sb.from('clients').update(row).eq('id', b.id).eq('entreprise_id', e.id);
    else {
      const { error } = await sb.from('clients').upsert({ ...row, entreprise_id: e.id }, { onConflict: 'entreprise_id,telephone' });
      if (error) throw new Erreur(error.message);
    }
    notifierN8n('client', e, { nom: row.nom, telephone: row.telephone, rayon: row.rayon, preferences: row.preferences, taille: row.taille });
    return {};
  },
  async client_delete(sb, b) {
    const { e } = await session(sb);
    await sb.from('clients').delete().eq('id', b.id).eq('entreprise_id', e.id);
    return {};
  },
  async annonce(sb, b) {
    const { u, e } = await session(sb);
    const rayon = txt(b.rayon, 40) || 'Tous';
    const cat = txt(b.categorie, 60) || 'Tout';
    const message = txt(b.message, 1500);
    const { data: clients } = await sb.from('clients').select('nom,telephone,rayon,preferences,taille').eq('entreprise_id', e.id);
    const cibles = (clients || []).filter(c =>
      (rayon === 'Tous' || !c.rayon || c.rayon === 'Tous' || c.rayon === rayon) &&
      (cat === 'Tout' || !c.preferences?.length || c.preferences.includes(cat)));
    const messages = cibles.map(c => {
      const prenom = String(c.nom).split(' ')[0];
      const texte = `Bonjour ${prenom} 👋\n\n🛍️ *Nouvel arrivage${cat !== 'Tout' ? ' : ' + cat : ''}${rayon !== 'Tous' ? ' – ' + rayon : ''}* chez ${e.nom}\n\n${message}` +
        (c.taille ? `\n\nOn vous met de côté votre taille (${c.taille}) ?` : '') + `\n\nRépondez à ce message pour réserver 🙏`;
      return { nom: c.nom, telephone: c.telephone, texte };
    });
    if (!b.envoyer) return { apercu: messages.slice(0, 1), nb: messages.length };
    if (!message) throw new Erreur('Écrivez le message de l\'annonce.');
    let envoyes = 0;
    if (whatsappActif()) {
      for (const m of messages) { const r = await envoyerWhatsApp(m.telephone, m.texte); if (r.ok) envoyes++; }
      // Journal : un seul résumé par annonce (pas le numéro des clientes)
      await journaliser(e.id, envoyes ? 'whatsapp_envoye' : 'whatsapp_echec', { sujet: 'annonce_clientes', destinataires: messages.length, envoyes }, u.id, sb);
    }
    await sb.from('annonces').insert({ entreprise_id: e.id, rayon, categorie: cat, message, nb_destinataires: messages.length });
    notifierN8n('arrivage', e, { rayon, categorie: cat, message, destinataires: messages.map(m => ({ nom: m.nom, telephone: m.telephone, texte: m.texte })) });
    return { nb: messages.length, envoyes, auto: whatsappActif(),
      liens: whatsappActif() ? [] : messages.map(m => ({ nom: m.nom, url: `https://wa.me/${m.telephone}?text=${encodeURIComponent(m.texte)}` })) };
  },
  async annonces(sb) {
    const { e } = await session(sb);
    const { data } = await sb.from('annonces').select('*').eq('entreprise_id', e.id).order('created_at', { ascending: false }).limit(30);
    return { annonces: data || [] };
  },

  // ---------- Administration My automation ----------
  async admin_creer(sb, b) {
    await admin(sb, b);
    const { id, uid, ...r } = await creerClient(sb, b);
    return r;
  },
  // ---------- Création de compte par le client lui-même (écran « Créer mon compte ») ----------
  // Essai gratuit de 7 jours, code entreprise trouvé tout seul, client connecté tout de suite.
  // Un seul compte par numéro WhatsApp. Mike est prévenu (n8n + email s'il est réglé).
  async compte_creer(sb, b) {
    if (b.site) return { code: '' }; // piège à robots
    const nom = txt(b.entreprise, 80), responsable = txt(b.responsable, 80), tel = normTel(b.whatsapp), pin = String(b.pin ?? '').trim();
    if (!nom || !responsable) throw new Erreur('Écrivez le nom de votre boutique et votre nom.');
    if (tel.length < 11 || tel.length > 15) throw new Erreur('Numéro WhatsApp incomplet. Exemple : 0812345678.');
    if (!/^\d{4,6}$/.test(pin)) throw new Erreur('Le code PIN doit avoir 4 à 6 chiffres.');
    if (b.pin2 !== undefined && String(b.pin2).trim() !== pin) throw new Erreur('Les deux codes PIN ne sont pas les mêmes.');
    if (b.accord_whatsapp !== true) throw new Erreur('Cochez la case pour recevoir vos rapports et alertes sur WhatsApp.');
    // Un seul compte (et un seul essai gratuit) par numéro WhatsApp
    const { data: deja } = await sb.from('entreprises').select('id').eq('whatsapp_patron', tel).limit(1);
    if (deja?.length) { const err = new Erreur('Ce numéro WhatsApp a déjà un compte Hermes. Connectez-vous avec votre code entreprise.', 409); err.deja = true; throw err; }
    // Limites anti-abus : 3 comptes par heure depuis le même réseau, 40 par jour en tout
    const ip = crypto.createHash('sha256').update(String(headers().get('x-forwarded-for') || '').split(',')[0].trim() + ':' + (process.env.SESSION_SECRET || '')).digest('hex').slice(0, 24);
    const depuis = h => new Date(Date.now() - h * 3600e3).toISOString();
    const { count: nIp } = await sb.from('inscriptions').select('id', { count: 'exact', head: true }).eq('donnees->>source', 'autonome').eq('donnees->>ip', ip).gte('created_at', depuis(1));
    const { count: nJour } = await sb.from('inscriptions').select('id', { count: 'exact', head: true }).eq('donnees->>source', 'autonome').gte('created_at', depuis(24));
    if ((nIp || 0) >= 3 || (nJour || 0) >= 40) throw new Erreur('Trop de comptes créés pour le moment. Réessayez plus tard ou écrivez à My automation au 083 17 10 181.', 429);
    const code = await codeLibre(sb, nom);
    const r = await creerClient(sb, { code, nom, patron_nom: responsable, patron_pin: pin, whatsapp: tel, essai: true, modules: ['stock', 'arrivage'], boutiques: 'Boutique 1' });
    await sb.from('inscriptions').insert({ donnees: { source: 'autonome', ip, entreprise: nom, responsable, whatsapp: tel }, statut: 'validee', entreprise_id: r.id });
    cookies().set(COOKIE, signSession({ uid: r.uid }), { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 30 * 24 * 3600 });
    const fin = r.entreprise.abonnement_fin;
    let whatsapp_envoye = false;
    if (whatsappActif()) {
      try { whatsapp_envoye = (await envoyerWhatsApp(tel, `Bonjour ${responsable},\n\nVotre compte Hermes est prêt.\n\nCode entreprise : ${code}\nVotre nom : ${responsable}\nVotre code PIN : celui que vous avez choisi\n\nEssai gratuit jusqu'au ${dateFrCourte(fin)}.\n\nMy automation`,
        { entreprise_id: r.id, sujet: 'compte_cree', utilisateur_id: r.uid })).ok; } catch {}
    }
    await alerteNouveauCompte({ code, nom, responsable, whatsapp: tel, fin }).catch(err => console.warn('alerte nouveau compte :', err?.message || err));
    return { code, nom, responsable, essai_fin: fin, whatsapp_envoye };
  },
  async admin_lire(sb, b) {
    await admin(sb, b);
    const { data } = await sb.from('entreprises').select(CHAMPS_ADMIN).eq('code', codeEntreprise(b.code)).single();
    if (!data) throw new Erreur('Code entreprise inconnu.');
    const { data: p } = await sb.from('utilisateurs').select('nom').eq('entreprise_id', data.id).eq('role', 'patron').order('created_at').limit(1);
    const { id, ...ent } = data;
    return { entreprise: { ...avecEssai(ent), patron_nom: p?.[0]?.nom || '' } };
  },
  async admin_modifier(sb, b) {
    await admin(sb, b);
    const { data: avant } = await sb.from('entreprises').select(CHAMPS_ADMIN).eq('code', codeEntreprise(b.code)).maybeSingle();
    if (!avant) throw new Erreur('Code entreprise inconnu.');
    const maj = { ...champsPaiement(b) };
    if (couleurOk(b.couleur)) maj.couleur = b.couleur;
    if (couleurOk(b.couleur2)) maj.couleur2 = b.couleur2;
    if (typeof b.abonnement_actif === 'boolean') maj.abonnement_actif = b.abonnement_actif;
    if (b.devise === '$' || b.devise === 'FC') maj.devise = b.devise;
    // Option compte rendu WhatsApp : Mike peut l'activer ou l'arrêter pour le client, et changer son prix
    if (typeof b.option_whatsapp === 'boolean' && b.option_whatsapp !== !!avant.option_whatsapp) { maj.option_whatsapp = b.option_whatsapp; maj.option_whatsapp_le = new Date().toISOString(); }
    const po = num(b.option_whatsapp_prix); if (po !== null && po >= 0 && po <= 100) maj.option_whatsapp_prix = po;
    if (maj.option_whatsapp && !avant.whatsapp_patron) throw new Erreur('Ce client n\'a pas de numéro WhatsApp : ajoute-le d\'abord.');
    if (b.pin && !/^\d{4,6}$/.test(String(b.pin))) throw new Erreur('PIN : 4 à 6 chiffres.');
    // Date de fin : passe par le suivi des essais (prolongation d'essai = raison obligatoire, 1 fois, 3 jours max)
    const nouvelleFin = b.abonnement_fin === '' || b.abonnement_fin === null ? null
      : /^\d{4}-\d{2}-\d{2}$/.test(b.abonnement_fin || '') ? b.abonnement_fin : undefined;
    if (nouvelleFin !== undefined) await changerFinAbonnement(sb, avant, nouvelleFin, b.raison_prolongation, 'admin');
    const { data, error } = Object.keys(maj).length ? await sb.from('entreprises').update(maj).eq('id', avant.id).select(CHAMPS_ADMIN)
      : await sb.from('entreprises').select(CHAMPS_ADMIN).eq('id', avant.id);
    if (error) throw new Erreur(error.message);
    if (!data?.length) throw new Erreur('Code entreprise inconnu.');
    const { id, ...ent } = data[0];
    if ('option_whatsapp' in maj || 'option_whatsapp_prix' in maj || 'montant_mensuel' in maj) await ajusterFactureMois(sb, data[0]);
    let pin_change = false;
    if (b.pin) {
      // Nouveau PIN du responsable (le PIN n'est jamais lisible, on le remplace)
      const { data: p } = await sb.from('utilisateurs').select('id').eq('entreprise_id', id).eq('role', 'patron').eq('actif', true).order('created_at').limit(1);
      if (p?.[0]) { await sb.from('utilisateurs').update({ pin_hash: hashPin(b.pin) }).eq('id', p[0].id); pin_change = true; }
    }
    return { entreprise: avecEssai(ent), pin_change };
  },
  // Paiement Fondeka reçu → 1 clic : installation (active l'app + 30 jours) ou mois suivant (+30 jours)
  async admin_paiement(sb, b) {
    await admin(sb, b);
    const { data: e } = await sb.from('entreprises').select(CHAMPS_ADMIN).eq('code', codeEntreprise(b.code)).single();
    if (!e) throw new Erreur('Code entreprise inconnu.');
    const type = b.type === 'installation' ? 'installation' : 'mensuel';
    // PIN : on ne garde que son empreinte, donc pour l'envoyer au client on peut le redéfinir ici
    if (b.pin !== undefined && b.pin !== '' && !/^\d{4,6}$/.test(String(b.pin))) throw new Erreur('PIN : 4 à 6 chiffres.');
    // Même calcul que pour un paiement Fondeka confirmé (lib/paiement.js)
    // Facture précise (paiement signalé confirmé depuis « Paiements à vérifier ») : elle doit être celle de ce client et pas déjà payée
    let factureId = null;
    if (b.facture_id) {
      const { data: fx } = await sb.from('factures').select('id,statut,type,entreprise_id').eq('id', txt(b.facture_id, 40)).maybeSingle();
      if (!fx || fx.entreprise_id !== e.id || fx.type !== type) throw new Erreur('Facture introuvable pour ce client.');
      if (fx.statut === 'payee') throw new Erreur('Cette facture est déjà payée.');
      factureId = fx.id;
    }
    const { entreprise: data, facture_id } = await appliquerPaiement(sb, e, { type, factureId, champs: CHAMPS_ADMIN, source: 'admin' });
    const { data: p } = await sb.from('utilisateurs').select('id,nom').eq('entreprise_id', e.id).eq('role', 'patron').order('created_at').limit(1);
    if (b.pin !== undefined && b.pin !== '' && p?.[0]) await sb.from('utilisateurs').update({ pin_hash: hashPin(b.pin) }).eq('id', p[0].id);
    const { id, ...ent } = data;
    return { type, facture_id, entreprise: { ...avecEssai(ent), patron_nom: p?.[0]?.nom || '' } };
  },

  // Paiement signalé mais introuvable dans Fondeka : la facture repasse « à payer », le client voit que sa référence n'a pas été trouvée
  async admin_facture_refuser(sb, b) {
    await admin(sb, b);
    const id = txt(b.id, 40);
    const { data: f } = await sb.from('factures').select('id,statut').eq('id', id).maybeSingle();
    if (!f || f.statut !== 'declaree') throw new Erreur('Ce paiement n\'attend plus de confirmation.');
    await sb.from('factures').update({ statut: 'en_attente', operateur: 'refuse', declaree_le: null }).eq('id', id).eq('statut', 'declaree');
    return { statut: 'en_attente' };
  },
  // Alerte email (à Mike seul) : état, ou envoi immédiat de l'alerte de demain pour tester
  async admin_alerte(sb, b) {
    await admin(sb, b);
    if (!alerteActive()) return { active: false };
    if (!b.envoyer) return { active: true };
    return { active: true, ...(await envoyerAlerte(sb, { forcer: true })) };
  },

  // Clients dont l'essai ou le mois se termine dans 2 jours ou moins, ou est terminé depuis 7 jours au plus
  async admin_rappels(sb, b) {
    await admin(sb, b);
    const auj = aujourdhui();
    const { data } = await sb.from('entreprises').select(CHAMPS_ADMIN).eq('installation_payee', true)
      .gte('abonnement_fin', ajouterJours(auj, -7)).lte('abonnement_fin', ajouterJours(auj, 2)).order('abonnement_fin');
    const out = [];
    for (const e of data || []) {
      const { data: p } = await sb.from('utilisateurs').select('nom').eq('entreprise_id', e.id).eq('role', 'patron').order('created_at').limit(1);
      const { id, ...ent } = e;
      out.push({ ...avecEssai(ent), patron_nom: p?.[0]?.nom || '', jours: Math.round((new Date(e.abonnement_fin) - new Date(auj)) / 864e5) });
    }
    return { rappels: out };
  },

  // Vue d'ensemble de l'espace administrateur (lecture seule) : tous les clients, leurs chiffres, l'argent encaissé
  async admin_vue(sb, b) {
    await admin(sb, b);
    const { data: ents, error } = await sb.from('entreprises').select(CHAMPS_ADMIN + ',modules,created_at').order('created_at', { ascending: false }).limit(500);
    if (error) throw new Erreur(error.message);
    const liste = ents || [];
    const parEnt = rows => (rows || []).reduce((m, r) => (m[r.entreprise_id] = (m[r.entreprise_id] || 0) + 1, m), {});
    const [{ data: us }, { data: bqs }, { data: fac }, { count: nInscr }, essais, chiffres] = await Promise.all([
      sb.from('utilisateurs').select('entreprise_id,nom,role,created_at').eq('actif', true).order('created_at'),
      sb.from('boutiques').select('entreprise_id'),
      sb.from('factures').select('id,numero,type,montant,statut,operateur,telephone,transaction,payee_le,declaree_le,created_at,entreprise_id').in('statut', ['payee', 'declaree']).order('created_at', { ascending: false }).limit(500),
      sb.from('inscriptions').select('id', { count: 'exact', head: true }).eq('statut', 'nouvelle'),
      sb.from('cs_essais').select('code,statut_effectif,niveau,active,jour_essai,jours_restants,jours_prolongation,nb_articles,ventes_valides,derniere_activite,debut').then(r => r.data || [], () => []),
      Promise.all(liste.map(e => Promise.all([
        sb.from('articles').select('id', { count: 'exact', head: true }).eq('entreprise_id', e.id),
        sb.from('mouvements').select('id', { count: 'exact', head: true }).eq('entreprise_id', e.id).eq('type', 'vente')
      ]).then(([a, v]) => [a.count || 0, v.count || 0], () => [0, 0])))
    ]);
    const patrons = {}, vendeurs = parEnt((us || []).filter(u => u.role === 'vendeur')), boutiques = parEnt(bqs);
    for (const u of us || []) if (u.role === 'patron' && !patrons[u.entreprise_id]) patrons[u.entreprise_id] = u.nom;
    const code = Object.fromEntries(liste.map(e => [e.id, e]));
    const clients = liste.map((e, i) => { const { id, ...ent } = e;
      return { ...avecEssai(ent), patron_nom: patrons[id] || '', nb_articles: chiffres[i][0], nb_ventes: chiffres[i][1], nb_boutiques: boutiques[id] || 0, nb_vendeurs: vendeurs[id] || 0 }; });
    const factures = (fac || []).map(({ entreprise_id, ...f }) => ({ ...f, numero: numFacture(f), code: code[entreprise_id]?.code || '', nom: code[entreprise_id]?.nom || '' }));
    return { clients, factures, essais, inscriptions: nInscr || 0, aujourdhui: aujourdhui(), maintenant: new Date().toISOString() };
  },
  // Ventes des 7 derniers jours d'un client (nombre par jour), pour sa fiche
  async admin_ventes7(sb, b) {
    await admin(sb, b);
    const { data: e } = await sb.from('entreprises').select('id').eq('code', codeEntreprise(b.code)).maybeSingle();
    if (!e) throw new Erreur('Code entreprise inconnu.');
    const debut = ajouterJours(aujourdhui(), -6);
    const { data } = await sb.from('mouvements').select('created_at').eq('entreprise_id', e.id).eq('type', 'vente').gte('created_at', debut + 'T00:00:00+02:00').limit(5000);
    const jours = Array.from({ length: 7 }, (_, k) => ajouterJours(debut, k));
    const n = Object.fromEntries(jours.map(j => [j, 0]));
    for (const m of data || []) { const j = new Date(new Date(m.created_at).getTime() + 2 * 3600e3).toISOString().slice(0, 10); if (j in n) n[j]++; }
    return { jours, ventes: jours.map(j => n[j]) };
  },

  // Tableau de bord des essais gratuits : lecture seule de la vue cs_essais (réservée à service_role)
  async admin_essais(sb, b) {
    await admin(sb, b);
    const { data, error } = await sb.from('cs_essais').select('code,nom,whatsapp_patron,debut,fin_prevue,statut_effectif,jour_essai,jours_restants,'
      + 'jours_prolongation,raison_prolongation,nb_articles,ventes_valides,jours_actifs,nb_vendeurs,derniere_activite,jours_sans_activite,active,niveau,'
      + 'whatsapp_envoyes,whatsapp_echecs');
    if (error) throw new Erreur('Suivi des essais indisponible : ' + error.message.replace(/^.*?:\s*/, ''));
    return { essais: data || [], maintenant: new Date().toISOString() };
  },

  // ---------- Formulaire d'inscription (page publique /inscription) ----------
  async inscription_envoyer(sb, b) {
    if (b.site) return {}; // piège à robots
    const t = (v, n = 80) => txt(v, n);
    const d = {
      entreprise: t(b.entreprise), responsable: t(b.responsable), whatsapp: normTel(b.whatsapp),
      activite: t(b.activite, 120), ville: t(b.ville, 60) || 'Lubumbashi',
      boutiques: (Array.isArray(b.boutiques) ? b.boutiques : []).map(x => t(x)).filter(Boolean).slice(0, 20),
      vendeurs: (Array.isArray(b.vendeurs) ? b.vendeurs : []).map(v => ({ nom: t(v?.nom), boutique: t(v?.boutique) })).filter(v => v.nom).slice(0, 50),
      articles: (Array.isArray(b.articles) ? b.articles : []).map(a => ({ nom: t(a?.nom), prix: num(a?.prix), quantite: Math.max(0, Math.round(num(a?.quantite) || 0)), categorie: t(a?.categorie, 40) }))
        .filter(a => a.nom).slice(0, 500),
      rapport: ['soir', 'semaine', 'les_deux'].includes(b.rapport) ? b.rapport : 'soir',
      modules: (Array.isArray(b.modules) ? b.modules : []).filter(m => ['stock', 'arrivage'].includes(m)),
      clientes: (Array.isArray(b.clientes) ? b.clientes : []).map(c => ({ nom: t(c?.nom), telephone: normTel(c?.telephone) })).filter(c => c.nom && c.telephone.length >= 11).slice(0, 2000),
      consentement_clientes: b.consentement_clientes === true, accord_whatsapp: b.accord_whatsapp === true
    };
    if (!d.entreprise || !d.responsable || d.whatsapp.length < 11) throw new Erreur('Nom de l\'entreprise, votre nom et votre WhatsApp sont obligatoires.');
    if (!d.accord_whatsapp) throw new Erreur('Merci d\'accepter de recevoir vos rapports et alertes sur WhatsApp.');
    if (d.clientes.length && !d.consentement_clientes) throw new Erreur('Merci de confirmer que vos clientes acceptent de recevoir vos messages.');
    if (!d.boutiques.length) d.boutiques = ['Boutique 1'];
    if (!d.modules.length) d.modules = ['stock', 'arrivage'];
    const { data, error } = await sb.from('inscriptions').insert({ donnees: d }).select('id').single();
    if (error) throw new Erreur(error.message);
    notifierN8n('inscription', { code: '', nom: d.entreprise, whatsapp_patron: d.whatsapp }, { responsable: d.responsable, articles: d.articles.length, clientes: d.clientes.length });
    return { id: data.id };
  },
  async admin_inscriptions(sb, b) {
    await admin(sb, b);
    const { data } = await sb.from('inscriptions').select('id,donnees,statut,created_at').eq('statut', 'nouvelle').order('created_at', { ascending: false }).limit(30);
    return { inscriptions: data || [] };
  },
  async admin_inscription_refuser(sb, b) {
    await admin(sb, b);
    await sb.from('inscriptions').update({ statut: 'refusee' }).eq('id', txt(b.id, 40));
    return {};
  },
  // Crée tout le client d'un coup à partir du formulaire : entreprise, boutiques, responsable, vendeurs, articles, stocks, clientes
  async admin_inscription_valider(sb, b) {
    await admin(sb, b);
    const { data: ins } = await sb.from('inscriptions').select('id,donnees,statut').eq('id', txt(b.id, 40)).single();
    if (!ins || ins.statut !== 'nouvelle') throw new Erreur('Inscription introuvable ou déjà traitée.');
    const d = ins.donnees;
    const code = txt(b.code, 40).toUpperCase().replace(/\s+/g, '');
    if (!code) throw new Erreur('Choisis un code de connexion.');
    if (!/^\d{4,6}$/.test(String(b.pin))) throw new Erreur('PIN du responsable : 4 à 6 chiffres.');
    const { data: e, error } = await sb.from('entreprises').insert({ code, nom: d.entreprise, devise: 'FC', modules: d.modules, whatsapp_patron: d.whatsapp || null, rapport: d.rapport,
      couleur: couleurOk(b.couleur) ? b.couleur : '#3b4fe4', couleur2: couleurOk(b.couleur2) ? b.couleur2 : '#5667e7',
      ...champsPaiement({ ...b, frais_installation: 0 }), installation_payee: true, installation_payee_le: aujourdhui(),
      abonnement_actif: true, abonnement_fin: ajouterJours(aujourdhui(), ESSAI_JOURS) }).select(CHAMPS_ADMIN).single();
    if (error) throw new Erreur(error.code === '23505' ? 'Ce code entreprise existe déjà.' : error.message);
    const { data: bqs } = await sb.from('boutiques').insert(d.boutiques.map(nom => ({ nom, entreprise_id: e.id }))).select('id,nom');
    const bq = nom => (bqs.find(x => x.nom.toLowerCase() === String(nom || '').toLowerCase()) || null)?.id || null;
    await sb.from('utilisateurs').insert({ entreprise_id: e.id, nom: d.responsable, role: 'patron', pin_hash: hashPin(b.pin) });
    // PIN des vendeurs : générés ici, renvoyés une seule fois à Mike pour les transmettre au responsable
    const vendeurs = d.vendeurs.map(v => ({ ...v, pin: String(Math.floor(1000 + Math.random() * 9000)) }));
    if (vendeurs.length) await sb.from('utilisateurs').insert(vendeurs.map(v => ({ entreprise_id: e.id, nom: v.nom, role: 'vendeur', boutique_id: bq(v.boutique) || (bqs.length === 1 ? bqs[0].id : null), pin_hash: hashPin(v.pin) })));
    if (d.articles.length) {
      const { data: arts } = await sb.from('articles').insert(d.articles.map(a => ({ entreprise_id: e.id, nom: a.nom, categorie: a.categorie || null, prix_vente: a.prix || 0 }))).select('id');
      const stocks = (arts || []).map((a, i) => ({ article_id: a.id, boutique_id: bqs[0].id, quantite: d.articles[i].quantite || 0 }));
      if (stocks.length) await sb.from('stocks').insert(stocks);
    }
    if (d.clientes.length) {
      const vus = new Set(); const rows = d.clientes.filter(c => !vus.has(c.telephone) && vus.add(c.telephone)).map(c => ({ entreprise_id: e.id, nom: c.nom, telephone: c.telephone }));
      for (let i = 0; i < rows.length; i += 500) await sb.from('clients').insert(rows.slice(i, i + 500));
    }
    await sb.from('inscriptions').update({ statut: 'validee', entreprise_id: e.id }).eq('id', ins.id);
    await suivi(sb, 'cs_ouvrir_cycle', { p_entreprise: e.id, p_type: 'essai', p_debut: e.installation_payee_le, p_fin: e.abonnement_fin });
    notifierN8n('nouveau_client', e, { modules: d.modules, boutiques: d.boutiques, essai_fin: e.abonnement_fin });
    const { id, ...ent } = e;
    return { entreprise: { ...avecEssai(ent), patron_nom: d.responsable }, vendeurs: vendeurs.map(v => ({ nom: v.nom, boutique: v.boutique, pin: v.pin })),
      resume: { boutiques: bqs.length, articles: d.articles.length, clientes: d.clientes.length } };
  },

  // ---------- Factures (page publique /payer/<id>) ----------
  async admin_facture_creer(sb, b) {
    await admin(sb, b);
    const { data: e } = await sb.from('entreprises').select(CHAMPS_ADMIN).eq('code', codeEntreprise(b.code)).single();
    if (!e) throw new Erreur('Code entreprise inconnu.');
    return creerFacture(sb, e, b.type === 'installation' ? 'installation' : 'mensuel');
  },
  async admin_factures(sb, b) {
    await admin(sb, b);
    const { data } = await sb.from('factures').select('id,numero,type,libelle,montant,statut,operateur,transaction,telephone,declaree_le,created_at,entreprises(code,nom)')
      .in('statut', ['declaree', 'en_attente']).order('created_at', { ascending: false }).limit(50);
    return { factures: (data || []).map(f => ({ ...f, numero: numFacture(f), code: f.entreprises?.code, nom: f.entreprises?.nom })) };
  },
  async admin_parametres_lire(sb, b) { await admin(sb, b); return { paiement: await lireParametres(sb) }; },
  async admin_parametres_ecrire(sb, b) {
    await admin(sb, b);
    const v = { nom: txt(b.nom, 80), whatsapp: normTel(b.whatsapp) || '' };
    for (const o of OPERATEURS) v[o] = txt(b[o], 20);
    // Liens Fondeka (un par montant, car le montant est fixé dans le lien)
    const cles = ['fondeka_install_10', 'fondeka_install_15', 'fondeka_install_20', 'fondeka_mensuel',
      ...Object.keys(b).filter(k => /^fondeka_mensuel_\d{1,4}(_\d{1,2})?$/.test(k))];
    for (const k of cles) {
      const l = String(b[k] || '').trim();
      if (l && !lienOk(l)) throw new Erreur('Lien Fondeka invalide (il doit commencer par https://).');
      v[k] = l.slice(0, 500);
    }
    await sb.from('parametres').upsert({ cle: 'paiement', valeur: v, updated_at: new Date().toISOString() });
    return { paiement: v };
  },
  async facture_lire(sb, b) {
    const id = txt(b.id, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Erreur('Facture introuvable.', 404);
    const { data: f } = await sb.from('factures').select('id,numero,type,libelle,montant,statut,operateur,transaction,payee_le,declaree_le,created_at,entreprise_id').eq('id', id).maybeSingle();
    if (!f || f.statut === 'annulee') throw new Erreur('Facture introuvable.', 404);
    const { data: e } = await sb.from('entreprises').select('code,nom,abonnement_fin,lien_paiement_installation,lien_paiement_mensuel').eq('id', f.entreprise_id).single();
    const p = await lireParametres(sb);
    const moyens = OPERATEURS.filter(o => p[o]).map(o => ({ id: o, numero: p[o] }));
    // Lien du client en priorité, sinon le lien Fondeka général qui correspond au montant
    const montant = Math.round(Number(f.montant));
    const general = f.type === 'installation' ? p[`fondeka_install_${montant}`] : lienMensuel(p, f.montant);
    const carte = (f.type === 'installation' ? e?.lien_paiement_installation : e?.lien_paiement_mensuel) || general;
    const { entreprise_id, ...ff } = f;
    // Paiement Fondeka en cours ou dernier essai (pour reprendre l'écran d'attente après un rechargement)
    const { data: pf } = await sb.from('paiements_fondeka').select('id,methode,telephone,montant,frais,total,statut,message_echec,created_at')
      .eq('facture_id', f.id).order('created_at', { ascending: false }).limit(1);
    return { facture: { ...ff, numero: numFacture(f), reference: `${e?.code}-${f.numero}` }, client: e?.nom, beneficiaire: p.nom || 'My automation', moyens, carte: carte || null,
      fondeka: fondekaActif(), paiement: pf?.[0] ? vuePaiement(pf[0]) : null, actif_jusqu_au: f.statut === 'payee' ? e?.abonnement_fin || null : null };
  },

  // ---------- Paiement Fondeka depuis la facture (Mobile Money, frais à la charge du client) ----------
  async facture_devis(sb, b) {
    const { f } = await facturePayable(sb, b);
    const methode = methodeFondeka(b.operateur);
    try {
      const q = await devis({ montant: f.montant, methode, tel: telFondeka(b.telephone) });
      return { montant: Number(f.montant), frais: Number(q?.fee ?? 0), total: Number(q?.grossAmount ?? f.montant) };
    } catch (err) {
      console.warn('Fondeka devis :', err?.http, err?.code || err?.message);
      return { montant: Number(f.montant), frais: null, total: null };
    }
  },
  async facture_payer(sb, b) {
    const { f } = await facturePayable(sb, b);
    const methode = methodeFondeka(b.operateur);
    const tel = telFondeka(b.telephone);
    if (!tel) throw new Erreur('Numéro invalide. Exemple : 0812345678.');
    // Une demande déjà en cours (moins de 3 minutes) : on la reprend au lieu d'en envoyer une autre
    const { data: recents } = await sb.from('paiements_fondeka').select('id,methode,telephone,montant,frais,total,statut,message_echec,created_at')
      .eq('facture_id', f.id).gte('created_at', new Date(Date.now() - 3600e3).toISOString()).order('created_at', { ascending: false });
    const ouvert = (recents || []).find(x => ['cree', 'accepte', 'en_cours'].includes(x.statut) && Date.now() - new Date(x.created_at).getTime() < 3 * 60e3);
    if (ouvert && ouvert.telephone === tel && ouvert.methode === methode) return { paiement: vuePaiement(ouvert) };
    if ((recents || []).length >= 5) throw new Erreur('Trop d\'essais pour cette facture. Réessayez dans une heure ou contactez My automation au 083 17 10 181.', 429);
    const cle = `ma-${f.numero}-${crypto.randomUUID()}`;
    const reference_commande = `MA-${f.numero}-${((recents || []).length + 1)}${crypto.randomUUID().slice(0, 4)}`; // une référence par essai
    const { data: p, error } = await sb.from('paiements_fondeka').insert({ facture_id: f.id, entreprise_id: f.entreprise_id, cle_idempotence: cle,
      reference_commande, environnement: fondekaEnvironnement(), methode, telephone: tel, montant: f.montant }).select('id').single();
    if (error) throw new Erreur('Paiement indisponible pour le moment, réessayez.');
    let tx;
    try {
      tx = await encaisser({ montant: f.montant, methode, tel, reference: reference_commande }, cle);
    } catch (err) {
      console.error('Fondeka encaissement :', err?.http, err?.code || err?.message, err?.corps?.requestId || '');
      // Sans réponse de Fondeka, on ne sait pas si la demande est partie : on la garde ouverte pour la relire plus tard
      const sansReponse = !(err?.http >= 400 && err?.http < 500);
      if (sansReponse) {
        // La demande est peut-être partie : la page d'attente la relira avec la même clé (aucun 2e paiement possible)
        await sb.from('paiements_fondeka').update({ code_echec: String(err?.http || 'reseau'), maj_le: new Date().toISOString() }).eq('id', p.id);
        return { paiement: vuePaiement({ id: p.id, methode, telephone: tel, montant: f.montant, frais: null, total: null, statut: 'cree' }) };
      }
      await sb.from('paiements_fondeka').update({ statut: 'erreur', code_echec: err?.code || String(err?.http), message_echec: messageErreur(err),
        maj_le: new Date().toISOString(), termine_le: new Date().toISOString() }).eq('id', p.id);
      throw new Erreur(messageErreur(err), err?.http === 429 ? 429 : 400);
    }
    const { data: pf } = await sb.from('paiements_fondeka').update({ reference: tx.fondekaReference, statut: STATUTS[tx.status] || 'accepte',
      frais: tx.fee ?? null, total: tx.grossAmount ?? null, maj_le: new Date().toISOString() }).eq('id', p.id)
      .select('id,methode,telephone,montant,frais,total,statut,message_echec,created_at').single();
    return { paiement: vuePaiement(pf) };
  },
  // Appelée toutes les quelques secondes par la page d'attente : relit le statut chez Fondeka
  async facture_paiement(sb, b) {
    const id = txt(b.id, 40), pid = txt(b.paiement_id, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id) || !/^[0-9a-f-]{36}$/i.test(pid)) throw new Erreur('Paiement introuvable.', 404);
    let p = await lirePaiementFondeka(sb, { id: pid, facture_id: id });
    if (!p) throw new Erreur('Paiement introuvable.', 404);
    const vieux = Date.now() - new Date(p.maj_le).getTime() > 4000;
    if (!p.reference && p.statut === 'cree' && vieux && Date.now() - new Date(p.created_at).getTime() < 10 * 60e3) {
      // La 1re demande n'a pas eu de réponse : même clé = Fondeka renvoie son état, sans créer un 2e paiement
      try {
        const { data: c } = await sb.from('paiements_fondeka').select('cle_idempotence').eq('id', p.id).single();
        const tx = await encaisser({ montant: p.montant, methode: p.methode, tel: p.telephone, reference: p.reference_commande }, c.cle_idempotence);
        await sb.from('paiements_fondeka').update({ reference: tx.fondekaReference, statut: STATUTS[tx.status] || 'accepte', frais: tx.fee ?? null,
          total: tx.grossAmount ?? null, maj_le: new Date().toISOString() }).eq('id', p.id).is('reference', null);
      } catch (err) {
        await sb.from('paiements_fondeka').update({ maj_le: new Date().toISOString() }).eq('id', p.id);
        console.warn('Fondeka renvoi :', err?.http, err?.code || err?.message);
      }
      p = await lirePaiementFondeka(sb, { id: pid, facture_id: id });
    }
    if (p.reference && (!TERMINAUX.includes(p.statut) || (p.statut === 'reussi' && !p.applique)) && vieux) {
      try { p = (await suivreFondeka(sb, p)).paiement; } catch (err) { console.warn('Fondeka statut :', err?.http, err?.code || err?.message); }
    }
    const { data: f } = await sb.from('factures').select('statut,payee_le,entreprise_id').eq('id', id).single();
    const { data: e } = f?.statut === 'payee' ? await sb.from('entreprises').select('abonnement_fin').eq('id', f.entreprise_id).single() : { data: null };
    return { paiement: vuePaiement(p), facture_statut: f?.statut, payee_le: f?.payee_le || null, actif_jusqu_au: e?.abonnement_fin || null };
  },
  async facture_declarer(sb, b) {
    const id = txt(b.id, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Erreur('Facture introuvable.', 404);
    if (!OPERATEURS.concat('carte', 'fondeka_lien').includes(b.operateur)) throw new Erreur('Choisissez comment vous avez payé.');
    if (b.operateur === 'fondeka_lien' && !/^[A-Za-z0-9-]{4,40}$/.test(String(b.transaction || '').trim())) throw new Erreur('Tapez la référence de la transaction (elle commence souvent par TX).');
    const { data: f } = await sb.from('factures').select('id,numero,montant,type,statut,entreprise_id').eq('id', id).maybeSingle();
    if (!f) throw new Erreur('Facture introuvable.', 404);
    if (f.statut === 'payee') return { statut: 'payee' };
    if (f.statut !== 'en_attente' && f.statut !== 'declaree') throw new Erreur('Facture introuvable.', 404);
    await sb.from('factures').update({ statut: 'declaree', operateur: b.operateur, transaction: txt(b.transaction, 60) || null,
      telephone: normTel(b.telephone) || null, declaree_le: new Date().toISOString() }).eq('id', id);
    const { data: e } = await sb.from('entreprises').select('code,nom,whatsapp_patron').eq('id', f.entreprise_id).single();
    notifierN8n('paiement_declare', e, { facture: `MA-${f.numero}`, type: f.type, montant: f.montant, operateur: b.operateur, transaction: txt(b.transaction, 60) });
    // Alerte email à Mike : un paiement attend sa confirmation dans /admin (jamais d'email au client)
    try { await alertePaiementDeclare({ code: e?.code, nom: e?.nom, montant: f.montant, type: f.type, operateur: b.operateur, transaction: txt(b.transaction, 60), whatsapp: e?.whatsapp_patron }); }
    catch (x) { console.warn('alerte paiement signalé :', x?.message || x); }
    return { statut: 'declaree' };
  }
};

export async function POST(req, { params }) {
  try {
    const fn = actions[params.action];
    if (!fn) throw new Erreur('Action inconnue.', 404);
    const body = await req.json().catch(() => ({}));
    return ok(await fn(db(), body));
  } catch (err) {
    const status = err instanceof Erreur ? err.status : 500;
    if (status === 500) console.error(err);
    return NextResponse.json({ ok: false, erreur: status === 500 ? 'Erreur du serveur, réessayez.' : err.message, ...(err.couleurs ? { couleurs: err.couleurs } : {}), ...(err.deja ? { deja_compte: true } : {}), ...(err.facture ? { facture: err.facture, montant: err.montant, nom: err.nom, fin: err.fin } : {}) }, { status });
  }
}
