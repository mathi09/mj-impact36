-- Scores and business values from a file. One function checks a file and saves
-- it, so the preview and the result cannot follow different rules. The answers
-- in a file are not kept anywhere until they are saved.

-- Which file brought in answers, when and by whom. It holds no answers.
create table public.answer_imports (
  id               uuid primary key default gen_random_uuid(),
  organisation_id  uuid not null,
  programme_id     uuid not null,
  wave_id          uuid not null,
  file_name        text not null check (char_length(file_name) between 1 and 200),
  file_hash        text not null check (file_hash ~ '^[0-9a-f]{64}$'),
  score_count      integer not null check (score_count >= 0),
  value_count      integer not null check (value_count >= 0),
  replaced_count   integer not null check (replaced_count >= 0),
  created_by       uuid not null references public.profiles (user_id),
  created_at       timestamptz not null default now(),
  unique (organisation_id, id),
  foreign key (organisation_id, programme_id, wave_id) references public.programme_waves (organisation_id, programme_id, id)
);
create index answer_imports_newest on public.answer_imports (programme_id, created_at desc);
comment on column public.answer_imports.replaced_count is 'How many of the saved answers replaced an earlier one.';

alter table public.answer_imports enable row level security;
revoke all on public.answer_imports from anon, authenticated;
grant select, insert, update, delete on public.answer_imports to service_role;
grant select on public.answer_imports to authenticated;
create policy answer_imports_read on public.answer_imports for select to authenticated
  using (programme_id in (select app.managed_programme_ids()));

create trigger answer_imports_permanent before update or delete on public.answer_imports
  for each row execute function app.block_change();
create trigger answer_imports_audit after insert on public.answer_imports
  for each row execute function app.audit('wave_id,score_count,value_count,replaced_count');

-- One answer of a file, compared with what is on record.
create type app.judged_answer as (
  row_number    integer,
  enrolment_id  uuid,
  indicator_id  uuid,     -- empty for a score
  given         jsonb,
  -- new, same, differs or draft. A row with an unknown or closed person or a repeated
  -- answer is left out as a whole, so its other answers are left_out.
  result        text,
  before        jsonb,
  first_row     integer
);

