import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type SearchResult = {
  id: string;
  slug?: string;
  title: string;
  content_type: 'movie' | 'tv_show' | 'season' | 'episode';
  thumbnail_url?: string;
  genre?: string;
  rating?: string;
  price: number;
  created_at: string;
  season_number?: number;
  episode_number?: number;
};

export const useSearch = (searchTerm: string) => {
  const normalizedTerm = searchTerm
    .trim()
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}\s-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const { data = [], isFetching, error } = useQuery({
    queryKey: ['catalog-search', normalizedTerm],
    enabled: normalizedTerm.length >= 2,
    staleTime: 60_000,
    queryFn: async (): Promise<SearchResult[]> => {
      const pattern = `%${normalizedTerm}%`;
      const seasonNumberMatch = normalizedTerm.match(/^(?:season\s*|s\s*)?(\d+)$/i);
      const seasonFilters = [`description.ilike.${pattern}`];
      if (seasonNumberMatch) {
        seasonFilters.push(`season_number.eq.${seasonNumberMatch[1]}`);
      }

      const [moviesResult, tvShowsResult, seasonsResult, episodesResult] = await Promise.all([
        supabase
          .from('movies')
          .select('id, slug, title, thumbnail_url, genre:genres(name), rating, price, created_at')
          .eq('status', 'approved')
          .or(`title.ilike.${pattern},description.ilike.${pattern}`)
          .order('created_at', { ascending: false }),
        supabase
          .from('tv_shows')
          .select('id, slug, title, thumbnail_url, genre:genres(name), rating, price, created_at')
          .eq('status', 'approved')
          .or(`title.ilike.${pattern},description.ilike.${pattern}`)
          .order('created_at', { ascending: false }),
        supabase
          .from('seasons')
          .select('id, season_number, description, cover_image_url, price, created_at, tv_show:tv_shows!inner(id, slug, title, thumbnail_url, rating, price, created_at, status, genre:genres(name))')
          .eq('status', 'approved')
          .eq('tv_show.status', 'approved')
          .or(seasonFilters.join(','))
          .order('created_at', { ascending: false }),
        supabase
          .from('episodes')
          .select('id, title, description, episode_number, price, thumbnail_url, created_at, season:seasons!inner(season_number, status, tv_show:tv_shows!inner(id, slug, title, thumbnail_url, rating, price, created_at, status, genre:genres(name)))')
          .eq('status', 'approved')
          .eq('season.status', 'approved')
          .eq('season.tv_show.status', 'approved')
          .or(`title.ilike.${pattern},description.ilike.${pattern}`)
            .order('created_at', { ascending: false }),
      ]);

      if (moviesResult.error) throw moviesResult.error;
      if (tvShowsResult.error) throw tvShowsResult.error;
      if (seasonsResult.error) throw seasonsResult.error;
      if (episodesResult.error) throw episodesResult.error;

      const matchedShowIds = (tvShowsResult.data ?? []).map((show) => show.id);
      const seasonsForMatchedShows = matchedShowIds.length
        ? await supabase
            .from('seasons')
            .select('id, season_number, description, cover_image_url, price, created_at, tv_show:tv_shows!inner(id, slug, title, thumbnail_url, rating, price, created_at, status, genre:genres(name))')
            .eq('status', 'approved')
            .eq('tv_show.status', 'approved')
            .in('tv_show_id', matchedShowIds)
            .order('season_number')
        : null;

      if (seasonsForMatchedShows?.error) throw seasonsForMatchedShows.error;

      const movieResults: SearchResult[] = (moviesResult.data ?? []).map((item) => ({
        id: item.id,
        slug: item.slug ?? undefined,
        title: item.title,
        content_type: 'movie',
        thumbnail_url: item.thumbnail_url ?? undefined,
        genre: item.genre?.name ?? undefined,
        rating: item.rating ?? undefined,
        price: Number(item.price ?? 0),
        created_at: item.created_at,
      }));
      const tvShowResults: SearchResult[] = (tvShowsResult.data ?? []).map((item) => ({
        id: item.id,
        slug: item.slug ?? undefined,
        title: item.title,
        content_type: 'tv_show',
        thumbnail_url: item.thumbnail_url ?? undefined,
        genre: item.genre?.name ?? undefined,
        rating: item.rating ?? undefined,
        price: Number(item.price ?? 0),
        created_at: item.created_at,
      }));
      const seasonsById = new Map(
        [...(seasonsResult.data ?? []), ...(seasonsForMatchedShows?.data ?? [])].map((season) => [season.id, season]),
      );
      const seasonResults: SearchResult[] = [...seasonsById.values()].map((item) => ({
        id: item.id,
        slug: item.tv_show.slug,
        title: `${item.tv_show.title} — Season ${item.season_number}`,
        content_type: 'season',
        thumbnail_url: item.cover_image_url ?? item.tv_show.thumbnail_url ?? undefined,
        genre: item.tv_show.genre?.name ?? undefined,
        rating: item.tv_show.rating ?? undefined,
        price: Number(item.price ?? item.tv_show.price ?? 0),
        created_at: item.created_at,
        season_number: item.season_number,
      }));
      const episodeResults: SearchResult[] = (episodesResult.data ?? []).map((item) => ({
        id: item.id,
        slug: item.season.tv_show.slug,
        title: `${item.season.tv_show.title} — S${item.season.season_number}E${item.episode_number}: ${item.title}`,
        content_type: 'episode',
        thumbnail_url: item.thumbnail_url ?? item.season.tv_show.thumbnail_url ?? undefined,
        genre: item.season.tv_show.genre?.name ?? undefined,
        rating: item.season.tv_show.rating ?? undefined,
        price: Number(item.price ?? item.season.tv_show.price ?? 0),
        created_at: item.created_at,
        season_number: item.season.season_number,
        episode_number: item.episode_number,
      }));

      return [...movieResults, ...tvShowResults, ...seasonResults, ...episodeResults].sort((a, b) => {
        const aStartsWithTerm = a.title.toLocaleLowerCase().startsWith(normalizedTerm);
        const bStartsWithTerm = b.title.toLocaleLowerCase().startsWith(normalizedTerm);
        if (aStartsWithTerm !== bStartsWithTerm) return aStartsWithTerm ? -1 : 1;
        return new Date(b.created_at).getTime() - new Date(a.created_at).getTime();
      });
    },
  });

  return {
    searchResults: data,
    isSearching: isFetching,
    error,
  };
};