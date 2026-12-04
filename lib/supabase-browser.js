import { createClient } from '@supabase/supabase-js';

let client;

// Satu client untuk browser. null bila env belum diisi (CI build memakai placeholder).
export function supabaseBrowser() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key || url.includes('placeholder')) return null;
  return (client ||= createClient(url, key));
}
