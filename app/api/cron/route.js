import { NextResponse } from 'next/server';
import { db, construireRapport, texteRapport, envoyerWhatsApp, notifierN8n, abonnementValide } from '../../../lib/server';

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
    const paiement = { montant: e.montant_mensuel ?? 10, devise: '$', lien_paiement: e.lien_paiement_mensuel || null };
    if (!abonnementValide(e)) { await notifierN8n('abonnement_expire', e, { fin: e.abonnement_fin, ...paiement }); continue; }
    if (e.abonnement_fin) {
      const jours = Math.round((new Date(e.abonnement_fin) - new Date(auj)) / 864e5);
      // Rappels à J-5, J-2 et le dernier jour (pas tous les soirs)
      const essai = Number(e.frais_installation) === 0 && e.installation_payee_le && Math.round((new Date(e.abonnement_fin) - new Date(e.installation_payee_le)) / 864e5) <= 7;
      if ((essai ? [2, 0] : [5, 2, 0]).includes(jours)) {
        await notifierN8n('abonnement_bientot', e, { fin: e.abonnement_fin, jours_restants: jours, essai, ...paiement });
        const quand = jours === 0 ? "se termine aujourd'hui" : `se termine dans ${jours} jours`;
        const t = `Bonjour,\n\nVotre ${essai ? 'essai gratuit' : 'abonnement'} My automation ${quand}.\n\nPour garder votre application active : ${paiement.montant} $ par mois.${paiement.lien_paiement ? `\nPayer ici : ${paiement.lien_paiement}` : ''}\n\nVos données restent en sécurité.\n\nMike, My automation · 083 17 10 181`;
        await envoyerWhatsApp(e.whatsapp_patron, t, { entreprise_id: e.id, sujet: essai ? `rappel_essai_j${jours}` : `rappel_abonnement_j${jours}` });
      }
    }
    if (!e.whatsapp_patron || !(e.modules || []).includes('stock')) continue;
    const periodes = [];
    if (e.rapport === 'soir' || e.rapport === 'les_deux') periodes.push('jour');
    if ((e.rapport === 'semaine' || e.rapport === 'les_deux') && samedi) periodes.push('semaine');
    for (const p of periodes) {
      const r = await construireRapport(sb, e, p);
      await notifierN8n('rapport', e, { periode: p, rapport: r, texte: texteRapport(e, r) });
      const res = await envoyerWhatsApp(e.whatsapp_patron, texteRapport(e, r), { entreprise_id: e.id, sujet: `rapport_${p}` });
      if (res.ok) envoyes++;
    }
  }
  return NextResponse.json({ ok: true, envoyes });
}
