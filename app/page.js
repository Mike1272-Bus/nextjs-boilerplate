'use client';
import { useEffect, useState, useCallback, useRef } from 'react';
import AbonnementTermine from './_ui/abonnement';
import { api, money, RAYONS, appliquerCouleurs, Bar, useArticles, ChoixBoutique, boutiqueDefaut } from './_ui/base';
import { Login, Accueil, Raccourci, raccourcis } from './_ui/e1';
import { Mouvement } from './_ui/mouvement';
import { Stock } from './_ui/stock';
import { Icone } from './_ui/icones';
import { Pause } from './_ui/illus';
import { Feuille, m } from './_ui/anim';
import { Rapport, Historique } from './_ui/suivi';
import { Clients, Arrivage, Parametres } from './_ui/e3';
import { Animations, Ecran, Notification } from './_ui/anim';
import { useSupervision, ControleSupervision } from './_ui/supervision';
import { LogoBoutique } from './_ui/profil';
import { Aide } from './_ui/aide';
import { useBureau } from './_ui/bureau';
import { garderMe, meGarde, oublierCopies, useVentesAttente, garderArticles } from './_ui/horsligne';
import { VerrouEmpreinte } from './_ui/verrou';
import { oublierNotifications, useIOSNatif } from './_ui/natif';
export default function App() {
  const [me, setMe] = useState(null);
  const [etat, setEtat] = useState('chargement');
  const ios = useIOSNatif(); // App Store : pas de paiement dans l'app (règle Apple)
  const [aPayer, setAPayer] = useState(null); // abonnement terminé : facture à payer pour rentrer
  const [vue, setVue] = useState('accueil');
  const [toast, setToast] = useState(null);
  const [plus, setPlus] = useState(false);
  const minuterie = useRef(null);
  const { sup, recharger: rechargerSup } = useSupervision(etat === 'ok' ? me : null);
  const [ctrl, setCtrl] = useState(false);
  useEffect(() => { const f = () => setCtrl(true); window.addEventListener('caisse-verrouillee', f); return () => window.removeEventListener('caisse-verrouillee', f); }, []);
  // Sur l'écran de vente, la fenêtre de contrôle s'ouvre toute seule à la fin du cycle
  useEffect(() => { if (sup?.verrouillee && vue === 'vente') setCtrl(true); }, [sup?.verrouillee, vue]);
  const notif = useCallback((msg, err) => {
    clearTimeout(minuterie.current); setToast({ msg, err, id: Date.now() });
    minuterie.current = setTimeout(() => setToast(null), err ? 4200 : 3000);
  }, []);
  // Bouton « retour » d'Android : revient à l'accueil au lieu de quitter l'app
  const ouvrir = useCallback(v => { setVue(v); try { history.pushState({ vue: v }, ''); } catch {} }, []);
  useEffect(() => { const f = () => setVue('accueil'); window.addEventListener('popstate', f); return () => window.removeEventListener('popstate', f); }, []);
  const retour = useCallback(() => { if (history.state?.vue) history.back(); else setVue('accueil'); }, []);

  // Ordinateur : touche V = nouvelle vente (sauf quand on écrit dans un champ)
  useEffect(() => {
    if (etat !== 'ok' || !(me?.entreprise?.modules || []).includes('stock')) return;
    const f = e => {
      if (e.key !== 'v' && e.key !== 'V') return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const t = e.target, tag = (t?.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || t?.isContentEditable || document.querySelector('[role="dialog"]')) return;
      if (vue !== 'vente') { e.preventDefault(); ouvrir('vente'); }
    };
    window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f);
  }, [etat, me, vue, ouvrir]);

  const charger = useCallback(async () => {
    appliquerCouleurs(null);
    try {
      const j = await api('me'); appliquerCouleurs(j.entreprise); garderMe(j); setMe(j); setEtat('ok');
      // Garde aussi la liste des articles, pour pouvoir vendre si le réseau coupe plus tard
      if ((j.entreprise.modules || []).includes('stock')) api('articles').then(a => garderArticles(j.user.id, a.articles)).catch(() => {});
    }
    catch (e) {
      // Pas de réseau : on ouvre l'app avec le dernier profil gardé dans le téléphone
      const g = e.reseau ? meGarde() : null;
      if (g?.user) { appliquerCouleurs(g.entreprise); setMe(g); setEtat('ok'); return; }
      if (e.couleurs) appliquerCouleurs(e.couleurs);
      setAPayer(e.status === 402 && e.facture ? { id: e.facture, montant: e.montant, nom: e.nom, fin: e.fin } : null);
      setEtat(e.status === 503 ? 'nodb' : e.status === 402 ? 'suspendu' : 'login');
    }
  }, []);
  useEffect(() => { charger(); }, [charger]);
  useEffect(() => { const f = () => charger(); window.addEventListener('online', f); return () => window.removeEventListener('online', f); }, [charger]);
  const deconnecter = useCallback(async () => { await oublierNotifications(api); await api('logout').catch(() => {}); oublierCopies(); setEtat('login'); }, []);
  const file = useVentesAttente(etat === 'ok' ? me : null, api, notif);

  if (etat === 'chargement') return <div className="app"><div className="page" style={{ paddingTop: 70 }} aria-busy="true"><div className="squelette" style={{ height: 210 }} /><div className="kpis"><div className="squelette" style={{ height: 76 }} /><div className="squelette" style={{ height: 76 }} /></div><div className="squelette" style={{ height: 76 }} /></div></div>;
  if (etat === 'nodb') return <div className="login"><div className="haut"><div className="marque"><div className="logo img"><img src="/logo-hermes.png" alt="" /></div>Hermes</div><h1>Presque prêt</h1><p>L'application est installée, mais la base de données n'est pas encore connectée. My automation s'en occupe.</p></div></div>;
  if (etat === 'suspendu' && aPayer && !ios) return <AbonnementTermine factureId={aPayer.id} montant={aPayer.montant} nomBoutique={aPayer.nom} fin={aPayer.fin} onPaye={charger}
    onChangerCompte={async () => { await api('logout').catch(() => {}); setAPayer(null); setEtat('login'); }} />;
  if (etat === 'suspendu') return <div className="login"><div className="haut"><div className="marque"><div className="logo img"><img src="/logo-hermes.png" alt="" /></div>Hermes</div>
    {aPayer && ios ? <><h1>Abonnement terminé</h1><p>Vos données sont conservées. Pour retrouver votre application, contactez My automation.</p></>
      : aPayer ? <><h1>Abonnement terminé</h1><p>Payez votre abonnement par Mobile Money pour retrouver votre application. Vos données sont conservées.</p></>
      : <><h1>Abonnement en pause</h1><p>Vos données sont conservées. Contactez My automation pour réactiver votre accès.</p></>}</div>
    <div className="corps"><div className="card" style={{ paddingTop: 18 }}><div className="empty" style={{ padding: 6 }}><Pause /></div>
    {aPayer && !ios && <><a className="btn" href={`/payer/${aPayer.id}`}>Payer mon abonnement{aPayer.montant ? ` (${aPayer.montant} $)` : ''}</a><div style={{ height: 10 }} /></>}
    {!ios && <><a className={aPayer ? 'btn sec' : 'btn'} href="https://wa.me/243831710181">Contacter My automation</a><div style={{ height: 10 }} /></>}
    <button className="btn sec" onClick={async () => { await api('logout').catch(() => {}); setEtat('login'); }}>Changer de compte</button></div></div></div>;
  if (etat === 'login') return <Login onOk={charger} />;

  const P = { me, notif, retour, recharger: charger, sup, ouvrirControle: () => setCtrl(true), rechargerSup, file };
  const ecrans = { vente: <Mouvement {...P} type="vente" />, reception: <Mouvement {...P} type="reception" />, stock: <Stock {...P} ouvrir={ouvrir} />,
    articles: <Stock {...P} ouvrir={ouvrir} />, rapport: <Rapport {...P} />, historique: <Historique {...P} />, clients: <Clients {...P} ouvrir={ouvrir} />,
    arrivage: <Arrivage {...P} />, parametres: <Parametres {...P} />, aide: <Aide {...P} ouvrir={ouvrir} /> };
  return (
    <Animations><div className={'app' + (vue === 'accueil' ? ' sur-accueil' : '')}>
      <MenuLateral me={me} vue={vue} ouvrir={v => v === vue ? null : v === 'accueil' ? retour() : ouvrir(v)} onLogout={() => deconnecter().catch(e => notif(e.message, 1))} />
      <VerrouEmpreinte me={me} onPin={() => deconnecter().catch(e => notif(e.message, 1))} />
      <Ecran id={vue} sens={vue === 'accueil' ? -1 : 1}>
        {vue === 'accueil' ? <Accueil {...P} ouvrir={ouvrir} onLogout={() => deconnecter().catch(e => notif(e.message, 1))} /> : ecrans[vue]}
      </Ecran>
      <Onglets me={me} vue={vue} ouvrir={v => v === vue ? null : v === 'accueil' ? retour() : ouvrir(v)} plus={() => setPlus(true)} />
      <Feuille onClose={() => setPlus(false)}>{plus && <>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}><LogoBoutique me={me} t={46} /><div><h2>Plus</h2><p className="muted">{me.entreprise.nom} · {me.user.nom}</p></div></div><div style={{ height: 8 }} />
        <div className="liste" style={{ boxShadow: 'none', padding: 0 }}>{raccourcis(me).map(([id, ic, ti, s, ton]) => <Raccourci key={id} ic={ic} titre={ti} s={s} ton={ton} onClick={() => { setPlus(false); ouvrir(id); }} />)}</div>
        <div style={{ height: 12 }} /><button className="btn rouge" onClick={() => { setPlus(false); deconnecter().catch(e => notif(e.message, 1)); }}><Icone n="sortir" t={18} />Se déconnecter</button>
      </>}</Feuille>
      <ControleSupervision sup={sup} ouvert={ctrl} fermer={() => setCtrl(false)} recharger={rechargerSup} notif={notif} />
      <Notification toast={toast} />
    </div></Animations>
  );
}


