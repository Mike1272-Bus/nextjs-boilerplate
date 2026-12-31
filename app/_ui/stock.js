'use client';
import { useState, useMemo } from 'react';
import { api, money, Bar, useArticles, ChoixBoutique, boutiqueDefaut, Cherche, Vide, unite } from './base';
import { Feuille } from './anim';
import { Icone, Icone3D } from './icones';
import { Cartons } from './illus';
import { compresser } from './profil';
import { VueDepots, JournalRenouvellement } from './e1';
import { useBureau } from './bureau';
import { BoutonScan } from './scanner';

export const UNITES = ['pièce', 'bouteille', 'boîte', 'paquet', 'sachet', 'pot', 'coffret', 'carton', 'casier', 'sac', 'douzaine', 'paire', 'rouleau', 'mètre', 'kg', 'g', 'litre', 'ml'];

// Photo de l'article, ou sa première lettre quand il n'y en a pas
export function PhotoArticle({ a, t = 44 }) {
  return a?.photo ? <span className="ph-art" style={{ width: t, height: t }}><img src={a.photo} alt="" /></span>
    : <span className="ph-art ini" style={{ width: t, height: t, fontSize: Math.round(t * .4) }}>{String(a?.nom || '?').trim()[0]?.toUpperCase()}</span>;
}

export const etatStock = (a, bq) => { const s = a.stock?.[bq] ?? 0; return s <= 0 ? 'zero' : s <= a.seuil_alerte ? 'bas' : 'ok'; };
const LIB = { ok: 'En stock', bas: 'À commander', zero: 'Rupture' };

