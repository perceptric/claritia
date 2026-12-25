-- 243: A trial's emails stop when the person pays (docs/b2b-workflows.md).
--   A workflow whose body says "stopOn": ["paid"] ends for a contact with a Stripe payment since it started. A checkout
--   with nothing to pay, as a free trial's is, doesn't count. Read where the runner already asks (238), so nothing new
--   is written and no run is touched. "booked" and "stopped" answer exactly as before.
-- Safe to run twice.

-- Why a run has to end now: 'booked', 'paid', 'stopped', or null.
create or replace function public.workflow_stopped(p_run uuid) returns text
language sql stable security definer set search_path = public as $$
  select case
    when r.tx or w.form_id is not null or r.contact_id is null then null
    when exists (select 1 from contact_events e where e.contact_id = r.contact_id and e.kind = 'lead.stopped' and e.at >= r.started_at) then 'stopped'
    when v.body->'stopOn' ? 'booked'
     and exists (select 1 from contact_events e where e.contact_id = r.contact_id and e.kind = 'lead.booked' and e.at >= r.started_at - interval '1 hour') then 'booked'
    when v.body->'stopOn' ? 'paid'
     and exists (select 1 from contact_events e where e.contact_id = r.contact_id and e.kind = 'product.used' and e.at >= r.started_at and e.data->>'name' = 'stripe.payment'
                 and case when jsonb_typeof(e.data->'total') = 'number' then (e.data->>'total')::numeric > 0 else false end) then 'paid'
  end
  from workflow_runs r join workflows w on w.id = r.workflow_id
  join workflow_versions v on v.workflow_id = r.workflow_id and v.version = r.version
  where r.id = p_run;
$$;

revoke execute on function public.workflow_stopped(uuid) from public, anon, authenticated;
grant execute on function public.workflow_stopped(uuid) to service_role;

notify pgrst, 'reload schema';
