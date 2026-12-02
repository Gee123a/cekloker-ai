import { NextResponse } from 'next/server';
import { getSupabaseClient, loadSeedData, getRuntimeData } from '../../../lib/backend';
import { normalizePhone } from '../../../lib/entities';

const TYPE_MAP = {
  phone: 'Nomor',
  bank_account: 'Rekening',
  company_name: 'Perusahaan',
  domain: 'Perusahaan',
};

const REVERSE_TYPE_MAP = {
  Nomor: 'phone',
  Rekening: 'bank_account',
  Perusahaan: 'company_name',
};

// Nama perusahaan sering dicatut penipu: status tampilan dilunakkan, data tersimpan tidak diubah
const shownStatus = (entityType, status) =>
  entityType === 'company_name' ? 'Nama dicatut / dilaporkan' : status;

function shortenModus(modus) {
  if (!modus) return 'Penipuan loker';
  if (modus.includes('Review E-Commerce')) return 'Tugas review e-commerce';
  if (modus.includes('Kamboja')) return 'Loker luar negeri / TPPO';
  if (modus.includes('APK')) return 'APK surat panggilan';
  if (modus.includes('BUMN')) return 'Loker BUMN & tiket travel';
  if (modus.includes('Like & Subscribe')) return 'Like & deposit';
  if (modus.includes('Pinjol')) return 'Admin berkedok pinjol';
  if (modus.includes('Admin Typing')) return 'Ketik dokumen berbayar';
  return modus;
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  const rawQ = (searchParams.get('q') || '').trim().slice(0, 120).toLowerCase();
  // '+62 812...' harus menemukan '0812...'
  const q = /^[+\d\s-]+$/.test(rawQ) ? normalizePhone(rawQ) || rawQ : rawQ;
  const filter = searchParams.get('filter') || 'Semua';
  const limit = Math.min(Number(searchParams.get('limit') || 30), 100);

  const supabase = getSupabaseClient();
  const { reports: seedReports, blacklist: seedBlacklist } = loadSeedData();
  const { runtimeReports, runtimeBlacklist } = getRuntimeData();

  let rows = [];
  let feed = [];
  let source = 'Dataset Empiris Supabase (550 Laporan & 1.112 Blacklist)';

  if (supabase) {
    try {
      let query = supabase
        .from('blacklist_entities')
        .select('*')
        .order('report_count', { ascending: false })
        .limit(limit);

      if (filter !== 'Semua' && REVERSE_TYPE_MAP[filter]) {
        query = query.eq('entity_type', REVERSE_TYPE_MAP[filter]);
      }
      if (q) {
        query = query.ilike('display_label', `%${q}%`);
      }

      const { data: blData, error: blErr } = await query;
      const { data: repData } = await supabase
        .from('fraud_reports')
        .select('report_code, suspect_contact, suspect_payment_account, fake_company_name, modus_category, reported_at, reporter_city')
        .eq('is_email_verified', true)
        .order('reported_at', { ascending: false })
        .limit(5);

      if (!blErr && blData && blData.length > 0) {
        source = 'Supabase PostgreSQL Live';
        rows = blData.map((b) => [
          TYPE_MAP[b.entity_type] || 'Lainnya',
          b.display_label,
          shortenModus(
            b.modus_category ||
              (b.highest_risk_status === 'Unverified Scan' ? 'Terdeteksi dari scan AI' : 'Terindikasi di laporan korban')
          ),
          b.report_count,
          b.total_loss_idr,
          shownStatus(b.entity_type, b.highest_risk_status),
        ]);
      }

      if (repData && repData.length > 0) {
        feed = repData.map((r) => [
          [r.suspect_payment_account, r.suspect_contact, r.fake_company_name].find((v) => v && v !== '-'),
          `${shortenModus(r.modus_category)} · ${r.reporter_city || 'Indonesia'}`,
        ]);
      }
    } catch {
      // Fall back to seed data
    }
  }

  if (rows.length === 0) {
    const allBlacklist = [...runtimeBlacklist, ...seedBlacklist];
    const filtered = allBlacklist.filter((item) => {
      const uiType = TYPE_MAP[item.entity_type] || 'Perusahaan';
      const matchType = filter === 'Semua' || uiType === filter;
      const matchQuery =
        !q ||
        item.display_label.toLowerCase().includes(q) ||
        (item.modus_category || '').toLowerCase().includes(q) ||
        uiType.toLowerCase().includes(q);
      return matchType && matchQuery;
    });

    rows = filtered.slice(0, limit).map((b) => [
      TYPE_MAP[b.entity_type] || 'Perusahaan',
      b.display_label,
      shortenModus(b.modus_category),
      b.report_count,
      b.total_loss_idr,
      shownStatus(b.entity_type, b.highest_risk_status),
    ]);
  }

  if (feed.length === 0) {
    const allReports = [...runtimeReports, ...seedReports];
    feed = allReports.slice(0, 5).map((r, i) => [
      [r.suspect_payment_account, r.suspect_contact, r.fake_company_name].find((v) => v && v !== '-'),
      `${shortenModus(r.modus_category)} · ${r.reporter_city || 'Baru dilaporkan'}`,
    ]);
  }

  return NextResponse.json({
    ok: true,
    source,
    totalReports: 550 + runtimeReports.length,
    totalBlacklist: 1112 + runtimeBlacklist.length,
    rows,
    feed,
  });
}

