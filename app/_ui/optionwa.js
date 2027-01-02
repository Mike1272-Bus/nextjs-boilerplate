'use client';
// Option payante « Compte rendu WhatsApp » : le client reçoit son compte rendu chaque soir à 20 h sur WhatsApp.
import { useEffect, useState } from 'react';
import { api, money } from './base';
import { Feuille } from './anim';

// Logo WhatsApp officiel (tracé de la marque)
const TRACE_WA = 'M17.472 14.382c-.297-.149-1.758-.867-2.03-.967-.273-.099-.471-.148-.67.15-.197.297-.767.966-.94 1.164-.173.199-.347.223-.644.075-.297-.15-1.255-.463-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.298-.347.446-.52.149-.174.198-.298.298-.497.099-.198.05-.371-.025-.52-.075-.149-.669-1.612-.916-2.207-.242-.579-.487-.5-.669-.51-.173-.008-.371-.01-.57-.01-.198 0-.52.074-.792.372-.272.297-1.04 1.016-1.04 2.479 0 1.462 1.065 2.875 1.213 3.074.149.198 2.096 3.2 5.077 4.487.709.306 1.262.489 1.694.625.712.227 1.36.195 1.871.118.571-.085 1.758-.719 2.006-1.413.248-.694.248-1.289.173-1.413-.074-.124-.272-.198-.57-.347m-5.421 7.403h-.004a9.87 9.87 0 01-5.031-1.378l-.361-.214-3.741.982.998-3.648-.235-.374a9.86 9.86 0 01-1.51-5.26c.001-5.45 4.436-9.884 9.888-9.884 2.64 0 5.122 1.03 6.988 2.898a9.825 9.825 0 012.893 6.994c-.003 5.45-4.437 9.884-9.885 9.884m8.413-18.297A11.815 11.815 0 0012.05 0C5.495 0 .16 5.335.157 11.892c0 2.096.547 4.142 1.588 5.945L.057 24l6.305-1.654a11.882 11.882 0 005.683 1.448h.005c6.554 0 11.89-5.335 11.893-11.893a11.821 11.821 0 00-3.48-8.413z';
export const LogoWhatsApp = ({ t = 22, couleur = '#25D366' }) => <svg width={t} height={t} viewBox="0 0 24 24" aria-hidden="true" style={{ flex: 'none', display: 'block' }}><path fill={couleur} d={TRACE_WA} /></svg>;
// Icône de l'app WhatsApp : logo blanc sur carré vert
export const TuileWhatsApp = ({ t = 42 }) => <span className="owa-tuile" style={{ width: t, height: t, borderRadius: t * .26 }}><LogoWhatsApp t={t * .62} couleur="#fff" /></span>;
export const BoutonWhatsApp = ({ children, onClick, petit, disabled }) => <button type="button" className={'owa-btn' + (petit ? ' petit' : '')} onClick={onClick} disabled={disabled}><LogoWhatsApp t={petit ? 18 : 21} couleur="#fff" />{children}</button>;

const prix = e => ({ base: Number(e.montant_mensuel ?? 10), option: Number(e.option_whatsapp_prix ?? 1) });
const dollars = n => (Math.round(n * 100) / 100).toLocaleString('fr-FR') + ' $';

// Le texte de la notification reprend les vrais chiffres du jour du client
function texteNotif(e, r) {
  const jour = new Date().toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });
  if (!r) return `Compte rendu du ${jour} : vos ventes, vos articles vendus et ce qu'il faut commander demain.`;
  const acheter = r.bas.slice(0, 2).map(b => b.article).join(', ');
  return `Compte rendu du ${jour} : ${money(r.total, e.devise)} vendus, ${r.nb_articles ?? 0} article(s).${acheter ? ` À commander : ${acheter}.` : ' Aucune rupture.'}`;
}

// L'écran verrouillé du téléphone à 20 h, avec la notification WhatsApp
export function EcranVerrouille({ me }) {
  const [r, setR] = useState(null);
  useEffect(() => { api('rapport', { periode: 'jour' }).then(j => setR(j.rapport)).catch(() => {}); }, []);
  return <div className="owa-verrou" aria-label="Aperçu de la notification WhatsApp à 20 h">
    <span className="owa-date">{new Date().toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}</span>
    <span className="owa-heure">20:00</span>
    <div className="owa-notif"><div className="owa-notif-h"><TuileWhatsApp t={30} /><span>WhatsApp</span><small>maintenant</small></div>
      <b>Hermes</b><p>{texteNotif(me.entreprise, r)}</p></div>
  </div>;
}

