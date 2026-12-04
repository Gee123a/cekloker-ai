import { NextResponse } from 'next/server';
import { getSupabaseClient } from '../../../lib/backend';
import { MAX_BODY_BYTES, imageExt } from '../../../lib/admin-import';

import { limited } from '../../../lib/rate-limit';

const MODUS_NORMALIZE = {
  'Tugas review e-commerce': 'Tugas Review E-Commerce / Top Up Saldo Fiktif',
  'Like video & deposit': 'Freelance Like & Subscribe YouTube / TikTok Deposit',
  'APK surat panggilan': 'Kerja Paruh Waktu Undangan File APK Surat Panggilan',
  'Admin berkedok pinjol': 'Loker Admin Berkedok Pinjol (Minta KTP & Selfie)',
  'Loker BUMN & tiket travel': 'Loker BUMN / Pertamina Tiket Travel Bodong',
  'Call center luar negeri': 'Loker Luar Negeri / Kamboja Scam Call Center',
  Lainnya: 'Admin Typing / Ketik Dokumen Berbayar Registrasi',
};

const PLATFORMS = ['Instagram DM', 'Threads', 'LinkedIn InMail', 'Telegram', 'SMS', 'WhatsApp', 'Facebook Jobs'];

export async function POST(request) {
  if (limited(request, 'report', 5, 600_000)) {
    return NextResponse.json({ ok: false, error: 'Terlalu banyak laporan. Coba lagi nanti.' }, { status: 429 });
  }
  try {
    // JSON biasa, atau multipart bila ada screenshot bukti
    let body;
    let proof = null;
    if ((request.headers.get('content-type') || '').includes('multipart/form-data')) {
      if (Number(request.headers.get('content-length')) > MAX_BODY_BYTES) {
        return NextResponse.json({ ok: false, error: 'Gambar maksimal 5 MB.' }, { status: 413 });
      }
      const form = await request.formData();
      body = Object.fromEntries([...form].filter(([, v]) => typeof v === 'string'));
      const file = form.get('proof');
      if (file?.arrayBuffer && file.size) {
        const buffer = Buffer.from(await file.arrayBuffer());
        try {
          proof = { buffer, ext: imageExt(buffer) };
        } catch {
          return NextResponse.json({ ok: false, error: 'Bukti harus PNG, JPG, atau WebP, maksimal 5 MB.' }, { status: 400 });
        }
      }
    } else {
      body = await request.json();
    }
    const rawModus = body.modus || 'Tugas review e-commerce';
    const modusCategory = MODUS_NORMALIZE[rawModus] || MODUS_NORMALIZE.Lainnya;
    const entityInput = String(body.entity || '').trim().slice(0, 120);
    const lossIdr = Math.max(0, Number(String(body.loss || '0').replace(/[^0-9]/g, '')) || 0);
    const chronology = String(body.chronology || '').trim().slice(0, 3000);
    const city = String(body.city || '').trim().slice(0, 60) || 'Indonesia';
    const platform = PLATFORMS.includes(body.platform) ? body.platform : 'WhatsApp';

    if (!entityInput || !chronology) {
      return NextResponse.json(
        { ok: false, error: 'Mohon lengkapi nomor/rekening/perusahaan dan kronologi kejadian.' },
        { status: 400 }
      );
    }

    const reportCode = `REP-${Date.now().toString(36).toUpperCase()}`;

    const isPhone = /^[+0-9\s-]{8,18}$/.test(entityInput);
    const isBank = !isPhone && /\d{6,}/.test(entityInput.replace(/[\s.-]/g, ''));

    const newReport = {
      report_code: reportCode,
      reported_at: new Date().toISOString(),
      reporter_alias: 'Pel*** r',
      reporter_city: city,
      platform_contact: platform,
      fake_company_name: !isPhone && !isBank ? entityInput : 'Perusahaan Terlapor',
      modus_category: modusCategory,
      financial_loss_idr: lossIdr,
      suspect_contact: isPhone ? entityInput : '-',
      suspect_payment_account: isBank ? entityInput : '-',
      chronology_snippet: chronology,
      risk_status: 'High Risk',
      is_email_verified: false,
    };

    // Hanya ke database: laporan belum terverifikasi tidak boleh tampil di radar
    const supabase = getSupabaseClient();
    let savedToSupabase = false;
    if (supabase) {
      const { error } = await supabase.from('fraud_reports').insert([newReport]);
      if (!error) savedToSupabase = true;
      else console.warn('fraud_reports insert:', error.message);
    }
    if (!savedToSupabase) {
      return NextResponse.json({ ok: false, error: 'Gagal menyimpan laporan, coba lagi.' }, { status: 503 });
    }

    // Bukti ke Supabase Storage (bucket privat, hanya service role). Nama file = kode laporan.
    let proofSaved = false;
    if (proof && savedToSupabase) {
      const { error } = await supabase.storage
        .from('report-evidence')
        .upload(`${reportCode}.${proof.ext}`, proof.buffer, { contentType: `image/${proof.ext === 'jpg' ? 'jpeg' : proof.ext}` });
      if (!error) proofSaved = true;
      else console.warn('report-evidence upload:', error.message);
    }

    return NextResponse.json({
      ok: true,
      reportCode,
      savedToSupabase,
      proofSent: !!proof,
      proofSaved,
      report: newReport,
    });
  } catch (err) {
    return NextResponse.json(
      { ok: false, error: 'Gagal memproses laporan: ' + (err?.message || 'Unknown error') },
      { status: 500 }
    );
  }
}

