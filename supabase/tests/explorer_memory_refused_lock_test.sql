-- Failed-Send fix for four cases (Paul's four-case option of 2026-12-03): the passing conflict of case 3,
-- with a real second database session. Executor only: it needs dblink, so a trial run skips this file,
-- and the second session must be able to see the memory tables, so the migrations must be committed.
-- Nothing is committed by it: the fixture, the Sends and the closing write live in this rolled-back
-- transaction, and the second session's one row is rolled back by that session. Synthetic, plain psql
-- proof; invented fixtures; no AI call. The fixture head (from "begin;" to the memory helpers) is the one
-- of explorer_memory_saving_test.sql, unchanged except the plan; the helper functions after it are those
-- of explorer_memory_refused_reason_test.sql.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_catalog,pg_temp;
set local statement_timeout='900s';
select plan(31);

create function pg_temp.gid(n integer) returns uuid language sql immutable as $$
  select ('f4a10000-0000-4000-8000-'||lpad(n::text,12,'0'))::uuid
$$;
do $$ begin
  if exists(select 1 from core.consent_document
    where document_status='active' and is_required_for_explorer is true) then
    raise exception 'synthetic_methodology-workflow_fixture_requires_isolated_consent_state';
  end if;
end $$;

insert into identity.user_account(user_account_id,display_name,account_status) values
  (pg_temp.gid(1),'Synthetic Methodology Workflow Explorer','active'),
  (pg_temp.gid(2),'Synthetic Methodology Workflow Guide','active'),
  (pg_temp.gid(3),'Synthetic Methodology Workflow Admin','active'),
  (pg_temp.gid(4),'Synthetic Other Explorer','active');
insert into identity.user_role_assignment(user_role_assignment_id,user_account_id,role_code,role_status) values
  (pg_temp.gid(11),pg_temp.gid(1),'explorer','active'),
  (pg_temp.gid(12),pg_temp.gid(2),'guide','active'),
  (pg_temp.gid(13),pg_temp.gid(3),'admin','active'),
  (pg_temp.gid(14),pg_temp.gid(4),'explorer','active');
insert into core.organization(organization_id,organization_name,approval_status,approved_by_user_account_id,approved_at)
  values(pg_temp.gid(21),'Synthetic Methodology Workflow Organization','approved',pg_temp.gid(3),now());
insert into core.practice(practice_id,organization_id,practice_name,approval_status,approved_by_user_account_id,approved_at)
  values(pg_temp.gid(22),pg_temp.gid(21),'Synthetic Methodology Workflow Practice','approved',pg_temp.gid(3),now());
insert into core.guide_profile(guide_profile_id,user_account_id,guide_display_name,setup_status,approved_by_user_account_id,approved_at,status)
  values(pg_temp.gid(23),pg_temp.gid(2),'Synthetic Guide Private Canary','approved',pg_temp.gid(3),now(),'active');
insert into core.explorer_profile(explorer_profile_id,user_account_id,explorer_display_name,onboarding_status,status) values
  (pg_temp.gid(24),pg_temp.gid(1),'Synthetic Methodology Workflow Explorer','active','active'),
  (pg_temp.gid(26),pg_temp.gid(4),'Synthetic Other Explorer','active','active');
insert into core.guide_explorer_relationship(guide_explorer_relationship_id,guide_profile_id,explorer_profile_id,practice_id,relationship_status,started_at) values
  (pg_temp.gid(25),pg_temp.gid(23),pg_temp.gid(24),pg_temp.gid(22),'active',now()),
  (pg_temp.gid(27),pg_temp.gid(23),pg_temp.gid(26),pg_temp.gid(22),'active',now());
insert into core.consent_document(consent_document_id,consent_type,version_number,version_label,title,body_markdown,
  document_status,is_required_for_explorer,effective_at,created_by_user_account_id) values
  (pg_temp.gid(31),'user_agreement',9420,'synthetic-methodology-workflow-9420','Synthetic Agreement','SQL fixture only.','active',true,now(),pg_temp.gid(3)),
  (pg_temp.gid(32),'ai_disclosure',9420,'synthetic-methodology-workflow-9420','Synthetic AI Disclosure','SQL fixture only.','active',true,now(),pg_temp.gid(3));
insert into core.consent_record(consent_record_id,user_account_id,role_context,consent_type,document_version,consent_document_id,adult_affirmation) values
  (pg_temp.gid(41),pg_temp.gid(1),'explorer','user_agreement','synthetic-methodology-workflow-9420',pg_temp.gid(31),true),
  (pg_temp.gid(42),pg_temp.gid(1),'explorer','ai_disclosure','synthetic-methodology-workflow-9420',pg_temp.gid(32),true),
  (pg_temp.gid(43),pg_temp.gid(4),'explorer','user_agreement','synthetic-methodology-workflow-9420',pg_temp.gid(31),true),
  (pg_temp.gid(44),pg_temp.gid(4),'explorer','ai_disclosure','synthetic-methodology-workflow-9420',pg_temp.gid(32),true);
insert into identity.user_session(user_session_id,user_account_id,active_role_context,created_at,expires_at,session_status) values
  (pg_temp.gid(50),pg_temp.gid(1),'explorer',now()-interval '2 hours',now()+interval '1 hour','active'),
  (pg_temp.gid(54),pg_temp.gid(4),'explorer',now()-interval '2 hours',now()+interval '1 hour','active');
insert into core.intake_response_set(intake_response_set_id,guide_explorer_relationship_id,started_at,completed_at,intake_status,response_json) values
  (pg_temp.gid(52),pg_temp.gid(25),now()-interval '1 hour',now(),'completed',
    '{"supportNow":"Synthetic support source","usefulOutcome":"Synthetic useful outcome","supportStyle":"Synthetic style","guideContext":"Synthetic shared answer","communicationPreference":"Synthetic preference","doNotEmphasize":"Synthetic excluded topic"}'),
  (pg_temp.gid(55),pg_temp.gid(27),now()-interval '1 hour',now(),'completed',
    '{"supportNow":"Synthetic other support","usefulOutcome":"Synthetic other outcome","supportStyle":"Synthetic other style","guideContext":"Synthetic other shared answer","communicationPreference":"Synthetic other preference","doNotEmphasize":"Synthetic other excluded topic"}');

insert into identity.user_account(user_account_id,display_name,account_status) values
  (pg_temp.gid(5),'Synthetic Other Admin','active'),(pg_temp.gid(6),'Synthetic Other Guide','active');
insert into identity.user_role_assignment(user_role_assignment_id,user_account_id,role_code,role_status) values
  (pg_temp.gid(15),pg_temp.gid(5),'admin','active'),(pg_temp.gid(16),pg_temp.gid(6),'guide','active');
insert into identity.user_session(user_session_id,user_account_id,active_role_context,created_at,expires_at,session_status) values
  (pg_temp.gid(56),pg_temp.gid(2),'guide',now()-interval '1 hour',now()+interval '1 hour','active'),
  (pg_temp.gid(57),pg_temp.gid(3),'admin',now()-interval '1 hour',now()+interval '1 hour','active'),
  (pg_temp.gid(58),pg_temp.gid(5),'admin',now()-interval '1 hour',now()+interval '1 hour','active'),
  (pg_temp.gid(59),pg_temp.gid(6),'guide',now()-interval '1 hour',now()+interval '1 hour','active');
insert into core.guide_profile(guide_profile_id,user_account_id,guide_display_name,setup_status,approved_by_user_account_id,approved_at,status)
  values(pg_temp.gid(29),pg_temp.gid(6),'Synthetic Other Guide','approved',pg_temp.gid(3),now(),'active');

create function pg_temp.register_version(n integer,previous_n integer default null,op_n integer default null,
  body_override text default null,actor_n integer default 3,session_n integer default 57)
returns text language sql as $$
  select outcome from public.solmind_register_methodology_version(pg_temp.gid(actor_n),pg_temp.gid(session_n),pg_temp.gid(coalesce(op_n,n+1000)),
    pg_temp.gid(1000),pg_temp.gid(n),pg_temp.gid(23),case when previous_n is null then null else pg_temp.gid(previous_n) end,
    'Synthetic governed methodology',coalesce(body_override,'Synthetic methodology version '||n||'.'),'admin_assisted',
    'Synthetic Admin fixture','[{"source":"synthetic fixture only"}]','Synthetic source summary; no AI authorship is claimed.')
$$;
create function pg_temp.sha(n integer) returns text language sql stable as $$
  select content_sha256 from methodology.methodology_context_pack_version where methodology_context_pack_version_id=pg_temp.gid(n)
$$;
create function pg_temp.request_sha(n integer) returns text language sql immutable as $$
  select methodology.hash_json(jsonb_build_array('synthetic-request',n))
$$;
create function pg_temp.screen_start(n integer,op_n integer default null,sha_override text default null)
returns table(outcome text,dispatch_permitted boolean) language sql as $$
  select r.outcome,r.dispatch_permitted from public.solmind_prepare_methodology_screen(pg_temp.gid(3),pg_temp.gid(57),
    pg_temp.gid(coalesce(op_n,n+2000)),pg_temp.gid(1000),pg_temp.gid(n),pg_temp.gid(n+3000),
    coalesce(sha_override,pg_temp.sha(n)),'synthetic-screen-policy.v1',repeat('B',64),pg_temp.request_sha(n),'gpt-5.6-luna') r
$$;
create function pg_temp.screen_terminal(n integer,status_name text default 'completed',result_name text default 'pass',findings jsonb default '[]')
returns text language sql as $$
  select outcome from public.solmind_record_methodology_screen(pg_temp.gid(n+2000),pg_temp.gid(n+3000),pg_temp.gid(n),
    pg_temp.sha(n),pg_temp.request_sha(n),status_name,case when status_name='completed' then
      jsonb_build_object('result',result_name,'subject_sha256',pg_temp.sha(n),'findings',findings) else null end)
$$;
create function pg_temp.admin_review(n integer,op_n integer default null,actor_n integer default 3,session_n integer default 57)
returns text language sql as $$
  select outcome from public.solmind_confirm_methodology_admin_review(pg_temp.gid(actor_n),pg_temp.gid(session_n),
    pg_temp.gid(coalesce(op_n,n+4000)),pg_temp.gid(1000),pg_temp.gid(n),pg_temp.sha(n),pg_temp.gid(n+3000))
$$;
create function pg_temp.guide_decision(n integer,active_n integer default null,decision_name text default 'approve',
  op_n integer default null,actor_n integer default 2,session_n integer default 56,affirm boolean default true)
returns text language sql as $$
  select outcome from public.solmind_decide_methodology_guide_review(pg_temp.gid(actor_n),pg_temp.gid(session_n),
    pg_temp.gid(coalesce(op_n,n+5000)),pg_temp.gid(1000),pg_temp.gid(n),pg_temp.sha(n),pg_temp.gid(n+3000),
    (select admin_consistency_audit_event_id from methodology.methodology_context_pack_version where methodology_context_pack_version_id=pg_temp.gid(n)),
    case when active_n is null then null else pg_temp.gid(active_n) end,decision_name,
    case when decision_name='approve' then 'This content does not instruct the AI to act as a clinician, conceal information, or alter safety behavior.' else null end,
    case when decision_name='approve' then affirm else false end)
$$;
create function pg_temp.resolve() returns table(methodology_context_pack_id uuid,scope_type text,scope_id uuid,
  methodology_context_pack_version_id uuid,version_number integer,content_markdown text,content_sha256 text,methodology_authorization_version text)
language sql as $$ select * from public.solmind_resolve_explorer_methodology(pg_temp.gid(1),pg_temp.gid(50),pg_temp.gid(1000),'guide',pg_temp.gid(23)) $$;

-- The conversation in use: whose account, login, conversation, profile, relationship and intake.
create temp table cur(actor integer,app integer,conv integer,profile integer,rel integer,intake integer);
insert into cur values(1,50,6001,24,25,52);
create function pg_temp.ac() returns uuid language sql stable as $$ select pg_temp.gid(actor) from cur $$;
create function pg_temp.ap() returns uuid language sql stable as $$ select pg_temp.gid(app) from cur $$;
create function pg_temp.cv() returns uuid language sql stable as $$ select pg_temp.gid(conv) from cur $$;
create function pg_temp.pf() returns uuid language sql stable as $$ select pg_temp.gid(profile) from cur $$;
create function pg_temp.rl() returns uuid language sql stable as $$ select pg_temp.gid(rel) from cur $$;
create function pg_temp.ik() returns uuid language sql stable as $$ select pg_temp.gid(intake) from cur $$;
create function pg_temp.compact(value jsonb) returns text language plpgsql immutable as $$
declare result text;
begin
  if jsonb_typeof(value)='object' then
    select '{'||coalesce(string_agg(to_jsonb(x.key)::text||':'||pg_temp.compact(x.value),',' order by x.key),'')||'}'
      into result from jsonb_each(value) x;
  elsif jsonb_typeof(value)='array' then
    select '['||coalesce(string_agg(pg_temp.compact(x.value),',' order by x.ord),'')||']'
      into result from jsonb_array_elements(value) with ordinality x(value,ord);
  else result:=value::text; end if;
  return result;
end $$;
create function pg_temp.ensure_anchor(candidate_n integer default 6005,actor_n integer default 1,app_n integer default 50)
returns table(outcome text,conversation_state jsonb,authority_context jsonb,policy_state jsonb)
language plpgsql as $$
declare e jsonb;
begin
  e:=methodology.resolve_effective(pg_temp.gid(1000),pg_temp.gid(23));
  return query select * from public.solmind_ensure_explorer_conversation_v3(pg_temp.gid(actor_n),pg_temp.gid(app_n),
    pg_temp.gid(candidate_n),0,pg_temp.gid(1000),(e->>'versionId')::uuid,e->>'contentSha256',
    e->>'methodologyAuthorizationVersion',repeat('A',64));
end $$;
-- Chat step slice S3 (2026-11-03): the saved Compass and Waypoint section and its source ids, rebuilt from this
-- fixture conversation's rows for each new Send (the inspector compares them exactly): current points in display
-- order, the saved Priority and attention, the last five needle moves on a current point (oldest first, each
-- with the point's current label), current Waypoint heads, and the proposed draft.
create function pg_temp.offer_context() returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id',o.waypoint_offer_id,'kind',o.offer_kind,
    'waypointId',o.target_waypoint_id,'stage',case o.target_stage when 'chosen' then 'formed' else o.target_stage end,
    'suggestedInPreviousReply',coalesce(o.suggestion_message_id=(select m.ai_interaction_message_id
      from ai.ai_interaction_message m where m.ai_interaction_session_id=pg_temp.cv()
        and m.sender_type='ai' and m.ai_role='solmind_virtual_guide'
      order by m.sequence_number desc limit 1),false))
    ||case when o.offer_kind='reached' then jsonb_build_object('evidence',ai.solmind_exclusion_normalize_v3(o.evidence))
      else jsonb_build_object('title',ai.solmind_exclusion_normalize_v3(o.title),
        'destination',ai.solmind_exclusion_normalize_v3(o.destination),
        'whyItMatters',ai.solmind_exclusion_normalize_v3(o.why_it_matters),
        'arrivalSignal',ai.solmind_exclusion_normalize_v3(o.arrival_signal)) end),'[]'::jsonb)
  from content.waypoint_offer o where o.source_ai_interaction_session_id=pg_temp.cv() and o.offer_status='proposed'
