// Public PDF library. Same anonymous configuration the documents page uses.
import legacyConfig from '../../../supabase-config.js?raw';

const url = legacyConfig.match(/const SUPABASE_URL = '([^']+)'/)?.[1];
const key = legacyConfig.match(/const SUPABASE_KEY = '([^']+)'/)?.[1];

export interface DocumentItem {
  id: string;
  title?: string;
  description?: string;
  category?: string;
  file_url?: string;
  file_name?: string;
  page_count?: number;
  file_size?: number;
  created_at?: string;
}

export async function loadDocuments(signal: AbortSignal): Promise<DocumentItem[]> {
  if (!url || !key) throw new Error('დოკუმენტების პარამეტრები ვერ მოიძებნა.');
  const response = await fetch(`${url}/rest/v1/documents?select=*&published=eq.true&order=sort_order.asc,created_at.desc`, {
    headers: { apikey: key, Authorization: `Bearer ${key}` }, signal,
  });
  if (!response.ok) throw new Error('დოკუმენტები ვერ ჩაიტვირთა. სცადე ხელახლა.');
  return response.json();
}