-- People are found by participant code only, and only inside the programme.
create function app.judge_answers(p_programme uuid, p_wave uuid, p_version uuid, p_rows jsonb) returns setof app.judged_answer
language sql stable security definer set search_path = '' as $$
  with given as (
    select (x ->> 'row')::integer as row_number, upper(btrim(x ->> 'code')) as code, x -> 'assessment' as assessment,
           case when jsonb_typeof(x -> 'values') = 'array' then x -> 'values' else '[]'::jsonb end as entries
    from jsonb_array_elements(p_rows) x
  ), people as (
    select g.*, e.id as enrolment_id, e.is_closed
    from given g
    left join lateral (
      -- Somebody who left and came back has two enrolments. The active one counts, otherwise the newest.
      select e.id, c.archived_at is not null or p.anonymised_at is not null as is_closed
      from public.participants p
      join public.enrolments e on e.participant_id = p.id and e.programme_id = p_programme and e.status <> 'void'
      join public.cohorts c on c.id = e.cohort_id
      where p.organisation_id = (select organisation_id from public.programmes where id = p_programme) and p.code = g.code
      order by (e.status = 'active') desc, e.enrolled_on desc, e.id
      limit 1
    ) e on true
  ), answers as (
    select row_number, enrolment_id, is_closed, null::uuid as indicator_id, assessment as given
    from people where jsonb_typeof(assessment) = 'object'
    union all
    select p.row_number, p.enrolment_id, p.is_closed, (v ->> 'indicator_id')::uuid, v
    from people p cross join lateral jsonb_array_elements(p.entries) v
  ), numbered as (
    select a.*, min(a.row_number) over (partition by a.enrolment_id, a.indicator_id) as first_row from answers a
  ), compared as (
    select n.*, found.before, found.is_same, found.is_draft
    from numbered n
    left join lateral (
      select jsonb_build_object('state', a.state, 'score', a.total_score, 'assessed_on', a.assessed_on) as before,
             a.status = 'draft' as is_draft,
             a.status = 'finalised' and a.state::text = n.given ->> 'state' and a.assessed_on = (n.given ->> 'assessed_on')::date
             and case
               when a.state <> 'recorded' then true
               when v.scoring = 'direct' then a.total_score = (n.given ->> 'score')::numeric(8, 3)
               else not exists (
                 -- The same questions are answered in the same way.
                 select 1
                 from public.instrument_items i
                 left join public.assessment_items was on was.assessment_id = a.id and was.item_id = i.id
                 left join lateral (
                   select j ->> 'state' as state, nullif(j ->> 'value', '')::numeric(8, 3) as value
                   from jsonb_array_elements(coalesce(n.given -> 'items', '[]'::jsonb)) j where (j ->> 'item_id')::uuid = i.id
                 ) now_given on true
                 where i.instrument_version_id = p_version
                   and (was.value is distinct from now_given.value
                     or (was.state = 'declined') is distinct from (now_given.value is null and coalesce(now_given.state, '') = 'declined'))
               )
             end as is_same
      from public.assessments a join public.instrument_versions v on v.id = a.instrument_version_id
      where n.indicator_id is null and a.enrolment_id = n.enrolment_id and a.wave_id = p_wave and a.instrument_version_id = p_version
        and a.status in ('finalised', 'draft')
      union all
      select jsonb_build_object('state', r.state, 'value', r.value, 'codes', r.codes, 'unit', r.unit, 'reference_month', r.reference_month,
               'source', r.source, 'evidence_note', r.evidence_note, 'asked_on', r.asked_on),
             false,
             (r.state::text, r.value, r.codes, r.reference_month, r.source::text, r.evidence_note, r.asked_on) is not distinct from (
               n.given ->> 'state', nullif(n.given ->> 'value', '')::numeric(14, 2),
               case when jsonb_typeof(n.given -> 'codes') = 'array' then array(select jsonb_array_elements_text(n.given -> 'codes') order by 1) end,
               nullif(n.given ->> 'reference_month', '')::date, nullif(n.given ->> 'source', ''), nullif(btrim(n.given ->> 'evidence_note'), ''),
               nullif(n.given ->> 'asked_on', '')::date)
      from public.outcome_records r
      where r.enrolment_id = n.enrolment_id and r.wave_id = p_wave and r.indicator_id = n.indicator_id and r.is_current
    ) found on true
  ), judged as (
    select c.*,
           case
             when c.enrolment_id is null then 'unknown'
             when c.is_closed then 'closed'
             when c.first_row < c.row_number then 'repeated'
             when c.before is null then 'new'
             when c.is_draft then 'draft'
             when c.is_same then 'same'
             else 'differs'
           end as result
    from compared c
  )
  select row_number, enrolment_id, indicator_id, given,
         case
           when result in ('unknown', 'closed', 'repeated') then result
           when bool_or(result in ('unknown', 'closed', 'repeated')) over (partition by row_number) then 'left_out'
           else result
         end,
         case when result in ('differs', 'draft') then before end,
         case when result = 'repeated' then first_row end
  from judged
$$;

-- Without p_check nothing is saved. The answer holds a check value. When it
-- comes back with the same file and nothing has changed since, the new answers
-- are saved, all of them or none. Answers that differ from the record are only
-- replaced when a reason is given, and the earlier ones are kept.
create function public.import_answers(
  p_programme uuid, p_wave uuid, p_rows jsonb, p_file_name text, p_file_hash text,
  p_version uuid default null, p_check text default null, p_reason text default null
) returns jsonb
language plpgsql security definer set search_path = '' set statement_timeout = '60s' as $$
declare
  p           public.programmes;
  r           record;
  v_judged    app.judged_answer[];
  v_check     text;
  v_reason    text := nullif(btrim(p_reason), '');
  v_scores    integer := 0;
  v_values    integer := 0;
  v_replaced  integer := 0;
