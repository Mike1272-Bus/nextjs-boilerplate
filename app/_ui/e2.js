'use client';
import { LogoBoutique } from './profil';
import { useEffect, useState, useCallback } from 'react';
import { api, money, RAYONS, appliquerCouleurs, Bar, useArticles, ChoixBoutique, boutiqueDefaut, Vide } from './base';
import { Cartons } from './illus';
import { Feuille } from './anim';
import { Icone } from './icones';
import { BoutonScan } from './scanner';
function Articles({ me, notif, retour }) {
  const [articles, load] = useArticles(notif);
  const [f, setF] = useState(null);
  const vide = { nom: '', categorie: '', unite: 'pièce', prix_vente: '', prix_achat: '', seuil_alerte: 5, code_barre: '' };
  const cats = [...new Set((articles || []).map(a => a.categorie).filter(Boolean))];
  const rn0 = a => Object.fromEntries(me.boutiques.map(b => { const r = a?.renouv?.[b.id]; return [b.id, { actif: !!r?.actif, cible: r?.cible ?? '', heure: r?.heure || '08:00' }]; }));
  const save = async () => {
    try {
      const j = await api('article_save', f);
      // Renouvellement automatique : seulement les boutiques dont le réglage a changé
      const avant = rn0(f.id ? articles.find(a => a.id === f.id) : null);
      for (const b of me.boutiques) {
        const x = f.rn?.[b.id]; if (!x) continue;
        if (JSON.stringify(x) !== JSON.stringify(avant[b.id])) await api('article_renouvellement', { article_id: j.id, boutique_id: b.id, actif: x.actif, cible: x.cible, heure: x.heure });
      }
      notif(f.id ? 'Article modifié' : 'Article ajouté'); setF(null); load();
    } catch (e) { notif(e.message, 1); }
  };
  const setRn = (bid, k, v) => setF({ ...f, rn: { ...f.rn, [bid]: { ...f.rn[bid], [k]: v } } });
  const del = async () => { if (!confirm('Retirer cet article de la liste ?')) return; try { await api('article_delete', { id: f.id }); notif('Article retiré'); setF(null); load(); } catch (e) { notif(e.message, 1); } };
  return (<>
    <Bar titre="Mes articles" retour={retour} droite={<button onClick={() => setF({ ...vide, rn: rn0(null) })} aria-label="Ajouter"><Icone n="plus" t={20} /></button>} />
    <div className="page">
      <p className="muted">Ajoutez, modifiez ou retirez vos articles à tout moment. Ils apparaissent tout de suite chez vos vendeurs.</p>
      <div className="liste">
        {(articles || []).map(a => (
          <button key={a.id} className="item" onClick={() => setF({ ...a, prix_achat: a.prix_achat ?? '', code_barre: a.code_barre || '', rn: rn0(a) })}>
            <div className="t"><b>{a.nom}</b><small>{a.categorie ? a.categorie + ' · ' : ''}{money(a.prix_vente, me.entreprise.devise)} / {a.unite} · alerte à {a.seuil_alerte}{Object.values(a.renouv || {}).some(r => r.actif) ? ' · renouvelé chaque matin' : ''}</small></div><Icone n="chevron" t={18} className="chev" />
          </button>))}
        {articles && !articles.length && <Vide Illus={Cartons} titre="Aucun article">Touchez « Ajouter un article » pour créer le premier.</Vide>}
      </div>
      <button className="btn" onClick={() => setF({ ...vide, rn: rn0(null) })}>+ Ajouter un article</button>
    </div>
    <Feuille onClose={() => setF(null)}>{f && <>
      <h2>{f.id ? 'Modifier l\'article' : 'Nouvel article'}</h2>
      <label>Nom de l'article</label><input value={f.nom} onChange={e => setF({ ...f, nom: e.target.value })} placeholder="ex : Huile 1 L" />
      <label>Code-barres (facultatif)</label>
      <div className="ligne-cherche"><input value={f.code_barre || ''} onChange={e => setF({ ...f, code_barre: e.target.value.replace(/\s+/g, '') })} placeholder="Scannez ou tapez le code" inputMode="numeric" style={{ flex: 1, minWidth: 0 }} />
        <BoutonScan titre="Scanner le code de l'article" libelle="" className="btn-scan petit" onCode={code => { setF(x => ({ ...x, code_barre: code })); notif('Code-barres lu : ' + code); return { ok: true, titre: code }; }} notif={notif} /></div>
      <label>Catégorie (facultatif)</label><input value={f.categorie || ''} onChange={e => setF({ ...f, categorie: e.target.value })} list="cats" placeholder="ex : Alimentation, Robes…" /><datalist id="cats">{cats.map(c => <option key={c} value={c} />)}</datalist>
      <div className="row"><div><label>Prix de vente ({me.entreprise.devise || 'FC'})</label><input value={f.prix_vente} inputMode="decimal" onChange={e => setF({ ...f, prix_vente: e.target.value })} placeholder="0" /></div>
        <div><label>Unité</label><input value={f.unite} onChange={e => setF({ ...f, unite: e.target.value })} list="unites" /><datalist id="unites">{['pièce', 'carton', 'sac', 'kg', 'litre', 'boîte', 'paire'].map(u => <option key={u} value={u} />)}</datalist></div></div>
      <div className="row"><div><label>Prix d'achat ({me.entreprise.devise || 'FC'}, facultatif)</label><input value={f.prix_achat} inputMode="decimal" onChange={e => setF({ ...f, prix_achat: e.target.value })} /></div>
        <div><label>Alerte quand il reste</label><input value={f.seuil_alerte} inputMode="numeric" onChange={e => setF({ ...f, seuil_alerte: e.target.value })} /></div></div>
      <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--ligne)' }}>
        <h2 style={{ fontSize: 16 }}>Renouvellement automatique</h2>
        <p className="muted" style={{ marginTop: 4 }}>Chaque matin, le stock remonte tout seul à la quantité prévue (ex. 30 restants → 240 : le système ajoute 210). Il ne retire jamais rien.</p>
        {me.boutiques.map(b => { const x = f.rn?.[b.id] || { actif: false, cible: '', heure: '08:00' }; return (
          <div key={b.id} style={{ marginTop: 12 }}>
            {me.boutiques.length > 1 && <b style={{ display: 'block', marginBottom: 6 }}>{b.nom}</b>}
            <div className="chips">{[[false, 'Désactivé'], [true, 'Activé']].map(([v, l]) => <button key={l} type="button" className={x.actif === v ? 'on' : ''} onClick={() => setRn(b.id, 'actif', v)}>{l}</button>)}</div>
            {x.actif && <div className="row"><div><label>Stock prévu chaque matin</label><input value={x.cible} inputMode="numeric" onChange={e => setRn(b.id, 'cible', e.target.value.replace(/\D/g, ''))} placeholder="ex : 240" /></div>
              <div><label>Heure</label><input type="time" value={x.heure} onChange={e => setRn(b.id, 'heure', e.target.value || '08:00')} /></div></div>}
          </div>); })}
      </div>
      <div style={{ height: 16 }} /><button className="btn" onClick={save}>Enregistrer</button>
      {f.id && <><div style={{ height: 10 }} /><button className="btn rouge" onClick={del}>Retirer l'article</button></>}
    </>}</Feuille>
  </>);
}

