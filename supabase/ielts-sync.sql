-- IELTS Prep: accounts and sync between devices (js/auth.js, js/sync.js).
-- Run once in a NEW Supabase project: Dashboard → SQL Editor → New query → paste everything → Run.
--
-- One row per synced IndexedDB record of a signed-in student.
-- Conflicts: the change made last (client time, changed_at) wins. rev orders changes for pulling.
create sequence public.ielts_records_rev_seq;

create table public.ielts_records (
  user_id    uuid    not null default auth.uid() references auth.users(id) on delete cascade,
  store      text    not null check (store in ('words','reviews','grammar_topics','grammar_attempts','grammar_queue','errors','reading_texts','reading_attempts','writing_attempts','speaking_attempts','daily_log','settings')),
  key        text    not null check (char_length(key) between 1 and 200),
  data       jsonb,
  deleted    boolean not null default false,
  changed_at bigint  not null,
  rev        bigint  not null default nextval('public.ielts_records_rev_seq'),
  primary key (user_id, store, key),
  check (data is null or pg_column_size(data) < 400000)
);
alter sequence public.ielts_records_rev_seq owned by public.ielts_records.rev;
create index ielts_records_user_rev on public.ielts_records (user_id, rev);

-- Every student reads and changes only their own rows. Signed-out requests get nothing.
alter table public.ielts_records enable row level security;
create policy "own rows: read"   on public.ielts_records for select to authenticated using ((select auth.uid()) = user_id);
create policy "own rows: insert" on public.ielts_records for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "own rows: update" on public.ielts_records for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
-- No delete policy: deletions are kept as rows with deleted = true so every device learns about them.

revoke all on public.ielts_records from anon;
grant select, insert, update on public.ielts_records to authenticated;
grant usage on sequence public.ielts_records_rev_seq to authenticated;

-- Upload changes: [{store, key, data, deleted, t}] (at most 500). Runs as the caller, so the policies above apply.
create function public.ielts_push(rows jsonb) returns integer
language plpgsql security invoker set search_path = '' as $$
declare n integer;
begin
  if auth.uid() is null then raise exception 'not signed in'; end if;
  if jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) > 500 then raise exception 'send 1-500 rows'; end if;
  insert into public.ielts_records (user_id, store, key, data, deleted, changed_at)
  select auth.uid(), r->>'store', r->>'key',
         case when coalesce((r->>'deleted')::boolean, false) then null else r->'data' end,
         coalesce((r->>'deleted')::boolean, false), (r->>'t')::bigint
  from jsonb_array_elements(rows) r
  on conflict (user_id, store, key) do update
    set data = excluded.data, deleted = excluded.deleted, changed_at = excluded.changed_at,
        rev = nextval('public.ielts_records_rev_seq')
    where public.ielts_records.changed_at <= excluded.changed_at;
  get diagnostics n = row_count;
  return n;
end $$;
revoke all on function public.ielts_push(jsonb) from public, anon;
grant execute on function public.ielts_push(jsonb) to authenticated;
