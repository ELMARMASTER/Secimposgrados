-- =====================================================================
-- Clausura de Posgrados SECIM 2027 · base de datos en Supabase
-- Cómo usarlo: Supabase > SQL Editor > New query > pega todo > Run.
-- Se puede volver a ejecutar sin perder datos.
--
-- La página solo usa la clave pública (anon / publishable). Con ella:
--   · NO puede leer la lista de egresados ni las confirmaciones.
--   · Solo busca un egresado a la vez (por matrícula o nombre) y confirma por medio de funciones.
--   · Sube fotos solo en el horario de la cámara y hasta un tope;
--     las ve cuando se revela el álbum.
-- Ustedes ven y exportan todo desde el panel de Supabase (Table Editor).
-- =====================================================================

create extension if not exists unaccent with schema extensions;

-- ---------- Ajustes del evento (una sola fila) ----------
create table if not exists public.ajustes (
  id          int primary key default 1 check (id = 1),
  cupo        int not null default 200,           -- lugares en el recinto
  revelar_en  timestamptz not null default '2027-05-16 13:00:00-06'  -- cuándo se abre el álbum
);
-- Horario y tope de la cámara: fuera de este horario o con el tope lleno no se aceptan fotos
alter table public.ajustes add column if not exists fotos_desde timestamptz not null default '2027-05-16 08:00:00-06';
alter table public.ajustes add column if not exists fotos_hasta timestamptz not null default '2027-05-16 14:00:00-06';
alter table public.ajustes add column if not exists fotos_max   int         not null default 3000;
insert into public.ajustes (id) values (1) on conflict (id) do nothing;

-- ---------- Egresados ----------
-- Carga la lista real en Table Editor > egresados > Insert > Import data from CSV
-- (columnas: matricula, nombre, programa). Borra después los 3 de ejemplo.
create table if not exists public.egresados (
  matricula  text primary key,
  nombre     text not null,
  programa   text not null
);
-- Se quitó el código de invitación de una versión anterior
alter table public.egresados drop column if exists codigo;
drop function if exists public.nuevo_codigo();
insert into public.egresados (matricula, nombre, programa) values
  ('SEC-2025-0142', 'Ana Gómez Ruiz',     'Maestría en Administración de los Servicios de Enfermería'),
  ('SEC-2025-0217', 'Luis Pérez Morales', 'Doctorado en Alta Dirección de los Servicios de Enfermería'),
  ('SEC-2025-0309', 'Karla Díaz Torres',  'Especialidad en Fisiopatología del Pie Diabético')
on conflict (matricula) do nothing;

-- ---------- Confirmaciones (una por egresado; si vuelve a confirmar, se actualiza) ----------
create table if not exists public.confirmaciones (
  matricula        text primary key references public.egresados (matricula) on delete cascade,
  lugar_accesible  boolean not null default false,
  acompanantes     jsonb not null default '[]'::jsonb,   -- [{ "nombre": "...", "lugar_accesible": true }]
  personas         int generated always as (1 + jsonb_array_length(acompanantes)) stored,
  confirmado_en    timestamptz not null default now()
);
-- Cuándo aceptó el egresado el uso del dato de lugar accesible y de los nombres de sus acompañantes
alter table public.confirmaciones add column if not exists consentimiento_en timestamptz;

-- Vista para exportar la lista de acceso (una fila por persona)
create or replace view public.lista_de_acceso with (security_invoker = true) as
  select e.matricula, e.nombre, 'Egresado' as tipo, c.lugar_accesible, e.programa, c.confirmado_en
    from public.confirmaciones c join public.egresados e using (matricula)
  union all
  select e.matricula, a ->> 'nombre', 'Acompañante', coalesce((a ->> 'lugar_accesible')::boolean, false), e.programa, c.confirmado_en
    from public.confirmaciones c join public.egresados e using (matricula),
         jsonb_array_elements(c.acompanantes) a
  order by 1, 3 desc;
revoke all on public.lista_de_acceso from anon, authenticated;

-- ---------- Fotos de la cámara ----------
create table if not exists public.fotos (
  id         uuid primary key default gen_random_uuid(),
  autor      text not null default 'Invitado' check (char_length(autor) between 1 and 40),
  archivo    text not null check (archivo ~ '^[0-9a-f-]{36}\.jpg$'),
  miniatura  text not null check (miniatura ~ '^[0-9a-f-]{36}_m\.jpg$'),
  tomada_en  timestamptz not null default now(),
  aprobada   boolean not null default true   -- ponla en false para ocultar una foto del álbum
);
create index if not exists fotos_tomada_en on public.fotos (tomada_en);

-- ---------- Seguridad: nadie entra directo a las tablas salvo lo que se permite aquí ----------
alter table public.ajustes        enable row level security;
alter table public.egresados      enable row level security;
alter table public.confirmaciones enable row level security;
alter table public.fotos          enable row level security;

-- La cámara está abierta en su horario y mientras no se llegue al tope de fotos
create or replace function public.camara_abierta()
returns boolean
language sql stable security definer set search_path = public as $$
  select now() between a.fotos_desde and a.fotos_hasta
     and (select count(*) from public.fotos) < a.fotos_max
     and (select count(*) from storage.objects o where o.bucket_id = 'fotos') < 2 * a.fotos_max
    from public.ajustes a where a.id = 1;
$$;

drop policy if exists fotos_subir on public.fotos;
create policy fotos_subir on public.fotos for insert to anon, authenticated
  with check (aprobada = true and public.camara_abierta());

