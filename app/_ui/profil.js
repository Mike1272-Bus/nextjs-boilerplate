'use client';
import { useRef, useState } from 'react';
import { api } from './base';
import { Feuille } from './anim';
import { Icone } from './icones';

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

export function FeuilleProfil({ me, ouvert, fermer, notif, recharger }) {
  const p = me.user.role === 'patron';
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
      <div style={{ height: 6 }} /><button className="btn sec" onClick={fermer}>Fermer</button>
    </>}</Feuille>
  );
}
