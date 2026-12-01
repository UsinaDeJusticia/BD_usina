-- Corrección de datos del modelo de casos (etapa 1, aprobada el 01/12/2026).
-- Diagnóstico: docs/diagnostico-modelo-casos.sql. Decisiones: "sí a todo".
--
-- Reglas de esta migración:
--  - No borra nada. Antes de cambiar una fila guarda cómo estaba en
--    admin_backup.correcciones (se puede deshacer).
--  - Los cambios puntuales (ids fijos) sólo se aplican si el dato sigue igual
--    a lo que se vio en el diagnóstico: si alguien ya lo corrigió en la app,
--    no se pisa.
--  - En una base nueva (local, CI) los ids no existen y no hace nada.

create table if not exists admin_backup.correcciones (
  id bigint generated always as identity primary key,
  creado timestamptz not null default now(),
  tabla text not null,
  fila_id uuid not null,
  antes jsonb,          -- null = la fila no existía (se creó)
  motivo text not null
);
revoke all on admin_backup.correcciones from public, anon, authenticated;

-- 1. Víctimas sin caso: se les crea el caso que falta --------------------------
--    (casos que se cortaron a mitad del guardado; no aparecían en los listados)
with nuevos (victima_id, hecho_id, motivo) as (
  values
    ('2f08c8d0-5625-4e49-ad07-22233a3d6aba'::uuid, '863441f0-b7ad-46d5-ba3a-684ef2408b57'::uuid, 'víctima sin caso: se une a su hecho'),
    ('e6e3093a-869b-4cc7-9f21-df83c3d7b5fd'::uuid, '1c6cef93-79aa-43b2-90ac-d5b4035bb31b'::uuid, 'víctima sin caso: se une a su hecho'),
    -- sin hecho propio; su foto está en el hecho del caso caf1974a…
    ('4384aaa8-ed00-47de-b71c-3cbb2d440903'::uuid,
     (select hecho_id from public.casos where id = 'caf1974a-e178-4ce2-b0a1-f884b15f3ac4'),
     'víctima sin caso: se une al hecho donde está su foto')
),
validos as (
  select n.* from nuevos n
  where n.hecho_id is not null
    and exists (select 1 from public.victimas v where v.id = n.victima_id)
    and exists (select 1 from public.hechos h where h.id = n.hecho_id)
    and not exists (select 1 from public.casos c where c.victima_id = n.victima_id)
),
creados as (
  insert into public.casos (victima_id, hecho_id, estado, estado_general)
  select victima_id, hecho_id, 'En investigación', 'En investigación' from validos
  returning id, victima_id
)
insert into admin_backup.correcciones (tabla, fila_id, antes, motivo)
select 'casos', c.id, null, v.motivo from creados c join validos v using (victima_id);

-- 2. Estado "pendiente" (venía del valor por defecto de la columna) -------------
insert into admin_backup.correcciones (tabla, fila_id, antes, motivo)
select 'casos', id, to_jsonb(c), 'estado "pendiente" → "En investigación"'
from public.casos c where estado = 'pendiente';

update public.casos set estado = 'En investigación' where estado = 'pendiente';
alter table public.casos alter column estado set default 'En investigación';

-- 3. Fechas del hecho distintas: vale la de la víctima (la última editada) ----
with cambios (caso_id, esperada_hoy, correcta) as (
  values
    ('255ae6d9-53d0-46be-81d9-5b7bc08f3327'::uuid, date '2025-05-30', date '2025-01-30'),
    ('8332f00b-000e-46c3-a8e2-8ac51fcdcd56'::uuid, date '2025-05-30', date '2025-01-30'),
    ('b5549c93-da16-42fa-8031-beb606101331'::uuid, date '2022-08-05', date '2022-09-05'),
    ('b628f86c-56c8-45fc-86d6-8916d63f2b95'::uuid, date '2024-02-11', date '2024-12-01'),
    ('e03244c1-6716-43b1-bf66-a3d4f5626628'::uuid, date '2024-01-01', date '2024-06-03'),
    ('fc6ddcc0-2278-407e-945b-9dddd8a6ffab'::uuid, date '2024-01-01', date '2024-06-03')
),
objetivo as (
  select distinct h.id, x.correcta
  from cambios x
  join public.casos c on c.id = x.caso_id
  join public.hechos h on h.id = c.hecho_id
  where h.fecha_hecho = x.esperada_hoy
),
respaldo as (
  insert into admin_backup.correcciones (tabla, fila_id, antes, motivo)
  select 'hechos', h.id, to_jsonb(h), 'fecha del hecho: vale la de la víctima'
  from public.hechos h join objetivo o on o.id = h.id
  returning fila_id
)
update public.hechos h set fecha_hecho = o.correcta
from objetivo o where h.id = o.id;

