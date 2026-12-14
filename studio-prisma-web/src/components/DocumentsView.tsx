import { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, BookOpen, Search } from 'lucide-react';
import '../documents.css';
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

  const count = (value: number, word: string) => `${value} ${word}`;
  const totalPages = items.reduce((sum, item) => sum + (Number(item.page_count) || 0), 0);
  const categories = useMemo(() => [...new Set(items.map(item => item.category).filter(Boolean))], [items]);

  return (
    <section className="documents-view" aria-label="e-book">
      <header className="docs-hero">
        <div className="docs-hero-art" aria-hidden="true" />
        <div className="docs-hero-body">
          <p className="docs-eyebrow"><BookOpen size={14} aria-hidden="true" /> PDF ბიბლიოთეკა</p>
          <h2>e-book</h2>
          <p className="docs-hero-lead">წიგნები, კვლევები და დოკუმენტები ერთ სივრცეში. გახსენი და წაიკითხე ბრაუზერშივე.</p>
          <div className="docs-hero-stats">
            <span><b>{loading ? '—' : items.length}</b>{loading ? 'იტვირთება…' : 'წიგნი'}</span>
            {totalPages > 0 && <span><b>{totalPages.toLocaleString('ka-GE')}</b>გვერდი</span>}
            {categories.length > 0 && <span><b>{categories.length}</b>კატეგორია</span>}
          </div>
          <label className="docs-search">
            <Search size={17} aria-hidden="true" />
            <span className="sr-only">ძებნა e-book-ებში</span>
            <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="ძებნა სათაურით…" autoComplete="off" />
          </label>
        </div>
      </header>

      <div className="docs-heading">
        <div>
          <p className="eyebrow">ბიბლიოთეკა</p>
          <h3>{query ? `ძებნა: „${query}“` : 'წიგნები და დოკუმენტები'}</h3>
        </div>
        <p className="docs-count" role="status">{loading ? 'იტვირთება…' : count(visible.length, 'წიგნი')}</p>
      </div>

      {error && <p className="cinema-status docs-state" role="alert">{error}</p>}
      {!error && !loading && !visible.length && (
        <p className="cinema-empty docs-state" role="status">{items.length ? 'ვერ მოიძებნა.' : 'e-book-ები ჯერ არ არის დამატებული.'}</p>
      )}

      {visible.length > 0 && (
        <div className="docs-grid">
          {visible.map((item, index) => (
            <article className={`doc-card tone-${index % 4}`} key={item.id}>
              <div className="doc-cover">
                <span className="doc-cover-word" aria-hidden="true">e-book</span>
                <span className="doc-cover-badge">PDF</span>
                <h3 className="doc-cover-title">{item.title || 'უსათაურო წიგნი'}</h3>
                <span className="doc-cover-foot">
                  <BookOpen size={13} aria-hidden="true" />
                  {item.category || 'DocStream'}
                </span>
              </div>
              <div className="doc-body">
                {item.description && <p className="doc-desc">{item.description}</p>}
                <div className="doc-meta">
                  {item.page_count ? <span>{item.page_count} გვერდი</span> : null}
                  {item.file_size ? <span>{size(item.file_size)}</span> : null}
                </div>
                {item.file_url && (
                  <a className="doc-read" href={item.file_url} target="_blank" rel="noopener">
                    PDF-ის ნახვა <ArrowUpRight size={14} aria-hidden="true" />
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}
