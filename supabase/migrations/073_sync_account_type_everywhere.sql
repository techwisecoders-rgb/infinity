-- 073_sync_account_type_everywhere.sql
-- Make public.profiles.account_type the single source of truth across all tables
-- and enforce 1 unique network per normalized username & per owner_id.

-- 0a. Deduplicate FIRST by target normalized username (profile username when linked, else network username)
DELETE FROM public.networks n
USING (
  SELECT n2.id,
         ROW_NUMBER() OVER (
           PARTITION BY LOWER(REGEXP_REPLACE(TRIM(COALESCE(NULLIF(p.username, ''), n2.username, '')), '^(?:♾️|♾|∞|@|\s)+', '', 'g'))
           ORDER BY COALESCE(n2.supporters_count, 0) DESC, n2.created_at DESC, n2.id DESC
         ) AS rn
  FROM public.networks n2
  LEFT JOIN public.profiles p ON p.id = n2.owner_id
  WHERE REGEXP_REPLACE(TRIM(COALESCE(NULLIF(p.username, ''), n2.username, '')), '^(?:♾️|♾|∞|@|\s)+', '', 'g') <> ''
) d
WHERE n.id = d.id AND d.rn > 1;

-- 0b. Deduplicate any remaining rows sharing the same owner_id
DELETE FROM public.networks n
USING (
  SELECT id,
         ROW_NUMBER() OVER (
           PARTITION BY owner_id
           ORDER BY COALESCE(supporters_count, 0) DESC, created_at DESC, id DESC
         ) AS rn
  FROM public.networks
  WHERE owner_id IS NOT NULL
) d
WHERE n.id = d.id AND d.rn > 1;

-- 0c. NOW safely normalize surviving network usernames to match profiles.username
UPDATE public.networks n
SET username = '∞' || LOWER(REGEXP_REPLACE(TRIM(p.username), '^(?:♾️|♾|∞|@|\s)+', '', 'g'))
FROM public.profiles p
WHERE n.owner_id = p.id
  AND p.username IS NOT NULL
  AND REGEXP_REPLACE(TRIM(p.username), '^(?:♾️|♾|∞|@|\s)+', '', 'g') <> ''
  AND n.username IS DISTINCT FROM ('∞' || LOWER(REGEXP_REPLACE(TRIM(p.username), '^(?:♾️|♾|∞|@|\s)+', '', 'g')))
  AND NOT EXISTS (
    SELECT 1 FROM public.networks x
    WHERE x.id <> n.id
      AND x.username = '∞' || LOWER(REGEXP_REPLACE(TRIM(p.username), '^(?:♾️|♾|∞|@|\s)+', '', 'g'))
  );

-- 0d. Enforce 1 unique network per normalized username AND per owner_id going forward
CREATE UNIQUE INDEX IF NOT EXISTS idx_networks_unique_username_norm
  ON public.networks ((LOWER(REGEXP_REPLACE(COALESCE(username, ''), '^(?:♾️|♾|∞|@|\s)+', '', 'g'))))
  WHERE REGEXP_REPLACE(COALESCE(username, ''), '^(?:♾️|♾|∞|@|\s)+', '', 'g') <> '';

CREATE UNIQUE INDEX IF NOT EXISTS idx_networks_unique_owner_id
  ON public.networks(owner_id)
  WHERE owner_id IS NOT NULL;

-- 1. Backfill all existing rows to match public.profiles.account_type
UPDATE public.networks n
SET account_type = p.account_type::TEXT
FROM public.profiles p
WHERE n.owner_id = p.id
  AND LOWER(COALESCE(n.account_type, '')) IS DISTINCT FROM LOWER(p.account_type::TEXT);

UPDATE public.teams t
SET account_type = p.account_type::TEXT
FROM public.profiles p
WHERE t.owner_id = p.id
  AND LOWER(COALESCE(t.account_type, '')) IS DISTINCT FROM LOWER(p.account_type::TEXT);

UPDATE public.myself_items m
SET account_type = p.account_type::TEXT
FROM public.profiles p
WHERE m.owner_id = p.id
  AND LOWER(COALESCE(m.account_type, '')) IS DISTINCT FROM LOWER(p.account_type::TEXT);

UPDATE public.account_requests r
SET sender_account_type = p.account_type::TEXT
FROM public.profiles p
WHERE r.sender_user_id = p.id
  AND LOWER(COALESCE(r.sender_account_type, '')) IS DISTINCT FROM LOWER(p.account_type::TEXT);

UPDATE public.account_requests r
SET recipient_account_type = p.account_type::TEXT
FROM public.profiles p
WHERE r.recipient_user_id = p.id
  AND LOWER(COALESCE(r.recipient_account_type, '')) IS DISTINCT FROM LOWER(p.account_type::TEXT);

