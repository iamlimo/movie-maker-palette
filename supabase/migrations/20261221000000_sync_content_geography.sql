begin;

grant select on public.geographic_territories to anon, authenticated;
grant select on public.content_availability to anon, authenticated;
grant insert, update, delete on public.content_availability to authenticated;

create or replace function public.sync_content_geography(
  p_content_type text,
  p_content_id uuid,
  p_territory_codes text[]
)
returns void
language plpgsql
security definer
set search_path = pg_catalog, public, extensions
as $function$
declare
  v_codes text[];
  v_found_count integer;
  v_continents text[];
  v_regions text[];
  v_updated_count integer;
begin
  if auth.uid() is null or not (
    public.has_role(auth.uid(), 'admin'::public.app_role)
    or public.has_role(auth.uid(), 'super_admin'::public.app_role)
  ) then
    raise exception 'Administrator access required' using errcode = '42501';
  end if;

  if p_content_type is null or p_content_type not in ('movie', 'tv_show') then
    raise exception 'Unsupported content type: %', p_content_type using errcode = '22023';
  end if;

  select coalesce(
    array_agg(distinct upper(btrim(code)) order by upper(btrim(code))),
    array[]::text[]
  )
  into v_codes
  from unnest(coalesce(p_territory_codes, array[]::text[])) as input(code)
  where nullif(btrim(code), '') is not null;

  if cardinality(v_codes) = 0 then
    raise exception 'At least one territory is required' using errcode = '22023';
  end if;

  select
    count(distinct territory.code)::integer,
    coalesce(array_agg(distinct territory.continent_name order by territory.continent_name), array[]::text[]),
    coalesce(array_agg(distinct territory.region_name order by territory.region_name), array[]::text[])
  into v_found_count, v_continents, v_regions
  from public.geographic_territories as territory
  where territory.active = true
    and territory.code = any(v_codes);

  if v_found_count <> cardinality(v_codes) then
    raise exception 'One or more selected territories are unknown or inactive' using errcode = '22023';
  end if;

  if p_content_type = 'movie' then
    update public.movies
    set continents = v_continents,
        regions = v_regions,
        territories = v_codes
    where id = p_content_id;
  else
    update public.tv_shows
    set continents = v_continents,
        regions = v_regions,
        territories = v_codes
    where id = p_content_id;
  end if;

  get diagnostics v_updated_count = row_count;
  if v_updated_count = 0 then
    raise exception 'Content record not found' using errcode = 'P0002';
  end if;

  delete from public.content_availability
  where content_type = p_content_type
    and content_id = p_content_id;

  insert into public.content_availability (
    content_type,
    content_id,
    continent,
    region,
    territory_code,
    territory_name
  )
  select
    p_content_type,
    p_content_id,
    territory.continent_name,
    territory.region_name,
    territory.code,
    territory.name
  from public.geographic_territories as territory
  where territory.active = true
    and territory.code = any(v_codes);
end;
$function$;

revoke all on function public.sync_content_geography(text, uuid, text[]) from public, anon;
grant execute on function public.sync_content_geography(text, uuid, text[]) to authenticated;

commit;