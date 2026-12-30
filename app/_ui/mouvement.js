'use client';
import { useState, useMemo } from 'react';
import { api, money, Bar, useArticles, ChoixBoutique, boutiqueDefaut, Cherche, Vide } from './base';
import { Feuille } from './anim';
import { Icone } from './icones';
import { Cartons } from './illus';
import { CaisseBandeau } from './supervision';
import { useBureau } from './bureau';
import { PhotoArticle, etatStock } from './stock';
import { BoutonScan } from './scanner';
import { garderVente, erreurReseau } from './horsligne';
import { BandeauReseau } from './e1';

// Vente et réception : grille d'articles en photos, panier à droite sur ordinateur, barre en bas sur téléphone
export function Mouvement({ me, notif, retour, type, sup, ouvrirControle, file }) {
  const [articles, load] = useArticles(notif);
  const bureau = useBureau();
  const [bq, setBq] = useState(boutiqueDefaut(me));
  const [q, setQ] = useState(''); const [cat, setCat] = useState(''); const [panier, setPanier] = useState({}); const [ouvert, setOuvert] = useState(false); const [busy, setBusy] = useState(false);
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
  // Scan d'un code-barres : l'article qui porte ce code s'ajoute au panier
  const parCode = code => {
    const a = (articles || []).find(x => x.code_barre && x.code_barre === code);
    if (!a) return { ok: false, titre: 'Aucun article avec ce code', texte: me.user.role === 'patron' ? 'Ajoutez ce code à l\'article dans « Articles et stock ».' : 'Demandez au responsable d\'ajouter ce code à l\'article.' };
    const n = (panier[a.id] || 0) + 1;
    if (vente && n > stockDe(a)) return { ok: false, titre: a.nom, texte: `Il n'y a que ${stockDe(a)} en stock.` };
    fixer(a, n);
    return { ok: true, titre: n > 1 ? `${a.nom} (${n})` : a.nom, texte: vente ? `${money(a.prix_vente, d)} · il en reste ${stockDe(a) - n} en stock` : `Stock actuel ${stockDe(a)}` };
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
  const cats = useMemo(() => [...new Set((articles || []).map(a => a.categorie).filter(Boolean))].sort(), [articles]);
  const vis = (articles || []).filter(a => (!cat || a.categorie === cat) && (a.nom + ' ' + (a.categorie || '') + ' ' + (a.code_barre || '')).toLowerCase().includes(q.toLowerCase()));
  const bloque = busy || !lignes.length || trop.length > 0 || (vente && sup?.verrouillee);
  const titreV = vente ? `Valider la vente · ${money(total, d)}` : `Ajouter au stock · ${nbArt} article(s)`;

  const panneau = <>
    <h2 className="h-ligne">{vente ? 'Panier du client' : 'Marchandise reçue'}<span className="compte">{nbArt} article(s)</span></h2>
    {!lignes.length && <p className="muted" style={{ padding: '18px 0' }}>{vente ? 'Touchez un article pour l\'ajouter au panier.' : 'Touchez ce que vous avez reçu.'}</p>}
    <div className="lignes-panier">{lignes.map(({ a, n }) => (
      <div key={a.id} className="ligne-p"><PhotoArticle a={a} t={42} /><div className="t"><b>{a.nom}</b><small>{vente ? `${n} × ${money(a.prix_vente, d)}` : `${stockDe(a)} → ${stockDe(a) + n} en stock`}</small></div>
        <span className="stp"><button onClick={() => fixer(a, n - 1)} aria-label="Moins">−</button><input value={n} inputMode="numeric" aria-label="Quantité" onChange={e => fixer(a, parseInt(e.target.value) || 0)} /><button onClick={() => ajouter(a)} aria-label="Plus">+</button></span></div>))}</div>
    <div className="pied-panier">
      {trop.map(l => <p key={l.a.id} className="erreur"><Icone n="non" t={18} />Il n'y a que {stockDe(l.a)} {l.a.nom} en stock.</p>)}
      {vente && sup?.verrouillee && <p className="erreur"><Icone n="non" t={18} />Caisse en pause : le superviseur doit valider sa présence.</p>}
      {vente ? <div className="total-vente"><span>Total à encaisser</span><b>{money(total, d)}</b></div> : lignes.length > 0 && <div className="hausse-stock"><span>Le stock augmente de</span><b>+{nbArt}</b></div>}
      <button className="btn" disabled={bloque} onClick={valider}><Icone n="ok" t={20} epais={2.4} />{busy ? 'Enregistrement…' : titreV}</button>
      {lignes.length > 0 && <button className="btn sec" onClick={() => { setPanier({}); setOuvert(false); }}>Vider</button>}
    </div>
  </>;

  return (<>
    <Bar titre={vente ? 'Nouvelle vente' : 'Réception'} retour={retour} />
    <div className="page caisse-p" style={{ paddingBottom: !bureau && lignes.length ? 190 : undefined }}>
      <div className="caisse-g">
        {vente && <BandeauReseau file={file} />}
        {vente && <CaisseBandeau sup={sup} ouvrir={ouvrirControle} />}
        <div className="barre-outils"><div className="ligne-cherche"><Cherche value={q} onChange={setQ} placeholder="Chercher un article" />
          <BoutonScan continu titre={vente ? 'Scanner un article' : 'Scanner un article reçu'} onCode={parCode} notif={notif} /></div><ChoixBoutique me={me} value={bq} onChange={changerBoutique} /></div>
        {cats.length > 1 && <div className="chips filtres"><button className={!cat ? 'on' : ''} onClick={() => setCat('')}>Tout</button>{cats.map(c => <button key={c} className={cat === c ? 'on' : ''} onClick={() => setCat(c)}>{c}</button>)}</div>}
        {articles === null ? <div className="squelette" style={{ height: 260 }} aria-busy="true" /> : !vis.length ?
          <div className="card"><Vide Illus={Cartons} titre={q ? 'Aucun article trouvé' : 'Aucun article pour le moment'}>{q ? 'Essayez un autre mot.' : me.user.role === 'patron' ? 'Ajoutez vos articles dans « Articles et stock ».' : 'Demandez au responsable d\'ajouter les articles.'}</Vide></div> :
          <div className="grille-art">{vis.map(a => { const s = stockDe(a), n = panier[a.id] || 0, e0 = etatStock(a, bq), e = e0 === 'ok' ? '' : e0; return (
            <button key={a.id} className={'carte-art' + (n ? ' choisi' : '') + (vente && s <= 0 ? ' vide' : '')} onClick={() => ajouter(a)} aria-label={`Ajouter un ${a.nom}`}>
              {n > 0 && <span className="nb">{vente ? n : '+' + n}</span>}
              <span className="im">{a.photo ? <img src={a.photo} alt="" /> : <span className="ini">{String(a.nom).trim()[0]?.toUpperCase()}</span>}</span>
              <b>{a.nom}</b>
              {vente ? <span className="px">{money(a.prix_vente, d)}<small className={e}>{s <= 0 ? ' · rupture' : ` · stock ${s}`}</small></span>
                : <span className={'px ' + e}>{s <= 0 ? 'rupture' : `stock ${s}`}</span>}
            </button>); })}</div>}
      </div>
      {bureau && <aside className="card panneau-caisse">{panneau}</aside>}
    </div>
    {!bureau && lignes.length > 0 && !ouvert && <div className="barre-caisse">
      <div><small>{nbArt} article(s)</small><b>{vente ? money(total, d) : `+${nbArt} en stock`}</b></div>
      <button onClick={() => setOuvert(true)}>{vente ? 'Voir le panier' : 'Voir la réception'}</button></div>}
    {!bureau && <Feuille onClose={() => setOuvert(false)}>{ouvert && panneau}</Feuille>}
  </>);
}
