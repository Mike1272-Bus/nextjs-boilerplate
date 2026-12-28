// Lancer l'app avec : RESEND_API_URL=http://localhost:3298 RESEND_API_KEY=re_test ALERTE_EMAIL=mike@test.local ADMIN_KEY=admintest
import http from 'node:http';
import { admin, client, t, SQL, sfx, bilan } from './tests.mjs';
const emails = [];
const faux = http.createServer((q, r) => { let b = ''; q.on('data', c => b += c); q.on('end', () => { try { emails.push(JSON.parse(b)); } catch {} r.writeHead(200, { 'content-type': 'application/json' }); r.end('{"id":"em_1"}'); }); }).listen(3298);
console.log('\n▶ Création de compte par le client (écran « Créer mon compte »)');
const ip = n => ({ 'x-forwarded-for': `10.9.${sfx % 200}.${n}` });
const appel = async (body, n = 1) => {
  const r = await fetch('http://localhost:3200/api/compte_creer', { method: 'POST', headers: { 'content-type': 'application/json', ...ip(n) }, body: JSON.stringify(body) });
  const j = await r.json(); j._status = r.status; j._cookie = (r.headers.get('set-cookie') || '').split(';')[0]; return j;
};
const tel = '0899' + sfx + '1';
const base = { entreprise: 'Ets Boutique Mama Ngalula ' + sfx, responsable: 'Ngalula', whatsapp: tel, pin: '4321', pin2: '4321', accord_whatsapp: true };

let r = await appel({ ...base, pin2: '9999' }); t('PIN différents refusés', !r.ok && /pas les mêmes/.test(r.erreur));
r = await appel({ ...base, pin: '12', pin2: '12' }); t('PIN trop court refusé', !r.ok && /4 à 6/.test(r.erreur));
r = await appel({ ...base, accord_whatsapp: false }); t('case WhatsApp obligatoire', !r.ok);
r = await appel({ ...base, whatsapp: '0812' }); t('numéro incomplet refusé', !r.ok && /incomplet/.test(r.erreur));
r = await appel({ ...base, site: 'robot' }); t('piège à robots : rien créé', r.ok && r.code === '' && SQL(`select count(*) from entreprises where nom='${base.entreprise}'`) === '0');

r = await appel(base);
t('compte créé', r.ok && /^MAMA\d+$/.test(r.code), JSON.stringify(r));
t('session ouverte tout de suite', r._cookie.startsWith('ma_session='));
const code = r.code;
const em = emails.find(x => /nouveau compte/.test(x.subject || ''));
t('email « nouveau compte » envoyé à Mike seul', em && em.to.length === 1 && em.to[0] === 'mike@test.local' && em.subject.includes(code), JSON.stringify(emails).slice(0, 200));
const e = SQL(`select installation_payee||'|'||frais_installation||'|'||abonnement_fin||'|'||whatsapp_patron||'|'||(abonnement_fin - installation_payee_le) from entreprises where code='${code}'`).split('|');
t('essai de 7 jours, installation offerte', e[0] === 'true' && Number(e[1]) === 0 && e[4] === '7', e.join('|'));
t('numéro WhatsApp enregistré au format 243', e[3] === '243899' + sfx + '1');
t('une boutique créée', SQL(`select count(*) from boutiques b join entreprises e on e.id=b.entreprise_id where e.code='${code}'`) === '1');
t('responsable créé', SQL(`select role from utilisateurs u join entreprises e on e.id=u.entreprise_id where e.code='${code}'`) === 'patron');
t('trace dans inscriptions (validée, autonome)', SQL(`select statut||'|'||(donnees->>'source') from inscriptions i join entreprises e on e.id=i.entreprise_id where e.code='${code}'`) === 'validee|autonome');
t('pas de PIN stocké en clair dans inscriptions', SQL(`select count(*) from inscriptions where donnees::text like '%4321%'`) === '0');

// La session renvoyée marche : /me
const m = await fetch('http://localhost:3200/api/me', { method: 'POST', headers: { 'content-type': 'application/json', cookie: r._cookie }, body: '{}' }).then(x => x.json());
t('application ouverte avec la session', m.ok && m.entreprise.essai === true && m.user.role === 'patron', JSON.stringify(m).slice(0, 200));

// Connexion classique avec le code reçu
const c = client(); r = await c('login', { code, nom: 'Ngalula', pin: '4321' }); t('connexion code + nom + PIN', r.ok);
r = await c('login', { code: code.toLowerCase(), nom: 'ngalula', pin: '4321' }); t('connexion sans tenir compte des majuscules', r.ok);

// Un seul compte par numéro
r = await appel({ ...base, entreprise: 'Autre boutique ' + sfx, whatsapp: '+243 899 ' + sfx + '1' }, 2);
t('même numéro : refusé, renvoyé vers Se connecter', !r.ok && r._status === 409 && r.deja_compte === true, JSON.stringify(r));

// Code unique même avec le même nom
const r2 = await appel({ ...base, whatsapp: '0898' + sfx + '2' }, 3);
t('même nom de boutique : autre code', r2.ok && r2.code !== code && /^MAMA\d+$/.test(r2.code), JSON.stringify(r2));

// Limite : 3 comptes par heure depuis le même réseau
const n4 = 4;
for (let i = 0; i < 3; i++) await appel({ ...base, entreprise: 'Limite ' + i + ' ' + sfx, whatsapp: '0897' + sfx + i }, n4);
r = await appel({ ...base, entreprise: 'Limite X ' + sfx, whatsapp: '0896' + sfx + '9' }, n4);
t('4e compte en 1 heure depuis le même réseau : refusé', !r.ok && r._status === 429, JSON.stringify(r));

// Non-régression : création par Mike dans /admin
r = await admin('admin_creer', { admin_key: 'admintest', code: 'NR' + sfx, nom: 'Non régression', patron_nom: 'P', patron_pin: '1234' });
t('admin_creer inchangé (essai, pas d\'identifiant interne renvoyé)', r.ok && r.code === 'NR' + sfx && r.entreprise.essai === true && r.id === undefined && r.uid === undefined, JSON.stringify(r).slice(0, 200));
r = await admin('admin_creer', { admin_key: 'admintest', code: 'NR' + sfx, nom: 'x', patron_nom: 'P', patron_pin: '1234' });
t('admin_creer : code déjà pris refusé', !r.ok && /existe déjà/.test(r.erreur));

// Ancien lien /inscription : renvoie vers l'écran « Créer mon compte »
const red = await fetch('http://localhost:3200/inscription', { redirect: 'manual' });
t('/inscription renvoie vers /?compte=nouveau', [307, 308].includes(red.status) && /\/\?compte=nouveau$/.test(red.headers.get('location') || ''), red.status + ' ' + red.headers.get('location'));

faux.close();
process.exit(bilan() ? 1 : 0);
