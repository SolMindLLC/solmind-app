-- Failed-Send fix for four cases (Paul's four-case option of 2026-12-03): the database checks of the
-- closing write and its reason memory_refused, and the pins for what does not change. Synthetic,
-- rollback-only, plain psql proof. Accounts, governance, conversations and replies below are invented
-- fixtures; no AI call. The fixture head (from "begin;" to the memory helpers) is the one of
-- explorer_memory_saving_test.sql, unchanged except the plan. Every Send, saving step, closing write and
-- read below goes through the public functions. This file opens no second connection.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_catalog,pg_temp;
set local statement_timeout='900s';
select plan(140);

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

-- ===========================================================================
-- Failed-Send fix for four cases, the database checks (build plan R3, sections 7.1 and 7.4).
-- Invented people and words only; Explorer one (account 1) in four conversations:
--   F1 6201  the limit of 166 open stops (case 1), on the stop path and on the waiting-request
--            path; the closing write, its repetition, the exact Retry's read, the plain read.
--   F2 6202  stop number 999 (case 2).
--   F3 6203  a waiting stop request that cannot be saved (case 3), with a waiting request
--            recorded while that Send was prepared; and the pins: a hold that cannot be saved
--            (case 5), a mismatch the second time through (case 6), a second cancellation.
--   F4 6204  a Send closed with no saving step at all (case 4, as the app does it); other
--            failure reasons; another device (a new login of the same Explorer).
-- "The saving step" is public.solmind_settle_explorer_conversation_turn_v4; "the closing write"
-- is that step called with status completed, reply kind none and the reason memory_refused;
-- "the read" is public.solmind_read_explorer_conversation_v3; "a plain read" is the read with
-- no Send named (a Reload); "an exact Retry's read" is the read that names the Send.
-- ===========================================================================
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
-- The test's ways of making a saving step fail, each behind its own switch.
create temp table b2_switch(what text primary key,on_now boolean not null);
insert into b2_switch values('locked',true),('barred',true),('waiting',false),('hold',false),('squall',false),('slow',true);
create function pg_temp.b2_rows() returns trigger language plpgsql as $$
begin
  if new.record_kind='not_now' and new.label like 'The locked%' then
    if (select s.on_now from pg_temp.b2_switch s where s.what='locked') then raise exception 'solmind_explorer_memory_denied'; end if;
  end if;
  if new.record_kind='not_now' and new.label like 'The barred%' then
    if (select s.on_now from pg_temp.b2_switch s where s.what='barred') then raise exception 'solmind_explorer_memory_denied'; end if;
  end if;
  if new.record_kind='outstanding' then
    if (select s.on_now from pg_temp.b2_switch s where s.what='waiting') then perform 1/(length(tg_table_name)-length(tg_table_name)); end if;
  end if;
  if new.record_kind='hold' then
    if (select s.on_now from pg_temp.b2_switch s where s.what='hold') then perform 1/(length(tg_table_name)-length(tg_table_name)); end if;
  end if;
  if new.record_kind='not_now' and new.label='The squall' then
    if (select s.on_now from pg_temp.b2_switch s where s.what='squall') then
      raise exception using errcode='57014',message='canceling statement (raised by the test)';
    end if;
  end if;
  if new.record_kind='not_now' and new.label='The slow lock' then
    if (select s.on_now from pg_temp.b2_switch s where s.what='slow') then perform pg_sleep(3.3); end if;
  end if;
  return new;
end $$;
create trigger zz_test_b2_rows before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.b2_rows();

-- ---------------------------------------------------------------------------
-- 0. What the two migrations leave installed.
-- ---------------------------------------------------------------------------
-- Message times (20261215000000_explorer_message_times.sql) restated five of the functions pinned here:
-- the inspector, the methodology envelope check, the prepare step, the memory evidence and the memory
-- section. Their pins below are the bodies of that migration; every other pin is unchanged.
create temp table r4b_bodies(name text primary key,body_sha256 text not null);
insert into r4b_bodies values
  ('ai.solmind_inspect_explorer_context_v3','a0fcfa0be13b6a7bd2f54a22a670bc53f4cb9de3d7fe29bb94ac80d04f483101'),
  ('ai.solmind_memory_apply_reply_v1','84b74252caa80d89de508d0ed0ff3bcec1d24b0a3c51a5f6a6cf27c4c543cf17'),
  ('ai.solmind_memory_candidate_open_v1','2c375f73789047580f0e9efbb2780b1f7228d649d00d00eedd45895bc70400d4'),
  ('ai.solmind_memory_context_stops_match_v1','a413cdb3be96b718f6bbd36febf35af9c6e206bcd46b318fe075e5c48f5bc1ed'),
  ('ai.solmind_memory_context_v1','4bb8e18f6da8e9bd659207288d6d745a59197bd968bb601885ed0a78fbd8519d'),
  ('ai.solmind_memory_conversation_usable_v1','44fe46fdb226b470463b4f374ae237ce16776b6763a00450be302d5d26db52ed'),
  ('ai.solmind_memory_derived_id_v1','54d43a55b5e748bfcfe1f21b9a021da7cdfba52122c362b9c9bcd99aac048c94'),
  ('ai.solmind_memory_evidence_v1','934a0dd346a10c14f464bf2ff67734f7a4be8249eb653d3ac1715af3e9b90f84'),
  ('ai.solmind_memory_json_text_v1','862f15bf2111d1b50d9c8b9452ad6b7d2e3f20179281f4a7c46822d3efa6c531'),
  ('ai.solmind_memory_json_uuid_v1','2179135cb556a45d8186f2455b03187842df99fb3612c59d3c5fafc724c9c073'),
  ('ai.solmind_memory_label_fit_v1','9c6b16f6265c83fe3de884ed055ce49501c14a30c6aed757e5e379ef83540233'),
  ('ai.solmind_memory_label_valid_v1','24039e9ca9cbf241bea5e285b2abdae778acbfdd903522e0ff6dea66e33ac417'),
  ('ai.solmind_memory_level2_source_v1','1f7ae71d27fc9f00789a3a0e2a100ad88720d6207961f0302fc03f0c80eb6cbe'),
  ('ai.solmind_memory_open_stops_v1','573062455235eebfc2717d8bab57ad938c9689718a492a6fa0656e17659932f3'),
  ('ai.solmind_memory_outstanding_open_v1','a2d6bab66b155200d0aa4a8c8ab610c867146e6a1c3150249dbcd39169203ad0'),
  ('ai.solmind_memory_passage_stopped_v1','a05eeaeef01b112f5ef4f3b879aaa97ff4088be78e8e7368f70be44bec6d17a8'),
  ('ai.solmind_memory_pin_quote_v1','829e19b1cbda4706fbbed2490897bfceff3d5eee5f5415187f97b071ee602087'),
  ('ai.solmind_memory_point_held_v1','914b3fcd896d07cafcf35fcd2b6f8e84ba40f654da618226be50cc0009aa20ea'),
  ('ai.solmind_memory_point_local_date_v1','de15d7388fa88ec2024f2e09c79cfe7f5633e1e6c00a421d5613f2b3f8dc6283'),
  ('ai.solmind_memory_point_non_use_v1','cf1d2434268da60131b9ab0848ffcbecc3046366e9e000179fbe27821bef71ff'),
  ('ai.solmind_memory_point_not_important_v1','5f4511dc4589a2c15b7fafb444f205330b442ad7ec30dc5c96b3fb944921ad5f'),
  ('ai.solmind_memory_point_source_messages_v1','7704b121129ac3c2b93b7dfbbc0b43ca6fa9c94fb49b68be928b959762d2f4ba'),
  ('ai.solmind_memory_point_stop_target_except_v1','d09dca614b4d33bfcce6a039d1779180fbc991646746387ae1dcdcbbe0248a7d'),
  ('ai.solmind_memory_point_stop_target_v1','1210498f1c97230c13eb1dd33133da1bd4ad5cc292c7263e948d1dcd325991c2'),
  ('ai.solmind_memory_point_stopped_except_v1','de83eabc6fff3923f1aba2783aa576eb2375c156b93166a4835688c14e051d52'),
  ('ai.solmind_memory_point_stopped_v1','2e05fa8680b1d5d0bda4af2eeca215db29b6ac80d16a103576759e3469ec0adc'),
  ('ai.solmind_memory_point_topic_stopped_v1','0ea1988107a0733ae5ec2dd731c5234d7c6793b1c9d6c59a1dc1c81639ee096c'),
  ('ai.solmind_memory_point_usable_v1','31726f4e0151161bf48d9040b9bc3f35ea93284074ebff729e822ac0fa7c5d35'),
  ('ai.solmind_memory_points_v1','af9fd000f06158f43602f41670882784658e1511fb3c30c7cbc22f81ae26893d'),
  ('ai.solmind_memory_questions_stopped_v1','ad892554c933caa87568f240b681ec79692f164e6d40488b51df1ae69bf42773'),
  ('ai.solmind_memory_record_answer_v1','76e0d30453d8e15f2b1de11ce869c7a0a539d6c5aa3424826512c3b5d525d70f'),
  ('ai.solmind_memory_record_outstanding_v1','e4bf103d9af85141125b1776798f2205bbd7e644b02be9dc2af4d8776ee57cbe'),
  ('ai.solmind_memory_record_point_event_v1','7b9f80b94bb982453f5963c36ed93e2546b7ddeeb4a23d8e6a8e3a4af83b5fb4'),
  ('ai.solmind_memory_record_question_v1','24cd84d7dd3c7b8612c15c3fa7afc40743a7074f32c1594f77e4df552c9ed956'),
  ('ai.solmind_memory_record_stop_v1','251cb8b75446d0edea46b81c2f9ee96e677219cecde10aceba3317053e3added'),
  ('ai.solmind_memory_reply_item_valid_v1','ba3d5a0ff4f7fcdacd60bc45b8312be132a3726070dff763776d87a7a196adb5'),
  ('ai.solmind_memory_reply_shape_valid_v1','677d8f830ae8379e4c58f7de27afbdd53535d835c09749330d77c93d1576fb55'),
  ('ai.solmind_memory_reply_sources_shape_v1','8cb527161816f6f7408287bbaa554b36d073b66b02d724f770ae5a05be891d5d'),
  ('ai.solmind_memory_reply_sources_v1','d56e2c9b407158746b31f49514de7e39fc4399f2a2769c2009554332a38332d2'),
  ('ai.solmind_memory_reply_stop_kind_v1','4f412dc80f5a2151bb76be4e72a8ade8e35c99fdbddedc45d5f568525348ceff'),
  ('ai.solmind_memory_retry_outstanding_v1','d94c81056d5f396ba2317133e003f4bde2453987a0c6fcc9a84615f2d3dfe745'),
  ('ai.solmind_memory_rows_guard_v1','1d7b2f37f1f173c75a0fef64d906db341d0ac5586df03909eefe9f8be101c3cf'),
  ('ai.solmind_memory_source_refs_v1','5930a5b0b4a58917aa32df0577f2c955eb5167fcf3329493c600e27c2085eb58'),
  ('ai.solmind_memory_stop_open_v1','f3ee5423ddf24d9146ba1e989e6befd2958a844dd3768be2b506f9389d1972b8'),
  ('ai.solmind_memory_stop_recorded_v1','7bdf372bbef2958bee3903ffb94992981a8da589640ee673bc1933165c91c7c6'),
  ('methodology.serialized_methodology_valid','db68f20097be9f298c06f23afb9009d1dacbe79348a96fa9fbc573dfd3ff03ee'),
  ('public.solmind_ensure_explorer_conversation_v3','4a9405b0230bebf81e471576bdcf23fd4d616eb536984a7e98745a16c507e9f6'),
  ('public.solmind_prepare_explorer_conversation_turn_v3','cb90003fd69d99159f0d9f577f7522451597eb250421c057dcad2d7bc3223127'),
  ('public.solmind_read_explorer_conversation_v3','7132939247121f064fd4050705e5a075a184acfc1494118cb250a57b1d5fc2bb'),
  ('public.solmind_settle_explorer_conversation_turn_v4','2ad8330f8eaf5100fffe3639893fa6fc17ace25ddbe3a6d31b9cf406811309fe');
create temp table restated_bodies(name text primary key,body_sha256 text not null);
insert into restated_bodies values
  ('public.solmind_read_explorer_conversation_v3','c5cd33176fef6bd3226c797adade7ac2e5fa6b17cbfcee6b6f9f7a65af551de1'),
  ('public.solmind_settle_explorer_conversation_turn_v4','1146620a83ac2a1499bd61bdd055c7b1915237e664bf747adc8aca85d5a06819');
-- installed_sha(name): the sha256 of the body of every installed function of that name (older, retired
-- forms of a name with other arguments still exist for some, so there may be more than one).
create function pg_temp.installed_sha(qualified text) returns text[] language sql stable as $$
  select array_agg(encode(extensions.digest(convert_to(p.prosrc,'UTF8'),'sha256'),'hex') order by p.oid)
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname||'.'||p.proname=qualified
$$;
select is(pg_temp.installed_sha('ai.solmind_memory_candidate_open_v1'),array['2c375f73789047580f0e9efbb2780b1f7228d649d00d00eedd45895bc70400d4'],
  'pin: the slow-read function ai.solmind_memory_candidate_open_v1 is installed with exactly the body of the memory migration (R4b), one function of that name');
select is((select coalesce(string_agg(b.name,' ' order by b.name),'') from r4b_bodies b
    where b.name not in (select name from restated_bodies)
      and not coalesce(b.body_sha256=any(pg_temp.installed_sha(b.name)),false)),'',
  'pin: every other function the memory migration defines (48 of them, the apply step among them) is installed with exactly its body there: the new migration changed none');
select is((select coalesce(string_agg(b.name,' ' order by b.name),'') from restated_bodies b
    where pg_temp.installed_sha(b.name) is distinct from array[b.body_sha256]),'',
  'the saving step and the read are installed with the bodies of the new migration, one function each');
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='ai' and p.proname like 'solmind\_memory\_%'),79,'pin: still seventy-nine memory functions');
select ok((select count(*)=2 and bool_and(p.prosecdef and p.proowner='postgres'::regrole
    and has_function_privilege('service_role',p.oid,'EXECUTE')
    and not has_function_privilege('authenticated',p.oid,'EXECUTE') and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('public',p.oid,'EXECUTE')
    and p.proconfig @> array['search_path=""','lock_timeout=2000ms','statement_timeout=5000ms'])
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('solmind_settle_explorer_conversation_turn_v4','solmind_read_explorer_conversation_v3'))
  and (select p.pronargs=32 and p.proargnames[32]='p_memory' from pg_proc p
    where p.oid='public.solmind_settle_explorer_conversation_turn_v4(uuid,uuid,uuid,uuid,text,uuid,text,text,smallint,boolean,text,text,text,text,text,text,text,smallint,boolean,boolean,uuid,jsonb,jsonb,jsonb,jsonb,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb)'::regprocedure)
  and (select p.pronargs=5 from pg_proc p
    where p.oid='public.solmind_read_explorer_conversation_v3(uuid,uuid,uuid,uuid,text)'::regprocedure),
  'pin: the restated saving step (32 arguments) and read (5 arguments) keep their owner, their settings and their rights: the server role only');
