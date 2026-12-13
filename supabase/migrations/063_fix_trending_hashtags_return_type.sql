-- 063_fix_trending_hashtags_return_type.sql
-- Fix get_trending_hashtags (from 015_search_functions.sql): the hashtags.tag
-- column is CITEXT, but the declared return type is TEXT, so PostgREST calls
-- failed with 42804 "Returned type citext does not match expected type text"
-- (GET /api/trending/hashtags returned 500). Cast to TEXT; logic unchanged.

CREATE OR REPLACE FUNCTION public.get_trending_hashtags(
  p_limit INT DEFAULT 20,
  p_since TIMESTAMPTZ DEFAULT NULL
)
RETURNS TABLE (tag TEXT, post_count INT, trend_score DOUBLE PRECISION) AS $$
BEGIN
  RETURN QUERY
  SELECT h.tag::TEXT, h.post_count,
    CASE WHEN p_since IS NOT NULL THEN h.post_count::DOUBLE PRECISION / GREATEST(EXTRACT(EPOCH FROM (NOW() - p_since)) / 3600, 1) ELSE h.post_count::DOUBLE PRECISION END AS trend_score
  FROM public.hashtags h
  WHERE h.post_count > 0 AND (p_since IS NULL OR h.updated_at >= p_since)
  ORDER BY trend_score DESC, h.post_count DESC
  LIMIT p_limit;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
