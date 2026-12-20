-- Visitors screen: who a known visitor is and how we know (docs/m1-website-intelligence.md 8.4).
-- Adds to each visit the person's name and title from their contact, the contact's id, what tied the visit to them
-- (match_source: form, booking, identify, email_link and the rest of identity_evidence.source), and whether that
-- happened during this visit (matched_here). Read only: stitching and its rules don't change.

create or replace function public.visitors_live(p_ws uuid, p_hours int default 24, p_limit int default 100) returns jsonb
language plpgsql stable security definer set search_path = public as $$
begin
  if not is_member(p_ws) then
    raise exception 'Workspace not found';
  end if;
  return coalesce((
    select jsonb_agg(to_jsonb(v) order by v.started_at desc) from (
      select s.id, s.device_id, s.started_at, s.ended_at, s.country, s.city, s.ref_class, s.source, s.referrer_host, s.device_type, s.policy,
             s.account_id, a.name as account_name, a.domain as account_domain, s.account_source,
             s.person_id, p.primary_email as person_email, s.person_level, s.pageviews, s.engaged_s,
             coalesce((select array_agg(x.path order by x.server_at) from (select e.path, e.server_at from events e where e.session_id = s.id and e.kind = 'view' order by e.server_at limit 12) x), '{}') as pages,
             coalesce((select array_agg(x.server_at order by x.server_at) from (select e.server_at from events e where e.session_id = s.id and e.kind = 'view' order by e.server_at limit 12) x), '{}') as page_times,
             c.id as contact_id,
             coalesce(nullif(trim(concat_ws(' ', c.first_name, c.last_name)), ''), p.display_name) as person_name,
             c.title as person_title,
             m.source as match_source,
             coalesce(m.here, false) as matched_here
      from sessions s
      left join accounts a on a.id = s.account_id
      left join persons p on p.id = s.person_id
      left join lateral (
        select x.id, x.first_name, x.last_name, x.title from contacts x
        where s.person_id is not null and x.workspace_id = s.workspace_id and x.person_id = s.person_id and x.deleted_at is null and x.merged_into is null
        order by x.updated_at desc limit 1
      ) c on true
      -- What tied this visit to the person: evidence heard in this visit first, else the device's link to them.
      left join lateral (
        select y.source, y.here from (
          (select e.source, true as here, 0 as rank, e.server_at as at from identity_evidence e
           where s.person_id is not null and e.workspace_id = s.workspace_id and e.session_id = s.id
             and e.revoked_at is null and e.ignored is null and e.stitched_at is not null
           order by e.server_at desc limit 1)
          union all
          (select e.source, false, 1, l.from_at from device_links l
           join identity_evidence e on e.workspace_id = l.workspace_id and e.id = l.evidence_id
           where s.person_id is not null and s.device_id is not null and l.workspace_id = s.workspace_id
             and l.device_id = s.device_id and l.person_id = s.person_id and e.revoked_at is null
           order by l.from_at desc limit 1)
        ) y order by y.rank, y.at desc limit 1
      ) m on true
      where s.workspace_id = p_ws and s.started_at > now() - make_interval(hours => least(greatest(p_hours, 1), 720)) and not s.is_bot and not s.internal
      order by s.started_at desc
      limit least(greatest(p_limit, 1), 500)
    ) v
  ), '[]'::jsonb);
end;
$$;
revoke execute on function public.visitors_live(uuid, int, int) from public, anon;
grant execute on function public.visitors_live(uuid, int, int) to authenticated;
