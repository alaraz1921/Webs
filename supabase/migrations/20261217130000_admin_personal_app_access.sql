begin;

create function public.admin_personal_app_access(
    p_user_id uuid,
    p_gpsloc boolean default null,
    p_fintin boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
    if not coalesce(public.is_admin(), false) then
        raise exception 'Se requiere el rol general admin' using errcode = '42501';
    end if;

    if p_gpsloc is not null then
        insert into public.gps_usuarios_autorizados (user_id, activo)
        values (p_user_id, p_gpsloc)
        on conflict (user_id) do update set activo = excluded.activo;
    end if;

    if p_fintin is not null then
        insert into public.fintin_usuarios_autorizados (user_id, activo)
        values (p_user_id, p_fintin)
        on conflict (user_id) do update set activo = excluded.activo;
    end if;

    return jsonb_build_object(
        'gpsloc', exists (select 1 from public.gps_usuarios_autorizados where user_id = p_user_id and activo),
        'fintin', exists (select 1 from public.fintin_usuarios_autorizados where user_id = p_user_id and activo)
    );
end;
$$;

revoke all on function public.admin_personal_app_access(uuid, boolean, boolean) from public, anon, authenticated, service_role;
grant execute on function public.admin_personal_app_access(uuid, boolean, boolean) to authenticated;

-- El alta de cuentas aplica el acceso inicial desde admin-create-user.
grant insert (user_id) on public.gps_usuarios_autorizados, public.fintin_usuarios_autorizados to service_role;

notify pgrst, 'reload schema';
commit;
