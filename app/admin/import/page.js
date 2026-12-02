import { headers } from 'next/headers';
import { notFound } from 'next/navigation';
import { PLATFORMS, SCAM_TYPES, allowed } from '../../../lib/admin-import';
import ImportClient from './ImportClient';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Admin import', robots: { index: false } };

export default async function AdminImportPage() {
  if (!allowed(await headers())) notFound();
  return <ImportClient platforms={PLATFORMS} scamTypes={SCAM_TYPES} />;
}
