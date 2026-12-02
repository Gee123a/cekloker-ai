import { NextResponse } from 'next/server';
import { getSupabaseClient, loadSeedData } from '../../../lib/backend';
import { aggregateTrail } from '../../../lib/trail';

const COLUMNS =
  'fake_company_name, suspect_contact, suspect_payment_account, reporter_city, platform_contact, modus_category, financial_loss_idr, reported_at, is_email_verified';

export async function GET(request) {
  const company = (new URL(request.url).searchParams.get('company') || '').trim().slice(0, 120);
  if (!company) {
    return NextResponse.json({ ok: false, error: 'Parameter company wajib diisi.' }, { status: 400 });
  }

  let rows = [];
  let source = 'Supabase PostgreSQL Live';
  const supabase = getSupabaseClient();

  if (supabase) {
    try {
      // Escape wildcard ilike agar hanya cocok persis (tanpa case-sensitivity)
      const exact = company.replace(/[\\%_]/g, (c) => `\\${c}`);
      const { data, error } = await supabase
        .from('fraud_reports')
        .select(COLUMNS)
        .eq('is_email_verified', true)
        .ilike('fake_company_name', exact);
      if (!error && data) rows = data;
    } catch {
      // Fall back to seed data
    }
  }

  if (rows.length === 0) {
    source = 'Dataset Seed (supabase/seed.sql)';
    rows = loadSeedData().reports;
  }

  return NextResponse.json({ ok: true, source, ...aggregateTrail(company, rows) });
}
