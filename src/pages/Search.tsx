import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Film, Loader2, Search as SearchIcon, X } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useSearch } from '@/hooks/useSearch';
import { formatNaira } from '@/lib/priceUtils';
import Header from '@/components/Header';

type ContentFilter = 'all' | 'movie' | 'tv_show';

const filters: { value: ContentFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'movie', label: 'Movies' },
  { value: 'tv_show', label: 'TV Shows' },
];

const Search = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const [query, setQuery] = useState(searchParams.get('q') ?? '');
  const [debouncedQuery, setDebouncedQuery] = useState(searchParams.get('q') ?? '');
  const [filter, setFilter] = useState<ContentFilter>('all');
  const navigate = useNavigate();
  const { searchResults, isSearching, error } = useSearch(debouncedQuery);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const trimmedQuery = query.trim();
      setDebouncedQuery(trimmedQuery);

      const nextParams = new URLSearchParams(searchParams);
      if (trimmedQuery) {
        nextParams.set('q', trimmedQuery);
      } else {
        nextParams.delete('q');
      }

      if (nextParams.toString() !== searchParams.toString()) {
        setSearchParams(nextParams, { replace: true });
      }
    }, 250);

    return () => window.clearTimeout(timer);
  }, [query, searchParams, setSearchParams]);

  const visibleResults = searchResults.filter(
    (result) =>
      filter === 'all' ||
      (filter === 'movie'
        ? result.content_type === 'movie'
        : result.content_type !== 'movie'),
  );

  const openResult = (result: (typeof searchResults)[number]) => {
    const identifier = result.slug || result.id;
    if (result.content_type === 'movie') {
      navigate(`/movie/${identifier}`);
      return;
    }

    const seasonQuery = result.season_number ? `?season=${result.season_number}` : '';
    navigate(`/tvshow/${identifier}${seasonQuery}`);
  };

  return (
    <div className="min-h-screen bg-background text-foreground">
      <Header />
      <main className="mx-auto min-h-screen w-full max-w-5xl px-4 pb-28 pt-24 sm:px-6 sm:pt-28">
        <section className="mb-7">
          <p className="mb-2 text-sm font-medium uppercase tracking-[0.18em] text-primary">
            Discover
          </p>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Find your next watch
          </h1>
          <p className="mt-2 text-sm text-muted-foreground sm:text-base">
            Search movies, TV shows, seasons, and episodes in the Signature TV catalog.
          </p>
        </section>

        <div className="sticky top-[calc(env(safe-area-inset-top,0px)+3.5rem)] z-20 -mx-4 border-y border-border bg-background/95 px-4 py-3 backdrop-blur-md sm:static sm:mx-0 sm:rounded-2xl sm:border sm:p-4">
          <label htmlFor="catalog-search" className="sr-only">
            Search movies, TV shows, seasons, and episodes
          </label>
          <div className="relative">
            <SearchIcon className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="catalog-search"
              type="search"
              inputMode="search"
              autoComplete="off"
              autoFocus
              enterKeyHint="search"
              placeholder="Search by title..."
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              className="h-12 rounded-xl border-border bg-card pl-12 pr-12 text-base shadow-sm focus-visible:ring-primary sm:h-14"
            />
            {query && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Clear search"
                onClick={() => setQuery('')}
                className="absolute right-2 top-1/2 h-10 w-10 -translate-y-1/2 rounded-lg text-muted-foreground"
              >
                <X className="h-4 w-4" />
              </Button>
            )}
          </div>

          <div className="mt-3 flex gap-2" role="group" aria-label="Filter search results">
            {filters.map((item) => (
              <Button
                key={item.value}
                type="button"
                variant={filter === item.value ? 'default' : 'outline'}
                size="sm"
                aria-pressed={filter === item.value}
                onClick={() => setFilter(item.value)}
                className="min-h-10 rounded-full px-4"
              >
                {item.label}
              </Button>
            ))}
          </div>
        </div>

        <section className="mt-6" aria-live="polite" aria-busy={isSearching}>
          {debouncedQuery.length < 2 ? (
            <div className="rounded-2xl border border-dashed border-border px-5 py-12 text-center">
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-primary/10 text-primary">
                <SearchIcon className="h-6 w-6" />
              </div>
              <h2 className="text-lg font-semibold">Search the catalog</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Enter at least 2 characters to find movies, shows, seasons, and episodes.
              </p>
            </div>
          ) : isSearching ? (
            <div className="flex items-center justify-center gap-3 py-16 text-muted-foreground">
              <Loader2 className="h-5 w-5 animate-spin text-primary" />
              <span>Searching movies and TV shows...</span>
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-destructive/30 bg-destructive/5 px-5 py-10 text-center">
              <h2 className="font-semibold">Search is temporarily unavailable</h2>
              <p className="mt-1 text-sm text-muted-foreground">Please try again in a moment.</p>
            </div>
          ) : visibleResults.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border px-5 py-12 text-center">
              <h2 className="text-lg font-semibold">No matches found</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Try another title or switch the content filter.
              </p>
            </div>
          ) : (
            <>
              <p className="mb-3 text-sm text-muted-foreground">
                {visibleResults.length} {visibleResults.length === 1 ? 'result' : 'results'}
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {visibleResults.map((result) => (
                  <button
                    key={`${result.content_type}-${result.id}`}
                    type="button"
                    onClick={() => openResult(result)}
                    className="group flex min-h-28 w-full items-center gap-4 rounded-2xl border border-border bg-card p-3 text-left transition-colors hover:border-primary/50 hover:bg-secondary/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  >
                    <div className="flex h-24 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-muted">
                      {result.thumbnail_url ? (
                        <img
                          src={result.thumbnail_url}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Film className="h-6 w-6 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <h2 className="truncate font-semibold group-hover:text-primary">
                        {result.title}
                      </h2>
                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <Badge variant={result.content_type === 'movie' ? 'default' : 'secondary'}>
                          {result.content_type === 'movie'
                            ? 'Movie'
                            : result.content_type === 'tv_show'
                              ? 'TV Show'
                              : result.content_type === 'season'
                                ? `Season ${result.season_number}`
                                : `Episode S${result.season_number}E${result.episode_number}`}
                        </Badge>
                        {result.genre && (
                          <span className="truncate text-xs text-muted-foreground">{result.genre}</span>
                        )}
                      </div>
                      <div className="mt-2 flex items-center justify-between gap-2 text-sm">
                        {result.rating ? (
                          <span className="text-muted-foreground">Rated {result.rating}</span>
                        ) : <span />}
                        <span className="shrink-0 font-medium text-primary">
                          {formatNaira(result.price)}
                        </span>
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
};

export default Search;