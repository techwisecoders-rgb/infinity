ALTER TYPE public.account_type ADD VALUE IF NOT EXISTS 'government';
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS government_designation text;
