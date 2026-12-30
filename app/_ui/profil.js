'use client';
import { useEffect, useRef, useState } from 'react';
import { api } from './base';
import { Feuille } from './anim';
import { Icone } from './icones';
import { estNatif, empreinteDisponible, empreinteActive, reglerEmpreinte, verifierEmpreinte, activerNotifications, oublierNotifications } from './natif';

// Réduit la photo à 256 px (carré recadré pour un visage, carré complet pour un logo) : ~15-30 Ko
export async function compresser(file, mode) {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = ko; i.src = url; });
    const T = 256, c = document.createElement('canvas'); c.width = T; c.height = T;
    const g = c.getContext('2d');
    if (mode === 'logo') {
      g.fillStyle = '#ffffff'; g.fillRect(0, 0, T, T);
      const k = Math.min(T / img.width, T / img.height) * .9, w = img.width * k, h = img.height * k;
      g.drawImage(img, (T - w) / 2, (T - h) / 2, w, h);
    } else {
      const s = Math.min(img.width, img.height);
      g.drawImage(img, (img.width - s) / 2, (img.height - s) / 2, s, s, 0, 0, T, T);
    }
    let d = c.toDataURL('image/webp', .82);
    if (!d.startsWith('data:image/webp')) d = c.toDataURL('image/jpeg', .82);
    return d;
  } finally { URL.revokeObjectURL(url); }
}

const initiales = nom => String(nom || '?').trim().split(/\s+/).map(x => x[0]).join('').slice(0, 2).toUpperCase();

