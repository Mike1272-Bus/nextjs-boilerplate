'use client';
// Page de démonstration pour les aperçus (branche de test uniquement, jamais en ligne) : données fictives
import { useEffect, useState } from 'react';
import App from '../page';

const jours = [...Array(7)].map((_, i) => { const d = new Date(Date.now() - (6 - i) * 864e5); return d.toISOString().slice(0, 10); });
const DATA = {
  me: { user: { id: 1, nom: 'Patrick', role: 'patron', boutique_id: null, photo: null }, entreprise: { nom: 'Boutique test KAP05', modules: ['stock', 'arrivage'], devise: 'FC', abonnement_fin: null, essai: false, debut_journee: 0 }, boutiques: [{ id: 1, nom: 'Boutique 1' }], whatsapp: true },
  tableau: { aujourdhui: { total: 45000, nb: 12, date: jours[6] }, hier: { total: 38000 }, semaine: 97000, stock_bas: 0, top: { nom: 'Robe wax', quantite: 5 }, serie: jours.map((d, i) => ({ date: d, total: [0, 0, 0, 8000, 0, 44000, 45000][i] })) },
  articles: { articles: [
    { id: 1, nom: 'Robe wax', categorie: 'Robes', stock: { 1: 7 }, prix_vente: 25000, unite: 'pièce', seuil_alerte: 3 },
    { id: 2, nom: 'Sandales', categorie: 'Chaussures', stock: { 1: 9 }, prix_vente: 18000, unite: 'paire', seuil_alerte: 3 },
    { id: 3, nom: 'Sac à main', categorie: 'Sacs', stock: { 1: 4 }, prix_vente: 30000, unite: 'pièce', seuil_alerte: 2 },
    { id: 4, nom: 'Chemise', categorie: 'Chemises', stock: { 1: 6 }, prix_vente: 15000, unite: 'pièce', seuil_alerte: 2 }] },
  clients: { clients: [{ id: 1, nom: 'Aline', preferences: ['Robes'] }, { id: 2, nom: 'Grâce', preferences: ['Sacs'] }] },
  supervision_etat: { active: false, maintenant: new Date().toISOString() },
};
if (typeof window !== 'undefined' && !window.__demo) {
  window.__demo = true;
  const vrai = window.fetch.bind(window);
  window.fetch = async (url, opts) => {
    if (typeof url === 'string' && url.startsWith('/api/')) {
      const a = url.slice(5); const b = JSON.parse(opts?.body || '{}');
      let j = DATA[a] || {};
      if (a === 'annonce') j = { nb: 12, apercu: [{ texte: `Bonjour Aline,\n\n${b.message || 'Nouvelles robes wax arrivées ce matin, tailles S à XL.'}\n\nBoutique test KAP05` }] };
      return new Response(JSON.stringify({ ok: true, ...j }), { status: 200, headers: { 'Content-Type': 'application/json' } });
    }
    return vrai(url, opts);
  };
}
export default function Demo() {
  const [pret, setPret] = useState(false);
  useEffect(() => { const q = new URLSearchParams(location.search); const h = document.documentElement;
    if (q.get('arr')) h.classList.add('v-' + q.get('arr')); if (q.get('nouveau')) h.classList.add('v-arr2'); if (q.get('ico')) h.dataset.ico = q.get('ico'); setPret(true); }, []);
  return pret ? <App /> : null;
}
