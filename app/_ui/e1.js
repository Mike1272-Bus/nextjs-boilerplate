'use client';
import { useEffect, useState, useCallback } from 'react';
import { api, money, Bar, useArticles, ChoixBoutique, boutiqueDefaut, Cherche, Vide, unite } from './base';
import { Feuille, Compteur, Barres, AireSemaine, m } from './anim';
import { Icone, Icone3D } from './icones';
import { BoutonScan } from './scanner';
import { useIOSNatif } from './natif';
import { garderVente, erreurReseau, garderTableau, tableauGarde } from './horsligne';
import { Boutique, Caisse, Cartons, Annonce } from './illus';
import { CaisseBandeau } from './supervision';
import { Avatar, FeuilleProfil } from './profil';
import { useBureau } from './bureau';

// Écran d'entrée : « Se connecter » ou « Créer mon compte » (essai gratuit de 7 jours, sans validation de My automation)
function Login({ onOk }) {
  const ios = useIOSNatif(); // App Store : pas de prix dans l'app (règle Apple)
  const [mode, setMode] = useState('connexion');
  const [f, setF] = useState({ code: '', nom: '', pin: '' });
  const [n, setN] = useState({ entreprise: '', responsable: '', whatsapp: '', pin: '', pin2: '', accord_whatsapp: false, site: '' });
  const [err, setErr] = useState(''); const [info, setInfo] = useState(''); const [busy, setBusy] = useState(false); const [pret, setPret] = useState(null); const [copie, setCopie] = useState(false);
  useEffect(() => {
    try { const s = JSON.parse(localStorage.getItem('ma_login') || '{}'); setF(x => ({ ...x, code: s.code || '', nom: s.nom || '' })); } catch {}
    try { if (new URLSearchParams(location.search).get('compte') === 'nouveau') setMode('inscription'); } catch {}
  }, []);
  const changer = m => { setMode(m); setErr(''); setInfo(''); try { history.replaceState(null, '', m === 'inscription' ? '/?compte=nouveau' : '/'); } catch {} };
  const go = async e => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api('login', f); try { localStorage.setItem('ma_login', JSON.stringify({ code: f.code, nom: f.nom })); } catch {} onOk(); }
    catch (x) { setErr(x.message); } finally { setBusy(false); }
  };
  const creer = async e => {
    e.preventDefault(); setErr('');
    if (n.pin !== n.pin2) return setErr('Les deux codes PIN ne sont pas les mêmes.');
    if (!n.accord_whatsapp) return setErr('Cochez la case pour recevoir vos rapports et alertes sur WhatsApp.');
    setBusy(true);
    try {
      const r = await api('compte_creer', n);
      try { localStorage.setItem('ma_login', JSON.stringify({ code: r.code, nom: r.responsable })); } catch {}
      setF(x => ({ ...x, code: r.code, nom: r.responsable })); setPret(r); try { history.replaceState(null, '', '/'); } catch {} window.scrollTo(0, 0);
    } catch (x) {
      // Numéro déjà inscrit : on passe sur « Se connecter » avec une note bleue (pas une erreur rouge)
      if (x.deja) { setErr(''); setInfo(x.message); setF(y => ({ ...y, code: '', nom: n.responsable })); setMode('connexion'); }
      else setErr(x.message);
    } finally { setBusy(false); }
  };
  const copier = async () => { try { await navigator.clipboard.writeText(pret.code); setCopie(true); setTimeout(() => setCopie(false), 2500); } catch {} };
  const finFr = pret?.essai_fin ? new Date(pret.essai_fin + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'UTC' }) : '';
  const set = k => e => setN({ ...n, [k]: e.target.value });
  const marque = <div className="marque"><div className="logo img"><img src="/logo-carton.png" alt="" /></div>Hermes</div>;
  const bascule = <div className="bascule" role="tablist" aria-label="Choix">
    <button type="button" role="tab" aria-selected={mode === 'connexion'} className={mode === 'connexion' ? 'on' : ''} onClick={() => changer('connexion')}>Se connecter</button>
    <button type="button" role="tab" aria-selected={mode === 'inscription'} className={mode === 'inscription' ? 'on' : ''} onClick={() => changer('inscription')}>Créer mon compte</button></div>;
  const erreur = err && <p className="erreur" role="alert"><Icone n="non" t={18} />{err}</p>;

  if (pret) return (
    <div className="login connexion entree">
      <div className="haut">{marque}<img className="illus-img" src="/illus-connexion-t.webp" alt="" width="640" height="601" />
        <h1>Votre compte est prêt</h1><p>Votre essai gratuit court jusqu'au {finFr}.</p></div>
      <div className="corps"><div className="card">
        <p style={{ fontWeight: 600, textAlign: 'center' }}>Votre code entreprise</p>
        <div className="code-geant">{pret.code}</div>
        <p className="muted" style={{ textAlign: 'center', fontSize: 14 }}>Gardez-le : avec votre nom et votre PIN, il sert à vous connecter sur un autre téléphone ou sur ordinateur.</p>
        <ul className="etapes-ok">
          {pret.whatsapp_envoye && <li><span><Icone n="ok" t={15} /></span>Code envoyé sur votre WhatsApp</li>}
          <li><span><Icone n="ok" t={15} /></span>Boutique créée : {pret.nom}</li>
          <li><span><Icone n="ok" t={15} /></span>Vous êtes déjà connecté</li></ul>
        <div style={{ height: 8 }} /><button className="btn" onClick={onOk}>Ouvrir mon application</button>
        <div style={{ height: 10 }} /><button className="btn sec" onClick={copier}>{copie ? 'Code copié' : 'Copier mon code'}</button>
      </div></div>
    </div>);

  return (
    <div className="login connexion entree">
      <div className="haut">
        {marque}
        <img className="illus-img" src="/illus-connexion-t.webp" alt="" width="640" height="601" />
        <h1><span className="tel-seul">Votre boutique, dans votre poche</span><span className="pc-seul">Votre boutique, sur grand écran</span></h1>
        <p><span className="tel-seul">{mode === 'inscription' ? 'Créez votre compte en 1 minute. 7 jours gratuits.' : 'Ventes, stock et clients, à jour à chaque vente.'}</span>
          <span className="pc-seul">Ventes, stock et clients au même endroit, sur votre téléphone et sur votre ordinateur.</span></p>
        <div className="points pc-seul"><span><Icone n="ok" t={18} />7 jours gratuits</span><span><Icone n="ok" t={18} />Sans rien payer</span><span><Icone n="ok" t={18} />Prêt en 1 minute</span></div>
      </div>
      {mode === 'connexion' ? (
        <form onSubmit={go}>
          <div className="card">
            <h2 className="pc-seul titre-form">Se connecter</h2>
            {bascule}
            {info && <p className="info-co" role="status"><Icone n="aide" t={18} />{info}</p>}
            <label htmlFor="c">Code de l'entreprise</label><input id="c" value={f.code} onChange={e => { setF({ ...f, code: e.target.value }); setErr(''); }} placeholder="ex : KAP05" autoCapitalize="characters" autoComplete="organization" required />
            <label htmlFor="n">Votre nom</label><input id="n" value={f.nom} onChange={e => setF({ ...f, nom: e.target.value })} placeholder="ex : Patrick" autoComplete="username" required />
            <label htmlFor="p">Code PIN</label><input id="p" value={f.pin} onChange={e => { setF({ ...f, pin: e.target.value }); setErr(''); }} inputMode="numeric" type="password" maxLength={6} placeholder="4 à 6 chiffres" autoComplete="current-password" required />
            {erreur}
            <div style={{ height: 16 }} /><button className="btn" disabled={busy}>{busy ? 'Connexion…' : 'Se connecter'}</button>
          </div>
          <p className="aide">Pas encore de compte ? <a href="/?compte=nouveau" onClick={e => { e.preventDefault(); changer('inscription'); }}>Créer mon compte gratuit</a><br />
            Code oublié ? <a href={`https://wa.me/243831710181?text=${encodeURIComponent("Bonjour Mike, j'ai oublié mon code Hermes.")}`} target="_blank" rel="noreferrer">Écrire à My automation</a></p>
        </form>
      ) : (
        <form onSubmit={creer}>
          <div className="card">
            <h2 className="pc-seul titre-form">Créer mon compte</h2><p className="pc-seul sous-form">Votre essai gratuit commence tout de suite.</p>
            {bascule}
            <input value={n.site} onChange={set('site')} tabIndex={-1} autoComplete="off" style={{ position: 'absolute', left: -9999, opacity: 0 }} aria-hidden="true" />
            <label htmlFor="ie">Nom de votre boutique</label><input id="ie" value={n.entreprise} onChange={set('entreprise')} placeholder="ex : Boutique Kapenda" autoComplete="organization" required maxLength={80} />
            <div className="deux nom-tel">
              <div><label htmlFor="ir">Votre nom</label><input id="ir" value={n.responsable} onChange={set('responsable')} placeholder="ex : Patrick" autoComplete="name" required maxLength={80} /></div>
              <div><label htmlFor="iw">Votre numéro WhatsApp</label><input id="iw" value={n.whatsapp} onChange={set('whatsapp')} inputMode="tel" placeholder="ex : 0812345678" autoComplete="tel" required /></div>
            </div>
            <div className="deux">
              <div><label htmlFor="ip">Choisissez un code PIN</label><input id="ip" value={n.pin} onChange={e => setN({ ...n, pin: e.target.value.replace(/\D/g, '') })} inputMode="numeric" type="password" minLength={4} maxLength={6} placeholder="4 à 6 chiffres" autoComplete="new-password" required /></div>
              <div><label htmlFor="ip2">Retapez le code PIN</label><input id="ip2" value={n.pin2} onChange={e => setN({ ...n, pin2: e.target.value.replace(/\D/g, '') })} inputMode="numeric" type="password" minLength={4} maxLength={6} placeholder="encore une fois" autoComplete="new-password" required /></div>
            </div>
            <label className="coche"><input type="checkbox" checked={n.accord_whatsapp} onChange={e => setN({ ...n, accord_whatsapp: e.target.checked })} />J'accepte de recevoir mes rapports et alertes Hermes sur WhatsApp.</label>
            {erreur}
            <div style={{ height: 16 }} /><button className="btn" disabled={busy}>{busy ? 'Création…' : 'Créer mon compte gratuit'}</button>
            <div className="offre tel-seul"><Icone n="ok" t={20} /><div><b>7 jours gratuits, sans payer</b>{ios ? 'Essayez Hermes avec toute votre équipe.' : 'Ensuite 10 $ par mois si l\'application vous plaît.'}</div></div>
          </div>
          <p className="aide">Déjà un compte ? <a href="/" onClick={e => { e.preventDefault(); changer('connexion'); }}>Se connecter</a></p>
        </form>
      )}
    </div>
  );
}