-- The table check on the model call record, evaluated as installed (the helper of
-- explorer_failed_reply_reason_test.sql): which reason a call may carry.
create function pg_temp.error_summary_allowed(status_value text,contract_value text,reason text,saved boolean default false)
returns boolean language plpgsql as $$
declare expression text; allowed boolean;
begin
  select pg_get_expr(c.conbin,c.conrelid) into strict expression from pg_constraint c
    where c.conrelid='ai.ai_model_invocation'::regclass and c.conname='ai_model_invocation_error_summary_check';
  execute 'select ('||expression||') from (select $1::text as request_status,$2::text as dispatch_contract_version,'
    ||'$3::text as error_summary,$4::uuid as ai_interaction_message_id) candidate'
    into allowed using status_value,contract_value,reason,case when saved then pg_temp.gid(99999) else null::uuid end;
  return allowed;
end $$;
select ok(pg_temp.error_summary_allowed('completed','virtual-guide-predispatch-evidence.v3','memory_refused'),
  'table check: a completed call of the current Send design with no saved reply may carry memory_refused');
select is(jsonb_build_array(
  pg_temp.error_summary_allowed('completed','virtual-guide-predispatch-evidence.v3','memory_refused',true),
  pg_temp.error_summary_allowed('canceled','virtual-guide-predispatch-evidence.v3','memory_refused'),
  pg_temp.error_summary_allowed('started','virtual-guide-predispatch-evidence.v3','memory_refused'),
  pg_temp.error_summary_allowed('completed','older-contract','memory_refused'),
  pg_temp.error_summary_allowed('completed',null,'memory_refused'),
  pg_temp.error_summary_allowed('canceled','older-contract','memory_refused')),
  '[false,false,false,false,false,false]'::jsonb,
  'table check: memory_refused is refused with a saved reply, for a canceled call, for a call still in progress, for an older design and for none');
