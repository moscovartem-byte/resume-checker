-- DRAFT ONLY: apply via Lovable after review; never expose this table to clients.
create table public.telegram_exports (
 report_id uuid primary key references public.reports(id) on delete cascade,
 user_id uuid not null references auth.users(id) on delete cascade,
 token_hash text not null unique,
 expires_at timestamptz not null,
 pdf_base64 text check (length(pdf_base64) <= 4000000),
 state text not null default 'pending' check (state in ('pending','sending','sent','failed','unknown')),
 chat_id text,
 message_id bigint,
 error_code text,
 updated_at timestamptz not null default now()
);
alter table public.telegram_exports enable row level security;
revoke all on public.telegram_exports from public, anon, authenticated;
grant all on public.telegram_exports to service_role;

-- Schedule in the same migration. Includes links that nobody ever opens.
create extension if not exists pg_cron;
select cron.schedule('resume-checker-telegram-expiry', '* * * * *', $job$
  update public.telegram_exports
  set pdf_base64 = null,
      state = case when state = 'sending' then 'unknown' else state end,
      updated_at = now()
  where pdf_base64 is not null and expires_at < now() - interval '1 minute';
$job$);
