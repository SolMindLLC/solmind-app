-- Message times (item 2 of the fixes from Paul's test of 2026-12-02; his four answers of
-- 2026-12-14 19:43:08 CST). The database part.
--
-- Every ordinary reply's context carries one more section, timeContext: the time each supplied
-- message was sent, the time of the immediate message, a yes or no for "back after at least
-- thirty minutes", and for each open "not now" stop whether its latest set-down was on an
-- earlier day for the Explorer (true, false, or null for unknown). SolMind's server works out
-- both judgements; this migration lets the database rebuild the same section and refuse a Send
-- whose section differs. No time zone, offset or local time is in the section.
--
--   1. ai.solmind_time_set_down_local_date_v1 (new): the Explorer's local date of the latest
--      open set-down of a "not now" stop's topic.
--   2. ai.solmind_memory_evidence_v1 (restated): each stop gains setDownLocalDate. The evidence
--      stays on the server.
--   3. ai.solmind_memory_context_v1 (restated): removes that key, so the memory section stays
--      exactly version 1.
--   4. ai.solmind_time_context_v1 (new): builds the time section.
--   5. ai.solmind_inspect_explorer_context_v3 and its wrapper
--      ai.solmind_record_explorer_context_exclusion_v3 (dropped and created with one more
--      argument, the offset reported with the Send): the time section is required in an ordinary
--      reply's context and forbidden in a classification-only one, under two new contract
--      versions; the two older ordinary-reply versions are refused. The same function now admits
--      27,000 characters of role text instead of 25,000 (Paul's approval of 2026-12-14 23:13:09
--      CST); the application holds the same figure.
--   6. methodology.serialized_methodology_valid (restated): the same key sets and versions.
--   7. public.solmind_prepare_explorer_conversation_turn_v3 (restated, same 40 arguments): passes
--      the offset to the wrapper.
--
-- One small partial index is added (the "not now" rows of a Compass topic). No table, column,
-- policy or grant to an API role is added. Each restated function is
-- its latest definition with only the lines named above changed. A Send that was already
-- prepared is replayed without a new inspection, so nothing in flight breaks. Apply this
-- migration and change the application code together, with the application stopped: neither
-- order works alone. The older application refuses the new memory evidence (it does not know
-- setDownLocalDate), the newer application refuses the older evidence (it requires the key), and
-- the database refuses the contract versions of the other side.
begin;

-- ---------------------------------------------------------------------------
-- 1. The local date of a set-down. For a "not now" stop on a Compass topic the answer is that of
-- the newest open "not now" stop on the same topic in the conversation (by the saved time of
-- the Explorer's message that set it down, then by stop number), so every open stop of one
-- topic gets the same answer. A stop that has only a label stands alone, because labels cannot
-- be matched reliably. The date is the local date of the Explorer's message, at the offset the
-- browser reported with the Send that carried that message (each Send has its own offset, so a
-- daylight-saving change or travel is already in it). Null means unknown: that Send carried no
-- offset or cannot be found. Nothing is guessed from the server's clock or from a zone name.
-- ---------------------------------------------------------------------------
-- It reads only what it needs: the stop's own row; for a stop on a Compass topic, the "not now" rows of that
-- topic in the conversation (the partial index below); then one Send, found first by the operation that
-- recorded the stop (its primary key) and only otherwise among the Explorer's Sends of the conversation.
create index explorer_memory_conversation_record_not_now_topic_idx
  on ai.explorer_memory_conversation_record (conversation_id, compass_topic_id)
  where record_kind = 'not_now' and compass_topic_id is not null;

create function ai.solmind_time_set_down_local_date_v1(p_record uuid)
returns text language plpgsql stable set search_path='' as $$
declare r record; w record; minutes integer; by_key boolean;
begin
  select x.record_id,x.actor_user_account_id,x.conversation_id,x.compass_topic_id,x.source_message_id,
      x.recorded_operation_id into r
    from ai.explorer_memory_conversation_record x where x.record_id=p_record and x.record_kind='not_now';
  if not found then return null; end if;
  if r.compass_topic_id is null then
    if not ai.solmind_memory_stop_open_v1(r.record_id) then return null; end if;
    select r.actor_user_account_id as actor_user_account_id,r.conversation_id as conversation_id,
        r.source_message_id as source_message_id,r.recorded_operation_id as recorded_operation_id,m.created_at
      into w from ai.ai_interaction_message m where m.ai_interaction_message_id=r.source_message_id;
  else
    -- The newest open stop of the topic is chosen first; were its message missing, it would sort first and
    -- the answer would be unknown, never an older stop's date.
    select n.actor_user_account_id,n.conversation_id,n.source_message_id,n.recorded_operation_id,m.created_at into w
      from ai.explorer_memory_conversation_record n
        left join ai.ai_interaction_message m on m.ai_interaction_message_id=n.source_message_id
      where n.conversation_id=r.conversation_id and n.compass_topic_id=r.compass_topic_id
        and n.record_kind='not_now' and n.actor_user_account_id=r.actor_user_account_id
        and ai.solmind_memory_stop_open_v1(n.record_id)
      order by m.created_at desc nulls first,n.stop_number desc limit 1;
  end if;
  if not found or w.created_at is null then return null; end if;
  select o.explorer_utc_offset_minutes into minutes from ai.explorer_conversation_operation o
    where o.actor_user_account_id=w.actor_user_account_id and o.operation_id=w.recorded_operation_id
      and o.kind='send' and o.message_id=w.source_message_id;
  by_key:=found;
  if not by_key then
    select o.explorer_utc_offset_minutes into minutes from ai.explorer_conversation_operation o
      where o.actor_user_account_id=w.actor_user_account_id and o.conversation_id=w.conversation_id
        and o.kind='send' and o.message_id=w.source_message_id
      order by o.created_at desc,o.operation_id desc limit 1;
  end if;
  if minutes is null then return null; end if;
  return to_char((w.created_at at time zone 'UTC')+make_interval(mins=>minutes),'YYYY-MM-DD');
end $$;

-- ---------------------------------------------------------------------------
-- 2. The read's memory evidence. Restated from 20261118000000_explorer_memory_saving.sql (its
-- latest definition). The one change: each stop also carries setDownLocalDate (a YYYY-MM-DD
-- text or null on a "not now" stop, always null on every other kind).
-- ---------------------------------------------------------------------------
create or replace function ai.solmind_memory_evidence_v1(p_actor uuid,p_conversation uuid)
returns jsonb language plpgsql stable set search_path='' as $$
declare latest uuid; notes jsonb; stops jsonb; question jsonb; outstanding jsonb; pt record;
  v ai.explorer_memory_point_version%rowtype; unimportant boolean; note_list jsonb[]:=array[]::jsonb[];
begin
  if p_actor is null or p_conversation is null
    or not exists(select 1 from ai.explorer_memory_conversation mc
      where mc.conversation_id=p_conversation and mc.actor_user_account_id=p_actor)
    or not ai.solmind_memory_conversation_usable_v1(p_conversation)
    or exists(select 1 from ai.explorer_conversation_state st where st.conversation_id=p_conversation
      and (st.restricted_level is not null or st.adult_reflection_stopped is not false))
    then return null; end if;
  -- One point at a time, so the cost is this conversation's points times a bounded amount.
  for pt in select p.point_id from ai.explorer_memory_point p
      where p.actor_user_account_id=p_actor and p.created_conversation_id=p_conversation
      order by p.created_at,p.point_id loop
    if not ai.solmind_memory_point_usable_v1(pt.point_id) then continue; end if;
    select z.* into v from ai.explorer_memory_point_version z where z.point_id=pt.point_id
      order by z.version_number desc limit 1;
    if exists(select 1 from ai.explorer_memory_point_source s
        where s.point_id=pt.point_id and s.version_number=v.version_number
          and not ai.solmind_memory_message_citable_v1(s.source_message_id)) then continue; end if;
    unimportant:=ai.solmind_memory_point_not_important_v1(pt.point_id);
    note_list:=note_list||jsonb_build_object('id',pt.point_id,'version',v.version_number,
      'whoseWords',v.whose_words,'highlight',v.is_highlight and not unimportant,
      'state',case when exists(select 1 from ai.explorer_memory_point_event e
          where e.point_id=pt.point_id and e.event_kind='retired') then 'retired'
        when ai.solmind_memory_point_stale_v1(pt.point_id) then 'out_of_date' else 'current' end,
      'notImportant',unimportant,
      'sourceMessageIds',ai.solmind_memory_point_source_messages_v1(pt.point_id));
  end loop;
  notes:=to_jsonb(note_list);
  select coalesce(jsonb_agg(jsonb_build_object('ref','s'||r.stop_number::text,'id',r.record_id,
      'kind',r.record_kind,'scope',r.scope,'topicId',r.compass_topic_id,'label',r.label::text,
      'setDownLocalDate',case when r.record_kind='not_now'
        then ai.solmind_time_set_down_local_date_v1(r.record_id) end,
      'candidates',case when r.record_kind='non_use_pending' then
        (select coalesce(jsonb_agg(jsonb_build_object('id',c.id,
            'sourceMessageIds',ai.solmind_memory_point_source_messages_v1(c.id)) order by c.ord),'[]'::jsonb)
          from unnest(array[r.point_id,r.second_point_id,r.third_point_id]) with ordinality c(id,ord)
            join ai.explorer_memory_point cp on cp.point_id=c.id
              and cp.actor_user_account_id=p_actor and cp.created_conversation_id=p_conversation
          -- A candidate that something else keeps out of use is not given out (rounds 5 and 6): a hold,
          -- a topic-wide stop, another stop that names it, or a passage of material stopped in those ways.
          where ai.solmind_memory_candidate_open_v1(c.id,r.record_id)) end)
      order by r.stop_number),'[]'::jsonb) into stops
    from ai.explorer_memory_conversation_record r
    where r.conversation_id=p_conversation and r.actor_user_account_id=p_actor
      and r.stop_number is not null and ai.solmind_memory_stop_open_v1(r.record_id);
  select m.ai_interaction_message_id into latest from ai.ai_interaction_message m
    where m.ai_interaction_session_id=p_conversation order by m.sequence_number desc limit 1;
  select jsonb_build_object('id',q.record_id,'kind',q.question_kind,
      'stopRef',case when t.stop_number is not null then 's'||t.stop_number::text end,'noteId',q.point_id)
    into question
    from ai.explorer_memory_conversation_record q
      join ai.explorer_conversation_operation op on op.actor_user_account_id=q.actor_user_account_id
        and op.operation_id=q.recorded_operation_id
      left join ai.explorer_memory_conversation_record t on t.record_id=q.target_record_id
    where q.conversation_id=p_conversation and q.actor_user_account_id=p_actor and q.record_kind='question'
      and op.reply_message_id=latest
      and (q.target_record_id is null or ai.solmind_memory_stop_open_v1(q.target_record_id))
      and (q.point_id is null or exists(select 1 from jsonb_array_elements(notes) n
        where n->>'id'=q.point_id::text));
  -- Round 8: the outstanding requests, as data: what each stop asked for, in the order they were saved.
  -- They have no stop number and no identity until they are recorded.
  select coalesce(jsonb_agg(jsonb_build_object('kind',o.requested_kind,'scope',o.scope,
      'topicId',o.compass_topic_id,'label',o.label::text) order by o.recorded_at,o.request_index,o.record_id),
      '[]'::jsonb) into outstanding
    from ai.explorer_memory_conversation_record o
    where o.conversation_id=p_conversation and o.actor_user_account_id=p_actor and o.record_kind='outstanding'
      and ai.solmind_memory_outstanding_open_v1(o.record_id);
  return jsonb_build_object('notes',notes,'stops',stops,'question',question,'outstanding',outstanding);