select ok(pg_temp.error_summary_allowed('failed','virtual-guide-predispatch-evidence.v3','memory_refused')
  and pg_temp.error_summary_allowed('failed','older-contract','memory_refused'),
  'table check, unchanged: a failed call may carry any words that are not blank (the old allowance); the saving step, not this check, keeps memory_refused away from failed calls');
select is((select jsonb_object_agg(v.reason,jsonb_build_array(
    pg_temp.error_summary_allowed('completed','virtual-guide-predispatch-evidence.v3',v.reason),
    pg_temp.error_summary_allowed('canceled','virtual-guide-predispatch-evidence.v3',v.reason)))
  from unnest(array['deadline','transport_failed','invalid_response','delivery_canceled_before_dispatch',
    'dispatch_not_admitted','trusted_render_unavailable','provider_unavailable','Other words']) v(reason)),
  '{"deadline":[false,true],"transport_failed":[false,true],"invalid_response":[true,true],
    "delivery_canceled_before_dispatch":[false,true],"dispatch_not_admitted":[false,true],
    "trusted_render_unavailable":[true,false],"provider_unavailable":[false,false],"Other words":[false,false]}'::jsonb,
  'table check, unchanged for every other reason (completed, canceled): as 20261106030000 defined it');

-- ---------------------------------------------------------------------------
-- Conversation F1: the limit of 166 open stops.
-- ---------------------------------------------------------------------------
select pg_temp.use_conversation(1,6201);
select is(pg_temp.start_conversation(),'created','fixture: conversation F1 starts');
select ok(pg_temp.say(1,'I knit. I sew.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They knit.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(1),'I knit')))))),'F1: one note');
select ok(pg_temp.say(2,'Not eighty-three things.',pg_temp.memory(changes=>
  (select jsonb_agg(pg_temp.not_now('First lot '||g::text,pg_temp.m(2)) order by g) from generate_series(1,83) g))),
  'F1: eighty-three "not now" in one answer');
select ok(pg_temp.say(3,'Not eighty-two more.',pg_temp.memory(changes=>
  (select jsonb_agg(pg_temp.not_now('Second lot '||g::text,pg_temp.m(3)) order by g) from generate_series(1,82) g))),
  'F1: eighty-two more');
select is(jsonb_build_array(pg_temp.open_n(),pg_temp.top_n()),'[165,165]'::jsonb,'fixture: 165 stops are open, numbered to 165');
select ok(pg_temp.say(4,'Not the last place now.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The last place',pg_temp.m(4))))),
  'check 1, the limit of 166: a saving step that brings the conversation to 166 open stops succeeds, with its reply saved');
select is(jsonb_build_array(pg_temp.open_n(),pg_temp.top_n()),'[166,166]'::jsonb,
  'check 1, the limit of 166: 166 stops are open; the numbering stands at 166, so 833 numbers are to spare');
-- The refused Send. Its preparation carries a safety assessment (the app's own level 1).
create temp table mem5 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like fudge.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(5))))),
  jsonb_build_array(pg_temp.not_now('One too many',pg_temp.m(5)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(5,lvl=>1,body_override=>'Not one more now. I like fudge.')),
  'fixture: a Send is prepared; the app''s own safety check gave it level 1');
select pg_temp.keep('s5',5);
select is(pg_temp.turn(5),jsonb_build_object('send','started','reply',null,'call','started','reason',null,'callMessage',null,
  'waitingFor',pg_temp.o(5),'revision',(select revision from ai.explorer_conversation_state where conversation_id=pg_temp.cv()),
  'attention',null,'fallbackLevel',1,'modelLevel',null,'modelCall',pg_temp.inv(5)),
  'fixture: the prepared Send is started, its model call is started, the conversation waits for it, and its safety assessment (level 1) is kept');
select throws_ok($$select * from pg_temp.settle_private(5,model=>1,memory=>(select p from mem5))$$,'P0001',
  'solmind_explorer_memory_stop_ceiling',
  'check 1, the limit of 166: with numbers to spare, a saving step that adds a 167th open stop fails with P0001 and exactly solmind_explorer_memory_stop_ceiling');
