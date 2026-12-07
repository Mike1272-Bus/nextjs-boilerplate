import { NextResponse } from 'next/server';
import { db } from '../../../lib/server';

export const dynamic = 'force-dynamic';

// Secours de la tâche planifiée de la base (pg_cron toutes les 5 min).
// Vercel Cron l'appelle chaque matin vers 08h05 (Lubumbashi). Sans risque de double ajout :
// la fonction ne renouvelle qu'une fois par entreprise, par jour et par heure.
export async function GET(req) {
  if (process.env.CRON_SECRET && req.headers.get('authorization') !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const { data, error } = await db().rpc('renouveler_stocks');
  if (error) return NextResponse.json({ ok: false, erreur: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, executions: data || [] });
}
