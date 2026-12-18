import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

export type SearchResult = {
  id: string;
  slug?: string;
  title: string;
  content_type: 'movie' | 'tv_show';
  thumbnail_url?: string;
  genre?: string;
  rating?: string;
  price: number;
  created_at: string;
};

export const useSearch = (searchTerm: string) => {
  const normalizedTerm = searchTerm.trim().toLocaleLowerCase();
  const { data = [], isFetching, error } = useQuery({
    queryKey: ['catalog-search', normalizedTerm],
    enabled: normalizedTerm.length >= 2,
    staleTime: 60_000,
    queryFn: async (): Promise<SearchResult[]> => {
      const pattern = `%${normalizedTerm}%`;
      const [moviesResult, tvShowsResult] = await Promise.all([
        supabase
          .from('movies')
          .select('id, slug, title, thumbnail_url, genre:genres(name), rating, price, created_at')
          .eq('status', 'approved')
          .ilike('title', pattern)
          .order('created_at', { ascending: false })
          .limit(10),
        supabase
          .from('tv_shows')
          .select('id, slug, title, thumbnail_url, genre:genres(name), rating, price, created_at')
          .eq('status', 'approved')
          .ilike('title', pattern)
          .order('created_at', { ascending: false })
          .limit(10),
      ]);

      if (moviesResult.error) throw moviesResult.error;
      if (tvShowsResult.error) throw tvShowsResult.error;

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

      return [...movieResults, ...tvShowResults].sort((a, b) => {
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