select is(pg_temp.changed('s5',5),'{}'::jsonb,
  'check 1, the limit of 166: after the refusal nothing differs from before it: the Send and its model call are still started, the conversation still waits, no row was added to any message, Compass, Waypoint, offer, memory, safety or audit table, and the read gives the same notes, stops and waiting requests');
select is(jsonb_build_array(pg_temp.last_message(),
    exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(5)),
    pg_temp.turn(5)->'fallbackLevel',pg_temp.turn(5)->'modelLevel',
    pg_temp.records(5),exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',5,0)),
    pg_temp.labelled('One too many'),pg_temp.open_n()),
  jsonb_build_array(jsonb_build_array('user',pg_temp.m(5),'Not one more now. I like fudge.'),false,1,null,0,false,0,166),
  'check 1, read back: the Explorer''s message saved during preparation is there and unanswered (it is the newest message; no reply exists), the Send''s safety assessment from its preparation is kept (the model''s level given to the refused saving step is not), the refused saving step left no record, note, stop or waiting request, and the 166 stops are in force');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.plain_any(),pg_temp.retry(5)),'["ok:","ok:","exact_replay:"]'::jsonb,
  'the plain-read mark: before the close no read carries a mark (the Send still waits)');
-- The reason is accepted in one shape only.
select throws_ok($$select * from pg_temp.settle_private(5,model=>1,kind=>'none',status_name=>'failed',failure_reason=>'memory_refused')$$,
  'P0001','solmind_explorer_private_invalid_input','the new clause: memory_refused with status failed and a model level is refused as invalid input');
select throws_ok($$select * from pg_temp.settle_private(5,model=>null,minor_flag=>null,kind=>'none',status_name=>'failed',failure_reason=>'memory_refused')$$,
  'P0001','solmind_explorer_private_invalid_input','the new clause: memory_refused with status failed and no model level is refused');
select throws_ok($$select * from pg_temp.settle_private(5,model=>null,minor_flag=>null,kind=>'none',status_name=>'canceled',failure_reason=>'memory_refused')$$,
  'P0001','solmind_explorer_private_invalid_input','the new clause: memory_refused with status canceled and no model level is refused');
select throws_ok($$select * from pg_temp.settle_private(5,model=>1,kind=>'none',status_name=>'canceled',failure_reason=>'memory_refused')$$,
  'P0001','solmind_explorer_private_invalid_input','the new clause: memory_refused with status canceled and a model level is refused');
select throws_ok($$select * from pg_temp.settle_private(5,model=>null,minor_flag=>null,kind=>'none',status_name=>'completed',failure_reason=>'memory_refused')$$,
  'P0001','solmind_explorer_private_invalid_input','memory_refused with status completed and no model level is refused');
select throws_ok($$select * from pg_temp.settle_private(5,model=>1,kind=>'ordinary',status_name=>'completed',failure_reason=>'memory_refused')$$,
  'P0001','solmind_explorer_private_invalid_input','memory_refused with a reply (kind ordinary) is refused');
select throws_ok($$select * from pg_temp.settle_private(5,model=>1,kind=>'none',status_name=>'completed',failure_reason=>'memory_refuse')$$,
  'P0001','solmind_explorer_private_invalid_input','a reason outside the list is still refused');
select is(pg_temp.changed('s5',5),'{}'::jsonb,'none of those refused calls changed anything');
-- The closing write.
select is(pg_temp.close_turn(5,1),'["ok",false,true,true]'::jsonb,
  'check 3: the closing write with the app''s parameters (completed, no reply, the model''s level, the reason memory_refused) returns ok with no saved reply, and gives the conversation and the safety policy back');
select is(pg_temp.changed('s5',5),pg_temp.closing_effect('s5',5,1),
  'check 3: it completes the Send and its model call, records the reason memory_refused, clears the wait, adds 1 to the revision and keeps the model''s level (with the one audit event of the safety record), and changes nothing else: no message, no Compass, Waypoint, offer or attention change, no memory row, the same notes and stops');
select is(jsonb_build_array(pg_temp.turn(5)->'callMessage',pg_temp.turn(5)->'reply',pg_temp.turn(5)->'modelLevel',
    pg_temp.turn(5)->'modelCall',pg_temp.stamps(5)->0<>'null'::jsonb,pg_temp.stamps(5)->2<>'null'::jsonb,
    (select i.dispatch_contract_version from ai.ai_model_invocation i where i.ai_model_invocation_id=pg_temp.inv(5)),
    pg_temp.safety_audit(5)),
  jsonb_build_array(null,null,1,pg_temp.inv(5),true,true,'virtual-guide-predispatch-evidence.v3',
    'protected_ai_record_enriched/protected_record_enriched'),
  'check 3, read back: the model call record is completed with no message and the reason memory_refused under the current Send design; the model''s level 1 is stored in the Send''s safety record, tied to that call; the one new audit event is that record''s own');
create temp table st5 as select pg_temp.stamps(5) as j;
select pg_temp.keep('c5',5);
-- Repeated.
select is(pg_temp.close_turn(5,1),'["exact_replay",false,true,true]'::jsonb,
  'check 7: the closing write repeated returns exact_replay with no saved reply');
select is(jsonb_build_array(pg_temp.changed('c5',5),pg_temp.stamps(5)),jsonb_build_array('{}'::jsonb,(select j from st5)),
  'check 7: nothing is written twice: nothing differs from the state after the first closing write (the revision is not raised again), and the completion times, the terminal fingerprint and the last activity are the first write''s');
select throws_ok($$select * from pg_temp.settle_private(5,model=>0,kind=>'none',status_name=>'completed',failure_reason=>'memory_refused')$$,
  'P0001','solmind_explorer_private_operation_conflict','a closing write for the closed Send with another model level is refused as a conflict');
select throws_ok($$select * from pg_temp.settle_private(5,model=>1,kind=>'none',status_name=>'completed',failure_reason=>'invalid_response')$$,
  'P0001','solmind_explorer_private_operation_conflict','the recorded reason cannot be rewritten to invalid_response');
select throws_ok($$select * from pg_temp.settle_private(5,model=>1,memory=>(select p from mem5))$$,
  'P0001','solmind_explorer_private_operation_conflict','after the close the refused reply cannot be saved any more: the original saving step is refused as a conflict');
select is(pg_temp.changed('c5',5),'{}'::jsonb,'none of those refused calls changed anything');
-- The reads.
select is(pg_temp.retry(5),'exact_replay:latest replay',
  'check 6: an exact Retry''s read of the closed Send returns exact_replay with replayMemoryRefused true and no replayFailedReply (and, the Send being the latest, latestSendMemoryRefused true); the marks are in the authority object only');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.plain_any()),'["ok:latest","ok:latest"]'::jsonb,
  'the plain-read mark: after the close a plain read (a Reload), with the conversation named or not, carries latestSendMemoryRefused true and no replay mark');
select is((select r.outcome||':'||pg_temp.flags(r.authority_context) from public.solmind_read_explorer_conversation_v3(pg_temp.gid(4),pg_temp.gid(54)) r),
  'ok:','the plain-read mark: another Explorer''s read carries no mark');
