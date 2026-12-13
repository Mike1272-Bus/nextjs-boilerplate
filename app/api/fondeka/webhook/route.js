import { NextResponse } from 'next/server';
import { db } from '../../../../lib/server';
import { signatureValide, fondekaEnvironnement } from '../../../../lib/fondeka';
import { suivreFondeka, lirePaiementFondeka } from '../../../../lib/paiement';

export const dynamic = 'force-dynamic';

// Adresse à coller dans le portail Fondeka (clé API → URL du webhook) :
//   https://app.myautomation.com.de/api/fondeka/webhook
// Fondeka y envoie un message signé quand un paiement est terminé (réussi ou échoué).
// On vérifie la signature, on enregistre le message, puis on relit le paiement chez Fondeka avant de prolonger l'abonnement.
export async function POST(req) {
  const brut = Buffer.from(await req.arrayBuffer());
  const id = req.headers.get('x-fondeka-event-id');
  if (!signatureValide(brut, req.headers.get('x-fondeka-timestamp'), req.headers.get('x-fondeka-signature'))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let ev;
  try { ev = JSON.parse(brut.toString('utf8')); } catch { return NextResponse.json({ ok: false }, { status: 400 }); }
  if (!ev || ev.id !== id || !/^[0-9a-f-]{36}$/i.test(String(id || ''))) return NextResponse.json({ ok: false }, { status: 400 });
  const env = fondekaEnvironnement();
  // Message d'un autre environnement (test ↔ réel) : accusé de réception, rien d'autre
  if (ev.environment !== env || ev.data?.environment !== env) return NextResponse.json({ ok: true, ignore: 'environnement' });

  const sb = db();
  const reference = ev.data?.fondekaReference || null;
  const { error } = await sb.from('fondeka_evenements').insert({ id, type: String(ev.type || ''), environnement: ev.environment, reference, corps: ev });
  if (error && error.code !== '23505') { console.error('fondeka_evenements :', error.message); return NextResponse.json({ ok: false }, { status: 500 }); }
  if (error) {
    // Déjà reçu : s'il a été traité, on confirme simplement
    const { data: deja } = await sb.from('fondeka_evenements').select('traite_le').eq('id', id).single();
    if (deja?.traite_le) return NextResponse.json({ ok: true, doublon: true });
  }

  if (String(ev.type || '').startsWith('business_api.collection.') && reference) {
    let p = await lirePaiementFondeka(sb, { reference });
    if (!p && ev.data?.orderReference) {
      // Demande partie sans que l'app ait reçu la réponse : on la retrouve par le numéro de facture
      const { data: sans } = await sb.from('paiements_fondeka').select('id').eq('reference_commande', String(ev.data.orderReference)).is('reference', null)
        .order('created_at', { ascending: false }).limit(1);
      if (sans?.[0]) {
        await sb.from('paiements_fondeka').update({ reference, statut: 'accepte', maj_le: new Date().toISOString() }).eq('id', sans[0].id).is('reference', null);
        p = await lirePaiementFondeka(sb, { reference });
      }
    }
    if (p) {
      try { await suivreFondeka(sb, p); }
      catch (err) {
        // Fondeka réessaiera plus tard (jusqu'à 10 fois) ; le contrôle du soir relit aussi les paiements ouverts
        console.error('Fondeka webhook :', err?.http, err?.code || err?.message);
        return NextResponse.json({ ok: false }, { status: 503 });
      }
    }
    // Référence inconnue (paiement fait par un lien du portail, par exemple) : gardé dans fondeka_evenements, sans effet
  }
  await sb.from('fondeka_evenements').update({ traite_le: new Date().toISOString() }).eq('id', id);
  return NextResponse.json({ ok: true });
}