// Anneau : aujourd'hui comparé à hier
function Anneau({ v }) {
  const r = 34, c = 2 * Math.PI * r, part = v === null ? 0 : Math.max(.04, Math.min(1, (100 + v) / 200));
  return <div className="anneau"><svg viewBox="0 0 84 84" aria-hidden="true"><circle cx="42" cy="42" r={r} className="fond-a" /><circle cx="42" cy="42" r={r} className="val-a" strokeDasharray={`${c * part} ${c}`} transform="rotate(-90 42 42)" /></svg>
    <div className="anneau-t"><b>{v === null ? '—' : `${v >= 0 ? '+' : ''}${v}%`}</b><small>vs hier</small></div></div>;
}

// Petite courbe des 7 jours (carte noire)
function Courbe({ serie }) {
  const W = 140, H = 46, max = Math.max(1, ...serie.map(x => x.total));
  const pts = serie.map((x, i) => [i / (serie.length - 1) * W, H - 4 - (x.total / max) * (H - 10)]);
  const ligne = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(1) + ' ' + p[1].toFixed(1)).join(' ');
  const [lx, ly] = pts[pts.length - 1];
  return <svg className="courbe" viewBox={`-4 0 ${W + 8} ${H}`} preserveAspectRatio="none" aria-hidden="true">
    <path d={`${ligne} L${W} ${H} L0 ${H} Z`} className="aire" /><path d={ligne} className="trait" /><circle cx={lx} cy={ly} r="4" className="pt" /></svg>;
}

function Raccourci({ ic, titre, s, onClick, ton }) {
  return <button className="raccourci" onClick={onClick}><span className={'pastille' + (ton ? ' ' + ton : '')}><Icone3D n={ic} t={28} /></span><span className="t"><b>{titre}</b><small>{s}</small></span><Icone n="chevron" t={18} className="chev" /></button>;
}