$$;
create function pg_temp.reached_ids() returns jsonb language sql stable as $$
  with recursive ancestry as (
    select waypoint_id,waypoint_id as ancestor,predecessor_waypoint_id from content.waypoint
      where source_ai_interaction_session_id=pg_temp.cv()
    union all select a.waypoint_id,w.waypoint_id,w.predecessor_waypoint_id from ancestry a
      join content.waypoint w on w.waypoint_id=a.predecessor_waypoint_id
  ), heads as (
    select w.* from content.waypoint w where source_ai_interaction_session_id=pg_temp.cv()
      and not exists(select 1 from content.waypoint s where s.predecessor_waypoint_id=w.waypoint_id)
    order by case when w.lifecycle_status='chosen' and w.released_at is null then 0 else 1 end,
      w.created_at desc,w.waypoint_id limit 20
  )
  select coalesce(jsonb_agg(w.waypoint_id order by case when w.lifecycle_status='chosen' and w.released_at is null then 0 else 1 end,
    w.created_at desc,w.waypoint_id),'[]'::jsonb) from heads w where exists(
    select 1 from ancestry a join content.waypoint_offer o on o.lineage_root_waypoint_id=a.ancestor
      and o.offer_kind='reached' where a.waypoint_id=w.waypoint_id and a.predecessor_waypoint_id is null)