-- A prepare step that inserts no row leaves the mark.
select pg_temp.make_intent(6,'Hello again?');
update lifecycle_intent set revision=revision-1 where slot=6;
select is((select outcome||':'||dispatch_permitted::text from pg_temp.prepare_private(6)),'stale_revision:false',
  'fixture: a prepare step that is refused for a stale revision');
select is(jsonb_build_array(exists(select 1 from ai.explorer_conversation_operation where operation_id=pg_temp.o(6)),
    exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.m(6)),pg_temp.plain(),pg_temp.changed('c5',5)),
  '[false,false,"ok:latest",{}]'::jsonb,
  'the plain-read mark: a prepare step that saves no Send (here: stale revision) leaves the mark set, and changes nothing');
-- The next Send.
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(7,body_override=>'Hello?')),
  'check 5 (case 1): after the close the next Send''s prepare step succeeds');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.plain_any(),pg_temp.retry(5)),'["ok:","ok:","exact_replay:replay"]'::jsonb,
  'the plain-read mark ends when the next Send is prepared, while that Send still waits; the older closed Send behind it keeps replayMemoryRefused on its own exact Retry and no longer has latestSendMemoryRefused');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(7)),
  'check 5 (case 1): and its saving step succeeds with a saved reply');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.retry(5),pg_temp.retry(7)),'["ok:","exact_replay:replay","exact_replay:"]'::jsonb,
  'the plain-read mark stays absent after that Send is saved; the saved Send''s own exact Retry carries no mark');
select is(jsonb_build_array(exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(5)),
    pg_temp.records(5),exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',5,0)),
    pg_temp.labelled('One too many'),pg_temp.open_n(),
    (select jsonb_agg(x.who order by x.n) from (select m.sender_type as who,m.sequence_number as n from ai.ai_interaction_message m
      where m.ai_interaction_session_id=pg_temp.cv() order by m.sequence_number desc limit 3) x)),
  '[false,0,false,0,166,["user","user","ai"]]'::jsonb,
  'check 5 (case 1): the refused reply added nothing, then or later: no reply, record, note, stop or waiting request of it; 166 stops stay open; the closed Send''s message is followed by the next Send''s message and its reply');
-- The waiting-request path. One stop is lifted (165 open); then a stop that takes the 166th
-- place and more than three seconds, and a stop after it that is not started in time: kept as a
-- waiting request it would be the 167th open stop.
select ok(pg_temp.say(8,'What about the last place?',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('remember_again',stop_id=>pg_temp.did('stop',4,0))))),'F1: the Virtual Guide asks about the last place');
select ok(pg_temp.say(9,'Yes, remember it again.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',8,0),'yes',pg_temp.m(9))))),'F1: the Explorer lifts that stop');
select is(jsonb_build_array(pg_temp.open_n(),pg_temp.top_n()),'[165,166]'::jsonb,'fixture: 165 stops are open; the numbering stands at 166');
create temp table mem10 as select pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The slow lock',pg_temp.m(10)),pg_temp.not_now('The far lock',pg_temp.m(10)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(10,lvl=>1,body_override=>'Not the slow lock, not the far lock.')),
  'fixture: a Send is prepared (level 1 from the app''s own check)');
select pg_temp.keep('s10',10);
select throws_ok($$select * from pg_temp.settle_private(10,model=>1,memory=>(select p from mem10))$$,'P0001',
  'solmind_explorer_memory_stop_ceiling',
  'check 1, the waiting-request path: when the 166th place is taken, a waiting stop request that needs a new open place fails the saving step with P0001 and exactly solmind_explorer_memory_stop_ceiling, not solmind_explorer_memory_outstanding_unsaved');
select is(pg_temp.changed('s10',10),'{}'::jsonb,
  'check 1, the waiting-request path: after the refusal nothing differs from before it (the stop that took the 166th place is undone with the rest: 165 stops are open; Send and model call started; the conversation waits; no row added)');
select is(jsonb_build_array(pg_temp.last_message(),pg_temp.turn(10)->'fallbackLevel',pg_temp.records(10),
    pg_temp.labelled('The slow lock'),pg_temp.labelled('The far lock'),pg_temp.open_n()),
  jsonb_build_array(jsonb_build_array('user',pg_temp.m(10),'Not the slow lock, not the far lock.'),1,0,0,0,165),
  'check 1, the waiting-request path, read back: the Explorer''s message is there and unanswered, the safety assessment is kept, no stop and no waiting request of the refused answer exists, the 165 stops are in force');
update b2_switch set on_now=false where what='slow';
select is(pg_temp.close_turn(10,1),'["ok",false,true,true]'::jsonb,'check 3, again for this refusal: the closing write returns ok with no saved reply');
select is(pg_temp.changed('s10',10),pg_temp.closing_effect('s10',10,1),
  'check 3, again: it changes only the Send, its model call, the reason, the wait, the revision and the kept model level (with its one audit event)');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.retry(10),pg_temp.retry(5)),
  '["ok:latest","exact_replay:latest replay","exact_replay:latest replay"]'::jsonb,
  'check 6, again: both closed Sends give replayMemoryRefused on their own exact Retry, never replayFailedReply; latestSendMemoryRefused is about the conversation, so the exact Retry of the older closed Send carries it too while the latest Send is one closed with that reason');
select ok(pg_temp.say(11,'Go on.'),'check 5 (case 1, the waiting-request path): the next Send is prepared and saved with a reply');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.records(10),pg_temp.labelled('The slow lock'),pg_temp.labelled('The far lock'),pg_temp.open_n()),
  '["ok:",0,0,0,165]'::jsonb,'check 5: the refused answer added nothing; the mark has ended');
select is(pg_temp.end_conversation(7201),'ok','fixture: conversation F1 ends');

-- ---------------------------------------------------------------------------
-- Conversation F2: stop number 999. One rollback-only row is written with the rows guard off
-- to bring the numbering to 998 (as the saving test does).
-- ---------------------------------------------------------------------------
select pg_temp.use_conversation(1,6202);
select is(pg_temp.start_conversation(),'created','fixture: conversation F2 starts');
select ok(pg_temp.say(20,'Hello.'),'F2: a first Send');
alter table ai.explorer_memory_conversation_record disable trigger explorer_memory_conversation_record_guard;
insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,stop_number,
    label,source_message_id,recorded_operation_id)
  values(pg_temp.gid(4998),pg_temp.gid(1),pg_temp.gid(6202),'not_now',998,'Far ahead',pg_temp.m(20),pg_temp.o(20));
alter table ai.explorer_memory_conversation_record enable trigger explorer_memory_conversation_record_guard;
select ok(pg_temp.say(21,'Not the near hill now.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The near hill',pg_temp.m(21))))),
  'check 1, number 999: a saving step that uses stop number 999 succeeds, with its reply saved');
select is(jsonb_build_array(
  (select stop_number from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',21,0)),pg_temp.open_n()),
  '[999,2]'::jsonb,'check 1, number 999: the stop has number 999; 2 stops are open, so 164 open places are to spare');
create temp table mem22 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like scones.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(22))))),
  jsonb_build_array(pg_temp.not_now('One number too many',pg_temp.m(22)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(22,lvl=>1,body_override=>'Not that now. I like scones.')),
  'fixture: a Send is prepared (level 1 from the app''s own check)');
