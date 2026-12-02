import { loadSeedData } from './backend';
import { candidateKeys, matches, nearMatch, normalizeBank, normalizePhone, UNVERIFIED } from './entities';

/** Cek tiap entitas ke Supabase, lalu seed empiris sebagai fallback. */
export async function findHits(supabase, entities) {
  const keys = entities.flatMap((e) => candidateKeys(e.type, e.value));
  if (!keys.length) return [];

  let live = [];
  if (supabase) {
    try {
      const { data, error } = await supabase.from('blacklist_entities').select('*').in('normalized_value', keys);
      if (error) console.warn('Blacklist lookup:', error.message);
      live = data || [];
    } catch (err) {
      console.warn('Blacklist lookup:', err?.message);
    }
  }

  const seed = loadSeedData().blacklist;
  return entities.flatMap((e) => {
    const entry = live.find((b) => matches(e.type, e.value, b)) || seed.find((b) => matches(e.type, e.value, b));
    return entry ? [{ ...e, entry }] : [];
  });
}

/**
 * Cari nomor/rekening yang mirip (3 digit terakhir beda) dengan entri terkonfirmasi.
 * Entitas yang sudah cocok persis (exact) dilewati. Gagal Supabase -> diam, pakai seed.
 */
export async function findNearHits(supabase, entities, exact = []) {
  const todo = entities.filter(
    (e) => (e.type === 'phone' || e.type === 'bank_account') && !exact.some((h) => h.type === e.type && h.value === e.value)
  );
  if (!todo.length) return [];

  let live = [];
  if (supabase) {
    for (const e of todo) {
      // ponytail: prefix LIKE di DB, sisanya dicek nearMatch di JS
      const digits = e.type === 'phone' ? normalizePhone(e.value) : normalizeBank(e.value)?.digits;
      if (!digits || digits.length < 6) continue;
      const pattern = e.type === 'phone' ? `${digits.slice(0, -3)}%` : `%${digits.slice(0, -3)}%`;
      try {
        const { data } = await supabase
          .from('blacklist_entities')
          .select('*')
          .eq('entity_type', e.type)
          .like('normalized_value', pattern)
          .limit(100);
        live.push(...(data || []));
      } catch {}
    }
  }

  const seed = loadSeedData().blacklist;
  return todo.flatMap((e) => {
    const entry = [...live, ...seed].find((b) => nearMatch(e.type, e.value, b));
    return entry ? [{ ...e, entry }] : [];
  });
}

/**
 * Simpan entitas baru dari scan berskor tinggi sebagai "belum diverifikasi".
 * Nama perusahaan tidak disimpan: penipu sering mencatut BUMN/perusahaan asli.
 * Butuh service role key (RLS hanya mengizinkan SELECT).
 */
export async function saveUnverified(supabase, entities) {
  if (!supabase || !process.env.SUPABASE_SERVICE_ROLE_KEY) return;
  const rows = entities
    .filter((e) => e.type !== 'company_name' && candidateKeys(e.type, e.value).length)
    // Rekening tanpa nama bank terlalu ambigu untuk disimpan otomatis
    .filter((e) => e.type !== 'bank_account' || !!normalizeBank(e.value)?.bank)
    .map((e) => ({
      entity_type: e.type,
      normalized_value: candidateKeys(e.type, e.value)[0],
      display_label: e.type === 'phone' ? candidateKeys(e.type, e.value)[0] : String(e.value).slice(0, 120),
      report_count: 0, // belum ada laporan korban
      highest_risk_status: UNVERIFIED,
    }));
  if (!rows.length) return;
  const { error } = await supabase
    .from('blacklist_entities')
    .upsert(rows, { onConflict: 'normalized_value', ignoreDuplicates: true });
  if (error) console.warn('Blacklist auto-save:', error.message);
}
