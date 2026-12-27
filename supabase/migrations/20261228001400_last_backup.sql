-- When the newest copy of the database was made, so that somebody notices when
-- the copies stop. The backup command writes it with the database password;
-- platform administrators read it on their page.

alter table app.platform_settings
  add column last_backup_at        timestamptz,
  add column last_backup_encrypted boolean,
  add constraint platform_settings_last_backup check ((last_backup_at is null) = (last_backup_encrypted is null));

create function app.record_backup(p_made_at timestamptz, p_encrypted boolean) returns void
language sql security definer set search_path = '' as $$
  insert into app.platform_settings (last_backup_at, last_backup_encrypted) values (p_made_at, p_encrypted)
  on conflict (only_row) do update set last_backup_at = excluded.last_backup_at, last_backup_encrypted = excluded.last_backup_encrypted
$$;

-- No row while no copy was ever made.
create function public.last_backup() returns table (made_at timestamptz, is_encrypted boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not app.is_platform_admin() then perform app.deny(); end if;
  return query select s.last_backup_at, s.last_backup_encrypted from app.platform_settings s where s.last_backup_at is not null;
end
$$;

revoke execute on function app.record_backup(timestamptz, boolean), public.last_backup() from public, anon, authenticated, service_role;
grant execute on function public.last_backup() to authenticated;
