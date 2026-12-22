'use client';
import { useEffect, useState } from 'react';

// Tableau de bord des essais gratuits (lecture seule).
// Même clé administrateur que /admin ; elle reste dans l'onglet (sessionStorage) le temps de la visite.
const CLE = 'ma_admin_cle';
const TZ = 'Africa/Lubumbashi';
const DUREE = 7;

const post = async (action, body) => {
  const r = await fetch('/api/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ ok: false, erreur: 'Pas de connexion.' }));
};
const lienWa = tel => { const n = String(tel || '').replace(/\D/g, ''); return n ? `https://wa.me/${n}` : null; };
const jourCourt = d => new Date(d.length === 10 ? d + 'T12:00:00Z' : d).toLocaleDateString('fr-FR', { timeZone: TZ, day: 'numeric', month: 'short' });
const jourLocal = d => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ });
const heure = d => new Date(d).toLocaleTimeString('fr-FR', { timeZone: TZ, hour: '2-digit', minute: '2-digit' });

function finTexte(e) {
  const r = e.jours_restants, d = jourCourt(e.fin_prevue);
  if (e.statut_effectif === 'converti') return 'Client payant';
  if (r < 0) return `essai fini le ${d}`;
  if (r === 0) return "finit aujourd'hui";
  if (r === 1) return `finit demain (${d})`;
  return `finit dans ${r} jours (${d})`;
}
function activiteTexte(d, maintenant) {
  if (!d) return 'aucune';
  const auj = jourLocal(maintenant), j = jourLocal(d);
  const hier = jourLocal(new Date(new Date(maintenant).getTime() - 864e5));
  return j === auj ? "aujourd'hui" : j === hier ? 'hier' : 'le ' + jourCourt(d);
}
const NIVEAU = { a_risque: ['À risque', 'risque'], tiede: ['Tiède', 'tiede'], actif: ['Actif', 'actif'] };

// Ordre d'urgence : fin la plus proche d'abord ; à égalité, les essais activés (les plus faciles à convertir)
const TRI = {
  en_cours: (a, b) => a.jours_restants - b.jours_restants || Number(b.active) - Number(a.active) || b.ventes_valides - a.ventes_valides || b.nb_articles - a.nb_articles,
  expire: (a, b) => Number(b.active) - Number(a.active) || b.ventes_valides - a.ventes_valides || b.jours_restants - a.jours_restants,
  converti: (a, b) => String(b.debut).localeCompare(String(a.debut))
};

function Essai({ e, maintenant }) {
  const total = DUREE + (e.jours_prolongation || 0);
  const enCours = e.statut_effectif === 'en_cours';
  const urgent = enCours && e.jours_restants <= 1;
  const [lib, cls] = NIVEAU[e.niveau] || ['', ''];
  const wa = lienWa(e.whatsapp_patron);
  return (
    <div className="card essai">
      <div className="ligne1">
        <b className="nom">{e.nom}</b><span className="code">{e.code}</span>
        {enCours && lib && <span className={'badge ' + cls}>{lib}</span>}
      </div>
      <p className={'jour' + (urgent ? ' urgent' : '')}>
        {enCours ? `Jour ${Math.min(e.jour_essai, total)} sur ${total} · ` : ''}{finTexte(e)}
      </p>
      {enCours && <div className="jours">{Array.from({ length: total }, (_, k) => <i key={k} className={k < e.jour_essai ? (urgent ? 'on urgent' : 'on') : ''} />)}</div>}
      {e.jours_prolongation > 0 && <p className="prolonge">Prolongé de {e.jours_prolongation} j{e.raison_prolongation ? ` : ${e.raison_prolongation}` : ''}</p>}
      <div className="chiffres">
        <div><span>Articles</span><b className={e.nb_articles >= 5 ? 'ok' : ''}>{e.nb_articles} / 5</b></div>
        <div><span>Ventes</span><b className={e.ventes_valides >= 1 ? 'ok' : ''}>{e.ventes_valides}</b></div>
        <div><span>Dernière activité</span><b>{activiteTexte(e.derniere_activite, maintenant)}</b></div>
      </div>
      <div className="bas">
        {e.active ? <span className="active">✓ Activé</span> : <span className="pas-active">Pas encore activé</span>}
        {wa ? <a className="wa" href={wa} target="_blank" rel="noreferrer">Écrire sur WhatsApp</a> : <span className="pas-active">Pas de WhatsApp</span>}
      </div>
    </div>
  );
}

