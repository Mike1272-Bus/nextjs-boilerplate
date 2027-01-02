import { NextResponse } from 'next/server';
import { db, construireRapport, texteRapport, envoyerWhatsApp, notifierN8n, abonnementValide, prixMensuel, modeleRapport, parametresRapport } from '../../../lib/server';
import { creerFacture, lienFacture, suivreFondeka } from '../../../lib/paiement';
import { fondekaActif } from '../../../lib/fondeka';
import { envoyerAlerte } from '../../../lib/alerte';
import { pushActif } from '../../../lib/push';

export const dynamic = 'force-dynamic';

// Appelé chaque jour à 20h (heure de Lubumbashi) par Vercel Cron
export async function GET(req) {
  if (process.env.CRON_SECRET && req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const sb = db();
  const samedi = new Date(Date.now() + 2 * 3600e3).getUTCDay() === 6;
  const { data: entreprises } = await sb.from('entreprises').select('*');
  const auj = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  let envoyes = 0;
  for (const e of entreprises || []) {
    // Suivi de l'abonnement envoyé chaque soir à n8n (relances de paiement)
    // Installation pas encore payée : Mike gère lui-même, pas de relance automatique
    if (e.installation_payee === false) continue;
    const paiement = { montant: prixMensuel(e), devise: '$', lien_paiement: e.lien_paiement_mensuel || null };
    if (!abonnementValide(e)) { await notifierN8n('abonnement_expire', e, { fin: e.abonnement_fin, ...paiement }); continue; }
    if (e.abonnement_fin) {
      const jours = Math.round((new Date(e.abonnement_fin) - new Date(auj)) / 864e5);
      // Rappels à J-5, J-2 et le dernier jour (pas tous les soirs)
      const essai = Number(e.frais_installation) === 0 && e.installation_payee_le && Math.round((new Date(e.abonnement_fin) - new Date(e.installation_payee_le)) / 864e5) <= 7;
      if ((essai ? [2, 0] : [5, 2, 0]).includes(jours)) {
        // Facture du mois préparée automatiquement : le client paie depuis ce lien (Fondeka ou autre moyen)
        try { paiement.lien_paiement = lienFacture((await creerFacture(sb, e, 'mensuel')).facture_id); }
        catch (err) { console.warn('facture du rappel :', err?.message || err); }
        await notifierN8n('abonnement_bientot', e, { fin: e.abonnement_fin, jours_restants: jours, essai, ...paiement });
        const quand = jours === 0 ? "se termine aujourd'hui" : `se termine dans ${jours} jours`;
        const t = `Bonjour,\n\nVotre ${essai ? 'essai gratuit' : 'abonnement'} My automation ${quand}.\n\nPour garder votre application active : ${paiement.montant} $ par mois.${paiement.lien_paiement ? `\nPayer ici : ${paiement.lien_paiement}` : ''}\n\nVos données restent en sécurité.\n\nMike, My automation · 083 17 10 181`;
        await envoyerWhatsApp(e.whatsapp_patron, t, { entreprise_id: e.id, sujet: essai ? `rappel_essai_j${jours}` : `rappel_abonnement_j${jours}` });
      }
    }
    // Compte rendu sur WhatsApp seulement avec l'option payante ; sinon, alerte sur le téléphone (app des stores) si possible
    const viaWhatsapp = !!(e.option_whatsapp && e.whatsapp_patron);
    if (!(e.modules || []).includes('stock') || (!viaWhatsapp && !pushActif())) continue;
    const periodes = [];
    if (e.rapport === 'soir' || e.rapport === 'les_deux') periodes.push('jour');
    if ((e.rapport === 'semaine' || e.rapport === 'les_deux') && samedi) periodes.push('semaine');
    for (const p of periodes) {
      const r = await construireRapport(sb, e, p);
      await notifierN8n('rapport', e, { periode: p, rapport: r, texte: texteRapport(e, r) });
      const modele = viaWhatsapp && modeleRapport() ? { nom: modeleRapport(), langue: 'fr', parametres: parametresRapport(e, r) } : null;
      const res = await envoyerWhatsApp(viaWhatsapp ? e.whatsapp_patron : null, texteRapport(e, r), { entreprise_id: e.id, sujet: `rapport_${p}`, pushSeul: !viaWhatsapp }, modele);
      if (res.ok) envoyes++;
    }
  }
  const fondeka = await rattraperFondeka(sb);
  // Alerte email à Mike : clients dont le dernier jour est demain (un seul récapitulatif, rien au client)
  let alerte = null;
  try { alerte = await envoyerAlerte(sb); } catch (err) { console.error('alerte email :', err?.message || err); alerte = { envoye: false, raison: 'erreur' }; }
  return NextResponse.json({ ok: true, envoyes, fondeka, alerte });
}

// Paiements Fondeka restés ouverts (message de Fondeka perdu, page du client fermée…) : relus une fois par soir
async function rattraperFondeka(sb) {
  if (!fondekaActif()) return null;
  const depuis = new Date(Date.now() - 7 * 864e5).toISOString(), avant = new Date(Date.now() - 5 * 60e3).toISOString();
  const { data } = await sb.from('paiements_fondeka')
    .select('id,facture_id,entreprise_id,reference,reference_commande,methode,telephone,montant,frais,total,statut,applique,created_at,maj_le')
    .gte('created_at', depuis).lte('created_at', avant)
    .or('statut.in.(cree,accepte,en_cours),and(statut.eq.reussi,applique.eq.false)').limit(50);
  let relus = 0, appliques = 0, sans_reponse = 0;
  for (const p of data || []) {
    try {
      if (!p.reference) {
        // Demande restée sans réponse de Fondeka : on ne la renvoie pas des heures plus tard (le client recevrait une demande surprise)
        if (Date.now() - new Date(p.created_at).getTime() > 30 * 60e3) {
          await sb.from('paiements_fondeka').update({ statut: 'erreur', code_echec: 'SANS_REPONSE', message_echec: 'Pas de réponse de Fondeka.',
            maj_le: new Date().toISOString(), termine_le: new Date().toISOString() }).eq('id', p.id).is('reference', null);
          sans_reponse++;
        }
        continue;
      }
      const r = await suivreFondeka(sb, p);
      relus++; if (r.applique) appliques++;
    } catch (err) { console.warn('rattrapage Fondeka :', p.id, err?.http, err?.code || err?.message); }
  }
  return { relus, appliques, sans_reponse };
}