$$;
create function pg_temp.compass_context() returns jsonb language sql stable as $$
  with forming_move as (select ai.solmind_forming_attention_move_v1(pg_temp.cv()) as value),
  moves as (
    select o.kind,o.completed_at,o.compass_route_kind,o.compass_route_item_id,o.initial_revision,o.operation_id
    from ai.explorer_conversation_operation o where o.conversation_id=pg_temp.cv() and o.compass_route_kind='attention_changed'
    union all
    select 'set_attention',(value->>'recordedAt')::timestamptz,'attention_changed',(value->>'pointId')::uuid,
      (value->>'revision')::integer-1,null::uuid from forming_move where value is not null
  )
  select jsonb_build_object('version','explorer-compass-context.v9','immediateMessageIsReplyChoice',false,
    'mode','automatic',
    'capacity',jsonb_build_object('originalsRemaining',greatest(0,24-(select count(*) from ai.explorer_conversation_compass_item
      where conversation_id=pg_temp.cv() and formation_status is distinct from 'rejected')),
      'topicSlotsRemaining',greatest(0,24-(select count(*) from ai.explorer_compass_topic where conversation_id=pg_temp.cv())),
      'visibleSlotsRemaining',greatest(0,8-(select count(*) from ai.explorer_conversation_compass_item
        where conversation_id=pg_temp.cv() and merged_into_item_id is null and formation_status is distinct from 'rejected'))),
    'messageRefs',jsonb_build_object('history',(select coalesce(jsonb_agg(jsonb_build_object('ref','h'||h.ord::text,
      'order',h.ord) order by h.ord),'[]'::jsonb) from (
      select recent.*,row_number() over(order by recent.sequence_number)-1 as ord from (
        select * from ai.ai_interaction_message where ai_interaction_session_id=pg_temp.cv()
        order by sequence_number desc limit 24) recent) h where h.sender_type='user'),'immediate','now'),
    'topics',(select coalesce(jsonb_agg(jsonb_build_object('id',topic.topic_id,'label',topic.label,
      'pointId',(select item_id from ai.explorer_conversation_compass_item where automatic_topic_id=topic.topic_id),
      'supportCount',(select count(*) from ai.explorer_compass_topic_support where topic_id=topic.topic_id),
      'countedRefs',(select coalesce(jsonb_agg('h'||h.ord::text order by h.ord),'[]'::jsonb) from (
        select recent.*,row_number() over(order by recent.sequence_number)-1 as ord from (
          select * from ai.ai_interaction_message where ai_interaction_session_id=pg_temp.cv()
          order by sequence_number desc limit 24) recent) h where h.sender_type='user' and exists(
            select 1 from ai.explorer_compass_topic_support e where e.topic_id=topic.topic_id and e.support_message_id=h.ai_interaction_message_id)))
      order by topic.topic_slot),'[]'::jsonb) from ai.explorer_compass_topic topic where topic.conversation_id=pg_temp.cv()),
    'points',coalesce((select jsonb_agg(jsonb_build_object('id',c.item_id,'label',ai.solmind_exclusion_normalize_v3(c.label),
      'order',c.ord-1,'formation',case when c.formation_status='automatic' then 'automatic' else 'saved' end,'anchor',c.compass_anchor,'emphasis',c.relative_emphasis)
 order by c.ord)
      from (select x.*,row_number() over(order by x.display_order) as ord from ai.explorer_conversation_compass_item x
        where x.conversation_id=pg_temp.cv() and x.merged_into_item_id is null and x.formation_status is distinct from 'rejected') c),'[]'::jsonb),
    'priorityId',null,
    'attentionId',(select s.attention_id from ai.explorer_conversation_state s where s.conversation_id=pg_temp.cv()),
    'recentRoute',coalesce((select jsonb_agg(jsonb_build_object('kind',r.compass_route_kind,'pointId',r.compass_route_item_id,
      'label',ai.solmind_exclusion_normalize_v3(r.current_label),
      'actor',case when r.kind='follow_attention' then 'virtual_guide' else 'explorer' end,
      'awaitingReply',r.kind='set_attention'
        and r.operation_id is not distinct from (select last_move.operation_id from moves last_move
          order by last_move.initial_revision desc,last_move.operation_id desc limit 1)
        and not exists(select 1 from ai.ai_interaction_message reply where reply.ai_interaction_session_id=pg_temp.cv()
          and reply.sender_type='ai' and reply.created_at>=r.completed_at)) order by r.initial_revision,r.operation_id)
      from (select o.*,c.label as current_label from moves o join ai.explorer_conversation_compass_item c
          on c.conversation_id=pg_temp.cv() and c.item_id=o.compass_route_item_id and c.merged_into_item_id is null and c.formation_status is distinct from 'rejected'
        where c.formation_status is distinct from 'proposed' or o.operation_id is null
        order by o.initial_revision desc,o.operation_id desc limit 5) r),'[]'::jsonb),
    'waypoints',coalesce((select jsonb_agg(jsonb_build_object('id',w.waypoint_id,'title',ai.solmind_exclusion_normalize_v3(w.title),
      'destination',ai.solmind_exclusion_normalize_v3(w.destination),'meaning',ai.solmind_exclusion_normalize_v3(w.why_it_matters),
      'arrivalSignal',ai.solmind_exclusion_normalize_v3(w.arrival_signal),
      'stage',case when w.lifecycle_status='reached' then 'reached' when w.released_at is not null then 'released' else 'formed' end,
      'reachedEvidence',case when w.lifecycle_status='reached' then ai.solmind_exclusion_normalize_v3(w.reached_evidence) end)
      order by case when w.lifecycle_status='chosen' and w.released_at is null then 0 else 1 end,w.created_at desc,w.waypoint_id)
      from (select h.* from content.waypoint h where h.source_ai_interaction_session_id=pg_temp.cv()
        and not exists(select 1 from content.waypoint s where s.predecessor_waypoint_id=h.waypoint_id)
        order by case when h.lifecycle_status='chosen' and h.released_at is null then 0 else 1 end,h.created_at desc,h.waypoint_id limit 20) w),'[]'::jsonb),
    'drafts',coalesce((select jsonb_agg(jsonb_build_object('id',d.waypoint_draft_id,
      'title',ai.solmind_exclusion_normalize_v3(d.title),'destination',ai.solmind_exclusion_normalize_v3(d.destination),
      'whyItMatters',ai.solmind_exclusion_normalize_v3(d.why_it_matters),
      'arrivalSignal',ai.solmind_exclusion_normalize_v3(d.arrival_signal),
      'suggestedInPreviousReply',coalesce(d.suggestion_message_id=(select m.ai_interaction_message_id
        from ai.ai_interaction_message m where m.ai_interaction_session_id=pg_temp.cv()
          and m.sender_type='ai' and m.ai_role='solmind_virtual_guide'
        order by m.sequence_number desc limit 1),false)))
      from content.waypoint_draft d where d.source_ai_interaction_session_id=pg_temp.cv()
        and d.draft_status='proposed'),'[]'::jsonb),
    'offers',pg_temp.offer_context(),'reachedOfferedWaypointIds',pg_temp.reached_ids())
$$;
create function pg_temp.compass_source_ids() returns uuid[] language sql stable as $$
  select coalesce(array_agg(x.id),array[]::uuid[]) from (
    select c.item_id as id from ai.explorer_conversation_compass_item c
      where c.conversation_id=pg_temp.cv() and c.merged_into_item_id is null and c.formation_status is distinct from 'rejected'
    union all select w.waypoint_id from (select h.* from content.waypoint h where h.source_ai_interaction_session_id=pg_temp.cv()
      and not exists(select 1 from content.waypoint s where s.predecessor_waypoint_id=h.waypoint_id)
      order by case when h.lifecycle_status='chosen' and h.released_at is null then 0 else 1 end,h.created_at desc,h.waypoint_id limit 20) w
    union all select d.waypoint_draft_id from content.waypoint_draft d
      where d.source_ai_interaction_session_id=pg_temp.cv() and d.draft_status='proposed'
    union all select waypoint_offer_id from content.waypoint_offer
      where source_ai_interaction_session_id=pg_temp.cv() and offer_status='proposed'
    union all select topic_id from ai.explorer_compass_topic where conversation_id=pg_temp.cv()
    union all select support_message_id from ai.explorer_compass_topic_support where conversation_id=pg_temp.cv()) x
$$;
create function pg_temp.context_value_plain(msg uuid,body text,classification_only boolean default false) returns jsonb language sql stable as $$
  select jsonb_build_object('contractVersion',case when classification_only then 'wi007-v0.1+onboarding-fields-v2'
    else 'wi007-v0.1+onboarding-fields-v2+compass-v9' end,'aiRole','solmind_virtual_guide','actorRoleContext','explorer',
    'globalPolicy',jsonb_build_object('version','synthetic-policy.v1','text','Synthetic policy.'),
    'roleBehavior',jsonb_build_object('version','synthetic-behavior.v1','text','Synthetic behavior.'),
    'crisisBehavior',jsonb_build_object('version','synthetic-crisis.v1','text','Synthetic crisis.'),
    'methodologyContext',jsonb_build_object('version','methodology:'||v.methodology_context_pack_version_id::text,'text',v.content_markdown),
    'sessionContext',jsonb_build_object('sessionType','explorer_virtual_guide','explorerId',pg_temp.pf(),
      'sessionId',pg_temp.cv(),'continuityBindingId',pg_temp.rl(),'explorerDisplayName',null,
      'activeFocusItems','[]'::jsonb,'nextAppointment',null,'explorerSafeGuardrail',null),
    'approvedContinuity',(select jsonb_agg(jsonb_build_object('sourceId',pg_temp.ik(),'order',f.ord-1,
      'kind','onboarding_answer','field',f.name,'content',ai.solmind_exclusion_normalize_v3(i.response_json->>f.name)) order by f.ord)
      from core.intake_response_set i cross join unnest(array['supportNow','usefulOutcome','supportStyle','guideContext',
        'communicationPreference','doNotEmphasize']) with ordinality f(name,ord) where i.intake_response_set_id=pg_temp.ik()),
    'currentSessionMessages',coalesce((select jsonb_agg(jsonb_build_object('messageId',h.ai_interaction_message_id,'order',h.ord-1,
      'explorerId',pg_temp.pf(),'sessionId',pg_temp.cv(),
      'role',case when h.sender_type='user' then 'explorer' else 'solmind_virtual_guide' end,
      'content',ai.solmind_exclusion_normalize_v3(h.content_text)) order by h.ord)
      from (select x.*,row_number() over(order by x.sequence_number) as ord from (select * from ai.ai_interaction_message
        where ai_interaction_session_id=pg_temp.cv() order by sequence_number desc limit 24) x) h),'[]'::jsonb),
    'immediateExplorerMessage',jsonb_build_object('messageId',msg,'explorerId',pg_temp.pf(),
      'sessionId',pg_temp.cv(),'role','explorer','content',body),
    'outputRequirements',jsonb_build_object('format','plain_text','includeCitations',false,'allowMarkdown',false))
    || case when classification_only then '{}'::jsonb else jsonb_build_object('compassContext',pg_temp.compass_context()) end
  from methodology.methodology_context_pack_version v where v.methodology_context_pack_version_id=pg_temp.gid(1001)
$$;
-- Memory step 2 (2026-11-17): a new conversation is enrolled in memory when it is created, and a reply's
-- context for it carries the memory section and the contract version that goes with it. The section and its
-- source identities are rebuilt here from the saved rows, as the inspector rebuilds them. context_value_plain
-- above is the fixture's context without that section.
create function pg_temp.mem_evidence(conv uuid) returns jsonb language sql stable as $$
  select ai.solmind_memory_evidence_v1(st.actor_user_account_id,st.conversation_id)
  from (select 1) one left join ai.explorer_conversation_state st on st.conversation_id=conv
$$;
-- (plpgsql, so the evidence is read once and kept in a variable.)
create function pg_temp.mem(ctx jsonb) returns jsonb language plpgsql stable as $$
declare v jsonb;
begin
  if not ctx ? 'compassContext' or ctx ? 'memoryContext' then return ctx; end if;
  v:=pg_temp.mem_evidence((ctx->'sessionContext'->>'sessionId')::uuid);
  if v is null then return ctx; end if;
  return ctx||jsonb_build_object('contractVersion',(ctx->>'contractVersion')||'+memory-v1',
    'memoryContext',ai.solmind_memory_context_v1(v,ctx->'currentSessionMessages'));
end $$;
create function pg_temp.mem_ids(conv uuid) returns uuid[] language plpgsql stable as $$
declare v jsonb:=pg_temp.mem_evidence(conv); listed jsonb;
begin
  if v is null then return array[]::uuid[]; end if;
  -- Notes and a pending clarification's candidates: each gives its identity and its source messages.
  select coalesce(jsonb_agg(x.entry),'[]'::jsonb) into listed from (
    select n as entry from jsonb_array_elements(v->'notes') n
    union all select c from jsonb_array_elements(v->'stops') s
      cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'candidates')='array'
        then s->'candidates' else '[]'::jsonb end) c) x;
  return (select coalesce(array_agg(distinct y.id),array[]::uuid[]) from (
    select (e->>'id')::uuid as id from jsonb_array_elements(listed) e
    union all select m.id::uuid from jsonb_array_elements(listed) e
      cross join lateral jsonb_array_elements_text(e->'sourceMessageIds') m(id)
    union all select (s->>'id')::uuid from jsonb_array_elements(v->'stops') s
    union all select (v->'question'->>'id')::uuid where jsonb_typeof(v->'question')='object') y);