export default function Essais() {
  const [cle, setCle] = useState('');
  const [donnees, setDonnees] = useState(null);
  const [onglet, setOnglet] = useState('en_cours');
  const [msg, setMsg] = useState('');
  const [charge, setCharge] = useState(false);

  const charger = async (k = cle) => {
    if (!k) return;
    setCharge(true); setMsg('');
    const j = await post('admin_essais', { admin_key: k });
    setCharge(false);
    if (!j.ok) { setMsg('❌ ' + j.erreur); if (/Clé/.test(j.erreur || '')) sessionStorage.removeItem(CLE); return; }
    sessionStorage.setItem(CLE, k);
    setDonnees(j);
  };
  useEffect(() => { const k = sessionStorage.getItem(CLE); if (k) { setCle(k); charger(k); } }, []);

  const tous = donnees?.essais || [];
  const par = s => tous.filter(e => e.statut_effectif === s);
  const enCours = par('en_cours'), expires = par('expire'), convertis = par('converti');
  const liste = { en_cours: enCours, expire: expires, converti: convertis }[onglet].slice().sort(TRI[onglet]);
  const chiffres = [
    ['En cours', enCours.length, '', ''],
    ['À risque', enCours.filter(e => e.niveau === 'a_risque').length, 'risque', '2 jours sans activité'],
    ['Activés', enCours.filter(e => e.active).length, 'actif', '5 articles + 1 vente'],
    ['Finissent sous 48 h', enCours.filter(e => e.jours_restants <= 2).length, 'tiede', 'à relancer en premier']
  ];

  return (
    <div className="login essais">
      <div className="haut">
        <div className="marque"><div className="logo img"><img src="/logo-hermes.png" alt="" /></div>Hermes</div>
        <h1>Suivi des essais</h1>
        <p>{donnees ? `${tous.length} essais gratuits · mis à jour à ${heure(donnees.maintenant)}` : 'Les essais gratuits de 7 jours, du plus urgent au moins urgent.'}</p>
      </div>
      <div className="corps">
        {!donnees ? (
          <form className="card" onSubmit={ev => { ev.preventDefault(); charger(); }}>
            <label>Clé administrateur</label>
            <input type="password" value={cle} onChange={ev => setCle(ev.target.value)} required />
            <div style={{ height: 14 }} />
            <button className="btn" disabled={charge}>{charge ? 'Chargement…' : 'Voir les essais'}</button>
            {msg && <p style={{ marginTop: 12, fontWeight: 700 }}>{msg}</p>}
          </form>
        ) : <>
          <div className="card resume">
            <div className="tuiles">
              {chiffres.map(([l, v, c, s]) => <div key={l} className={'tuile ' + c}><span>{l}</span><b>{v}</b>{s && <small>{s}</small>}</div>)}
            </div>
            <p className="pied"><b>Convertis : {convertis.length}</b> · Expirés sans payer : {expires.length}</p>
          </div>

          <div className="chips onglets">
            {[['en_cours', 'En cours', enCours], ['expire', 'Expirés', expires], ['converti', 'Convertis', convertis]].map(([k, l, a]) =>
              <button type="button" key={k} className={onglet === k ? 'on' : ''} onClick={() => setOnglet(k)}>{l} · {a.length}</button>)}
          </div>
          <p className="aide-tri">{onglet === 'en_cours' ? "Triés par urgence : fin la plus proche d'abord" : onglet === 'expire' ? "Ceux qui ont le plus utilisé l'app d'abord" : 'Les plus récents d\'abord'}</p>

          {liste.length === 0 ? <div className="card"><p>Aucun essai ici pour le moment.</p></div>
            : liste.map(e => <Essai key={e.code} e={e} maintenant={donnees.maintenant} />)}

          <button type="button" className="btn sec" onClick={() => charger()} disabled={charge}>{charge ? 'Chargement…' : '↻ Actualiser'}</button>
          {msg && <p style={{ fontWeight: 700 }}>{msg}</p>}
          <p className="aide-tri" style={{ textAlign: 'center' }}>Rien n'est envoyé tout seul : le bouton ouvre seulement WhatsApp.<br /><a href="/admin">← Espace administrateur</a></p>
        </>}
      </div>
    </div>
  );
}