select pg_temp.keep('s22',22);
select throws_ok($$select * from pg_temp.settle_private(22,model=>1,memory=>(select p from mem22))$$,'P0001',
  'solmind_explorer_memory_stop_ceiling',
  'check 1, number 999: with open places to spare, a saving step that needs stop number 1000 fails with P0001 and exactly solmind_explorer_memory_stop_ceiling');
select is(pg_temp.changed('s22',22),'{}'::jsonb,
  'check 1, number 999: after the refusal nothing differs from before it (Send and model call started; the conversation waits; no row added; the same stops)');
select is(jsonb_build_array(pg_temp.last_message(),
    exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(22)),
    pg_temp.turn(22)->'fallbackLevel',pg_temp.records(22),
    exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',22,0)),
    pg_temp.labelled('One number too many'),pg_temp.top_n(),pg_temp.open_n()),
  jsonb_build_array(jsonb_build_array('user',pg_temp.m(22),'Not that now. I like scones.'),false,1,0,false,0,999,2),
  'check 1, number 999, read back: the Explorer''s message is there and unanswered, the safety assessment is kept, no record, note or stop of the refused answer exists, no number above 999 was given, the 2 stops are in force');
select is(pg_temp.close_turn(22,1),'["ok",false,true,true]'::jsonb,'check 3 (case 2): the closing write returns ok with no saved reply');
select is(pg_temp.changed('s22',22),pg_temp.closing_effect('s22',22,1),
  'check 3 (case 2): it changes only the Send, its model call, the reason, the wait, the revision and the kept model level (with its one audit event)');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.retry(22)),'["ok:latest","exact_replay:latest replay"]'::jsonb,
  'check 6 (case 2): the plain read and the exact Retry''s read carry the new marks, not replayFailedReply');
select ok(pg_temp.say(23,'Hello?'),'check 5 (case 2): the next Send is prepared and saved with a reply');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.records(22),pg_temp.labelled('One number too many'),pg_temp.top_n(),pg_temp.open_n(),
    exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',22,0))),
  '["ok:",0,0,999,2,false]'::jsonb,'check 5 (case 2): the refused answer added nothing; the mark has ended');
select is(pg_temp.end_conversation(7202),'ok','fixture: conversation F2 ends');

-- ---------------------------------------------------------------------------
-- Conversation F3: a waiting stop request that cannot be saved, and the pins.
-- ---------------------------------------------------------------------------
select pg_temp.use_conversation(1,6203);
select is(pg_temp.start_conversation(),'created','fixture: conversation F3 starts');
select ok(pg_temp.say(30,'Not the locked room. Not the open door.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The locked room',pg_temp.m(30)),pg_temp.not_now('The open door',pg_temp.m(30))))),
  'F3: a stop the memory rules refuse (the test makes them), and one they accept');
select is(jsonb_build_array(pg_temp.waiting_requests(),
    exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',30,0)),
    exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',30,1) and label='The open door')),
  jsonb_build_array(jsonb_build_array(jsonb_build_object('kind','not_now','scope',null,'topicId',null,'label','The locked room')),false,true),
  'fixture: the refused stop is kept as a waiting request; the other is recorded');
-- Nothing is in the way of the locked room any more, so the next prepare step records it. The
-- next answer's own stop is refused, and its waiting request cannot be saved.
update b2_switch set on_now=false where what='locked';
update b2_switch set on_now=true where what='waiting';
create temp table mem31 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like crumpets.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(31))))),
  jsonb_build_array(pg_temp.not_now('The barred attic',pg_temp.m(31)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(31,lvl=>1,body_override=>'Not the barred attic. I like crumpets.')),
  'fixture: a Send is prepared (level 1 from the app''s own check)');
select is(jsonb_build_array(pg_temp.waiting_requests(),
    (select jsonb_build_array(r.record_kind,r.label,r.source_message_id,r.stop_number is not null)
      from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('stop',30,0)),
    exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'stops') s where s->>'label'='The locked room')),
  jsonb_build_array('[]'::jsonb,jsonb_build_array('not_now','The locked room',pg_temp.m(30),true),true),
  'check 4: the waiting request, tried again while this Send was prepared, is recorded as a stop under its own message and is in force');
select pg_temp.keep('s31',31);
select throws_ok($$select * from pg_temp.settle_private(31,model=>1,memory=>(select p from mem31))$$,'P0001',
  'solmind_explorer_memory_outstanding_unsaved',
  'check 2: when the waiting request''s save is forced to fail, the saving step fails with P0001 and exactly solmind_explorer_memory_outstanding_unsaved');
select is(pg_temp.changed('s31',31),'{}'::jsonb,
  'check 2: after the refusal nothing differs from before it: the Send and its model call are still started, the conversation still waits, no row was added to any message, Compass, Waypoint, offer, memory, safety or audit table, and the read gives the same notes, stops and waiting requests');
select is(jsonb_build_array(pg_temp.last_message(),
    exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(31)),
    pg_temp.turn(31)->'fallbackLevel',pg_temp.turn(31)->'modelLevel',pg_temp.records(31),
    exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',31,0)),
    pg_temp.labelled('The barred attic'),pg_temp.waiting_requests(),
    exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',30,0) and stop_number is not null),
    exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'stops') s where s->>'label'='The locked room')),
  jsonb_build_array(jsonb_build_array('user',pg_temp.m(31),'Not the barred attic. I like crumpets.'),false,1,null,0,false,0,'[]'::jsonb,true,true),
  'checks 2 and 4, read back: the Explorer''s message is there and unanswered, the safety assessment is kept, the refused answer left no record, note, stop or waiting request, and the stop recorded while this Send was prepared stays recorded and in force');
update b2_switch set on_now=false where what='waiting';
select is(pg_temp.close_turn(31,1),'["ok",false,true,true]'::jsonb,'check 3 (case 3): the closing write returns ok with no saved reply');
select is(pg_temp.changed('s31',31),pg_temp.closing_effect('s31',31,1),
  'checks 3 and 4 (case 3): it changes only the Send, its model call, the reason, the wait, the revision and the kept model level (with its one audit event); the stop recorded during preparation is untouched');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.retry(31)),'["ok:latest","exact_replay:latest replay"]'::jsonb,
  'check 6 (case 3): the plain read and the exact Retry''s read carry the new marks, not replayFailedReply');
select is(pg_temp.close_turn(31,1),'["exact_replay",false,true,true]'::jsonb,'check 7 (case 3): the closing write repeated returns exact_replay');
select is(pg_temp.changed('s31',31),pg_temp.closing_effect('s31',31,1),'check 7 (case 3): and writes nothing again');
select ok(pg_temp.say(32,'Hello?'),'check 5 (case 3): the next Send is prepared and saved with a reply');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.records(31),pg_temp.labelled('The barred attic'),pg_temp.waiting_requests(),
    exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',31,0)),
    exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'stops') s where s->>'label'='The locked room')),
  '["ok:",0,0,[],false,true]'::jsonb,
  'checks 4 and 5 (case 3): the refused answer added nothing; the mark has ended; the stop recorded during the closed Send''s preparation is still in force');
