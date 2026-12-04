import { PLATFORMS, SCAM_TYPES } from '../../../lib/admin-import';
import ImportClient from './ImportClient';

export const metadata = { title: 'Admin import', robots: { index: false, follow: false } };

export default function AdminImportPage() {
  return <ImportClient platforms={PLATFORMS} scamTypes={SCAM_TYPES} />;
}