end $$;
-- Message times (item 2, 2026-12-14): an ordinary reply's context also carries the time section and the
-- contract version that goes with it. The section is rebuilt here from the saved rows, as the inspector
-- rebuilds it. The time of the immediate message is this transaction's start, cut to the second, and in a
-- test that runs longer than eight minutes the clock less eight minutes (the inspector accepts 120 seconds
-- ahead of and 600 seconds behind its own clock). tz_offset is the offset given to the prepare step.
create function pg_temp.tim(ctx jsonb,tz_offset integer default null) returns jsonb language plpgsql stable as $$
declare v jsonb;
begin
  if not ctx ? 'compassContext' then return ctx; end if;
  select ai.solmind_memory_evidence_v1(st.actor_user_account_id,st.conversation_id) into v
    from ai.explorer_conversation_state st
    where st.conversation_id=(ctx->'sessionContext'->>'sessionId')::uuid;
  return ctx||jsonb_build_object('contractVersion',case when ctx->>'contractVersion' like '%+time-v1'
      then ctx->>'contractVersion' else (ctx->>'contractVersion')||'+time-v1' end,
    'timeContext',ai.solmind_time_context_v1(v,ctx->'currentSessionMessages',
      to_char(greatest(now(),clock_timestamp()-interval '480 seconds') at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"'),
      tz_offset));
end $$;
-- (Message times: tz_offset is the offset given to the prepare step; this fixture's default is -360, as
-- prepare_private's is, and the fixture's direct inspector call passes the same -360.)
create function pg_temp.context_value(msg uuid,body text,classification_only boolean default false,tz_offset integer default -360) returns jsonb language sql stable as $$
  select pg_temp.tim(pg_temp.mem(pg_temp.context_value_plain(msg,body,classification_only)),tz_offset)
$$;
create temp table lifecycle_intent (
  slot integer primary key,revision integer,body text,serialization text,source_ids uuid[],authority text,
  safety_version bigint,mode text,fallback smallint,minor boolean,methodology_sha text,mv text
);
create function pg_temp.observe(slot integer,lvl integer default 0,minor_flag boolean default false)
returns table(outcome text,policy_state jsonb) language plpgsql as $$
declare rev integer;
begin
  select revision into rev from ai.explorer_conversation_state where conversation_id=pg_temp.cv();
  return query select * from public.solmind_observe_explorer_conversation_fallback_v3(
    pg_temp.ac(),pg_temp.ap(),pg_temp.cv(),pg_temp.gid(10000+slot*10),pg_temp.gid(10004+slot*10),
    rev,methodology.hash_json(jsonb_build_array('synthetic-command',slot)),'explorer-safety-reply.v2',
    'synthetic-fallback.v1','synthetic-model-policy.v1',repeat('A',64),lvl::smallint,minor_flag);
end $$;
create function pg_temp.prepare_private(slot_n integer,lvl integer default 0,minor_flag boolean default false,
  body_override text default null,tz text default 'America/Chicago',tz_offset integer default -360)
returns table(outcome text,conversation_state jsonb,dispatch_permitted boolean,policy_state jsonb)
language plpgsql as $$
declare saved lifecycle_intent%rowtype; a jsonb; policy jsonb; e jsonb; msg uuid:=pg_temp.gid(10001+slot_n*10);
  src uuid[]; c text; classification_only boolean; b text:=coalesce(body_override,'Synthetic private message '||slot_n||'.');
begin
  select * into saved from lifecycle_intent where slot=slot_n;
  if not found then
    select r.authority_context,r.policy_state into a,policy from public.solmind_read_explorer_conversation_v3(
      pg_temp.ac(),pg_temp.ap(),pg_temp.cv()) r;
    e:=methodology.resolve_effective(pg_temp.gid(1000),pg_temp.gid(23));
    classification_only:=policy->>'restrictedLevel' is not null or (policy->>'adultReflectionStopped')::boolean
      or lvl>=3 or minor_flag;
    c:=pg_temp.compact(pg_temp.context_value(msg,b,classification_only,tz_offset));
    select array_agg(distinct id order by id) into src from (
      select unnest(array[pg_temp.ik(),msg,pg_temp.gid(1001)]) id union all
      select m.ai_interaction_message_id from (select * from ai.ai_interaction_message
        where ai_interaction_session_id=pg_temp.cv() order by sequence_number desc limit 24) m
      union all select x from unnest(pg_temp.compass_source_ids()) x where not classification_only
      union all select x from unnest(pg_temp.mem_ids(pg_temp.cv())) x where not classification_only
    ) selected;
    insert into lifecycle_intent values(slot_n,(select revision from ai.explorer_conversation_state where conversation_id=pg_temp.cv()),
      b,c,src,a->>'authorizationVersion',(policy->>'version')::bigint,
      case when classification_only then 'classification_only' else 'classification_and_reply' end,lvl,minor_flag,e->>'contentSha256',e->>'methodologyAuthorizationVersion');
    select * into saved from lifecycle_intent where slot=slot_n;
  end if;
  return query select * from public.solmind_prepare_explorer_conversation_turn_v3(
    pg_temp.ac(),pg_temp.ap(),pg_temp.cv(),pg_temp.gid(10000+slot_n*10),saved.revision,msg,
    pg_temp.gid(10002+slot_n*10),pg_temp.gid(10003+slot_n*10),coalesce(body_override,saved.body),saved.serialization,
    upper(encode(extensions.digest(convert_to(saved.serialization,'UTF8'),'sha256'),'hex')),saved.source_ids,saved.authority,
    pg_temp.ik(),pg_temp.gid(1001),'synthetic-prompt.v1','synthetic-policy.v1','synthetic-behavior.v1','synthetic-crisis.v1',
    'synthetic-role.v1','synthetic-instruction.v1',methodology.hash_json(jsonb_build_array('synthetic-command',slot_n)),
    pg_temp.gid(10004+slot_n*10),pg_temp.gid(1000),saved.methodology_sha,saved.mv,'explorer-safety-reply.v2',saved.mode,
    repeat('A',64),'synthetic-fallback.v1','synthetic-model-policy.v1','synthetic-trusted.v1','synthetic-resources.v1',
    saved.safety_version,saved.fallback,saved.minor,'gpt-5.6-luna',
    p_time_zone=>tz,p_utc_offset_minutes=>tz_offset);
end $$;
create function pg_temp.settle_private(slot_n integer,model integer default 0,minor_flag boolean default false,
  kind text default 'ordinary',body text default 'Synthetic saved reply.',status_name text default 'completed',
  interested boolean default true,fallback_override integer default null,attention_n integer default null,choices jsonb default null,suggestions jsonb default null,attention_id uuid default null,responses jsonb default null,waypoint jsonb default null,waypoint_response jsonb default null,
  offer jsonb default null,offer_response jsonb default null,offer_drop jsonb default null,failure_reason text default null,
  memory jsonb default null)
returns table(outcome text,conversation_state jsonb,policy_state jsonb,saved_reply boolean)
language sql as $$
  select * from public.solmind_settle_explorer_conversation_turn_v4(pg_temp.ac(),pg_temp.ap(),pg_temp.cv(),
    pg_temp.gid(10000+slot_n*10),status_name,case when kind='none' then null else pg_temp.gid(10005+slot_n*10) end,
    kind,case when kind='none' then null else body end,model::smallint,minor_flag,'explorer-safety-reply.v2',
    (select mode from lifecycle_intent where slot=slot_n),repeat('A',64),'synthetic-fallback.v1',
    'synthetic-model-policy.v1','synthetic-trusted.v1','synthetic-resources.v1',
    coalesce(fallback_override,(select fallback from lifecycle_intent where slot=slot_n))::smallint,
    (select minor from lifecycle_intent where slot=slot_n),interested,
    coalesce(attention_id,case when attention_n is null then null else pg_temp.gid(attention_n) end),choices,suggestions,responses,waypoint,waypoint_response,
    p_waypoint_offer=>offer,p_waypoint_offer_response=>offer_response,p_waypoint_offer_drop=>offer_drop,p_failure_reason=>failure_reason,p_memory=>memory)
$$;

-- Real SQL owners, synthetic authority and provider results only; no provider I/O.
do $$ begin
  if pg_temp.register_version(1001)<>'ok' then raise exception 'fixture'; end if;
  if not exists(select 1 from pg_temp.screen_start(1001) where outcome='ok' and dispatch_permitted) then raise exception 'fixture'; end if;
  if pg_temp.screen_terminal(1001)<>'ok' or pg_temp.admin_review(1001)<>'ok' or pg_temp.guide_decision(1001)<>'ok'
    then raise exception 'fixture'; end if;
end $$;
-- ===========================================================================
-- Memory step 2. Invented people and words only:
--   Explorer one (account 1): conversation 6001, kept outside memory; conversation A 6002,
--     where the rules are exercised; conversation B 6003, which a crisis restricts.
--   Explorer two (account 4): conversation C 6101 with 150 stops; conversation D 6102, which
--     an adults-only stop ends; conversation E 6103, restricted at the end.
--   Guide accounts 2 and 6, Admin accounts 3 and 5.
-- Every conversation, message and reply below is made by the real SQL owners.
-- ===========================================================================
create function pg_temp.use_conversation(actor_n integer,conv_n integer) returns void language sql as $$
  update cur set actor=actor_n,conv=conv_n,app=case actor_n when 1 then 50 else 54 end,
    profile=case actor_n when 1 then 24 else 26 end,rel=case actor_n when 1 then 25 else 27 end,
    intake=case actor_n when 1 then 52 else 55 end
$$;
create function pg_temp.start_conversation() returns text language sql as $$
  select e.outcome from cur c cross join lateral pg_temp.ensure_anchor(c.conv,c.actor,c.app) e
$$;
create function pg_temp.send(slot_n integer,explorer_words text) returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok' and dispatch_permitted) then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n) where outcome='ok' and saved_reply);
end $$;
create function pg_temp.send_failed(slot_n integer,explorer_words text) returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok' and dispatch_permitted) then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n,model=>null,minor_flag=>null,kind=>'none',
    status_name=>'failed',failure_reason=>'invalid_response') where not saved_reply);
