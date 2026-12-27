-- Guessing of passwords and codes, counted in one place for every copy of the
-- server.
--
-- An attempt is written down before the password is checked, so that many
-- requests at the same moment cannot slip past the limit. The server sends
-- keyed hashes, never an address. Rows disappear after a day.

create table app.sign_in_attempts (
  id        bigint generated always as identity primary key,
  kind      text not null,
  key_hash  text not null check (key_hash ~ '^[0-9a-f]{64}$'),
  made_at   timestamptz not null
);
create index sign_in_attempts_key_idx on app.sign_in_attempts (kind, key_hash, made_at desc);
create index sign_in_attempts_age_idx on app.sign_in_attempts (made_at);
revoke all on app.sign_in_attempts from public, anon, authenticated, service_role;

create function app.attempt_limits(p_kind text) returns table (at_most integer, within interval)
language sql immutable set search_path = '' as $$
  select l.at_most, l.within
  from (values
    ('password', 8,   interval '5 minutes'),   -- for one account
    ('password', 100, interval '1 day'),
    ('client',   60,  interval '5 minutes'),   -- for one device or office, whatever account it tries
    ('code',     5,   interval '15 minutes'),  -- for one account whose password was right
    ('code',     20,  interval '1 day')
  ) as l (kind, at_most, within)
  where l.kind = p_kind
$$;

-- wait_seconds is 0 when the attempt may be made, and attempt_id then names it.
create function public.start_attempt(p_kind text, p_key_hash text) returns table (attempt_id bigint, wait_seconds integer)
language plpgsql security definer set search_path = '' as $$
declare
  v_now timestamptz;
begin
  if not exists (select 1 from app.attempt_limits(p_kind)) then perform app.deny(); end if;
  -- Attempts for the same account take turns.
  perform pg_advisory_xact_lock(hashtextextended('attempt:' || p_kind || ':' || p_key_hash, 0));
  v_now := clock_timestamp();
  delete from app.sign_in_attempts where id in (
    select a.id from app.sign_in_attempts a where a.made_at < v_now - interval '1 day' order by a.id limit 500 for update skip locked);

  select coalesce(max(ceil(extract(epoch from a.made_at + l.within - v_now)))::integer, 0) into wait_seconds
  from app.attempt_limits(p_kind) l
  cross join lateral (
    select s.made_at from app.sign_in_attempts s
    where s.kind = p_kind and s.key_hash = p_key_hash and s.made_at > v_now - l.within
    order by s.made_at desc offset l.at_most - 1 limit 1
  ) a;
  if wait_seconds = 0 then
    insert into app.sign_in_attempts (kind, key_hash, made_at) values (p_kind, p_key_hash, v_now) returning id into attempt_id;
  end if;
  return next;
end
$$;

-- A wrong answer needs no call: its attempt stays and counts. A right answer
-- forgets the earlier ones of the same account. An attempt that could not be
-- checked is taken back.
create function public.settle_attempt(p_attempt bigint, p_right boolean) returns void
language sql security definer set search_path = '' as $$
  delete from app.sign_in_attempts a using app.sign_in_attempts mine
  where mine.id = p_attempt and (a.id = mine.id or (p_right and a.kind = mine.kind and a.key_hash = mine.key_hash))
$$;

revoke execute on function app.attempt_limits(text) from public, anon, authenticated, service_role;
revoke execute on function public.start_attempt(text, text), public.settle_attempt(bigint, boolean) from public, anon, authenticated, service_role;
grant execute on function public.start_attempt(text, text), public.settle_attempt(bigint, boolean) to service_role;
