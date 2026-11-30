# SQL для resume-checker — до применения

Миграция подготовлена, но не применена. Подключение к внешнему проекту сейчас не обнаружено.

- reports: только чтение своих отчётов для authenticated; запись сервером.
- events: чтение и запись только сервером.
- Уникальная пара ID попытки + тип события защищает от дублей.
- Отчёт и событие успеха сохраняются одной транзакцией.
- Метрики возвращают только агрегаты, отдельно для учебных запусков.
- Полные исходные тексты нигде не предусмотрены.

```sql
-- DRAFT ONLY: review before applying to the external resume-checker project.
begin;

create table public.reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  attempt_id uuid not null unique,
  is_example boolean not null default false,
  title text not null check (char_length(title) between 1 and 160),
  report jsonb not null check (jsonb_typeof(report) = 'object'),
  created_at timestamptz not null default now()
);
revoke all on public.reports from anon, authenticated;
grant select on public.reports to authenticated;
grant select, insert on public.reports to service_role;
alter table public.reports enable row level security;
create policy reports_read_own on public.reports for select to authenticated
using ((select auth.uid()) = user_id);
create index reports_user_created on public.reports(user_id, created_at desc);

create table public.events (
  id uuid primary key default gen_random_uuid(),
  attempt_id uuid not null,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('analysis_started','analysis_saved','analysis_failed')),
  is_example boolean not null default false,
  created_at timestamptz not null default now(),
  unique (attempt_id, event_type)
);
revoke all on public.events from anon, authenticated;
grant select, insert on public.events to service_role;
alter table public.events enable row level security;
-- No browser policies: raw events must never be browser-readable.
create index events_attempt on public.events(attempt_id, created_at);

-- Start and terminal events must use the same owner and example flag.
create function public.validate_report_event() returns trigger
language plpgsql set search_path = '' as $$
declare started public.events;
begin
  if new.event_type <> 'analysis_started' then
    select * into started from public.events
    where attempt_id = new.attempt_id and event_type = 'analysis_started';
    if started.id is null or started.user_id <> new.user_id or started.is_example <> new.is_example then
      raise exception 'Attempt identity mismatch';
    end if;
  end if;
  if new.event_type = 'analysis_saved' and not exists (
    select 1 from public.reports where attempt_id = new.attempt_id
      and user_id = new.user_id and is_example = new.is_example
  ) then raise exception 'Report not saved'; end if;
  return new;
end;
$$;
revoke all on function public.validate_report_event() from public, anon, authenticated;
create trigger validate_report_event before insert on public.events
for each row execute function public.validate_report_event();

-- One transaction: saved event is never recorded before the report exists.
create function public.save_analysis_report(
  p_attempt_id uuid, p_user_id uuid, p_is_example boolean, p_title text, p_report jsonb
) returns uuid language plpgsql security definer set search_path = '' as $$
declare result_id uuid; started public.events;
begin
  select * into started from public.events
    where attempt_id = p_attempt_id and event_type = 'analysis_started' for update;
  if started.id is null or started.user_id <> p_user_id or started.is_example <> p_is_example then
    raise exception 'Attempt identity mismatch';
  end if;
  insert into public.reports(attempt_id, user_id, is_example, title, report)
  values(p_attempt_id, p_user_id, p_is_example, p_title, p_report)
  on conflict(attempt_id) do nothing;
  select id into result_id from public.reports where attempt_id = p_attempt_id and user_id = p_user_id;
  if result_id is null then raise exception 'Attempt identity mismatch'; end if;
  insert into public.events(attempt_id, user_id, is_example, event_type)
  values(p_attempt_id, p_user_id, p_is_example, 'analysis_saved')
  on conflict(attempt_id, event_type) do nothing;
  return result_id;
end;
$$;
revoke all on function public.save_analysis_report(uuid, uuid, boolean, text, jsonb) from public, anon, authenticated;
grant execute on function public.save_analysis_report(uuid, uuid, boolean, text, jsonb) to service_role;

-- Returns aggregates only, no raw events, IDs, report text or user identifiers.
-- Service-only access: a future authenticated server function will expose only this result.
create function public.analysis_metrics(p_is_example boolean)
returns table(attempts bigint, saved bigint, failed bigint, success_rate numeric, failure_rate numeric, median_ms double precision)
language sql stable security definer set search_path = '' as $$
  with grouped as (
    select attempt_id,
      min(created_at) filter(where event_type='analysis_started') as started_at,
      min(created_at) filter(where event_type='analysis_saved') as saved_at,
      bool_or(event_type='analysis_failed') as has_failure
    from public.events where is_example = p_is_example group by attempt_id
  ), counted as (
    select count(*) as attempts,
      count(*) filter(where saved_at >= started_at) as saved,
      count(*) filter(where saved_at is null and has_failure) as failed,
      percentile_cont(0.5) within group(order by extract(epoch from saved_at-started_at)*1000)
        filter(where saved_at >= started_at) as median_ms
    from grouped where started_at is not null
  ) select attempts, saved, failed,
    case when attempts=0 then 0 else saved*100.0/attempts end,
    case when attempts=0 then 0 else failed*100.0/attempts end,
    median_ms from counted;
$$;
revoke all on function public.analysis_metrics(boolean) from public, anon, authenticated;
grant execute on function public.analysis_metrics(boolean) to service_role;
commit;
```