// Liste des écrans secondaires (accueil + onglet « Plus »)
function raccourcis(me) {
  const p = me.user.role === 'patron', md = me.entreprise.modules || [], r = [];
  if (md.includes('stock')) {
    r.push(['reception', 'reception', 'Réception', 'Ajouter la marchandise reçue', 'v']);
    if (p) r.push(['articles', 'articles', 'Mes articles', 'Ajouter, modifier les prix'], ['rapport', 'rapport', 'Compte rendu', 'Le jour ou la semaine, en PDF ou WhatsApp']);
    r.push(['historique', 'historique', 'Historique', 'Toutes les dernières opérations']);
  }
  if (md.includes('arrivage')) r.push(['clients', 'clients', 'Mes clients', 'Votre liste WhatsApp', 'v']);
  if (p) r.push(['parametres', 'parametres', 'Paramètres', 'Boutiques, équipe et rapport du soir']);
  return r;
}

function Accueil({ me, ouvrir, onLogout, notif, sup, ouvrirControle, recharger, file }) {
  const ios = useIOSNatif();
  const [profil, setProfil] = useState(false);
  const p = me.user.role === 'patron', md = me.entreprise.modules || [], d = me.entreprise.devise;
  const [t, setT] = useState(null);
  useEffect(() => { if (md.includes('stock')) api('tableau').then(j => { garderTableau(me.user.id, j); setT(j); }).catch(e => { const g = e.reseau ? tableauGarde(me.user.id) : null; if (g) setT(g); else notif(e.message, 1); }); }, []);
  const fmt = useCallback(v => money(Math.round(v), d), [d]);
  const bq = me.boutiques.find(b => b.id === me.user.boutique_id);
  const auj = t?.aujourdhui, hier = t?.hier;
  const evol = auj && hier && hier.total > 0 ? Math.round((auj.total - hier.total) / hier.total * 100) : null;
  // Bandeau essai / abonnement : visible les 3 derniers jours
  const fin = me.entreprise.abonnement_fin;
  const reste = fin ? Math.round((new Date(fin + 'T00:00:00Z') - new Date(new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10) + 'T00:00:00Z')) / 864e5) : null;
  const finFr = fin ? new Date(fin + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' }) : '';
  const bandeau = reste !== null && (me.entreprise.essai || reste <= 3);
  const h = new Date().getHours(); const salut = h < 12 ? 'Bonjour' : h < 18 ? 'Bon après-midi' : 'Bonsoir';
  const ini = String(me.user.nom || '?').trim().split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase();
  const bureau = useBureau();
  if (bureau) return (<div className="accueil pc">
    <div className="entete">
      <div className="qui"><small>{salut}, {me.user.nom}</small><b>{me.entreprise.nom}</b></div>
      {md.includes('stock') && <button className="gros-vendre" onClick={() => ouvrir('vente')}><span className="rond-p"><Icone3D n="vente" t={44} /></span>Nouvelle vente<kbd>touche V</kbd><Icone n="plus" t={28} /></button>}
    </div>
    <CaisseBandeau sup={sup} ouvrir={ouvrirControle} />
    {bandeau && <div className="card bandeau-essai" style={{ background: reste <= 2 ? 'var(--orange-f)' : 'var(--citron-f)', boxShadow: 'none' }}>
      <b style={{ display: 'block', color: reste <= 2 ? 'var(--orange)' : 'var(--citron-t)' }}>{me.entreprise.essai ? 'Essai gratuit' : 'Abonnement'} : {reste > 1 ? `encore ${reste} jours` : reste === 1 ? 'dernier jour demain' : 'dernier jour aujourd\'hui'} (jusqu'au {finFr})</b>
      <span className="muted">Ensuite : {(me.entreprise.montant_total ?? me.entreprise.montant_mensuel)} $ par mois pour garder l'application active. Vos données restent en sécurité.</span>
      {p && reste <= 3 && <a className="btn petit" style={{ marginTop: 10 }} href={`https://wa.me/243831710181?text=${encodeURIComponent(`Bonjour Mike, je veux continuer My automation pour ${me.entreprise.nom} (${(me.entreprise.montant_total ?? me.entreprise.montant_mensuel)} $ par mois).`)}`} target="_blank" rel="noreferrer">Continuer avec My automation</a>}
    </div>}
    <div className="colonnes">
      <div className="col">
        {md.includes('stock') && (t ? <section className="caisse" aria-label="Caisse du jour"><div className="corps-c">
          <div className="haut"><span className="lib">{me.entreprise.debut_journee ? `Ventes depuis ${me.entreprise.debut_journee}h` : 'Ventes du jour'} · {bq ? bq.nom : 'toutes les boutiques'}</span>
            {evol !== null && <span className="evol"><Icone n={evol >= 0 ? 'hausse' : 'baisse'} t={13} />{evol >= 0 ? '+' : ''}{evol} %</span>}</div>
          <div className="total"><Compteur valeur={auj.total} format={fmt} /></div>
          <div className="sous-chiffres">
            <div className="sc"><span>Articles vendus</span><b>{auj.nb}</b></div>
            <div className="sc"><span>7 derniers jours</span><b>{money(Math.round(t.semaine), d)}</b></div>
            <div className="sc"><span>Hier</span><b>{money(Math.round(hier?.total || 0), d)}</b></div>
            <div className="sc"><span>Le plus vendu</span><b>{t.top ? `${t.top.nom} (${t.top.quantite})` : '—'}</b></div>
          </div></div></section> : <div className="squelette" style={{ height: 230 }} aria-busy="true" />)}
        {md.includes('stock') && <StockASurveiller me={me} ouvrir={ouvrir} bref />}
        {!md.includes('stock') && md.includes('arrivage') && <button className="action-vente" onClick={() => ouvrir('arrivage')}>
          <span className="tx"><span className="plus"><Icone n="arrivage" t={20} /></span><b>Nouvel arrivage</b><small>Prévenir vos clients sur WhatsApp</small></span>
          <span className="ill-3d"><Icone3D n="arrivage" t={70} /></span></button>}
      </div>
      <div className="col">
        {t && <section className="graph" aria-label="Ventes des 7 derniers jours">
          <div className="haut"><b>Cette semaine</b><span>{money(Math.round(t.semaine), d)}</span></div>
          <AireSemaine serie={t.serie} aujourdhui={auj.date} format={v => money(Math.round(v), d)} />
        </section>}
        <div className="raccourcis-bloc"><div className="titre-section"><h2>Raccourcis</h2></div>
          <div className="liste">{raccourcis(me).map(([id, ic, ti, s, ton]) => <Raccourci key={id} ic={ic} titre={ti} s={s} ton={ton} onClick={() => ouvrir(id)} />)}</div></div>
        {md.includes('stock') && md.includes('arrivage') && <button className="action-vente" onClick={() => ouvrir('arrivage')}>
          <span className="tx"><span className="plus"><Icone n="arrivage" t={20} /></span><b>Nouvel arrivage</b><small>Prévenir vos clients sur WhatsApp</small></span>
          <span className="ill-3d"><Icone3D n="arrivage" t={70} /></span></button>}
      </div>
    </div>
    <FeuilleProfil me={me} ouvert={profil} fermer={() => setProfil(false)} notif={notif} recharger={recharger} />
  </div>);
  return (<div className="accueil">
    <header className="bande">
      <div className="entete">
        <button className="avatar-btn" onClick={() => setProfil(true)} aria-label="Mon profil et ma photo"><Avatar nom={me.user.nom} photo={me.user.photo} />{!me.user.photo && <span className="avatar-plus"><Icone n="plus" t={12} /></span>}</button>
        <div className="qui"><small>{salut}, {me.user.nom}</small><b>{me.entreprise.nom}</b></div>
        {md.includes('stock') && <button className="gros-vendre pc-seul" onClick={() => ouvrir('vente')}><span className="rond-p"><Icone3D n="vente" t={44} /></span>Nouvelle vente<kbd>touche V</kbd><Icone n="plus" t={28} /></button>}
        <button className="rond" onClick={onLogout} aria-label="Se déconnecter"><Icone n="sortir" t={21} /></button>
      </div>
      {md.includes('stock') && (t ? (
        <section className="caisse" aria-label="Caisse du jour">
          <div className="corps-c">
          <div className="haut"><span className="lib">{me.entreprise.debut_journee ? `Ventes depuis ${me.entreprise.debut_journee}h` : 'Ventes du jour'} · {bq ? bq.nom : 'toutes les boutiques'}</span>
            {evol !== null && <span className="evol"><Icone n={evol >= 0 ? 'hausse' : 'baisse'} t={13} />{evol >= 0 ? '+' : ''}{evol} %</span>}</div>
          <div className="total"><Compteur valeur={auj.total} format={fmt} /></div>
          <div className="sous-chiffres">
            <div className="sc"><span>Articles vendus</span><b>{auj.nb}</b></div>
            <div className="sc"><span>7 derniers jours</span><b>{money(Math.round(t.semaine), d)}</b></div>
            <button className={'sc' + (t.stock_bas ? ' alerte' : '')} onClick={() => ouvrir('stock')}><span>{t.stock_bas ? 'À commander' : 'Ruptures'}</span><b>{t.stock_bas || 'Aucune'}</b></button>
            <div className="sc"><span>Le plus vendu</span><b>{t.top ? `${t.top.nom} (${t.top.quantite})` : '—'}</b></div>
          </div>
          </div>
        </section>
      ) : <div className="squelette" style={{ height: 230, opacity: .25 }} aria-busy="true" />)}
    </header>
    <div className="page">
      {md.includes('stock') && <BandeauReseau file={file} />}
      {md.includes('stock') && <button className="gros-vendre" onClick={() => ouvrir('vente')}><span className="rond-p"><Icone3D n="vente" t={38} /></span>Nouvelle vente<Icone n="plus" t={24} /></button>}
      <nav className="actions-rondes" aria-label="Actions rapides">
        {[md.includes('stock') && ['reception', 'reception', 'Réception'], md.includes('stock') && ['stock', 'stock', 'Stock'], md.includes('arrivage') && ['arrivage', 'arrivage', 'Arrivage'], md.includes('arrivage') && ['clients', 'clients', 'Clients'], p && ['rapport', 'rapport', 'Rapport']].filter(Boolean).slice(0, 5).map(([id, ic, l, fort]) =>
          <button key={id} className={fort ? 'fort' : ''} onClick={() => ouvrir(id)}><span className="cercle"><Icone3D n={ic} t={34} /></span>{l}</button>)}
      </nav>
      <CaisseBandeau sup={sup} ouvrir={ouvrirControle} />
      {bandeau && <div className="card" style={{ background: reste <= 2 ? 'var(--orange-f)' : 'var(--citron-f)', boxShadow: 'none' }}>
        <b style={{ display: 'block', color: reste <= 2 ? 'var(--orange)' : 'var(--citron-t)' }}>{me.entreprise.essai ? 'Essai gratuit' : 'Abonnement'} : {reste > 1 ? `encore ${reste} jours` : reste === 1 ? 'dernier jour demain' : 'dernier jour aujourd\'hui'} (jusqu'au {finFr})</b>
        <span className="muted">{ios ? 'Vos données restent en sécurité.' : `Ensuite : ${(me.entreprise.montant_total ?? me.entreprise.montant_mensuel)} $ par mois pour garder l'application active. Vos données restent en sécurité.`}</span>
        {p && reste <= 3 && !ios && <a className="btn petit" style={{ marginTop: 10 }} href={`https://wa.me/243831710181?text=${encodeURIComponent(`Bonjour Mike, je veux continuer My automation pour ${me.entreprise.nom} (${(me.entreprise.montant_total ?? me.entreprise.montant_mensuel)} $ par mois).`)}`} target="_blank" rel="noreferrer">Continuer : payer sur WhatsApp</a>}
      </div>}
      {t && <section className="perf" aria-label="Performance">
        <Anneau v={evol} />
        <div className="perf-t">
          <span className="perf-l">{evol === null ? 'Pas encore de comparaison' : evol >= 0 ? 'Mieux qu\'hier' : 'Moins qu\'hier pour l\'instant'}</span>
          <b className="perf-v">{money(Math.round(t.semaine), d)}</b>
          <span className="perf-l">sur 7 jours · {t.serie.filter(x => x.total > 0).length} jours avec des ventes</span>
          <div className="perf-j">{t.serie.map(x => <i key={x.date} className={x.total > 0 ? 'on' : ''} />)}</div>
        </div>
      </section>}
      {t && <section className="graph" aria-label="Ventes des 7 derniers jours">
        <div className="haut"><b>Cette semaine</b><span>{money(Math.round(t.semaine), d)}</span></div>
        <AireSemaine serie={t.serie} aujourdhui={auj.date} format={v => money(Math.round(v), d)} />
      </section>}
      {md.includes('arrivage') && <button className="action-vente" onClick={() => ouvrir('arrivage')}>
        <span className="tx"><span className="plus"><Icone n="arrivage" t={20} /></span><b>Nouvel arrivage</b><small>Prévenir vos clients sur WhatsApp</small></span>
        <span className="ill-3d"><Icone3D n="arrivage" t={70} /></span>
      </button>}
      {md.includes('stock') && <StockASurveiller me={me} ouvrir={ouvrir} />}
      <div className="raccourcis-bloc"><div className="titre-section"><h2>Raccourcis</h2></div>
      <div className="liste">{raccourcis(me).map(([id, ic, ti, s, ton]) => <Raccourci key={id} ic={ic} titre={ti} s={s} ton={ton} onClick={() => ouvrir(id)} />)}</div></div>
    </div>
    <FeuilleProfil me={me} ouvert={profil} fermer={() => setProfil(false)} notif={notif} recharger={recharger} onSupprime={onLogout} />
  </div>);
}

// Ordinateur seulement : les articles à commander, en tableau (sur téléphone, l'écran Stock fait ce travail)
function StockASurveiller({ me, ouvrir, bref }) {
  const bureau = useBureau();
  const [articles, setArticles] = useState(null);
  useEffect(() => { api('articles').then(j => setArticles(j.articles)).catch(() => setArticles([])); }, []);
  const d = me.entreprise.devise, ids = me.user.role === 'vendeur' && me.user.boutique_id ? [me.user.boutique_id] : me.boutiques.map(b => b.id);
  const nomB = id => me.boutiques.find(b => b.id === id)?.nom || '';
  const liste = (articles || []).flatMap(a => ids.map(id => ({ a, id, q: a.stock?.[id] ?? 0 }))).filter(x => x.q <= x.a.seuil_alerte).sort((x, y) => x.q - y.q).slice(0, bureau ? 8 : 4);
  const ph = a => a.photo ? <span className="ph-art" style={{ width: 40, height: 40 }}><img src={a.photo} alt="" /></span> : <span className="ph-art ini" style={{ width: 40, height: 40, fontSize: 16 }}>{String(a.nom).trim()[0]?.toUpperCase()}</span>;
  const badge = q => <span className={'badge ' + (q <= 0 ? 'zero' : 'bas')}>{q <= 0 ? 'Rupture' : 'À commander'}</span>;
  const total = a => ids.reduce((t, id) => t + (a.stock?.[id] ?? 0), 0);
  const tous = articles || [];
  const nbBas = tous.filter(a => { const q = total(a); return q > 0 && q <= a.seuil_alerte; }).length, nbZero = tous.filter(a => total(a) <= 0).length;
  const valeur = tous.reduce((t, a) => t + Math.max(0, total(a)) * Number(a.prix_achat || a.prix_vente || 0), 0);
  const minis = bref && <div className="minis stock-bref" aria-label="Votre stock en bref">
    <button className="carte-mini" onClick={() => ouvrir('stock')}><Icone3D n="cartons" t={36} /><span><b>{articles ? tous.length : '…'}</b><small>articles</small></span></button>
    {me.user.role === 'patron' && <button className="carte-mini" onClick={() => ouvrir('stock')}><Icone3D n="argent" t={36} ton="ok" /><span><b>{articles ? money(Math.round(valeur), d) : '…'}</b><small>valeur du stock</small></span></button>}
    <button className="carte-mini att" onClick={() => ouvrir('stock')}><Icone3D n="alerte" t={36} ton="att" /><span><b>{articles ? nbBas : '…'}</b><small>à commander</small></span></button>
    <button className="carte-mini dan" onClick={() => ouvrir('stock')}><Icone3D n="rupture" t={36} ton={nbZero ? 'dan' : undefined} /><span><b>{articles ? nbZero : '…'}</b><small>en rupture</small></span></button>
  </div>;
  return (<>{minis}
    <section className="bloc surveiller" aria-label="Stock à surveiller">
      <h3>Stock à surveiller <button onClick={() => ouvrir('stock')}>Voir tout le stock</button></h3>
      {articles === null ? <div className="squelette" style={{ height: 160 }} aria-busy="true" /> : !liste.length ? <p className="muted" style={{ padding: '6px 2px 4px' }}>Rien à commander : tous vos articles sont au-dessus du seuil d'alerte.</p> :
        bureau ? <table className="tableau"><thead><tr><th>Article</th><th>Boutique</th><th>Prix</th><th>En stock</th><th></th></tr></thead>
          <tbody>{liste.map(({ a, id, q }) => <tr key={a.id + id}><td><span className="art">{ph(a)}<b>{a.nom}</b></span></td><td>{nomB(id)}</td><td>{money(a.prix_vente, d)}</td><td><b className={q <= 0 ? 'q-lue zero' : 'q-lue bas'}>{q}</b></td><td>{badge(q)}</td></tr>)}</tbody></table>
        : <div>{liste.map(({ a, id, q }) => <div key={a.id + id} className="rk">{ph(a)}<div className="t"><b>{a.nom}</b><small>{q} en stock{ids.length > 1 ? ' · ' + nomB(id) : ''}</small></div>{badge(q)}</div>)}</div>}
      {bref && articles && ids.length > 0 && (() => { const parB = ids.map(id => [nomB(id), tous.reduce((t, a) => t + Math.max(0, a.stock?.[id] ?? 0), 0), tous.filter(a => (a.stock?.[id] ?? 0) <= a.seuil_alerte).length]); const mx = Math.max(1, ...parB.map(x => x[1]));
        return <div className="sv-pied"><p className="sv-sur">Stock par boutique</p><div className="jauges">{parB.map(([n, u, al]) => <div key={n} className="jg"><div className="jg-t"><span>{n}</span><b>{u} unités{al ? ` · ${al} à surveiller` : ''}</b></div><span className="jauge-d"><i style={{ width: `${Math.max(3, u / mx * 100)}%` }} /></span></div>)}</div></div>; })()}
    </section></>
  );
}

// Bandeau réseau : orange sans réseau, bleu pendant l'envoi des ventes gardées
function BandeauReseau({ file }) {
  if (!file) return null;
  const n = file.attente;
  const sansReseau = !file.enLigne;
  if (!sansReseau && !n) return null;
  const titre = sansReseau ? 'Pas de réseau' : 'Réseau revenu';
  const texte = sansReseau
    ? (n === 0 ? 'Vendez normalement : les ventes seront gardées dans le téléphone et partiront toutes seules.'
      : n === 1 ? 'Vendez normalement : 1 vente est gardée dans le téléphone et partira toute seule.'
      : `Vendez normalement : ${n} ventes sont gardées dans le téléphone et partiront toutes seules.`)
    : (n === 1 ? 'Envoi de la vente faite sans réseau…' : `Envoi des ${n} ventes faites sans réseau…`);
  return (
    <div className="card" role="status" style={{ background: sansReseau ? 'var(--orange-f)' : 'var(--clair)', boxShadow: 'none', display: 'flex', gap: 12, alignItems: 'center', padding: '12px 14px' }}>
      <span className="pastille" style={{ background: '#fff', color: sansReseau ? 'var(--orange)' : 'var(--bleu)' }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          {sansReseau ? <path d="M2 8.8a15 15 0 0 1 4.2-2.6M10.7 5.1A15 15 0 0 1 22 8.8M5 12.6a10 10 0 0 1 5.2-2.7M16.8 11a10 10 0 0 1 2.2 1.6M8.5 16.4a5 5 0 0 1 7 0M12 20h.01M2 2l20 20" />
            : <><path d="M21 12a9 9 0 1 1-3-6.7" /><path d="M21 3v6h-6" /></>}
        </svg></span>
      <div style={{ flex: 1 }}><b style={{ display: 'block', color: sansReseau ? 'var(--orange)' : 'var(--bleu)' }}>{titre}</b><span className="muted">{texte}</span></div>
    </div>);
}

function Mouvement({ me, notif, retour, type, sup, ouvrirControle, file }) {
  const [articles, load] = useArticles(notif);
  const [bq, setBq] = useState(boutiqueDefaut(me));
  const [q, setQ] = useState(''); const [panier, setPanier] = useState({}); const [ouvert, setOuvert] = useState(false); const [busy, setBusy] = useState(false);
  const vente = type === 'vente', d = me.entreprise.devise;
  const am = Object.fromEntries((articles || []).map(a => [a.id, a]));
  const lignes = Object.entries(panier).filter(([id, n]) => n > 0 && am[id]).map(([id, n]) => ({ a: am[id], n }));
  const total = lignes.reduce((s, l) => s + l.n * Number(l.a.prix_vente), 0);
  const nbArt = lignes.reduce((s, l) => s + l.n, 0);
  const stockDe = a => a.stock[bq] ?? 0;
  const fixer = (a, n) => setPanier(p => ({ ...p, [a.id]: Math.max(0, n) }));
  const ajouter = a => {
    const n = (panier[a.id] || 0) + 1;
    if (vente && n > stockDe(a)) return notif(`Il n'y a que ${stockDe(a)} ${a.nom} en stock.`, 1);
    fixer(a, n);
  };
  const changerBoutique = v => { setBq(v); setPanier({}); };
  const trop = lignes.filter(l => vente && l.n > stockDe(l.a));
  // Sans réseau : la vente est gardée dans le téléphone et partira toute seule au retour du réseau
  const garder = () => {
    garderVente({ uid: me.user.id, boutique_id: bq, lignes });
    file?.setEnLigne(false);
    notif(`Pas de réseau : vente gardée dans le téléphone · ${money(total, d)}. Elle partira toute seule.`);
    setPanier({}); setOuvert(false); setQ(''); load();
  };
  const valider = async () => {
    setBusy(true);
    try {
      if (vente && typeof navigator !== 'undefined' && navigator.onLine === false) return garder();
      const r = await api('panier', { type, boutique_id: bq, lignes: lignes.map(l => ({ article_id: l.a.id, quantite: l.n })) });
      notif(vente ? `Vente enregistrée · ${r.nb} article(s) · ${money(r.total, d)}${r.alertes ? ' · stock bas' : ''}` : `Réception enregistrée · ${r.nb} article(s)`);
      setPanier({}); setOuvert(false); setQ(''); load();
    } catch (e) {
      if (vente && erreurReseau(e)) { try { garder(); } catch (e2) { notif(e2.message, 1); } return; }
      notif(e.message, 1); load();
    } finally { setBusy(false); }
  };
  // Scan d'un code-barres : l'article qui porte ce code s'ajoute au panier
  const parCode = code => {
    const a = (articles || []).find(x => x.code_barre && x.code_barre === code);
    if (!a) return { ok: false, titre: 'Aucun article avec ce code', texte: me.user.role === 'patron' ? 'Ajoutez ce code à l\'article dans « Mes articles ».' : 'Demandez au responsable d\'ajouter ce code à l\'article.' };
    const n = (panier[a.id] || 0) + 1;
    if (vente && n > stockDe(a)) return { ok: false, titre: a.nom, texte: `Il n'y a que ${stockDe(a)} en stock.` };
    fixer(a, n);
    return { ok: true, titre: n > 1 ? `${a.nom} (${n})` : a.nom, texte: vente ? `${money(a.prix_vente, d)} · il en reste ${stockDe(a) - n} en stock` : `Stock actuel ${stockDe(a)}` };
  };
  const vis = (articles || []).filter(a => (a.nom + ' ' + (a.categorie || '') + ' ' + (a.code_barre || '')).toLowerCase().includes(q.toLowerCase()));
  return (<>
    <Bar titre={vente ? 'Nouvelle vente' : 'Réception'} retour={retour} />
    <div className="page" style={{ paddingBottom: lignes.length ? 190 : undefined }}>
      {vente && <BandeauReseau file={file} />}
      {vente && <CaisseBandeau sup={sup} ouvrir={ouvrirControle} />}
      <ChoixBoutique me={me} value={bq} onChange={changerBoutique} />
      <p className="muted">Touchez chaque article pour l'ajouter{vente ? ' : le total se calcule tout seul' : ''}.</p>
      <div className="ligne-cherche"><Cherche value={q} onChange={setQ} placeholder="Chercher un article" />
        <BoutonScan continu titre={vente ? 'Scanner un article' : 'Scanner un article reçu'} onCode={parCode} notif={notif} /></div>
      {articles === null ? <div className="squelette" style={{ height: 260 }} aria-busy="true" /> : !vis.length ?
        <div className="card"><Vide Illus={Cartons} titre={q ? 'Aucun article trouvé' : 'Aucun article pour le moment'}>{q ? 'Essayez un autre mot.' : me.user.role === 'patron' ? 'Ajoutez vos articles dans « Mes articles ».' : 'Demandez au responsable d\'ajouter les articles.'}</Vide></div> :
        <div className="liste">{vis.map(a => { const s = stockDe(a), n = panier[a.id] || 0; return (
          <div key={a.id} className="item" style={n ? { background: 'color-mix(in srgb, var(--bleu) 7%, var(--surface))' } : null}>
            <button className="t" style={{ flex: 1, textAlign: 'left', background: 'none', border: 0, padding: 0, font: 'inherit', color: 'inherit' }} onClick={() => ajouter(a)}>
              <b>{a.nom}</b><small>{money(a.prix_vente, d)} / {a.unite} · stock {s}</small></button>
            {n > 0 && <button className="qte zero" onClick={() => fixer(a, n - 1)} aria-label={`Retirer un ${a.nom}`}>−</button>}
            <button className={'qte' + (n ? '' : s <= 0 ? ' zero' : s <= a.seuil_alerte ? ' bas' : '')} onClick={() => ajouter(a)} aria-label={`Ajouter un ${a.nom}`}
              style={n ? { background: 'var(--bleu)', color: '#fff', marginLeft: 6 } : null}>{n ? n : '+'}</button>
          </div>); })}</div>}
    </div>
    {lignes.length > 0 && !ouvert && <div className="barre-panier" style={{ position: 'fixed', left: '50%', transform: 'translateX(-50%)', width: '100%', maxWidth: 560, bottom: 'calc(84px + env(safe-area-inset-bottom))', padding: '10px 16px', zIndex: 35 }}>
      <button className={'btn' + (vente ? '' : ' vert')} onClick={() => setOuvert(true)} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', boxShadow: '0 10px 28px -8px rgba(18,24,51,.45)' }}>
        <span>{nbArt} article(s) · voir le panier</span>{vente && <b>{money(total, d)}</b>}</button></div>}
    <Feuille onClose={() => setOuvert(false)}>{ouvert && <>
      <h2>{vente ? 'Panier du client' : 'Articles reçus'}</h2>
      <div className="list">{lignes.map(({ a, n }) => (
        <div key={a.id} className="item"><div className="t"><b>{a.nom}</b><small>{vente ? `${n} × ${money(a.prix_vente, d)} = ${money(n * a.prix_vente, d)}` : `stock actuel ${stockDe(a)}`}</small></div>
          <div className="stepper petit"><button onClick={() => fixer(a, n - 1)} aria-label="Moins">−</button>
            <input value={n} inputMode="numeric" aria-label="Quantité" onChange={e => fixer(a, parseInt(e.target.value) || 0)} /><button onClick={() => ajouter(a)} aria-label="Plus">+</button></div></div>))}</div>
      {vente && <div className="total-vente"><span>Total à encaisser</span><b>{money(total, d)}</b></div>}
      {trop.map(l => <p key={l.a.id} className="erreur" style={{ marginTop: 0, marginBottom: 8 }}><Icone n="non" t={18} />Il n'y a que {stockDe(l.a)} {l.a.nom} en stock.</p>)}
      {vente && sup?.verrouillee && <p className="erreur" style={{ marginTop: 0, marginBottom: 8 }}><Icone n="non" t={18} />Caisse en pause : le superviseur doit valider sa présence.</p>}
      <button className={'btn' + (vente ? '' : ' vert')} disabled={busy || !lignes.length || trop.length > 0 || (vente && sup?.verrouillee)} onClick={valider}>{busy ? 'Enregistrement…' : vente ? `Valider la vente · ${money(total, d)}` : 'Valider la réception'}</button>
      <div style={{ height: 10 }} /><button className="btn sec" onClick={() => { setPanier({}); setOuvert(false); }}>Vider le panier</button>
    </>}</Feuille>
  </>);
}

function JournalRenouvellement({ notif }) {
  const [j, setJ] = useState(null);
  useEffect(() => { api('renouvellement_journal').then(r => setJ(r.executions)).catch(() => setJ([])); }, []);
  if (!j?.length) return null;
  const auj = new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10);
  const du = j.filter(x => x.jour === auj);
  if (!du.length) return null;
  const ecarts = du.flatMap(x => (x.details || []).filter(d => d.ecart));
  const pb = du.find(x => x.statut === 'erreur' || x.statut === 'manque' || x.statut === 'en_cours');
  const nb = du.reduce((s, x) => s + x.nb_renouveles, 0);
  return (
    <div className="card" style={{ background: pb ? 'var(--rouge-f)' : ecarts.length ? 'var(--orange-f)' : 'var(--vert-f)', boxShadow: 'none' }}>
      <b style={{ display: 'block', color: pb ? 'var(--rouge)' : ecarts.length ? 'var(--orange)' : 'var(--vert)' }}>
        Renouvellement de ce matin : {pb ? (pb.statut === 'manque' ? 'non effectué, à vérifier' : 'en reprise') : `${nb} produit(s) remis au niveau`}</b>
      {pb?.erreur && <span className="muted">{pb.statut === 'manque' ? pb.erreur : 'Le système réessaie automatiquement toutes les 5 minutes.'}</span>}
      {ecarts.map((d, i) => <span key={i} className="muted" style={{ display: 'block' }}>Écart à vérifier : {d.article}{d.boutique ? ` (${d.boutique})` : ''} : {d.avant} en stock pour {d.cible} prévus (+{d.ecart})</span>)}
    </div>);
}

// Vue d'ensemble (responsable) : le stock de chaque dépôt côte à côte. Lecture seule :
// chaque vente, réception ou correction se fait toujours dans UN dépôt choisi.
function VueDepots({ me, articles, q, setQ, choisir }) {
  const bqs = me.boutiques;
  const [seulBas, setSeulBas] = useState(false);
  const etat = (a, id) => { const s = a.stock[id] ?? 0; return s <= 0 ? 'zero' : s <= a.seuil_alerte ? 'bas' : 'ok'; };
  const vis = (articles || []).filter(a => (a.nom + ' ' + (a.categorie || '')).toLowerCase().includes(q.toLowerCase()) && (!seulBas || bqs.some(b => etat(a, b.id) !== 'ok')));
  const totalDepot = id => (articles || []).reduce((t, a) => t + (a.stock[id] ?? 0), 0);
  const bas = id => (articles || []).filter(a => etat(a, id) !== 'ok').length;
  return (<>
    <div className="liste">{bqs.map(b => <button key={b.id} className="raccourci" onClick={() => choisir(b.id)}>
      <span className="pastille"><Icone n="stock" t={20} /></span>
      <span className="t"><b>{b.nom}</b><small>{totalDepot(b.id)} unités en stock{bas(b.id) ? ` · ${bas(b.id)} à commander` : ''}</small></span>
      <Icone n="chevron" t={18} className="chev" /></button>)}</div>
    <Cherche value={q} onChange={setQ} placeholder="Chercher un article" />
    <div className="tabs"><button className={!seulBas ? 'on' : ''} onClick={() => setSeulBas(false)}>Tous les articles</button><button className={seulBas ? 'on' : ''} onClick={() => setSeulBas(true)}>À commander</button></div>
    {articles === null ? <div className="squelette" style={{ height: 180 }} aria-busy="true" /> : !vis.length ? <div className="card"><Vide Illus={Cartons} titre="Aucun article" /></div> :
      vis.map(a => { const tot = bqs.reduce((t, b) => t + (a.stock[b.id] ?? 0), 0); return (
        <article key={a.id} className="fiche">
          <div className="l1"><div className="t"><b>{a.nom}</b><small>{a.categorie || 'Sans catégorie'} · total {unite(tot, a.unite)}</small></div></div>
          <div>{bqs.map(b => { const s = a.stock[b.id] ?? 0, e = etat(a, b.id); return (
            <div key={b.id} className="mesure" style={{ padding: '6px 0', borderTop: '1px solid var(--ligne)' }}><span>{b.nom}</span>
              <b style={{ color: e === 'zero' ? 'var(--rouge)' : e === 'bas' ? 'var(--orange)' : undefined }}>{unite(s, a.unite)}{e !== 'ok' ? (e === 'zero' ? ' · rupture' : ' · bas') : ''}</b></div>); })}</div>
        </article>); })}
    <p className="muted" style={{ textAlign: 'center' }}>Vue de contrôle : pour vendre ou corriger, choisissez un dépôt. Chaque dépôt garde son propre stock.</p>
  </>);
}

function Stock({ me, notif, retour, ouvrir }) {
  const [articles, load] = useArticles(notif);
  const p = me.user.role === 'patron', d = me.entreprise.devise;
  const [bq, setBq] = useState(p && me.boutiques.length > 1 ? 'tous' : boutiqueDefaut(me)); const [edit, setEdit] = useState(null); const [q, setQ] = useState(''); const [filtre, setFiltre] = useState('tous');
  const enreg = async () => { try { await api('inventaire', { boutique_id: bq, article_id: edit.a.id, quantite: edit.q }); notif('Quantité corrigée'); setEdit(null); load(); } catch (e) { notif(e.message, 1); } };
  const etat = a => { const s = a.stock[bq] ?? 0; return s <= 0 ? 'zero' : s <= a.seuil_alerte ? 'bas' : 'ok'; };
  const nbBas = (articles || []).filter(a => etat(a) !== 'ok').length;
  const vis = (articles || []).filter(a => (filtre === 'tous' || etat(a) !== 'ok') && (a.nom + ' ' + (a.categorie || '')).toLowerCase().includes(q.toLowerCase()));
  return (<>
    <Bar titre="Stock" retour={retour} />
    <div className="page">
      <ChoixBoutique me={me} value={bq} onChange={setBq} tous />
      {p && bq !== 'tous' && <JournalRenouvellement notif={notif} />}
      {bq === 'tous' ? <VueDepots me={me} articles={articles} q={q} setQ={setQ} choisir={setBq} /> : <>
      <Cherche value={q} onChange={setQ} placeholder="Chercher un article ou une catégorie" />
      {articles && <div className="tabs" role="tablist">
        <button role="tab" aria-selected={filtre === 'tous'} className={filtre === 'tous' ? 'on' : ''} onClick={() => setFiltre('tous')}>Tous ({articles.length})</button>
        <button role="tab" aria-selected={filtre === 'bas'} className={filtre === 'bas' ? 'on' : ''} onClick={() => setFiltre('bas')}>À commander ({nbBas})</button>
      </div>}
      {articles === null && <div className="squelette" style={{ height: 180 }} aria-busy="true" />}
      {articles && !vis.length && <div className="card"><Vide Illus={Cartons} titre={filtre === 'bas' ? 'Rien à commander' : 'Aucun article'}>{filtre === 'bas' ? 'Tous vos articles sont au-dessus du seuil d\'alerte.' : 'Ajoutez vos articles pour suivre le stock.'}</Vide></div>}
      {vis.map(a => { const s = a.stock[bq] ?? 0, e = etat(a), max = Math.max(s, a.seuil_alerte * 3, 1); return (
        <article key={a.id} className="fiche">
          <div className="l1"><span className="pastille"><Icone n="reception" t={20} /></span>
            <div className="t"><b>{a.nom}</b><small>{a.categorie || 'Sans catégorie'}</small></div>
            <span className={'badge ' + e}>{e === 'ok' ? 'En stock' : e === 'bas' ? 'Stock bas' : 'Rupture'}</span></div>
          <div className="prix">{money(a.prix_vente, d)} <small className="muted" style={{ fontWeight: 600 }}>/ {a.unite}</small></div>
          <div><div className="mesure"><span>Quantité</span><b>{unite(s, a.unite)}</b></div><span className={'jauge ' + e} style={{ marginTop: 7 }}><i style={{ width: `${Math.max(4, s / max * 100)}%` }} /></span>
            <div className="mesure" style={{ marginTop: 6 }}><span>Alerte à</span><b>{a.seuil_alerte}</b></div>
            {a.renouv?.[bq]?.actif && <div className="mesure" style={{ marginTop: 6 }}><span>Chaque jour à {a.renouv[bq].heure}</span><b>remonte à {a.renouv[bq].cible}</b></div>}</div>
          <div className="row">
            <button className="btn petit" onClick={() => ouvrir('vente')}><Icone n="panier" t={18} />Vendre</button>
            {p && <button className="btn petit sec" onClick={() => setEdit({ a, q: s })}><Icone n="crayon" t={18} />Corriger</button>}
          </div>
        </article>); })}
      </>}
    </div>
    <Feuille onClose={() => setEdit(null)}>{edit && <>
      <h2>{edit.a.nom}</h2><p className="muted">Quantité réellement comptée dans cette boutique :</p>
      <div className="stepper"><button onClick={() => setEdit({ ...edit, q: Math.max(0, edit.q - 1) })} aria-label="Moins">−</button><input value={edit.q} inputMode="numeric" aria-label="Quantité" onChange={e => setEdit({ ...edit, q: Math.max(0, parseInt(e.target.value) || 0) })} /><button onClick={() => setEdit({ ...edit, q: edit.q + 1 })} aria-label="Plus">+</button></div>
      <button className="btn" onClick={enreg}>Enregistrer</button>
    </>}</Feuille>
  </>);
}

export { Login, Accueil, Mouvement, Stock, Raccourci, raccourcis, VueDepots, JournalRenouvellement, BandeauReseau };