// Fiche d'un article (ajout ou modification) : photo facultative, unité, prix, alerte, quantité de départ, renouvellement
export function FicheArticle({ me, f, setF, articles, bq, notif, recharger }) {
  const [busy, setBusy] = useState(false);
  const cats = [...new Set((articles || []).map(a => a.categorie).filter(Boolean))];
  const d = me.entreprise.devise || 'FC';
  const rn0 = a => Object.fromEntries(me.boutiques.map(b => { const r = a?.renouv?.[b.id]; return [b.id, { actif: !!r?.actif, cible: r?.cible ?? '', heure: r?.heure || '08:00' }]; }));
  const photo = async e => { const fl = e.target.files?.[0]; if (!fl) return; try { setF({ ...f, photo: await compresser(fl, 'logo'), photoChangee: true }); } catch { notif('Photo illisible, choisissez-en une autre.', 1); } };
  const save = async () => {
    setBusy(true);
    try {
      const { rn, photoChangee, stock, renouv, quantite, ...art } = f;
      if (!photoChangee) delete art.photo;
      const j = await api('article_save', art);
      if (!f.id && quantite !== '' && quantite != null && bq && bq !== 'tous') await api('inventaire', { boutique_id: bq, article_id: j.id, quantite: Math.max(0, parseInt(quantite) || 0) });
      const avant = rn0(f.id ? articles.find(a => a.id === f.id) : null);
      for (const b of me.boutiques) { const x = rn?.[b.id]; if (x && JSON.stringify(x) !== JSON.stringify(avant[b.id])) await api('article_renouvellement', { article_id: j.id, boutique_id: b.id, actif: x.actif, cible: x.cible, heure: x.heure }); }
      notif(f.id ? 'Article modifié' : 'Article ajouté'); setF(null); recharger();
    } catch (e) { notif(e.message, 1); } finally { setBusy(false); }
  };
  const del = async () => { if (!confirm('Retirer cet article de la liste ?')) return; try { await api('article_delete', { id: f.id }); notif('Article retiré'); setF(null); recharger(); } catch (e) { notif(e.message, 1); } };
  const setRn = (bid, k, v) => setF({ ...f, rn: { ...f.rn, [bid]: { ...f.rn[bid], [k]: v } } });
  return <Feuille onClose={() => setF(null)}>{f && <>
    <h2>{f.id ? 'Modifier l\'article' : 'Nouvel article'}</h2>
    <div className="photo-choix"><PhotoArticle a={f} t={72} /><div><label className="btn petit sec fichier"><Icone n="photo" t={18} />{f.photo ? 'Changer la photo' : 'Ajouter une photo'}<input type="file" accept="image/*" onChange={photo} hidden /></label>
      <small className="muted">Facultatif. Une vraie photo aide les vendeurs à trouver l'article.</small>{f.photo && <button type="button" className="lien" onClick={() => setF({ ...f, photo: null, photoChangee: true })}>Retirer la photo</button>}</div></div>
    <label>Nom de l'article</label><input value={f.nom} onChange={e => setF({ ...f, nom: e.target.value })} placeholder="ex : Huile 1 L" />
    <label>Code-barres (facultatif)</label>
    <div className="ligne-cherche"><input value={f.code_barre || ''} onChange={e => setF({ ...f, code_barre: e.target.value.replace(/\s+/g, '') })} placeholder="Scannez ou tapez le code" inputMode="numeric" style={{ flex: 1, minWidth: 0 }} />
      <BoutonScan titre="Scanner le code de l'article" libelle="" className="btn-scan petit" onCode={code => { setF(x => ({ ...x, code_barre: code })); notif('Code-barres lu : ' + code); return { ok: true, titre: code }; }} notif={notif} /></div>
    <label>Catégorie (facultatif)</label><input value={f.categorie || ''} onChange={e => setF({ ...f, categorie: e.target.value })} list="cats" placeholder="ex : Boissons, Épicerie…" /><datalist id="cats">{cats.map(c => <option key={c} value={c} />)}</datalist>
    <label>Unité</label><div className="chips unites">{UNITES.map(u => <button key={u} type="button" className={f.unite === u ? 'on' : ''} onClick={() => setF({ ...f, unite: u })}>{u}</button>)}</div>
    <div className="row"><div><label>Prix d'achat ({d}, facultatif)</label><input value={f.prix_achat ?? ''} inputMode="decimal" onChange={e => setF({ ...f, prix_achat: e.target.value })} /></div>
      <div><label>Prix de vente ({d})</label><input value={f.prix_vente} inputMode="decimal" onChange={e => setF({ ...f, prix_vente: e.target.value })} placeholder="0" /></div></div>
    <div className="row"><div><label>Alerte quand il reste</label><input value={f.seuil_alerte} inputMode="numeric" onChange={e => setF({ ...f, seuil_alerte: e.target.value })} /></div>
      {!f.id && bq && bq !== 'tous' ? <div><label>Quantité en stock maintenant</label><input value={f.quantite ?? ''} inputMode="numeric" onChange={e => setF({ ...f, quantite: e.target.value.replace(/\D/g, '') })} placeholder="ex : 24" /></div> : <div />}</div>
    <div style={{ marginTop: 18, paddingTop: 14, borderTop: '1px solid var(--ligne)' }}>
      <h2 style={{ fontSize: 16 }}>Renouvellement automatique</h2>
      <p className="muted" style={{ marginTop: 4 }}>Chaque matin, le stock remonte tout seul à la quantité prévue. Il ne retire jamais rien.</p>
      {me.boutiques.map(b => { const x = f.rn?.[b.id] || { actif: false, cible: '', heure: '08:00' }; return (
        <div key={b.id} style={{ marginTop: 12 }}>
          {me.boutiques.length > 1 && <b style={{ display: 'block', marginBottom: 6 }}>{b.nom}</b>}
          <div className="chips">{[[false, 'Désactivé'], [true, 'Activé']].map(([v, l]) => <button key={l} type="button" className={x.actif === v ? 'on' : ''} onClick={() => setRn(b.id, 'actif', v)}>{l}</button>)}</div>
          {x.actif && <div className="row"><div><label>Stock prévu chaque matin</label><input value={x.cible} inputMode="numeric" onChange={e => setRn(b.id, 'cible', e.target.value.replace(/\D/g, ''))} placeholder="ex : 240" /></div>
            <div><label>Heure</label><input type="time" value={x.heure} onChange={e => setRn(b.id, 'heure', e.target.value || '08:00')} /></div></div>}
        </div>); })}
    </div>
    <div className="pied-fiche"><button className="btn" disabled={busy} onClick={save}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button></div>
    {f.id && <><div style={{ height: 10 }} /><button className="btn rouge" onClick={del}>Retirer l'article</button></>}
  </>}</Feuille>;
}

// Case quantité dans la ligne : − / nombre / +, puis « Enregistrer » quand le nombre a changé
function Quantite({ a, bq, peut, notif, recharger, etat: e0 }) {
  const etat = e0 === 'ok' ? '' : e0;
  const s = a.stock?.[bq] ?? 0; const [v, setV] = useState(null); const [busy, setBusy] = useState(false);
  const q = v ?? s, change = v !== null && v !== s;
  const enreg = async () => { setBusy(true); try { await api('inventaire', { boutique_id: bq, article_id: a.id, quantite: q }); notif('Quantité enregistrée'); setV(null); recharger(); } catch (e) { notif(e.message, 1); } finally { setBusy(false); } };
  if (!peut) return <b className={'q-lue ' + etat}>{unite(s, a.unite)}</b>;
  return <span className="q-ligne"><span className={'stp' + (change ? ' change' : '')}>
    <button type="button" aria-label="Moins" onClick={() => setV(Math.max(0, q - 1))}>−</button>
    <input value={q} inputMode="numeric" aria-label={'Quantité de ' + a.nom} className={etat} onChange={e => setV(Math.max(0, parseInt(e.target.value) || 0))} />
    <small>{a.unite}</small>
    <button type="button" aria-label="Plus" onClick={() => setV(q + 1)}>+</button></span>
    {change && <button type="button" className="enreg" disabled={busy} onClick={enreg}><Icone n="ok" t={16} epais={2.4} />Enregistrer</button>}</span>;
}

export function Stock({ me, notif, retour, ouvrir }) {
  const [articles, load] = useArticles(notif);
  const bureau = useBureau();
  const p = me.user.role === 'patron', d = me.entreprise.devise;
  const [bq, setBq] = useState(boutiqueDefaut(me));
  const [q, setQ] = useState(''); const [filtre, setFiltre] = useState('tous'); const [f, setF] = useState(null);
  const liste = articles || [];
  const cats = useMemo(() => [...new Set(liste.map(a => a.categorie).filter(Boolean))].sort(), [articles]);
  const nb = k => liste.filter(a => etatStock(a, bq) === k).length;
  const valeur = liste.reduce((t, a) => t + (a.stock?.[bq] ?? 0) * Number(a.prix_achat ?? a.prix_vente ?? 0), 0);
  const vis = liste.filter(a => (filtre === 'tous' || (filtre === 'bas' ? etatStock(a, bq) !== 'ok' : filtre === 'zero' ? etatStock(a, bq) === 'zero' : a.categorie === filtre))
    && (a.nom + ' ' + (a.categorie || '')).toLowerCase().includes(q.toLowerCase()));
  const nouveau = () => setF({ nom: '', categorie: '', unite: 'pièce', prix_vente: '', prix_achat: '', seuil_alerte: 5, quantite: '', photo: null, rn: {} });
  const modifier = a => setF({ ...a, prix_achat: a.prix_achat ?? '', rn: Object.fromEntries(me.boutiques.map(b => { const r = a.renouv?.[b.id]; return [b.id, { actif: !!r?.actif, cible: r?.cible ?? '', heure: r?.heure || '08:00' }]; })) });
  const nomB = me.boutiques.find(b => b.id === bq)?.nom;
  return (<>
    <Bar titre="Articles et stock" retour={retour} droite={p ? <button onClick={nouveau} aria-label="Nouvel article"><Icone n="plus" t={20} /></button> : null} />
    <div className="page stock-p">
      <div className="barre-outils">
        {bq !== 'tous' && <Cherche value={q} onChange={setQ} placeholder="Chercher un article" />}
        <ChoixBoutique me={me} value={bq} onChange={setBq} tous />
        {bureau && <span className="outils-d">{bq !== 'tous' && <button className="btn sec petit" onClick={() => ouvrir('reception')}><Icone n="reception" t={18} />Réception</button>}{p && <button className="btn petit" onClick={nouveau}><Icone n="plus" t={18} epais={2.4} />Nouvel article</button>}</span>}
      </div>
      {bq === 'tous' ? <VueDepots me={me} articles={articles} q={q} setQ={setQ} choisir={setBq} /> : <>
        {p && <JournalRenouvellement notif={notif} />}
        <div className="minis">
          <div className="carte-mini"><Icone3D n="cartons" t={36} /><span><b>{liste.length}</b><small>articles</small></span></div>
          {p && bureau && <div className="carte-mini"><Icone3D n="argent" t={36} ton="ok" /><span><b>{money(valeur, d)}</b><small>valeur du stock{nomB && me.boutiques.length > 1 ? ' · ' + nomB : ''}</small></span></div>}
          <button className={'carte-mini att' + (filtre === 'bas' ? ' on' : '')} onClick={() => setFiltre(filtre === 'bas' ? 'tous' : 'bas')}><Icone3D n="alerte" t={36} ton="att" /><span><b>{nb('bas')}</b><small>à commander</small></span></button>
          <button className={'carte-mini dan' + (filtre === 'zero' ? ' on' : '')} onClick={() => setFiltre(filtre === 'zero' ? 'tous' : 'zero')}><Icone3D n="rupture" t={36} ton={nb('zero') ? 'dan' : undefined} /><span><b>{nb('zero')}</b><small>en rupture</small></span></button>
        </div>
        <div className="chips filtres">{[['tous', 'Tous'], ['bas', 'À commander'], ['zero', 'Rupture'], ...cats.map(c => [c, c])].map(([k, l]) => <button key={k} className={filtre === k ? 'on' : ''} onClick={() => setFiltre(k)}>{l}</button>)}</div>
        {articles === null && <div className="squelette" style={{ height: 240 }} aria-busy="true" />}
        {articles && !vis.length && <div className="card"><Vide Illus={Cartons} titre={filtre === 'tous' ? 'Aucun article' : 'Rien ici'}>{filtre === 'tous' ? 'Ajoutez vos articles pour suivre le stock.' : 'Aucun article ne correspond à ce filtre.'}</Vide></div>}
        {articles && vis.length > 0 && (bureau ? <div className="card tableau-stock"><table>
          <thead><tr><th>Article</th><th>Catégorie</th><th>En stock</th><th className="num">Alerte à</th><th>État</th>{p && <th className="num">Prix d'achat</th>}<th className="num">Prix de vente</th>{p && <th />}</tr></thead>
          <tbody>{vis.map(a => { const e = etatStock(a, bq); return <tr key={a.id}>
            <td><span className="art"><PhotoArticle a={a} t={46} /><span><b>{a.nom}</b><small>{a.unite}{a.renouv?.[bq]?.actif ? ` · remonte à ${a.renouv[bq].cible} chaque matin` : ''}</small></span></span></td>
            <td>{a.categorie ? <span className="cat">{a.categorie}</span> : <span className="muted">—</span>}</td>
            <td><Quantite a={a} bq={bq} peut={p} notif={notif} recharger={load} etat={e} /></td>
            <td className="num">{a.seuil_alerte}</td>
            <td><span className={'badge ' + e}>{LIB[e]}</span></td>
            {p && <td className="num muted">{a.prix_achat != null ? money(a.prix_achat, d) : '—'}</td>}
            <td className="num"><b>{money(a.prix_vente, d)}</b></td>
            {p && <td><button className="plus-art" aria-label={'Modifier ' + a.nom} onClick={() => modifier(a)}><Icone n="crayon" t={18} /></button></td>}
          </tr>; })}</tbody></table></div>
        : <div className="liste lignes-stock">{vis.map(a => { const e = etatStock(a, bq); return <div key={a.id} className="ligne-stock">
            <button className="art" onClick={() => p && modifier(a)}><PhotoArticle a={a} t={46} /><span><b>{a.nom}</b><span className={'badge ' + e}>{LIB[e]}</span></span></button>
            <Quantite a={a} bq={bq} peut={p} notif={notif} recharger={load} etat={e} /></div>; })}</div>)}
      </>}
    </div>
    <FicheArticle me={me} f={f} setF={setF} articles={articles} bq={bq} notif={notif} recharger={load} />
  </>);
}
