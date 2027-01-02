begin;

alter table public.eventin_profiles add column if not exists login_alias text;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conrelid = 'public.eventin_profiles'::regclass
          and conname = 'eventin_profiles_login_alias_format'
    ) then
        alter table public.eventin_profiles
            add constraint eventin_profiles_login_alias_format
            check (login_alias ~ '^[a-z0-9][a-z0-9._-]{1,39}$');
    end if;
end;
$$;

create unique index if not exists eventin_profiles_login_alias_unique
    on public.eventin_profiles (login_alias)
    where login_alias is not null;

with candidates as (
    select profiles.id, lower(split_part(users.email, '@', 1)) as alias
    from public.eventin_profiles as profiles
    join auth.users as users on users.id = profiles.id
), unique_candidates as (
    select id, alias
    from (
        select id, alias, count(*) over (partition by alias) as occurrences
        from candidates
        where alias ~ '^[a-z0-9][a-z0-9._-]{1,39}$'
    ) as counted
    where occurrences = 1
)
update public.eventin_profiles as profiles
set login_alias = candidate.alias
from unique_candidates as candidate
where profiles.id = candidate.id
  and profiles.login_alias is null
  and not exists (
      select 1 from public.eventin_profiles as existing
      where existing.login_alias = candidate.alias
  );

commit;
