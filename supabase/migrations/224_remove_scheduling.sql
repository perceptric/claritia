-- 224: Scheduling is gone. Claritia no longer books meetings, reads calendars, runs meeting workflows or routes a
-- lead to a calendar: the booking pages, meeting types, availability, calendar sign-ins and the meeting worker were
-- removed (docs/remove-scheduling.md). This stops the database from queuing their jobs and clears the ones waiting.
-- No table, row or function is dropped: meetings, meeting types, calendar accounts, meeting workflows and the rest
-- stay in the database unused, like the Newsletters and CRM tables. Safe to run more than once.

-- 1. The job kinds no worker runs now: the CRM ones from 140, and Scheduling's. meeting_webhook stays (it still
-- carries form fill and routing webhooks under its old name).
CREATE OR REPLACE FUNCTION public.job_kind_removed(p_kind text)
 RETURNS boolean
 LANGUAGE sql
 IMMUTABLE
AS $function$
  select p_kind in (
    'enrich_company', 'enrich_contact', 'enrich_backfill', 'qualify', 'score_refresh',
    'import_file', 'import_undo', 'source_pull', 'crm_push', 'crm_activity', 'segment_refresh',
    'calendar_refresh', 'calendar_watch', 'calendar_reconnect', 'meeting_sync', 'meeting_notify', 'meeting_remind',
    'meeting_after', 'meeting_book_later', 'meeting_team_run', 'form_not_booked', 'routing_abandon'
  )
$function$;

-- 2. The scheduled calls that queued them: calendar refreshes and watches every minute, and the meetings sweep
-- (held meetings, the meeting email ledger) every 5 minutes. Both functions stay and do nothing, so a stray call
-- (or a database without pg_cron) queues nothing.
do $$
begin
  if to_regclass('cron.job') is not null then
    perform cron.unschedule(jobid) from cron.job where jobname in ('claritia-calendars', 'claritia-meetings');
  end if;
end $$;

CREATE OR REPLACE FUNCTION public.calendars_due()
 RETURNS integer
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select 0;
$function$;

CREATE OR REPLACE FUNCTION public.meetings_tick()
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
  select;
$function$;

-- 3. The jobs of those kinds already waiting.
delete from public.jobs where status in ('queued', 'running') and public.job_kind_removed(kind);

revoke execute on function public.job_kind_removed(text) from public, anon, authenticated;
revoke execute on function public.calendars_due() from public, anon, authenticated;
revoke execute on function public.meetings_tick() from public, anon, authenticated;
