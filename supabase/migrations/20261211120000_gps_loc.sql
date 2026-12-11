begin;

create table public.gps_usuarios_autorizados (
    user_id uuid primary key references auth.users (id) on delete cascade,
    activo boolean not null default true
);

alter table public.gps_usuarios_autorizados enable row level security;
revoke all on public.gps_usuarios_autorizados from public, anon, authenticated;
grant select on public.gps_usuarios_autorizados to authenticated;

create policy gps_consultar_autorizacion on public.gps_usuarios_autorizados
    for select to authenticated using (user_id = (select auth.uid()));

create function public.gps_usuario_habilitado()
returns boolean
language sql stable security invoker
set search_path = ''
as $$
    select exists (
        select 1 from public.gps_usuarios_autorizados
        where user_id = (select auth.uid()) and activo
    );
$$;

revoke all on function public.gps_usuario_habilitado() from public, anon, authenticated;
grant execute on function public.gps_usuario_habilitado() to authenticated;

create table public.gps_categorias (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    nombre text not null check (char_length(btrim(nombre)) between 1 and 100),
    unique (user_id, id)
);

create unique index gps_categorias_nombre_unico
    on public.gps_categorias (user_id, lower(btrim(nombre)));

create table public.gps_localizaciones (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
    categoria_id uuid not null,
    nombre text not null check (char_length(btrim(nombre)) between 1 and 160),
    latitud double precision,
    longitud double precision,
    direccion text check (char_length(direccion) <= 500),
    enlace_google text check (char_length(enlace_google) <= 2048),
    notas text check (char_length(notas) <= 5000),
    constraint gps_coordenadas_validas check (
        (latitud is null and longitud is null)
        or (
            latitud is not null and longitud is not null
            and latitud between -90 and 90 and longitud between -180 and 180
        )
    ),
    constraint gps_localizacion_categoria_propia foreign key (user_id, categoria_id)
        references public.gps_categorias (user_id, id) deferrable initially deferred
);

create index gps_localizaciones_categoria on public.gps_localizaciones (user_id, categoria_id);

alter table public.gps_categorias enable row level security;
alter table public.gps_localizaciones enable row level security;
revoke all on public.gps_categorias, public.gps_localizaciones from public, anon, authenticated;
grant select, delete on public.gps_categorias, public.gps_localizaciones to authenticated;
grant insert (nombre), update (nombre) on public.gps_categorias to authenticated;
grant insert (categoria_id, nombre, latitud, longitud, direccion, enlace_google, notas),
      update (categoria_id, nombre, latitud, longitud, direccion, enlace_google, notas)
      on public.gps_localizaciones to authenticated;

create policy gps_categorias_propias on public.gps_categorias
    for all to authenticated
    using (user_id = (select auth.uid()) and (select public.gps_usuario_habilitado()))
    with check (user_id = (select auth.uid()) and (select public.gps_usuario_habilitado()));

create policy gps_localizaciones_propias on public.gps_localizaciones
    for all to authenticated
    using (user_id = (select auth.uid()) and (select public.gps_usuario_habilitado()))
    with check (user_id = (select auth.uid()) and (select public.gps_usuario_habilitado()));

commit;
