-- 066: get_user_feed declared `type post_type` (42804) and referenced
-- created_at unqualified in outer query (42702 ambiguity with OUT param).
DROP FUNCTION public.get_user_feed(uuid, integer, timestamptz, text);
CREATE FUNCTION public.get_user_feed(p_user_id uuid, p_limit integer DEFAULT 20, p_cursor timestamptz DEFAULT NULL, p_feed_type text DEFAULT 'home')
RETURNS TABLE(id uuid, author_id uuid, type text, content text, visibility post_visibility, like_count integer, comment_count integer, share_count integer, view_count integer, created_at timestamptz, author_username text, author_display_name text, author_avatar_url text, author_is_verified boolean, media jsonb, hashtags text[], user_has_liked boolean, user_has_bookmarked boolean, user_reaction reaction_type)
LANGUAGE plpgsql SECURITY DEFINER AS $function$
DECLARE
  v_following UUID[]; v_blocked_by UUID[]; v_blocked UUID[]; v_muted UUID[];
BEGIN
  SELECT array_agg(following_id) INTO v_following FROM follows WHERE follower_id = p_user_id;
  SELECT array_agg(blocker_id) INTO v_blocked_by FROM blocked_users WHERE blocked_id = p_user_id;
  SELECT array_agg(blocked_id) INTO v_blocked FROM blocked_users WHERE blocker_id = p_user_id;
  SELECT array_agg(muted_id) INTO v_muted FROM muted_users WHERE muter_id = p_user_id;

  RETURN QUERY
  WITH base_posts AS (
    SELECT
      p.id, p.author_id, p.type::text AS type, p.content, p.visibility,
      p.like_count, p.comment_count, p.share_count, p.view_count, p.created_at,
      pr.username::text AS author_username, pr.display_name AS author_display_name,
      pr.avatar_url AS author_avatar_url, pr.is_verified AS author_is_verified,
      COALESCE(jsonb_agg(jsonb_build_object(
        'id', m.id, 'type', m.type, 'r2_key', m.r2_key, 'r2_bucket', m.r2_bucket,
        'width', m.width, 'height', m.height, 'duration_seconds', m.duration_seconds,
        'thumbnail_r2_key', m.thumbnail_r2_key, 'blur_hash', m.blur_hash,
        'alt_text', m.alt_text, 'filename', m.filename, 'mime_type', m.mime_type
      ) ORDER BY pm.display_order) FILTER (WHERE m.id IS NOT NULL), '[]'::jsonb) AS media,
      COALESCE(array_agg(h.tag::text) FILTER (WHERE h.tag IS NOT NULL), '{}'::text[]) AS hashtags,
      EXISTS(SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id AND pl.user_id = p_user_id) AS user_has_liked,
      EXISTS(SELECT 1 FROM bookmarks b WHERE b.post_id = p.id AND b.user_id = p_user_id) AS user_has_bookmarked,
      (SELECT pr2.reaction_type FROM post_reactions pr2 WHERE pr2.post_id = p.id AND pr2.user_id = p_user_id LIMIT 1) AS user_reaction
    FROM posts p
    JOIN profiles pr ON pr.id = p.author_id
    LEFT JOIN post_media pm ON pm.post_id = p.id
    LEFT JOIN media m ON m.id = pm.media_id
    LEFT JOIN post_hashtags ph ON ph.post_id = p.id
    LEFT JOIN hashtags h ON h.id = ph.hashtag_id
    WHERE p.deleted_at IS NULL
      AND p.published_at IS NOT NULL
      AND p.published_at <= NOW()
      AND p.author_id NOT IN (SELECT unnest(v_blocked_by))
      AND p.author_id NOT IN (SELECT unnest(v_blocked))
      AND p.author_id NOT IN (SELECT unnest(v_muted))
      AND (p.visibility = 'public' OR (p.visibility = 'followers' AND p.author_id = ANY(v_following)) OR (p.visibility = 'private' AND p.author_id = p_user_id))
    GROUP BY p.id, pr.username, pr.display_name, pr.avatar_url, pr.is_verified
  )
  SELECT * FROM base_posts bp
  WHERE (p_cursor IS NULL OR bp.created_at < p_cursor)
  ORDER BY bp.created_at DESC
  LIMIT p_limit;
END;
$function$;