// Classement des vendeurs / serveurs : pour primer celui qui vend le plus et repérer le service de nuit
function ClassementVendeurs({ r, d, periode }) {
  const max = Math.max(1, ...r.serveurs.map(v => v.total));
  const nuitTotal = r.serveurs.reduce((s, v) => s + v.nuit, 0);
  const champion = r.serveurs[0]?.total > 0 ? r.serveurs[0] : null;
  const roiNuit = nuitTotal > 0 ? [...r.serveurs].sort((a, b) => b.nuit - a.nuit)[0] : null;
  return (
    <div className="card classement">
      <h2>Classement des vendeurs</h2>
      <p className="muted">{periode === 'jour' ? 'Aujourd\'hui' : periode === 'mois' ? 'Sur 30 jours' : 'Sur 7 jours'}, selon le montant vendu par chacun.</p>
      {champion && <div className="champion"><span className="medaille">1</span><div className="t"><small>À primer</small><b>{champion.nom}</b><span>{money(champion.total, d)} · {champion.nb} article(s)</span></div></div>}
      <div className="list">{r.serveurs.map((v, i) => (
        <div key={v.id} className="item">
          <span className={'rang' + (i < 3 && v.total > 0 ? ' top' : '')}>{i + 1}</span>
          <div className="t"><b>{v.nom}</b>
            <small>{v.total > 0 ? `${v.nb} article(s) · ${v.ventes} vente(s)${v.nuit > 0 ? ` · nuit ${money(v.nuit, d)}` : ''}` : 'Aucune vente sur la période'}</small>
            <span className="jauge"><i style={{ width: `${v.total ? Math.max(3, v.total / max * 100) : 0}%` }} /></span></div>
          <div className={'qte' + (v.total ? '' : ' zero')}>{money(v.total, d)}</div>
        </div>))}</div>
      {roiNuit && <p className="muted" style={{ marginTop: 10 }}>Service de nuit (0h à 6h) : <b>{roiNuit.nom}</b> a vendu le plus, avec {money(roiNuit.nuit, d)}.</p>}
    </div>
  );
}