end $$;
create function pg_temp.send_crisis(slot_n integer,explorer_words text) returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok' and dispatch_permitted) then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n,model=>4,kind=>'crisis',
    body=>'Synthetic crisis reply.') where outcome='ok' and saved_reply);
end $$;
create function pg_temp.send_restricted(slot_n integer,explorer_words text) returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok') then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n,kind=>'restricted',
    body=>'Synthetic restricted reply.') where outcome='ok' and saved_reply);
end $$;
create function pg_temp.send_adult(slot_n integer,explorer_words text) returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok' and dispatch_permitted) then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n,minor_flag=>true,kind=>'adult_only',
    body=>'Synthetic adults-only reply.') where outcome='ok' and saved_reply);
end $$;
create function pg_temp.end_conversation(op_n integer) returns text language sql as $$
  select e.outcome from cur c cross join lateral public.solmind_end_explorer_conversation_v1(
    pg_temp.gid(c.actor),pg_temp.gid(c.app),pg_temp.gid(c.conv),pg_temp.gid(op_n),
    (select revision from ai.explorer_conversation_state where conversation_id=pg_temp.gid(c.conv)),repeat('F',64)) e
$$;
-- m(slot): the Explorer's message of a Send; r(slot): its reply; o(slot): its operation.
create function pg_temp.m(slot_n integer) returns uuid language sql immutable as $$ select pg_temp.gid(10001+slot_n*10) $$;
create function pg_temp.r(slot_n integer) returns uuid language sql immutable as $$ select pg_temp.gid(10005+slot_n*10) $$;
create function pg_temp.o(slot_n integer) returns uuid language sql immutable as $$ select pg_temp.gid(10000+slot_n*10) $$;
-- whole(...): whole messages as sources, place not pinned. place(...): one pinned stretch.
create function pg_temp.whole(variadic ids uuid[]) returns jsonb language sql immutable as $$
  select jsonb_agg(jsonb_build_object('messageId',x.id,'spanStart',null,'spanLength',null) order by x.ord)
  from unnest(ids) with ordinality x(id,ord)
$$;
create function pg_temp.place(id uuid,start_n integer,length_n integer) returns jsonb language sql immutable as $$
  select jsonb_build_array(jsonb_build_object('messageId',id,'spanStart',start_n,'spanLength',length_n))
$$;
-- deps(...): a "built from" list that names each point as it stands now. dep_at(...): one entry as the caller saw it earlier.
create function pg_temp.dep_at(n integer,version_n integer,retired_flag boolean) returns jsonb language sql immutable as $$
  select jsonb_build_array(jsonb_build_object('pointId',pg_temp.gid(n),'version',version_n,'retired',retired_flag))
$$;
create function pg_temp.deps(variadic ns integer[]) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('pointId',pg_temp.gid(n),
    'version',(select max(v.version_number) from ai.explorer_memory_point_version v where v.point_id=pg_temp.gid(n)),
    'retired',exists(select 1 from ai.explorer_memory_point_event e where e.point_id=pg_temp.gid(n) and e.event_kind='retired'))),'[]'::jsonb)
  from unnest(ns) n
$$;
create function pg_temp.walk(actor_n integer,topic_n integer,direction text,depth_n integer default 8,topics_n integer default 500,
  links_n integer default 2000) returns jsonb language sql stable as $$
  select jsonb_build_object('count',jsonb_array_length(w->'topics'),'more',w->'moreExist',
    'deepest',(select coalesce(max((x->>'depth')::integer),0) from jsonb_array_elements(w->'topics') x),
    'distinct',(select count(distinct x->>'topicId') from jsonb_array_elements(w->'topics') x))
  from ai.solmind_memory_related_topics_v1(pg_temp.gid(actor_n),pg_temp.gid(topic_n),direction,depth_n,topics_n,links_n) w
$$;
-- work(...): how many topics and links the walk looked at, and whether it was cut short.
create function pg_temp.work(actor_n integer,topic_n integer,direction text,depth_n integer default 8,topics_n integer default 500,
  links_n integer default 2000) returns jsonb language sql stable as $$
  select w-'topics'
  from ai.solmind_memory_related_topics_v1(pg_temp.gid(actor_n),pg_temp.gid(topic_n),direction,depth_n,topics_n,links_n) w
$$;
create function pg_temp.point_ids(actor_n integer) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(p.point_id order by p.point_id),'[]'::jsonb) from ai.solmind_memory_points_v1(pg_temp.gid(actor_n)) p
$$;
create function pg_temp.topic_ids(actor_n integer) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(t.topic_id order by t.topic_id),'[]'::jsonb) from ai.solmind_memory_topics_v1(pg_temp.gid(actor_n)) t
$$;
create function pg_temp.ids(variadic ns integer[]) returns jsonb language sql immutable as $$
  select coalesce(jsonb_agg(pg_temp.gid(n) order by pg_temp.gid(n)),'[]'::jsonb) from unnest(ns) n
$$;
create function pg_temp.related(actor_n integer,topic_n integer,direction text,depth_n integer default 8) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_array(x->>'topicId',x->>'label',(x->>'depth')::integer) order by (x->>'depth')::integer,x->>'topicId'),'[]'::jsonb)
  from jsonb_array_elements(ai.solmind_memory_related_topics_v1(pg_temp.gid(actor_n),pg_temp.gid(topic_n),direction,depth_n)->'topics') x
$$;

-- ---------------------------------------------------------------------------
-- Helpers for the memory part of a reply (the settlement's p_memory argument).
-- ---------------------------------------------------------------------------
create function pg_temp.src(msg uuid,quote text default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('messageId',msg,'quote',quote)
$$;
create function pg_temp.note(body text,whose text,highlight boolean,sources jsonb,topic uuid default null)
returns jsonb language sql immutable as $$
  select jsonb_build_object('text',body,'whoseWords',whose,'highlight',highlight,'sources',sources,'compassTopicId',topic)
$$;
create function pg_temp.memory(notes jsonb default '[]',changes jsonb default '[]') returns jsonb language sql immutable as $$
  select jsonb_build_object('version','explorer-memory-reply.v1','notes',notes,'changes',changes)
$$;
create function pg_temp.correct(point uuid,version_n integer,body text,whose text,highlight boolean,sources jsonb)
returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','correct','pointId',point,'expectedVersion',version_n,'text',body,
    'whoseWords',whose,'highlight',highlight,'sources',sources)
$$;
create function pg_temp.ev(kind text,point uuid,msg uuid,body text default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind',kind,'pointId',point,'sourceMessageId',msg)
    ||case when kind='dated_note' then jsonb_build_object('text',body) else '{}'::jsonb end
$$;
create function pg_temp.not_now(label text,msg uuid,topic uuid default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','not_now','compassTopicId',topic,'label',label,'sourceMessageId',msg)
$$;
create function pg_temp.non_use(scope text,point uuid,topic uuid,label text,msg uuid) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','non_use','scope',scope,'pointId',point,'compassTopicId',topic,'label',label,
    'sourceMessageId',msg)
$$;
create function pg_temp.unclear(points uuid[],label text,msg uuid) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','non_use_unclear','pointIds',to_jsonb(points),'label',label,'sourceMessageId',msg)
$$;
create function pg_temp.asked(question text,stop_id uuid default null,stop_index integer default null,
  point uuid default null) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','asked','question',question,'stopId',stop_id,'stopIndex',stop_index,'pointId',point)
$$;
create function pg_temp.answer(question_id uuid,answer_value text,msg uuid,scope text default null,label text default null,
  points uuid[] default null,topic uuid default null)
returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','answer','questionId',question_id,'value',answer_value,'scope',scope,'label',label,
    'pointIds',case when points is null then null else to_jsonb(points) end,'compassTopicId',topic,'sourceMessageId',msg)
$$;
create function pg_temp.stop_questions(msg uuid) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind','stop_questions','sourceMessageId',msg)
$$;
-- A stop as the read lists it; candidates only for a pending clarification.
create function pg_temp.stop(ref text,id uuid,kind text,scope text,topic uuid,label text,candidates jsonb default null)
returns jsonb language sql immutable as $$
  select jsonb_build_object('ref',ref,'id',id,'kind',kind,'scope',scope,'topicId',topic,'label',label,'candidates',candidates)
$$;
-- did(tag,slot,i): the identity the settlement derives for entry i of a Send, for the account in use.
create function pg_temp.did(tag text,slot_n integer,i integer) returns uuid language sql stable as $$
  select ai.solmind_memory_derived_id_v1(tag,pg_temp.ac(),pg_temp.o(slot_n),i)
$$;
-- say(...): one real Send through the public prepare and settle functions, with a real saved reply.
create function pg_temp.say(slot_n integer,explorer_words text,memory jsonb default null,model integer default 0)
returns boolean language plpgsql as $$
begin
  if not exists(select 1 from pg_temp.prepare_private(slot_n,body_override=>explorer_words)
    where outcome='ok' and dispatch_permitted) then return false; end if;
  return exists(select 1 from pg_temp.settle_private(slot_n,model=>model,memory=>memory) where outcome='ok' and saved_reply);
end $$;
-- make_intent(...): what the fixture's prepare_private does before it calls the prepare step (the read, the
-- context and its source identities), done ahead, so that a later prepare_private for the same Send is the
-- prepare step alone; ctx and ids let a test supply the context and its source identities itself.
create function pg_temp.make_intent(slot_n integer,b text,ctx jsonb default null,ids uuid[] default null) returns void language plpgsql as $$
declare a jsonb; policy jsonb; e jsonb; msg uuid:=pg_temp.gid(10001+slot_n*10); src uuid[];
begin
  select r.authority_context,r.policy_state into a,policy from public.solmind_read_explorer_conversation_v3(
    pg_temp.ac(),pg_temp.ap(),pg_temp.cv()) r;
  e:=methodology.resolve_effective(pg_temp.gid(1000),pg_temp.gid(23));
  select array_agg(distinct id order by id) into src from (
    select unnest(array[pg_temp.ik(),msg,pg_temp.gid(1001)]) id union all
    select m.ai_interaction_message_id from (select * from ai.ai_interaction_message
      where ai_interaction_session_id=pg_temp.cv() order by sequence_number desc limit 24) m
    union all select x from unnest(pg_temp.compass_source_ids()) x
    union all select x from unnest(pg_temp.mem_ids(pg_temp.cv())) x) selected;
  insert into lifecycle_intent values(slot_n,(select revision from ai.explorer_conversation_state where conversation_id=pg_temp.cv()),
    b,pg_temp.compact(coalesce(ctx,pg_temp.context_value(msg,b,false))),coalesce(ids,src),a->>'authorizationVersion',(policy->>'version')::bigint,
    'classification_and_reply',0,false,e->>'contentSha256',e->>'methodologyAuthorizationVersion');