end $$;

-- ---------------------------------------------------------------------------
-- 3. The memory section. Restated from 20261118000000_explorer_memory_saving.sql (its latest
-- definition). The one change: setDownLocalDate is removed from each stop as its identity is,
-- so the section is exactly explorer-memory-context.v1 as before.
-- ---------------------------------------------------------------------------
create or replace function ai.solmind_memory_context_v1(p_evidence jsonb,p_history jsonb)
returns jsonb language sql stable set search_path='' as $$
  select case when p_evidence is null or jsonb_typeof(p_evidence)<>'object' then null else jsonb_build_object(
    'version','explorer-memory-context.v1',
    'notes',(select coalesce(jsonb_agg((n.value-'sourceMessageIds')||jsonb_build_object('sourceRefs',
        ai.solmind_memory_source_refs_v1(n.value->'sourceMessageIds',p_history)) order by n.ord),'[]'::jsonb)
      from jsonb_array_elements(p_evidence->'notes') with ordinality n(value,ord)),
    'stops',(select coalesce(jsonb_agg((s.value-'id'-'setDownLocalDate')||jsonb_build_object('candidates',
        case when jsonb_typeof(s.value->'candidates')='array' then
          (select coalesce(jsonb_agg(jsonb_build_object('id',c.value->'id','sourceRefs',
              ai.solmind_memory_source_refs_v1(c.value->'sourceMessageIds',p_history)) order by c.ord),'[]'::jsonb)
            from jsonb_array_elements(s.value->'candidates') with ordinality c(value,ord)) end)
        order by s.ord),'[]'::jsonb)
      from jsonb_array_elements(p_evidence->'stops') with ordinality s(value,ord)),
    'question',p_evidence->'question',
    'outstanding',coalesce(p_evidence->'outstanding','[]'::jsonb)) end
$$;

-- ---------------------------------------------------------------------------
-- 4. The time section, explorer-time-context.v1.
--   p_evidence: the memory evidence (ai.solmind_memory_evidence_v1) or null.
--   p_history: the supplied messages, as the inspector rebuilds them (each with messageId and
--     order); each one's saved time is read here from its own row.
--   p_immediate_sent_at: the time of the immediate message, YYYY-MM-DDTHH:MM:SSZ.
--   p_utc_offset_minutes: the offset reported with the current Send, or null.
-- Every time is universal time cut (not rounded) to the second. backAfterThirtyMinutes is true
-- when the immediate time is at least 1,800 seconds after the last supplied message's time, and
-- false with no earlier message. setDown has one entry for each open "not now" stop of the
-- evidence, in order: earlierDay is true when its set-down date is before the local date of the
-- immediate time at the given offset, false when not, null when either is unknown. Returns null
-- for input it cannot use; the inspector then refuses the context.
-- ---------------------------------------------------------------------------
create function ai.solmind_time_context_v1(p_evidence jsonb,p_history jsonb,p_immediate_sent_at text,
  p_utc_offset_minutes integer)
returns jsonb language plpgsql stable set search_path='' as $$
declare sent timestamptz; today text; listed jsonb; entries integer; known integer;
  last_sent timestamptz; set_down jsonb;
