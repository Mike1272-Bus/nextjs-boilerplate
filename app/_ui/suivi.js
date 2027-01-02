'use client';
import { useEffect, useState, useCallback, useMemo } from 'react';
import { api, money, Bar, Vide, useArticles } from './base';
import { Cartons } from './illus';
import { Feuille } from './anim';
import { Icone, Icone3D, IconePDF } from './icones';
import { useBureau } from './bureau';
import { PhotoArticle } from './stock';
import { BandeWhatsApp, LogoWhatsApp } from './optionwa';

// Petit graphique en barres (la dernière ou la plus haute est mise en avant)
export function Barres({ valeurs, etiquettes, fort, format, haut = 150 }) {
  const mx = Math.max(1, ...valeurs);
  return <div className="barres-h" style={{ height: haut }}>{valeurs.map((v, i) => <div key={i} className={'col-h' + (i === fort ? ' fort' : '')}>
    {i === fort && format && <b>{format(v)}</b>}<i style={{ height: `${Math.max(4, v / mx * 100)}%` }} /><small>{etiquettes[i]}</small></div>)}</div>;
}
export function Jauges({ lignes }) {
  const mx = Math.max(1, ...lignes.map(l => l[1]));
  return <div className="jauges">{lignes.map(([n, v, t]) => <div key={n} className="jg"><div className="jg-t"><span>{n}</span><b>{t}</b></div><span className="jauge-d"><i style={{ width: `${Math.max(3, v / mx * 100)}%` }} /></span></div>)}</div>;
}
const jourCourt = iso => new Date(iso + 'T12:00:00').toLocaleDateString('fr-FR', { weekday: 'short' }).replace('.', '');
const memeJour = (a, b) => new Date(a).toDateString() === new Date(b).toDateString();