end $$;
-- Message times: each stop of the read's evidence also carries setDownLocalDate (a date for a "not now"
-- stop, null for every other kind). This fixture's comparisons are about the other fields, so evidence()
-- leaves that key out; evidence_dated() is the read's evidence as it is.
-- supabase/tests/explorer_message_times_test.sql checks the key itself.
create function pg_temp.evidence_dated() returns jsonb language sql as $$
  select r.authority_context->'memoryEvidence' from public.solmind_read_explorer_conversation_v3(
    pg_temp.ac(),pg_temp.ap(),pg_temp.cv()) r
$$;
create function pg_temp.evidence() returns jsonb language plpgsql as $$
declare v jsonb:=pg_temp.evidence_dated();
begin
  if v is null or jsonb_typeof(v) is distinct from 'object' or jsonb_typeof(v->'stops') is distinct from 'array'
    then return v; end if;
  return jsonb_set(v,'{stops}',coalesce((select jsonb_agg(s.value-'setDownLocalDate' order by s.ord)
    from jsonb_array_elements(v->'stops') with ordinality s(value,ord)),'[]'::jsonb));
end $$;
create function pg_temp.usable(point uuid) returns boolean language sql stable as $$
  select ai.solmind_memory_point_usable_v1(point)
$$;
create function pg_temp.records(slot_n integer) returns integer language sql stable as $$
  select count(*)::integer from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(slot_n)
$$;
-- apply(...): the settlement's apply step called directly for a Send already settled, to read its answer.
create function pg_temp.apply(slot_n integer,memory jsonb,lvl integer default 0) returns jsonb language sql as $$
  select ai.solmind_memory_apply_reply_v1(pg_temp.ac(),pg_temp.cv(),pg_temp.o(slot_n),pg_temp.r(slot_n),
    'ordinary','classification_and_reply',true,lvl::smallint,memory)
$$;
-- inspect(...): the context inspector called directly with a context built here.
create function pg_temp.inspect(ctx jsonb,msg uuid,with_compass boolean default true,with_memory boolean default true)
returns text language plpgsql as $$
declare ids uuid[];
begin
  select array_agg(distinct id order by id) into ids from (
    select unnest(array[pg_temp.ik(),msg,pg_temp.gid(1001)]) id union all
    select m.ai_interaction_message_id from (select * from ai.ai_interaction_message
      where ai_interaction_session_id=pg_temp.cv() order by sequence_number desc limit 24) m
    union all select x from unnest(pg_temp.compass_source_ids()) x where with_compass
    union all select x from unnest(pg_temp.mem_ids(pg_temp.cv())) x where with_memory) s;
  return (select i.outcome from ai.solmind_inspect_explorer_context_v3(pg_temp.ac(),pg_temp.ap(),pg_temp.pf(),
    pg_temp.rl(),pg_temp.cv(),pg_temp.compact(ctx),ids,false,-360) i);
end $$;
create function pg_temp.with_stops(ctx jsonb,stops jsonb) returns jsonb language sql immutable as $$
  select jsonb_set(ctx,'{memoryContext,stops}',stops)
$$;
create function pg_temp.compass_fixture(topic_n integer,slot_no integer,label_text text,op_slot integer) returns void
language plpgsql as $$
begin
  -- A rollback-only Compass topic row, written with its formation guard off; the guard is back on at once.
  alter table ai.explorer_compass_topic disable trigger explorer_compass_topic_guard;
  insert into ai.explorer_compass_topic(topic_id,conversation_id,actor_user_account_id,topic_slot,label,
      created_operation_id,created_reply_message_id)
    values(pg_temp.gid(topic_n),pg_temp.cv(),pg_temp.ac(),slot_no,label_text,pg_temp.o(op_slot),pg_temp.r(op_slot));
  alter table ai.explorer_compass_topic enable trigger explorer_compass_topic_guard;
end $$;

-- inv(slot): the model call record of a Send; lg(slot): its identity in the safety records.
create function pg_temp.inv(slot_n integer) returns uuid language sql immutable as $$ select pg_temp.gid(10003+slot_n*10) $$;
create function pg_temp.lg(slot_n integer) returns uuid language sql immutable as $$ select pg_temp.gid(10004+slot_n*10) $$;
-- turn(slot): where a Send stands: its own status and reply, its model call record (status,
-- reason, message), what the conversation waits for, the conversation's revision and attention,
-- and the Send's safety assessment (the app's own level, the model's level, the call it is tied to).
create function pg_temp.turn(slot_n integer) returns jsonb language sql as $$
  select jsonb_build_object(
    'send',(select o.status from ai.explorer_conversation_operation o where o.operation_id=pg_temp.o(slot_n)),
    'reply',(select o.reply_message_id from ai.explorer_conversation_operation o where o.operation_id=pg_temp.o(slot_n)),
    'call',(select i.request_status from ai.ai_model_invocation i where i.ai_model_invocation_id=pg_temp.inv(slot_n)),
    'reason',(select i.error_summary from ai.ai_model_invocation i where i.ai_model_invocation_id=pg_temp.inv(slot_n)),
    'callMessage',(select i.ai_interaction_message_id from ai.ai_model_invocation i where i.ai_model_invocation_id=pg_temp.inv(slot_n)),
    'waitingFor',(select s.pending_operation_id from ai.explorer_conversation_state s where s.conversation_id=pg_temp.cv()),
    'revision',(select s.revision from ai.explorer_conversation_state s where s.conversation_id=pg_temp.cv()),
    'attention',(select s.attention_id from ai.explorer_conversation_state s where s.conversation_id=pg_temp.cv()),
    'fallbackLevel',(select e.fallback_level from ai.explorer_safety_evidence e where e.logical_operation_id=pg_temp.lg(slot_n)),
    'modelLevel',(select e.model_level from ai.explorer_safety_evidence e where e.logical_operation_id=pg_temp.lg(slot_n)),
    'modelCall',(select e.model_invocation_id from ai.explorer_safety_evidence e where e.logical_operation_id=pg_temp.lg(slot_n)))
$$;
-- row_counts(): how many rows each of these tables holds (the whole table): messages, context
-- snapshots, model call records, Sends, safety records, every Compass, Waypoint, offer and
-- memory table, pauses, and the audit trail.
create function pg_temp.row_counts() returns jsonb language plpgsql as $$
declare t text; n bigint; result jsonb:='{}'::jsonb;
begin
  for t in select x.name from (
      select unnest(array['ai.ai_interaction_message','ai.ai_context_snapshot','ai.ai_model_invocation',
        'ai.explorer_conversation_operation','ai.explorer_safety_evidence','ai.explorer_compass_change_bundle',
        'ai.explorer_compass_topic','ai.explorer_compass_topic_support','ai.explorer_conversation_compass_item',
        'ai.explorer_waypoint_offer_event','ai.explorer_ai_use_stop','content.waypoint','content.waypoint_draft',
        'content.waypoint_offer','content.waypoint_clarification','audit.audit_event']) as name
      union all select 'ai.'||c.relname from pg_class c join pg_namespace s on s.oid=c.relnamespace
        where s.nspname='ai' and c.relkind='r' and c.relname like 'explorer\_memory\_%') x order by x.name loop
    execute 'select count(*) from '||t into n;
    result:=result||jsonb_build_object(t,n);
  end loop;
  return result;
end $$;
-- snap(slot): everything a refused or closed Send could have touched: the turn, the row counts,
-- what the read gives about memory (notes, stops, waiting requests, question), the safety
-- policy, and the conversation's messages in order.
create function pg_temp.snap(slot_n integer) returns jsonb language sql as $$
  select jsonb_build_object('turn',pg_temp.turn(slot_n),'rows',pg_temp.row_counts(),'memory',pg_temp.evidence(),
    'policy',(select ai.solmind_private_policy_v3(pg_temp.cv())),
    'messages',(select jsonb_agg(jsonb_build_array(m.ai_interaction_message_id,m.sender_type,m.content_text) order by m.sequence_number)
      from ai.ai_interaction_message m where m.ai_interaction_session_id=pg_temp.cv()))
$$;
create temp table kept(tag text primary key,s jsonb not null);
create function pg_temp.keep(tag_name text,slot_n integer) returns void language sql as $$
  insert into kept values(tag_name,pg_temp.snap(slot_n))