-- Pin, case 5: a hold that cannot be saved stays a plain failure and the Send keeps waiting.
select ok(pg_temp.say(33,'I walk. I swim.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They walk.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(33),'I walk'))),
  pg_temp.note('They swim.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(33),'I swim')))))),'F3: two notes');
create temp table mem34 as select pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.non_use('material',pg_temp.did('note',33,0),null,'The walks',pg_temp.m(33)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(34,body_override=>'Do not use the walks.')),
  'fixture: a Send is prepared; its answer''s stop names a note and rests on another message, so it is not recorded and the note needs a hold');
update b2_switch set on_now=true where what='hold';
select pg_temp.keep('s34',34);
select throws_ok($$select * from pg_temp.settle_private(34,memory=>(select p from mem34))$$,'22012',null,
  'pin, case 5: when the hold cannot be saved the saving step fails with the plain error itself (here a division by zero), not with either of the two named refusals');
select is(jsonb_build_array(pg_temp.changed('s34',34),pg_temp.turn(34)->'send',pg_temp.turn(34)->'waitingFor',pg_temp.plain(),pg_temp.retry(34)),
  jsonb_build_array('{}'::jsonb,'started',pg_temp.o(34),'ok:','exact_replay:'),
  'pin, case 5: nothing differs from before; the Send is still started and the conversation still waits for it; no read marks it');
update b2_switch set on_now=false where what='hold';
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(34,memory=>(select p from mem34))),
  'pin, case 5: the Send was still open: the same saving step, once the hold can be saved, completes with its reply');
select ok(ai.solmind_memory_point_held_v1(pg_temp.did('note',33,0)),'pin, case 5: and the note is then held');
-- Pin, case 6: a mismatch the second time through. The wrapper below exists only inside this
-- rolled-back test: the first stop is saved; a real statement time limit strikes while the
-- second is being recorded (one sleep); the second time through, saving the first stop again
-- gives another answer than "saved" (the wrapper returns already_stopped for it, once).
create temp sequence b2_mole_calls;
create temp sequence b2_pier_calls;
create temp table b2_saved as select pg_get_functiondef(
  'ai.solmind_memory_record_stop_v1(uuid,uuid,uuid,text,text,text,uuid,uuid[],uuid,uuid,uuid,uuid)'::regprocedure) as definition;
alter function ai.solmind_memory_record_stop_v1(uuid,uuid,uuid,text,text,text,uuid,uuid[],uuid,uuid,uuid,uuid)
  rename to solmind_memory_record_stop_v1_real;
create function ai.solmind_memory_record_stop_v1(p_actor uuid,p_conversation uuid,p_record_id uuid,
  p_kind text,p_scope text,p_label text,p_compass_topic_id uuid,p_point_ids uuid[],p_source_message_id uuid,
  p_operation_id uuid default null,p_replaces_record_id uuid default null,p_outstanding_id uuid default null)
returns text language plpgsql volatile set search_path='' as $$
declare answer text;
begin
  if p_label='The mole' then
    if nextval('pg_temp.b2_mole_calls')=2 then return 'already_stopped'; end if;
  end if;
  answer:=ai.solmind_memory_record_stop_v1_real(p_actor,p_conversation,p_record_id,p_kind,p_scope,p_label,
    p_compass_topic_id,p_point_ids,p_source_message_id,p_operation_id,p_replaces_record_id,p_outstanding_id);
  if p_label='The pier end' then
    if nextval('pg_temp.b2_pier_calls')=1 then perform pg_sleep(4); end if;
  end if;
  return answer;
end $$;
create temp table mem35 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like sloes.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(35))))),
  jsonb_build_array(pg_temp.not_now('The mole',pg_temp.m(35)),pg_temp.not_now('The pier end',pg_temp.m(35)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(35,body_override=>'Not the mole, not the pier end. I like sloes.')),
  'fixture: a Send is prepared');
select pg_temp.keep('s35',35);
set local statement_timeout='2s';
select throws_ok($$select * from pg_temp.settle_private(35,memory=>(select p from mem35))$$,'P0001',
  'solmind_explorer_memory_apply_second_pass_mismatch',
  'pin, case 6: a mismatch the second time through fails the saving step with its own message, which is neither of the two named refusals');
set local statement_timeout='900s';
select is(jsonb_build_array(currval('pg_temp.b2_mole_calls'),currval('pg_temp.b2_pier_calls')),'[2,1]'::jsonb,
  'fixture: the first stop was saved once and tried a second time; the time limit struck during the second stop');
select is(jsonb_build_array(pg_temp.changed('s35',35),pg_temp.turn(35)->'send',pg_temp.turn(35)->'waitingFor',pg_temp.plain(),pg_temp.retry(35)),
  jsonb_build_array('{}'::jsonb,'started',pg_temp.o(35),'ok:','exact_replay:'),
  'pin, case 6: nothing differs from before; the Send is still started and the conversation still waits for it; no read marks it');
drop function ai.solmind_memory_record_stop_v1(uuid,uuid,uuid,text,text,text,uuid,uuid[],uuid,uuid,uuid,uuid);
alter function ai.solmind_memory_record_stop_v1_real(uuid,uuid,uuid,text,text,text,uuid,uuid[],uuid,uuid,uuid,uuid)
  rename to solmind_memory_record_stop_v1;
select is(pg_get_functiondef('ai.solmind_memory_record_stop_v1(uuid,uuid,uuid,text,text,text,uuid,uuid[],uuid,uuid,uuid,uuid)'::regprocedure),
  (select definition from b2_saved),'fixture: the function the test wrapped is back as the migration defines it');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(35,memory=>(select p from mem35))),
  'pin, case 6: the Send was still open: the same saving step, with nothing in its way, completes with its reply');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',35,0) and label='The mole')
  and exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',35,1) and label='The pier end'),
  'pin, case 6: and both stops are then recorded');
-- Pin: a second cancellation during the apply step. A real second cancel request needs a second
-- connection, which a rolled-back trial cannot have; the test trigger raises an error with the
-- cancellation's own code (57014) each time the marked stop is saved, so the first is caught by
-- the apply step and the second, the second time through, leaves it.
create temp table mem36 as select pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The lull',pg_temp.m(36)),pg_temp.not_now('The squall',pg_temp.m(36)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(36,body_override=>'Not the lull, not the squall.')),
  'fixture: a Send is prepared');
update b2_switch set on_now=true where what='squall';
select pg_temp.keep('s36',36);
select is(pg_temp.caught($$select * from pg_temp.settle_private(36,memory=>(select p from mem36))$$),
  '57014 canceling statement (raised by the test)',
  'pin: a second cancellation during the apply step leaves the saving step as a cancellation (code 57014), not as one of the two named refusals');
select is(jsonb_build_array(pg_temp.changed('s36',36),pg_temp.turn(36)->'send',pg_temp.turn(36)->'waitingFor',pg_temp.plain(),pg_temp.retry(36)),
  jsonb_build_array('{}'::jsonb,'started',pg_temp.o(36),'ok:','exact_replay:'),
  'pin: after it nothing differs from before; the Send is still started and the conversation still waits for it; no read marks it');