// Barre d'onglets du bas (téléphone) : Accueil, Stock, gros bouton rond « Vendre » au milieu, Rapport, Aide
function Onglets({ me, vue, ouvrir, plus }) {
  const md = me.entreprise.modules || [], p = me.user.role === 'patron', stock = md.includes('stock');
  const o = [['accueil', 'accueil', 'Accueil']];
  if (stock) o.push(['stock', 'stock', 'Stock'], ['vente', 'vente', 'Vendre'], p ? ['rapport', 'rapport', 'Rapport'] : ['historique', 'historique', 'Historique']);
  else if (md.includes('arrivage')) o.push(['clients', 'clients', 'Clients']);
  o.push(['aide', 'aide', 'Aide']);
  const actif = vue;
  return (
    <nav className="nav" aria-label="Navigation">
      {o.map(([id, ic, l]) => id === 'vente'
        ? <button key={id} className="vendre-rond" aria-current={vue === id ? 'page' : undefined} onClick={() => ouvrir(id)}><span className="rond-v"><Icone n="vente" t={26} epais={2.2} /></span><span className="lbl">{l}</span></button>
        : <button key={id} className={actif === id ? 'on' : ''} aria-current={actif === id ? 'page' : undefined} onClick={() => ouvrir(id)}>
          <span className="ico"><Icone n={ic} t={23} /><span className="lbl">{l}</span></span>
        </button>)}
    </nav>
  );
}


