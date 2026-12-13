-- 065: search_posts declared `type post_type` and citext columns as text
-- (42804). Return type text and cast username/tag.
DROP FUNCTION public.search_posts(text, integer, integer, uuid);
CREATE FUNCTION public.search_posts(p_query text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_viewer_id uuid DEFAULT NULL)
RETURNS TABLE(id uuid, author_id uuid, type text, content text, visibility post_visibility, like_count integer, comment_count integer, created_at timestamptz, author_username text, author_display_name text, author_avatar_url text, author_is_verified boolean, media jsonb, hashtags text[])
LANGUAGE plpgsql SECURITY DEFINER AS $function$
DECLARE
  v_following UUID[]; v_blocked_by UUID[]; v_blocked UUID[]; v_muted UUID[];
BEGIN
  IF p_viewer_id IS NOT NULL THEN
    SELECT array_agg(following_id) INTO v_following FROM follows WHERE follower_id = p_viewer_id;
    SELECT array_agg(blocker_id) INTO v_blocked_by FROM blocked_users WHERE blocked_id = p_viewer_id;
    SELECT array_agg(blocked_id) INTO v_blocked FROM blocked_users WHERE blocker_id = p_viewer_id;
    SELECT array_agg(muted_id) INTO v_muted FROM muted_users WHERE muter_id = p_viewer_id;
  END IF;

  RETURN QUERY
  SELECT
    p.id, p.author_id, p.type::text, p.content, p.visibility,
    p.like_count, p.comment_count, p.created_at,
    pr.username::text AS author_username, pr.display_name AS author_display_name,
    pr.avatar_url AS author_avatar_url, pr.is_verified AS author_is_verified,
    COALESCE(jsonb_agg(jsonb_build_object(
      'id', m.id, 'type', m.type, 'r2_key', m.r2_key, 'r2_bucket', m.r2_bucket,
      'width', m.width, 'height', m.height, 'duration_seconds', m.duration_seconds,
      'thumbnail_r2_key', m.thumbnail_r2_key, 'blur_hash', m.blur_hash, 'alt_text', m.alt_text
    ) ORDER BY pm.display_order) FILTER (WHERE m.id IS NOT NULL), '[]'::jsonb) AS media,
    COALESCE(array_agg(h.tag::text) FILTER (WHERE h.tag IS NOT NULL), '{}'::text[]) AS hashtags
  FROM posts p
  JOIN profiles pr ON pr.id = p.author_id
  LEFT JOIN post_media pm ON pm.post_id = p.id
  LEFT JOIN media m ON m.id = pm.media_id
  LEFT JOIN post_hashtags ph ON ph.post_id = p.id
  LEFT JOIN hashtags h ON h.id = ph.hashtag_id
  WHERE p.deleted_at IS NULL
    AND p.published_at IS NOT NULL
    AND p.published_at <= NOW()
    AND (p.search_vector @@ plainto_tsquery('english', p_query) OR p.content ILIKE '%' || p_query || '%')
    AND (p_viewer_id IS NULL OR p.author_id NOT IN (SELECT unnest(v_blocked_by)))
    AND (p_viewer_id IS NULL OR p.author_id NOT IN (SELECT unnest(v_blocked)))
    AND (p_viewer_id IS NULL OR p.author_id NOT IN (SELECT unnest(v_muted)))
    AND (p.visibility = 'public' OR (p.visibility = 'followers' AND p_viewer_id IS NOT NULL AND p.author_id = ANY(v_following)) OR (p.visibility = 'private' AND p.author_id = p_viewer_id))
  GROUP BY p.id, pr.username, pr.display_name, pr.avatar_url, pr.is_verified
  ORDER BY p.created_at DESC
  LIMIT p_limit OFFSET p_offset;
END;
$function$;
