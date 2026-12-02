import { NextResponse } from 'next/server';
import { getSupabaseClient } from '../../../lib/backend';
import { findHits, findNearHits } from '../../../lib/blacklist';
import { flagDb, getcontactEnabled, lookupFraud, readFlags } from '../../../lib/getcontact';
import { limited } from '../../../lib/rate-limit';
import { extractEntities, isConfirmed } from '../../../lib/entities';

// Mirip hanya {type, value}: tidak membocorkan catatan database
const nearView = (h) => ({ type: h.type, value: h.value });

const view = (h) => ({
  type: h.type,
  value: h.value,
  label: h.entry.display_label,
  status: h.entry.highest_risk_status,
  reports: h.entry.report_count,
  confirmed: isConfirmed(h.entry.highest_risk_status),
});

export async function POST(request) {
  if (limited(request, 'check', 30, 60_000)) {
    return NextResponse.json({ ok: false, error: 'Terlalu banyak permintaan. Coba lagi satu menit lagi.' }, { status: 429 });
  }
  let body = {};
  try {
    body = await request.json();
  } catch {}
  const text = String(body?.text || '').slice(0, 5000);
  const entities = extractEntities(text);
  if (!entities.length) return NextResponse.json({ ok: true, hits: [], near: [] });

  const supabase = getSupabaseClient();
  const hits = await findHits(supabase, entities);
  const near = await findNearHits(supabase, entities, hits);

  // Flag GetContact yang sudah tersimpan: hanya untuk nomor yang diketik user, tanpa tag mentah
  const flagRows = await readFlags(flagDb(), entities.filter((e) => e.type === 'phone').map((e) => e.value));
  const flags = flagRows.map((r) => ({ value: r.phone, fraudTags: r.fraud_tags, categories: r.categories || [] }));

  // GetContact hanya atas klik eksplisit (deep), bukan saat mengetik: kuota akun terbatas
  const phone = entities.find((e) => e.type === 'phone');
  const canDeep = getcontactEnabled() && !!phone;
  let external = null;
  if (canDeep && body?.deep === true) {
    if (limited(request, 'getcontact', 3, 60_000)) external = { unavailable: true };
    else {
      const r = await lookupFraud(phone.value, undefined, flagDb());
      external = r ? { fraudTags: r.fraudTags, categories: r.categories } : { unavailable: true };
    }
  }
  return NextResponse.json({ ok: true, hits: hits.map(view), near: near.map(nearView), flags, canDeep, external });
}
