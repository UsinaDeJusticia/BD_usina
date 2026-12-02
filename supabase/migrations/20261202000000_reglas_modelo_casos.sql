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

-- Una víctima, un caso. (También cubre "la misma víctima dos veces en el mismo hecho".)
alter table public.casos add constraint casos_victima_id_key unique (victima_id);

-- Un seguimiento por hecho.
alter table public.seguimiento add constraint seguimiento_hecho_id_key unique (hecho_id);

-- Los índices únicos de arriba reemplazan a estos (mismas columnas).
drop index if exists public.idx_casos_victima_id;
drop index if exists public.idx_seguimiento_hecho_id;
