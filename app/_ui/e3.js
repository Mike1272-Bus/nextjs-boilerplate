'use client';
import { Avatar, ChoixImage } from './profil';
import { useEffect, useState, useCallback } from 'react';
import { api, money, RAYONS, appliquerCouleurs, Bar, useArticles, ChoixBoutique, boutiqueDefaut, Cherche, Vide } from './base';
import { Personnes, Annonce } from './illus';
import { Feuille } from './anim';
import { Icone } from './icones';
import { useBureau } from './bureau';
import { Jauges } from './suivi';
import { ParametresSupervision } from './supervision';
function Clients({ me, notif, retour, ouvrir }) {
  const bureau = useBureau();
  const [list, setList] = useState(null); const [f, setF] = useState(null); const [q, setQ] = useState(''); const [ray, setRay] = useState('Tous');
  const [cats, setCats] = useState([]);
  const load = useCallback(() => api('clients').then(j => setList(j.clients)).catch(e => notif(e.message, 1)), [notif]);
  useEffect(() => { load(); api('articles').then(j => setCats([...new Set(j.articles.map(a => a.categorie).filter(Boolean))])).catch(() => {}); }, [load]);
  const toutesCats = [...new Set([...cats, ...(list || []).flatMap(c => c.preferences || [])])];
  const save = async () => { try { await api('client_save', f); notif('Client enregistré'); setF(null); load(); } catch (e) { notif(e.message, 1); } };
  const del = async () => { if (!confirm('Supprimer ce client ?')) return; await api('client_delete', { id: f.id }); setF(null); load(); };
  const tog = c => setF({ ...f, preferences: f.preferences.includes(c) ? f.preferences.filter(x => x !== c) : [...f.preferences, c] });
  const vis = (list || []).filter(c => (ray === 'Tous' || String(c.rayon || 'Tous').toLowerCase().startsWith(ray.toLowerCase())) && (c.nom + c.telephone).toLowerCase().includes(q.toLowerCase()));
  const vide = { nom: '', telephone: '', rayon: 'Tous', preferences: [], taille: '' };
  const modifier = c => setF({ ...c, taille: c.taille || '', rayon: c.rayon || 'Tous' });
  const parRayon = Object.entries((list || []).reduce((o, c) => { const r = c.rayon || 'Tous'; o[r] = (o[r] || 0) + 1; return o; }, {})).sort((a, b) => b[1] - a[1]);
  const interets = Object.entries((list || []).flatMap(c => c.preferences || []).reduce((o, p) => ((o[p] = (o[p] || 0) + 1), o), {})).sort((a, b) => b[1] - a[1]).slice(0, 6);
  const av = n => String(n || '?').trim()[0]?.toUpperCase();
  return (<>
    <Bar titre={`Mes clients${list ? ' (' + list.length + ')' : ''}`} retour={retour} droite={<button onClick={() => setF(vide)} aria-label="Ajouter"><Icone n="plus" t={20} /></button>} />
    <div className="page clients-p">
      <div className="barre-outils"><Cherche value={q} onChange={setQ} placeholder="Chercher un client" />
        <div className="chips filtres">{RAYONS.map(r => <button key={r} className={ray === r ? 'on' : ''} onClick={() => setRay(r)}>{r}</button>)}</div>
        {bureau && <span className="outils-d"><button className="btn petit" onClick={() => setF(vide)}><Icone n="ajout_client" t={18} />Nouveau client</button></span>}</div>
      {!bureau && <button className="bandeau-arrivage" onClick={() => ouvrir('arrivage')}><span className="ic3"><Icone n="arrivage" t={22} /></span><span><b>Nouvel arrivage</b><small>Prévenez vos clients sur WhatsApp</small></span><span className="go">Envoyer</span></button>}
      <div className="deux-col">
        <div className="col-g">
          {list === null ? <div className="squelette" style={{ height: 220 }} /> : !list.length ? <div className="card"><Vide Illus={Personnes} titre="Aucun client enregistré">Enregistrez chaque client qui achète : il sera prévenu à chaque arrivage.</Vide></div> :
            bureau ? <div className="card tableau-stock"><table><thead><tr><th>Client</th><th>WhatsApp</th><th>Rayon</th><th>Ce qui l'intéresse</th><th /></tr></thead>
              <tbody>{vis.map(c => <tr key={c.id}><td><span className="art"><span className="av-c">{av(c.nom)}</span><b>{c.nom}</b></span></td>
                <td><a className="wa-lien" href={`https://wa.me/${c.telephone}`} target="_blank" rel="noreferrer"><Icone n="whatsapp" t={16} />+{c.telephone}</a></td>
                <td>{c.rayon || 'Tous'}</td><td>{c.preferences?.length ? c.preferences.map(p => <span key={p} className="tag">{p}</span>) : <span className="muted">Tout</span>}</td>
                <td><button className="lien" onClick={() => modifier(c)}>Modifier</button></td></tr>)}</tbody></table></div>
            : <div className="liste">{vis.map(c => <div key={c.id} className="ligne-h"><button className="art" style={{ flex: 1 }} onClick={() => modifier(c)}><span className="av-c">{av(c.nom)}</span><span><b>{c.nom}</b><span>{c.rayon && c.rayon !== 'Tous' && <span className="tag">{c.rayon}</span>}{(c.preferences || []).map(p => <span key={p} className="tag">{p}</span>)}</span></span></button>
                <a className="wa-rond" href={`https://wa.me/${c.telephone}`} target="_blank" rel="noreferrer" aria-label={'WhatsApp ' + c.nom}><Icone n="whatsapp" t={19} /></a></div>)}</div>}
          {bureau && list?.length > 0 && <div className="deux-egal">
            <div className="card"><h2>Clients par rayon</h2><Jauges lignes={parRayon.map(([r, n]) => [r, n, n + ' client(s)'])} /></div>
            <div className="card"><h2>Ce qui intéresse vos clients</h2>{interets.length ? <Jauges lignes={interets.map(([p, n]) => [p, n, n + ' client(s)'])} /> : <p className="muted">Ajoutez ce qui intéresse chaque client pour mieux cibler vos messages.</p>}</div>
          </div>}
        </div>
        {bureau && <div className="col-d"><Arrivage me={me} notif={notif} embarque /></div>}
      </div>
    </div>
    <Feuille onClose={() => setF(null)}>{f && <>
      <h2>{f.id ? 'Modifier le client' : 'Nouveau client'}</h2>
      <label>Nom</label><input value={f.nom} onChange={e => setF({ ...f, nom: e.target.value })} placeholder="ex : Grace Mbuyi" />
      <label>WhatsApp</label><input value={f.telephone} inputMode="tel" onChange={e => setF({ ...f, telephone: e.target.value })} placeholder="ex : 0812345678" />
      <label>Rayon</label><div className="chips">{RAYONS.map(r => <button key={r} className={f.rayon === r ? 'on' : ''} onClick={() => setF({ ...f, rayon: r })}>{r}</button>)}</div>
      <label>Ce qui l'intéresse (vide = tout)</label><div className="chips">{toutesCats.map(c => <button key={c} className={f.preferences.includes(c) ? 'on' : ''} onClick={() => tog(c)}>{c}</button>)}</div>
      <input style={{ marginTop: 8 }} placeholder="Autre catégorie + Entrée" onKeyDown={e => { if (e.key === 'Enter' && e.target.value.trim()) { const v = e.target.value.trim(); e.target.value = ''; if (!f.preferences.includes(v)) setF({ ...f, preferences: [...f.preferences, v] }); } }} />
      <label>Taille (facultatif)</label><input value={f.taille} onChange={e => setF({ ...f, taille: e.target.value })} placeholder="ex : M, 40" />
      <div style={{ height: 16 }} /><button className="btn" onClick={save}>Enregistrer</button>
      {f.id && <><div style={{ height: 10 }} /><button className="btn rouge" onClick={del}>Supprimer</button></>}
    </>}</Feuille>
  </>);
}
function Arrivage({ me, notif, retour, embarque }) {
  const [f, setF] = useState({ rayon: 'Tous', categorie: 'Tout', message: '' });
  const [cats, setCats] = useState([]); const [ap, setAp] = useState(null); const [res, setRes] = useState(null); const [busy, setBusy] = useState(false);
  useEffect(() => { Promise.all([api('clients'), api('articles').catch(() => ({ articles: [] }))]).then(([c, a]) =>
    setCats([...new Set([...a.articles.map(x => x.categorie).filter(Boolean), ...c.clients.flatMap(x => x.preferences || [])])])).catch(() => {}); }, []);
  useEffect(() => { const t = setTimeout(() => api('annonce', { ...f, envoyer: false }).then(setAp).catch(() => {}), 300); return () => clearTimeout(t); }, [f]);
  const envoyer = async () => { setBusy(true); try { const j = await api('annonce', { ...f, envoyer: true }); setRes(j); if (j.auto) notif(`Envoyé à ${j.envoyes} client(s)`); } catch (e) { notif(e.message, 1); } finally { setBusy(false); } };
  if (res && !res.auto && embarque) return <div className="card arrivage-emb"><h2>Envoyer l'annonce</h2><p className="muted">Touchez chaque client : WhatsApp s'ouvre avec le message prêt.</p>{res.liens.map((l, i) => <a key={i} className="it" href={l.url} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', color: 'inherit' }}><span className="t" style={{ flex: 1 }}><b>{l.nom}</b></span><Icone n="whatsapp" t={20} style={{ color: 'var(--vert)' }} /></a>)}<div style={{ height: 10 }} /><button className="btn sec" onClick={() => setRes(null)}>Terminé</button></div>;
  if (res && !res.auto) return (<>
    <Bar titre="Envoyer l'annonce" retour={() => setRes(null)} />
    <div className="page"><p className="muted">Touchez chaque client : WhatsApp s'ouvre avec le message prêt, il suffit d'appuyer sur Envoyer.</p>
      <div className="card list">{res.liens.map((l, i) => <a key={i} className="item" href={l.url} target="_blank" rel="noreferrer" style={{ textDecoration: 'none', color: 'inherit' }}><div className="t"><b>{l.nom}</b></div><Icone n="whatsapp" t={20} style={{ color: 'var(--vert)', flex: 'none' }} /></a>)}</div>
      <button className="btn sec" onClick={retour}>Terminé</button></div>
  </>);
  const corps = <>
      <div className="card">{embarque && <><h2 className="h-ligne"><span className="ic3" style={{ width: 36, height: 36 }}><Icone n="arrivage" t={20} /></span>Nouvel arrivage</h2><p className="muted" style={{ margin: '4px 0 6px' }}>Seuls les clients intéressés reçoivent le message.</p></>}
        <label>Pour quel rayon ?</label><div className="chips">{RAYONS.map(r => <button key={r} className={f.rayon === r ? 'on' : ''} onClick={() => setF({ ...f, rayon: r })}>{r}</button>)}</div>
        <label>Quel article ?</label><div className="chips">{['Tout', ...cats].map(c => <button key={c} className={f.categorie === c ? 'on' : ''} onClick={() => setF({ ...f, categorie: c })}>{c}</button>)}</div>
        <label>Votre message</label><textarea rows={4} value={f.message} onChange={e => setF({ ...f, message: e.target.value })} placeholder="ex : Nouvelles robes wax arrivées ce matin, tailles S à XL. Quantités limitées !" />
      </div>
      {ap && <div className="card"><h2>Aperçu · {ap.nb} client(s) concerné(s)</h2>{ap.apercu[0] ? <div className="wa">{ap.apercu[0].texte}</div> : <p className="muted">Aucun client ne correspond à ce rayon et cet article.</p>}</div>}
      <button className="btn" disabled={busy || !f.message.trim() || !ap?.nb} onClick={envoyer}><Icone n="whatsapp" t={19} />{busy ? 'Envoi…' : `Envoyer à ${ap?.nb || 0} client(s)`}</button>
  </>;
  if (embarque) return <div className="arrivage-emb">{corps}</div>;
  return (<>
    <Bar titre="Nouvel arrivage" retour={retour} />
    <div className="page">
      <div className="illus-tete"><Annonce /><p><b>Prévenez vos clients</b>Choisissez le rayon et l'article : seuls les clients intéressés reçoivent le message.</p></div>
      {corps}
    </div>
  </>);
}

function Parametres({ me, notif, retour, recharger, rechargerSup }) {
  const bureau = useBureau();
  const [p, setP] = useState({ whatsapp_patron: me.entreprise.whatsapp_patron || '', rapport: me.entreprise.rapport || 'soir', devise: me.entreprise.devise || 'FC', debut_journee: me.entreprise.debut_journee || 0 });
  const [eq, setEq] = useState([]); const [u, setU] = useState(null); const [b, setB] = useState(null);
  const [sec, setSec] = useState(null); const [profil, setProfil] = useState(false);
  const loadEq = useCallback(() => api('equipe').then(j => setEq(j.equipe)).catch(e => notif(e.message, 1)), [notif]);
  useEffect(() => { loadEq(); }, [loadEq]);
  const saveP = async () => { try { await api('parametres_save', p); notif('Paramètres enregistrés'); recharger(); } catch (e) { notif(e.message, 1); } };
  const saveU = async () => { try { await api('utilisateur_save', u); notif('Membre enregistré'); setU(null); loadEq(); } catch (e) { notif(e.message, 1); } };
  const delU = async () => { if (!confirm('Retirer ce membre ?')) return; try { await api('utilisateur_delete', { id: u.id }); setU(null); loadEq(); } catch (e) { notif(e.message, 1); } };
  const saveB = async () => { try { await api('boutique_save', b); notif('Boutique enregistrée'); setB(null); recharger(); } catch (e) { notif(e.message, 1); } };
  const delB = async () => { if (!confirm('Retirer cette boutique ?')) return; await api('boutique_delete', { id: b.id }); setB(null); recharger(); };
  const nomB = id => me.boutiques.find(x => x.id === id)?.nom || 'Toutes les boutiques';
  const enregImg = (action, cle, msg) => async v => { try { await api(action, { [cle]: v }); notif(v ? msg : 'Image retirée'); await recharger(); } catch (e) { notif(e.message, 1); } };
  const fin = me.entreprise.abonnement_fin ? new Date(me.entreprise.abonnement_fin).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null;
  const libR = { soir: 'Chaque soir', semaine: 'Chaque semaine', les_deux: 'Soir et semaine' }[me.entreprise.rapport] || 'Chaque soir';
  const NAV = [['Mon entreprise', [['general', 'accueil', 'Général', me.entreprise.devise || 'FC'], ['rapport', 'rapport', 'Compte rendu WhatsApp', libR]]],
    ['Boutiques et équipe', [['boutiques', 'cartons', 'Boutiques', me.boutiques.length], ['equipe', 'clients', 'Équipe', eq.length || ''], ['supervision', 'cloche', 'Contrôle du superviseur', '']]],
    ['Compte', [['abonnement', 'carte', 'Abonnement', me.entreprise.essai ? 'Essai' : ''], ['profil', 'parametres', 'Mon profil', '']]]];
  const actif = sec || (bureau ? 'general' : null);
  const titres = Object.fromEntries(NAV.flatMap(g => g[1]).map(x => [x[0], x[2]]));
  const ligne = (t, s, ctrl) => <div className="rangee"><div className="t"><b>{t}</b><small>{s}</small></div><div className="ctrl">{ctrl}</div></div>;
  const sections = {
    general: <div className="card groupe"><h2>Identité et caisse</h2>
      <ChoixImage titre="Logo de la boutique" aide="Visible par l'équipe et sur le compte rendu." valeur={me.entreprise.logo} mode="logo" notif={notif} enregistrer={enregImg('logo_save', 'logo', 'Logo enregistré')} />
      {ligne('Monnaie', 'Utilisée pour tous les prix et totaux.', <div className="chips">{['FC', '$'].map(d => <button key={d} className={p.devise === d ? 'on' : ''} onClick={() => setP({ ...p, devise: d })}>{d}</button>)}</div>)}
      {ligne('Début de la journée', p.debut_journee === 0 ? 'La caisse du jour repart à zéro à minuit.' : `La caisse repart à zéro à ${p.debut_journee}h00.`, <select value={p.debut_journee} onChange={e => setP({ ...p, debut_journee: Number(e.target.value) })}>{[...Array(24)].map((_, h) => <option key={h} value={h}>{h === 0 ? 'Minuit (00h00)' : `${String(h).padStart(2, '0')}h00`}</option>)}</select>)}
      <div className="pied-reg"><span className="muted">Les changements s'appliquent tout de suite pour toute l'équipe.</span><button className="btn petit" onClick={saveP}>Enregistrer</button></div></div>,
    rapport: <div className="card groupe"><h2>Compte rendu WhatsApp</h2>
      {ligne('WhatsApp du responsable', 'Le compte rendu et les alertes arrivent sur ce numéro.', <input value={p.whatsapp_patron} inputMode="tel" onChange={e => setP({ ...p, whatsapp_patron: e.target.value })} placeholder="ex : 0812345678" />)}
      {ligne('Recevoir le compte rendu', 'Le résumé des ventes et ce qu\'il faut commander.', <div className="chips">{[['soir', 'Chaque soir'], ['semaine', 'Chaque semaine'], ['les_deux', 'Les deux']].map(([k, l]) => <button key={k} className={p.rapport === k ? 'on' : ''} onClick={() => setP({ ...p, rapport: k })}>{l}</button>)}</div>)}
      {!me.whatsapp && <p className="muted" style={{ marginTop: 10 }}>L'envoi automatique sur WhatsApp sera activé par My automation.</p>}
      <div className="pied-reg"><span className="muted">Les changements s'appliquent tout de suite.</span><button className="btn petit" onClick={saveP}>Enregistrer</button></div></div>,
    boutiques: <div className="card groupe"><h2>Boutiques</h2><div className="list">{me.boutiques.map(x => <button key={x.id} className="item" onClick={() => setB(x)}><span className="ic3" style={{ width: 38, height: 38 }}><Icone n="cartons" t={19} /></span><div className="t"><b>{x.nom}</b><small>Chaque boutique a son propre stock</small></div><Icone n="chevron" t={18} className="chev" /></button>)}</div>
      <div style={{ height: 8 }} /><button className="btn sec" onClick={() => setB({ nom: '' })}>+ Ajouter une boutique</button></div>,
    equipe: <div className="card groupe"><h2>Équipe</h2><div className="list">{eq.map(x => <button key={x.id} className="item" onClick={() => setU({ ...x, pin: '' })}><Avatar nom={x.nom} photo={x.photo} t={42} /><div className="t"><b>{x.nom}</b><small>{x.role === 'patron' ? 'Responsable' : 'Vendeur'} · {nomB(x.boutique_id)}</small></div><Icone n="chevron" t={18} className="chev" /></button>)}</div>
      <div style={{ height: 8 }} /><button className="btn sec" onClick={() => setU({ nom: '', role: 'vendeur', boutique_id: me.boutiques[0]?.id || '', pin: '' })}>+ Ajouter un vendeur</button></div>,
    supervision: <ParametresSupervision notif={notif} recharger={rechargerSup} />,
    abonnement: <div className="card groupe"><h2>Abonnement</h2>
      {ligne('Formule', me.entreprise.essai ? 'Essai gratuit de 7 jours' : 'Abonnement mensuel', <b>{me.entreprise.montant_mensuel ?? 10} $ / mois</b>)}
      {fin && ligne(me.entreprise.essai ? 'Fin de l\'essai' : 'Prochain paiement', 'My automation vous envoie le lien de paiement sur WhatsApp.', <b>{fin}</b>)}
      <a className="btn sec" style={{ marginTop: 12, textDecoration: 'none', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8 }} href="https://wa.me/243831710181?text=Bonjour%2C%20je%20veux%20payer%20mon%20abonnement%20Hermes" target="_blank" rel="noreferrer"><Icone n="whatsapp" t={18} />Demander mon lien de paiement</a></div>,
    profil: <div className="card groupe"><h2>Mon profil</h2><ChoixImage titre="Ma photo" aide="Visible sur l'accueil et dans l'équipe." valeur={me.user.photo} mode="photo" rond notif={notif} enregistrer={enregImg('photo_save', 'photo', 'Photo enregistrée')} />
      {ligne('Nom', 'Utilisé pour se connecter.', <b>{me.user.nom}</b>)}{ligne('Rôle', 'Le responsable voit tout et règle l\'application.', <b>Responsable</b>)}</div>,
  };
  return (<>
    <Bar titre={!bureau && sec ? titres[sec] : 'Paramètres'} retour={!bureau && sec ? () => setSec(null) : retour} />
    <div className="page param-p">
      <div className="param-g">
        {(bureau || !sec) && <div className="col-g"><nav className="card nav-reg">{NAV.map(([g, items]) => <div key={g}><div className="gt">{g}</div>
          {items.map(([k, ic, t, v]) => <button key={k} className={actif === k ? 'on' : ''} onClick={() => setSec(k)}><span className="ic3" style={{ width: 34, height: 34 }}><Icone n={ic} t={18} /></span><span className="t">{t}</span>{v !== '' && <small>{v}</small>}<Icone n="chevron" t={16} className="chev" /></button>)}</div>)}</nav>
          <div className="card astuce"><h2><span className="ic3"><Icone n="whatsapp" t={18} /></span>Besoin d'aide pour régler Hermes ?</h2><p>On peut le faire avec vous, en appel vidéo.</p><a className="btn petit" style={{ marginTop: 10, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 8, width: 'auto', padding: '0 16px' }} href="https://wa.me/243831710181?text=Bonjour%2C%20j%27ai%20besoin%20d%27aide%20pour%20r%C3%A9gler%20Hermes" target="_blank" rel="noreferrer"><Icone n="whatsapp" t={18} />Écrire sur WhatsApp</a></div></div>}
        {actif && <div className="col-d">{sections[actif]}
          {bureau && <div className="card"><h2>Votre compte en bref</h2><div className="bref">
            <div><span className="ic3"><Icone n="cartons" t={18} /></span><b>{me.boutiques.length}</b><small>boutique(s)</small></div>
            <div><span className="ic3"><Icone n="clients" t={18} /></span><b>{eq.length || '—'}</b><small>personne(s) dans l'équipe</small></div>
            <div><span className="ic3 ok"><Icone n="whatsapp" t={18} /></span><b>{libR}</b><small>compte rendu</small></div>
            <div><span className="ic3"><Icone n="carte" t={18} /></span><b>{fin || '—'}</b><small>{me.entreprise.essai ? 'fin de l\'essai' : 'prochain paiement'}</small></div>
          </div></div>}</div>}
      </div>
    </div>
    <Feuille onClose={() => setU(null)}>{u && <>
      <h2>{u.id ? 'Modifier' : 'Nouveau membre'}</h2>
      <label>Nom (utilisé pour se connecter)</label><input value={u.nom} onChange={e => setU({ ...u, nom: e.target.value })} />
      <label>Rôle</label><div className="chips">{[['vendeur', 'Vendeur'], ['patron', 'Responsable']].map(([k, l]) => <button key={k} className={u.role === k ? 'on' : ''} onClick={() => setU({ ...u, role: k })}>{l}</button>)}</div>
      <label>Boutique</label><select value={u.boutique_id || ''} onChange={e => setU({ ...u, boutique_id: e.target.value })}><option value="">Toutes les boutiques</option>{me.boutiques.map(x => <option key={x.id} value={x.id}>{x.nom}</option>)}</select>
      <label>{u.id ? 'Nouveau code PIN (laisser vide pour garder l\'actuel)' : 'Code PIN (4 à 6 chiffres)'}</label><input value={u.pin} inputMode="numeric" maxLength={6} onChange={e => setU({ ...u, pin: e.target.value })} />
      <div style={{ height: 16 }} /><button className="btn" onClick={saveU}>Enregistrer</button>
      {u.id && u.id !== me.user.id && <><div style={{ height: 10 }} /><button className="btn rouge" onClick={delU}>Retirer</button></>}
    </>}</Feuille>
    <Feuille onClose={() => setB(null)}>{b && <>
      <h2>{b.id ? 'Modifier la boutique' : 'Nouvelle boutique'}</h2>
      <label>Nom ou quartier</label><input value={b.nom} onChange={e => setB({ ...b, nom: e.target.value })} placeholder="ex : Boutique Kenya" />
      <div style={{ height: 16 }} /><button className="btn" onClick={saveB}>Enregistrer</button>
      {b.id && <><div style={{ height: 10 }} /><button className="btn rouge" onClick={delB}>Retirer</button></>}
    </>}</Feuille>
  </>);
}

export { Clients, Arrivage, Parametres };
