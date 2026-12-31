-- The nail art level shown on each gallery photo. Empty means no tag.
alter table public.gallery add column if not exists level text
  check (level in ('Level 1', 'Level 2', 'Level 3', 'Level 4', 'French'));