begin
  perform app.require_managed_programme(p_programme);
  select * into p from public.programmes where id = p_programme;
  if p.archived_at is not null then perform app.fail('programme_archived'); end if;
  if not exists (select 1 from public.programme_waves where id = p_wave and programme_id = p.id and is_active) then
    perform app.fail('wave_not_in_programme');
  end if;
  if p_version is not null and not exists (
    select 1 from public.instrument_versions where id = p_version and organisation_id = p.organisation_id and status <> 'draft'
  ) then
    perform app.fail('instrument_not_found');
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) = 0 then perform app.fail('import_empty'); end if;
  if jsonb_array_length(p_rows) > 2000 then perform app.fail('import_too_large'); end if;

  if p_check is not null then
    -- Nobody can record an answer for these people until this import is finished.
    perform 1 from public.enrolments e join public.participants x on x.id = e.participant_id
     where e.programme_id = p.id and x.code in (select upper(btrim(g ->> 'code')) from jsonb_array_elements(p_rows) g)
     order by e.id for update of e;
  end if;
  select array_agg(j order by j.row_number, j.indicator_id nulls first) into v_judged from app.judge_answers(p.id, p_wave, p_version, p_rows) j;
  if v_judged is null then perform app.fail('import_empty'); end if;
  v_check := md5(concat_ws('|', p_wave, p_version, v_judged::text));

  if p_check is distinct from v_check then
    return (
      select jsonb_build_object(
        'check', v_check,
        'saved', false,
        'changed', p_check is not null,
        'new_scores', count(*) filter (where j.result = 'new' and j.indicator_id is null),
        'new_values', count(*) filter (where j.result = 'new' and j.indicator_id is not null),
        'same', count(*) filter (where j.result = 'same'),
        'differences', coalesce(jsonb_agg(jsonb_build_object('row', j.row_number, 'enrolment_id', j.enrolment_id, 'indicator_id', j.indicator_id,
          'is_draft', j.result = 'draft', 'before', j.before) order by j.row_number, j.indicator_id nulls first) filter (where j.result in ('differs', 'draft')), '[]'::jsonb),
        'rows', (
          select jsonb_agg(jsonb_build_object('row', x.row_number, 'enrolment_id', x.enrolment_id, 'problem', x.problem, 'first_row', x.first_row,
            'permitted', e.id is null or app.has_consent(e.participant_id, 'programme_monitoring'),
            -- Scores of two versions cannot be compared, so this is worth knowing before it is saved.
            'other_version', x.has_score and exists (
              select 1 from public.assessments b join public.programme_waves w on w.id = b.wave_id
              where b.enrolment_id = e.id and w.kind = 'baseline' and w.id <> p_wave and b.status = 'finalised' and b.state = 'recorded'
              having bool_and(b.instrument_version_id <> p_version))
          ) order by x.row_number)
          from (
            select k.row_number, (array_agg(k.enrolment_id))[1] as enrolment_id, min(k.first_row) as first_row, bool_or(k.indicator_id is null) as has_score,
                   min(k.result) filter (where k.result in ('unknown', 'closed', 'repeated')) as problem
            from unnest(v_judged) k group by k.row_number
          ) x left join public.enrolments e on e.id = x.enrolment_id
        ))
      from unnest(v_judged) j
    );
  end if;

  for r in
    select j.enrolment_id,
           (array_agg(j.given) filter (where j.indicator_id is null))[1] as score,
           jsonb_agg(j.given) filter (where j.indicator_id is not null) as entries,
           count(*) filter (where j.result <> 'new') as replaced
    from unnest(v_judged) j
    where j.result = 'new' or (v_reason is not null and j.result in ('differs', 'draft'))
    group by j.row_number, j.enrolment_id
    order by j.row_number
  loop
    if r.score is not null then
      perform public.save_assessment(r.enrolment_id, p_wave, p_version, (r.score ->> 'assessed_on')::date, (r.score ->> 'state')::public.value_state,
        (r.score ->> 'score')::numeric, coalesce(r.score -> 'items', '[]'::jsonb), true, v_reason);
      v_scores := v_scores + 1;
    end if;
    if r.entries is not null then
      v_values := v_values + public.save_outcomes(r.enrolment_id, p_wave, r.entries, v_reason);
    end if;
    v_replaced := v_replaced + r.replaced;
  end loop;

  if v_scores + v_values > 0 then
    insert into public.answer_imports (organisation_id, programme_id, wave_id, file_name, file_hash, score_count, value_count, replaced_count, created_by)
    values (p.organisation_id, p.id, p_wave, p_file_name, p_file_hash, v_scores, v_values, v_replaced, app.actor_id());
  end if;
  return jsonb_build_object('saved', true, 'scores', v_scores, 'values', v_values, 'replaced', v_replaced);
end
$$;

revoke execute on function app.judge_answers(uuid, uuid, uuid, jsonb), public.import_answers(uuid, uuid, jsonb, text, text, uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.import_answers(uuid, uuid, jsonb, text, text, uuid, text, text) to authenticated;

-- The same rule as before, asked about one enrolment. It used to list every
-- enrolment the person may see, once for each answer, which made large files slow.
create or replace function app.require_visible_enrolment(p_enrolment uuid) returns void
language plpgsql stable set search_path = '' as $$
begin
  if not exists (select 1 from public.enrolments e where e.id = p_enrolment and e.cohort_id in (select app.visible_cohort_ids())) then
    perform app.deny();
  end if;
end
$$;