// Confirmation avant d'activer : numéro, total, un seul bouton
export function FeuilleActiver({ me, ouvert, fermer, notif, recharger }) {
  const e = me.entreprise, { base, option } = prix(e);
  const [tel, setTel] = useState(e.whatsapp_patron || ''); const [envoi, setEnvoi] = useState(false);
  useEffect(() => { if (ouvert) setTel(e.whatsapp_patron || ''); }, [ouvert, e.whatsapp_patron]);
  const activer = async () => {
    setEnvoi(true);
    try { await api('option_whatsapp', { actif: true, whatsapp_patron: tel }); notif('Compte rendu WhatsApp activé : premier envoi ce soir à 20 h'); fermer(); await recharger?.(); }
    catch (x) { notif(x.message, 1); }
    setEnvoi(false);
  };
  return <Feuille onClose={fermer}>{ouvert && <div className="owa-feuille">
    <div className="owa-ligne-t"><TuileWhatsApp t={46} /><div><h2>Recevoir le compte rendu sur WhatsApp</h2><small>Chaque soir à 20 h</small></div></div>
    <label>Numéro WhatsApp qui le reçoit</label>
    <input value={tel} inputMode="tel" onChange={x => setTel(x.target.value)} placeholder="ex : 0812345678" />
    <div className="owa-recu">
      <div><span>Aujourd'hui</span><b>{dollars(base)} / mois</b></div>
      <div className="tot"><span>Avec le compte rendu WhatsApp</span><b>{dollars(base + option)} / mois</b></div>
    </div>
    <p className="muted">Les {dollars(option)} s'ajoutent à votre prochain paiement. Vous pouvez arrêter quand vous voulez.</p>
    <BoutonWhatsApp onClick={activer} disabled={envoi}>{envoi ? 'Activation…' : `Activer pour ${dollars(option)} par mois`}</BoutonWhatsApp>
    <button type="button" className="owa-lien" onClick={fermer}>Pas maintenant</button>
  </div>}</Feuille>;
}

// Réglages > Compte rendu WhatsApp
export function ReglagesWhatsApp({ me, notif, recharger, p, setP, saveP }) {
  const e = me.entreprise, { base, option } = prix(e);
  const [ouvert, setOuvert] = useState(false);
  const arreter = async () => {
    if (!confirm(`Arrêter le compte rendu WhatsApp ? Votre abonnement repasse à ${dollars(base)} par mois.`)) return;
    try { await api('option_whatsapp', { actif: false }); notif('Compte rendu WhatsApp arrêté'); await recharger?.(); } catch (x) { notif(x.message, 1); }
  };
  const recu = <div className="card owa-carte">
    <div className="owa-l"><div><b>Hermes</b><small>votre abonnement</small></div><span>{dollars(base)}</span></div>
    <div className="owa-l"><div><b>Compte rendu WhatsApp</b><small>chaque soir à 20 h</small></div><span>+{dollars(option)}</span></div>
    <div className="owa-l total"><b>Total par mois</b><strong>{dollars(base + option)}</strong></div>
    {!e.option_whatsapp ? <BoutonWhatsApp onClick={() => setOuvert(true)}>Activer sur WhatsApp</BoutonWhatsApp>
      : <button type="button" className="owa-lien rouge" onClick={arreter}>Arrêter le compte rendu WhatsApp</button>}
  </div>;
  if (!e.option_whatsapp) return <>
    <EcranVerrouille me={me} />
    <h2 className="owa-accroche">Votre journée sur votre téléphone, sans ouvrir Hermes</h2>
    {recu}
    <FeuilleActiver me={me} ouvert={ouvert} fermer={() => setOuvert(false)} notif={notif} recharger={recharger} />
  </>;
  const ligne = (t, s, ctrl) => <div className="rangee"><div className="t"><b>{t}</b><small>{s}</small></div><div className="ctrl">{ctrl}</div></div>;
  return <>
    <div className="card owa-actif"><TuileWhatsApp t={46} /><div><h2>Envoi automatique</h2><span className="owa-pill">Activé · +{dollars(option)} par mois</span></div></div>
    <div className="card groupe">
      {ligne('WhatsApp du responsable', 'Le compte rendu arrive sur ce numéro.', <input value={p.whatsapp_patron} inputMode="tel" onChange={x => setP({ ...p, whatsapp_patron: x.target.value })} placeholder="ex : 0812345678" />)}
      {ligne('Quand le recevoir', 'Le soir à 20 h, le samedi pour la semaine.', <div className="chips">{[['soir', 'Chaque soir'], ['semaine', 'Chaque semaine'], ['les_deux', 'Les deux']].map(([k, l]) => <button key={k} className={p.rapport === k ? 'on' : ''} onClick={() => setP({ ...p, rapport: k })}>{l}</button>)}</div>)}
      <div className="pied-reg"><span className="muted">Les changements s'appliquent tout de suite.</span><button className="btn petit" onClick={saveP}>Enregistrer</button></div>
    </div>
    {recu}
  </>;
}

// Écran Compte rendu : un seul bouton WhatsApp dans la carte du total (envoyer maintenant, gratuit).
// Cette ligne propose l'envoi automatique du soir, avec un bouton simple pour ne pas doubler le bouton vert.
export function BandeWhatsApp({ me, notif, recharger }) {
  const e = me.entreprise, { option } = prix(e);
  const [ouvert, setOuvert] = useState(false);
  if (e.option_whatsapp) return <div className="card owa-bande noprint"><div className="t"><b>Envoyé tout seul chaque soir à 20 h</b><small>Sur le {e.whatsapp_patron || 'numéro du responsable'}</small></div><span className="owa-pill">Activé</span></div>;
  return <>
    <div className="card owa-bande noprint"><div className="t"><b>Le recevoir tout seul à 20 h</b><small>Sur WhatsApp, {dollars(option)} de plus par mois</small></div>
      <button type="button" className="owa-activer" onClick={() => setOuvert(true)}>Activer</button></div>
    <FeuilleActiver me={me} ouvert={ouvert} fermer={() => setOuvert(false)} notif={notif} recharger={recharger} />
  </>;
}