update b2_switch set on_now=false where what='squall';
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(36,memory=>(select p from mem36))),
  'pin: the Send was still open: the same saving step, with nothing in its way, completes with its reply');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',36,0) and label='The lull')
  and exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',36,1) and label='The squall'),
  'pin: and both stops are then recorded');
select is(pg_temp.end_conversation(7203),'ok','fixture: conversation F3 ends');

-- ---------------------------------------------------------------------------
-- Conversation F4: a Send closed with no saving step (case 4), other reasons, another device.
-- ---------------------------------------------------------------------------
select pg_temp.use_conversation(1,6204);
select is(pg_temp.start_conversation(),'created','fixture: conversation F4 starts');
select ok(pg_temp.say(50,'Hello.'),'F4: a first Send');
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(51,body_override=>'Do not use that thing I said.')),
  'fixture: a Send is prepared; the app refuses its answer itself, so no saving step runs (case 4)');
select pg_temp.keep('s51',51);
select is(pg_temp.close_turn(51,0),'["ok",false,true,true]'::jsonb,
  'check 5 (case 4): the closing write alone, with no saving step before it, returns ok with no saved reply');
select is(pg_temp.changed('s51',51),pg_temp.closing_effect('s51',51,0),
  'checks 3 and 5 (case 4): it changes only the Send, its model call, the reason, the wait and the revision (all levels are 0, so no safety record is kept); nothing of a reply exists');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.retry(51),pg_temp.last_message()),
  jsonb_build_array('ok:latest','exact_replay:latest replay',jsonb_build_array('user',pg_temp.m(51),'Do not use that thing I said.')),
  'check 6 (case 4): the new marks, not replayFailedReply; the Explorer''s message is there and unanswered');
select ok(pg_temp.say(52,'Hello again.'),'check 5 (case 4): the next Send is prepared and saved with a reply');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.retry(51)),'["ok:","exact_replay:replay"]'::jsonb,
  'check 5 (case 4): the plain-read mark has ended; the closed Send keeps replayMemoryRefused on its own exact Retry');
-- Other failure reasons keep today's mark and set neither new one.
select ok(pg_temp.send_failed(53,'And now?'),'F4: a Send that fails with the reason invalid_response (status failed, no model level)');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.retry(53)),'["ok:","exact_replay:failed"]'::jsonb,
  'the plain-read mark stays absent when the latest Send failed for another reason; that Send''s exact Retry carries replayFailedReply and neither new mark');
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(54,body_override=>'And this?')),'fixture: a Send is prepared');
select ok((select outcome='ok' and not saved_reply from pg_temp.settle_private(54,model=>0,kind=>'none',status_name=>'completed',
  failure_reason=>'invalid_response')),'F4: a Send closed as completed with the reason invalid_response (an unusable model reply)');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.retry(54),pg_temp.turn(54)->'reason'),'["ok:","exact_replay:failed","invalid_response"]'::jsonb,
  'the same for a completed Send with the reason invalid_response: replayFailedReply on its exact Retry, neither new mark');
-- The model's level is kept by the closing write when no safety record existed before it.
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(55,body_override=>'One more.')),
  'fixture: a Send is prepared; the app''s own check gave level 0, so no safety record exists yet');
select pg_temp.keep('s55',55);
select is(pg_temp.close_turn(55,1),'["ok",false,true,true]'::jsonb,'check 3: a closing write that gives model level 1 returns ok');
select is(pg_temp.changed('s55',55),pg_temp.closing_effect('s55',55,1)||jsonb_build_object(
    'turn.fallbackLevel',jsonb_build_array(null,0),'turn.modelCall',jsonb_build_array(null,pg_temp.inv(55)),
    'rows.ai.explorer_safety_evidence',jsonb_build_array((select (k.s->'rows'->>'ai.explorer_safety_evidence')::integer from kept k where k.tag='s55'),
      (select (k.s->'rows'->>'ai.explorer_safety_evidence')::integer+1 from kept k where k.tag='s55'))),
  'check 3: the model''s level is stored: one safety record is added for the Send (the app''s level 0, the model''s level 1, tied to the model call) with its one audit event, and nothing else is added');
select is(pg_temp.safety_audit(55),'protected_ai_record_created/protected_record_created',
  'check 3: that audit event is the new safety record''s own');
-- A closing write whose delivery is no longer wanted, and one that carries a memory part anyway.
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(56,body_override=>'Another.')),'fixture: a Send is prepared');
select is(jsonb_build_array(pg_temp.plain(),pg_temp.retry(55)),'["ok:","exact_replay:replay"]'::jsonb,
  'the plain-read mark of the Send closed just before has ended with this prepare step');
select pg_temp.keep('s56',56);
select is(pg_temp.close_turn(56,0,false),'["ok",false,true,true]'::jsonb,
  'check 3: a closing write sent when delivery is no longer wanted is accepted the same way');
select is(pg_temp.changed('s56',56),pg_temp.closing_effect('s56',56,0),'check 3: with the same effect and no other');
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(57,body_override=>'And another.')),'fixture: a Send is prepared');
select pg_temp.keep('s57',57);
select is((select jsonb_build_array(s.outcome,s.saved_reply) from pg_temp.settle_private(57,model=>0,kind=>'none',status_name=>'completed',
    failure_reason=>'memory_refused',memory=>pg_temp.memory(
      jsonb_build_array(pg_temp.note('They like tea.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(57))))),
      jsonb_build_array(pg_temp.not_now('The stray stop',pg_temp.m(57))))) s),'["ok",false]'::jsonb,
  'a closing write that carried a memory part (the app sends none) is accepted');
select is(jsonb_build_array(pg_temp.changed('s57',57),pg_temp.records(57),pg_temp.labelled('The stray stop')),
  jsonb_build_array(pg_temp.closing_effect('s57',57,0),0,0),
  'and saves nothing of that memory part: no note, stop or waiting request; only the closing effect');
-- Another device: the Explorer signs in again elsewhere. An account has one active login, so the
-- first login ends and a new one begins.
select is(pg_temp.plain(),'ok:latest','fixture: on the first login the plain read carries the mark');
update identity.user_session set session_status='logged_out',ended_at=now() where user_session_id=pg_temp.gid(50);
insert into identity.user_session(user_session_id,user_account_id,active_role_context,created_at,expires_at,session_status)
  values(pg_temp.gid(51),pg_temp.gid(1),'explorer',now(),now()+interval '1 hour','active');
update cur set app=51;
select is(jsonb_build_array(pg_temp.plain(),pg_temp.plain_any()),'["ok:latest","ok:latest"]'::jsonb,
  'the plain-read mark on another device: a plain read under a new login of the same Explorer carries latestSendMemoryRefused true');
select throws_ok($$select pg_temp.retry(57)$$,'P0001','solmind_explorer_private_operation_conflict',
  'another device cannot make an exact Retry of the first login''s Send (the read refuses it), so there the plain-read mark is the only one');
select ok(pg_temp.say(58,'Hello from the other device.'),
  'check 5 on another device: the next Send, from the new login, is prepared and saved with a reply');
select is(pg_temp.plain(),'ok:','the plain-read mark has ended on the new login too');
select is(pg_temp.end_conversation(7204),'ok','fixture: conversation F4 ends');
select * from finish();
rollback;
