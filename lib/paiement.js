// ---------- Paiement d'une facture : un seul calcul, utilisé par l'admin, Fondeka et les rappels ----------
import { Erreur, suivi, notifierN8n, aujourdhuiLocal, ajouterJoursDate, prixMensuel, prixOption } from './server';
import { lireTransaction, fondekaEnvironnement, STATUTS, TERMINAUX } from './fondeka';

export const APP_URL = () => String(process.env.APP_URL || 'https://app.myautomation.com.de').replace(/\/+$/, '');
export const lienFacture = id => `${APP_URL()}/payer/${id}`;

// Facture d'installation ou du mois : une facture non payée du même type est réutilisée
export async function creerFacture(sb, e, type) {
  const { data: ex } = await sb.from('factures').select('id').eq('entreprise_id', e.id).eq('type', type).in('statut', ['en_attente', 'declaree']).limit(1);
  if (ex?.length) return { facture_id: ex[0].id, existante: true };
  const auj = aujourdhuiLocal();
  const debut = e.abonnement_fin && e.abonnement_fin > auj ? e.abonnement_fin : auj;
  const fr = d => new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' });
  const libelle = type === 'installation' ? `Installation de l'application ${e.nom} + 1er mois`
    : `Abonnement My automation du ${fr(debut)} au ${fr(ajouterJoursDate(debut, 30))}${prixOption(e) ? ' + compte rendu WhatsApp' : ''}`;
  const montant = type === 'installation' ? e.frais_installation : prixMensuel(e);
  const { data: f, error } = await sb.from('factures').insert({ entreprise_id: e.id, type, libelle, montant }).select('id').single();
  if (error) throw new Erreur(error.message);
  return { facture_id: f.id };
}

// L'option WhatsApp change le prix : la facture du mois pas encore payée suit (une facture déjà déclarée payée ne bouge pas)
export async function ajusterFactureMois(sb, e) {
  const { error } = await sb.from('factures').update({ montant: prixMensuel(e) }).eq('entreprise_id', e.id).eq('type', 'mensuel').eq('statut', 'en_attente');
  if (error) console.warn('facture du mois :', error.message);
}

// Paiement reçu : installation (active l'app + 30 jours) ou mois suivant (+30 jours), facture payée, suivi des essais, n8n.
// e doit contenir id, abonnement_fin, frais_installation, montant_mensuel (+ code, nom, whatsapp_patron pour n8n).
export async function appliquerPaiement(sb, e, { type, factureId = null, chercherFacture = true, factureMaj = {}, champs = '*', source = 'admin', details = {} }) {
  const auj = aujourdhuiLocal();
  const base = e.abonnement_fin && e.abonnement_fin > auj ? e.abonnement_fin : auj;
  const maj = { abonnement_actif: true, abonnement_fin: ajouterJoursDate(base, 30) };
  if (type === 'installation') { maj.installation_payee = true; maj.installation_payee_le = auj; }
  const { data, error } = await sb.from('entreprises').update(maj).eq('id', e.id).select(champs).single();
  if (error) throw new Erreur(error.message);
  let facture_id = factureId;
  if (!facture_id && chercherFacture) {
    const { data: fs } = await sb.from('factures').select('id').eq('entreprise_id', e.id).eq('type', type).in('statut', ['en_attente', 'declaree']).order('created_at', { ascending: false }).limit(1);
    facture_id = fs?.[0]?.id || null;
  }
  // La facture devient le reçu
  if (facture_id) await sb.from('factures').update({ statut: 'payee', payee_le: new Date().toISOString(), ...factureMaj }).eq('id', facture_id);
  // Suivi : l'essai passe « converti » et une période « payant » s'ouvre (ou « réactivation » après une longue coupure)
  await suivi(sb, 'cs_paiement', { p_entreprise: e.id, p_facture: facture_id, p_fin: data.abonnement_fin });
  notifierN8n('paiement_recu', data, { type, montant: type === 'installation' ? data.frais_installation : prixMensuel(data), fin: data.abonnement_fin, source, ...details });
  return { entreprise: data, facture_id };
}

// ---------- Paiement Fondeka : relire le statut chez Fondeka, puis appliquer une seule fois ----------
const CHAMPS_P = 'id,facture_id,entreprise_id,reference,reference_commande,methode,telephone,montant,frais,total,statut,message_echec,applique,created_at,maj_le';

