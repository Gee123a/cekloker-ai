// Agregasi "jejak" perusahaan dari laporan yang sudah terverifikasi email.
// Hanya membaca kolom publik; alias pelapor dan kronologi tidak pernah keluar.

const clean = (v) => (v && v !== '-' ? String(v).trim() : '');

function tally(values) {
  const counts = new Map();
  for (const v of values) if (v) counts.set(v, (counts.get(v) || 0) + 1);
  return [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
}

export function aggregateTrail(company, reports) {
  const name = String(company || '').trim().toLowerCase();
  const rows = (reports || []).filter(
    (r) => name && r.is_email_verified === true && clean(r.fake_company_name).toLowerCase() === name
  );

  const times = rows
    .filter((r) => !Number.isNaN(Date.parse(r.reported_at)))
    .sort((a, b) => Date.parse(a.reported_at) - Date.parse(b.reported_at));

  return {
    company: String(company || '').trim(),
    count: rows.length,
    totalLoss: rows.reduce((sum, r) => sum + Number(r.financial_loss_idr || 0), 0),
    phones: tally(rows.map((r) => clean(r.suspect_contact))).map(([v]) => v),
    accounts: tally(rows.map((r) => clean(r.suspect_payment_account))).map(([v]) => v),
    cities: tally(rows.map((r) => clean(r.reporter_city))),
    platforms: tally(rows.map((r) => clean(r.platform_contact))),
    modus: tally(rows.map((r) => clean(r.modus_category))),
    firstAt: times[0]?.reported_at ?? null,
    lastAt: times.at(-1)?.reported_at ?? null,
  };
}
