import { useEffect, useMemo, useState } from 'react';
import { loadDocuments, type DocumentItem } from '../data/documents';

function size(bytes?: number) {
  if (!bytes) return '';
  return bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

/** The PDF library inside the catalogue shell, so the header keeps its place. */
export function DocumentsView() {
  const [items, setItems] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    loadDocuments(controller.signal)
      .then(setItems)
      .catch(loadError => { if (!controller.signal.aborted) setError(loadError.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, []);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return items;
    return items.filter(item => `${item.title || ''} ${item.description || ''} ${item.category || ''}`.toLowerCase().includes(needle));
  }, [items, query]);

  return (
    <section className="catalog-section documents-view" aria-label="დოკუმენტები">
      <div className="catalog-heading">
        <div>
          <p className="eyebrow">PDF ბიბლიოთეკა</p>
          <h2>დოკუმენტები</h2>
        </div>
      </div>
      <label className="docs-search">
        <span className="sr-only">ძებნა დოკუმენტებში</span>
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="ძებნა სათაურით…" autoComplete="off" />
      </label>
      <div className="catalog-count" role="status">{loading ? 'იტვირთება…' : `${visible.length} დოკუმენტი`}</div>
      {error && <p className="cinema-status" role="alert">{error}</p>}
      {!error && !loading && !visible.length && <p className="cinema-empty" role="status">{items.length ? 'ვერ მოიძებნა.' : 'დოკუმენტები ჯერ არ არის დამატებული.'}</p>}
      {visible.length > 0 && (
        <div className="cinema-grid docs-grid">
          {visible.map(item => (
            <article className="doc-card" key={item.id}>
              <div className="doc-top"><span className="doc-badge">PDF</span>{item.category && <span className="doc-category">{item.category}</span>}</div>
              <h3 className="doc-title">{item.title || 'უსათაურო დოკუმენტი'}</h3>
              {item.description && <p className="doc-desc">{item.description}</p>}
              <div className="doc-meta">
                {item.page_count ? <span>{item.page_count} გვერდი</span> : null}
                {item.file_size ? <span>{size(item.file_size)}</span> : null}
              </div>
              {item.file_url && <a className="doc-read" href={item.file_url} target="_blank" rel="noopener">PDF-ის ნახვა</a>}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