// Relit le paiement chez Fondeka et l'enregistre. Ne fait jamais confiance au navigateur du client.
export async function actualiserFondeka(sb, p) {
  if (!p.reference || TERMINAUX.includes(p.statut) || p.statut === 'anomalie') return p;
  const tx = await lireTransaction(p.reference);
  const statut = STATUTS[tx?.status] || p.statut;
  const maj = { statut, maj_le: new Date().toISOString() };
  if (tx?.fee !== undefined && tx?.fee !== null) maj.frais = tx.fee;
  if (tx?.grossAmount !== undefined && tx?.grossAmount !== null) maj.total = tx.grossAmount;
  if (statut === 'echoue') { maj.code_echec = tx.failureCode || null; maj.message_echec = String(tx.failureMessage || '').slice(0, 300) || null; maj.termine_le = maj.maj_le; }
  if (statut === 'reussi') {
    // Contrôles avant d'encaisser : bon environnement, bonne devise, bonne facture, au moins le montant demandé
    const bon = tx.environment === fondekaEnvironnement() && String(tx.currency || '').toUpperCase() === 'USD'
      && (!tx.orderReference || tx.orderReference === p.reference_commande)
      && Number(tx.amount) + 0.005 >= Number(p.montant);
    maj.termine_le = maj.maj_le;
    if (!bon) {
      maj.statut = 'anomalie';
      maj.message_echec = `Contrôle refusé : ${tx.environment} ${tx.currency} ${tx.amount} (attendu ${fondekaEnvironnement()} USD ${p.montant})`.slice(0, 300);
    }
  }
  const { data, error } = await sb.from('paiements_fondeka').update(maj).eq('id', p.id).select(CHAMPS_P).single();
  if (error) throw new Error(error.message);
  if (data.statut === 'anomalie') notifierN8n('paiement_anomalie', null, { paiement: data.id, reference: data.reference, message: data.message_echec });
  return data;
}

// Prolonge l'abonnement pour un paiement Fondeka réussi. Le verrou « applique » garantit une seule application,
// même si le message de Fondeka, la page du client et le contrôle du soir arrivent en même temps.
export async function appliquerFondeka(sb, p) {
  if (p.statut !== 'reussi' || p.applique) return { applique: false };
  const { data: pris } = await sb.from('paiements_fondeka').update({ applique: true, applique_le: new Date().toISOString() })
    .eq('id', p.id).eq('applique', false).eq('statut', 'reussi').select('id');
  if (!pris?.length) return { applique: false };
  try {
    const { data: f } = await sb.from('factures').select('id,type,statut,entreprise_id').eq('id', p.facture_id).maybeSingle();
    const { data: e } = await sb.from('entreprises').select('*').eq('id', p.entreprise_id).single();
    if (!f || f.statut === 'payee' || f.statut === 'annulee') {
      // Facture déjà réglée autrement (ou annulée) : on n'ajoute pas 30 jours de plus, Mike est prévenu
      notifierN8n('paiement_en_double', e, { reference: p.reference, total: p.total, facture: p.facture_id });
      return { applique: false, deja_payee: true };
    }
    const r = await appliquerPaiement(sb, e, { type: f.type, factureId: f.id, source: 'fondeka',
      factureMaj: { operateur: 'fondeka_' + p.methode, transaction: p.reference, telephone: (p.telephone || '').replace(/^\+/, '') || null, declaree_le: p.created_at },
      details: { operateur: p.methode, reference: p.reference, frais: p.frais, total: p.total } });
    return { applique: true, fin: r.entreprise.abonnement_fin };
  } catch (err) {
    await sb.from('paiements_fondeka').update({ applique: false, applique_le: null }).eq('id', p.id);
    throw err;
  }
}

export async function suivreFondeka(sb, p) {
  const a = await actualiserFondeka(sb, p);
  const r = await appliquerFondeka(sb, a);
  return { paiement: a, ...r };
}

export async function lirePaiementFondeka(sb, filtre) {
  let q = sb.from('paiements_fondeka').select(CHAMPS_P);
  for (const [k, v] of Object.entries(filtre)) q = q.eq(k, v);
  const { data } = await q.maybeSingle();
  return data;
}