drop policy if exists fotos_ver_revelado on public.fotos;
create policy fotos_ver_revelado on public.fotos for select to anon, authenticated
  using (aprobada and now() >= (select revelar_en from public.ajustes where id = 1));

-- ---------- Funciones que usa la página ----------

-- Versiones anteriores (con código de invitación y sin consentimiento)
drop function if exists public.buscar_egresado(text, text);
drop function if exists public.confirmar_asistencia(text, text, boolean, jsonb, boolean);
drop function if exists public.confirmar_asistencia(text, boolean, jsonb);

-- Busca un egresado por matrícula exacta o por nombre (devuelve como máximo uno)
create or replace function public.buscar_egresado(q text)
returns table (matricula text, nombre text, programa text)
language sql stable security definer set search_path = public, extensions as $$
  select e.matricula, e.nombre, e.programa
    from public.egresados e
   where char_length(trim(q)) >= 3
     and (upper(e.matricula) = upper(trim(q))
          or unaccent(lower(e.nombre)) like '%' || unaccent(lower(trim(q))) || '%')
   order by (upper(e.matricula) = upper(trim(q))) desc, e.nombre
   limit 1;
$$;

-- Cupo, lugares ocupados, fotos tomadas, hora de revelado y horario de la cámara
create or replace function public.estado_evento()
returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'cupo',           a.cupo,
    'ocupados',       coalesce((select sum(personas) from public.confirmaciones), 0),
    'fotos',          (select count(*) from public.fotos where aprobada),
    'revelar_en',     a.revelar_en,
    'fotos_desde',    a.fotos_desde,
    'fotos_hasta',    a.fotos_hasta,
    'camara_abierta', public.camara_abierta())
  from public.ajustes a where a.id = 1;
$$;

-- Guarda (o actualiza) la confirmación de un egresado. Si hay acompañantes
-- o lugar accesible, pide el consentimiento del egresado.
create or replace function public.confirmar_asistencia(
  p_matricula text, p_lugar_accesible boolean, p_acompanantes jsonb, p_consentimiento boolean default false)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_mat      text;
  v_personas int;
  v_otros    int;
  v_cupo     int;
  v_limpios  jsonb;
begin
  select e.matricula into v_mat from public.egresados e where upper(e.matricula) = upper(trim(p_matricula));
  if v_mat is null then raise exception 'matricula_no_encontrada'; end if;

  if jsonb_typeof(p_acompanantes) <> 'array' or jsonb_array_length(p_acompanantes) > 3 then
    raise exception 'acompanantes_invalidos';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
           'nombre', left(trim(a ->> 'nombre'), 80),
           'lugar_accesible', coalesce((a ->> 'lugar_accesible')::boolean, false))), '[]'::jsonb)
    into v_limpios
    from jsonb_array_elements(p_acompanantes) a;
  if exists (select 1 from jsonb_array_elements(v_limpios) a where coalesce(a ->> 'nombre', '') = '') then
    raise exception 'falta_nombre';
  end if;

  if (coalesce(p_lugar_accesible, false)
      or jsonb_array_length(v_limpios) > 0)
     and not coalesce(p_consentimiento, false) then
    raise exception 'falta_consentimiento';
  end if;

  v_personas := 1 + jsonb_array_length(v_limpios);
  select cupo into v_cupo from public.ajustes where id = 1;
  select coalesce(sum(personas), 0) into v_otros from public.confirmaciones where matricula <> v_mat;
  if v_otros + v_personas > v_cupo then raise exception 'sin_cupo'; end if;

  insert into public.confirmaciones (matricula, lugar_accesible, acompanantes, confirmado_en, consentimiento_en)
  values (v_mat, coalesce(p_lugar_accesible, false), v_limpios, now(),
          case when coalesce(p_consentimiento, false) then now() end)
  on conflict (matricula) do update
     set lugar_accesible   = excluded.lugar_accesible,
         acompanantes      = excluded.acompanantes,
         confirmado_en     = now(),
         consentimiento_en = excluded.consentimiento_en;

  return json_build_object('personas', v_personas, 'ocupados', v_otros + v_personas, 'cupo', v_cupo);
end;
$$;

revoke all on function public.buscar_egresado(text) from public;
revoke all on function public.estado_evento() from public;
revoke all on function public.camara_abierta() from public;
revoke all on function public.confirmar_asistencia(text, boolean, jsonb, boolean) from public;
grant execute on function public.buscar_egresado(text) to anon, authenticated;
grant execute on function public.estado_evento() to anon, authenticated;
grant execute on function public.camara_abierta() to anon, authenticated;
grant execute on function public.confirmar_asistencia(text, boolean, jsonb, boolean) to anon, authenticated;

-- ---------- Almacenamiento de las fotos ----------
-- Público para mostrar el álbum; los nombres son aleatorios y la lista de fotos
-- solo se puede leer después del revelado. Máximo 5 MB por archivo, solo JPG,
-- y solo mientras la cámara está abierta.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('fotos', 'fotos', true, 5242880, array['image/jpeg'])
on conflict (id) do update
  set public = excluded.public,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "fotos: subir" on storage.objects;
create policy "fotos: subir" on storage.objects for insert to anon, authenticated
  with check (bucket_id = 'fotos' and name ~ '^[0-9a-f-]{36}(_m)?\.jpg$' and public.camara_abierta());
