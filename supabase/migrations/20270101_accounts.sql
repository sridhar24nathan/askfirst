-- Optional accounts. People without one never touch this database.

create table public.briefs (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  id text not null check (length(id) between 1 and 40),
  title text not null check (length(title) <= 200),
  made_at bigint not null,
  brief jsonb not null check (length(brief::text) <= 200000),
  primary key (user_id, id)
);
alter table public.briefs enable row level security;
revoke all on public.briefs from anon, authenticated;
grant select, insert, update, delete on public.briefs to authenticated;
create policy "read own briefs" on public.briefs for select to authenticated using ((select auth.uid()) = user_id);
create policy "add own briefs" on public.briefs for insert to authenticated with check ((select auth.uid()) = user_id);
create policy "change own briefs" on public.briefs for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
create policy "delete own briefs" on public.briefs for delete to authenticated using ((select auth.uid()) = user_id);

-- Keeps the newest 100 briefs of each person, the same rule as in the browser.
create function public.keep_newest_briefs() returns trigger language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.briefs b where b.user_id = new.user_id and b.id in (
    select x.id from public.briefs x where x.user_id = new.user_id order by x.made_at desc, x.id offset 100);
  return null;
end $$;
revoke execute on function public.keep_newest_briefs() from public, anon, authenticated;
create trigger keep_newest_briefs after insert on public.briefs for each row execute function public.keep_newest_briefs();

-- Only the "account" function (service role) can read these two tables.
create table public.recovery (
  user_id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  code_hash text not null
);
create table public.account_tries (
  id bigint generated always as identity primary key,
  who text not null,
  at timestamptz not null default now()
);
create index account_tries_at on public.account_tries (at);
alter table public.recovery enable row level security;
alter table public.account_tries enable row level security;
revoke all on public.recovery, public.account_tries from anon, authenticated;
grant select, insert, update, delete on public.recovery, public.account_tries to service_role;

-- Counts sign-ups and resets: 20 an hour from one address, 500 a day for everyone. Old rows are removed.
create function public.may_try(caller text) returns boolean language plpgsql security invoker set search_path = '' as $$
begin
  delete from public.account_tries where at < now() - interval '1 day';
  insert into public.account_tries (who) values (caller);
  return (select count(*) from public.account_tries where who = caller and at > now() - interval '1 hour') <= 20
     and (select count(*) from public.account_tries) <= 500;
end $$;
revoke execute on function public.may_try(text) from public, anon, authenticated;
grant execute on function public.may_try(text) to service_role;

-- After a password reset, every device must log in again.
create function public.end_sessions(person uuid) returns void language sql security definer set search_path = '' as $$
  delete from auth.sessions where user_id = person;
$$;
revoke execute on function public.end_sessions(uuid) from public, anon, authenticated;
grant execute on function public.end_sessions(uuid) to service_role;
