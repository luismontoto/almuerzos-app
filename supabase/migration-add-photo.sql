-- Añadir columna para la foto
alter table lunches add column photo_url text;

-- Actualizar la vista para incluir foto y menú
drop view if exists lunch_scores;
create view lunch_scores with (security_invoker = true) as
select l.id, l.title, l.held_on, l.host_id, l.menu, l.photo_url, p.display_name as host_name,
       round(avg(r.score), 2) as avg_score,
       count(distinct r.user_id) as voters
from lunches l
join profiles p on p.id = l.host_id
left join ratings r on r.lunch_id = l.id
group by l.id, p.display_name;

-- Crear bucket de storage para fotos de almuerzos
insert into storage.buckets (id, name, public) values ('lunch-photos', 'lunch-photos', true);

-- Política: cualquiera puede ver las fotos
create policy "ver fotos" on storage.objects for select
  with check (bucket_id = 'lunch-photos');

-- Política: solo el dueño del almuerzo puede subir/editar su foto
create policy "subir fotos propias" on storage.objects for insert
  with check (bucket_id = 'lunch-photos'
    and (storage.foldername(name))[1] = auth.uid()::text);

create policy "editar fotos propias" on storage.objects for update
  using (bucket_id = 'lunch-photos'
    and (storage.foldername(name))[1] = auth.uid()::text);

create policy "borrar fotos propias" on storage.objects for delete
  using (bucket_id = 'lunch-photos'
    and (storage.foldername(name))[1] = auth.uid()::text);
