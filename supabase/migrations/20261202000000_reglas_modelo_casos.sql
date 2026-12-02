-- Reglas del modelo de casos (etapa 4). La base deja de aceptar:
--   - un caso sin víctima o sin hecho;
--   - una víctima en más de un caso;
--   - más de un seguimiento por hecho.
-- La verificación del 01/12/2026 dio 0 en las cuatro situaciones. Si igual
-- apareciera alguna, la migración se detiene SIN cambiar nada y dice cuáles
-- son: no borra ni fusiona datos.

do $$
declare
  detalle text;
begin
  select string_agg(id::text, ', ') into detalle
  from public.casos where victima_id is null or hecho_id is null;
  if detalle is not null then
    raise exception 'Hay casos sin víctima o sin hecho: %. No se aplicó nada.', detalle;
  end if;

  select string_agg(victima_id::text, ', ') into detalle
  from (select victima_id from public.casos group by 1 having count(*) > 1) x;
  if detalle is not null then
    raise exception 'Hay víctimas en más de un caso: %. No se aplicó nada.', detalle;
  end if;

  select string_agg(hecho_id::text, ', ') into detalle
  from (select hecho_id from public.seguimiento where hecho_id is not null group by 1 having count(*) > 1) x;
  if detalle is not null then
    raise exception 'Hay hechos con más de un seguimiento: %. No se aplicó nada.', detalle;
  end if;
end $$;

alter table public.casos alter column victima_id set not null;
alter table public.casos alter column hecho_id set not null;

-- Índices únicos y no "constraint unique" a propósito: con una constraint,
-- PostgREST pasa a tratar la relación como uno a uno y devuelve los
-- embebidos casos(...) desde victimas y seguimiento(...) desde hechos como
-- objeto en vez de lista, lo que rompería el código ya desplegado si la
-- migración llega antes que el nuevo deploy. El índice único hace cumplir
-- la regla igual y no cambia lo que devuelve la API.

-- Una víctima, un caso. (También cubre "la misma víctima dos veces en el mismo hecho".)
create unique index casos_victima_id_key on public.casos (victima_id);

-- Un seguimiento por hecho.
create unique index seguimiento_hecho_id_key on public.seguimiento (hecho_id);

-- Los índices únicos de arriba reemplazan a estos (mismas columnas).
drop index if exists public.idx_casos_victima_id;
drop index if exists public.idx_seguimiento_hecho_id;
