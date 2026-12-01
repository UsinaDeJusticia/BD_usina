-- Exportación para el backup nocturno (supabase/functions/backup-drive).
--
-- Devuelve todas las tablas de la app en UNA sola consulta: una sola foto
-- consistente de la base (si alguien guarda un caso mientras corre el backup,
-- no puede quedar un caso sin su víctima). Antes se leía tabla por tabla y
-- cada lectura veía un momento distinto.
--
-- Sólo la puede ejecutar service_role (la edge function). Aditiva: no toca
-- datos ni otras funciones.

create or replace function public.backup_export()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'allowed_users',             (select coalesce(jsonb_agg(t order by t.email), '[]'::jsonb) from public.allowed_users t),
    'victimas',                  (select coalesce(jsonb_agg(t order by t.id), '[]'::jsonb) from public.victimas t),
    'hechos',                    (select coalesce(jsonb_agg(t order by t.id), '[]'::jsonb) from public.hechos t),
    'casos',                     (select coalesce(jsonb_agg(t order by t.id), '[]'::jsonb) from public.casos t),
    'imputados',                 (select coalesce(jsonb_agg(t order by t.id), '[]'::jsonb) from public.imputados t),
    'instancias_judiciales',     (select coalesce(jsonb_agg(t order by t.id), '[]'::jsonb) from public.instancias_judiciales t),
    'fechas_juicio',             (select coalesce(jsonb_agg(t order by t.id), '[]'::jsonb) from public.fechas_juicio t),
    'seguimiento',               (select coalesce(jsonb_agg(t order by t.id), '[]'::jsonb) from public.seguimiento t),
    'recursos',                  (select coalesce(jsonb_agg(t order by t.id), '[]'::jsonb) from public.recursos t),
    'notificacion_preferencias', (select coalesce(jsonb_agg(t order by t.user_email), '[]'::jsonb) from public.notificacion_preferencias t)
  );
$$;

comment on function public.backup_export() is
  'Backup nocturno: todas las tablas de la app en una sola foto consistente. Sólo service_role.';

revoke all on function public.backup_export() from public, anon, authenticated;
grant execute on function public.backup_export() to service_role;
