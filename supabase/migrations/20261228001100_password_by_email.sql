-- Forgotten passwords, replaced with a link that is sent by email.
--
-- The server sends the message and stores only the hash of the link. A link
-- works once and for one hour. Nothing here can be called by a visitor or a
-- signed-in person, only by the server.

create table app.password_links (
  token_hash  text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  user_id     uuid not null references auth.users (id) on delete cascade,
  expires_at  timestamptz not null,
  claimed_at  timestamptz
);
create index password_links_user_idx on app.password_links (user_id);
revoke all on app.password_links from public, anon, authenticated, service_role;

-- Asking for a link counts whether or not there is such an account.
create or replace function app.attempt_limits(p_kind text) returns table (at_most integer, within interval)
language sql immutable set search_path = '' as $$
  select l.at_most, l.within
  from (values
    ('password', 8,   interval '5 minutes'),   -- for one account
    ('password', 100, interval '1 day'),
    ('client',   60,  interval '5 minutes'),   -- for one device or office, whatever account it tries
    ('code',     5,   interval '15 minutes'),  -- for one account whose password was right
    ('code',     20,  interval '1 day'),
    ('link',     3,   interval '1 hour'),      -- for one address
    ('link',     10,  interval '1 day')
  ) as l (kind, at_most, within)
  where l.kind = p_kind
$$;

create function public.forget_attempts(p_kind text, p_key_hash text) returns void
language sql security definer set search_path = '' as $$
  delete from app.sign_in_attempts where kind = p_kind and key_hash = p_key_hash
$$;

-- Returns no row when nobody has this address. The address comes back as it is
-- stored, so that the message never goes to a look-alike that was typed in.
create function public.start_password_link(p_email text, p_token_hash text) returns table (email text, language public.language_code)
language plpgsql security definer set search_path = '' as $$
declare
  v_user     uuid;
  v_email    text;
  v_language public.language_code;
begin
  delete from app.password_links l where l.expires_at < now();
  select u.id, u.email, p.preferred_language into v_user, v_email, v_language
  from auth.users u join public.profiles p on p.user_id = u.id
  where lower(u.email) = lower(btrim(p_email));
  if v_user is null then return; end if;
  insert into app.password_links (token_hash, user_id, expires_at) values (p_token_hash, v_user, now() + interval '1 hour');
  return query select v_email, v_language;
end
$$;

create function public.password_link_is_open(p_token_hash text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from app.password_links where token_hash = p_token_hash and expires_at > now())
$$;

-- Of two people who use a link at the same moment, one gets it. The claim ends
-- after a minute in case the server stopped before it could settle.
create function public.claim_password_link(p_token_hash text) returns uuid
language sql security definer set search_path = '' as $$
  update app.password_links set claimed_at = now()
  where token_hash = p_token_hash and expires_at > now() and (claimed_at is null or claimed_at < now() - interval '1 minute')
  returning user_id
$$;

-- Done: this link and every other one of the person stop working. Not done, for
-- example because the sign-in service did not answer: it can be used again.
create function public.settle_password_link(p_token_hash text, p_done boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_done then
    delete from app.password_links l using app.password_links mine where mine.token_hash = p_token_hash and l.user_id = mine.user_id;
  else
    update app.password_links set claimed_at = null where token_hash = p_token_hash;
  end if;
end
$$;

-- A new password is a change of access. It is written to the history of every
-- organisation of the person. When whoever runs the server set it, the history
-- shows "System".
create function public.log_new_password(p_user uuid, p_by_person boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_by_person then perform set_config('app.actor_id', p_user::text, true); end if;
  perform app.log_event(m.organisation_id, 'memberships.update', 'memberships', p_user, jsonb_build_object('fields', jsonb_build_array('password')))
  from public.memberships m where m.user_id = p_user;
end
$$;

revoke execute on function
  public.forget_attempts(text, text), public.start_password_link(text, text), public.password_link_is_open(text),
  public.claim_password_link(text), public.settle_password_link(text, boolean), public.log_new_password(uuid, boolean)
  from public, anon, authenticated, service_role;
grant execute on function
  public.forget_attempts(text, text), public.start_password_link(text, text), public.password_link_is_open(text),
  public.claim_password_link(text), public.settle_password_link(text, boolean), public.log_new_password(uuid, boolean)
  to service_role;