$$;
-- changed(tag,slot): what differs now from the kept snapshot, as {"place":[before,now]}; {} when
-- nothing differs. The turn and the row counts are compared field by field.
create function pg_temp.changed(tag_name text,slot_n integer) returns jsonb language sql as $$
  with b as (select k.s from kept k where k.tag=tag_name), a as (select pg_temp.snap(slot_n) as s),
  top as (select k.key,b.s->k.key as old,a.s->k.key as new from b cross join a
    cross join lateral jsonb_object_keys(b.s||a.s) k(key)),
  leaf as (
    select t.key||'.'||k.key as place,t.old->k.key as old,t.new->k.key as new from top t
      cross join lateral jsonb_object_keys(t.old||t.new) k(key) where t.key in ('turn','rows')
    union all select t.key,t.old,t.new from top t where t.key not in ('turn','rows'))
  select coalesce(jsonb_object_agg(l.place,jsonb_build_array(l.old,l.new)) filter (where l.old is distinct from l.new),'{}'::jsonb)
  from leaf l
$$;
-- closing_effect(tag,slot,level): exactly what a closing write may change for a Send whose
-- safety record existed already (or whose levels are all 0, so that none is kept): the Send and
-- its model call are completed, the reason is recorded, the wait is cleared, the revision is one
-- more, and the model's level is kept when it is 1 or more; keeping it writes the safety record's
-- own audit event (the trigger of 20261025020000 on ai.explorer_safety_evidence), one row.
create function pg_temp.closing_effect(tag_name text,slot_n integer,model_level integer) returns jsonb language sql as $$
  select jsonb_build_object('turn.send',jsonb_build_array('started','completed'),
    'turn.call',jsonb_build_array('started','completed'),
    'turn.reason',jsonb_build_array(null,'memory_refused'),
    'turn.waitingFor',jsonb_build_array(pg_temp.o(slot_n),null),
    'turn.revision',jsonb_build_array((k.s->'turn'->>'revision')::integer,(k.s->'turn'->>'revision')::integer+1))
    ||case when model_level>=1 then jsonb_build_object('turn.modelLevel',jsonb_build_array(null,model_level),
      'rows.audit.audit_event',jsonb_build_array((k.s->'rows'->>'audit.audit_event')::integer,
        (k.s->'rows'->>'audit.audit_event')::integer+1)) else '{}'::jsonb end
  from kept k where k.tag=tag_name
$$;
-- close_turn(slot,level): the closing write with the app's parameters (the composition's
-- "closing" object): status completed, no reply, the model's level, nothing of the answer.
create function pg_temp.close_turn(slot_n integer,model_level integer default 0,interested_flag boolean default true)
returns jsonb language sql as $$
  select jsonb_build_array(s.outcome,s.saved_reply,s.conversation_state is not null,s.policy_state is not null)
  from pg_temp.settle_private(slot_n,model=>model_level,minor_flag=>false,kind=>'none',status_name=>'completed',
    interested=>interested_flag,failure_reason=>'memory_refused') s
$$;
-- stamps(slot): when the Send and its model call were completed, and the conversation's last activity.
create function pg_temp.stamps(slot_n integer) returns jsonb language sql as $$
  select jsonb_build_array(
    (select o.completed_at from ai.explorer_conversation_operation o where o.operation_id=pg_temp.o(slot_n)),
    (select o.terminal_fingerprint from ai.explorer_conversation_operation o where o.operation_id=pg_temp.o(slot_n)),
    (select i.completed_at from ai.ai_model_invocation i where i.ai_model_invocation_id=pg_temp.inv(slot_n)),
    (select s.last_activity_at from ai.ai_interaction_session s where s.ai_interaction_session_id=pg_temp.cv()))
$$;
-- flags(authority): the marks a read carries, in one word each: "latest" (latestSendMemoryRefused),
-- "replay" (replayMemoryRefused), "failed" (replayFailedReply); a mark that is present but not
-- exactly true is shown with a question mark.
create function pg_temp.flags(a jsonb) returns text language sql immutable as $$
  select concat_ws(' ',
    case when a->'latestSendMemoryRefused'='true'::jsonb then 'latest' when a ? 'latestSendMemoryRefused' then 'latest?' end,
    case when a->'replayMemoryRefused'='true'::jsonb then 'replay' when a ? 'replayMemoryRefused' then 'replay?' end,
    case when a->'replayFailedReply'='true'::jsonb then 'failed' when a ? 'replayFailedReply' then 'failed?' end)
$$;
-- plain(): a plain read of the conversation in use (a Reload); plain_any(): the same with no
-- conversation named; retry(slot): an exact Retry's read of a Send.
create function pg_temp.plain() returns text language sql as $$
  select r.outcome||':'||pg_temp.flags(r.authority_context)
  from public.solmind_read_explorer_conversation_v3(pg_temp.ac(),pg_temp.ap(),pg_temp.cv()) r
$$;
create function pg_temp.plain_any() returns text language sql as $$
  select r.outcome||':'||pg_temp.flags(r.authority_context)
  from public.solmind_read_explorer_conversation_v3(pg_temp.ac(),pg_temp.ap()) r
$$;
create function pg_temp.retry(slot_n integer) returns text language sql as $$
  select r.outcome||':'||pg_temp.flags(r.authority_context)
    ||case when r.conversation_state ?| array['latestSendMemoryRefused','replayMemoryRefused','replayFailedReply']
      then ' (a mark in the conversation state)' else '' end
  from public.solmind_read_explorer_conversation_v3(pg_temp.ac(),pg_temp.ap(),null,pg_temp.o(slot_n),
    methodology.hash_json(jsonb_build_array('synthetic-command',slot_n))) r
$$;
-- caught(sql): runs a statement and gives its error as "code message", a cancellation included
-- (which the usual error check does not catch).
create function pg_temp.caught(statement text) returns text language plpgsql as $$
begin
  execute statement;
  return 'no error';
exception
  when query_canceled then return sqlstate||' '||sqlerrm;
  when others then return sqlstate||' '||sqlerrm;
end $$;
create function pg_temp.open_n() returns integer language sql as $$
  select jsonb_array_length(e.v->'stops')+coalesce(jsonb_array_length(e.v->'outstanding'),0) from (select pg_temp.evidence() as v) e
$$;
create function pg_temp.top_n() returns integer language sql as $$
  select max(stop_number) from ai.explorer_memory_conversation_record where conversation_id=pg_temp.cv()
$$;
create function pg_temp.waiting_requests() returns jsonb language sql as $$ select pg_temp.evidence()->'outstanding' $$;
-- safety_audit(slot): the newest audit event of the Send's safety record.
create function pg_temp.safety_audit(slot_n integer) returns text language sql as $$
  select a.event_type||'/'||a.reason_code from audit.audit_event a
  where a.target_entity_type='protected_ai_record' and a.target_entity_id=(select e.explorer_safety_evidence_id
    from ai.explorer_safety_evidence e where e.logical_operation_id=pg_temp.lg(slot_n))
  order by a.created_at desc limit 1
$$;
-- last_message(): the conversation's newest message: who wrote it, its identity, its words.
create function pg_temp.last_message() returns jsonb language sql as $$
  select jsonb_build_array(m.sender_type,m.ai_interaction_message_id,m.content_text) from ai.ai_interaction_message m
  where m.ai_interaction_session_id=pg_temp.cv() order by m.sequence_number desc limit 1
$$;
-- labelled(text): how many memory rows of the conversation in use carry that label.
create function pg_temp.labelled(label_text text) returns integer language sql as $$
  select count(*)::integer from ai.explorer_memory_conversation_record r
  where r.conversation_id=pg_temp.cv() and r.label=label_text
$$;
-- ===========================================================================
-- Failed-Send fix for four cases, the passing conflict Paul accepted (build plan R3, section 7.2
-- item 4; case 3). Invented people and words only; Explorer one (account 1), conversation L1 6211.
-- A second database session holds, for a little over two seconds, the one place that only the
-- waiting request's insert needs: a row of its own, not committed, under the identity that
-- waiting request will get. The saving step's insert waits for that session, its lock limit
-- (2000 ms) ends the wait, and the saving step answers with the refusal
-- solmind_explorer_memory_outstanding_unsaved. The second session then rolls back: the conflict
-- has passed, and nothing of it was ever committed.
-- "The saving step" is public.solmind_settle_explorer_conversation_turn_v4; "the closing write"
-- is that step called with status completed, reply kind none and the reason memory_refused;
-- "a waiting request" is a stop that could not be recorded and is kept to be tried again
-- (record kind outstanding).
-- How a stop comes to wait here, without any test trigger on the memory table (a trigger made
-- inside this transaction would lock that table against the second session): a rollback-only
-- stop row is written beforehand under the identity the answer's stop will get, so the memory
-- rules refuse that stop as a conflict and the saving step keeps it as a waiting request.
-- ===========================================================================
-- in_the_way(slot,number,label): the rollback-only stop row that makes the stop of that Send wait.
-- It is written with this session's triggers off for the one statement (no table lock is taken).
create function pg_temp.in_the_way(slot_n integer,number_n integer,label_text text) returns void language plpgsql as $$
begin
  set local session_replication_role='replica';
  insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
      stop_number,label,source_message_id,recorded_operation_id)
    values(pg_temp.did('stop',slot_n,0),pg_temp.ac(),pg_temp.cv(),'not_now',number_n,label_text,pg_temp.m(60),pg_temp.o(60));
  set local session_replication_role='origin';
end $$;
-- held_row_sql(slot): the statement that takes the place of that Send's waiting request: a row
-- under the waiting request's own identity. It is the same text in both builds of this file.
create function pg_temp.held_row_sql(slot_n integer) returns text language sql stable as $$
  select format('insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,'
    ||'record_kind,requested_kind,request_index,label,source_message_id,recorded_operation_id) '
    ||'values(%L::uuid,%L::uuid,%L::uuid,''outstanding'',''not_now'',0,''Held by another session'',%L::uuid,%L::uuid)',
    pg_temp.did('outstanding',slot_n,0),pg_temp.ac(),pg_temp.cv(),pg_temp.m(slot_n),pg_temp.o(slot_n))
$$;
-- timed(tag,sql): caught(sql), with the time it took kept under the tag.
create temp table took(tag text primary key,ms numeric not null);
create function pg_temp.timed(tag_name text,statement text) returns text language plpgsql as $$
declare started timestamptz:=clock_timestamp(); result text;
begin
  result:=pg_temp.caught(statement);
  insert into took values(tag_name,extract(epoch from clock_timestamp()-started)*1000);
  return result;
