import { entreprise, t, bilan, nonRegression } from './tests.mjs';
console.log('\n▶ Nouveau code + ANCIENNE base (avant la migration)');
const A = await entreprise('OLD' + Date.now().toString().slice(-4), 'Ancienne base');
const s = await A.v('mouvement', { type: 'vente', boutique_id: A.bq, article_id: A.a1, quantite: 1 }); t('vente', s.ok); t('panier', (await A.v('panier', { type: 'vente', boutique_id: A.bq, lignes: [{ article_id: A.a2, quantite: 1 }] })).ok); t('articles', (await A.p('articles')).articles.length === 2); t('historique', (await A.p('historique')).mouvements.length > 0); t('annulation', (await A.p('vente_annuler', { id: (await A.p('historique')).mouvements.find(m => m.type === 'vente').id })).ok);
const e = await A.v('supervision_etat'); t('contrôle de supervision vu comme désactivé', e.ok && !e.active && !e.verrouillee);
t('équipe affichée', (await A.p('equipe')).equipe.length === 2);
const r = await A.p('article_renouvellement', { article_id: A.a1, boutique_id: A.bq, actif: true, cible: 10 });
t('réglage du renouvellement : message clair (migration nécessaire)', !r.ok && /Mise à jour de la base/.test(r.erreur), r.erreur);
process.exit(bilan() ? 1 : 0);