-- 2. Trigger function: propagate profile account_type & username changes to child tables
CREATE OR REPLACE FUNCTION public.sync_account_type_from_profile()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_norm TEXT;
BEGIN
  IF NEW.username IS DISTINCT FROM OLD.username AND NEW.username IS NOT NULL THEN
    v_norm := LOWER(REGEXP_REPLACE(TRIM(NEW.username), '^(?:♾️|♾|∞|@|\s)+', '', 'g'));
    IF v_norm <> '' THEN
      UPDATE public.networks n
      SET username = '∞' || v_norm
      WHERE n.owner_id = NEW.id
        AND NOT EXISTS (
          SELECT 1 FROM public.networks x
          WHERE x.id <> n.id AND x.username = '∞' || v_norm
        );
    END IF;
  END IF;

  IF NEW.account_type IS DISTINCT FROM OLD.account_type THEN
    UPDATE public.networks
    SET account_type = NEW.account_type::TEXT
    WHERE owner_id = NEW.id
      AND LOWER(COALESCE(account_type, '')) IS DISTINCT FROM LOWER(NEW.account_type::TEXT);

    UPDATE public.teams
    SET account_type = NEW.account_type::TEXT
    WHERE owner_id = NEW.id
      AND LOWER(COALESCE(account_type, '')) IS DISTINCT FROM LOWER(NEW.account_type::TEXT);

    UPDATE public.myself_items
    SET account_type = NEW.account_type::TEXT
    WHERE owner_id = NEW.id
      AND LOWER(COALESCE(account_type, '')) IS DISTINCT FROM LOWER(NEW.account_type::TEXT);

    UPDATE public.account_requests
    SET sender_account_type = NEW.account_type::TEXT
    WHERE sender_user_id = NEW.id
      AND LOWER(COALESCE(sender_account_type, '')) IS DISTINCT FROM LOWER(NEW.account_type::TEXT);

    UPDATE public.account_requests
    SET recipient_account_type = NEW.account_type::TEXT
    WHERE recipient_user_id = NEW.id
      AND LOWER(COALESCE(recipient_account_type, '')) IS DISTINCT FROM LOWER(NEW.account_type::TEXT);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_profiles_sync_account_type ON public.profiles;
CREATE TRIGGER trg_profiles_sync_account_type
  AFTER UPDATE OF account_type, username ON public.profiles
  FOR EACH ROW
  EXECUTE FUNCTION public.sync_account_type_from_profile();

-- 3. Trigger function: enforce owner's profile account_type on owner-scoped tables
CREATE OR REPLACE FUNCTION public.enforce_owner_account_type()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_type TEXT;
BEGIN
  IF NEW.owner_id IS NOT NULL THEN
    SELECT account_type::TEXT INTO v_type
    FROM public.profiles
    WHERE id = NEW.owner_id;

    IF v_type IS NOT NULL THEN
      NEW.account_type := v_type;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_networks_enforce_account_type ON public.networks;
CREATE TRIGGER trg_networks_enforce_account_type
  BEFORE INSERT OR UPDATE OF owner_id, account_type ON public.networks
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_owner_account_type();

DROP TRIGGER IF EXISTS trg_teams_enforce_account_type ON public.teams;
CREATE TRIGGER trg_teams_enforce_account_type
  BEFORE INSERT OR UPDATE OF owner_id, account_type ON public.teams
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_owner_account_type();

DROP TRIGGER IF EXISTS trg_myself_items_enforce_account_type ON public.myself_items;
CREATE TRIGGER trg_myself_items_enforce_account_type
  BEFORE INSERT OR UPDATE OF owner_id, account_type ON public.myself_items
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_owner_account_type();

-- 4. Trigger function: enforce sender/recipient profile account_type on account_requests
CREATE OR REPLACE FUNCTION public.enforce_account_requests_account_types()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_sender_type TEXT;
  v_recipient_type TEXT;
BEGIN
  IF NEW.sender_user_id IS NOT NULL THEN
    SELECT account_type::TEXT INTO v_sender_type
    FROM public.profiles
    WHERE id = NEW.sender_user_id;

    IF v_sender_type IS NOT NULL THEN
      NEW.sender_account_type := v_sender_type;
    END IF;
  END IF;

  IF NEW.recipient_user_id IS NOT NULL THEN
    SELECT account_type::TEXT INTO v_recipient_type
    FROM public.profiles
    WHERE id = NEW.recipient_user_id;

    IF v_recipient_type IS NOT NULL THEN
      NEW.recipient_account_type := v_recipient_type;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_account_requests_enforce_account_types ON public.account_requests;
CREATE TRIGGER trg_account_requests_enforce_account_types
  BEFORE INSERT OR UPDATE OF sender_user_id, sender_account_type, recipient_user_id, recipient_account_type ON public.account_requests
  FOR EACH ROW
  EXECUTE FUNCTION public.enforce_account_requests_account_types();