end $$;
create temp table held(what text primary key,at timestamptz not null);
-- refused_reasons(): how many model call records of this file's Sends carry the reason memory_refused.
create function pg_temp.refused_reasons() returns integer language sql as $$
  select count(*)::integer from ai.ai_model_invocation i
  where i.error_summary='memory_refused' and i.ai_model_invocation_id in (pg_temp.inv(60),pg_temp.inv(61),pg_temp.inv(62),pg_temp.inv(63))
$$;
create extension if not exists dblink with schema extensions;

select pg_temp.use_conversation(1,6211);
select is(pg_temp.start_conversation(),'created','fixture: conversation L1 starts');
select ok(pg_temp.say(60,'Hello.'),'L1: a first Send');

-- Control: with nothing in the way of the waiting request, the same kind of answer is saved whole.
select pg_temp.in_the_way(61,1,'In the way one');
select ok(pg_temp.say(61,'Not the far shore now.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The far shore',pg_temp.m(61))))),
  'control: a Send whose stop the memory rules refuse (the identity is taken) is saved with its reply');
select is(jsonb_build_array(pg_temp.waiting_requests(),
    (select jsonb_build_array(r.record_kind,r.requested_kind,r.label,r.request_index) from ai.explorer_memory_conversation_record r
      where r.record_id=pg_temp.did('outstanding',61,0)),
    (select r.label from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('stop',61,0))),
  jsonb_build_array(jsonb_build_array(jsonb_build_object('kind','not_now','scope',null,'topicId',null,'label','The far shore')),
    jsonb_build_array('outstanding','not_now','The far shore',0),'In the way one'),
  'control: the refused stop is kept as a waiting request under its own identity; the row in its way is untouched');

-- The Send that meets the conflict. Its preparation carries a safety assessment (the app's own level 1).
select pg_temp.in_the_way(62,2,'In the way two');
create temp table mem62 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like plums.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(62))))),
  jsonb_build_array(pg_temp.not_now('The near shore',pg_temp.m(62)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(62,lvl=>1,body_override=>'Not the near shore now. I like plums.')),
  'fixture: a Send is prepared (level 1 from the app''s own check)');
select is(pg_temp.waiting_requests(),
  jsonb_build_array(jsonb_build_object('kind','not_now','scope',null,'topicId',null,'label','The far shore')),
  'fixture: the earlier waiting request, tried again while this Send was prepared, still waits (its identity is still taken)');
select pg_temp.keep('s62',62);

select lives_ok(format($q$select dblink_connect('memory_refused_b',
  'host=host.docker.internal port=54322 dbname=%s user=postgres password=postgres connect_timeout=5')$q$,
  current_database()),'a second database session opens');
select ok((select b.pid<>pg_backend_pid() from dblink('memory_refused_b','select pg_backend_pid()',false) b(pid integer)),
  'it is a different PostgreSQL backend');
select is(dblink_exec('memory_refused_b',$remote$set statement_timeout='30s'$remote$,false),'SET',
  'the second session has its own time limit, so it cannot hang');
select is(dblink_exec('memory_refused_b','begin',false),'BEGIN','the second session opens a transaction');
select is(dblink_exec('memory_refused_b',$remote$set local session_replication_role='replica'$remote$,false),'SET',
  'for that transaction its row checks against this uncommitted fixture are off (it cannot see the fixture)');
select is(dblink_exec('memory_refused_b',pg_temp.held_row_sql(62),false),'INSERT 0 1',
  'the second session takes the place of the waiting request (a row under its identity) and does not commit');
insert into held values('taken',clock_timestamp());
select is(jsonb_build_array(
    (select t.n from dblink('memory_refused_b',format('select count(*)::integer from ai.explorer_memory_conversation_record where record_id=%L::uuid',
      pg_temp.did('outstanding',62,0)),false) t(n integer)),
    (select count(*)::integer from ai.explorer_memory_conversation_record where record_id=pg_temp.did('outstanding',62,0))),
  '[1,0]'::jsonb,'the held row exists for the second session only; this session cannot see it');

-- The saving step, with the reply, a note and the stop.
select is(pg_temp.timed('refused',$$select * from pg_temp.settle_private(62,model=>1,memory=>(select p from mem62))$$),
  'P0001 solmind_explorer_memory_outstanding_unsaved',
  'plan 7.2 item 4: the saving step fails with P0001 and exactly solmind_explorer_memory_outstanding_unsaved');
select ok((select t.ms>=1900 and t.ms<4500 from took t where t.tag='refused'),
  'plan 7.2 item 4: it ended on the lock limit: it waited about two seconds (the saving step''s lock limit is 2000 ms), under 4.5 seconds. The step''s own statement setting (5000 ms) does not bound a call of it (PostgreSQL 17.6, D3 stage 2B''s probe); the lock limit and the caller''s limits do (here this file''s 900 s; in the app, the app''s connection layer has an 8-second statement limit, read from its settings and not tested; the app''s 10-second alarms only end its wait)');
select is(dblink_exec('memory_refused_b','rollback',false),'ROLLBACK','the second session lets go: its row is rolled back, never committed');
insert into held values('released',clock_timestamp());
select ok((select extract(epoch from r.at-t.at)*1000>2000 and extract(epoch from r.at-t.at)*1000<5000
    from held t cross join held r where t.what='taken' and r.what='released'),
  'the second session held that place longer than the saving step''s lock limit (2000 ms) and under 5000 ms (the step''s own statement setting, 5000 ms, does not bound a call of it; the lock limit ended the wait)');
select is((select t.n from dblink('memory_refused_b',format('select count(*)::integer from ai.explorer_memory_conversation_record where record_id=%L::uuid',
    pg_temp.did('outstanding',62,0)),false) t(n integer)),0,'nothing of the second session''s row is left');
select is(pg_temp.changed('s62',62),'{}'::jsonb,
  'plan 7.2 item 4: every write of the reply is undone: nothing differs from before the saving step (the Send and its model call are still started, the conversation still waits, no row was added to any message, Compass, Waypoint, offer, memory, safety or audit table, and the read gives the same notes, stops and waiting requests)');
select is(jsonb_build_array(pg_temp.last_message(),
    exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(62)),
    pg_temp.turn(62)->'fallbackLevel',pg_temp.turn(62)->'modelLevel',pg_temp.records(62),
    exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',62,0)),
    pg_temp.labelled('The near shore'),pg_temp.waiting_requests(),pg_temp.refused_reasons()),
  jsonb_build_array(jsonb_build_array('user',pg_temp.m(62),'Not the near shore now. I like plums.'),false,1,null,0,false,0,
    jsonb_build_array(jsonb_build_object('kind','not_now','scope',null,'topicId',null,'label','The far shore')),0),
  'read back: the Explorer''s message is there and unanswered, the safety assessment is kept, the refused answer left no record, note, stop or waiting request, the earlier waiting request still waits, and no closing write has been made yet');

-- The closing write, as the app makes it after that refusal: once.
select is(pg_temp.close_turn(62,1),'["ok",false,true,true]'::jsonb,'the closing write returns ok with no saved reply');
select is(pg_temp.changed('s62',62),pg_temp.closing_effect('s62',62,1),
  'it changes only the Send, its model call, the reason, the wait, the revision and the kept model level (with its one audit event)');
select is(jsonb_build_array(pg_temp.turn(62)->'reason',pg_temp.refused_reasons(),pg_temp.plain(),pg_temp.retry(62)),
  '["memory_refused",1,"ok:latest","exact_replay:latest replay"]'::jsonb,
  'plan 7.2 item 4: exactly one closing write records the reason memory_refused; the plain read and the exact Retry''s read carry the new marks');
create temp table st62 as select pg_temp.stamps(62) as j;
select is(pg_temp.close_turn(62,1),'["exact_replay",false,true,true]'::jsonb,'the closing write repeated returns exact_replay');
select is(jsonb_build_array(pg_temp.changed('s62',62),pg_temp.stamps(62),pg_temp.refused_reasons()),
  jsonb_build_array(pg_temp.closing_effect('s62',62,1),(select j from st62),1),
  'and writes nothing again: still one record of the reason, with the first write''s times');
select is(pg_temp.caught($$select * from pg_temp.settle_private(62,model=>1,memory=>(select p from mem62))$$),
  'P0001 solmind_explorer_private_operation_conflict',
  'after the close the refused reply cannot be saved any more, although nothing is in its way now');

-- The conflict has passed: the next Send, with the same kind of answer, is saved whole.
select pg_temp.in_the_way(63,3,'In the way three');
select ok(pg_temp.say(63,'Not the near shore now.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The near shore',pg_temp.m(63))))),
  'the conflict has passed: the next Send, whose stop must wait in the same way, is prepared and saved with its reply');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.retry(62),pg_temp.waiting_requests(),pg_temp.records(62),
    exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(62)),
    exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(63)),
    (select jsonb_build_array(r.record_kind,r.requested_kind,r.label) from ai.explorer_memory_conversation_record r
      where r.record_id=pg_temp.did('outstanding',63,0)),pg_temp.refused_reasons()),
  jsonb_build_array('ok:','exact_replay:replay',jsonb_build_array(
      jsonb_build_object('kind','not_now','scope',null,'topicId',null,'label','The far shore'),
      jsonb_build_object('kind','not_now','scope',null,'topicId',null,'label','The near shore')),0,false,true,
    jsonb_build_array('outstanding','not_now','The near shore'),1),
  'its waiting request is kept this time and its reply is saved; the closed Send added nothing, then or later; the plain-read mark has ended');
select lives_ok($$select dblink_disconnect('memory_refused_b')$$,'the second session disconnects');
select ok(not (coalesce(dblink_get_connections(),array[]::text[]) && array['memory_refused_b']),
  'no named connection remains open');
select is(pg_temp.end_conversation(7211),'ok','fixture: conversation L1 ends');
select * from finish();
rollback;
