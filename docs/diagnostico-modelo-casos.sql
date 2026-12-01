-- Diagnóstico del modelo de casos. SÓLO LECTURA. Devuelve conteos, sin datos de personas.
select 'A1 víctimas sin ningún caso' chequeo, count(*)::text valor from victimas v where not exists (select 1 from casos c where c.victima_id = v.id)
union all select 'A2 víctimas con más de un caso', count(*)::text from (select victima_id from casos group by victima_id having count(*) > 1) x
union all select 'A3 casos sin hecho', count(*)::text from casos where hecho_id is null
union all select 'A4 casos cuya víctima no existe', count(*)::text from casos c where not exists (select 1 from victimas v where v.id = c.victima_id)
union all select 'A5 casos cuyo hecho no existe', count(*)::text from casos c where c.hecho_id is not null and not exists (select 1 from hechos h where h.id = c.hecho_id)
union all select 'A6 hechos sin ningún caso', count(*)::text from hechos h where not exists (select 1 from casos c where c.hecho_id = h.id)
union all select 'A7 hechos con más de una víctima', count(*)::text from (select hecho_id from casos where hecho_id is not null group by hecho_id having count(*) > 1) x
union all select 'A8 hechos cuya "víctima principal" no tiene caso en ese hecho', count(*)::text from hechos h where h.victima_id is not null and not exists (select 1 from casos c where c.hecho_id = h.id and c.victima_id = h.victima_id)
union all select 'A9 pares víctima+hecho repetidos en casos', count(*)::text from (select victima_id, hecho_id from casos group by 1,2 having count(*) > 1) x
-- Estado del caso: hay tres columnas
union all select 'B1 valores de casos.estado', coalesce(string_agg(distinct coalesce(estado,'(vacío)'), ' | '), '') from casos
union all select 'B2 valores de casos.estado_general', coalesce(string_agg(distinct coalesce(estado_general,'(vacío)'), ' | '), '') from casos
union all select 'B3 valores de hechos.estado_caso', coalesce(string_agg(distinct coalesce(estado_caso,'(vacío)'), ' | '), '') from hechos
union all select 'B4 casos donde estado ≠ estado_caso de su hecho', count(*)::text from casos c join hechos h on h.id = c.hecho_id where coalesce(c.estado,'') <> coalesce(h.estado_caso,'')
union all select 'B5 hechos con víctimas en estados distintos', count(*)::text from (select hecho_id from casos where hecho_id is not null group by hecho_id having count(distinct coalesce(estado,'')) > 1) x
-- Fechas duplicadas entre víctima y hecho
union all select 'C1 fecha_hecho: víctima y hecho distintas (ambas cargadas)', count(*)::text from casos c join victimas v on v.id = c.victima_id join hechos h on h.id = c.hecho_id where v.fecha_hecho is not null and h.fecha_hecho is not null and v.fecha_hecho <> h.fecha_hecho
union all select 'C2 fecha_hecho: sólo en la víctima', count(*)::text from casos c join victimas v on v.id = c.victima_id join hechos h on h.id = c.hecho_id where v.fecha_hecho is not null and h.fecha_hecho is null
union all select 'C3 fecha_hecho: sólo en el hecho', count(*)::text from casos c join victimas v on v.id = c.victima_id join hechos h on h.id = c.hecho_id where v.fecha_hecho is null and h.fecha_hecho is not null
union all select 'C4 fecha_fallecimiento: víctima y hecho distintas', count(*)::text from casos c join victimas v on v.id = c.victima_id join hechos h on h.id = c.hecho_id where v.fecha_fallecimiento is not null and h.fecha_fallecimiento is not null and v.fecha_fallecimiento <> h.fecha_fallecimiento
union all select 'C5 fecha_fallecimiento: sólo en el hecho', count(*)::text from casos c join victimas v on v.id = c.victima_id join hechos h on h.id = c.hecho_id where v.fecha_fallecimiento is null and h.fecha_fallecimiento is not null
union all select 'C6 fecha_fallecimiento: sólo en la víctima', count(*)::text from casos c join victimas v on v.id = c.victima_id join hechos h on h.id = c.hecho_id where v.fecha_fallecimiento is not null and h.fecha_fallecimiento is null
-- Seguimiento y recursos
union all select 'D1 hechos sin seguimiento', count(*)::text from hechos h where not exists (select 1 from seguimiento s where s.hecho_id = h.id)
union all select 'D2 hechos con más de un seguimiento', count(*)::text from (select hecho_id from seguimiento group by hecho_id having count(*) > 1) x
union all select 'D3 seguimientos sin hecho (o hecho inexistente)', count(*)::text from seguimiento s where s.hecho_id is null or not exists (select 1 from hechos h where h.id = s.hecho_id)
union all select 'D4 recursos sin hecho', count(*)::text from recursos where hecho_id is null
union all select 'D5 recursos de víctima que no pertenece al hecho', count(*)::text from recursos r where r.victima_id is not null and not exists (select 1 from casos c where c.hecho_id = r.hecho_id and c.victima_id = r.victima_id)
union all select 'D6 recursos de imputado de otro hecho', count(*)::text from recursos r join imputados i on i.id = r.imputado_id where i.hecho_id is distinct from r.hecho_id
union all select 'D7 imputados sin hecho (o hecho inexistente)', count(*)::text from imputados i where i.hecho_id is null or not exists (select 1 from hechos h where h.id = i.hecho_id)
-- Restricciones que ya existen
union all select 'E1 claves foráneas en public', string_agg(conrelid::regclass || '.' || conname || ' (' || case confdeltype when 'c' then 'cascade' when 'n' then 'set null' when 'r' then 'restrict' else 'no action' end || ')', ' | ' order by conrelid::regclass::text) from pg_constraint where contype = 'f' and connamespace = 'public'::regnamespace
union all select 'E2 restricciones UNIQUE en casos/seguimiento', coalesce(string_agg(conrelid::regclass || '.' || conname, ' | '), '(ninguna)') from pg_constraint where contype = 'u' and conrelid in ('public.casos'::regclass, 'public.seguimiento'::regclass);