export function Avatar({ nom, photo, t = 48, className = 'avatar' }) {
  return <div className={className} style={{ width: t, height: t, fontSize: t * .36 }} aria-hidden="true">
    {photo ? <img src={photo} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%', display: 'block' }} /> : initiales(nom)}</div>;
}

export function LogoBoutique({ me, t = 44 }) {
  const l = me.entreprise.logo;
  return <div className="logo" style={{ width: t, height: t, background: l ? '#fff' : undefined, overflow: 'hidden' }} aria-hidden="true">
    {l ? <img src={l} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : initiales(me.entreprise.nom)[0]}</div>;
}

export function ChoixImage({ titre, aide, valeur, mode, enregistrer, rond, notif }) {
  const f = useRef(null); const [busy, setBusy] = useState(false);
  const choisir = async e => {
    const file = e.target.files?.[0]; e.target.value = '';
    if (!file) return;
    setBusy(true);
    try { await enregistrer(await compresser(file, mode)); } catch { notif('Cette image ne peut pas être lue. Choisissez une photo JPG ou PNG.', 1); } finally { setBusy(false); }
  };
  return (
    <div className="choix-image">
      <div className={'apercu' + (rond ? ' rond' : '')}>{valeur ? <img src={valeur} alt="" /> : <Icone n={mode === 'logo' ? 'articles' : 'clients'} t={30} />}</div>
      <div className="t"><b>{titre}</b><small>{aide}</small>
        <div className="row" style={{ marginTop: 10 }}>
          <button className="btn petit" disabled={busy} onClick={() => f.current?.click()}>{busy ? 'Envoi…' : valeur ? 'Changer' : 'Ajouter'}</button>
          {valeur && <button className="btn petit sec" disabled={busy} onClick={() => enregistrer(null)}>Retirer</button>}
        </div>
      </div>
      <input ref={f} type="file" accept="image/*" hidden onChange={choisir} />
    </div>
  );
}

// Réglages propres à l'app des stores : empreinte et alertes sur ce téléphone
function SurCeTelephone({ notif }) {
  const [emp, setEmp] = useState(null); // null = pas d'empreinte sur ce téléphone
  const [alertes, setAlertes] = useState(() => { try { return localStorage.getItem('ma_alertes') !== '0'; } catch { return true; } });
  useEffect(() => { empreinteDisponible().then(ok => setEmp(ok ? empreinteActive() : null)); }, []);
  const basculerEmp = async () => {
    if (!emp && !(await verifierEmpreinte())) return notif('Empreinte non reconnue', 1);
    reglerEmpreinte(!emp); setEmp(!emp); notif(!emp ? 'Hermes s\'ouvrira avec votre empreinte' : 'Ouverture par empreinte désactivée');
  };
  const basculerAlertes = async () => {
    const on = !alertes;
    if (on && !(await activerNotifications(api))) return notif('Autorisez les notifications de Hermes dans les réglages du téléphone.', 1);
    if (!on) await oublierNotifications(api);
    try { localStorage.setItem('ma_alertes', on ? '1' : '0'); } catch {}
    setAlertes(on); notif(on ? 'Alertes activées sur ce téléphone' : 'Alertes désactivées sur ce téléphone');
  };
  return <div className="reglages-tel">
    <b className="titre-bloc">Sur ce téléphone</b>
    {emp !== null && <button className="item" onClick={basculerEmp}><div className="t"><b>Ouvrir avec l'empreinte</b><small>Le doigt ou le visage au lieu du code PIN</small></div><span className={'interrupteur' + (emp ? ' on' : '')} aria-hidden="true" /></button>}
    <button className="item" onClick={basculerAlertes}><div className="t"><b>Recevoir les alertes</b><small>Stock bas, compte rendu du soir, fin d'essai</small></div><span className={'interrupteur' + (alertes ? ' on' : '')} aria-hidden="true" /></button>
  </div>;
}

// Supprimer mon compte (exigé par Apple et Google). Le responsable supprime le compte de toute l'entreprise.
function SupprimerCompte({ me, notif, onSupprime }) {
  const [ouvert, setOuvert] = useState(false); const [pin, setPin] = useState(''); const [busy, setBusy] = useState(false);
  const p = me.user.role === 'patron';
  const go = async () => {
    setBusy(true);
    try { await api('compte_supprimer', { pin }); notif(p ? 'Compte supprimé. My automation efface vos données.' : 'Votre accès est supprimé.'); onSupprime(); }
    catch (e) { notif(e.message, 1); } finally { setBusy(false); }
  };
  if (!ouvert) return <button className="lien-discret" onClick={() => setOuvert(true)}>Supprimer mon compte</button>;
  return <div className="suppr-compte">
    <b>Supprimer mon compte</b>
    <p className="muted">{p ? `Tout le compte de ${me.entreprise.nom} sera fermé : plus personne de votre équipe ne pourra se connecter, et vos articles, ventes et clients seront effacés. Ce n'est pas réversible.` : 'Votre accès à Hermes sera supprimé. Le reste de l\'équipe continue normalement.'}</p>
    <label>Votre code PIN pour confirmer</label><input value={pin} inputMode="numeric" maxLength={6} type="password" autoComplete="off" onChange={e => setPin(e.target.value.replace(/\D/g, ''))} />
    <div style={{ height: 12 }} /><button className="btn rouge" disabled={busy || pin.length < 4} onClick={go}>{busy ? 'Suppression…' : 'Supprimer définitivement'}</button>
    <div style={{ height: 8 }} /><button className="btn sec" onClick={() => { setOuvert(false); setPin(''); }}>Annuler</button>
  </div>;
}

export function FeuilleProfil({ me, ouvert, fermer, notif, recharger, onSupprime }) {
  const p = me.user.role === 'patron';
  const [natif, setNatif] = useState(false);
  useEffect(() => { setNatif(estNatif()); }, []);
  const enreg = (action, cle, msg) => async v => {
    try { await api(action, { [cle]: v }); notif(v ? msg : 'Image retirée'); await recharger(); }
    catch (e) { notif(e.message, 1); }
  };
  return (
    <Feuille onClose={fermer}>{ouvert && <>
      <h2>Mon profil</h2><p className="muted">{me.user.nom} · {p ? 'Responsable' : 'Vendeur'}</p>
      <div style={{ height: 14 }} />
      <ChoixImage titre="Ma photo" aide="Visible sur l'accueil et dans l'équipe." valeur={me.user.photo} mode="photo" rond notif={notif} enregistrer={enreg('photo_save', 'photo', 'Photo enregistrée')} />
      {p && <ChoixImage titre="Logo de la boutique" aide="Visible par toute l'équipe et sur le compte rendu." valeur={me.entreprise.logo} mode="logo" notif={notif} enregistrer={enreg('logo_save', 'logo', 'Logo enregistré')} />}
      {natif && <SurCeTelephone notif={notif} />}
      <div style={{ height: 6 }} /><button className="btn sec" onClick={fermer}>Fermer</button>
      <SupprimerCompte me={me} notif={notif} onSupprime={() => { fermer(); onSupprime?.(); }} />
    </>}</Feuille>
  );
}