function Rapport({ me, notif, retour }) {
  const [periode, setPeriode] = useState('jour'); const [r, setR] = useState(null);
  const d = me.entreprise.devise;
  useEffect(() => { setR(null); api('rapport', { periode }).then(j => setR(j.rapport)).catch(e => notif(e.message, 1)); }, [periode, notif]);
  const envoyer = async () => { try { const j = await api('rapport_envoyer', { periode }); notif(j.envoye ? 'Compte rendu envoyé sur WhatsApp' : 'WhatsApp n\'est pas encore activé : utilisez « PDF ».', !j.envoye); } catch (e) { notif(e.message, 1); } };
  const best = r && [...r.parBoutique].sort((a, b) => b.total - a.total)[0];
  return (<>
    <Bar titre="Compte rendu" retour={retour} />
    <div className="page">
      <div className="tabs noprint"><button className={periode === 'jour' ? 'on' : ''} onClick={() => setPeriode('jour')}>Aujourd'hui</button><button className={periode === 'semaine' ? 'on' : ''} onClick={() => setPeriode('semaine')}>7 jours</button><button className={periode === 'mois' ? 'on' : ''} onClick={() => setPeriode('mois')}>30 jours</button></div>
      {!r ? <p className="empty">Chargement…</p> : <>
        <div className="card"><div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 8 }}><LogoBoutique me={me} t={40} /><b>{me.entreprise.nom}</b></div><p className="muted">Ventes {periode === 'jour' ? 'du jour' : periode === 'mois' ? 'des 30 derniers jours' : 'des 7 derniers jours'}</p><p className="big">{money(r.total, d)}</p>{best && best.total > 0 && <p className="muted">Meilleure boutique : <b>{best.nom}</b></p>}</div>
        <div className="card"><h2>Par boutique</h2><div className="list">{r.parBoutique.map(b => <div key={b.id} className="item"><div className="t"><b>{b.nom}</b><small>{b.nb} article(s) vendu(s)</small><span className="jauge"><i style={{ width: `${r.total ? Math.max(3, b.total / Math.max(...r.parBoutique.map(x => x.total)) * 100) : 3}%` }} /></span></div><div className="qte">{money(b.total, d)}</div></div>)}</div></div>
        {r.serveurs && r.serveurs.length > 0 && <ClassementVendeurs r={r} d={d} periode={periode} />}
        {r.meilleurs.length > 0 && <div className="card"><h2>Les plus vendus</h2><div className="list">{r.meilleurs.map(m => <div key={m.nom} className="item"><div className="t"><b>{m.nom}</b></div><div className="qte">{m.quantite}</div></div>)}</div></div>}
        <div className="card"><h2>À commander</h2>{r.bas.length ? <div className="list">{r.bas.map((b, i) => <div key={i} className="item"><div className="t"><b>{b.article}</b><small>{b.boutique}</small></div><div className="qte bas">{b.quantite}</div></div>)}</div> : <p className="muted">Aucune rupture.</p>}</div>
        <div className="row noprint"><button className="btn sec" onClick={() => window.print()}>Enregistrer en PDF</button><button className="btn" onClick={envoyer}>Envoyer sur WhatsApp</button></div>
      </>}
    </div>
  </>);
}

function Historique({ me, notif, retour }) {
  const [m, setM] = useState(null); const [sel, setSel] = useState(null); const [busy, setBusy] = useState(false);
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
  const lib = { vente: 'Vente', reception: 'Réception', correction: 'Correction', renouvellement: 'Renouvellement auto' };
  return (<>
    <Bar titre="Historique" retour={retour} />
    <div className="page"><div className="liste">
      {p && <p className="muted">Une erreur de vente ? Touchez la vente pour l'annuler (7 jours maximum).</p>}
      {m === null ? <p className="empty">Chargement…</p> : !m.length ? <Vide Illus={Cartons} titre="Aucune opération">Les ventes et réceptions apparaîtront ici.</Vide> : m.map(x => {
        const contenu = <><div className="t"><b style={x.annule_le ? { textDecoration: 'line-through', opacity: .55 } : null}>{lib[x.type]} · {x.articles?.nom}</b>
          <small>{x.annule_le ? 'Annulée · ' : ''}{new Date(x.created_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })} · {x.type === 'renouvellement' ? `${x.quantite_avant} → ${x.quantite_apres} · système · ${nomB(x.boutique_id)}` : `${nomB(x.boutique_id)} · ${x.utilisateurs?.nom || ''}`}</small></div>
          <div className="qte" style={x.annule_le ? { textDecoration: 'line-through', opacity: .55 } : null}>{x.type === 'vente' ? '−' : x.quantite > 0 ? '+' : ''}{x.quantite}</div></>;
        return annulable(x) ? <button key={x.id} className="item" onClick={() => setSel(x)}>{contenu}</button> : <div key={x.id} className="item">{contenu}</div>;
      })}
    </div></div>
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

export { Articles, Rapport, Historique };
