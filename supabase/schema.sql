-- =====================================================================
-- Clausura de Posgrados SECIM 2027 · base de datos en Supabase
-- Cómo usarlo: Supabase > SQL Editor > New query > pega todo > Run.
-- Se puede volver a ejecutar sin perder datos.
--
-- La página solo usa la clave pública (anon / publishable). Con ella:
--   · NO puede leer la lista de egresados ni las confirmaciones.
--   · Solo busca un egresado a la vez, por su matrícula completa y su primer apellido, y lo registra por medio de funciones.
--   · Cada matrícula se registra una sola vez. Los cambios los hace SECIM desde el panel.
--   · Lealit pide los pases con un secreto aparte; sin él, la clave pública no los entrega.
--   · Sube fotos solo en el horario de la cámara y hasta un tope;
--     las ve cuando se revela el álbum.
-- Ustedes ven y exportan todo desde el panel de Supabase (Table Editor).
-- =====================================================================

create extension if not exists unaccent with schema extensions;

-- ---------- Ajustes del evento (una sola fila) ----------
create table if not exists public.ajustes (
  id          int primary key default 1 check (id = 1),
  cupo        int not null default 400,           -- lugares en el recinto
  revelar_en  timestamptz not null default '2027-05-16 13:00:00-06'  -- cuándo se abre el álbum
);
-- Horario y tope de la cámara: fuera de este horario o con el tope lleno no se aceptan fotos
alter table public.ajustes add column if not exists fotos_desde timestamptz not null default '2027-05-16 08:00:00-06';
alter table public.ajustes add column if not exists fotos_hasta timestamptz not null default '2027-05-16 14:00:00-06';
alter table public.ajustes add column if not exists fotos_max   int         not null default 3000;
-- Último día para registrarse (vacío = sin límite). Ejemplo: update public.ajustes set confirmar_hasta = '2027-04-30';
alter table public.ajustes add column if not exists confirmar_hasta date;
insert into public.ajustes (id) values (1) on conflict (id) do nothing;

-- ---------- Egresados ----------
-- Carga la lista real en Table Editor > egresados > Insert > Import data from CSV
-- (columnas: matricula, nombre, programa, apellido; el nombre propio va primero, porque la página saluda con él).
-- apellido = primer apellido. Sin él, esa persona no puede buscarse ni registrarse.
-- La lista tiene datos personales: nunca va en este archivo ni en el repositorio.
create table if not exists public.egresados (
  matricula  text primary key,
  nombre     text not null,
  programa   text not null
);
-- Segundo dato para buscarse y registrarse: el primer apellido
alter table public.egresados add column if not exists apellido text;
-- Se quitó el código de invitación de una versión anterior
alter table public.egresados drop column if exists codigo;
drop function if exists public.nuevo_codigo();

-- ---------- Confirmaciones (una por egresado) ----------
-- Para corregir a alguien: Table Editor > confirmaciones > edita su fila.
-- Para que pueda registrarse otra vez desde la página: borra su fila.
create table if not exists public.confirmaciones (
  matricula        text primary key references public.egresados (matricula) on delete cascade,
  lugar_accesible  boolean not null default false,
  acompanantes     jsonb not null default '[]'::jsonb,   -- [{ "nombre": "...", "lugar_accesible": true }]
  personas         int generated always as (1 + jsonb_array_length(acompanantes)) stored,
  confirmado_en    timestamptz not null default now()
);
-- Cuándo aceptó el egresado el uso del dato de lugar accesible y de los nombres de sus acompañantes
alter table public.confirmaciones add column if not exists consentimiento_en timestamptz;
-- Clave del pase: va en el QR y en el enlace de Lealit. Es al azar, no dice de quién es y no se repite.
-- Si borras la fila para que alguien se registre otra vez, su pase anterior deja de servir.
alter table public.confirmaciones add column if not exists pase text not null default replace(gen_random_uuid()::text, '-', '');
create unique index if not exists confirmaciones_pase on public.confirmaciones (pase);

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

-- Versiones anteriores (con código de invitación, sin consentimiento o sin apellido)
drop function if exists public.buscar_egresado(text, text);
drop function if exists public.confirmar_asistencia(text, text, boolean, jsonb, boolean);
drop function if exists public.confirmar_asistencia(text, boolean, jsonb);
drop function if exists public.confirmar_asistencia(text, boolean, jsonb, boolean);
drop function if exists public.buscar_egresado(text);

