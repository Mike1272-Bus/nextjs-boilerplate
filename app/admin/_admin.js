'use client';
import { useEffect, useMemo, useState } from 'react';
import { useBureau } from '../_ui/bureau';
import { Icone, Barres, Jauges } from './_outils';
import './admin.css';
import { LogoWhatsApp, TuileWhatsApp } from '../_ui/optionwa';
// Prix payé chaque mois : abonnement de base + option compte rendu WhatsApp
const total = e => Math.round((Number(e?.montant_mensuel ?? 10) + (e?.option_whatsapp ? Number(e.option_whatsapp_prix ?? 1) : 0)) * 100) / 100;

const post = async (action, body) => {
  const r = await fetch('/api/' + action, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  return r.json().catch(() => ({ ok: false, erreur: 'Pas de connexion.' }));
};
const PALETTE = ['#3b4fe4', '#5667e7', '#0f766e', '#16a34a', '#7c3aed', '#be185d', '#c2410c', '#b45309', '#111827', '#dc2626'];

function Couleurs({ c1, c2, onChange }) {
  return (
    <>
      <label>Couleur principale</label>
      <div className="chips">{PALETTE.map(c => <button type="button" key={c} onClick={() => onChange(c, c2)} style={{ background: c, width: 38, height: 38, padding: 0, borderColor: c1 === c ? '#000' : 'transparent' }} />)}
        <input type="color" value={c1} onChange={e => onChange(e.target.value, c2)} style={{ width: 54, height: 40, padding: 2 }} /></div>
      <label>Couleur secondaire (boutons)</label>
      <div className="chips">{PALETTE.map(c => <button type="button" key={c} onClick={() => onChange(c1, c)} style={{ background: c, width: 38, height: 38, padding: 0, borderColor: c2 === c ? '#000' : 'transparent' }} />)}
        <input type="color" value={c2} onChange={e => onChange(c1, e.target.value)} style={{ width: 54, height: 40, padding: 2 }} /></div>
      <div style={{ marginTop: 12, borderRadius: 14, overflow: 'hidden', border: '1px solid #e1e8f3' }}>
        <div style={{ background: c1, color: '#fff', padding: '12px 14px', fontWeight: 800 }}>Aperçu de l'app</div>
        <div style={{ padding: 12, background: '#f3f6fb' }}><div style={{ background: c2, color: '#fff', borderRadius: 12, padding: 12, textAlign: 'center', fontWeight: 800 }}>Enregistrer une vente</div></div>
      </div>
    </>
  );
}

// ---------- Messages WhatsApp prêts à envoyer (wa.me) ----------
const wa = (tel, texte) => `https://wa.me/${String(tel || '').replace(/\D/g, '')}?text=${encodeURIComponent(texte)}`;
const jourJ = n => { const d = new Date(Date.now() + 2 * 3600e3); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const dateFr = d => d ? new Date(d + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : '';
const MSG = {
  lienInstallation: (e, lien) => `Bonjour ${e.patron_nom || ''} 👋\n\nMerci de faire confiance à My automation 🙏\n\nVotre application ${e.nom} est prête à être activée.\n\n📄 Votre facture d'installation : ${e.frais_installation} $\n👉 ${lien}\n\nVous y trouverez les moyens de paiement (M-Pesa, Airtel Money, Orange Money…).\n\nDès que le paiement est confirmé, je vous envoie votre accès.\n\n— Mike, My automation`,
  formulaire: (url) => `Bonjour,\n\nMerci pour votre intérêt pour My automation.\n\nCréez votre compte Hermes vous-même en 1 minute, avec 7 jours gratuits :\n${url}/inscription\n\nMike, My automation`,
  acces: (e, pin, url, recu, vendeurs = []) => `Paiement reçu ✅ Merci ${e.patron_nom || ''} !\n${recu ? `🧾 Votre reçu : ${recu}\n` : ''}\nVotre application ${e.nom} est activée 🎉\n\n📲 Lien : ${url}\n🏢 Code entreprise : ${e.code}\n👤 Nom : ${e.patron_nom || ''}\n🔐 PIN : ${pin || '[votre PIN]'}\n\n${vendeurs.length ? `👥 Codes de vos vendeurs :\n${vendeurs.map(v => `• ${v.nom} : PIN ${v.pin}`).join('\n')}\n\n` : ''}Astuce : ouvrez le lien dans Chrome, puis menu ⋮ → « Ajouter à l'écran d'accueil ».\n\nAbonnement : ${total(e)} $/mois.\nProchain paiement le ${dateFr(e.abonnement_fin)}.\n\n— Mike, My automation`,
  accesEssai: (e, pin, url, vendeurs = []) => `Bonjour ${e.patron_nom || ''} 👋\n\nBienvenue chez My automation 🙏\n\nVotre application ${e.nom} est prête. L'installation est offerte.\n\n🎁 Essai gratuit de 7 jours : du ${dateFr(e.essai_debut || e.installation_payee_le)} au ${dateFr(e.abonnement_fin)}.\nEnsuite : ${total(e)} $ par mois.\n\n📲 Lien : ${url}\n🏢 Code entreprise : ${e.code}\n👤 Nom : ${e.patron_nom || ''}\n🔐 PIN : ${pin || '[votre PIN]'}\n\n${vendeurs.length ? `👥 Codes de vos vendeurs :\n${vendeurs.map(v => `• ${v.nom} : PIN ${v.pin}`).join('\n')}\n\n` : ''}Astuce : ouvrez le lien dans Chrome, puis menu ⋮ → « Ajouter à l'écran d'accueil ».\n\nJe vous préviens 2 jours avant la fin de l'essai.\n\n— Mike, My automation`,
  rappel: (e, lien) => { const essai = e.essai ? 'essai gratuit' : 'abonnement';
    const quand = e.jours > 1 ? `se termine dans ${e.jours} jours, le ${dateFr(e.abonnement_fin)}` : e.jours === 1 ? `se termine demain, le ${dateFr(e.abonnement_fin)}` : e.jours === 0 ? 'se termine aujourd\'hui' : `est terminé depuis le ${dateFr(e.abonnement_fin)}. Votre application est en pause`;
    return `Bonjour ${e.patron_nom || ''} 👋\n\nVotre ${essai} My automation ${quand}.\n\nPour ${e.jours < 0 ? 'la réactiver' : 'garder votre application active'} : ${total(e)} $ par mois.\n📄 Facture : ${lien}\n\nVos articles, ventes et clients restent en sécurité.\n\n— Mike, My automation`; },
  rappelMois: (e, lien) => `Bonjour ${e.patron_nom || ''} 👋\n\nVotre abonnement My automation se termine le ${dateFr(e.abonnement_fin)}.\n\nPour garder votre application active :\n📄 Facture : ${total(e)} $\n👉 ${lien}\n\nVos données restent en sécurité.\n\n— Mike, My automation`,
  moisRecu: (e, recu) => `Paiement reçu ✅ Merci ${e.patron_nom || ''} !\n\nVotre abonnement My automation est prolongé jusqu'au ${dateFr(e.abonnement_fin)}.\n${recu ? `🧾 Votre reçu : ${recu}\n` : ''}\nBonnes ventes 💪\n\n— Mike, My automation`
};
const Envoyer = ({ tel, texte, children }) => <a className="btn sec" style={{ display: 'block', textAlign: 'center', textDecoration: 'none', marginTop: 8 }} href={wa(tel, texte)} target="_blank" rel="noreferrer">{children}</a>;

function Paiement({ v, set }) {
  return (
    <>
      <label>Frais d'installation ($)</label>
      <div className="chips">{[10, 15, 20].map(n => <button type="button" key={n} className={Number(v.frais_installation) === n ? 'on' : ''} onClick={() => set({ frais_installation: n })}>{n} $</button>)}
        <input value={v.frais_installation} onChange={e => set({ frais_installation: e.target.value })} inputMode="decimal" style={{ width: 90 }} /></div>
      <label>Abonnement mensuel ($)</label><input value={v.montant_mensuel} onChange={e => set({ montant_mensuel: e.target.value })} inputMode="decimal" />
      <label>Lien Fondeka – installation</label><input value={v.lien_paiement_installation || ''} onChange={e => set({ lien_paiement_installation: e.target.value })} placeholder="https://…" inputMode="url" />
      <label>Lien Fondeka – abonnement mensuel</label><input value={v.lien_paiement_mensuel || ''} onChange={e => set({ lien_paiement_mensuel: e.target.value })} placeholder="https://…" inputMode="url" />
    </>
  );
}

const cleMensuel = m => Number(m) === 10 ? 'fondeka_mensuel' : 'fondeka_mensuel_' + String(Math.round(Number(m) * 100) / 100).replace('.', '_');
const VIDE = { code: '', couleur: '#3b4fe4', couleur2: '#5667e7', abonnement_actif: true, abonnement_fin: '', frais_installation: 15, montant_mensuel: 10, lien_paiement_installation: '', lien_paiement_mensuel: '' };

// Espace administrateur Hermes (refonte bleu Hermes) : partagé par /admin et /admin/essais
// Fiche client : camembert de ce qu'il paie chaque mois + ses chiffres clés (remplit le bas de la fiche sans grand graphique)
function BrefFiche({ ent, cl }) {
  const base = Number(ent.montant_mensuel ?? 10), opt = ent.option_whatsapp ? Number(ent.option_whatsapp_prix ?? 1) : 0, tot = base + opt;
  const parts = [['Abonnement Hermes', base, '#1f62d8'], ['Compte rendu WhatsApp', opt, '#25D366']];
  const pt = f => [60 + 46 * Math.sin(2 * Math.PI * f), 60 - 46 * Math.cos(2 * Math.PI * f)];
  let a = 0;
  const arcs = parts.filter(x => x[1] > 0).map(([n, v, c]) => { const d0 = a; a += v / Math.max(tot, 1); return [n, c, d0, a]; });
  const euro = n => `${Math.round(n * 100) / 100} $`;
  const tuiles = [['Articles', cl?.nb_articles], ['Ventes', cl?.nb_ventes], ['Boutiques', cl?.nb_boutiques], ['Vendeurs', cl?.nb_vendeurs]];
  const jours = ent.abonnement_fin ? Math.round((new Date(ent.abonnement_fin + 'T12:00:00Z') - new Date(jourJ(0) + 'T12:00:00Z')) / 864e5) : null;
  return <section className="a-carte a-bref"><h3>Ce qu'il paie chaque mois</h3>
    <div className="a-bref-g">
      <div className="a-anneau"><svg viewBox="0 0 120 120" aria-hidden="true">{arcs.map(([n, c, d0, d1]) => {
        if (d1 - d0 >= 0.999) return <circle key={n} cx="60" cy="60" r="46" fill="none" stroke={c} strokeWidth="18" />;
        const [x0, y0] = pt(d0), [x1, y1] = pt(d1); return <path key={n} d={`M${x0} ${y0} A46 46 0 ${d1 - d0 > .5 ? 1 : 0} 1 ${x1} ${y1}`} fill="none" stroke={c} strokeWidth="18" />; })}</svg>
        <div className="a-anneau-c"><b>{euro(tot)}</b><small>par mois</small></div>
        <ul>{parts.map(([n, v, c]) => <li key={n}><i style={{ background: c }} />{n}<b>{n.startsWith('Compte') && !ent.option_whatsapp ? 'Non' : (n.startsWith('Compte') ? '+' : '') + euro(v)}</b></li>)}</ul></div>
    </div>
    <div className="a-quatre">{tuiles.map(([t, v]) => <div key={t}><b>{v ?? '–'}</b><small>{t}</small></div>)}</div>
    {jours != null && <div className="a-proch"><div className="a-proch-t"><span>Prochain paiement</span><b>{new Date(ent.abonnement_fin + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })} · {jours > 0 ? `dans ${jours} jour${jours > 1 ? 's' : ''}` : jours === 0 ? 'aujourd\'hui' : `en retard de ${-jours} jour${-jours > 1 ? 's' : ''}`}</b></div>
      <span className="jauge-d"><i style={{ width: `${Math.max(3, Math.min(100, (30 - Math.max(0, jours)) / 30 * 100))}%` }} /></span></div>}
  </section>;
}

export default function Admin({ debut }) {
  const [cle, setCle] = useState('');
  const [f, setF] = useState({ code: '', nom: '', patron_nom: '', patron_pin: '', whatsapp: '', boutiques: 'Boutique 1', modules: ['stock', 'arrivage'], couleur: '#3b4fe4', couleur2: '#5667e7', abonnement_fin: '',
    frais_installation: 0, montant_mensuel: 10, lien_paiement_installation: '', lien_paiement_mensuel: '', installation_payee: true, essai: true, devise: 'FC' });
  const [m, setM] = useState(VIDE);
  const [ent, setEnt] = useState(null);        // client chargé (suivi du paiement)
  const [pin, setPin] = useState('');          // PIN à envoyer avec l'accès
  const [envoi, setEnvoi] = useState(null);    // message prêt après un paiement
  const [factures_, setFactures] = useState({}); // { installation: id, mensuel: id } factures_ créées
  const [recu, setRecu] = useState('');         // lien du reçu après paiement
  const [pp, setPp] = useState({ nom: '', mpesa: '', airtel: '', orange: '', mtn: '', fondeka_install_10: '', fondeka_install_15: '', fondeka_install_20: '', fondeka_mensuel: '' }); const [msgP, setMsgP] = useState('');
  const [aVerifier, setAVerifier] = useState(null);
  const [msgV, setMsgV] = useState('');
  const confirmerPaiement = async x => {
    if (!window.confirm(`Confirmer le paiement de ${x.nom} (${Number(x.montant)} $, réf. ${x.transaction || '?'}) ? Son abonnement repart pour 1 mois.`)) return;
    setMsgV('…'); const j = await post('admin_paiement', { code: x.code, type: x.type, facture_id: x.id, pin: '', admin_key: cle });
    if (!j.ok) return setMsgV('❌ ' + j.erreur);
    setAVerifier(l => (l || []).filter(y => y.id !== x.id)); setMsgV(`✅ ${x.nom} : abonnement prolongé jusqu'au ${j.entreprise.abonnement_fin}. Hermes se rouvre chez lui.`);
  };
  const refuserPaiement = async x => {
    if (!window.confirm(`Refuser le paiement signalé par ${x.nom} ? Il verra que la référence n'a pas été trouvée et pourra réessayer.`)) return;
    setMsgV('…'); const j = await post('admin_facture_refuser', { id: x.id, admin_key: cle });
    if (!j.ok) return setMsgV('❌ ' + j.erreur);
    setAVerifier(l => (l || []).map(y => y.id === x.id ? { ...y, statut: 'en_attente', operateur: 'refuse' } : y)); setMsgV(`${x.nom} : paiement refusé, la facture repasse à payer.`);
  };
  const [rappels, setRappels] = useState(null);
  const [alerteMsg, setAlerteMsg] = useState('');
  const testerAlerte = async () => {
    setAlerteMsg('Envoi…');
    const j = await post('admin_alerte', { admin_key: cle, envoyer: true });
    if (!j.ok) return setAlerteMsg('❌ ' + j.erreur);
    if (!j.active) return setAlerteMsg('Pas encore réglée : il manque RESEND_API_KEY ou ALERTE_EMAIL dans Vercel.');
    setAlerteMsg(j.envoye ? `✅ Email envoyé (${j.clients} client${j.clients > 1 ? 's' : ''} pour demain). Regarde ta boîte, et les spams la première fois.`
      : `❌ Email non envoyé : ${j.message || j.raison}`);
  };
  const chargerRappels = async () => { const j = await post('admin_rappels', { admin_key: cle }); if (!j.ok) return setMsg2('❌ ' + j.erreur); setRappels(j.rappels); };
  const factureRappel = async x => { const j = await post('admin_facture_creer', { code: x.code, type: 'mensuel', admin_key: cle }); if (!j.ok) return alert(j.erreur);
    setRappels(rs => rs.map(r => r.code === x.code ? { ...r, facture: j.facture_id } : r)); };
  const [inscr, setInscr] = useState(null);     // inscriptions reçues par le formulaire
  const [choix, setChoix] = useState({});       // { [id]: { code, pin, frais } }
  const [vendeursPins, setVendeursPins] = useState([]);
  const [msg, setMsg] = useState(''); const [msg2, setMsg2] = useState('');
  const set = k => e => setF({ ...f, [k]: e.target.value });
  const tog = x => setF({ ...f, modules: f.modules.includes(x) ? f.modules.filter(y => y !== x) : [...f.modules, x] });
  const url = typeof window !== 'undefined' ? window.location.origin : '';
  const lienF = id => `${url}/payer/${id}`;
  const creerFacture = async type => {
    setMsg2('…');
    const j = await post('admin_facture_creer', { code: ent.code, type, admin_key: cle });
    if (!j.ok) return setMsg2('❌ ' + j.erreur);
    setFactures({ ...factures_, [type]: j.facture_id });
    setMsg2(j.existante ? 'Facture déjà créée (non payée) : tu peux la renvoyer 👇' : '✅ Facture créée. Envoie-la 👇');
  };
  const chargerParam = async () => {
    setMsgP('…'); const j = await post('admin_parametres_lire', { admin_key: cle });
    if (!j.ok) return setMsgP('❌ ' + j.erreur);
    setPp({ nom: '', mpesa: '', airtel: '', orange: '', mtn: '', fondeka_install_10: '', fondeka_install_15: '', fondeka_install_20: '', fondeka_mensuel: '', ...j.paiement }); setMsgP('');
  };
  const sauverParam = async () => {
    setMsgP('…'); const j = await post('admin_parametres_ecrire', { ...pp, admin_key: cle });
    setMsgP(j.ok ? '✅ Moyens de paiement enregistrés.' : '❌ ' + j.erreur);
  };
  const suggCode = nom => (String(nom).normalize('NFD').replace(/[^A-Za-z]/g, '').toUpperCase().slice(0, 3) || 'CLI') + String(Math.floor(10 + Math.random() * 90));
  const chargerInscr = async () => {
    const j = await post('admin_inscriptions', { admin_key: cle });
    if (!j.ok) return setMsg('❌ ' + j.erreur);
    setInscr(j.inscriptions);
    const c = {}; j.inscriptions.forEach(x => { c[x.id] = { code: suggCode(x.donnees.entreprise), pin: String(Math.floor(1000 + Math.random() * 9000)), frais: 15 }; });
    setChoix(c);
  };
  const validerInscr = async x => {
    const c = choix[x.id]; setMsg('…');
    const j = await post('admin_inscription_valider', { id: x.id, code: c.code, pin: c.pin, frais_installation: 0, montant_mensuel: 10, admin_key: cle });
    if (!j.ok) return setMsg('❌ ' + j.erreur);
    setInscr(inscr.filter(y => y.id !== x.id));
    setPin(c.pin); setVendeursPins(j.vendeurs); setEnvoi(null); setFactures({}); setRecu('');
    afficher(j.entreprise); setM(mm => ({ ...mm, code: j.entreprise.code }));
    setMsg(`✅ ${j.entreprise.nom} créé : ${j.resume.boutiques} boutique(s), ${j.resume.articles} article(s), ${j.resume.clientes} cliente(s). Code ${j.entreprise.code} · PIN ${c.pin}`);
    setMsg2(`🎁 Essai gratuit jusqu'au ${dateFr(j.entreprise.abonnement_fin)}. Envoie l'accès ci-dessous 👇`);
  };
  const refuserInscr = async x => {
    if (!confirm('Supprimer cette inscription de la liste ?')) return;
    await post('admin_inscription_refuser', { id: x.id, admin_key: cle }); setInscr(inscr.filter(y => y.id !== x.id));
  };
  const verifier = async () => {
    const j = await post('admin_factures', { admin_key: cle });
    if (!j.ok) return setMsg2('❌ ' + j.erreur);
    setAVerifier(j.factures);
  };

  const afficher = (e) => {
    setEnt(e);
    setM({ code: e.code, devise: e.devise || 'FC', pin: '', couleur: e.couleur, couleur2: e.couleur2, abonnement_actif: e.abonnement_actif, abonnement_fin: e.abonnement_fin || '',
      frais_installation: e.frais_installation, montant_mensuel: e.montant_mensuel, lien_paiement_installation: e.lien_paiement_installation || '', lien_paiement_mensuel: e.lien_paiement_mensuel || '',
      option_whatsapp: !!e.option_whatsapp, option_whatsapp_prix: e.option_whatsapp_prix ?? 1 });
  };

  const creer = async e => {
    e.preventDefault(); setMsg('…');
    const j = await post('admin_creer', { ...f, admin_key: cle });
    if (!j.ok) return setMsg('❌ ' + j.erreur);
    setMsg(`✅ Entreprise créée. Code : ${j.code} · Responsable : ${f.patron_nom} · PIN : ${f.patron_pin}`);
    setPin(f.patron_pin); setEnvoi(null); setFactures({}); setRecu(''); afficher(j.entreprise);
    setMsg2(`🎁 Essai gratuit jusqu'au ${dateFr(j.entreprise.abonnement_fin)}. Envoie l'accès ci-dessous 👇`);
  };
  const charger = async (codeForce) => {
    const code = typeof codeForce === 'string' ? codeForce : m.code;
    setMsg2('…'); setEnvoi(null); setPin(''); setFactures({}); setRecu(''); setVendeursPins([]);
    const j = await post('admin_lire', { code, admin_key: cle });
    if (!j.ok) return setMsg2('❌ ' + j.erreur);
    afficher(j.entreprise); setMsg2('Client chargé : ' + j.entreprise.nom);
  };
  const modifier = async e => {
    e.preventDefault(); setMsg2('…');
    const j = await post('admin_modifier', { ...m, admin_key: cle });
    if (!j.ok) return setMsg2('❌ ' + j.erreur);
    afficher({ ...j.entreprise, patron_nom: ent?.patron_nom });
    setMsg2(`✅ ${j.entreprise.nom} : abonnement ${j.entreprise.abonnement_actif ? 'actif' : 'suspendu'}${j.entreprise.abonnement_fin ? ' jusqu\'au ' + j.entreprise.abonnement_fin : ''}, monnaie ${j.entreprise.devise}${j.pin_change ? `, nouveau PIN ${m.pin}` : ''}, enregistré.`);
  };
  const basculerOption = async c => {
    const j = await post('admin_modifier', { code: c.code, option_whatsapp: !c.option_whatsapp, admin_key: cle });
    if (!j.ok) return alert(j.erreur);
    await chargerVue(cle, true);
  };
  const paiement = async type => {
    if (type === 'installation' && pin && !/^\d{4,6}$/.test(pin)) return setMsg2('❌ PIN : 4 à 6 chiffres.');
    setMsg2('…');
    const j = await post('admin_paiement', { code: ent.code, type, pin: type === 'installation' ? pin : '', admin_key: cle });
    if (!j.ok) return setMsg2('❌ ' + j.erreur);
    afficher(j.entreprise); setEnvoi(type); setRecu(j.facture_id ? lienF(j.facture_id) : '');
    setFactures({ ...factures_, [type]: undefined });
    setMsg2(type === 'installation' ? `✅ App activée jusqu'au ${j.entreprise.abonnement_fin}. Envoie l'accès 👇` : `✅ Prolongé jusqu'au ${j.entreprise.abonnement_fin}. Envoie la confirmation 👇`);
  };

  const statut = ent && (ent.essai && ent.abonnement_fin >= jourJ(0) ? { t: `🎁 Essai gratuit du ${dateFr(ent.essai_debut)} au ${dateFr(ent.abonnement_fin)}`, c: '#0f7341' } : !ent.installation_payee ? { t: '⏳ Installation non payée – app bloquée', c: '#b45309' }
    : ent.abonnement_actif && (!ent.abonnement_fin || ent.abonnement_fin >= new Date(Date.now() + 2 * 3600e3).toISOString().slice(0, 10))
      ? { t: `✅ Actif${ent.abonnement_fin ? ' jusqu\'au ' + dateFr(ent.abonnement_fin) : ''}`, c: '#16a34a' } : { t: '⏸️ Abonnement expiré / suspendu', c: '#dc2626' });

  // ---------- Refonte : navigation, données d'ensemble ----------
  const bureau = useBureau();
  const [vue, setVueBrut] = useState(debut || 'tableau');
  const [d, setD] = useState(null);
  const [chargeVue, setChargeVue] = useState(false);
  const [erreurVue, setErreurVue] = useState('');
  const [q, setQ] = useState('');
  const [filtre, setFiltre] = useState('tous');
  const [sel, setSel] = useState(null);
  const [v7, setV7] = useState(null);
  const [ongletE, setOngletE] = useState('en_cours');
  const [graph, setGraph] = useState('mensuel');
  const [ouvertInscr, setOuvertInscr] = useState(null);
  const [nbC, setNbC] = useState(12); const [nbE, setNbE] = useState(8);
  const setVue = x => { setVueBrut(x); if (typeof window !== 'undefined') window.scrollTo(0, 0); };

  const chargerVue = async (k = cle, silence) => {
    if (!k) return;
    if (!silence) setChargeVue(true);
    setErreurVue('');
    const j = await post('admin_vue', { admin_key: k });
    setChargeVue(false);
    if (!j.ok) { setErreurVue(j.erreur || 'Erreur'); if (/Clé/i.test(j.erreur || '')) { try { sessionStorage.removeItem('ma_admin_cle'); } catch {} setD(null); } return; }
    try { sessionStorage.setItem('ma_admin_cle', k); } catch {}
    setD(j);
  };
  useEffect(() => { let k = ''; try { k = sessionStorage.getItem('ma_admin_cle') || ''; } catch {} if (k) { setCle(k); chargerVue(k); } }, []);
  useEffect(() => { if (d && ent) chargerVue(cle, true); }, [ent]);
  useEffect(() => { if (d && vue === 'inscriptions' && !inscr) chargerInscr(); if (d && vue === 'paiements' && !aVerifier) verifier(); if (d && (vue === 'rappels' || vue === 'paiements') && !rappels) chargerRappels(); if (d && (vue === 'moyens' || vue === 'paiements') && !pp.chargé) chargerParam().then(() => setPp(x => ({ ...x, chargé: true }))); }, [vue, d]);
  const chargerV7 = async code => { setV7(null); const j = await post('admin_ventes7', { code, admin_key: cle }); if (j.ok) setV7(j); };
  const ouvrirFiche = code => { setM(mm => ({ ...mm, code })); charger(code); chargerV7(code); setVue('fiche'); };
  const choisir = c => { if (!bureau) return ouvrirFiche(c.code); setSel(c.code); chargerV7(c.code); };
  const sortir = () => { try { sessionStorage.removeItem('ma_admin_cle'); } catch {} setCle(''); setD(null); };

  const auj = d?.aujourdhui || jourJ(0);
  const essaisParCode = useMemo(() => Object.fromEntries((d?.essais || []).map(e => [e.code, e])), [d]);
  const statutDe = c => {
    if (c.essai && c.abonnement_fin && c.abonnement_fin >= auj) return essaisParCode[c.code]?.niveau === 'a_risque' ? 'risque' : 'essai';
    if (!c.installation_payee) return 'attente';
    if (c.abonnement_actif && (!c.abonnement_fin || c.abonnement_fin >= auj)) return 'paye';
    return 'expire';
  };
  const clients = useMemo(() => (d?.clients || []).map(c => ({ ...c, statut: statutDe(c) })), [d, essaisParCode]);
  const cherche = s => !q || (s.nom + ' ' + s.code + ' ' + (s.patron_nom || '') + ' ' + (s.whatsapp_patron || '')).toLowerCase().includes(q.toLowerCase());
  const nb = st => clients.filter(c => st === 'essai' ? c.statut === 'essai' || c.statut === 'risque' : c.statut === st).length;
  const filtres = [['tous', 'Tous', clients.length], ['essai', 'En essai', nb('essai')], ['paye', 'Payés', nb('paye')], ['expire', 'Expirés', nb('expire')], ['risque', 'À risque', nb('risque')], ['whatsapp', 'Avec WhatsApp', clients.filter(c => c.option_whatsapp).length]];
  const visibles = clients.filter(c => (filtre === 'tous' || (filtre === 'whatsapp' ? c.option_whatsapp : filtre === 'essai' ? ['essai', 'risque'].includes(c.statut) : c.statut === filtre)) && cherche(c));

  const factures = d?.factures || [];
  const payees = factures.filter(f => f.statut === 'payee');
  const moisDe = iso => String(iso || '').slice(0, 7);
  const ceMois = auj.slice(0, 7);
  const moisAvant = (n, base = auj) => { const x = new Date(base.slice(0, 7) + '-15T12:00:00Z'); x.setUTCMonth(x.getUTCMonth() - n); return x.toISOString().slice(0, 7); };
  const somme = (liste, mois, type) => liste.filter(f => moisDe(f.payee_le || f.created_at) === mois && (!type || f.type === type)).reduce((t, f) => t + Number(f.montant || 0), 0);
  const encaisse = somme(payees, ceMois), encaisseAvant = somme(payees, moisAvant(1));
  const evol = encaisseAvant ? Math.round((encaisse - encaisseAvant) / encaisseAvant * 100) : null;
  const douzeMois = Array.from({ length: 12 }, (_, k) => moisAvant(11 - k));
  const nomMois = m => new Date(m + '-15T12:00:00Z').toLocaleDateString('fr-FR', { month: 'short' }).replace('.', '');
  const aVerifierNb = factures.filter(f => f.statut === 'declaree').length;
  const joursAvant = j => Math.round((new Date(j + 'T12:00:00Z') - new Date(auj + 'T12:00:00Z')) / 864e5);
  const aRelancer = clients.filter(c => c.installation_payee && c.abonnement_fin && joursAvant(c.abonnement_fin) <= 2 && joursAvant(c.abonnement_fin) >= -7 && c.statut !== 'paye' || (c.statut === 'paye' && joursAvant(c.abonnement_fin || '2999-01-01') <= 2));
  const actifs = clients.filter(c => ['essai', 'risque', 'paye'].includes(c.statut));
  const cetteSemaine = clients.filter(c => joursAvant(String(c.created_at).slice(0, 10)) >= -7).length;
  const essaisEnCours = clients.filter(c => ['essai', 'risque'].includes(c.statut));
  const finissent = essaisEnCours.filter(c => joursAvant(c.abonnement_fin) <= 2).length;
  const tousEssais = d?.essais || [];
  const convertis = tousEssais.filter(e => e.statut_effectif === 'converti').length;
  const taux = tousEssais.length ? Math.round(convertis / tousEssais.length * 100) : 0;
  const LIB = { essai: 'Essai', risque: 'À risque', paye: 'Payé', expire: 'Expiré', attente: 'En attente' };
  const finTxt = c => c.abonnement_fin ? new Date(c.abonnement_fin + 'T12:00:00Z').toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }).replace('.', '') : '—';
  const dollars = n => `${Math.round(Number(n || 0) * 100) / 100} $`;
  const semaines = Array.from({ length: 8 }, (_, k) => 7 - k);
  const parSemaine = liste => semaines.map(s => liste.filter(x => { const j = -joursAvant(String(x).slice(0, 10)); return j >= s * 7 && j < (s + 1) * 7; }).length);
  const semIso = iso => { const x = new Date(iso + 'T12:00:00Z'); const j = (x.getUTCDay() + 6) % 7; x.setUTCDate(x.getUTCDate() - j + 3); const a = new Date(Date.UTC(x.getUTCFullYear(), 0, 4)); return 1 + Math.round(((x - a) / 864e5 - 3 + ((a.getUTCDay() + 6) % 7)) / 7); };
  const decale = n => { const x = new Date(auj + 'T12:00:00Z'); x.setUTCDate(x.getUTCDate() + n); return x.toISOString().slice(0, 10); };
  const etiqSem = semaines.map(s => 'S' + semIso(decale(-s * 7)));
  const premier = (sel && clients.find(c => c.code === sel)) || (bureau && vue === 'clients' ? visibles[0] : null) || null;
  useEffect(() => { if (bureau && vue === 'clients' && !sel && visibles[0]) chargerV7(visibles[0].code); }, [bureau, vue, d]);
  const telFr = t => { const n = String(t || '').replace(/\D/g, ''), l = n.startsWith('243') ? '0' + n.slice(3) : n; return l.replace(/^(\d{4})(\d{3})(\d{3})$/, '$1 $2 $3'); };
  const ini = s => String(s || '?').trim()[0]?.toUpperCase() || '?';

  // ---------- Petits éléments ----------
  const Note = ({ t }) => { if (!t) return null; const ok = /^✅/.test(t), ko = /^❌/.test(t);
    return <p className={'a-note' + (ok ? ' ok' : ko ? ' ko' : '')}>{ok && <Icone n="valide" t={18} />}{ko && <Icone n="alerte" t={18} />}{t.replace(/^[^\p{L}\p{N}«(]+/u, '')}</p>; };
  const Badge = ({ s }) => <span className={'a-st ' + s}>{LIB[s]}</span>;
  const Kpi = ({ ic, l, v, s, fort, ton }) => <div className={'a-kpi' + (fort ? ' fort' : '')}><div className="a-kpi-t"><span className="ico-k"><Icone n={ic} t={20} /></span>{l}</div><b className={ton ? 't-' + ton : ''}>{v}</b><small>{s}</small></div>;
  const Wa = ({ tel, children, cls }) => tel ? <a className={cls || 'a-lien wa'} href={wa(tel, '')} target="_blank" rel="noreferrer"><Icone n="whatsapp" t={17} />{children}</a> : null;
  const Courbe = ({ valeurs, etiquettes }) => {
    const W = 760, H = 210, mx = Math.max(1, ...valeurs), pts = valeurs.map((v, i) => [20 + i * (W - 40) / (valeurs.length - 1), 18 + (H - 36) * (1 - v / mx)]);
    const ligne = pts.map(p => p.join(',')).join(' '), k = valeurs.length - 1;
    return <div className="a-courbe"><svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <defs><linearGradient id="gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#3b93f4" stopOpacity=".28" /><stop offset="1" stopColor="#3b93f4" stopOpacity="0" /></linearGradient></defs>
      {[0, 1, 2, 3].map(g => <line key={g} x1="0" x2={W} y1={18 + g * (H - 36) / 3} y2={18 + g * (H - 36) / 3} stroke="#e3ebf6" strokeDasharray="4 6" />)}
      <polygon points={`${pts[0][0]},${H - 18} ${ligne} ${pts[k][0]},${H - 18}`} fill="url(#gc)" />
      <polyline points={ligne} fill="none" stroke="#2a78ea" strokeWidth="3" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      <line x1={pts[k][0]} x2={pts[k][0]} y1={pts[k][1]} y2={H - 18} stroke="#2a78ea" strokeDasharray="3 5" />
    </svg><b className="a-bulle" style={{ left: `${pts[k][0] / W * 100}%`, top: `${pts[k][1] / H * 100}%` }}>{dollars(valeurs[k])}</b>
      <div className="a-axe">{etiquettes.map((e, i) => <span key={i} className={i === k ? 'fort' : ''}>{e}</span>)}</div></div>;
  };
  const Anneau = () => {
    const parts = [['paye', '#1f62d8'], ['essai', '#6fb2f7'], ['attente', '#5ee8b8'], ['expire', '#f4a25b']].map(([k, c]) => [k, c, k === 'essai' ? nb('essai') : nb(k)]);
    const tot = Math.max(1, clients.length); let a = 0;
    const arcs = parts.map(([k, c, v]) => { const deb = a; a += v / tot; return [k, c, v, deb, a]; });
    const pt = f => [60 + 46 * Math.sin(2 * Math.PI * f), 60 - 46 * Math.cos(2 * Math.PI * f)];
    return <div className="a-anneau"><svg viewBox="0 0 120 120" aria-hidden="true">
      {clients.length === 0 ? <circle cx="60" cy="60" r="46" fill="none" stroke="#e3ebf6" strokeWidth="18" /> : arcs.filter(x => x[2] > 0).map(([k, c, v, d0, d1]) => {
        if (d1 - d0 >= 0.999) return <circle key={k} cx="60" cy="60" r="46" fill="none" stroke={c} strokeWidth="18" />;
        const [x0, y0] = pt(d0), [x1, y1] = pt(d1); return <path key={k} d={`M${x0} ${y0} A46 46 0 ${d1 - d0 > .5 ? 1 : 0} 1 ${x1} ${y1}`} fill="none" stroke={c} strokeWidth="18" />; })}
    </svg><div className="a-anneau-c"><b>{clients.length}</b><small>clients</small></div>
      <ul>{parts.map(([k, c, v]) => <li key={k}><i style={{ background: c }} />{{ paye: 'Payés', essai: 'En essai', attente: 'En attente', expire: 'Expirés' }[k]}<b>{v}</b></li>)}</ul></div>;
  };
  const TableClients = ({ liste, wa: avecWa, max }) => !liste.length ? <p className="a-vide">Aucun client ici pour le moment.</p> : bureau ?
    <table className="a-table"><thead><tr><th>Code</th><th>Entreprise</th>{avecWa && <th>WhatsApp</th>}<th>Statut</th><th>Fin</th>{avecWa && <th className="n">Par mois</th>}<th className="n">Articles</th><th className="n">Ventes</th><th /></tr></thead>
      <tbody>{liste.slice(0, max || 999).map(c => <tr key={c.code} className={avecWa && premier?.code === c.code ? 'sel' : ''} onClick={() => avecWa ? choisir(c) : ouvrirFiche(c.code)}>
        <td><span className="a-code">{c.code}</span></td><td><b>{c.nom}</b></td>
        {avecWa && <td>{c.option_whatsapp ? <span className="a-owa"><LogoWhatsApp t={18} />Activé</span> : <span className="muted">Non</span>}</td>}
        <td><Badge s={c.statut} /></td><td>{finTxt(c)}</td>{avecWa && <td className="n"><b>{total(c)} $</b></td>}<td className="n">{c.nb_articles}</td><td className="n">{c.nb_ventes}</td>
        <td><button type="button" className="a-lien" onClick={ev => { ev.stopPropagation(); ouvrirFiche(c.code); }}>Ouvrir</button></td></tr>)}</tbody></table>
    : <div className="a-liste">{liste.slice(0, max || 999).map(c => <button type="button" key={c.code} className="a-ligne" onClick={() => ouvrirFiche(c.code)}>
      <span className="a-ini">{ini(c.nom)}</span><span className="t"><b>{c.nom}</b><small>{c.code} · {c.statut === 'paye' ? 'jusqu\'au ' + finTxt(c) : c.statut === 'expire' ? 'fini le ' + finTxt(c) : 'fin ' + finTxt(c)}</small></span><Badge s={c.statut} /></button>)}</div>;

  // ---------- Écrans ----------
  const titres = { tableau: ['Bonjour Mike', 'Tableau de bord'], clients: [`${clients.length} client${clients.length > 1 ? 's' : ''}`, 'Clients'], inscriptions: [`${inscr ? inscr.length : d?.inscriptions || 0} demande(s) à traiter`, 'Inscriptions'],
    essais: ['Essais gratuits de 7 jours', 'Suivi des essais'], paiements: ['Abonnements Hermes', 'Paiements'], rappels: ['Essais et mois qui se terminent', 'Rappels de paiement'],
    moyens: ['Affichés sur toutes les factures', 'Moyens de paiement'], creer: ['Nouveau client', 'Créer un client'], parametres: ['Espace administrateur', 'Paramètres'], aide: ['Les gestes du quotidien', 'Aide'],
    fiche: [ent ? `Code ${ent.code}` : 'Client', ent ? ent.nom : 'Fiche client'] };
  const aFaire = [
    ...(d?.inscriptions ? [{ ic: 'ajout_client', t: `${d.inscriptions} nouvelle${d.inscriptions > 1 ? 's' : ''} inscription${d.inscriptions > 1 ? 's' : ''}`, s: 'À créer en essai 7 jours', a: 'Voir', f: () => setVue('inscriptions') }] : []),
    ...factures.filter(f => f.statut === 'declaree').slice(0, 2).map(f => ({ ic: 'portefeuille', t: 'Paiement à vérifier', s: `${f.nom} · ${dollars(f.montant)}`, a: 'Vérifier', f: () => ouvrirFiche(f.code) })),
    ...essaisEnCours.filter(c => c.statut === 'risque' || joursAvant(c.abonnement_fin) <= 1).slice(0, 3).map(c => ({ ic: 'cloche', t: c.nom, s: joursAvant(c.abonnement_fin) === 0 ? 'Essai fini aujourd\'hui' : joursAvant(c.abonnement_fin) === 1 ? 'Essai fini demain' : 'Essai à risque', a: 'WhatsApp', tel: c.whatsapp_patron, f: () => ouvrirFiche(c.code) })),
    ...clients.filter(c => c.statut === 'expire' && joursAvant(c.abonnement_fin || auj) >= -7).slice(0, 2).map(c => ({ ic: 'calendrier', t: c.nom, s: `Fini le ${finTxt(c)}`, a: 'Relancer', f: () => setVue('rappels') }))
  ].slice(0, 5);
  const ListeAFaire = () => !aFaire.length ? <p className="a-vide">Rien d'urgent aujourd'hui.</p> : <div className="a-faire">{aFaire.map((x, i) => <div key={i} className="a-fl">
    <span className="ico-k"><Icone n={x.ic} t={20} /></span><span className="t"><b>{x.t}</b><small>{x.s}</small></span>
    {x.tel ? <Wa tel={x.tel} cls="a-pill wa">{x.a}</Wa> : <button type="button" className="a-pill" onClick={x.f}>{x.a}</button>}</div>)}</div>;

  const ecranTableau = <>
    <div className="a-kpis">
      <Kpi fort ic="clients" l="Clients actifs" v={actifs.length} s={`+${cetteSemaine} cette semaine`} />
      <Kpi ic="barres" l="Essais gratuits" v={essaisEnCours.length} s={`${finissent} finissent dans 2 jours`} />
      <Kpi ic="portefeuille" l="Encaissé ce mois" v={dollars(encaisse)} s={evol === null ? 'premier mois suivi' : `${evol >= 0 ? '+' : ''}${evol} % vs le mois dernier`} />
      <Kpi ic="cloche" l="À relancer" v={aRelancer.length} s="essais et mois qui finissent" ton={aRelancer.length ? 'att' : ''} />
    </div>
    {!bureau && <div className="a-raccourcis">{[['inscriptions', 'boite', 'Inscriptions', d?.inscriptions], ['essais', 'barres', 'Essais'], ['rappels', 'cloche', 'Rappels', aRelancer.length], ['moyens', 'carte', 'Paiement'], ['aide', 'aide', 'Aide']].map(([k, ic, l, n]) =>
      <button type="button" key={k} onClick={() => setVue(k)}><span><Icone n={ic} t={22} />{n ? <em>{n}</em> : null}</span>{l}</button>)}</div>}
    <div className="a-grille g-21">
      <section className="a-carte"><div className="a-h"><h3>Encaissements</h3>
        <div className="a-seg">{[['mensuel', 'Abonnements'], ['installation', 'Installations']].map(([k, l]) => <button type="button" key={k} className={graph === k ? 'on' : ''} onClick={() => setGraph(k)}>{l}</button>)}</div>
        {bureau && <span className="a-tag">12 derniers mois</span>}</div>
        {bureau ? <Courbe valeurs={douzeMois.map(m => somme(payees, m, graph))} etiquettes={douzeMois.map(nomMois)} />
          : <Barres valeurs={douzeMois.map(m => somme(payees, m, graph))} etiquettes={douzeMois.map(m => nomMois(m)[0].toUpperCase())} fort={11} format={dollars} haut={140} />}</section>
      <section className="a-carte"><h3>Clients par statut</h3><Anneau />
        <div className="a-taux"><div><span>Essais devenus payants</span><b>{taux} %</b></div><span className="jauge-d"><i style={{ width: `${Math.max(2, taux)}%` }} /></span><small>{convertis} sur {tousEssais.length} depuis le début</small></div></section>
    </div>
    <div className="a-grille g-21">
      <section className="a-carte"><div className="a-h"><h3>Clients</h3>
        <div className="a-seg">{filtres.slice(0, 4).map(([k, l]) => <button type="button" key={k} className={filtre === k ? 'on' : ''} onClick={() => setFiltre(k)}>{l}</button>)}</div></div>
        <TableClients liste={visibles} max={bureau ? 7 : 6} />
        {visibles.length > 7 && <button type="button" className="a-plus" onClick={() => setVue('clients')}>Voir les {visibles.length} clients</button>}</section>
      <section className="a-carte af"><h3>À faire aujourd'hui</h3><ListeAFaire />
        <div className="a-semaine"><p className="a-sur">Cette semaine</p><div className="a-trio">
          <div><b>{cetteSemaine}</b><small>nouveaux clients</small></div>
          <div><b>{dollars(payees.filter(f => -joursAvant(String(f.payee_le || f.created_at).slice(0, 10)) < 7).reduce((t, f) => t + Number(f.montant || 0), 0))}</b><small>encaissés</small></div>
          <div><b>{tousEssais.filter(e => e.statut_effectif === 'en_cours' && e.active).length}</b><small>essais activés</small></div></div></div></section>
    </div>
  </>;

  const fichePanneau = premier && <aside className="a-carte a-panneau">
    <div className="a-pt"><span className="a-ini grand">{ini(premier.nom)}</span><div><h3>{premier.nom}</h3><small>Code {premier.code}{premier.patron_nom ? ' · ' + premier.patron_nom : ''}</small></div></div>
    <dl className="a-dl">
      <div><dt>Statut</dt><dd><Badge s={premier.statut} />{essaisParCode[premier.code] && ['essai', 'risque'].includes(premier.statut) ? ` jour ${essaisParCode[premier.code].jour_essai} sur ${7 + (essaisParCode[premier.code].jours_prolongation || 0)}` : ''}</dd></div>
      <div><dt>{['essai', 'risque'].includes(premier.statut) ? 'Fin de l\'essai' : 'Payé jusqu\'au'}</dt><dd>{finTxt(premier)}</dd></div>
      <div><dt>Modules</dt><dd>{(premier.modules || []).map(x => x === 'stock' ? 'Stock' : 'Arrivage').join(' · ') || '—'}</dd></div>
      <div><dt>Boutiques</dt><dd>{premier.nb_boutiques}</dd></div><div><dt>Vendeurs</dt><dd>{premier.nb_vendeurs}</dd></div>
      <div><dt>Responsable</dt><dd>{premier.patron_nom || '—'}</dd></div>
      <div><dt>WhatsApp</dt><dd>{premier.whatsapp_patron ? <span className="a-tel"><Icone n="whatsapp" t={15} />{telFr(premier.whatsapp_patron)}</span> : '—'}</dd></div>
      <div><dt>Client depuis</dt><dd>{new Date(premier.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', year: 'numeric' })}</dd></div>
      <div><dt>Abonnement</dt><dd>{premier.montant_mensuel} $ par mois</dd></div>
      {premier.option_whatsapp && <div><dt>Compte rendu WhatsApp</dt><dd>+{premier.option_whatsapp_prix ?? 1} $</dd></div>}
      <div><dt>Total par mois</dt><dd><b>{total(premier)} $</b></dd></div>
      <div><dt>Activé</dt><dd>{premier.nb_articles >= 5 && premier.nb_ventes >= 1 ? <span className="a-ok"><Icone n="valide" t={17} />5 articles et 1 vente</span> : `${premier.nb_articles} articles · ${premier.nb_ventes} ventes`}</dd></div>
    </dl>
    <div className="a-owa-bloc"><TuileWhatsApp t={38} /><span className="t"><b>Envoi automatique</b><small>{premier.option_whatsapp ? 'Compte rendu chaque soir à 20 h' : 'Pas activé par le client'}</small></span>
      <button type="button" role="switch" aria-checked={!!premier.option_whatsapp} aria-label="Compte rendu WhatsApp" className={'a-inter' + (premier.option_whatsapp ? ' on' : '')} onClick={() => basculerOption(premier)}><i /></button></div>
    <p className="a-sur">Ventes des 7 jours</p>
    {v7 ? <Barres valeurs={v7.ventes} etiquettes={v7.jours.map(j => new Date(j + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'short' }).slice(0, 2))} fort={6} format={v => v} haut={130} /> : <div className="squelette" style={{ height: 130 }} />}
    <div className="a-actions"><button type="button" className="btn" onClick={() => ouvrirFiche(premier.code)}><Icone n="lien" t={19} />Paiement et accès</button>
      <div className="a-2">{premier.whatsapp_patron && <Wa tel={premier.whatsapp_patron} cls="btn sec">WhatsApp</Wa>}<button type="button" className="btn sec" onClick={() => ouvrirFiche(premier.code)}><Icone n="horloge" t={18} />Prolonger</button></div></div>
  </aside>;
  const ecranClients = <>
    <div className="a-chips">{filtres.map(([k, l, n]) => <button type="button" key={k} className={filtre === k ? 'on' : ''} onClick={() => setFiltre(k)}>{l} · {n}</button>)}</div>
    <div className={'a-grille' + (bureau ? ' g-clients' : '')}>
      <div className="a-col">
        <section className="a-carte"><TableClients liste={visibles} wa max={nbC} />{visibles.length > nbC && <button type="button" className="a-plus" onClick={() => setNbC(nbC + 12)}>Voir {Math.min(12, visibles.length - nbC)} clients de plus ({visibles.length - nbC} restants)</button>}</section>
        <div className="a-grille g-11">
          <section className="a-carte"><h3>Nouveaux clients par semaine</h3><Barres valeurs={parSemaine(clients.map(c => c.created_at))} etiquettes={etiqSem} fort={7} format={v => v} haut={150} /></section>
          <section className="a-carte"><h3>Clients par statut</h3><Jauges lignes={[['Payés', nb('paye'), nb('paye')], ['En essai', nb('essai'), nb('essai')], ['En attente', nb('attente'), nb('attente')], ['Expirés', nb('expire'), nb('expire')]]} /></section>
        </div>
      </div>
      {bureau && (fichePanneau || <aside className="a-carte a-panneau vide"><Icone n="clients" t={34} /><p>Choisis un client dans la liste pour voir sa fiche ici.</p></aside>)}
    </div>
  </>;

  const ecranInscriptions = <div className={'a-grille' + (bureau ? ' g-21' : '')}>
    <div className="a-col">
      <section className="a-carte"><div className="a-h"><h3>Nouvelles demandes</h3><span className="a-tag">{inscr ? inscr.length : '…'}</span></div>
        {!inscr ? <div className="squelette" style={{ height: 120 }} /> : inscr.length === 0 ? <p className="a-vide">Aucune nouvelle inscription. Les comptes créés seuls depuis « Créer mon compte » arrivent directement dans Clients.</p>
          : <div className="a-liste">{inscr.map(x => { const dn = x.donnees, c = choix[x.id] || {}; const setC = k => e => setChoix({ ...choix, [x.id]: { ...c, [k]: e.target.value } }); const ouvert = ouvertInscr === x.id;
            return <div key={x.id} className={'a-insc' + (ouvert ? ' ouvert' : '')}>
              <div className="a-ligne"><span className="a-ini">{ini(dn.responsable)}</span><span className="t"><b>{dn.responsable}</b><small>{dn.entreprise}{dn.activite ? ' · ' + dn.activite : ''}</small></span>
                {bureau && <span className="a-tel"><Icone n="whatsapp" t={16} />{telFr(dn.whatsapp)}</span>}{bureau && <span className="muted">{dn.ville || ''}</span>}
                <span className="muted">{new Date(x.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>
                <button type="button" className="a-pill vert" onClick={() => setOuvertInscr(ouvert ? null : x.id)}><Icone n="ajout_client" t={16} />Créer en essai</button>
                <button type="button" className="a-lien" onClick={() => refuserInscr(x)}>Ignorer</button></div>
              {ouvert && <div className="a-insc-d">
                <p>{dn.boutiques.length} boutique(s) · {dn.vendeurs.length} vendeur(s) · {dn.articles.length} article(s) · {dn.clientes.length} cliente(s) · compte rendu {dn.rapport === 'les_deux' ? 'soir et semaine' : dn.rapport}</p>
                <div className="a-champs"><div><label>Code de connexion</label><input value={c.code || ''} onChange={setC('code')} /></div><div><label>PIN du responsable</label><input value={c.pin || ''} onChange={setC('pin')} inputMode="numeric" maxLength={6} /></div></div>
                <p className="a-ok"><Icone n="valide" t={17} />Installation offerte · essai gratuit du {dateFr(jourJ(0))} au {dateFr(jourJ(7))}</p>
                <button type="button" className="btn" onClick={() => validerInscr(x)}><Icone n="ajout_client" t={19} />Créer ce client (essai 7 jours)</button></div>}
            </div>; })}</div>}
        <Note t={msg} />{vendeursPins.length > 0 && <p className="a-note">PIN vendeurs à envoyer avec l'accès : {vendeursPins.map(v => `${v.nom} ${v.pin}`).join(' · ')}</p>}
        {ent && msg2 && vue === 'inscriptions' && <><Note t={msg2} /><button type="button" className="btn sec" onClick={() => setVue('fiche')}>Ouvrir la fiche de {ent.nom}</button></>}
      </section>
      <section className="a-carte"><div className="a-h"><h3>Comptes créés par semaine</h3><span className="a-tag">8 semaines</span></div><Barres valeurs={parSemaine(clients.map(c => c.created_at))} etiquettes={etiqSem} fort={7} format={v => v} haut={170} /></section>
    </div>
    <div className="a-col">
      <section className="a-carte"><h3>Formulaire d'inscription</h3><p className="muted">Partage ce lien : la personne crée son compte en 4 champs et son essai de 7 jours démarre tout seul.</p>
        <div className="a-copie"><span>{url.replace(/^https?:\/\//, '')}/inscription</span><button type="button" className="a-lien" onClick={() => navigator.clipboard?.writeText(url + '/inscription')}><Icone n="copier" t={16} />Copier</button></div>
        <a className="btn" href={wa('', MSG.formulaire(url))} target="_blank" rel="noreferrer"><Icone n="whatsapp" t={19} />Partager sur WhatsApp</a>
        <a className="a-lien centre" href="/inscription" target="_blank" rel="noreferrer">Voir le formulaire</a></section>
      <section className="a-carte"><h3>Comptes par statut</h3><Jauges lignes={[['Payés', nb('paye'), nb('paye')], ['En essai', nb('essai'), nb('essai')], ['Expirés', nb('expire'), nb('expire')]]} /></section>
    </div>
  </div>;

  const essaisListe = { en_cours: tousEssais.filter(e => e.statut_effectif === 'en_cours').sort((a, b) => a.jours_restants - b.jours_restants), expire: tousEssais.filter(e => e.statut_effectif === 'expire'), converti: tousEssais.filter(e => e.statut_effectif === 'converti') }[ongletE] || [];
  const infoE = e => clients.find(c => c.code === e.code) || {};
  const dernier = x => { if (!x) return 'jamais'; const j = -joursAvant(new Date(new Date(x).getTime() + 2 * 3600e3).toISOString().slice(0, 10)); return j <= 0 ? 'aujourd\'hui' : j === 1 ? 'hier' : `il y a ${j} jours`; };
  const ecranEssais = <>
    <div className="a-kpis">
      <Kpi fort ic="barres" l="En essai" v={tousEssais.filter(e => e.statut_effectif === 'en_cours').length} s={`+${clients.filter(c => c.essai && joursAvant(String(c.created_at).slice(0, 10)) >= -7).length} cette semaine`} />
      <Kpi ic="valide" l="Activés" v={tousEssais.filter(e => e.statut_effectif === 'en_cours' && e.active).length} s="5 articles et 1 vente" ton="ok" />
      <Kpi ic="horloge" l="Finissent bientôt" v={tousEssais.filter(e => e.statut_effectif === 'en_cours' && e.jours_restants <= 2).length} s="dans 2 jours ou moins" ton="att" />
      <Kpi ic="hausse" l="Devenus payants" v={`${taux} %`} s={`${convertis} sur ${tousEssais.length} depuis le début`} />
    </div>
    <div className={'a-grille' + (bureau ? ' g-21' : '')}>
      <section className="a-carte"><div className="a-h"><h3>Essais</h3>
        <div className="a-seg">{[['en_cours', 'En cours'], ['expire', 'Expirés'], ['converti', 'Convertis']].map(([k, l]) => <button type="button" key={k} className={ongletE === k ? 'on' : ''} onClick={() => setOngletE(k)}>{l}</button>)}</div></div>
        {!essaisListe.length ? <p className="a-vide">Aucun essai ici pour le moment.</p> : bureau ?
          <table className="a-table"><thead><tr><th>Client</th><th>Avancement</th><th className="n">Articles</th><th className="n">Ventes</th><th>Activé</th><th>Dernière visite</th><th /></tr></thead>
            <tbody>{essaisListe.slice(0, nbE).map(e => { const c = infoE(e), tot = 7 + (e.jours_prolongation || 0), pct = Math.min(100, (e.jour_essai || 0) / tot * 100), mal = !e.active && (e.jour_essai || 0) >= 3;
              return <tr key={e.code} onClick={() => ouvrirFiche(e.code)}><td><b>{c.nom || e.code}</b><small className="d">{e.code}</small></td>
                <td><span className="a-av"><span className={'jauge-d' + (mal ? ' mal' : '')}><i style={{ width: `${Math.max(4, pct)}%` }} /></span>{e.statut_effectif === 'en_cours' ? `jour ${Math.min(e.jour_essai, tot)}/${tot}` : e.statut_effectif === 'converti' ? 'payant' : 'fini'}</span></td>
                <td className="n">{e.nb_articles}</td><td className="n">{e.ventes_valides}</td>
                <td>{e.active ? <span className="a-ok"><Icone n="valide" t={16} />Activé</span> : <span className="muted">Pas encore</span>}</td>
                <td className={e.niveau === 'a_risque' ? 'rouge' : ''}>{dernier(e.derniere_activite)}</td>
                <td>{e.active || e.statut_effectif === 'converti' ? <button type="button" className="a-lien">Ouvrir</button> : <span onClick={ev => ev.stopPropagation()}><Wa tel={c.whatsapp_patron} cls="a-pill wa">Relancer</Wa></span>}</td></tr>; })}</tbody></table>
          : <div className="a-liste">{essaisListe.slice(0, nbE).map(e => { const c = infoE(e), tot = 7 + (e.jours_prolongation || 0), mal = !e.active && (e.jour_essai || 0) >= 3;
            return <div key={e.code} className="a-essai" onClick={() => ouvrirFiche(e.code)}><div className="a-eh"><b>{c.nom || e.code}</b>{e.active ? <span className="a-st paye">Activé</span> : <Wa tel={c.whatsapp_patron} cls="a-pill">Relancer</Wa>}</div>
              <small>jour {Math.min(e.jour_essai, tot)} sur {tot} · {e.nb_articles} articles · {e.ventes_valides} ventes</small><span className={'jauge-d' + (mal ? ' mal' : '')}><i style={{ width: `${Math.max(4, Math.min(100, e.jour_essai / tot * 100))}%` }} /></span></div>; })}</div>}
        {essaisListe.length > nbE && <button type="button" className="a-plus" onClick={() => setNbE(nbE + 8)}>Voir {Math.min(8, essaisListe.length - nbE)} essais de plus ({essaisListe.length - nbE} restants)</button>}
      </section>
      <div className="a-col">
        <section className="a-carte"><h3>À relancer aujourd'hui</h3>{(() => { const r = tousEssais.filter(e => e.statut_effectif === 'en_cours' && (e.niveau === 'a_risque' || (!e.active && e.jours_restants <= 2))).slice(0, 5);
          return !r.length ? <p className="a-vide">Personne à relancer pour le moment.</p> : <div className="a-faire">{r.map(e => { const c = infoE(e); return <div key={e.code} className="a-fl"><span className="ico-k att"><Icone n="alerte" t={20} /></span>
            <span className="t"><b>{c.nom || e.code}</b><small>{e.nb_articles} articles, {e.ventes_valides} vente(s) · {dernier(e.derniere_activite)}</small></span><Wa tel={c.whatsapp_patron} cls="a-pill wa">WhatsApp</Wa></div>; })}</div>; })()}</section>
        <section className="a-carte"><h3>Où en sont les essais</h3>{(() => { const ec = tousEssais.filter(e => e.statut_effectif === 'en_cours'); return <Jauges lignes={[
          ['Activés (5 articles et 1 vente)', ec.filter(e => e.active).length, ec.filter(e => e.active).length],
          ['Ont commencé, pas encore activés', ec.filter(e => !e.active && (e.nb_articles > 0 || e.ventes_valides > 0)).length, ec.filter(e => !e.active && (e.nb_articles > 0 || e.ventes_valides > 0)).length],
          ['Rien fait pour le moment', ec.filter(e => !e.nb_articles && !e.ventes_valides).length, ec.filter(e => !e.nb_articles && !e.ventes_valides).length],
          ['Finissent dans 2 jours ou moins', ec.filter(e => e.jours_restants <= 2).length, ec.filter(e => e.jours_restants <= 2).length]]} />; })()}</section>
        <section className="a-carte"><h3>Nouveaux essais par semaine</h3><Barres valeurs={parSemaine(tousEssais.map(e => e.debut).filter(Boolean))} etiquettes={etiqSem} fort={7} format={v => v} haut={150} /></section>
      </div>
    </div>
    <p className="a-pied">Rien n'est envoyé tout seul : le bouton WhatsApp ouvre seulement la conversation.</p>
  </>;

  const ListeRappels = ({ max }) => !rappels ? <div className="squelette" style={{ height: 90 }} /> : rappels.length === 0 ? <p className="a-vide">Aucun rappel à envoyer.</p>
    : <div className="a-faire">{rappels.slice(0, max || 99).map(x => <div key={x.code} className="a-fl"><span className={'ico-k' + (x.jours < 0 ? ' dan' : x.jours === 0 ? ' att' : '')}><Icone n="cloche" t={20} /></span>
      <span className="t"><b>{x.nom}</b><small>{x.essai ? 'Essai' : 'Abonnement'} · {x.jours > 0 ? `fin dans ${x.jours} j` : x.jours === 0 ? 'fin aujourd\'hui' : `fini depuis ${-x.jours} j`} · {total(x)} $</small></span>
      {!x.facture ? <button type="button" className="a-pill" onClick={() => factureRappel(x)}>Préparer</button> : <a className="a-pill vert" href={wa(x.whatsapp_patron, MSG.rappel(x, lienF(x.facture)))} target="_blank" rel="noreferrer"><Icone n="envoyer" t={15} />Envoyer</a>}</div>)}</div>;
  const ecranPaiements = <>
    <div className="a-kpis">
      <Kpi fort ic="portefeuille" l="Encaissé ce mois" v={dollars(encaisse)} s={evol === null ? 'premier mois suivi' : `${evol >= 0 ? '+' : ''}${evol} % vs le mois dernier`} />
      <Kpi ic="alerte" l="À vérifier" v={aVerifierNb} s="paiements signalés par les clients" ton={aVerifierNb ? 'att' : ''} />
      <Kpi ic="cloche" l="Rappels à envoyer" v={rappels ? rappels.length : '…'} s="essais et mois qui finissent" />
      <Kpi ic="fermer" l="En retard" v={nb('expire')} s="accès en pause" ton={nb('expire') ? 'dan' : ''} />
    </div>
    <div className={'a-grille' + (bureau ? ' g-21' : '')}>
      <div className="a-col">
        <section className="a-carte"><h3>Paiements à confirmer</h3>{!aVerifier ? <div className="squelette" style={{ height: 70 }} /> : aVerifier.length === 0 ? <p className="a-vide">Rien à vérifier.</p>
          : <div className="a-faire">{aVerifier.map(x => <div key={x.id} className="a-fl"><span className={'ico-k' + (x.statut === 'declaree' ? ' att' : '')}><Icone n="portefeuille" t={20} /></span>
            <span className="t"><b>{x.nom} · {Number(x.montant)} $</b><small>{x.type === 'installation' ? 'Installation' : 'Mois'} · {x.statut === 'declaree' ? `signalé payé via ${x.operateur === 'fondeka_lien' ? 'lien Fondeka' : x.operateur || '?'}${x.transaction ? ' · réf. ' + x.transaction : ''}` : 'facture en attente'}</small></span>
            {x.statut === 'declaree' ? <span className="a-btns"><button type="button" className="a-pill vert" onClick={() => confirmerPaiement(x)}>Confirmer</button><button type="button" className="a-pill rouge" onClick={() => refuserPaiement(x)}>Refuser</button></span>
              : <button type="button" className="a-pill" onClick={() => ouvrirFiche(x.code)}>Voir</button>}</div>)}</div>}
          {aVerifier?.some(x => x.statut === 'declaree') && <p className="a-pied g">Vérifie d'abord dans Fondeka que l'argent est arrivé avec la référence. Confirmer relance l'abonnement pour 1 mois.</p>}<Note t={msgV} /></section>
        <section className="a-carte"><div className="a-h"><h3>Derniers paiements</h3></div>{!payees.length ? <p className="a-vide">Aucun paiement reçu pour le moment.</p> : bureau ?
          <table className="a-table"><thead><tr><th>Date</th><th>Client</th><th>Type</th><th>Moyen</th><th className="n">Montant</th><th>État</th></tr></thead>
            <tbody>{payees.slice(0, 10).map(f => <tr key={f.id} onClick={() => ouvrirFiche(f.code)}><td>{new Date(f.payee_le || f.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</td><td><b>{f.nom}</b></td><td>{f.type === 'installation' ? 'Installation' : 'Mois'}</td><td>{f.operateur || 'Fondeka'}</td><td className="n"><b>{dollars(f.montant)}</b></td><td><span className="a-st paye">Reçu</span></td></tr>)}</tbody></table>
          : <div className="a-faire">{payees.slice(0, 6).map(f => <div key={f.id} className="a-fl"><span className="t"><b>{f.nom}</b><small>{new Date(f.payee_le || f.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })} · {f.operateur || 'Fondeka'}</small></span><b>{dollars(f.montant)}</b></div>)}</div>}</section>
      </div>
      <div className="a-col">
        <section className="a-carte"><h3>Rappels de paiement</h3><ListeRappels max={4} /><p className="a-pied g">Le client reçoit son lien de paiement sur WhatsApp.</p></section>
        <section className="a-carte"><h3>Moyens de paiement</h3><div className="a-faire">{[['Fondeka', 'Liens par montant', Object.keys(pp).some(k => /^fondeka_/.test(k) && pp[k])], ['M-Pesa', 'Numéro de réception', pp.mpesa], ['Airtel Money', 'Numéro de réception', pp.airtel], ['Orange Money', 'Numéro de réception', pp.orange]].map(([n, s, ok]) =>
          <div key={n} className="a-fl"><span className="ico-k"><Icone n="carte" t={20} /></span><span className="t"><b>{n}</b><small>{s}</small></span><span className={'a-st ' + (ok ? 'paye' : 'attente')}>{ok ? 'Actif' : 'À régler'}</span></div>)}</div>
          <button type="button" className="a-plus" onClick={() => setVue('moyens')}><Icone n="parametres" t={17} />Régler les moyens de paiement</button></section>
      </div>
    </div>
  </>;

  const ecranRappels = <div className={'a-grille' + (bureau ? ' g-21' : '')}>
    <section className="a-carte"><div className="a-h"><h3>Rappels à envoyer</h3><button type="button" className="a-lien" onClick={chargerRappels}>Actualiser</button></div>
      <p className="muted">Essais et abonnements qui se terminent dans 2 jours ou moins, ou terminés depuis 7 jours au plus. Prépare la facture du mois, puis envoie le rappel.</p><ListeRappels /><Note t={msg2} /></section>
    <div className="a-col">
      <section className="a-carte"><h3>Alerte par email</h3><p className="muted">Chaque soir à 20h, tu reçois un email avec les clients dont l'essai ou l'abonnement se termine le lendemain. Rien n'est envoyé aux clients.</p>
        <button type="button" className="btn sec" onClick={testerAlerte}><Icone n="envoyer" t={18} />M'envoyer l'alerte de demain</button><Note t={alerteMsg} /></section>
      <section className="a-carte"><h3>Fins prévues, 8 prochaines semaines</h3><Barres valeurs={Array.from({ length: 8 }, (_, s) => clients.filter(c => ['essai', 'risque', 'paye'].includes(c.statut) && c.abonnement_fin && joursAvant(c.abonnement_fin) >= s * 7 && joursAvant(c.abonnement_fin) < (s + 1) * 7).length)} etiquettes={Array.from({ length: 8 }, (_, s) => 'S' + semIso(decale(s * 7)))} fort={0} format={v => v} haut={150} /></section>
    </div>
  </div>;

  // Prix d'abonnement : ceux de Mike, ceux des clients, et ceux qui ont déjà un lien
  const prixMensuels = [...new Set([1, 4.9, 7.9, 8.9, 10, ...clients.map(c => total(c)).filter(n => n > 0),
    ...Object.keys(pp).filter(k => /^fondeka_mensuel_\d/.test(k)).map(k => Number(k.slice(16).replace('_', '.')))])].sort((a, b) => a - b);
  const ecranMoyens = <div className={'a-grille' + (bureau ? ' g-21' : '')}>
    <section className="a-carte"><h3>Liens Fondeka</h3><p className="muted">Un lien par montant, car le montant est fixé dans le lien. Un lien mis sur la fiche d'un client passe avant ces liens généraux.</p>
      <h3 className="h2">Abonnement mensuel</h3><p className="muted">Une ligne par prix. Le client voit le bouton « Payer par lien » seulement si son prix a un lien.</p>
      <div className="a-champs">{prixMensuels.map(m => { const k = cleMensuel(m); return <div key={k}><label>Abonnement {String(m).replace('.', ',')} $ <small>({clients.filter(c => total(c) === m).length} client{clients.filter(c => total(c) === m).length > 1 ? 's' : ''})</small></label>
        <input value={pp[k] || ''} onChange={e => setPp({ ...pp, [k]: e.target.value })} placeholder="https://pay.fondeka.com/p/…" inputMode="url" /></div>; })}</div>
      <h3 className="h2">Installation</h3>
      <div className="a-champs">{[['fondeka_install_10', 'Installation 10 $'], ['fondeka_install_15', 'Installation 15 $'], ['fondeka_install_20', 'Installation 20 $']].map(([k, l]) =>
        <div key={k}><label>{l}</label><input value={pp[k] || ''} onChange={e => setPp({ ...pp, [k]: e.target.value })} placeholder="https://pay.fondeka.com/p/…" inputMode="url" /></div>)}</div>
      <h3 className="h2">Mobile Money (facultatif)</h3>
      <label>Nom qui s'affiche quand on te paie (comme sur la confirmation M-Pesa)</label><input value={pp.nom || ''} onChange={e => setPp({ ...pp, nom: e.target.value })} placeholder="ex : Michée Tambwe" />
      <div className="a-champs">{[['mpesa', 'M-Pesa'], ['airtel', 'Airtel Money'], ['orange', 'Orange Money'], ['mtn', 'MTN MoMo']].map(([k, l]) =>
        <div key={k}><label>Numéro {l}</label><input value={pp[k] || ''} onChange={e => setPp({ ...pp, [k]: e.target.value })} inputMode="tel" /></div>)}</div>
      <div className="a-bas"><button type="button" className="btn" onClick={sauverParam}><Icone n="ok" t={19} />Enregistrer</button></div><Note t={msgP} /></section>
    <section className="a-carte"><h3>Où ça apparaît</h3><div className="a-faire">
      <div className="a-fl"><span className="ico-k"><Icone n="rapport" t={20} /></span><span className="t"><b>Sur chaque facture</b><small>La page de paiement montre ces moyens au client.</small></span></div>
      <div className="a-fl"><span className="ico-k"><Icone n="cloche" t={20} /></span><span className="t"><b>Dans les rappels</b><small>Le lien de la facture est dans le message WhatsApp.</small></span></div>
      <div className="a-fl"><span className="ico-k"><Icone n="portefeuille" t={20} /></span><span className="t"><b>Paiement Fondeka</b><small>Confirmé tout seul, l'accès est prolongé sans clic.</small></span></div></div></section>
  </div>;

  const ecranCreer = <div className={'a-grille' + (bureau ? ' g-21' : '')}>
    <form className="a-carte" onSubmit={creer}><div className="a-h"><h3><span className="ico-k"><Icone n="ajout_client" t={20} /></span>Nouveau client</h3></div>
      <div className="a-champs">
        <div><label>Nom de l'entreprise</label><input value={f.nom} onChange={e => setF({ ...f, nom: e.target.value, code: f.code || '' })} required /></div>
        <div><label>Nom du responsable</label><input value={f.patron_nom} onChange={set('patron_nom')} required /></div>
        <div><label>Numéro WhatsApp</label><input value={f.whatsapp} onChange={set('whatsapp')} inputMode="tel" placeholder="ex : 0831710181" /></div>
        <div><label>Code de connexion (court, sans espace)</label><div className="a-avec"><input value={f.code} onChange={set('code')} placeholder="ex : KAPA4" required /><button type="button" className="a-lien" onClick={() => setF({ ...f, code: suggCode(f.nom) })}>Proposer</button></div></div>
        <div><label>PIN du responsable (4 à 6 chiffres)</label><input value={f.patron_pin} onChange={set('patron_pin')} inputMode="numeric" maxLength={6} required /></div>
        <div><label>Boutiques (séparées par des virgules)</label><input value={f.boutiques} onChange={set('boutiques')} /></div>
      </div>
      <label>Ce que le client utilise</label><div className="a-chips p">{[['stock', 'Gestion du stock'], ['arrivage', 'Nouvel arrivage']].map(([k, l]) => <button type="button" key={k} className={f.modules.includes(k) ? 'on' : ''} onClick={() => tog(k)}>{l}</button>)}</div>
      <label>Monnaie des articles</label><div className="a-chips p">{[['FC', 'Franc congolais (FC)'], ['$', 'Dollar ($)']].map(([k, l]) => <button type="button" key={k} className={f.devise === k ? 'on' : ''} onClick={() => setF({ ...f, devise: k })}>{l}</button>)}</div>
      <div className="a-champs">
        <div><label>Abonnement mensuel après l'essai ($)</label><input value={f.montant_mensuel} onChange={set('montant_mensuel')} inputMode="decimal" /></div>
        <div><label>Lien Fondeka, abonnement mensuel (facultatif)</label><input value={f.lien_paiement_mensuel} onChange={set('lien_paiement_mensuel')} placeholder="https://…" inputMode="url" /></div>
      </div>
      <details className="a-details"><summary>Couleurs de l'app</summary><Couleurs c1={f.couleur} c2={f.couleur2} onChange={(a, b) => setF({ ...f, couleur: a, couleur2: b })} /></details>
      <div className="a-bas"><button type="button" className="btn sec" onClick={() => setVue('tableau')}>Annuler</button><button className="btn"><Icone n="ajout_client" t={19} />Créer le client</button></div>
      <Note t={msg} />{ent && msg2 && vue === 'creer' && <><Note t={msg2} /><button type="button" className="btn sec" onClick={() => setVue('fiche')}>Envoyer l'accès à {ent.nom}</button></>}
    </form>
    <div className="a-col">
      <section className="a-carte"><h3>Ce qui va se passer</h3><div className="a-faire">
        <div className="a-fl"><span className="ico-k ok"><Icone n="valide" t={20} /></span><span className="t"><b>Code entreprise créé</b><small>{f.code || 'Le code choisi'}, donné aussi aux vendeurs</small></span></div>
        <div className="a-fl"><span className="ico-k ok"><Icone n="valide" t={20} /></span><span className="t"><b>Essai de 7 jours</b><small>Du {dateFr(jourJ(0))} au {dateFr(jourJ(7))}, installation offerte</small></span></div>
        <div className="a-fl"><span className="ico-k ok"><Icone n="valide" t={20} /></span><span className="t"><b>Message de bienvenue</b><small>Prêt à envoyer sur WhatsApp après la création</small></span></div></div></section>
      <section className="a-carte"><h3>Derniers clients créés</h3><div className="a-faire">{clients.slice(0, 4).map(c => <div key={c.code} className="a-fl" onClick={() => ouvrirFiche(c.code)}><span className="a-ini">{ini(c.nom)}</span><span className="t"><b>{c.nom}</b><small>{new Date(c.created_at).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</small></span><Badge s={c.statut} /></div>)}</div></section>
    </div>
  </div>;

  const ecranFiche = !ent ? <section className="a-carte"><Note t={msg2} />{!msg2 && <div className="squelette" style={{ height: 160 }} />}</section> : <div className={'a-grille' + (bureau ? ' g-21' : '')}>
    <div className="a-col">
      <section className="a-carte"><div className="a-pt"><span className="a-ini grand">{ini(ent.nom)}</span><div><h3>{ent.nom}</h3><small>Code {ent.code}{ent.patron_nom ? ' · ' + ent.patron_nom : ''}</small></div></div>
        <p className="a-statut" style={{ color: statut.c }}>{statut.t.replace(/^[^\p{L}\p{N}]+/u, '')}</p>
        <p className="muted">Installation {ent.frais_installation} $ · Abonnement {ent.montant_mensuel} ${ent.option_whatsapp ? ` + compte rendu WhatsApp ${ent.option_whatsapp_prix ?? 1} $ = ${total(ent)} $` : ''} par mois</p>{!/^Client chargé/.test(msg2) && <Note t={msg2} />}
        {!ent.whatsapp_patron && <p className="a-note"><Icone n="alerte" t={17} />Pas de WhatsApp enregistré : WhatsApp te demandera de choisir le contact.</p>}</section>
      <section className="a-carte"><h3>Paiement et accès</h3>
        {!ent.installation_payee && <>
          {!factures_.installation ? <button type="button" className="btn sec" onClick={() => creerFacture('installation')}><Icone n="rapport" t={18} />Créer la facture d'installation ({ent.frais_installation} $)</button>
            : <><a className="btn sec" href={wa(ent.whatsapp_patron, MSG.lienInstallation(ent, lienF(factures_.installation)))} target="_blank" rel="noreferrer"><Icone n="whatsapp" t={18} />Envoyer la facture sur WhatsApp</a>
              <a className="a-lien centre" href={lienF(factures_.installation)} target="_blank" rel="noreferrer">Voir la facture</a></>}
          <label>PIN à envoyer avec l'accès</label><input value={pin} onChange={e => setPin(e.target.value)} inputMode="numeric" maxLength={6} placeholder="Laisse vide pour garder le PIN actuel" />
          <button type="button" className="btn" onClick={() => paiement('installation')}><Icone n="ok" t={19} />Paiement installation reçu, activer l'app</button>
        </>}
        {(envoi === 'installation' || (ent.installation_payee && envoi !== 'mensuel')) && <a className="btn sec" href={wa(ent.whatsapp_patron, ent.essai ? MSG.accesEssai(ent, pin, url, vendeursPins) : MSG.acces(ent, pin, url, envoi === 'installation' ? recu : '', vendeursPins))} target="_blank" rel="noreferrer"><Icone n="whatsapp" t={18} />Envoyer l'accès sur WhatsApp</a>}
        {ent.essai && <><label>PIN à mettre dans le message (vide = « [votre PIN] »)</label><input value={pin} onChange={e => setPin(e.target.value)} inputMode="numeric" maxLength={6} /></>}
        {ent.installation_payee && <>
          {!factures_.mensuel ? <button type="button" className="btn sec" onClick={() => creerFacture('mensuel')}><Icone n="rapport" t={18} />Créer la facture du mois ({total(ent)} $)</button>
            : <a className="btn sec" href={wa(ent.whatsapp_patron, MSG.rappelMois(ent, lienF(factures_.mensuel)))} target="_blank" rel="noreferrer"><Icone n="whatsapp" t={18} />Envoyer la facture du mois</a>}
          <button type="button" className="btn" onClick={() => paiement('mensuel')}><Icone n="ok" t={19} />Mois payé, +30 jours{ent.essai ? ' après l\'essai' : ''}</button>
          {envoi === 'mensuel' && <a className="btn sec" href={wa(ent.whatsapp_patron, MSG.moisRecu(ent, recu))} target="_blank" rel="noreferrer"><Icone n="whatsapp" t={18} />Envoyer la confirmation</a>}
        </>}
      </section>
      {v7 && <section className="a-carte"><div className="a-h"><h3>Ventes des 7 jours</h3><span className="a-tag">{v7.ventes.reduce((a, b) => a + b, 0)} ventes</span></div><Barres valeurs={v7.ventes} etiquettes={v7.jours.map(j => new Date(j + 'T12:00:00Z').toLocaleDateString('fr-FR', { weekday: 'short' }).slice(0, 3))} fort={6} format={v => v} haut={150} /></section>}
      <BrefFiche ent={ent} cl={(d?.clients || []).find(c => c.code === ent.code)} />
    </div>
    <form className="a-carte" onSubmit={modifier}><h3>Modifier {ent.nom}</h3>
      <label>Abonnement</label><div className="a-chips p">{[[true, 'Actif'], [false, 'Suspendu']].map(([v, l]) => <button type="button" key={l} className={m.abonnement_actif === v ? 'on' : ''} onClick={() => setM({ ...m, abonnement_actif: v })}>{l}</button>)}</div>
      <label>Payé jusqu'au (vide = sans limite)</label><input type="date" value={m.abonnement_fin} onChange={e => setM({ ...m, abonnement_fin: e.target.value })} />
      {ent.essai && m.abonnement_fin && m.abonnement_fin > ent.abonnement_fin && <>
        <label>Raison de la prolongation de l'essai (obligatoire)</label>
        <input value={m.raison_prolongation || ''} onChange={e => setM({ ...m, raison_prolongation: e.target.value })} maxLength={300} placeholder="ex : attend son salaire" />
        <p className="muted">Une seule prolongation par essai, 3 jours au maximum.</p></>}
      <Paiement v={m} set={x => setM({ ...m, ...x })} />
      <label>Compte rendu WhatsApp (option payante)</label><div className="a-chips p">{[[true, 'Activé'], [false, 'Non']].map(([v, l]) => <button type="button" key={l} className={m.option_whatsapp === v ? 'on' : ''} onClick={() => setM({ ...m, option_whatsapp: v })}>{l}</button>)}</div>
      <label>Prix de l'option ($ par mois)</label><input value={m.option_whatsapp_prix} onChange={e => setM({ ...m, option_whatsapp_prix: e.target.value })} inputMode="decimal" />
      <label>Monnaie des articles</label><div className="a-chips p">{[['FC', 'Franc congolais (FC)'], ['$', 'Dollar ($)']].map(([k, l]) => <button type="button" key={k} className={m.devise === k ? 'on' : ''} onClick={() => setM({ ...m, devise: k })}>{l}</button>)}</div>
      <label>Nouveau PIN du responsable (vide = garder l'actuel)</label><input value={m.pin || ''} onChange={e => setM({ ...m, pin: e.target.value.replace(/\D/g, '') })} inputMode="numeric" maxLength={6} placeholder="ex : 4827" />
      <details className="a-details"><summary>Couleurs de l'app</summary><Couleurs c1={m.couleur} c2={m.couleur2} onChange={(a, b) => setM({ ...m, couleur: a, couleur2: b })} /></details>
      <div className="a-bas"><button className="btn"><Icone n="ok" t={19} />Enregistrer</button></div>
    </form>
  </div>;

  const ecranParametres = <div className={'a-grille' + (bureau ? ' g-11' : '')}>
    <section className="a-carte"><h3>Alerte par email</h3><p className="muted">Chaque soir à 20h, un email avec les clients dont l'essai ou l'abonnement se termine le lendemain.</p>
      <button type="button" className="btn sec" onClick={testerAlerte}><Icone n="envoyer" t={18} />M'envoyer l'alerte de demain</button><Note t={alerteMsg} /></section>
    <section className="a-carte"><h3>Raccourcis</h3><div className="a-faire">
      {!bureau && [['essais', 'barres', 'Suivi des essais', 'Les essais gratuits en cours'], ['inscriptions', 'boite', 'Inscriptions', 'Demandes reçues par le formulaire'], ['rappels', 'cloche', 'Rappels de paiement', 'Essais et mois qui finissent'], ['aide', 'aide', 'Aide', 'Les gestes du quotidien']].map(([k, ic, l, st]) =>
        <div key={k} className="a-fl" onClick={() => setVue(k)}><span className="ico-k"><Icone n={ic} t={20} /></span><span className="t"><b>{l}</b><small>{st}</small></span><Icone n="chevron" t={18} /></div>)}
      <div className="a-fl" onClick={() => setVue('moyens')}><span className="ico-k"><Icone n="carte" t={20} /></span><span className="t"><b>Moyens de paiement</b><small>Liens Fondeka et Mobile Money</small></span><Icone n="chevron" t={18} /></div>
      <div className="a-fl" onClick={() => setVue('inscriptions')}><span className="ico-k"><Icone n="lien" t={20} /></span><span className="t"><b>Formulaire d'inscription</b><small>Le lien à partager aux prospects</small></span><Icone n="chevron" t={18} /></div>
      <div className="a-fl" onClick={sortir}><span className="ico-k dan"><Icone n="sortir" t={20} /></span><span className="t"><b>Fermer l'espace administrateur</b><small>La clé est oubliée sur cet appareil</small></span><Icone n="chevron" t={18} /></div></div></section>
  </div>;

  const ecranAide = <div className={'a-grille' + (bureau ? ' g-11' : '')}>
    <section className="a-carte"><h3>Questions fréquentes</h3><div className="a-faq">{[
      ['Un client a payé par Mobile Money, je fais quoi ?', 'Ouvre sa fiche (Paiements, puis Vérifier), regarde la référence, puis appuie sur « Mois payé, +30 jours ». Envoie ensuite la confirmation.'],
      ['Un essai finit demain, comment relancer ?', 'Dans Rappels, prépare la facture du mois puis envoie le rappel sur WhatsApp. Le message contient le lien de paiement.'],
      ['Prolonger un essai ?', 'Dans la fiche du client, change la date « Payé jusqu\'au » et écris la raison. Une seule prolongation, 3 jours au maximum.'],
      ['Le responsable a oublié son PIN ?', 'Dans la fiche, écris un nouveau PIN dans « Nouveau PIN du responsable » et enregistre, puis envoie-le lui.'],
      ['Suspendre un client qui ne paie pas ?', 'Dans la fiche, choisis « Suspendu » puis Enregistrer. Ses données restent en sécurité.']
    ].map(([qq, r]) => <details key={qq}><summary>{qq}<Icone n="chevron" t={18} /></summary><p>{r}</p></details>)}</div></section>
    <section className="a-carte"><h3>Bon à savoir</h3><div className="a-faire">
      <div className="a-fl"><span className="ico-k"><Icone n="whatsapp" t={20} /></span><span className="t"><b>Rien ne part tout seul</b><small>Chaque bouton WhatsApp ouvre seulement le message prêt.</small></span></div>
      <div className="a-fl"><span className="ico-k"><Icone n="horloge" t={20} /></span><span className="t"><b>Alerte de 20h</b><small>L'email de la veille te dit qui finit demain.</small></span></div>
      <div className="a-fl"><span className="ico-k"><Icone n="valide" t={20} /></span><span className="t"><b>Client activé</b><small>5 articles et 1 vente pendant l'essai.</small></span></div></div></section>
  </div>;

  const ecrans = { tableau: ecranTableau, clients: ecranClients, inscriptions: ecranInscriptions, essais: ecranEssais, paiements: ecranPaiements, rappels: ecranRappels, moyens: ecranMoyens, creer: ecranCreer, fiche: ecranFiche, parametres: ecranParametres, aide: ecranAide };
  const MENU = [['Suivi', [['tableau', 'accueil', 'Tableau de bord'], ['clients', 'clients', 'Clients'], ['inscriptions', 'boite', 'Inscriptions', d?.inscriptions], ['essais', 'barres', 'Suivi des essais']]],
    ['Argent', [['paiements', 'portefeuille', 'Paiements', aVerifierNb], ['rappels', 'cloche', 'Rappels', aRelancer.length], ['moyens', 'carte', 'Moyens de paiement']]]];
  const actif = vue === 'fiche' || vue === 'creer' ? 'clients' : vue;

  if (!d) return (
    <div className="a-entree"><form className="a-carte" onSubmit={e => { e.preventDefault(); chargerVue(); }}>
      <div className="a-marque"><img src="/logo-carton.png" alt="" /><div><b>Hermes</b><small>Administrateur</small></div></div>
      <h1>Espace administrateur</h1><p className="muted">Créer un client, encaisser, envoyer l'accès, gérer l'abonnement.</p>
      <label>Clé administrateur</label><input type="password" value={cle} onChange={e => setCle(e.target.value)} required autoFocus />
      <button className="btn" disabled={chargeVue}>{chargeVue ? 'Chargement…' : 'Ouvrir'}</button>{erreurVue && <p className="a-note ko"><Icone n="alerte" t={18} />{erreurVue}</p>}
    </form></div>
  );

  return (
    <div className="a-app">
      {bureau && <nav className="a-menu" aria-label="Menu administrateur">
        <div className="a-marque"><img src="/logo-carton.png" alt="" /><div><b>Hermes</b><small>Administrateur</small></div></div>
        {MENU.map(([g, items]) => <div key={g} className="a-groupe"><p>{g}</p>{items.map(([k, ic, l, n]) =>
          <button type="button" key={k} className={actif === k ? 'on' : ''} onClick={() => setVue(k)}><span className="ico-m"><Icone n={ic} t={21} /></span>{l}{n ? <em>{n}</em> : null}</button>)}</div>)}
        <div className="a-menu-bas">
          {[['parametres', 'parametres', 'Paramètres'], ['aide', 'aide', 'Aide']].map(([k, ic, l]) => <button type="button" key={k} className={actif === k ? 'on' : ''} onClick={() => setVue(k)}><span className="ico-m"><Icone n={ic} t={21} /></span>{l}</button>)}
          <div className="a-qui"><span className="a-ini">M</span><div><b>Mike</b><small>Administrateur</small></div><button type="button" onClick={sortir} aria-label="Fermer l'espace administrateur"><Icone n="sortir" t={20} /></button></div>
        </div>
      </nav>}
      <main className="a-main">
        <header className="a-entete">
          {!bureau && <img className="a-logo-t" src="/logo-carton.png" alt="" />}
          <div className="a-titre">{vue === 'fiche' && <button type="button" className="a-retour" onClick={() => setVue('clients')} aria-label="Retour aux clients"><Icone n="retour" t={20} /></button>}<div><small>{titres[vue][0]}</small><h1>{titres[vue][1]}</h1></div></div>
          {bureau && ['tableau', 'clients', 'essais', 'paiements', 'inscriptions'].includes(vue) && <label className="a-recherche"><Icone n="recherche" t={19} /><input value={q} onChange={e => { setQ(e.target.value); if (vue !== 'clients' && e.target.value) setVue('clients'); }} placeholder="Chercher un client, un code…" /></label>}
          {bureau ? vue !== 'creer' && <button type="button" className="btn a-creer" onClick={() => setVue('creer')}><Icone n="plus" t={20} />Créer un client</button>
            : vue === 'clients' ? <button type="button" className="a-rond" onClick={() => setVue('creer')} aria-label="Créer un client"><Icone n="plus" t={22} /></button>
            : vue === 'tableau' ? <button type="button" className="a-rond blanc" onClick={() => setVue('rappels')} aria-label="Rappels"><Icone n="cloche" t={21} />{aRelancer.length > 0 && <i />}</button> : null}
        </header>
        {!bureau && vue === 'clients' && <label className="a-recherche"><Icone n="recherche" t={19} /><input value={q} onChange={e => setQ(e.target.value)} placeholder="Chercher un client, un code" /></label>}
        {!bureau && vue === 'tableau' && <button type="button" className="btn a-creer-t" onClick={() => setVue('creer')}><Icone n="ajout_client" t={21} />Créer un client</button>}
        {erreurVue && <p className="a-note ko"><Icone n="alerte" t={18} />{erreurVue}</p>}
        {ecrans[vue]}
        {chargeVue && <p className="a-pied">Mise à jour…</p>}
      </main>
      {!bureau && <nav className="a-nav" aria-label="Navigation">
        {[['tableau', 'accueil', 'Accueil'], ['clients', 'clients', 'Clients'], ['creer', 'ajout_client', 'Créer'], ['paiements', 'portefeuille', 'Paiements'], ['parametres', 'parametres', 'Réglages']].map(([k, ic, l]) =>
          k === 'creer' ? <button type="button" key={k} className="a-nav-rond" onClick={() => setVue('creer')}><span><Icone n={ic} t={24} /></span>{l}</button>
            : <button type="button" key={k} className={(actif === k || (k === 'parametres' && ['moyens', 'aide', 'rappels'].includes(vue)) || (k === 'tableau' && ['essais', 'inscriptions'].includes(vue))) ? 'on' : ''} onClick={() => setVue(k)}><Icone n={ic} t={22} />{l}</button>)}
      </nav>}
    </div>
  );
}