-- Fallecimiento distinto (b5549c93…): vale la de la víctima; el hecho se alinea.
insert into admin_backup.correcciones (tabla, fila_id, antes, motivo)
select 'hechos', h.id, to_jsonb(h), 'fecha de fallecimiento: vale la de la víctima'
from public.hechos h join public.casos c on c.hecho_id = h.id
where c.id = 'b5549c93-da16-42fa-8031-beb606101331' and h.fecha_fallecimiento = date '2022-08-05';

update public.hechos h set fecha_fallecimiento = date '2022-09-05'
from public.casos c
where c.hecho_id = h.id and c.id = 'b5549c93-da16-42fa-8031-beb606101331'
  and h.fecha_fallecimiento = date '2022-08-05';

-- 4. Fechas cargadas en un solo lugar ------------------------------------------
-- 4a. Hecho sin fecha: la de sus víctimas, sólo si todas coinciden.
with unanime as (
  select c.hecho_id, min(v.fecha_hecho) as fecha
  from public.casos c join public.victimas v on v.id = c.victima_id
  where v.fecha_hecho is not null
  group by c.hecho_id
  having count(distinct v.fecha_hecho) = 1
),
objetivo as (
  select h.id, u.fecha from public.hechos h join unanime u on u.hecho_id = h.id
  where h.fecha_hecho is null
),
respaldo as (
  insert into admin_backup.correcciones (tabla, fila_id, antes, motivo)
  select 'hechos', h.id, to_jsonb(h), 'fecha del hecho: copiada de sus víctimas'
  from public.hechos h join objetivo o on o.id = h.id
  returning fila_id
)
update public.hechos h set fecha_hecho = o.fecha from objetivo o where h.id = o.id;

-- 4b. Víctima sin fecha de fallecimiento: la del hecho, sólo para la víctima
--     principal de ese hecho (de quien era ese dato).
with objetivo as (
  select v.id, h.fecha_fallecimiento as fecha
  from public.victimas v join public.hechos h on h.victima_id = v.id
  where v.fecha_fallecimiento is null and h.fecha_fallecimiento is not null
),
respaldo as (
  insert into admin_backup.correcciones (tabla, fila_id, antes, motivo)
  select 'victimas', v.id, to_jsonb(v), 'fecha de fallecimiento: copiada del hecho'
  from public.victimas v join objetivo o on o.id = v.id
  returning fila_id
)
update public.victimas v set fecha_fallecimiento = o.fecha from objetivo o where v.id = o.id;

-- 5. Documento sin hecho (084ab32a…): al hecho del caso de su víctima ----------
with objetivo as (
  select r.id, (select c.hecho_id from public.casos c where c.victima_id = r.victima_id and c.hecho_id is not null limit 1) as hecho_id
  from public.recursos r
  where r.id = '084ab32a-a195-4ff5-bd3e-74b7437cc60a' and r.hecho_id is null
),
respaldo as (
  insert into admin_backup.correcciones (tabla, fila_id, antes, motivo)
  select 'recursos', r.id, to_jsonb(r), 'documento sin hecho: al hecho de su víctima'
  from public.recursos r join objetivo o on o.id = r.id where o.hecho_id is not null
  returning fila_id
)
update public.recursos r set hecho_id = o.hecho_id
from objetivo o where r.id = o.id and o.hecho_id is not null;

-- 6. Borrar una víctima ya no borra el hecho (ni las demás víctimas) ----------
--    Antes: ON DELETE CASCADE desde la "víctima principal" del hecho.
alter table public.hechos drop constraint if exists hechos_victima_id_fkey;
alter table public.hechos
  add constraint hechos_victima_id_fkey foreign key (victima_id)
  references public.victimas (id) on delete set null;
