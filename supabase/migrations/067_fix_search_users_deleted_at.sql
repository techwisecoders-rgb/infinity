-- 067: search_users referenced profiles.deleted_at which does not exist
-- (42703); username is citext but declared return is text. Cast, drop clause.
DROP FUNCTION public.search_users(text, integer, integer, uuid);
CREATE FUNCTION public.search_users(p_query text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_viewer_id uuid DEFAULT NULL)
RETURNS TABLE(id uuid, username text, display_name text, avatar_url text, bio text, is_verified boolean, verification_tier verification_tier, follower_count bigint, is_following boolean, is_followed_by boolean)
LANGUAGE plpgsql SECURITY DEFINER AS $function$
BEGIN
  RETURN QUERY
  SELECT
    pr.id, pr.username::text, pr.display_name, pr.avatar_url, pr.bio,
    pr.is_verified, pr.verification_tier,
    (SELECT count(*) FROM follows f WHERE f.following_id = pr.id) AS follower_count,
    CASE WHEN p_viewer_id IS NOT NULL THEN EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = p_viewer_id AND f.following_id = pr.id) ELSE FALSE END AS is_following,
    CASE WHEN p_viewer_id IS NOT NULL THEN EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = pr.id AND f.following_id = p_viewer_id) ELSE FALSE END AS is_followed_by
  FROM profiles pr
  WHERE (pr.username ILIKE '%' || p_query || '%' OR pr.display_name ILIKE '%' || p_query || '%' OR pr.bio ILIKE '%' || p_query || '%')
    AND (pr.username IS NOT NULL OR pr.display_name IS NOT NULL)
    AND (p_viewer_id IS NULL OR pr.id NOT IN (SELECT blocked_id FROM blocked_users WHERE blocker_id = p_viewer_id) OR pr.id NOT IN (SELECT blocker_id FROM blocked_users WHERE blocked_id = p_viewer_id))
  ORDER BY CASE WHEN pr.username ILIKE p_query || '%' THEN 0 WHEN pr.username ILIKE '%' || p_query || '%' THEN 1 ELSE 2 END, follower_count DESC
  LIMIT p_limit OFFSET p_offset;
END;
$function$;