-- Compara matrículas sin guiones, espacios ni mayúsculas
create or replace function public.matricula_limpia(m text)
returns text language sql immutable set search_path = public as $$
  select upper(regexp_replace(coalesce(m, ''), '[^A-Za-z0-9]', '', 'g'));
$$;

-- El apellido escrito es el suyo: sin acentos ni mayúsculas, y también si escribe los dos apellidos
create or replace function public.apellido_llano(a text)
returns text language sql stable set search_path = public, extensions as $$
  select trim(regexp_replace(lower(unaccent(coalesce(a, ''))), '[^a-z]+', ' ', 'g'));
$$;
create or replace function public.es_su_apellido(suyo text, escrito text)
returns boolean language sql stable set search_path = public as $$
  select public.apellido_llano(suyo) <> ''
     and starts_with(public.apellido_llano(escrito) || ' ', public.apellido_llano(suyo) || ' ');
$$;

-- Busca un egresado por su matrícula completa y su primer apellido. No dice cuál de los dos está mal. personas = lugares que ya registró (0 = todavía no se registra).
-- No devuelve los nombres de los acompañantes: quien consulta solo sabe la matrícula y el apellido.
create function public.buscar_egresado(q text, p_apellido text)
returns table (matricula text, nombre text, programa text, personas int)
language sql stable security definer set search_path = public as $$
  select e.matricula, e.nombre, e.programa, coalesce(c.personas, 0)
    from public.egresados e left join public.confirmaciones c using (matricula)
   where char_length(public.matricula_limpia(q)) >= 4
     and public.matricula_limpia(e.matricula) = public.matricula_limpia(q)
     and public.es_su_apellido(e.apellido, p_apellido)
   limit 1;
$$;

-- Cupo, lugares ocupados, fotos tomadas, hora de revelado y horario de la cámara
create or replace function public.estado_evento()
returns json
language sql stable security definer set search_path = public as $$
  select json_build_object(
    'cupo',           a.cupo,
    'confirmar_hasta', a.confirmar_hasta,
    'ocupados',       coalesce((select sum(personas) from public.confirmaciones), 0),
    'fotos',          (select count(*) from public.fotos where aprobada),
    'revelar_en',     a.revelar_en,
    'fotos_desde',    a.fotos_desde,
    'fotos_hasta',    a.fotos_hasta,
    'camara_abierta', public.camara_abierta())
  from public.ajustes a where a.id = 1;
$$;

-- Registra a un egresado una sola vez. Si hay acompañantes o lugar accesible, pide su consentimiento.
create or replace function public.confirmar_asistencia(
  p_matricula text, p_apellido text, p_lugar_accesible boolean, p_acompanantes jsonb, p_consentimiento boolean default false)
returns json
language plpgsql security definer set search_path = public as $$
declare
  v_mat      text;
  v_personas int;
  v_otros    int;
  v_cupo     int;
  v_hasta    date;
  v_limpios  jsonb;
  v_pase     text;
begin
  -- Bloquea la fila de ajustes: dos registros al mismo tiempo no pueden pasarse del cupo
  select cupo, confirmar_hasta into v_cupo, v_hasta from public.ajustes where id = 1 for update;
  if (now() at time zone 'America/Mexico_City')::date > v_hasta then raise exception 'registro_cerrado'; end if;

  select e.matricula into v_mat from public.egresados e
   where public.matricula_limpia(e.matricula) = public.matricula_limpia(p_matricula)
     and public.es_su_apellido(e.apellido, p_apellido);
  if v_mat is null then raise exception 'matricula_no_encontrada'; end if;
  if exists (select 1 from public.confirmaciones where matricula = v_mat) then raise exception 'ya_registrado'; end if;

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
  select coalesce(sum(personas), 0) into v_otros from public.confirmaciones;
  if v_otros + v_personas > v_cupo then raise exception 'sin_cupo'; end if;

  insert into public.confirmaciones (matricula, lugar_accesible, acompanantes, confirmado_en, consentimiento_en)
  values (v_mat, coalesce(p_lugar_accesible, false), v_limpios, now(),
          case when coalesce(p_consentimiento, false) then now() end)
  returning pase into v_pase;

  -- La clave del pase solo se entrega aquí, a quien hizo el registro
  return json_build_object('personas', v_personas, 'ocupados', v_otros + v_personas, 'cupo', v_cupo, 'pase', v_pase);
