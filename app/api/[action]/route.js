import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import {
  db, Erreur, hashPin, checkPin, signSession, readSession, normTel,
  whatsappActif, envoyerWhatsApp, construireRapport, texteRapport,
  notifierN8n, abonnementValide, couleurOk, jourMetier, debutJour, decalerJour, heureDebut, venteValide
} from '../../../lib/server';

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

// ---------- Outils admin ----------
const admin = b => { if (!process.env.ADMIN_KEY || b.admin_key !== process.env.ADMIN_KEY) throw new Erreur('Clé administrateur incorrecte.', 403); };
const aujourdhui = () => new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
const ajouterJours = (base, n) => { const d = new Date(base + 'T00:00:00Z'); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const ESSAI_JOURS = 7;
// En essai gratuit = installation offerte et pas encore de mois payé (fin ≤ début + 7 jours)
const enEssai = e => !!(e && e.installation_payee && Number(e.frais_installation) === 0 && e.installation_payee_le && e.abonnement_fin && e.abonnement_fin <= ajouterJours(e.installation_payee_le, ESSAI_JOURS));
const avecEssai = e => ({ ...e, essai: enEssai(e), essai_debut: enEssai(e) ? e.installation_payee_le : null });
const CHAMPS_ADMIN = 'id,code,nom,devise,whatsapp_patron,couleur,couleur2,abonnement_actif,abonnement_fin,frais_installation,montant_mensuel,lien_paiement_installation,lien_paiement_mensuel,installation_payee,installation_payee_le';
const lienOk = v => /^https?:\/\/\S+$/i.test(String(v || '').trim());
const OPERATEURS = ['mpesa', 'airtel', 'orange', 'mtn'];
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

async function boutiqueAutorisee(sb, u, e, boutiqueId) {
  const id = u.role === 'vendeur' && u.boutique_id ? u.boutique_id : boutiqueId;
  const { data } = await sb.from('boutiques').select('id,nom').eq('id', id).eq('entreprise_id', e.id).single();
  if (!data) throw new Erreur('Choisissez une boutique.');
  return data;
}

const actions = {
  async login(sb, b) {
    const { data: e, error: err } = await sb.from('entreprises').select('id,nom').ilike('code', txt(b.code, 40)).maybeSingle();
    if (err) throw new Erreur('Base de données pas prête (' + (String(process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/^https?:\/\//, '').split('.')[0]) + ') : ' + err.message, 500);
    if (!e) throw new Erreur('Code entreprise inconnu.');
    const { data: users } = await sb.from('utilisateurs').select('id,nom,pin_hash,actif').eq('entreprise_id', e.id).ilike('nom', txt(b.nom, 80));
    const u = (users || []).find(x => x.actif && checkPin(b.pin, x.pin_hash));
    if (!u) throw new Erreur('Nom ou code PIN incorrect.');
    cookies().set(COOKIE, signSession({ uid: u.id }), { httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 30 * 24 * 3600 });
    return {};
  },
  async logout() { cookies().delete(COOKIE); return {}; },

  async me(sb) {
    const { u, e } = await session(sb);
    const { data: boutiques } = await sb.from('boutiques').select('id,nom').eq('entreprise_id', e.id).eq('actif', true).order('created_at');
    const { data: ph } = await sb.from('utilisateurs').select('photo').eq('id', u.id).maybeSingle();
    return { user: { id: u.id, nom: u.nom, role: u.role, boutique_id: u.boutique_id, photo: ph?.photo || null },
      entreprise: { nom: e.nom, modules: e.modules, devise: e.devise, whatsapp_patron: e.whatsapp_patron, rapport: e.rapport,
        couleur: e.couleur, couleur2: e.couleur2, logo: e.logo || null, abonnement_fin: e.abonnement_fin, essai: enEssai(e), montant_mensuel: e.montant_mensuel ?? 10, debut_journee: heureDebut(e) },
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
    if (b.id) {
      const { error } = await sb.from('articles').update(row).eq('id', b.id).eq('entreprise_id', e.id);
      if (error) throw new Erreur(error.message);
      return { id: b.id };
    }
    const { data, error } = await sb.from('articles').insert({ ...row, entreprise_id: e.id }).select('id').single();
    if (error) throw new Erreur(error.message);
    return { id: data.id };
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
      envoyerWhatsApp(e.whatsapp_patron, `⚠️ *Stock bas – ${bq.nom}*\n${a?.nom} : il reste ${r.stock_restant}.\nPensez à réapprovisionner.\n— My automation`).catch(() => {});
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
      envoyerWhatsApp(e.whatsapp_patron, `⚠️ *Stock bas – ${bq.nom}*\n${a.article} : il reste ${a.stock_restant}.\nPensez à réapprovisionner.\n— My automation`).catch(() => {});
    }
    return { total, nb, detail, alertes: alertes.length };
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
    return { rapport: await construireRapport(sb, e, ['semaine', 'mois'].includes(b.periode) ? b.periode : 'jour') };
  },
  async rapport_envoyer(sb, b) {
    const { u, e } = await session(sb); patron(u);
    const r = await construireRapport(sb, e, ['semaine', 'mois'].includes(b.periode) ? b.periode : 'jour');
    const texte = texteRapport(e, r);
    const res = await envoyerWhatsApp(e.whatsapp_patron, texte);
    return { envoye: res.ok, texte };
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
    admin(b);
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
    await sb.from('utilisateurs').insert({ entreprise_id: e.id, nom: txt(b.patron_nom), role: 'patron', pin_hash: hashPin(b.patron_pin) });
    notifierN8n('nouveau_client', e, { modules, boutiques: noms, frais_installation: e.frais_installation, montant_mensuel: e.montant_mensuel,
      lien_paiement: e.lien_paiement_installation, installation_payee: payee });
    const { id, ...ent } = e;
    return { code, entreprise: { ...avecEssai(ent), patron_nom: txt(b.patron_nom) } };
  },
  async admin_lire(sb, b) {
    admin(b);
    const { data } = await sb.from('entreprises').select(CHAMPS_ADMIN).ilike('code', txt(b.code, 40)).single();
    if (!data) throw new Erreur('Code entreprise inconnu.');
    const { data: p } = await sb.from('utilisateurs').select('nom').eq('entreprise_id', data.id).eq('role', 'patron').order('created_at').limit(1);
    const { id, ...ent } = data;
    return { entreprise: { ...avecEssai(ent), patron_nom: p?.[0]?.nom || '' } };
  },
  async admin_modifier(sb, b) {
    admin(b);
    const maj = { ...champsPaiement(b) };
    if (couleurOk(b.couleur)) maj.couleur = b.couleur;
    if (couleurOk(b.couleur2)) maj.couleur2 = b.couleur2;
    if (typeof b.abonnement_actif === 'boolean') maj.abonnement_actif = b.abonnement_actif;
    if (b.devise === '$' || b.devise === 'FC') maj.devise = b.devise;
    if (b.pin && !/^\d{4,6}$/.test(String(b.pin))) throw new Erreur('PIN : 4 à 6 chiffres.');
    if (b.abonnement_fin === '' || b.abonnement_fin === null) maj.abonnement_fin = null;
    else if (/^\d{4}-\d{2}-\d{2}$/.test(b.abonnement_fin || '')) maj.abonnement_fin = b.abonnement_fin;
    const { data, error } = await sb.from('entreprises').update(maj).ilike('code', txt(b.code, 40)).select(CHAMPS_ADMIN);
    if (error) throw new Erreur(error.message);
    if (!data?.length) throw new Erreur('Code entreprise inconnu.');
    const { id, ...ent } = data[0];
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
    admin(b);
    const { data: e } = await sb.from('entreprises').select(CHAMPS_ADMIN).ilike('code', txt(b.code, 40)).single();
    if (!e) throw new Erreur('Code entreprise inconnu.');
    const type = b.type === 'installation' ? 'installation' : 'mensuel';
    const auj = aujourdhui();
    const base = e.abonnement_fin && e.abonnement_fin > auj ? e.abonnement_fin : auj;
    const maj = { abonnement_actif: true, abonnement_fin: ajouterJours(base, 30) };
    if (type === 'installation') { maj.installation_payee = true; maj.installation_payee_le = auj; }
    const { data, error } = await sb.from('entreprises').update(maj).eq('id', e.id).select(CHAMPS_ADMIN).single();
    if (error) throw new Erreur(error.message);
    // PIN : on ne garde que son empreinte, donc pour l'envoyer au client on peut le redéfinir ici
    const { data: p } = await sb.from('utilisateurs').select('id,nom').eq('entreprise_id', e.id).eq('role', 'patron').order('created_at').limit(1);
    if (b.pin !== undefined && b.pin !== '') {
      if (!/^\d{4,6}$/.test(String(b.pin))) throw new Erreur('PIN : 4 à 6 chiffres.');
      if (p?.[0]) await sb.from('utilisateurs').update({ pin_hash: hashPin(b.pin) }).eq('id', p[0].id);
    }
    // Facture correspondante → payée (elle devient le reçu)
    const { data: fs } = await sb.from('factures').select('id').eq('entreprise_id', e.id).eq('type', type).in('statut', ['en_attente', 'declaree']).order('created_at', { ascending: false }).limit(1);
    let facture_id = fs?.[0]?.id || null;
    if (facture_id) await sb.from('factures').update({ statut: 'payee', payee_le: new Date().toISOString() }).eq('id', facture_id);
    notifierN8n('paiement_recu', data, { type, montant: type === 'installation' ? data.frais_installation : data.montant_mensuel, fin: data.abonnement_fin });
    const { id, ...ent } = data;
    return { type, facture_id, entreprise: { ...avecEssai(ent), patron_nom: p?.[0]?.nom || '' } };
  },

  // Clients dont l'essai ou le mois se termine dans 2 jours ou moins, ou est terminé depuis 7 jours au plus
  async admin_rappels(sb, b) {
    admin(b);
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
  // ---------- Page /essai : inscription en libre-service avec tri automatique ----------
  // Commerçant qualifié → compte ouvert tout de suite (7 jours d'essai). Sinon → noté, pas de compte.
  async essai_inscrire(sb, b) {
    if (b.site) return { qualifie: false }; // piège à robots
    const t = (v, n = 80) => txt(v, n);
    const TYPES = { boutique: 'Boutique / alimentation', depot: 'Dépôt / grossiste', bar: 'Bar / restaurant / terrasse', cosmetique: 'Cosmétiques / pharmacie', habits: 'Habits / chaussures', autre: 'Autre commerce', aucun: 'Pas de commerce' };
    const d = { source: 'essai', entreprise: t(b.entreprise), responsable: t(b.responsable, 60), whatsapp: normTel(b.whatsapp),
      type: TYPES[b.type] ? b.type : '', articles: ['moins_20', '20_100', 'plus_100'].includes(b.articles) ? b.articles : '',
      prix: ['oui', 'essayer', 'non'].includes(b.prix) ? b.prix : '', ville: 'Lubumbashi' };
    if (!d.entreprise || !d.responsable || d.whatsapp.length < 11) throw new Erreur('Indiquez le nom de votre commerce, votre nom et votre numéro WhatsApp.');
    if (!d.type || !d.articles || !d.prix) throw new Erreur('Répondez aux 3 questions pour continuer.');
    d.type_libelle = TYPES[d.type];
    const qualifie = d.type !== 'aucun' && d.prix !== 'non';
    if (!qualifie) {
      await sb.from('inscriptions').insert({ donnees: { ...d, qualifie: false }, statut: 'refusee' });
      return { qualifie: false };
    }
    // Un seul essai par numéro
    const { data: deja } = await sb.from('entreprises').select('code').eq('whatsapp_patron', d.whatsapp).limit(1);
    if (deja?.length) throw new Erreur('Ce numéro a déjà un compte My automation. Écrivez-nous sur WhatsApp pour le retrouver.', 409);
    // Code de connexion : tiré du nom du commerce, unique
    const GEN = new Set(['BOUTIQUE', 'DEPOT', 'ETS', 'ETABLISSEMENT', 'ETABLISSEMENTS', 'ALIMENTATION', 'BAR', 'RESTAURANT', 'TERRASSE', 'CHEZ', 'LA', 'LE', 'LES', 'DE', 'DU', 'DES', 'MAISON', 'SARL', 'SNC', 'MAGASIN', 'SHOP', 'STORE']);
    const mots = d.entreprise.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toUpperCase().split(/[^A-Z0-9]+/).filter(Boolean);
    const base = ((mots.filter(m => !GEN.has(m)).join('') || mots.join('')) || 'BOUTIQUE').slice(0, 8);
    let code = base;
    for (let i = 0; i < 20; i++) {
      const { data: x } = await sb.from('entreprises').select('id').eq('code', code).maybeSingle();
      if (!x) break;
      code = base.slice(0, 6) + String(Math.floor(10 + Math.random() * 90));
    }
    const pin = String(Math.floor(1000 + Math.random() * 9000));
    const { data: e, error } = await sb.from('entreprises').insert({ code, nom: d.entreprise, devise: 'FC', modules: ['stock', 'arrivage'], whatsapp_patron: d.whatsapp, rapport: 'soir',
      couleur: '#2f55ff', couleur2: '#5c7bff', frais_installation: 0, montant_mensuel: 10, installation_payee: true, installation_payee_le: aujourdhui(),
      abonnement_actif: true, abonnement_fin: ajouterJours(aujourdhui(), ESSAI_JOURS) }).select(CHAMPS_ADMIN).single();
    if (error) throw new Erreur(error.code === '23505' ? 'Réessayez dans un instant.' : error.message);
    await sb.from('boutiques').insert({ nom: d.entreprise, entreprise_id: e.id });
    await sb.from('utilisateurs').insert({ entreprise_id: e.id, nom: d.responsable, role: 'patron', pin_hash: hashPin(pin) });
    await sb.from('inscriptions').insert({ donnees: { ...d, qualifie: true, code }, statut: 'validee', entreprise_id: e.id });
    const lien = 'https://nextjs-boilerplate-sepia-gamma-17.vercel.app';
    envoyerWhatsApp(d.whatsapp, `Bienvenue sur My automation, ${d.responsable}.\n\nVotre essai gratuit de 7 jours commence aujourd'hui.\n\nApplication : ${lien}\nCode de l'entreprise : ${code}\nVotre nom : ${d.responsable}\nCode PIN : ${pin}\n\nMike vous appelle pour installer vos articles.`).catch(() => {});
    notifierN8n('prospect_chaud', e, { responsable: d.responsable, type: d.type_libelle, articles: d.articles, prix: d.prix, essai_fin: e.abonnement_fin });
    return { qualifie: true, code, pin, nom: d.responsable, essai_fin: e.abonnement_fin };
  },

  // Inscriptions venues de la page /essai : prospects chauds à appeler, et refus
  async admin_essais(sb, b) {
    admin(b);
    const { data } = await sb.from('inscriptions').select('id,donnees,statut,entreprise_id,created_at').eq('donnees->>source', 'essai').order('created_at', { ascending: false }).limit(40);
    const ids = (data || []).map(x => x.entreprise_id).filter(Boolean);
    const { data: arts } = ids.length ? await sb.from('articles').select('entreprise_id').in('entreprise_id', ids) : { data: [] };
    const nb = {}; (arts || []).forEach(a => { nb[a.entreprise_id] = (nb[a.entreprise_id] || 0) + 1; });
    return { essais: (data || []).map(x => ({ id: x.id, date: x.created_at, qualifie: !!x.donnees.qualifie, code: x.donnees.code || null, entreprise: x.donnees.entreprise,
      responsable: x.donnees.responsable, whatsapp: x.donnees.whatsapp, type: x.donnees.type_libelle, articles: x.donnees.articles, prix: x.donnees.prix, articles_saisis: nb[x.entreprise_id] || 0 })) };
  },
  async admin_inscriptions(sb, b) {
    admin(b);
    const { data } = await sb.from('inscriptions').select('id,donnees,statut,created_at').eq('statut', 'nouvelle').order('created_at', { ascending: false }).limit(30);
    return { inscriptions: data || [] };
  },
  async admin_inscription_refuser(sb, b) {
    admin(b);
    await sb.from('inscriptions').update({ statut: 'refusee' }).eq('id', txt(b.id, 40));
    return {};
  },
  // Crée tout le client d'un coup à partir du formulaire : entreprise, boutiques, responsable, vendeurs, articles, stocks, clientes
  async admin_inscription_valider(sb, b) {
    admin(b);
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
    notifierN8n('nouveau_client', e, { modules: d.modules, boutiques: d.boutiques, essai_fin: e.abonnement_fin });
    const { id, ...ent } = e;
    return { entreprise: { ...avecEssai(ent), patron_nom: d.responsable }, vendeurs: vendeurs.map(v => ({ nom: v.nom, boutique: v.boutique, pin: v.pin })),
      resume: { boutiques: bqs.length, articles: d.articles.length, clientes: d.clientes.length } };
  },

  // ---------- Factures (page publique /payer/<id>) ----------
  async admin_facture_creer(sb, b) {
    admin(b);
    const { data: e } = await sb.from('entreprises').select(CHAMPS_ADMIN).ilike('code', txt(b.code, 40)).single();
    if (!e) throw new Erreur('Code entreprise inconnu.');
    const type = b.type === 'installation' ? 'installation' : 'mensuel';
    // Une facture non payée du même type existe déjà → on la réutilise
    const { data: ex } = await sb.from('factures').select('id').eq('entreprise_id', e.id).eq('type', type).in('statut', ['en_attente', 'declaree']).limit(1);
    if (ex?.length) return { facture_id: ex[0].id, existante: true };
    const auj = aujourdhui();
    const debut = e.abonnement_fin && e.abonnement_fin > auj ? e.abonnement_fin : auj;
    const fr = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
    const libelle = type === 'installation' ? `Installation de l'application ${e.nom} + 1er mois`
      : `Abonnement My automation du ${fr(debut)} au ${fr(ajouterJours(debut, 30))}`;
    const montant = type === 'installation' ? e.frais_installation : e.montant_mensuel;
    const { data: f, error } = await sb.from('factures').insert({ entreprise_id: e.id, type, libelle, montant }).select('id').single();
    if (error) throw new Erreur(error.message);
    return { facture_id: f.id };
  },
  async admin_factures(sb, b) {
    admin(b);
    const { data } = await sb.from('factures').select('id,numero,type,libelle,montant,statut,operateur,transaction,telephone,declaree_le,created_at,entreprises(code,nom)')
      .in('statut', ['declaree', 'en_attente']).order('created_at', { ascending: false }).limit(50);
    return { factures: (data || []).map(f => ({ ...f, numero: numFacture(f), code: f.entreprises?.code, nom: f.entreprises?.nom })) };
  },
  async admin_parametres_lire(sb, b) { admin(b); return { paiement: await lireParametres(sb) }; },
  async admin_parametres_ecrire(sb, b) {
    admin(b);
    const v = { nom: txt(b.nom, 80), whatsapp: normTel(b.whatsapp) || '' };
    for (const o of OPERATEURS) v[o] = txt(b[o], 20);
    // Liens Fondeka (un par montant, car le montant est fixé dans le lien)
    for (const k of ['fondeka_install_10', 'fondeka_install_15', 'fondeka_install_20', 'fondeka_mensuel']) {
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
    const { data: f } = await sb.from('factures').select('id,numero,type,libelle,montant,statut,operateur,payee_le,declaree_le,created_at,entreprise_id').eq('id', id).maybeSingle();
    if (!f || f.statut === 'annulee') throw new Erreur('Facture introuvable.', 404);
    const { data: e } = await sb.from('entreprises').select('code,nom,lien_paiement_installation,lien_paiement_mensuel').eq('id', f.entreprise_id).single();
    const p = await lireParametres(sb);
    const moyens = OPERATEURS.filter(o => p[o]).map(o => ({ id: o, numero: p[o] }));
    // Lien du client en priorité, sinon le lien Fondeka général qui correspond au montant
    const montant = Math.round(Number(f.montant));
    const general = f.type === 'installation' ? p[`fondeka_install_${montant}`] : (montant === 10 ? p.fondeka_mensuel : null);
    const carte = (f.type === 'installation' ? e?.lien_paiement_installation : e?.lien_paiement_mensuel) || general;
    const { entreprise_id, ...ff } = f;
    return { facture: { ...ff, numero: numFacture(f), reference: `${e?.code}-${f.numero}` }, client: e?.nom, beneficiaire: p.nom || 'My automation', moyens, carte: carte || null };
  },
  async facture_declarer(sb, b) {
    const id = txt(b.id, 40);
    if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Erreur('Facture introuvable.', 404);
    if (!OPERATEURS.concat('carte').includes(b.operateur)) throw new Erreur('Choisissez comment vous avez payé.');
    const { data: f } = await sb.from('factures').select('id,numero,montant,type,statut,entreprise_id').eq('id', id).maybeSingle();
    if (!f) throw new Erreur('Facture introuvable.', 404);
    if (f.statut === 'payee') return { statut: 'payee' };
    if (f.statut !== 'en_attente' && f.statut !== 'declaree') throw new Erreur('Facture introuvable.', 404);
    await sb.from('factures').update({ statut: 'declaree', operateur: b.operateur, transaction: txt(b.transaction, 60) || null,
      telephone: normTel(b.telephone) || null, declaree_le: new Date().toISOString() }).eq('id', id);
    const { data: e } = await sb.from('entreprises').select('code,nom,whatsapp_patron').eq('id', f.entreprise_id).single();
    notifierN8n('paiement_declare', e, { facture: `MA-${f.numero}`, type: f.type, montant: f.montant, operateur: b.operateur, transaction: txt(b.transaction, 60) });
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
    return NextResponse.json({ ok: false, erreur: status === 500 ? 'Erreur du serveur, réessayez.' : err.message, ...(err.couleurs ? { couleurs: err.couleurs } : {}) }, { status });
  }
}
