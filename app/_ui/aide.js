'use client';
import { useEffect, useMemo, useState } from 'react';
import { api, Bar } from './base';
import { Icone } from './icones';
import { useBureau } from './bureau';

const WA = 'https://wa.me/243831710181?text=';
const FAQ = [
  ['Un vendeur a oublié son code PIN, que faire ?', 'Le responsable ouvre Paramètres, puis Équipe, touche le vendeur et lui donne un nouveau code PIN. L\'ancien ne marche plus.'],
  ['Comment annuler une vente ?', 'Ouvrez Historique et touchez la vente. Le responsable peut l\'annuler pendant 7 jours : le stock revient tout seul et la vente reste visible, barrée.'],
  ['Comment corriger le stock d\'un article ?', 'Dans Articles et stock, changez la quantité avec − et + sur la ligne de l\'article, puis touchez Enregistrer.'],
  ['Comment ajouter la marchandise reçue ?', 'Ouvrez Réception, touchez les articles reçus, réglez la quantité de chacun, puis « Ajouter au stock ».'],
  ['Comment ajouter une deuxième boutique ?', 'Le responsable ouvre Paramètres, puis Boutiques, et ajoute la boutique. Chaque boutique a son propre stock.'],
  ['Comment payer mon abonnement ?', 'My automation vous envoie un lien de paiement sur WhatsApp avant la fin de votre abonnement. Vous payez par Mobile Money ou par carte.'],
  ['Pourquoi je ne reçois pas le compte rendu ?', 'Le compte rendu arrive sur WhatsApp quand l\'option est activée (1 $ de plus par mois) : Paramètres, puis Compte rendu WhatsApp. Sans l\'option, ouvrez Rapport et touchez « Envoyer sur WhatsApp ».'],
];
const ASTUCES = [
  'Mettez une photo à vos articles les plus vendus : vos vendeurs les trouvent plus vite à la caisse.',
  'Réglez le seuil d\'alerte de chaque article : Hermes vous dit quoi commander avant la rupture.',
  'Sur ordinateur, la touche V ouvre une nouvelle vente depuis n\'importe quel écran.',
  'Avec l\'option WhatsApp, le compte rendu du soir arrive sur votre téléphone : vous savez ce qui s\'est vendu sans passer à la boutique.',
];

function Etape({ fait, texte, action }) {
  return <div className={'etape' + (fait ? ' fait' : '')}><span className={'rond-e' + (fait ? ' ok' : '')}>{fait && <Icone n="ok" t={15} epais={2.6} />}</span><span className="tx">{texte}</span>{!fait && action}</div>;
}

export function Aide({ me, retour, ouvrir }) {
  const bureau = useBureau();
  const p = me.user.role === 'patron', md = me.entreprise.modules || [];
  const [q, setQ] = useState(''); const [ouv, setOuv] = useState(null);
  const [nbArt, setNbArt] = useState(null); const [vente, setVente] = useState(null); const [nbEq, setNbEq] = useState(null);
  useEffect(() => {
    if (!md.includes('stock')) return;
    api('articles').then(j => setNbArt((j.articles || []).length)).catch(() => {});
    api('historique').then(j => setVente((j.mouvements || []).some(x => x.type === 'vente'))).catch(() => {});
    if (p) api('equipe').then(j => setNbEq((j.equipe || []).length)).catch(() => {});
  }, []);
  const etapes = [
    [true, 'Créer votre compte'],
    [nbArt >= 5, 'Ajouter 5 articles avec leur quantité', 'stock'],
    [!!vente, 'Faire votre première vente', 'vente'],
    ...(p ? [[nbEq > 1, 'Ajouter un vendeur avec son code PIN', 'parametres'], [!!me.entreprise.option_whatsapp, 'Recevoir le compte rendu sur WhatsApp', 'parametres']] : []),
  ];
  const faites = etapes.filter(e => e[0]).length;
  const faq = useMemo(() => FAQ.filter(([qq, r]) => !q || (qq + ' ' + r).toLowerCase().includes(q.toLowerCase())), [q]);
  const astuce = ASTUCES[new Date().getDate() % ASTUCES.length];
  const msg = t => WA + encodeURIComponent(`${t} (${me.entreprise.nom})`);
  return (<>
    <Bar titre="Aide" retour={retour} />
    <div className="page aide">
      <p className="sous-titre-page">{me.user.nom}, on est là pour vous aider</p>
      <label className="cherche-aide"><Icone n="recherche" t={20} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Posez votre question : « corriger le stock », « PIN oublié »…" /></label>
      <div className="aide-grille">
        <div className="aide-g">
          {md.includes('stock') && <section className="card"><h2 className="h-ligne">Bien démarrer<span className="compte">{faites} sur {etapes.length}</span></h2>
            <span className="jauge-d"><i style={{ width: `${faites / etapes.length * 100}%` }} /></span>
            {etapes.map(([f, t, cible], i) => <Etape key={i} fait={f} texte={t} action={cible && <button className="lien" onClick={() => ouvrir(cible)}>Commencer</button>} />)}
          </section>}
          <section className="card"><h2 className="h-ligne">Questions fréquentes</h2>
            {faq.length ? faq.map(([qq, r]) => <div key={qq} className="faq"><button className="faq-q" aria-expanded={ouv === qq} onClick={() => setOuv(ouv === qq ? null : qq)}>{qq}<Icone n="chevron" t={18} className={ouv === qq ? 'tourne' : ''} /></button>{ouv === qq && <p className="faq-r">{r}</p>}</div>)
              : <p className="muted">Pas de réponse toute prête. Écrivez-nous sur WhatsApp, on vous répond.</p>}
          </section>
        </div>
        <div className="aide-d">
          <section className="card parler"><h2>Parler à quelqu'un</h2><p>On vous répond sur WhatsApp, et on peut régler Hermes avec vous en appel vidéo.</p>
            <a className="btn" href={msg('Bonjour, j\'ai une question sur Hermes')} target="_blank" rel="noreferrer"><Icone n="whatsapp" t={19} />Écrire sur WhatsApp</a>
            <a className="btn-verre" href={msg('Bonjour, je voudrais une formation Hermes en appel vidéo')} target="_blank" rel="noreferrer"><Icone n="video" t={18} />Réserver une formation en ligne</a>
            <a className="btn-verre" href={msg('Bonjour, je veux signaler un problème sur Hermes')} target="_blank" rel="noreferrer"><Icone n="question" t={18} />Signaler un problème</a>
          </section>
          <section className="card"><h2>Nouveautés</h2>
            <div className="nouv"><span>28 déc.</span>Hermes sur ordinateur, avec la touche V pour vendre</div>
            <div className="nouv"><span>28 déc.</span>Créer son compte seul, avec 7 jours d'essai</div>
          </section>
          {bureau && md.includes('stock') && <section className="card"><h2>Raccourci clavier</h2><div className="touche"><span>Nouvelle vente</span><kbd>V</kbd></div></section>}
          <section className="card astuce"><h2><span className="ic3 ok"><Icone n="astuce" t={18} epais={2} /></span>Astuce du jour</h2><p>{astuce}</p></section>
        </div>
      </div>
    </div>
  </>);
}