begin
  if p_history is null or jsonb_typeof(p_history) is distinct from 'array' or jsonb_array_length(p_history)>24
    or p_immediate_sent_at is null
    or p_immediate_sent_at !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'
    or (p_utc_offset_minutes is not null and p_utc_offset_minutes not between -840 and 840)
    then return null; end if;
  sent:=p_immediate_sent_at::timestamptz;
  -- A real time only: 24:00:00, a 60th second or a 30th of February do not come back unchanged.
  if to_char(sent at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') is distinct from p_immediate_sent_at
    then return null; end if;
  select coalesce(jsonb_agg(jsonb_build_object('order',h.value->'order',
        'sentAt',to_char(m.created_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"')) order by h.ord),'[]'::jsonb),
      count(*)::integer,count(m.ai_interaction_message_id)::integer,
      (array_agg(date_trunc('second',m.created_at) order by h.ord desc))[1]
    into listed,entries,known,last_sent
    from jsonb_array_elements(p_history) with ordinality h(value,ord)
      left join ai.ai_interaction_message m on m.ai_interaction_message_id=(h.value->>'messageId')::uuid;
  if known is distinct from entries then return null; end if;
  today:=case when p_utc_offset_minutes is null then null
    else to_char((sent at time zone 'UTC')+make_interval(mins=>p_utc_offset_minutes),'YYYY-MM-DD') end;
  select coalesce(jsonb_agg(jsonb_build_object('stopRef',s.value->'ref','earlierDay',
        case when today is null or jsonb_typeof(s.value->'setDownLocalDate') is distinct from 'string' then null
          else (s.value->>'setDownLocalDate') collate "C" < today collate "C" end) order by s.ord),'[]'::jsonb)
    into set_down
    from jsonb_array_elements(case when jsonb_typeof(p_evidence->'stops')='array'
        then p_evidence->'stops' else '[]'::jsonb end) with ordinality s(value,ord)
    where s.value->>'kind'='not_now';
  return jsonb_build_object('version','explorer-time-context.v1','messages',listed,
    'immediate',jsonb_build_object('sentAt',p_immediate_sent_at),
    'backAfterThirtyMinutes',entries>0 and sent>=last_sent+interval '1800 seconds',
    'setDown',set_down);
exception when others then
  -- A malformed identity or an impossible date: no section. Cancellation is not caught here.
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- 5. The inspector and its wrapper, with one more argument (the pattern of
-- 20261106010000_explorer_reply_choice_voice.sql: drop both, create both).
-- The inspector is restated from 20261118000000_explorer_memory_saving.sql (its latest
-- definition). Changes: the new last argument p_utc_offset_minutes; three variables; timeContext
-- in the key list when a reply is wanted; the two contract versions that end in +time-v1; and
-- the check of the time section after the memory section. Nothing else changes.
-- The wrapper is restated from 20261106010000_explorer_reply_choice_voice.sql (its latest
-- definition). Changes: the same new argument, passed on.
-- ---------------------------------------------------------------------------
drop function ai.solmind_record_explorer_context_exclusion_v3(uuid,uuid,uuid,uuid,uuid,text,uuid[],boolean);
drop function ai.solmind_inspect_explorer_context_v3(uuid,uuid,uuid,uuid,uuid,text,uuid[],boolean);

create function ai.solmind_inspect_explorer_context_v3(
  p_actor_user_account_id uuid,p_user_session_id uuid,p_explorer_profile_id uuid,
  p_relationship_id uuid,p_conversation_id uuid,p_context_serialization text,p_context_source_ids uuid[],
  p_reply_choice boolean default false,p_utc_offset_minutes integer default null
) returns table(outcome text,excluded_entity_type text,excluded_entity_id uuid)
language plpgsql volatile security invoker set search_path='' set lock_timeout='2000ms' as $$
declare
  envelope json; part json; item json; immediate json; intake core.intake_response_set%rowtype;
  expected_fields text[]; actual_ids uuid[]; expected_ids uuid[]; history jsonb;
  source_hashes text[]; source_lower text[]; context_strings text[];
  immediate_id uuid; methodology_id uuid; cell record; capability_row record; seen integer:=0;
  total_bytes bigint:=0; field_index integer:=0; max_bytes integer; matched boolean; metadata_root record; metadata_roots integer:=0;
  winner_type text; winner_id uuid; winner_key text; candidate_key text;
  unknown_match boolean:=false; private_owner regclass; private_id uuid;
  compass_mode text; compass_topics jsonb; compass_refs jsonb; compass_capacity jsonb;
  topic_ids uuid[]; support_ids uuid[];
  compass_priority uuid; compass_attention uuid; compass_points jsonb; compass_route jsonb; compass_waypoints jsonb;
  point_ids uuid[]; waypoint_ids uuid[]; draft_ids uuid[]; compass_drafts jsonb; policy jsonb; classification_only boolean;
  offer_ids uuid[]; compass_offers jsonb; reached_offered_waypoint_ids jsonb;
  memory_evidence jsonb; memory_rebuilt jsonb; memory_ids uuid[]:=array[]::uuid[];
  memory_message_ids uuid[]:=array[]::uuid[];
  time_sent text; time_instant timestamptz; time_now timestamptz;
begin
  outcome:='unavailable'; excluded_entity_type:=null; excluded_entity_id:=null;
  if p_reply_choice is null or pg_catalog.current_setting('transaction_isolation') is distinct from 'read committed'
    or p_actor_user_account_id is null or p_user_session_id is null or p_explorer_profile_id is null
    or p_relationship_id is null or p_conversation_id is null or p_context_serialization is null
    or pg_catalog.octet_length(p_context_serialization) not between 2 and 524288
    or p_context_source_ids is null or pg_catalog.cardinality(p_context_source_ids) not between 3 and 600
    or pg_catalog.array_position(p_context_source_ids,null) is not null
  then return next; return; end if;
  select pg_catalog.array_agg(distinct x order by x) into actual_ids from pg_catalog.unnest(p_context_source_ids) x;
  if actual_ids is distinct from p_context_source_ids then return next; return; end if;
  -- Prepare already holds the state lock and has applied the current fallback
  -- observation. Derive the mode from that authoritative state, never the envelope.
  policy:=ai.solmind_private_policy_v3(p_conversation_id);
  if policy->'known' is distinct from 'true'::jsonb then return next; return; end if;
  classification_only:=policy->>'restrictedLevel' is not null or (policy->>'adultReflectionStopped')::boolean;
  -- Memory step 2: whether this conversation's memory may be supplied is decided here, now,
  -- never by the envelope: enrolled, usable, no adults-only stop, and a reply is wanted.
  memory_evidence:=case when classification_only then null
    else ai.solmind_memory_evidence_v1(p_actor_user_account_id,p_conversation_id) end;
  envelope:=p_context_serialization::json;
  if not ai.solmind_exclusion_keys_v3(envelope,array['contractVersion','aiRole','actorRoleContext','globalPolicy',
    'roleBehavior','crisisBehavior','methodologyContext','sessionContext','approvedContinuity']
    ||case when classification_only then array[]::text[] else array['compassContext'] end
    ||case when memory_evidence is null then array[]::text[] else array['memoryContext'] end
    ||case when classification_only then array[]::text[] else array['timeContext'] end
    ||array['currentSessionMessages','immediateExplorerMessage','outputRequirements'])
    or envelope->>'contractVersion' is distinct from (case when classification_only
      then 'wi007-v0.1+onboarding-fields-v2' when memory_evidence is null
      then 'wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1'
      else 'wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1+time-v1' end)
    or envelope->>'aiRole' is distinct from 'solmind_virtual_guide'
    or envelope->>'actorRoleContext' is distinct from 'explorer'
    -- Strip complete JSON string tokens first; whitespace outside them is not
    -- part of the exact compact assembler serialization.
    or pg_catalog.regexp_replace(p_context_serialization,'"([^"\\]|\\.)*"','""','g') ~ '[[:space:]]'
  then return next; return; end if;
  select pg_catalog.array_agg(s.field_text order by s.field_path) into context_strings
    from ai.solmind_exclusion_strings_v3(envelope) s;
  if context_strings is null then return next; return; end if;

  -- Root owns the full locked consent/configuration/role authority check. These
  -- additional real-row checks bind the internal source/audit operation and do
  -- not call the old ordinary-reflection-only restricted-mode authority helper.
  if not exists(select 1 from identity.user_account a
    join identity.user_role_assignment ra on ra.user_account_id=a.user_account_id
    join identity.user_session u on u.user_account_id=a.user_account_id
    join core.explorer_profile e on e.user_account_id=a.user_account_id
    join core.guide_explorer_relationship r on r.explorer_profile_id=e.explorer_profile_id
    join ai.ai_interaction_session s on s.actor_user_account_id=a.user_account_id
      and s.explorer_profile_id=e.explorer_profile_id and s.guide_explorer_relationship_id=r.guide_explorer_relationship_id
    where a.user_account_id=p_actor_user_account_id and a.account_status='active'
      and ra.role_code='explorer' and ra.role_status='active' and ra.revoked_at is null and ra.granted_at<=clock_timestamp()
      and u.user_session_id=p_user_session_id and u.active_role_context='explorer' and u.session_status='active'
      and u.ended_at is null and u.expires_at>clock_timestamp()
      and e.explorer_profile_id=p_explorer_profile_id and e.status='active' and e.onboarding_status='active'
      and r.guide_explorer_relationship_id=p_relationship_id and r.relationship_status in ('active','paused')
      and s.ai_interaction_session_id=p_conversation_id and s.session_type='explorer_reflection'
      and s.actor_role_context='explorer' and s.session_status='active'
      and s.guide_profile_id=r.guide_profile_id and s.practice_id=r.practice_id)
    or (select count(*) from identity.user_session u where u.user_account_id=p_actor_user_account_id and u.session_status='active')<>1
  then return next; return; end if;

  part:=envelope->'sessionContext';
  if not ai.solmind_exclusion_keys_v3(part,array['sessionType','explorerId','sessionId','continuityBindingId',
      'explorerDisplayName','activeFocusItems','nextAppointment','explorerSafeGuardrail'])
    or part->>'sessionType' is distinct from 'explorer_virtual_guide'
    or part->>'explorerId' is distinct from p_explorer_profile_id::text
    or part->>'sessionId' is distinct from p_conversation_id::text
    or part->>'continuityBindingId' is distinct from p_relationship_id::text
    or (part->'explorerDisplayName')::text is distinct from 'null'
    or (part->'nextAppointment')::text is distinct from 'null'
    or (part->'explorerSafeGuardrail')::text is distinct from 'null'
    or (part->'activeFocusItems')::text is distinct from '[]'
  then return next; return; end if;
  foreach winner_type in array array['globalPolicy','roleBehavior','crisisBehavior','methodologyContext'] loop
    part:=envelope->winner_type;
    if not ai.solmind_exclusion_keys_v3(part,array['version','text'])
      or pg_catalog.json_typeof(part->'version') is distinct from 'string'
      or pg_catalog.json_typeof(part->'text') is distinct from 'string'
      or pg_catalog.char_length(part->>'version') not between 1 and 64
      or (part->>'version') !~ '^[A-Za-z0-9][A-Za-z0-9._:-]*$'
      or pg_catalog.char_length(part->>'text') not between 1 and (case when winner_type='methodologyContext' then 24000 when winner_type='roleBehavior' then 27000 else 20000 end)
      or ai.solmind_exclusion_normalize_v3(part->>'text') is distinct from part->>'text'
    then return next; return; end if;
  end loop;
  winner_type:=null;
  if envelope->'methodologyContext'->>'version' !~ '^methodology:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    then return next; return; end if;
  methodology_id:=pg_catalog.substr(envelope->'methodologyContext'->>'version',13)::uuid;
  part:=envelope->'outputRequirements';
  if not ai.solmind_exclusion_keys_v3(part,array['format','includeCitations','allowMarkdown'])
    or part->>'format' is distinct from 'plain_text' or (part->'includeCitations')::text is distinct from 'false'
    or (part->'allowMarkdown')::text is distinct from 'false'
  then return next; return; end if;
  immediate:=envelope->'immediateExplorerMessage';
  if not ai.solmind_exclusion_keys_v3(immediate,array['messageId','explorerId','sessionId','role','content'])
    or immediate->>'explorerId' is distinct from p_explorer_profile_id::text
    or immediate->>'sessionId' is distinct from p_conversation_id::text or immediate->>'role' is distinct from 'explorer'
    or pg_catalog.json_typeof(immediate->'content') is distinct from 'string'
    or not ai.solmind_conversation_text_valid(immediate->>'content',8192,false)
    or immediate->>'content' is distinct from ai.solmind_exclusion_normalize_v3(immediate->>'content')
    or immediate->>'messageId' !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then return next; return; end if;
  immediate_id:=(immediate->>'messageId')::uuid;
  if exists(select 1 from ai.ai_interaction_message m where m.ai_interaction_message_id=immediate_id)
    then return next; return; end if;

  select x.* into intake from core.intake_response_set x
    where x.guide_explorer_relationship_id=p_relationship_id and x.intake_status='completed'
    order by x.completed_at desc,x.intake_response_set_id desc limit 1;
  if not found or intake.completed_at is null or intake.completed_at>clock_timestamp()
    or pg_catalog.jsonb_typeof(intake.response_json) is distinct from 'object'
  then return next; return; end if;
  expected_ids:=array[immediate_id,intake.intake_response_set_id,methodology_id];
  select pg_catalog.array_agg(f.name order by f.ord) into expected_fields
  from pg_catalog.unnest(array['supportNow','usefulOutcome','supportStyle','guideContext','communicationPreference','doNotEmphasize'])
    with ordinality f(name,ord)
  where f.ord<=3 or pg_catalog.char_length(ai.solmind_exclusion_normalize_v3(coalesce(intake.response_json->>f.name,'')))>0;
  if pg_catalog.json_typeof(envelope->'approvedContinuity') is distinct from 'array'
    or pg_catalog.json_array_length(envelope->'approvedContinuity')<>pg_catalog.cardinality(expected_fields)
  then return next; return; end if;
  field_index:=0;
  for item in select value from pg_catalog.json_array_elements(envelope->'approvedContinuity') loop
    field_index:=field_index+1;
    if not ai.solmind_exclusion_keys_v3(item,array['sourceId','order','kind','field','content'])
      or item->>'sourceId' is distinct from intake.intake_response_set_id::text
      or item->>'order' is distinct from (field_index-1)::text or pg_catalog.json_typeof(item->'order') is distinct from 'number'
      or item->>'kind' is distinct from 'onboarding_answer' or item->>'field' is distinct from expected_fields[field_index]
      or pg_catalog.json_typeof(item->'content') is distinct from 'string'
      or pg_catalog.jsonb_typeof(intake.response_json->expected_fields[field_index]) is distinct from 'string'
      or item->>'content' is distinct from ai.solmind_exclusion_normalize_v3(intake.response_json->>expected_fields[field_index])
      or pg_catalog.char_length(item->>'content') not between 1 and 2000
    then return next; return; end if;
  end loop;
  if exists(select 1 from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id and
    ((m.sender_type='user' and m.sender_user_account_id=p_actor_user_account_id and m.sender_role_context='explorer')
      or (m.sender_type='ai' and m.ai_role='solmind_virtual_guide' and m.sender_user_account_id is null)) is not true)
  then return next; return; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
    'messageId',h.ai_interaction_message_id,'order',h.ord-1,'explorerId',p_explorer_profile_id,'sessionId',p_conversation_id,
    'role',case when h.sender_type='user' then 'explorer' else 'solmind_virtual_guide' end,
    'content',ai.solmind_exclusion_normalize_v3(h.content_text)) order by h.ord),'[]'::jsonb),
    expected_ids||coalesce(pg_catalog.array_agg(h.ai_interaction_message_id order by h.ord),array[]::uuid[])
    into history,expected_ids
  from (select x.*,pg_catalog.row_number() over(order by x.sequence_number) as ord
    from (select m.* from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id
      order by m.sequence_number desc limit 24) x) h;
  if envelope->'currentSessionMessages' is null or (envelope->'currentSessionMessages')::jsonb is distinct from history
    then return next; return; end if;

  if not classification_only then
  -- The saved Compass and Waypoint section (chat step slice S3), rebuilt exactly from the saved rows.
  -- Current points: not combined into another point, in display order. Priority and attention are the
  -- state's own values. The Route gives only needle moves (attention_changed) on a current point, the
  -- last five by (initial revision, operation), oldest first, each with that point's current normalized
  -- label, never the label the Route captured (it may be wording from before a rename); Priority changes,
  -- arrangement and category snapshots (and their before-labels) never enter model context. Waypoints:
  -- current heads only.
  select s.compass_mode,null::uuid,s.attention_id into compass_mode,compass_priority,compass_attention
    from ai.explorer_conversation_state s where s.conversation_id=p_conversation_id;
  if not found then return next; return; end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',c.item_id,
      'label',ai.solmind_exclusion_normalize_v3(c.label),'order',c.ord-1,'formation',case when c.formation_status='automatic' then 'automatic' else 'saved' end,
      'anchor',c.compass_anchor,'emphasis',c.relative_emphasis)
 order by c.ord),'[]'::jsonb),
    coalesce(pg_catalog.array_agg(c.item_id order by c.ord),array[]::uuid[])
    into compass_points,point_ids
  from (select x.*,pg_catalog.row_number() over(order by x.display_order) as ord
    from ai.explorer_conversation_compass_item x
    where x.conversation_id=p_conversation_id and x.merged_into_item_id is null and x.formation_status is distinct from 'rejected' and x.formation_status is distinct from 'proposed') c;
  if compass_attention is not null and not compass_attention=any(point_ids) then compass_attention:=null; end if;
  -- Retain forming-move chronology to suppress older acknowledgments, while
  -- excluding forming points and their transient moves from v9.
  with moves as (
    select o.kind,o.completed_at,coalesce(o.compass_route_kind,'attention_changed') as compass_route_kind,
      coalesce(o.compass_route_item_id,o.followed_attention_item_id) as compass_route_item_id,
      o.initial_revision,o.operation_id,o.compass_route_kind is null as deferred
    from ai.explorer_conversation_operation o
    where o.conversation_id=p_conversation_id and (o.compass_route_kind='attention_changed'
      or (o.kind='set_attention' and o.followed_attention_item_id is not null
        and not exists(select 1 from ai.explorer_conversation_operation materialized
          where materialized.actor_user_account_id=o.actor_user_account_id and materialized.origin_operation_id=o.operation_id)))
  ), eligible as (
    select o.*,c.label as current_label,c.formation_status,
      o.kind='set_attention'
        and o.compass_route_item_id=compass_attention
        and o.operation_id=(select last_move.operation_id from moves last_move
          order by last_move.initial_revision desc,last_move.operation_id desc limit 1)
        and not exists(select 1 from ai.ai_interaction_message reply where reply.ai_interaction_session_id=p_conversation_id
          and reply.sender_type='ai' and reply.created_at>=o.completed_at) as awaiting_reply
    from moves o join ai.explorer_conversation_compass_item c on c.conversation_id=p_conversation_id
      and c.item_id=o.compass_route_item_id and c.merged_into_item_id is null and c.formation_status is distinct from 'rejected'
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('kind',r.compass_route_kind,
      'pointId',r.compass_route_item_id,'label',ai.solmind_exclusion_normalize_v3(r.current_label),
      'actor',case when r.kind='follow_attention' then 'virtual_guide' else 'explorer' end,
      'awaitingReply',r.awaiting_reply)
      order by r.initial_revision,r.operation_id),'[]'::jsonb)
    into compass_route
  from (select * from eligible e where e.formation_status is distinct from 'proposed'
    order by e.initial_revision desc,e.operation_id desc limit 5) r;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',w.waypoint_id,
      'title',ai.solmind_exclusion_normalize_v3(w.title),'destination',ai.solmind_exclusion_normalize_v3(w.destination),
      'meaning',ai.solmind_exclusion_normalize_v3(w.why_it_matters),'arrivalSignal',ai.solmind_exclusion_normalize_v3(w.arrival_signal),
      'stage',case when w.lifecycle_status='reached' then 'reached' when w.released_at is not null then 'released' else 'formed' end,
      'reachedEvidence',case when w.lifecycle_status='reached' then ai.solmind_exclusion_normalize_v3(w.reached_evidence) end)
      order by case when w.lifecycle_status='chosen' and w.released_at is null then 0 else 1 end,w.created_at desc,w.waypoint_id),'[]'::jsonb),
    coalesce(pg_catalog.array_agg(w.waypoint_id order by case when w.lifecycle_status='chosen' and w.released_at is null then 0 else 1 end,w.created_at desc,w.waypoint_id),array[]::uuid[])
    into compass_waypoints,waypoint_ids
  from (select h.* from content.waypoint h where h.source_ai_interaction_session_id=p_conversation_id
    and not exists(select 1 from content.waypoint successor where successor.predecessor_waypoint_id=h.waypoint_id)
    order by case when h.lifecycle_status='chosen' and h.released_at is null then 0 else 1 end,h.created_at desc,h.waypoint_id
    limit 20) w;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id',d.waypoint_draft_id,
      'title',ai.solmind_exclusion_normalize_v3(d.title),'destination',ai.solmind_exclusion_normalize_v3(d.destination),
      'whyItMatters',ai.solmind_exclusion_normalize_v3(d.why_it_matters),
      'arrivalSignal',ai.solmind_exclusion_normalize_v3(d.arrival_signal),
      'suggestedInPreviousReply',coalesce(d.suggestion_message_id=(select m.ai_interaction_message_id
        from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id
          and m.sender_type='ai' and m.ai_role='solmind_virtual_guide'
        order by m.sequence_number desc limit 1),false))),'[]'::jsonb),
    coalesce(pg_catalog.array_agg(d.waypoint_draft_id),array[]::uuid[]) into compass_drafts,draft_ids
  from content.waypoint_draft d where d.source_ai_interaction_session_id=p_conversation_id and d.draft_status='proposed';
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
      'id',o.waypoint_offer_id,'kind',o.offer_kind,'waypointId',o.target_waypoint_id,
      'stage',case when o.target_stage='chosen' then 'formed' else o.target_stage end,
      'suggestedInPreviousReply',coalesce(o.suggestion_message_id=(select m.ai_interaction_message_id
        from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id
          and m.sender_type='ai' and m.ai_role='solmind_virtual_guide'
        order by m.sequence_number desc limit 1),false))
      || case when o.offer_kind='reached' then jsonb_build_object('evidence',ai.solmind_exclusion_normalize_v3(o.evidence))
        else jsonb_build_object('title',ai.solmind_exclusion_normalize_v3(o.title),
          'destination',ai.solmind_exclusion_normalize_v3(o.destination),
          'whyItMatters',ai.solmind_exclusion_normalize_v3(o.why_it_matters),
          'arrivalSignal',ai.solmind_exclusion_normalize_v3(o.arrival_signal)) end),'[]'::jsonb),
    coalesce(pg_catalog.array_agg(o.waypoint_offer_id),array[]::uuid[]) into compass_offers,offer_ids
    from content.waypoint_offer o where o.source_ai_interaction_session_id=p_conversation_id
      and o.offer_status='proposed';
  select coalesce(jsonb_agg(w.id order by w.ord),'[]'::jsonb) into reached_offered_waypoint_ids
    from unnest(waypoint_ids) with ordinality w(id,ord) where exists(select 1 from content.waypoint_offer o
      where o.source_ai_interaction_session_id=p_conversation_id and o.offer_kind='reached'
        and o.lineage_root_waypoint_id=ai.solmind_waypoint_lineage_root_v1(w.id));
  select coalesce(jsonb_agg(jsonb_build_object('ref','h'||(m->>'order'),'order',(m->>'order')::integer)
    order by (m->>'order')::integer),'[]'::jsonb) into compass_refs
    from jsonb_array_elements(history) m where m->>'role'='explorer';
  select coalesce(jsonb_agg(jsonb_build_object('id',t.topic_id,'label',t.label,
    'pointId',(select c.item_id from ai.explorer_conversation_compass_item c where c.automatic_topic_id=t.topic_id),
    'supportCount',(select count(*) from ai.explorer_compass_topic_support e where e.topic_id=t.topic_id),
    'countedRefs',(select coalesce(jsonb_agg('h'||(m->>'order') order by (m->>'order')::integer),'[]'::jsonb)
      from jsonb_array_elements(history) m where m->>'role'='explorer' and exists(select 1
        from ai.explorer_compass_topic_support e where e.topic_id=t.topic_id and e.support_message_id::text=m->>'messageId')))
      order by t.topic_slot),'[]'::jsonb),coalesce(array_agg(t.topic_id order by t.topic_slot),array[]::uuid[])
    into compass_topics,topic_ids from ai.explorer_compass_topic t
    where t.conversation_id=p_conversation_id and compass_mode='automatic';
  select coalesce(array_agg(distinct e.support_message_id),array[]::uuid[]) into support_ids
    from ai.explorer_compass_topic_support e where e.conversation_id=p_conversation_id and compass_mode='automatic';
  compass_capacity:=case when compass_mode='automatic' then jsonb_build_object(
    'originalsRemaining',greatest(0,24-(select count(*) from ai.explorer_conversation_compass_item c
      where c.conversation_id=p_conversation_id and c.formation_status is distinct from 'rejected')),
    'topicSlotsRemaining',greatest(0,24-cardinality(topic_ids)),
    'visibleSlotsRemaining',greatest(0,8-cardinality(point_ids)))
    else jsonb_build_object('originalsRemaining',0,'topicSlotsRemaining',0,'visibleSlotsRemaining',0) end;
  if envelope->'compassContext' is null or (envelope->'compassContext')::jsonb is distinct from pg_catalog.jsonb_build_object(
      'version','explorer-compass-context.v9','mode',case when compass_mode='automatic' then 'automatic' else 'legacy_read_only' end,
      'topics',compass_topics,'messageRefs',jsonb_build_object('history',compass_refs,'immediate','now'),
      'capacity',compass_capacity,'points',compass_points,'priorityId',compass_priority,
      'attentionId',compass_attention,'recentRoute',compass_route,'waypoints',compass_waypoints,'drafts',compass_drafts,
      'offers',compass_offers,'reachedOfferedWaypointIds',reached_offered_waypoint_ids,
      'immediateMessageIsReplyChoice',ai.solmind_immediate_reply_choice_v1(
        p_conversation_id,immediate->>'content',p_reply_choice))
    then return next; return; end if;
  -- The memory section (memory step 2), rebuilt exactly from the saved rows with every exclusion
  -- applied now. Notes and the question must equal the rebuilt ones. Every stop still in force
  -- must be there, in order, none extra, each field equal; only a label may be shortened, to a
  -- non-empty beginning of the stored label. No safety-event data is read or accepted here.
  if memory_evidence is not null then
    memory_rebuilt:=ai.solmind_memory_context_v1(memory_evidence,history);
    if envelope->'memoryContext' is null
      or pg_catalog.json_typeof(envelope->'memoryContext') is distinct from 'object'
      or ((envelope->'memoryContext')::jsonb-'stops'-'outstanding')
        is distinct from (memory_rebuilt-'stops'-'outstanding')
      or not ai.solmind_memory_context_stops_match_v1((envelope->'memoryContext')::jsonb->'stops',
        memory_rebuilt->'stops')
      -- Round 8: the outstanding requests, compared like the stops (every one present, in order, none
      -- extra, each field equal, a label whole or a non-empty beginning of the stored one).
      or not ai.solmind_memory_context_stops_match_v1((envelope->'memoryContext')::jsonb->'outstanding',
        memory_rebuilt->'outstanding')
      then return next; return; end if;
    -- Its identities: notes, stops, a pending clarification's candidates, the question; and the
    -- source messages of the notes and candidates, which join the message sources.
    select coalesce(array_agg(distinct (x.entry->>'id')::uuid),array[]::uuid[]) into memory_ids from (
      select n from jsonb_array_elements(memory_evidence->'notes') n
      union all select s from jsonb_array_elements(memory_evidence->'stops') s
      union all select c from jsonb_array_elements(memory_evidence->'stops') s
        cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'candidates')='array'
          then s->'candidates' else '[]'::jsonb end) c
      union all select memory_evidence->'question'
        where jsonb_typeof(memory_evidence->'question')='object') x(entry);
    select coalesce(array_agg(distinct m.id::uuid),array[]::uuid[]) into memory_message_ids from (
      select n from jsonb_array_elements(memory_evidence->'notes') n
      union all select c from jsonb_array_elements(memory_evidence->'stops') s
        cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'candidates')='array'
          then s->'candidates' else '[]'::jsonb end) c) x(entry)
      cross join lateral jsonb_array_elements_text(x.entry->'sourceMessageIds') m(id);
  end if;
  -- The time section (message times), rebuilt exactly from the saved rows. The one value that
  -- depends on a clock is the time of the immediate message: it is the application server's
  -- clock, because the message is not saved yet. It must have the exact form, be a real time, and
  -- lie no more than 120 seconds ahead of and no more than 600 seconds behind this database's
  -- clock. Everything else must equal the rebuilt section: each supplied message's saved time,
  -- the thirty-minute yes or no, and each open "not now" stop's earlier-day answer, worked out
  -- from this function's own evidence and the offset that prepare received with this Send.
  time_sent:=(envelope->'timeContext')::jsonb->'immediate'->>'sentAt';
  if envelope->'timeContext' is null
    or pg_catalog.json_typeof(envelope->'timeContext') is distinct from 'object'
    or time_sent is null
    or time_sent !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}Z$'
    then return next; return; end if;
  time_instant:=time_sent::timestamptz;
  time_now:=clock_timestamp();
  if time_instant>time_now+interval '120 seconds' or time_instant<time_now-interval '600 seconds'
    or (envelope->'timeContext')::jsonb is distinct from
      ai.solmind_time_context_v1(memory_evidence,history,time_sent,p_utc_offset_minutes)
    then return next; return; end if;
  if cardinality(expected_ids)<>(select count(distinct id) from unnest(expected_ids) id) then
    return next; return;
  end if;
  -- Deduplicate only within the message kind before rejecting cross-kind collisions.
  if exists(select 1 from unnest(support_ids||memory_message_ids) id
    where id=intake.intake_response_set_id or id=methodology_id) then
    return next; return;
  end if;
  select array_agg(distinct id order by id) into expected_ids
    from unnest(expected_ids||support_ids||memory_message_ids) id;
  expected_ids:=expected_ids||point_ids||waypoint_ids||draft_ids||topic_ids||offer_ids||memory_ids;
  end if;
  -- Distinct cross-kind identities are an independent source obligation; a
  -- duplicate must not disappear merely because the transport list is a set.
  if pg_catalog.cardinality(expected_ids) is distinct from
    (select count(distinct x)::integer from pg_catalog.unnest(expected_ids) x)
    then return next; return; end if;
  select pg_catalog.array_agg(distinct x order by x) into expected_ids from pg_catalog.unnest(expected_ids) x;
  if expected_ids is distinct from p_context_source_ids then return next; return; end if;

  -- Closed deployed family capability: any new private-note owner or changed
  -- covered column inventory is unsupported until explicitly reviewed. The new
  -- private evidence owner is physically created by Root's following migration.
  -- Lock BEFORE inspecting the covered catalog; otherwise a DDL change between
  -- the check and acquisition could invalidate that check without detection.
  lock table content.summary in share mode nowait;
  lock table content.summary_revision in share mode nowait;
  lock table content.summary_section in share mode nowait;
  lock table content.summary_publication in share mode nowait;
  lock table content.trigger_observation in share mode nowait;
  if pg_catalog.to_regclass('content.private_note') is not null then return next; return; end if;
  private_owner:=pg_catalog.to_regclass('ai.explorer_safety_evidence');
  if private_owner is null or not exists(select 1 from pg_catalog.pg_class c where c.oid=private_owner
      and c.relkind='r' and c.relrowsecurity and not c.relforcerowsecurity)
    or (select count(*) from pg_catalog.pg_attribute a where a.attrelid=private_owner and a.attnum>0 and not a.attisdropped
      and a.attname in ('explorer_safety_evidence_id','conversation_id') and a.atttypid='uuid'::regtype)<>2
    or exists(select 1 from pg_catalog.pg_policy p where p.polrelid=private_owner)
    or exists(select 1 from pg_catalog.unnest(array['anon','authenticated','service_role']) r(name)
      where pg_catalog.has_table_privilege(r.name,private_owner,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER')
        or pg_catalog.has_any_column_privilege(r.name,private_owner,'SELECT,INSERT,UPDATE,REFERENCES'))
  then return next; return; end if;
  for capability_row in select * from (values
    ('content.summary',array['summary_id','guide_explorer_relationship_id','summary_type','summary_status','current_revision_id',
      'created_from_ai_interaction_session_id','created_by_actor_type','created_by_user_account_id','created_at','updated_at',
      'metadata','retention_class','created_from_appointment_id','version','last_operation_id']),
    ('content.summary_revision',array['summary_revision_id','summary_id','revision_number','content_markdown','revision_status',
      'created_by_actor_type','created_by_user_account_id','source_ai_model_invocation_id','source_ai_interaction_session_id',
      'source_ai_interaction_message_id','created_at','metadata','retention_class','created_by_role_context','previous_revision_id','ai_change_summary']),
    ('content.summary_section',array['summary_section_id','summary_revision_id','section_type','section_title','content_markdown',
      'visibility','display_order','created_at','retention_class']),
    ('content.summary_publication',array['summary_publication_id','summary_id','summary_revision_id','published_to_explorer_profile_id',
      'published_by_user_account_id','published_by_role_context','published_at','publication_status','unpublished_at',
      'unpublished_by_user_account_id','superseded_by_summary_publication_id','publication_operation_id','last_operation_id','created_at','retention_class']),
    ('content.trigger_observation',array['trigger_observation_id','guide_explorer_relationship_id','source_ai_interaction_session_id',
      'source_ai_interaction_message_id','source_summary_revision_id','trigger_label','observation_text','observation_window_start',
      'observation_window_end','occurrence_count','confidence_level','review_status','created_by_actor_type','created_at','metadata','retention_class'])
  ) v(relation,expected)
  loop
    if not exists(select 1 from pg_catalog.pg_class c where c.oid=pg_catalog.to_regclass(capability_row.relation)
        and c.relkind='r' and c.relrowsecurity and not c.relforcerowsecurity)
      or (select pg_catalog.array_agg(a.attname::text order by a.attname) from pg_catalog.pg_attribute a
        where a.attrelid=pg_catalog.to_regclass(capability_row.relation) and a.attnum>0 and not a.attisdropped)
      is distinct from (select pg_catalog.array_agg(x order by x) from pg_catalog.unnest(capability_row.expected) x)
      or exists(select 1 from pg_catalog.pg_attribute a
        where a.attrelid=pg_catalog.to_regclass(capability_row.relation) and a.attnum>0 and not a.attisdropped
          and a.atttypid is distinct from (case
            when a.attname like '%\_id' escape '\' then 'uuid'
            when a.attname='metadata' then 'jsonb'
            when a.attname='version' then 'bigint'
            when a.attname in ('revision_number','display_order','occurrence_count') then 'integer'
            when a.attname in ('created_at','updated_at','published_at','unpublished_at',
              'observation_window_start','observation_window_end') then 'timestamp with time zone'
            else 'text' end)::regtype)
    then return next; return; end if;
  end loop;

  -- A UUID FK alone does not establish actual Summary containment. Never
  -- attribute metadata to another Summary/relationship through a bad pointer.
  if exists(select 1 from content.summary s
    where s.guide_explorer_relationship_id=p_relationship_id and s.current_revision_id is not null
      and not exists(select 1 from content.summary_revision r
        where r.summary_revision_id=s.current_revision_id and r.summary_id=s.summary_id))
    then return next; return; end if;
  -- Charge raw metadata (including keys/non-string leaves) before expanding any
  -- root. Key/value cells are also charged below; this is deliberately conservative.
  for metadata_root in
    select t.metadata from content.trigger_observation t where t.guide_explorer_relationship_id=p_relationship_id
    union all select s.metadata from content.summary s where s.guide_explorer_relationship_id=p_relationship_id
    union all select r.metadata from content.summary_revision r join content.summary s on s.summary_id=r.summary_id
      where s.guide_explorer_relationship_id=p_relationship_id
  loop
    metadata_roots:=metadata_roots+1;
    max_bytes:=coalesce(pg_catalog.octet_length(metadata_root.metadata::text),0);
    total_bytes:=total_bytes+max_bytes;
    if metadata_roots>4096 or max_bytes>262144 or total_bytes>4194304 then return next; return; end if;
  end loop;

  select pg_catalog.array_agg(ai.solmind_exclusion_fingerprint_v3(x)),
    pg_catalog.array_agg(pg_catalog.lower(x)) into source_hashes,source_lower
    from pg_catalog.unnest(context_strings) x;
  -- Every field/identity is evaluated before a winner can authorize a denial.
  -- Section identity is independent internally; only its real containing
  -- revision is emitted under the existing summary_revision audit vocabulary.
  for cell in
    with scoped_summary as (
      select s.*,coalesce(s.current_revision_id,(select r.summary_revision_id from content.summary_revision r
        where r.summary_id=s.summary_id order by r.revision_number desc,r.summary_revision_id limit 1)) as audit_revision
      from content.summary s where s.guide_explorer_relationship_id=p_relationship_id
    ), scoped_revision as (
      select r.*,s.summary_status,s.current_revision_id from content.summary_revision r
      join scoped_summary s on s.summary_id=r.summary_id
    ), eligible_section as (
      select sec.summary_section_id from content.summary_section sec
      join scoped_revision r on r.summary_revision_id=sec.summary_revision_id
      where r.summary_status='published' and r.current_revision_id=r.summary_revision_id
        and r.revision_status='published_to_explorer' and sec.section_type='explorer_facing'
        and sec.visibility='published_to_explorer' and exists(select 1 from content.summary_publication pub
          where pub.summary_id=r.summary_id and pub.summary_revision_id=r.summary_revision_id
            and pub.published_to_explorer_profile_id=p_explorer_profile_id and pub.publication_status='published')
    )
    select 'trigger_observation'::text as audit_type,t.trigger_observation_id as audit_id,
      t.trigger_observation_id as source_id,'trigger_observation'::text as source_type,f.field,f.value,false as eligible
    from content.trigger_observation t cross join lateral (values
      ('identity',null::text),('trigger_label',t.trigger_label),('observation_text',t.observation_text)) f(field,value)
      where t.guide_explorer_relationship_id=p_relationship_id
    union all
    select 'trigger_observation',t.trigger_observation_id,t.trigger_observation_id,'trigger_observation',
      'metadata/'||pg_catalog.array_to_string(j.field_path,'/'),j.field_text,false
    from content.trigger_observation t cross join lateral ai.solmind_exclusion_strings_v3(t.metadata::json,true) j
      where t.guide_explorer_relationship_id=p_relationship_id
    union all
    select 'summary_revision',r.summary_revision_id,r.summary_revision_id,'summary_revision',f.field,f.value,
      f.field='identity' and exists(select 1 from content.summary_section sec join eligible_section e
        on e.summary_section_id=sec.summary_section_id where sec.summary_revision_id=r.summary_revision_id)
      from scoped_revision r cross join lateral (values
        ('identity',null::text),('content_markdown',r.content_markdown),('ai_change_summary',r.ai_change_summary)) f(field,value)
    union all
    select 'summary_revision',r.summary_revision_id,r.summary_revision_id,'summary_revision',
      'metadata/'||pg_catalog.array_to_string(j.field_path,'/'),j.field_text,false
      from scoped_revision r cross join lateral ai.solmind_exclusion_strings_v3(r.metadata::json,true) j
    union all
    select 'summary_revision',r.summary_revision_id,sec.summary_section_id,'summary_section',f.field,f.value,
      exists(select 1 from eligible_section e where e.summary_section_id=sec.summary_section_id)
      from content.summary_section sec join scoped_revision r on r.summary_revision_id=sec.summary_revision_id
      cross join lateral (values ('identity',null::text),('section_title',sec.section_title),('content_markdown',sec.content_markdown)) f(field,value)
    union all
    select 'summary_revision',s.audit_revision,s.summary_id,'summary','identity',null::text,false from scoped_summary s
    union all
    select 'summary_revision',s.audit_revision,s.summary_id,'summary','metadata/'||pg_catalog.array_to_string(j.field_path,'/'),j.field_text,false
      from scoped_summary s cross join lateral ai.solmind_exclusion_strings_v3(s.metadata::json,true) j
  loop
    seen:=seen+1;
    max_bytes:=coalesce(pg_catalog.octet_length(cell.value),0);
    total_bytes:=total_bytes+max_bytes;
    if seen>4096 or max_bytes>262144 or total_bytes>4194304 then return next; return; end if;
    matched:=cell.field='identity' and (cell.source_id=any(p_context_source_ids) or exists(
      select 1 from pg_catalog.unnest(source_lower) x where pg_catalog.strpos(x,cell.source_id::text)>0));
    if cell.value is not null then
      matched:=matched or ai.solmind_exclusion_fingerprint_v3(cell.value)=any(source_hashes);
    end if;
    if matched and not cell.eligible then
      if cell.audit_id is null then unknown_match:=true;
      else
        candidate_key:=cell.source_type||'|'||cell.source_id::text||'|'||cell.field;
        if winner_key is null or candidate_key<winner_key then
          winner_key:=candidate_key; winner_type:=cell.audit_type; winner_id:=cell.audit_id;
        end if;
      end if;
    end if;
  end loop;
  -- Private evidence is structurally excluded. The following exact ID check
  -- refuses without inventing a compatible exclusion-audit category. Root's
  -- common actor-owner lock serializes its private evidence writers.
  for private_id in execute 'select e.explorer_safety_evidence_id from ai.explorer_safety_evidence e '
    ||'join ai.ai_interaction_session s on s.ai_interaction_session_id=e.conversation_id '
    ||'where s.guide_explorer_relationship_id=$1' using p_relationship_id
  loop
    seen:=seen+1;
    if seen>4096 then return next; return; end if;
    if private_id=any(p_context_source_ids) or exists(select 1 from pg_catalog.unnest(source_lower) x
      where pg_catalog.strpos(x,private_id::text)>0) then unknown_match:=true; end if;
  end loop;
  if unknown_match then return next; return; end if;
  if winner_key is not null then
    outcome:='blocked'; excluded_entity_type:=winner_type; excluded_entity_id:=winner_id;
  else outcome:='clear'; end if;
  return next;
exception when others then
  -- No details/content from parse, shape, lock, schema or privilege failures.
  -- Cancellation propagates naturally and never becomes permission.
  return query select 'unavailable'::text,null::text,null::uuid;
end $$;
alter function ai.solmind_inspect_explorer_context_v3(uuid,uuid,uuid,uuid,uuid,text,uuid[],boolean,integer) owner to postgres;
revoke all on function ai.solmind_inspect_explorer_context_v3(uuid,uuid,uuid,uuid,uuid,text,uuid[],boolean,integer) from public,anon,authenticated,service_role;

create function ai.solmind_record_explorer_context_exclusion_v3(
  p_actor_user_account_id uuid,p_user_session_id uuid,p_explorer_profile_id uuid,
  p_relationship_id uuid,p_conversation_id uuid,p_context_serialization text,p_context_source_ids uuid[],
  p_reply_choice boolean default false,p_utc_offset_minutes integer default null
) returns table(outcome text,excluded_entity_type text,excluded_entity_id uuid,audit_event_id uuid)
language plpgsql volatile security invoker set search_path='' set lock_timeout='2000ms' as $$
declare inspected record; event_id uuid;
begin
  select * into inspected from ai.solmind_inspect_explorer_context_v3(p_actor_user_account_id,p_user_session_id,
    p_explorer_profile_id,p_relationship_id,p_conversation_id,p_context_serialization,p_context_source_ids,p_reply_choice,
    p_utc_offset_minutes);
  if not found or inspected.outcome is null or inspected.outcome not in ('clear','blocked','unavailable') then
    raise exception 'solmind_explorer_source_unavailable'; end if;
  if inspected.outcome<>'blocked' and (inspected.excluded_entity_type is not null or inspected.excluded_entity_id is not null)
    then raise exception 'solmind_explorer_source_unavailable'; end if;
  if inspected.outcome='blocked' then
    if inspected.excluded_entity_type is null or inspected.excluded_entity_type not in ('private_note','trigger_observation','summary_revision')
      or inspected.excluded_entity_id is null then raise exception 'solmind_explorer_source_unavailable'; end if;
    insert into audit.audit_event(event_type,actor_user_account_id,actor_role_context,target_entity_type,target_entity_id,
      action,reason_code,event_summary,metadata,ip_address,user_agent)
    values('explorer_context_exclusion_violation',null,'system','ai_interaction_session',p_conversation_id,
      'deny','excluded_source_detected','Explorer context dispatch blocked.',pg_catalog.jsonb_build_object(
        'ai_interaction_session_id',p_conversation_id::text,'excluded_entity_type',inspected.excluded_entity_type,
        'excluded_entity_id',inspected.excluded_entity_id::text,'assembly_path','explorer_conversation_context_v1'),null,null)
    returning audit.audit_event.audit_event_id into event_id;
  end if;
  -- Root returns this non-raising refusal so the required event can COMMIT.
  -- There is intentionally no retry/deduplication claim before a send exists.
  return query select inspected.outcome::text,inspected.excluded_entity_type::text,
    inspected.excluded_entity_id::uuid,event_id;
exception when others then
  -- An audit insert failure is a failure, not a successful committed denial.
  raise exception 'solmind_explorer_source_unavailable';
end $$;
alter function ai.solmind_record_explorer_context_exclusion_v3(uuid,uuid,uuid,uuid,uuid,text,uuid[],boolean,integer) owner to postgres;
revoke all on function ai.solmind_record_explorer_context_exclusion_v3(uuid,uuid,uuid,uuid,uuid,text,uuid[],boolean,integer) from public,anon,authenticated,service_role;

-- ---------------------------------------------------------------------------
-- 6. The envelope check of the methodology binding. Restated from
-- 20261118000000_explorer_memory_saving.sql (its latest definition). Changes: the two
-- ordinary-reply key sets gain timeContext and their versions end in +time-v1.
-- ---------------------------------------------------------------------------
create or replace function methodology.serialized_methodology_valid(p_serialized text,p_version uuid,p_content text)
returns boolean language plpgsql immutable set search_path='' as $$
declare envelope json; subject json; keys text[];
begin
  if p_serialized is null or octet_length(p_serialized) not between 2 and 524288 or p_version is null or p_content is null
    then return false; end if;
  envelope:=p_serialized::json;
  if json_typeof(envelope) is distinct from 'object' then return false; end if;
  -- json preserves duplicate keys; jsonb would erase this evidence first.
  select array_agg(key order by key) into keys from json_each(envelope);
  -- Exactly three key sets, each tied to its own version: the existing envelope, the
  -- same envelope plus the saved Compass and Waypoint section (chat step slice S3) and the
  -- time section (message times), or that plus the memory section (memory step 2). The two
  -- ordinary-reply versions from before the time section are no longer accepted.
  if not coalesce((keys=array['actorRoleContext','aiRole','approvedContinuity','contractVersion','crisisBehavior',
        'currentSessionMessages','globalPolicy','immediateExplorerMessage','methodologyContext','outputRequirements',
        'roleBehavior','sessionContext']::text[]
      and envelope->>'contractVersion'='wi007-v0.1+onboarding-fields-v2')
    or (keys=array['actorRoleContext','aiRole','approvedContinuity','compassContext','contractVersion','crisisBehavior',
        'currentSessionMessages','globalPolicy','immediateExplorerMessage','methodologyContext','outputRequirements',
        'roleBehavior','sessionContext','timeContext']::text[]
      and envelope->>'contractVersion'='wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1')
    or (keys=array['actorRoleContext','aiRole','approvedContinuity','compassContext','contractVersion','crisisBehavior',
        'currentSessionMessages','globalPolicy','immediateExplorerMessage','memoryContext','methodologyContext',
        'outputRequirements','roleBehavior','sessionContext','timeContext']::text[]
      and envelope->>'contractVersion'='wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1+time-v1'),false)
    or json_typeof(envelope->'contractVersion') is distinct from 'string'
    or json_typeof(envelope->'aiRole') is distinct from 'string' or envelope->>'aiRole' is distinct from 'solmind_virtual_guide'
    or json_typeof(envelope->'actorRoleContext') is distinct from 'string' or envelope->>'actorRoleContext' is distinct from 'explorer'
    then return false; end if;
  subject:=envelope->'methodologyContext';
  if json_typeof(subject) is distinct from 'object' then return false; end if;
  select array_agg(key order by key) into keys from json_each(subject);
  return coalesce(keys=array['text','version']::text[] and json_typeof(subject->'text')='string'
    and json_typeof(subject->'version')='string' and subject->>'version'='methodology:'||p_version::text
    and subject->>'text'=p_content,false);
exception when others then return false;
end $$;
alter function methodology.serialized_methodology_valid(text,uuid,text) owner to postgres;
revoke all on function methodology.serialized_methodology_valid(text,uuid,text) from public,anon,authenticated,service_role;

-- ---------------------------------------------------------------------------
-- 7. Prepare. Restated from 20261118000000_explorer_memory_saving.sql (its latest definition),
-- same 40 arguments. The one change: the offset reported with the Send is passed to the wrapper.
-- ---------------------------------------------------------------------------
create or replace function public.solmind_prepare_explorer_conversation_turn_v3(
  p_actor_user_account_id uuid,p_user_session_id uuid,p_conversation_id uuid,
  p_operation_id uuid,p_expected_revision integer,p_message_id uuid,p_snapshot_id uuid,p_invocation_id uuid,
  p_body text,p_context_serialization text,p_context_fingerprint_sha256 text,p_context_source_ids uuid[],
  p_authorization_version text,p_intake_response_set_id uuid,p_methodology_context_pack_version_id uuid,
  p_prompt_version text,p_policy_version text,p_behavior_version text,p_crisis_version text,
  p_role_version text,p_instruction_version text,p_command_fingerprint text,p_logical_operation_id uuid,
  p_methodology_context_pack_id uuid,p_methodology_content_sha256 text,p_methodology_authorization_version text,
  p_protocol_version text,p_request_mode text,p_configuration_fingerprint text,p_fallback_policy_version text,
  p_model_policy_version text,p_trusted_response_version text,p_resource_policy_version text,
  p_expected_safety_version bigint,p_fallback_level smallint,p_fallback_minor_indicated boolean,p_model_name text,
  p_reply_choice boolean default false,
  p_time_zone text default null,p_utc_offset_minutes integer default null
) returns table(outcome text,conversation_state jsonb,dispatch_permitted boolean,policy_state jsonb)
language plpgsql volatile security definer set search_path='' set lock_timeout='2000ms' set statement_timeout='5000ms' as $$
declare a jsonb; e jsonb; st ai.explorer_conversation_state%rowtype; old_op ai.explorer_conversation_operation%rowtype;
  h text; h_legacy text; ids uuid[]; mode text; ctx json; inspected record; n integer; ts timestamptz; g jsonb;
  v_contract constant text:='virtual-guide-predispatch-evidence.v3';
begin
  perform ai.solmind_private_owner_lock_v3(p_actor_user_account_id);
  if p_reply_choice is null or p_user_session_id is null or p_conversation_id is null or p_operation_id is null or p_message_id is null
    or p_snapshot_id is null or p_invocation_id is null or p_logical_operation_id is null
    or p_expected_revision is null or p_expected_revision<0 or p_expected_safety_version is null or p_expected_safety_version<0
    or p_protocol_version is distinct from 'explorer-safety-reply.v2'
    or p_request_mode is null or p_request_mode not in ('classification_and_reply','classification_only')
    or p_fallback_level is null or p_fallback_level not between 0 and 4 or p_fallback_minor_indicated is null
    or p_model_name is null or not ai.solmind_openai_model_name_valid(p_model_name)
    or not ai.solmind_conversation_text_valid(p_body,8192,false)
    or p_configuration_fingerprint is null or p_configuration_fingerprint !~ '^[0-9A-F]{64}$'
    or p_command_fingerprint is null or p_command_fingerprint !~ '^[0-9A-F]{64}$'
    or p_context_serialization is null or octet_length(p_context_serialization) not between 2 and 524288
    or p_context_fingerprint_sha256 is null or p_context_fingerprint_sha256 !~ '^[0-9A-F]{64}$'
    or p_authorization_version is null or p_authorization_version !~ '^AV3:[0-9A-F]{64}$'
    or p_context_fingerprint_sha256 is distinct from upper(encode(extensions.digest(convert_to(p_context_serialization,'UTF8'),'sha256'),'hex'))
    or p_intake_response_set_id is null or p_methodology_context_pack_id is null or p_methodology_context_pack_version_id is null
    or p_methodology_content_sha256 is null or p_methodology_content_sha256 !~ '^[0-9A-F]{64}$'
    or p_methodology_authorization_version is null or p_methodology_authorization_version !~ '^MV1:[0-9A-F]{64}$'
    or p_context_source_ids is null or cardinality(p_context_source_ids) not between 3 and 600
    -- The Explorer's time zone and offset (memory step 2): optional, validated, in no fingerprint.
    or (p_time_zone is not null and (char_length(p_time_zone) not between 1 and 64
      or p_time_zone collate "C" !~ '^[A-Za-z0-9_+/-]+$'))
    or (p_utc_offset_minutes is not null and p_utc_offset_minutes not between -840 and 840)
    or array_position(p_context_source_ids,null) is not null
    or exists(select 1 from unnest(array[p_prompt_version,p_policy_version,p_behavior_version,p_crisis_version,
      p_role_version,p_instruction_version,p_fallback_policy_version,p_model_policy_version,
      p_trusted_response_version,p_resource_policy_version]) as versions(version)
      where version is null or version !~ '^[A-Za-z0-9][A-Za-z0-9._:-]{0,63}$')
    then raise exception 'solmind_explorer_private_invalid_input'; end if;
  select array_agg(distinct x order by x) into ids from unnest(p_context_source_ids) as sources(x);
  if ids is distinct from p_context_source_ids or not(p_message_id=any(ids))
    or not(p_intake_response_set_id=any(ids)) or not(p_methodology_context_pack_version_id=any(ids))
    then raise exception 'solmind_explorer_private_invalid_input'; end if;
  h_legacy:=methodology.hash_json(jsonb_build_array(p_actor_user_account_id,p_user_session_id,p_conversation_id,
    p_operation_id,p_expected_revision,p_message_id,p_snapshot_id,p_invocation_id,p_body,p_context_fingerprint_sha256,ids,
    p_authorization_version,p_intake_response_set_id,p_methodology_context_pack_version_id,p_prompt_version,p_policy_version,
    p_behavior_version,p_crisis_version,p_role_version,p_instruction_version,p_command_fingerprint,p_logical_operation_id,
    p_methodology_context_pack_id,p_methodology_content_sha256,p_methodology_authorization_version,p_protocol_version,
    p_request_mode,p_configuration_fingerprint,p_fallback_policy_version,p_model_policy_version,p_trusted_response_version,
    p_resource_policy_version,p_expected_safety_version,p_fallback_level,p_fallback_minor_indicated));
  h:=methodology.hash_json(jsonb_build_array('explorer-model-binding.v1',h_legacy,p_model_name));
  -- Preserve false/absent replay identities; a claimed tap is part of exact intent,
  -- even if its label is stale or this turn is classification_only.
  if p_reply_choice then h:=methodology.hash_json(jsonb_build_array('explorer-reply-choice.v1',h,true)); end if;
  a:=ai.solmind_private_owned_authority_v3(p_actor_user_account_id,p_user_session_id,p_conversation_id);
  select x.* into st from ai.explorer_conversation_state x where x.conversation_id=p_conversation_id for update;
  if not found or st.actor_user_account_id is distinct from p_actor_user_account_id
    then raise exception 'solmind_explorer_private_denied'; end if;
  select x.* into old_op from ai.explorer_conversation_operation x
    where x.actor_user_account_id=p_actor_user_account_id and x.operation_id=p_operation_id for update;
  if found then
    if old_op.kind is distinct from 'send' or old_op.conversation_id is distinct from p_conversation_id
      or old_op.application_session_id is distinct from p_user_session_id
      or (old_op.model_name is not null and old_op.model_name is distinct from p_model_name)
      or (old_op.model_name is null and (p_model_name is distinct from 'gpt-5.6-luna' or p_reply_choice))
      or old_op.request_fingerprint is distinct from (case when old_op.model_name is null then h_legacy else h end)
      or old_op.command_fingerprint is distinct from p_command_fingerprint
      or old_op.safety_protocol_version is distinct from p_protocol_version
      then raise exception 'solmind_explorer_private_operation_conflict'; end if;
    -- Exact persisted request first: no current methodology/source collection or
    -- changed version enrichment, and never another dispatch permission.
    if (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp()
      then raise exception 'solmind_explorer_private_denied'; end if;
    return query select 'exact_replay'::text,ai.solmind_conversation_state_json(p_conversation_id),false,
      ai.solmind_private_policy_v3(p_conversation_id); return;
  end if;
  if st.revision is distinct from p_expected_revision or st.pending_operation_id is not null then
    return query select 'stale_revision'::text,null::jsonb,false,ai.solmind_private_policy_v3(p_conversation_id); return;
  end if;
  if ai.solmind_private_policy_v3(p_conversation_id)->'known' is distinct from 'true'::jsonb
    then raise exception 'solmind_explorer_private_legacy_unknown'; end if;
  -- Product hard stops, early: a paused Send is refused before any observation or message is stored. The
  -- four hard-stop settings are taken first, in key order, before the clock is read for the check.
  perform s.setting_key from core.application_setting s
    where s.setting_key in ('explorer_ai_use_automatic_lifts_per_month','explorer_ai_use_automatic_lifts_per_week',
      'explorer_ai_use_individual_daily_call_limit','explorer_ai_use_shared_daily_calls_per_active_explorer')
    order by s.setting_key for share;
  g:=ai.solmind_explorer_ai_use_gate_v1(p_actor_user_account_id,p_conversation_id,clock_timestamp(),'check');
  if (g->>'allowed')::boolean is not true then
    return query select 'paused'::text,null::jsonb,false,ai.solmind_private_policy_v3(p_conversation_id); return;
  end if;
  perform ai.solmind_store_private_observation_v3(p_conversation_id,p_user_session_id,p_logical_operation_id,
    p_command_fingerprint,p_fallback_policy_version,p_model_policy_version,p_fallback_level,p_fallback_minor_indicated,
    null,null,null);
  select x.* into st from ai.explorer_conversation_state x where x.conversation_id=p_conversation_id;
  mode:=case when st.restricted_level is not null or st.adult_reflection_stopped or p_fallback_level>=3
    or p_fallback_minor_indicated then 'classification_only' else 'classification_and_reply' end;
  if st.safety_version is distinct from p_expected_safety_version or p_request_mode is distinct from mode then
    return query select 'stale_policy'::text,null::jsonb,false,ai.solmind_private_policy_v3(p_conversation_id); return;
  end if;
  if a->>'authorizationVersion' is distinct from p_authorization_version
    or (a->'onboarding'->>'responseId')::uuid is distinct from p_intake_response_set_id
    then raise exception 'solmind_explorer_private_denied'; end if;
  e:=methodology.resolve_effective(p_methodology_context_pack_id,(a->>'guideId')::uuid);
  if (e->>'versionId')::uuid is distinct from p_methodology_context_pack_version_id
    or e->>'contentSha256' is distinct from p_methodology_content_sha256
    or e->>'methodologyAuthorizationVersion' is distinct from p_methodology_authorization_version
    or not methodology.serialized_methodology_valid(p_context_serialization,p_methodology_context_pack_version_id,e->>'contentMarkdown')
    then raise exception 'solmind_explorer_private_denied'; end if;
  ctx:=p_context_serialization::json;
  if ctx->'immediateExplorerMessage'->>'messageId' is distinct from p_message_id::text
    or ctx->'immediateExplorerMessage'->>'content' is distinct from p_body
    or ctx->'globalPolicy'->>'version' is distinct from p_policy_version
    or ctx->'roleBehavior'->>'version' is distinct from p_behavior_version
    or ctx->'crisisBehavior'->>'version' is distinct from p_crisis_version
    then raise exception 'solmind_explorer_private_denied'; end if;
  -- The source owner locks all covered tables NOWAIT before its fresh scan.
  -- Its blocked audit MUST survive: return rather than throw after that row.
  select x.* into inspected from ai.solmind_record_explorer_context_exclusion_v3(
    p_actor_user_account_id,p_user_session_id,(a->>'explorerId')::uuid,(a->>'relationshipId')::uuid,
    p_conversation_id,p_context_serialization,ids,p_reply_choice,p_utc_offset_minutes) x;
  if not found or inspected.outcome is null or inspected.outcome not in ('clear','blocked','unavailable')
    then raise exception 'solmind_explorer_private_unavailable'; end if;
  if inspected.outcome<>'clear' then
    return query select inspected.outcome::text,null::jsonb,false,null::jsonb; return;
  end if;
  -- Memory step 2, round 8: the outstanding requests of this conversation (stops that name no note and
  -- could not be recorded) are tried again here, after the context has passed the inspector, three at
  -- most. A refusal, the ceiling or an ordinary error (a lock time-out included) leaves the request
  -- waiting and does not fail this step. A time limit or a cancel request during a retry is not
  -- caught: this step then fails as a whole, as for a time limit anywhere else in it, nothing of this
  -- Send is saved, and the outstanding requests stay outstanding and in force. The context of this
  -- Send still lists them as outstanding; from the next read the recorded ones are stops.
  perform ai.solmind_memory_retry_outstanding_v1(p_actor_user_account_id,p_conversation_id);
  select count(*)::integer into n from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id;
  if n>98 then return query select 'unavailable'::text,null::jsonb,false,null::jsonb; return; end if;
  -- Product hard stops, final: the four hard-stop settings (already held since the early check), then the
  -- one shared lock, and only then read the clock, so after any wait the day, the count and this Send's
  -- saved times all come from one moment. Each Send prepared here counts once; a stop reached by this
  -- Send is recorded with it.
  perform s.setting_key from core.application_setting s
    where s.setting_key in ('explorer_ai_use_automatic_lifts_per_month','explorer_ai_use_automatic_lifts_per_week',
      'explorer_ai_use_individual_daily_call_limit','explorer_ai_use_shared_daily_calls_per_active_explorer')
    order by s.setting_key for share;
  perform pg_advisory_xact_lock(hashtextextended('solmind:explorer-ai-use-shared:v1',0));
  ts:=clock_timestamp();
  g:=ai.solmind_explorer_ai_use_gate_v1(p_actor_user_account_id,p_conversation_id,ts,'final');
  if (g->>'allowed')::boolean is not true then
    return query select 'paused'::text,null::jsonb,false,ai.solmind_private_policy_v3(p_conversation_id); return;
  end if;
  insert into ai.ai_interaction_message(ai_interaction_message_id,ai_interaction_session_id,sequence_number,
    sender_type,sender_user_account_id,sender_role_context,content_text,created_at)
    values(p_message_id,p_conversation_id,n+1,'user',p_actor_user_account_id,'explorer',p_body,ts);
  insert into ai.ai_context_snapshot(ai_context_snapshot_id,ai_interaction_session_id,ai_interaction_message_id,
    prompt_version,methodology_context_pack_version_id,actor_user_account_id,explorer_profile_id,
    guide_explorer_relationship_id,authorization_version,active_required_consent_document_ids,context_source_ids,
    context_fingerprint_sha256,evidence_contract_version,application_session_id,immediate_message_id,
    organization_id,practice_id,solmind_policy_version,ai_behavior_version,crisis_policy_version,
    role_policy_version,instruction_version,intake_response_set_id,related_prior_session_ids,created_at,
    explorer_safety_protocol_version,explorer_safety_request_mode,explorer_configuration_fingerprint,
    fallback_policy_version,model_policy_version,trusted_response_version,resource_policy_version)
    values(p_snapshot_id,p_conversation_id,p_message_id,p_prompt_version,p_methodology_context_pack_version_id,
      p_actor_user_account_id,(a->>'explorerId')::uuid,(a->>'relationshipId')::uuid,p_authorization_version,
      array(select jsonb_array_elements_text(a->'requiredConsentDocumentIds')::uuid),ids,
      p_context_fingerprint_sha256,v_contract,p_user_session_id,p_message_id,(a->>'organizationId')::uuid,
      (a->>'practiceId')::uuid,p_policy_version,p_behavior_version,p_crisis_version,p_role_version,p_instruction_version,
      p_intake_response_set_id,array[]::uuid[],ts,p_protocol_version,p_request_mode,p_configuration_fingerprint,
      p_fallback_policy_version,p_model_policy_version,p_trusted_response_version,p_resource_policy_version);
  insert into ai.ai_model_invocation(ai_model_invocation_id,ai_interaction_session_id,provider_name,model_name,
    prompt_version,logical_operation_id,ai_context_snapshot_id,dispatch_contract_version,started_at)
    values(p_invocation_id,p_conversation_id,'openai',p_model_name,p_prompt_version,p_logical_operation_id,p_snapshot_id,v_contract,ts);
  insert into ai.explorer_conversation_operation(actor_user_account_id,operation_id,application_session_id,
    conversation_id,kind,request_fingerprint,command_fingerprint,initial_revision,status,message_id,snapshot_id,invocation_id,
    logical_operation_id,safety_protocol_version,safety_request_mode,configuration_fingerprint,fallback_observation_fingerprint,
    fallback_policy_version,model_policy_version,trusted_response_version,resource_policy_version,model_name,created_at,
    explorer_time_zone,explorer_utc_offset_minutes)
    values(p_actor_user_account_id,p_operation_id,p_user_session_id,p_conversation_id,'send',h,p_command_fingerprint,
      p_expected_revision,'started',p_message_id,p_snapshot_id,p_invocation_id,p_logical_operation_id,
      p_protocol_version,p_request_mode,p_configuration_fingerprint,
      methodology.hash_json(jsonb_build_array('explorer-fallback-observation.v1',p_user_session_id,p_conversation_id,
        p_logical_operation_id,p_command_fingerprint,p_configuration_fingerprint,p_fallback_policy_version,
        p_model_policy_version,p_fallback_level,p_fallback_minor_indicated)),p_fallback_policy_version,
      p_model_policy_version,p_trusted_response_version,p_resource_policy_version,p_model_name,ts,
      p_time_zone,p_utc_offset_minutes);
  insert into methodology.explorer_methodology_binding(ai_context_snapshot_id,methodology_context_pack_id,
    methodology_context_pack_version_id,content_sha256,methodology_authorization_version,created_at)
    values(p_snapshot_id,p_methodology_context_pack_id,p_methodology_context_pack_version_id,p_methodology_content_sha256,
      p_methodology_authorization_version,ts);
  perform ai.solmind_store_private_observation_v3(p_conversation_id,p_user_session_id,p_logical_operation_id,
    p_command_fingerprint,p_fallback_policy_version,p_model_policy_version,p_fallback_level,p_fallback_minor_indicated,
    p_invocation_id,null,null);
  insert into audit.audit_event(event_type,actor_user_account_id,actor_role_context,target_entity_type,
    target_entity_id,action,reason_code,event_summary,metadata)
    values('ai_context_snapshot_created',p_actor_user_account_id,'explorer','ai_context_snapshot',p_snapshot_id,
      'create','pre_dispatch_snapshot_created','Virtual Guide context snapshot created before provider dispatch.',
      jsonb_build_object('contract_version',v_contract,'operation_id',p_logical_operation_id::text,
        'role_context','explorer','session_id',p_conversation_id::text)),
    ('ai_model_invocation_started',p_actor_user_account_id,'explorer','ai_model_invocation',p_invocation_id,
      'start','pre_dispatch_invocation_started','Virtual Guide model invocation started before provider dispatch.',
      jsonb_build_object('context_snapshot_id',p_snapshot_id::text,'contract_version',v_contract,
        'model_name',p_model_name,'operation_id',p_logical_operation_id::text,'provider_name','openai',
        'request_status','started','role_context','explorer','session_id',p_conversation_id::text));
  update ai.explorer_conversation_state set revision=revision+1,pending_operation_id=p_operation_id
    where conversation_id=p_conversation_id;
  update ai.ai_interaction_session set last_activity_at=ts where ai_interaction_session_id=p_conversation_id;
  if (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp()
    then raise exception 'solmind_explorer_private_denied'; end if;
  return query select 'ok'::text,ai.solmind_conversation_state_json(p_conversation_id),true,
    ai.solmind_private_policy_v3(p_conversation_id);
end $$;
alter function public.solmind_prepare_explorer_conversation_turn_v3(uuid,uuid,uuid,uuid,integer,uuid,uuid,uuid,text,text,text,uuid[],text,uuid,uuid,text,text,text,text,text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,bigint,smallint,boolean,text,boolean,text,integer) owner to postgres;
revoke all on function public.solmind_prepare_explorer_conversation_turn_v3(uuid,uuid,uuid,uuid,integer,uuid,uuid,uuid,text,text,text,uuid[],text,uuid,uuid,text,text,text,text,text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,bigint,smallint,boolean,text,boolean,text,integer) from public,anon,authenticated,service_role;
grant execute on function public.solmind_prepare_explorer_conversation_turn_v3(uuid,uuid,uuid,uuid,integer,uuid,uuid,uuid,text,text,text,uuid[],text,uuid,uuid,text,text,text,text,text,text,text,uuid,uuid,text,text,text,text,text,text,text,text,text,bigint,smallint,boolean,text,boolean,text,integer) to service_role;

-- The memory and time functions are internal: owned by postgres, callable by no API role.
alter function ai.solmind_time_set_down_local_date_v1(uuid) owner to postgres;
alter function ai.solmind_memory_evidence_v1(uuid,uuid) owner to postgres;
alter function ai.solmind_memory_context_v1(jsonb,jsonb) owner to postgres;
alter function ai.solmind_time_context_v1(jsonb,jsonb,text,integer) owner to postgres;
revoke all on function ai.solmind_time_set_down_local_date_v1(uuid) from public,anon,authenticated,service_role;
revoke all on function ai.solmind_memory_evidence_v1(uuid,uuid) from public,anon,authenticated,service_role;
revoke all on function ai.solmind_memory_context_v1(jsonb,jsonb) from public,anon,authenticated,service_role;
revoke all on function ai.solmind_time_context_v1(jsonb,jsonb,text,integer) from public,anon,authenticated,service_role;

comment on function ai.solmind_time_set_down_local_date_v1(uuid) is
  'Message times: the Explorer''s local date (YYYY-MM-DD) of the latest open set-down of a "not now" stop''s topic, from the offset saved with the Send that carried the Explorer''s message; null when unknown. Internal; no API role may call it.';
comment on function ai.solmind_memory_evidence_v1(uuid,uuid) is
  'Memory step 2: what the read gives the application about one conversation''s memory. Since message times each stop also carries setDownLocalDate. The evidence stays on the server. Internal; no API role may call it.';
comment on function ai.solmind_memory_context_v1(jsonb,jsonb) is
  'Memory step 2: the memory section explorer-memory-context.v1 that goes with the evidence. A stop''s identity and its setDownLocalDate are removed. Internal; no API role may call it.';
comment on function ai.solmind_time_context_v1(jsonb,jsonb,text,integer) is
  'Message times: the time section explorer-time-context.v1 (each supplied message''s saved time, the immediate time, the thirty-minute yes or no, each open not-now stop''s earlier-day answer). Carries no time zone, offset or local time. Internal; no API role may call it.';
comment on function ai.solmind_inspect_explorer_context_v3(uuid,uuid,uuid,uuid,uuid,text,uuid[],boolean,integer) is
  'Rebuilds an Explorer context from the saved rows and refuses any difference. Since message times the ninth argument is the offset reported with the Send, used only for the time section''s earlier-day answers; the immediate time must lie no more than 120 seconds ahead of and 600 seconds behind the database clock. Invoker-only, empty search path, no API grants.';
comment on function ai.solmind_record_explorer_context_exclusion_v3(uuid,uuid,uuid,uuid,uuid,text,uuid[],boolean,integer) is
  'Calls the inspector and records a blocked context in the audit log. Since message times the ninth argument, the offset reported with the Send, is passed on. Invoker-only, empty search path, no API grants.';

-- One inspector and one wrapper, each with nine arguments; prepare still has 40; nothing new is
-- a SECURITY DEFINER function or open to an API role.
do $$
declare r record; role_name text;
begin
  if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='ai' and p.proname='solmind_inspect_explorer_context_v3')<>1
    or not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='ai' and p.proname='solmind_inspect_explorer_context_v3'
        and p.pronargs=9 and p.proargnames[9]='p_utc_offset_minutes' and not p.prosecdef)
    or (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='ai' and p.proname='solmind_record_explorer_context_exclusion_v3')<>1
    or not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='ai' and p.proname='solmind_record_explorer_context_exclusion_v3'
        and p.pronargs=9 and p.proargnames[9]='p_utc_offset_minutes' and not p.prosecdef)
    or not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='solmind_prepare_explorer_conversation_turn_v3'
        and p.pronargs=40 and p.proargnames[40]='p_utc_offset_minutes' and p.prosecdef)
    then raise exception 'solmind_explorer_private_migration_identity'; end if;
  for r in select p.oid,p.prosecdef from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='ai' and p.proname in ('solmind_time_set_down_local_date_v1','solmind_memory_evidence_v1',
      'solmind_memory_context_v1','solmind_time_context_v1','solmind_inspect_explorer_context_v3',
      'solmind_record_explorer_context_exclusion_v3') loop
    if r.prosecdef or has_function_privilege('public',r.oid,'EXECUTE') then
      raise exception 'solmind_explorer_private_migration_acl'; end if;
    foreach role_name in array array['anon','authenticated','service_role'] loop
      if has_function_privilege(role_name,r.oid,'EXECUTE') then
        raise exception 'solmind_explorer_private_migration_acl'; end if;
    end loop;
  end loop;
end $$;
commit;