// Ordinateur : menu bleu Hermes sur toute la hauteur, à gauche (caché sur téléphone, où la barre du bas reste)
function MenuLateral({ me, vue, ouvrir, onLogout }) {
  const bureau = useBureau();
  const [install, setInstall] = useState(null);
  useEffect(() => {
    if (!bureau) return;
    const f = e => { e.preventDefault(); setInstall(e); };
    window.addEventListener('beforeinstallprompt', f); return () => window.removeEventListener('beforeinstallprompt', f);
  }, [bureau]);
  if (!bureau) return null;
  const md = me.entreprise.modules || [], p = me.user.role === 'patron';
  const boutique = [['accueil', 'accueil', 'Accueil']], suivi = [], bas = [];
  if (md.includes('stock')) {
    boutique.push(['stock', 'stock', 'Articles et stock'], ['reception', 'reception', 'Réception']);
    if (p) suivi.push(['rapport', 'rapport', 'Compte rendu']);
    suivi.push(['historique', 'historique', 'Historique']);
  }
  if (md.includes('arrivage')) suivi.push(['clients', 'clients', 'Clients']);
  if (p) bas.push(['parametres', 'parametres', 'Paramètres']);
  bas.push(['aide', 'aide', 'Aide']);
  const actif = vue === 'articles' ? 'stock' : vue === 'arrivage' ? 'clients' : vue;
  const ini = String(me.user.nom || '?').trim().split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase();
  const lien = ([id, ic, ti]) => <button key={id} className={actif === id ? 'on' : ''} aria-current={actif === id ? 'page' : undefined} onClick={() => ouvrir(id)}><span className="ico-m"><Icone n={ic} t={21} epais={2} /></span>{ti}</button>;
  return (
    <aside className="menu-l" aria-label="Menu">
      <div className="marque"><img src="/logo-carton.png" alt="" width="44" height="44" /><span>Hermes<small>{me.entreprise.nom}</small></span></div>
      {md.includes('stock') && <button className="vendre-menu" onClick={() => ouvrir('vente')}><Icone n="vente" t={22} epais={2.2} />Nouvelle vente<kbd>V</kbd></button>}
      <nav><div className="grp">Boutique</div>{boutique.map(lien)}{suivi.length > 0 && <div className="grp">Suivi</div>}{suivi.map(lien)}</nav>
      <div className="bas">
        <nav>{bas.map(lien)}</nav>
        {install && <button className="installer" onClick={async () => { install.prompt(); try { await install.userChoice; } catch {} setInstall(null); }}><Icone n="telecharger" t={18} /><span><b>Installer Hermes</b><br />sur cet ordinateur</span></button>}
        <div className="qui-menu"><span className="av">{me.user.photo ? <img src={me.user.photo} alt="" /> : ini}</span><span className="t"><b>{me.user.nom}</b><small>{p ? 'Responsable' : 'Vendeur'}</small></span>
          <button onClick={onLogout} aria-label="Se déconnecter" title="Se déconnecter"><Icone n="sortir" t={20} /></button></div>
      </div>
    </aside>
  );
}