// ---------- Historique ----------
const LIB = { vente: 'Vente', reception: 'Réception', correction: 'Correction', renouvellement: 'Renouvellement auto' };
const TON = { vente: 'v', reception: 'r', correction: 'c', renouvellement: 'r' };
export function Historique({ me, notif, retour }) {
  const bureau = useBureau();
  const [m, setM] = useState(null); const [sel, setSel] = useState(null); const [busy, setBusy] = useState(false);
  const [filtre, setFiltre] = useState('tout'); const [bqF, setBqF] = useState('');
  const [articles] = useArticles(notif);
  const photos = useMemo(() => Object.fromEntries((articles || []).map(a => [a.id, a])), [articles]);
  const p = me.user.role === 'patron', d = me.entreprise.devise;
  const load = useCallback(() => api('historique').then(j => setM(j.mouvements)).catch(e => notif(e.message, 1)), [notif]);
  useEffect(() => { load(); }, [load]);
  const recente = x => Date.now() - new Date(x.created_at).getTime() < 7 * 864e5;
  const annulable = x => p && x.type === 'vente' && !x.annule_le && recente(x);
  const annuler = async () => {
    setBusy(true);
    try { await api('vente_annuler', { id: sel.id }); notif('Vente annulée, le stock est revenu'); setSel(null); load(); }
    catch (e) { notif(e.message, 1); } finally { setBusy(false); }
  };
  const nomB = id => me.boutiques.find(b => b.id === id)?.nom || '';
  const tous = m || [];
  const vis = tous.filter(x => (!bqF || x.boutique_id === bqF) && (filtre === 'tout' || (filtre === 'annulee' ? !!x.annule_le : x.type === filtre && !x.annule_le)));
  const auj = tous.filter(x => memeJour(x.created_at, Date.now()));
  const ventesAuj = auj.filter(x => x.type === 'vente' && !x.annule_le);
  const recAuj = auj.filter(x => x.type === 'reception');
  const annAuj = auj.filter(x => x.annule_le);
  const corrAuj = auj.filter(x => x.type === 'correction');
  const heures = [...Array(13)].map((_, i) => i + 7);
  const parHeure = heures.map(h => ventesAuj.filter(x => new Date(x.created_at).getHours() === h).reduce((t, x) => t + x.quantite, 0));
  const hFort = parHeure.indexOf(Math.max(...parHeure));
  const vendeurs = Object.values(ventesAuj.reduce((o, x) => { const n = x.utilisateurs?.nom || '—'; (o[n] ||= [n, 0, 0])[1] += Number(x.montant || 0); o[n][2]++; return o; }, {})).sort((a, b) => b[1] - a[1]);
  const entre = recAuj.reduce((t, x) => t + x.quantite, 0), sorti = ventesAuj.reduce((t, x) => t + x.quantite, 0);
  const signe = x => x.type === 'vente' ? '−' + x.quantite : x.type === 'reception' ? '+' + x.quantite : (x.quantite_avant != null ? `${x.quantite_avant} → ${x.quantite_apres}` : (x.quantite > 0 ? '+' : '') + x.quantite);
  const couleur = x => x.annule_le ? '' : x.type === 'vente' ? 'moins' : x.type === 'reception' ? 'plus' : '';
  const heure = x => new Date(x.created_at).toLocaleString('fr-FR', memeJour(x.created_at, Date.now()) ? { timeStyle: 'short' } : { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const filtres = [['tout', 'Tout'], ['vente', 'Ventes'], ['reception', 'Réceptions'], ['correction', 'Corrections'], ['annulee', 'Annulées']];
  return (<>
    <Bar titre="Historique" retour={retour} />
    <div className="page histo-p">
      <div className="barre-outils"><div className="chips filtres">{filtres.map(([k, l]) => <button key={k} className={filtre === k ? 'on' : ''} onClick={() => setFiltre(k)}>{l}</button>)}</div>
        {p && me.boutiques.length > 1 && <div className="chips filtres droite"><button className={!bqF ? 'on' : ''} onClick={() => setBqF('')}>Toutes les boutiques</button>{me.boutiques.map(b => <button key={b.id} className={bqF === b.id ? 'on' : ''} onClick={() => setBqF(b.id)}>{b.nom}</button>)}</div>}</div>
      {!bureau && m && <div className="minis"><div className="carte-mini"><Icone3D n="vente" t={32} /><span><b>{ventesAuj.length}</b><small>ventes</small></span></div><div className="carte-mini"><Icone3D n="reception" t={32} ton="ok" /><span><b>{recAuj.length}</b><small>réceptions</small></span></div><div className="carte-mini dan"><Icone3D n="rupture" t={32} ton={annAuj.length ? 'dan' : undefined} /><span><b>{annAuj.length}</b><small>annulée(s)</small></span></div></div>}
      <div className="deux-col">
        <div className="col-g">
          {m === null ? <div className="squelette" style={{ height: 260 }} /> : !vis.length ? <div className="card"><Vide Illus={Cartons} titre="Aucune opération">Les ventes et réceptions apparaîtront ici.</Vide></div> :
            bureau ? <div className="card tableau-stock"><table><thead><tr><th>Heure</th><th>Opération</th><th>Article</th><th className="num">Quantité</th><th className="num">Montant</th><th>Par</th><th /></tr></thead>
              <tbody>{vis.map(x => <tr key={x.id}><td className="muted">{heure(x)}</td><td><span className={'op ' + (x.annule_le ? 'a' : TON[x.type])}>{x.annule_le ? 'Annulée' : LIB[x.type]}</span></td>
                <td><span className="art"><PhotoArticle a={photos[x.article_id] || { nom: x.articles?.nom }} t={38} /><b className={x.annule_le ? 'barre' : ''}>{x.articles?.nom}</b></span></td>
                <td className={'num q-h ' + couleur(x)}>{signe(x)}</td><td className="num">{x.type === 'vente' ? money(x.montant, d) : '—'}</td>
                <td>{x.type === 'renouvellement' ? 'système' : x.utilisateurs?.nom || ''}<small className="sous">{nomB(x.boutique_id)}</small></td>
                <td>{annulable(x) && <button className="lien" onClick={() => setSel(x)}>Annuler</button>}</td></tr>)}</tbody></table></div>
            : <div className="liste">{vis.map(x => <div key={x.id} className="ligne-h"><PhotoArticle a={photos[x.article_id] || { nom: x.articles?.nom }} t={42} />
                <div className="t"><b className={x.annule_le ? 'barre' : ''}>{x.articles?.nom}</b><span className={'op ' + (x.annule_le ? 'a' : TON[x.type])}>{x.annule_le ? 'Annulée' : LIB[x.type]}</span><small> {heure(x)}</small></div>
                <div className={'q-h ' + couleur(x)}>{signe(x)}{x.type === 'vente' && <small>{money(x.montant, d)}</small>}{annulable(x) && <button className="lien" onClick={() => setSel(x)}>Annuler</button>}</div></div>)}</div>}
        </div>
        {bureau && <div className="col-d">
          <div className="card"><h2>Aujourd'hui</h2>
            <div className="it"><Icone3D n="vente" t={34} /><span className="t"><b>{ventesAuj.length} vente(s)</b><small>{money(ventesAuj.reduce((t, x) => t + Number(x.montant || 0), 0), d)} encaissés</small></span></div>
            <div className="it"><Icone3D n="reception" t={34} ton="ok" /><span className="t"><b>{recAuj.length} réception(s)</b><small>+{entre} article(s) en stock</small></span></div>
            <div className="it"><Icone3D n="alerte" t={34} ton="att" /><span className="t"><b>{corrAuj.length} correction(s)</b><small>quantités changées à la main</small></span></div>
            <div className="it"><Icone3D n="rupture" t={34} ton={annAuj.length ? 'dan' : undefined} /><span className="t"><b>{annAuj.length} vente(s) annulée(s)</b><small>{money(annAuj.reduce((t, x) => t + Number(x.montant || 0), 0), d)}</small></span></div></div>
          {p && <div className="card astuce"><h2><span className="ic3"><Icone n="aide" t={18} /></span>Une erreur de vente ?</h2><p>Cliquez sur « Annuler » à côté de la vente. Le stock revient tout seul. Possible pendant 7 jours.</p></div>}
        </div>}
      </div>
      {bureau && m && <div className="trois-col">
        <div className="card"><h2 className="h-ligne">Ventes par heure<span className="compte">aujourd'hui</span></h2><Barres valeurs={parHeure} etiquettes={heures.map(h => h + 'h')} fort={Math.max(...parHeure) ? hFort : -1} format={v => v} haut={140} /></div>
        <div className="card"><h2>Ventes par vendeur</h2>{vendeurs.length ? <Jauges lignes={vendeurs.map(([n, v, k]) => [n, v, `${money(v, d)} · ${k} vente(s)`])} /> : <p className="muted">Aucune vente aujourd'hui.</p>}</div>
        <div className="card"><h2>Stock entré et sorti</h2><Jauges lignes={[['Entré', entre, `+${entre} article(s)`], ['Sorti', sorti, `−${sorti} article(s)`]]} /></div>
      </div>}
    </div>
    <Feuille onClose={() => setSel(null)}>{sel && <>
      <h2>Annuler cette vente ?</h2>
      <p><b>{sel.quantite} × {sel.articles?.nom}</b> · {money(sel.montant, d)}</p>
      <p className="muted">{new Date(sel.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · {nomB(sel.boutique_id)} · {sel.utilisateurs?.nom || ''}</p>
      <p className="muted">Le stock revient ({sel.quantite} de plus) et le montant sort de la caisse. La vente reste visible, barrée, dans l'historique.</p>
      <div style={{ height: 14 }} /><button className="btn rouge" disabled={busy} onClick={annuler}>{busy ? 'Annulation…' : 'Oui, annuler la vente'}</button>
      <div style={{ height: 10 }} /><button className="btn sec" onClick={() => setSel(null)}>Garder la vente</button>
    </>}</Feuille>
  </>);
}

// ---------- Compte rendu ----------
export function Rapport({ me, notif, retour, recharger }) {
  const bureau = useBureau();
  const [periode, setPeriode] = useState('jour'); const [r, setR] = useState(null); const [t, setT] = useState(null); const [texte, setTexte] = useState('');
  const d = me.entreprise.devise;
  useEffect(() => { setR(null); api('rapport', { periode }).then(j => { setR(j.rapport); setTexte(j.texte || ''); }).catch(e => notif(e.message, 1)); }, [periode, notif]);
  useEffect(() => { api('tableau').then(setT).catch(() => {}); }, []);
  // Partager soi-même le compte rendu sur WhatsApp : gratuit, ouvre WhatsApp avec le texte prêt
  const partager = () => { if (texte) window.open('https://wa.me/?text=' + encodeURIComponent(texte), '_blank', 'noopener'); };
  const libP = periode === 'jour' ? 'du jour' : periode === 'mois' ? 'des 30 derniers jours' : 'des 7 derniers jours';
  const evol = periode === 'jour' && t?.hier?.total ? Math.round((t.aujourdhui.total - t.hier.total) / t.hier.total * 100) : null;
  const ph = id => r?.photos?.[id];
  const nbRupt = r ? r.bas.filter(b => b.quantite <= 0).length : 0;
  return (<>
    <Bar titre="Compte rendu" retour={retour} />
    <div className="page cr-p">
      <p className="sous-titre-page">{me.entreprise.nom} · {new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</p>
      <div className="barre-outils noprint"><div className="tabs"><button className={periode === 'jour' ? 'on' : ''} onClick={() => setPeriode('jour')}>Aujourd'hui</button><button className={periode === 'semaine' ? 'on' : ''} onClick={() => setPeriode('semaine')}>7 jours</button><button className={periode === 'mois' ? 'on' : ''} onClick={() => setPeriode('mois')}>30 jours</button></div>
        <span className="outils-d"><button className="btn sec petit" onClick={() => window.print()}><IconePDF t={20} />{bureau ? 'Enregistrer en PDF' : 'PDF'}</button><button className="btn sec petit" onClick={partager} disabled={!texte}><LogoWhatsApp t={19} />{bureau ? 'Envoyer sur WhatsApp' : 'Envoyer'}</button></span></div>
      {!r ? <div className="squelette" style={{ height: 300 }} /> : <>
        <div className="kpis-cr">
          <div className="kpi-cr fonce"><span className="l"><span className="ic3"><Icone n="argent" t={18} /></span>Total des ventes</span><b>{money(r.total, d)}</b><small>{evol !== null ? <><em>{evol >= 0 ? '+' : ''}{evol} %</em> par rapport à hier</> : `ventes ${libP}`}</small></div>
          <div className="kpi-cr"><span className="l"><span className="ic3"><Icone n="vente" t={18} /></span>Articles vendus</span><b>{r.nb_articles ?? '—'}</b><small>{r.nb_ventes ?? 0} vente(s)</small></div>
          <div className="kpi-cr"><span className="l"><span className="ic3 ok"><Icone n="hausse" t={18} /></span>Bénéfice estimé</span><b>{r.benefice != null ? money(r.benefice, d) : '—'}</b><small>{r.benefice != null ? 'prix de vente moins prix d\'achat' : 'ajoutez les prix d\'achat'}</small></div>
          <div className="kpi-cr"><span className="l"><span className="ic3 att"><Icone n="alerte" t={18} /></span>À commander</span><b className="orange">{r.bas.length}</b><small>{nbRupt ? `dont ${nbRupt} en rupture` : 'aucune rupture'}</small></div>
        </div>
        {me.user?.role === 'patron' && <BandeWhatsApp me={me} notif={notif} recharger={recharger} />}
        <div className="trois-col">
          <div className="card"><h2>Par boutique</h2><Jauges lignes={r.parBoutique.map(b => [b.nom, b.total, money(b.total, d)])} />
            {r.serveurs?.length > 0 && <><h2 style={{ marginTop: 14 }}>Classement des vendeurs</h2>{r.serveurs.map((v, i) => <div key={v.id} className="rk"><span className={'n' + (i === 0 && v.total > 0 ? ' or' : '')}>{i + 1}</span><div className="t"><b>{v.nom}</b><small>{v.ventes} vente(s) · {v.nb} article(s)</small></div><b>{money(v.total, d)}</b></div>)}</>}</div>
          <div className="card"><h2>Les plus vendus</h2>{r.meilleurs.length ? r.meilleurs.map(x => <div key={x.nom} className="rk"><PhotoArticle a={{ nom: x.nom, photo: ph(x.article_id) }} t={40} /><div className="t"><b>{x.nom}</b><small>{x.quantite} vendu(s)</small></div>{x.montant != null && <b>{money(x.montant, d)}</b>}</div>) : <p className="muted">Pas encore de vente sur cette période.</p>}</div>
          <div className="card"><h2>À commander</h2>{r.bas.length ? r.bas.map((b, i) => <div key={i} className="rk"><PhotoArticle a={{ nom: b.article, photo: ph(b.article_id) }} t={40} /><div className="t"><b>{b.article}</b><small>{b.boutique} · {b.quantite} en stock</small></div><span className={'badge ' + (b.quantite <= 0 ? 'zero' : 'bas')}>{b.quantite <= 0 ? 'Rupture' : 'À commander'}</span></div>) : <p className="muted">Aucun article à commander.</p>}</div>
        </div>
        {t?.serie && <div className="card"><h2 className="h-ligne">Ventes des 7 derniers jours<span className="compte">{money(t.semaine, d)}</span></h2><Barres valeurs={t.serie.map(x => x.total)} etiquettes={t.serie.map((x, i) => i === 6 ? 'auj.' : jourCourt(x.date))} fort={6} format={v => money(v, d)} haut={bureau ? 170 : 130} /></div>}
      </>}
    </div>
  </>);
}