end;
$$;

revoke all on function public.matricula_limpia(text) from public;
revoke all on function public.apellido_llano(text) from public, anon, authenticated;
revoke all on function public.es_su_apellido(text, text) from public, anon, authenticated;
revoke all on function public.buscar_egresado(text, text) from public;
revoke all on function public.estado_evento() from public;
revoke all on function public.camara_abierta() from public;
revoke all on function public.confirmar_asistencia(text, text, boolean, jsonb, boolean) from public;
grant execute on function public.buscar_egresado(text, text) to anon, authenticated;
grant execute on function public.estado_evento() to anon, authenticated;
grant execute on function public.camara_abierta() to anon, authenticated;
grant execute on function public.confirmar_asistencia(text, text, boolean, jsonb, boolean) to anon, authenticated;

-- ---------- Conexión con Lealit (pase en el celular y escaneo en la entrada) ----------
-- Lealit pide los datos con un secreto que solo conoce su servidor. Aquí se guarda únicamente su huella.
-- Para conectarlo (una sola vez): SQL Editor > ejecuta  select public.crear_secreto_lealit();
-- Copia el resultado y pégalo en Lealit > Negocios > SECIM > Registro en otra página. No lo pongas en la página.
-- Si lo ejecutas otra vez se crea uno nuevo y el anterior deja de servir.
-- Para cortar la conexión: delete from public.conexion_lealit;
create table if not exists public.conexion_lealit (
  id         int primary key default 1 check (id = 1),
  huella     text not null,
  creado_en  timestamptz not null default now()
);
alter table public.conexion_lealit enable row level security;
revoke all on public.conexion_lealit from anon, authenticated;

create or replace function public.crear_secreto_lealit()
returns text language plpgsql set search_path = public as $$
declare
  v_secreto text := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');
begin
  insert into public.conexion_lealit (id, huella) values (1, encode(sha256(convert_to(v_secreto, 'UTF8')), 'hex'))
  on conflict (id) do update set huella = excluded.huella, creado_en = now();
  return v_secreto;
end;
$$;

create or replace function public.revisar_secreto_lealit(p_secreto text)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if not exists (select 1 from public.conexion_lealit
                  where huella = encode(sha256(convert_to(coalesce(p_secreto, ''), 'UTF8')), 'hex')) then
    raise exception 'secreto_incorrecto' using errcode = '28000';
  end if;
end;
$$;

-- Lo único que recibe Lealit: nombres, quién es egresado y quién acompaña, y si prefieren un lugar accesible.
-- No recibe la matrícula ni el posgrado (así lo dice el aviso de privacidad).
create or replace function public.pase_validar(p_secreto text, p_pase text)
returns json
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.revisar_secreto_lealit(p_secreto);
  return (select json_build_object('pase', c.pase, 'nombre', e.nombre, 'lugar_accesible', c.lugar_accesible, 'acompanantes', c.acompanantes)
            from public.confirmaciones c join public.egresados e using (matricula)
           where c.pase = p_pase);
end;
$$;

-- La lista completa, para tenerla en la entrada y que los cambios que haga SECIM lleguen solos a los pases
create or replace function public.pases_lista(p_secreto text)
returns json
language plpgsql stable security definer set search_path = public as $$
begin
  perform public.revisar_secreto_lealit(p_secreto);
  return (select coalesce(json_agg(json_build_object('pase', c.pase, 'nombre', e.nombre, 'lugar_accesible', c.lugar_accesible,
                                                     'acompanantes', c.acompanantes) order by c.confirmado_en), '[]'::json)
            from public.confirmaciones c join public.egresados e using (matricula));
end;
$$;

revoke all on function public.crear_secreto_lealit() from public, anon, authenticated;
revoke all on function public.revisar_secreto_lealit(text) from public, anon, authenticated;
revoke all on function public.pase_validar(text, text) from public;
revoke all on function public.pases_lista(text) from public;
grant execute on function public.pase_validar(text, text) to anon, authenticated;
grant execute on function public.pases_lista(text) to anon, authenticated;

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
