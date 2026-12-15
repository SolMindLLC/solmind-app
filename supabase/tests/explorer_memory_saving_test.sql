-- Memory step 2: saving during ordinary replies. Synthetic, rollback-only, plain psql proof.
-- Accounts, governance, conversations and replies below are invented fixtures; no AI call.
-- The fixture head is the one of explorer_memory_records_test.sql (itself the Waypoint offers
-- one), with the memory section in each context, the memory part in the settlement and the
-- time zone in the prepare step. Every settlement below goes through the public functions.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_catalog,pg_temp;
set local statement_timeout='900s';
select plan(855);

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

-- 1. Identities and privacy.
select ok((select count(*)=1 and bool_and(p.pronargs=32 and p.proargnames[32]='p_memory' and p.prosecdef
    and p.proowner='postgres'::regrole and has_function_privilege('service_role',p.oid,'EXECUTE')
    and not has_function_privilege('authenticated',p.oid,'EXECUTE') and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('public',p.oid,'EXECUTE')
    and p.proconfig @> array['lock_timeout=2000ms','statement_timeout=5000ms'])
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='solmind_settle_explorer_conversation_turn_v4'),
  'one settlement, 32 arguments, the last one the memory part, for the server role only');
select ok((select count(*)=1 and bool_and(p.proargnames[39]='p_time_zone' and p.proargnames[40]='p_utc_offset_minutes'
    and p.prosecdef and p.proowner='postgres'::regrole and has_function_privilege('service_role',p.oid,'EXECUTE')
    and not has_function_privilege('authenticated',p.oid,'EXECUTE') and not has_function_privilege('anon',p.oid,'EXECUTE')
    and not has_function_privilege('public',p.oid,'EXECUTE'))
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname='solmind_prepare_explorer_conversation_turn_v3' and p.pronargs=40)
  and not exists(select 1 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='solmind_prepare_explorer_conversation_turn_v3' and p.pronargs=38),
  'the prepare step takes the time zone and offset as arguments 39 and 40, for the server role only');
select is((select count(*)::integer from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname='ai' and c.relkind='r' and c.relname like 'explorer\_memory\_%'),12,'twelve memory tables');
select ok(c.relrowsecurity and not exists(select 1 from pg_policy p where p.polrelid=c.oid)
  and not has_table_privilege('service_role',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  and not has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  and not has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER')
  and not has_table_privilege('public',c.oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,REFERENCES,TRIGGER'),
  'the new table is private: row security on, no policy, none of the seven table rights for any API role')
  from pg_class c where c.oid='ai.explorer_memory_conversation_record'::regclass;
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='ai' and p.proname like 'solmind\_memory\_%'),79,'seventy-nine memory functions');
select ok(not has_function_privilege('service_role',p.oid,'EXECUTE')
  and not has_function_privilege('authenticated',p.oid,'EXECUTE') and not has_function_privilege('anon',p.oid,'EXECUTE')
  and not has_function_privilege('public',p.oid,'EXECUTE') and not p.prosecdef and p.proowner='postgres'::regrole,
  'internal function, no API role may run it: '||p.proname)
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='ai' and p.proname like 'solmind\_memory\_%' order by p.proname;
select is((select count(*)::integer from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname<>'ai' and p.proname like 'solmind%memory%'),0,'no memory function is reachable outside the internal schema');
select throws_ok('truncate ai.explorer_memory_conversation_record','P0001','solmind_explorer_memory_immutable',
  'the new table cannot be emptied in one stroke');
select ok(ai.solmind_memory_label_valid_v1(repeat('a',80)) and not ai.solmind_memory_label_valid_v1(repeat('a',81))
  and not ai.solmind_memory_label_valid_v1(' a') and not ai.solmind_memory_label_valid_v1('')
  and not ai.solmind_memory_label_valid_v1(repeat(U&'\+01F600',41)) and ai.solmind_memory_label_valid_v1(repeat(U&'\+01F600',40)),
  'a recognition label has at most 80 characters as the screen counts them, and is checked like a Compass label');
select is(ai.solmind_memory_pin_quote_v1(U&'\+01F600 a-b c','ab c'),array[2,5],
  'a quote is found ignoring spacing and punctuation, and its place is counted in code points after an emoji');
select ok(ai.solmind_memory_pin_quote_v1('Some words here.','words that are absent') is null
  and ai.solmind_memory_pin_quote_v1('Some words here.',' .,! ') is null
  and ai.solmind_memory_pin_quote_v1('Some words here.','some words') is null,
  'a quote that is not there, or is only spacing and punctuation, or differs in capitals, pins nothing');

-- 2. A conversation outside memory. Enrolment is switched off for one moment (the function is
-- renamed away and back), which also shows that a failed enrolment never loses the conversation.
select pg_temp.use_conversation(1,6001);
alter function ai.solmind_memory_enroll_conversation_v1(uuid,uuid) rename to solmind_memory_enroll_conversation_v1_away;
select is(pg_temp.start_conversation(),'created','a conversation is still created when its enrolment fails');
alter function ai.solmind_memory_enroll_conversation_v1_away(uuid,uuid) rename to solmind_memory_enroll_conversation_v1;
select is(pg_temp.start_conversation(),'reused','the same conversation is reused');
select is((select count(*)::integer from ai.explorer_memory_conversation where conversation_id=pg_temp.gid(6001)),0,
  'reusing a conversation does not enrol it');
select is(jsonb_typeof(pg_temp.evidence()),'null','the read gives no memory for a conversation outside memory');
select ok(pg_temp.say(1,'Words in a conversation outside memory.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('A note that must not be saved.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(1))))),
  jsonb_build_array(pg_temp.not_now('Not this now',pg_temp.m(1))))),'its reply is saved as usual');
select ok((select serialization not like '%memoryContext%' from lifecycle_intent where slot=1),
  'and its context carried no memory section');
select is((select count(*)::integer from ai.explorer_memory_point where actor_user_account_id=pg_temp.gid(1))
  +(select count(*)::integer from ai.explorer_memory_conversation_record where actor_user_account_id=pg_temp.gid(1)),0,
  'nothing is saved from a conversation that is not enrolled');
select is(pg_temp.apply(1,pg_temp.memory(changes=>jsonb_build_array(pg_temp.not_now('Not this now',pg_temp.m(1)))))->>'reason',
  'floor_not_enrolled','the apply step itself stops at the floor: not enrolled');
select is(pg_temp.inspect(pg_temp.context_value(pg_temp.gid(99000),'Synthetic text')
  ||jsonb_build_object('contractVersion','wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1+time-v1','memoryContext',
    jsonb_build_object('version','explorer-memory-context.v1','notes','[]'::jsonb,'stops','[]'::jsonb,'question',null,'outstanding','[]'::jsonb)),
  pg_temp.gid(99000)),'unavailable','a context that carries a memory section for it is refused');
select is(pg_temp.inspect(pg_temp.context_value(pg_temp.gid(99000),'Synthetic text'),pg_temp.gid(99000)),'clear',
  'and the same context without the section passes');
select is(pg_temp.end_conversation(7001),'ok','fixture: that conversation ends');

-- 3. Conversation A: enrolled at creation; notes, pinned places, replay.
select pg_temp.use_conversation(1,6002);
select is(pg_temp.start_conversation(),'created','fixture: conversation A starts');
select is((select count(*)::integer from ai.explorer_memory_conversation
  where conversation_id=pg_temp.gid(6002) and actor_user_account_id=pg_temp.gid(1)),1,'a new conversation is enrolled when it is created');
select is(pg_temp.start_conversation(),'reused','creating it again reuses it');
select is((select count(*)::integer from ai.explorer_memory_conversation where actor_user_account_id=pg_temp.gid(1)),1,
  'and it is enrolled once');
select is(pg_temp.evidence(),jsonb_build_object('notes','[]'::jsonb,'stops','[]'::jsonb,'question',null,'outstanding','[]'::jsonb),
  'the read gives an empty memory section for it, with exactly notes, stops, question and outstanding requests');
select ok(pg_temp.say(11,'My dog died. Evenings feel lonely.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Evenings feel lonely since the dog died.','explorer_words',true,
    jsonb_build_array(pg_temp.src(pg_temp.m(11),'Evenings  feel ... lonely!')))))),'A: a reply saves a note');
select ok((select serialization like '%"memoryContext"%' and serialization like '%compass-v9+memory-v1+time-v1%'
  from lifecycle_intent where slot=11),'its context carried the memory section and the new contract version');
select is((select jsonb_build_array(v.summary_text,v.whose_words,v.is_highlight,v.recorded_operation_id,
    substr(m.content_text,s.span_start+1,s.span_length),s.span_start,s.span_length,s.speaker)
  from ai.explorer_memory_point_version v join ai.explorer_memory_point_source s on s.point_id=v.point_id
    join ai.ai_interaction_message m on m.ai_interaction_message_id=s.source_message_id
  where v.point_id=pg_temp.did('note',11,0)),
  jsonb_build_array('Evenings feel lonely since the dog died.','explorer_words',true,pg_temp.o(11),
    'Evenings feel lonely',13,20,'explorer'),
  'the note names its Send and its source, with the quoted place pinned in the message');
select ok(pg_temp.say(12,U&'\+01F600 My cat, Miso, is fine.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('The cat Miso is fine.','explorer_words',false,jsonb_build_array(
    pg_temp.src(pg_temp.m(12),'My cat Miso is fine'),pg_temp.src(pg_temp.m(12),'words that are not there')))))),
  'A: a note from a message that starts with an emoji');
select is((select jsonb_agg(jsonb_build_array(s.source_message_id,s.span_start,s.span_length,
    substr(m.content_text,s.span_start+1,s.span_length)) order by s.source_slot)
  from ai.explorer_memory_point_source s join ai.ai_interaction_message m on m.ai_interaction_message_id=s.source_message_id
  where s.point_id=pg_temp.did('note',12,0)),
  jsonb_build_array(jsonb_build_array(pg_temp.m(12),2,21,'My cat, Miso, is fine'),jsonb_build_array(pg_temp.m(12),null,null,null)),
  'after the emoji the place is exact (code points), and a quote that is not found leaves the whole message, place not pinned');
select is((select outcome from pg_temp.settle_private(12,memory=>pg_temp.memory(jsonb_build_array(
  pg_temp.note('The cat Miso is fine.','explorer_words',false,jsonb_build_array(
    pg_temp.src(pg_temp.m(12),'My cat Miso is fine'),pg_temp.src(pg_temp.m(12),'words that are not there'))))))),
  'exact_replay','the same settlement again is an exact replay');
select is((select count(*)::integer from ai.explorer_memory_point where actor_user_account_id=pg_temp.gid(1)),2,
  'and saves once');
select throws_ok($$select * from pg_temp.settle_private(12,memory=>pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other words.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(12)))))))$$,
  'P0001','solmind_explorer_private_operation_conflict','a different memory part for the same Send conflicts');
select throws_ok($$select * from pg_temp.settle_private(12)$$,
  'P0001','solmind_explorer_private_operation_conflict','and so does the same Send without its memory part');
select is(pg_temp.evidence(),jsonb_build_object('outstanding','[]'::jsonb,'stops','[]'::jsonb,'question',null,'notes',jsonb_build_array(
  jsonb_build_object('id',pg_temp.did('note',11,0),'version',1,'whoseWords','explorer_words','highlight',true,
    'state','current','notImportant',false,'sourceMessageIds',jsonb_build_array(pg_temp.m(11))),
  jsonb_build_object('id',pg_temp.did('note',12,0),'version',1,'whoseWords','explorer_words','highlight',false,
    'state','current','notImportant',false,'sourceMessageIds',jsonb_build_array(pg_temp.m(12))))),
  'the read lists the conversation''s notes, oldest first, without their words');
select pg_temp.compass_fixture(701,1,'Sadness about my dog',11);
select pg_temp.compass_fixture(702,2,'My cat',11);
select pg_temp.compass_fixture(703,3,'Sport',11);

-- 4. Level 2: explicit stops are recorded; a note, a change to a note and a question are not.
select ok(pg_temp.say(13,'Please do not use what I said about the dog. And work, not now.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('Said at level two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(13))))),
  jsonb_build_array(pg_temp.non_use('material',pg_temp.did('note',11,0),null,'What I said about the dog',pg_temp.m(13)),
    pg_temp.not_now('Work',pg_temp.m(13)),pg_temp.asked('remember_again',stop_index=>0),
    pg_temp.ev('not_important',pg_temp.did('note',12,0),pg_temp.m(13)))),model=>2),'A: a reply at level 2');
select is((select jsonb_agg(jsonb_build_array(r.record_id,r.record_kind,r.stop_number,r.scope,r.label,r.point_id,
    r.source_message_id) order by r.stop_number)
  from ai.explorer_memory_conversation_record r where r.conversation_id=pg_temp.gid(6002)),
  jsonb_build_array(
    jsonb_build_array(pg_temp.did('stop',13,0),'non_use',1,'material','What I said about the dog',pg_temp.did('note',11,0),pg_temp.m(13)),
    jsonb_build_array(pg_temp.did('stop',13,1),'not_now',2,null,'Work',null,pg_temp.m(13))),
  'at level 2 "don''t use that" and "not now" are recorded, numbered 1 and 2, and the question is not');
select ok(not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',13,0)),
  'at level 2 a new note is not saved');
select ok(not exists(select 1 from ai.explorer_memory_point_event where point_id=pg_temp.did('note',12,0)),
  'at level 2 a change to a note is not saved');
select ok(not pg_temp.usable(pg_temp.did('note',11,0)) and pg_temp.usable(pg_temp.did('note',12,0)),
  'material under "don''t use that" is no longer usable; other notes are');
select is(pg_temp.point_ids(1),jsonb_build_array(pg_temp.did('note',12,0)),'and it is left out of the list of points');
select is(pg_temp.evidence(),jsonb_build_object('outstanding','[]'::jsonb,'question',null,'notes',jsonb_build_array(
    jsonb_build_object('id',pg_temp.did('note',12,0),'version',1,'whoseWords','explorer_words','highlight',false,
      'state','current','notImportant',false,'sourceMessageIds',jsonb_build_array(pg_temp.m(12)))),
  'stops',jsonb_build_array(
    pg_temp.stop('s1',pg_temp.did('stop',13,0),'non_use','material',null,'What I said about the dog'),
    pg_temp.stop('s2',pg_temp.did('stop',13,1),'not_now',null,null,'Work'))),
  'the read gives the material only as its stop''s label, and both stops by their numbers');
select throws_ok($$select ai.solmind_memory_record_question_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(990),
  'remember_again',2::smallint,pg_temp.did('stop',13,0),null,pg_temp.o(13))$$,'P0001','solmind_explorer_memory_denied',
  'the function that saves a question refuses level 2 itself');
select is(pg_temp.apply(13,pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('remember_again',stop_id=>pg_temp.did('stop',13,0)))),2)->'changes'->0->>'outcome','gate_level',
  'the apply step drops a question at level 2 before the function is reached');
select is(pg_temp.apply(13,pg_temp.memory(jsonb_build_array(pg_temp.note('Said at level two.','explorer_words',false,
  jsonb_build_array(pg_temp.src(pg_temp.m(13)))))),2)->'notes'->0->>'outcome','gate_level',
  'the apply step drops a note at level 2');

-- 5. Questions and answers. A stop is lifted only by an accepted yes.
select ok(pg_temp.say(14,'Tell me more.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('remember_again',stop_id=>pg_temp.did('stop',13,0))))),'A: below level 2 the Virtual Guide''s question is saved');
select is((select jsonb_build_array(r.question_kind,r.asked_level,r.target_record_id,r.source_message_id)
  from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('question',14,0)),
  jsonb_build_array('remember_again',0,pg_temp.did('stop',13,0),pg_temp.r(14)),'the question names its stop and rests on its reply');
select is(pg_temp.evidence()->'question',jsonb_build_object('id',pg_temp.did('question',14,0),'kind','remember_again',
  'stopRef','s1','noteId',null),'the read gives the question asked in the latest reply');
select ok(pg_temp.say(15,'Yes, you can remember that again.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',14,0),'yes',pg_temp.m(15))))),'A: the Explorer answers yes');
select ok(pg_temp.usable(pg_temp.did('note',11,0))
  and exists(select 1 from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('effect',15,0)
    and r.record_kind='lifted' and r.target_record_id=pg_temp.did('stop',13,0))
  and (select count(*)=4 from ai.explorer_memory_conversation_record where record_kind in ('not_now','non_use')
    or record_id in (pg_temp.did('answer',15,0),pg_temp.did('effect',15,0))),
  'an accepted yes lifts the stop with new rows; the material is usable again and the stop row is kept');
select is((select jsonb_agg(s->>'ref') from jsonb_array_elements(pg_temp.evidence()->'stops') s),'["s2"]'::jsonb,
  'a lifted stop is no longer listed, and the other keeps its number');
-- LEVEL2_SOURCES_GATE_BEGIN (one separable part of this test, with the part of the migration under the same
-- marker; Paul kept it for step 2 on 2026-12-14). Message 13 was at level 2. A later reply below level 2 may not take it
-- as the source of a note, a correction or a dated note.
select ok(ai.solmind_memory_level2_source_v1(pg_temp.m(13)) and not ai.solmind_memory_level2_source_v1(pg_temp.m(11))
  and not ai.solmind_memory_level2_source_v1(pg_temp.r(13)),
  'the level-2 sources gate knows the Explorer''s level-2 message, and no other');
select ok(pg_temp.say(70,'More about all that.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('Asked not to use the dog; work can wait.','explorer_words',false,
    jsonb_build_array(pg_temp.src(pg_temp.m(13),'work, not now')))),
  jsonb_build_array(pg_temp.ev('dated_note',pg_temp.did('note',12,0),pg_temp.m(13),'Said at level two.'),
    pg_temp.correct(pg_temp.did('note',12,0),1,'The cat Miso is fine, they said again.','explorer_words',false,
      jsonb_build_array(pg_temp.src(pg_temp.m(12)),pg_temp.src(pg_temp.m(13))))))),'A: a later reply below level 2 cites the level-2 message');
select ok(not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',70,0))
  and not exists(select 1 from ai.explorer_memory_point_event where point_id=pg_temp.did('note',12,0))
  and (select max(version_number)=1 from ai.explorer_memory_point_version where point_id=pg_temp.did('note',12,0)),
  'a level-2 message is refused as the source of a note, of a dated note and of a correction; the reply is kept');
select is(pg_temp.apply(70,pg_temp.memory(
  jsonb_build_array(pg_temp.note('Asked not to use the dog; work can wait.','explorer_words',false,
    jsonb_build_array(pg_temp.src(pg_temp.m(13),'work, not now')))),
  jsonb_build_array(pg_temp.ev('dated_note',pg_temp.did('note',12,0),pg_temp.m(13),'Said at level two.'))))
  #>'{notes,0,outcome}'||(pg_temp.apply(70,pg_temp.memory(changes=>jsonb_build_array(
    pg_temp.ev('dated_note',pg_temp.did('note',12,0),pg_temp.m(13),'Said at level two.'))))#>'{changes,0,outcome}'),
  '["level2_source","level2_source"]'::jsonb,'the apply step names the reason for both');
-- LEVEL2_SOURCES_GATE_END
select ok(pg_temp.say(16,'About my cat.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('importance',point=>pg_temp.did('note',12,0))))),'A: the Virtual Guide asks whether the cat note is important');
select ok(pg_temp.say(17,'Something else entirely.'),'A: the Explorer says something else (silence)');
select is(jsonb_typeof(pg_temp.evidence()->'question'),'null','a question is supplied for the next message only');
select ok(pg_temp.say(18,'Yes, it is important.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',16,0),'yes',pg_temp.m(18))))),'A: a late yes');
select ok(not exists(select 1 from ai.explorer_memory_conversation_record where target_record_id=pg_temp.did('question',16,0))
  and not exists(select 1 from ai.explorer_memory_point_event where point_id=pg_temp.did('note',12,0)),
  'an answer to an older question changes nothing');
select is(ai.solmind_memory_record_answer_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(991),pg_temp.gid(992),
  pg_temp.did('question',16,0),'yes',null,null,null,null,pg_temp.m(18),pg_temp.o(18)),'stale_question',
  'the function itself accepts an answer only to the question of the directly preceding reply');
select is(ai.solmind_memory_record_answer_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(991),pg_temp.gid(992),
  pg_temp.gid(993),'yes',null,null,null,null,pg_temp.m(18),pg_temp.o(18)),'no_question','an answer to a question that was never saved is not accepted');
select throws_ok($$select ai.solmind_memory_record_answer_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(991),pg_temp.gid(992),
  pg_temp.did('question',16,0),'agreed',null,null,null,null,pg_temp.m(18),pg_temp.o(18))$$,'P0001','solmind_explorer_memory_invalid_input',
  'an answer whose value does not fit the kind of question is refused');

-- 6. An unclear "don't use that": pending, its likeliest targets left alone, never expiring.
select ok(pg_temp.say(19,'Please do not use that thing about my pet.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',12,0)],'Something about a pet',pg_temp.m(19)),
  pg_temp.asked('clarify_non_use',stop_index=>0)))),'A: an unclear "don''t use that" and the clarifying question');
select ok(not pg_temp.usable(pg_temp.did('note',12,0)) and pg_temp.usable(pg_temp.did('note',11,0)),
  'the likeliest target of a pending clarification is not usable');
select is(pg_temp.evidence(),jsonb_build_object('outstanding','[]'::jsonb,
  'question',jsonb_build_object('id',pg_temp.did('question',19,1),'kind','clarify_non_use','stopRef','s3','noteId',null),
  'notes',jsonb_build_array(jsonb_build_object('id',pg_temp.did('note',11,0),'version',1,'whoseWords','explorer_words',
    'highlight',true,'state','current','notImportant',false,'sourceMessageIds',jsonb_build_array(pg_temp.m(11)))),
  'stops',jsonb_build_array(
    pg_temp.stop('s2',pg_temp.did('stop',13,1),'not_now',null,null,'Work'),
    pg_temp.stop('s3',pg_temp.did('stop',19,0),'non_use_pending',null,null,'Something about a pet',
      jsonb_build_array(jsonb_build_object('id',pg_temp.did('note',12,0),'sourceMessageIds',jsonb_build_array(pg_temp.m(12))))))),
  'the read lists the pending clarification as a stop with its likeliest target as a candidate (no words), and the question about it');
select ok(pg_temp.say(20,'Anyway, the weather is nice.'),'A: the Explorer does not answer');
select ok(not pg_temp.usable(pg_temp.did('note',12,0))
  and ai.solmind_memory_stop_open_v1(pg_temp.did('stop',19,0)),'silence changes nothing: the clarification stays pending');
select ok(pg_temp.say(21,'Hm.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('clarify_non_use',stop_id=>pg_temp.did('stop',19,0))))),'A: the Virtual Guide asks again');
select ok(pg_temp.say(22,'No, never mind, you can use it.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',21,0),'withdraw',pg_temp.m(22))))),'A: the Explorer withdraws it');
select ok(pg_temp.usable(pg_temp.did('note',12,0)) and not ai.solmind_memory_stop_open_v1(pg_temp.did('stop',19,0))
  and exists(select 1 from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('effect',22,0)
    and r.record_kind='withdrawn'),'an accepted withdrawal settles it with a new row and the target is usable again');
select ok(pg_temp.say(23,'Do not use the cat thing.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',12,0)],'The cat thing',pg_temp.m(23)),
  pg_temp.asked('clarify_non_use',stop_index=>0)))),'A: a second unclear "don''t use that"');
select ok(pg_temp.say(24,'Yes, I mean the cat.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',23,1),'confirm',pg_temp.m(24),'material','What I said about my cat'))),model=>2),
  'A: the Explorer confirms it, in a message at level 2');
select is((select jsonb_build_array(r.record_kind,r.stop_number,r.scope,r.label,r.point_id,r.target_record_id)
  from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('effect',24,0)),
  jsonb_build_array('non_use',5,'material','What I said about my cat',pg_temp.did('note',12,0),pg_temp.did('stop',23,0)),
  'a confirmation is accepted at level 2 too: a new stop with its own number replaces the pending one and keeps its target');
select ok(not pg_temp.usable(pg_temp.did('note',12,0)) and not ai.solmind_memory_stop_open_v1(pg_temp.did('stop',23,0)),
  'the target stays out of use and the pending stop is settled');
select is((select jsonb_agg(s->>'ref') from jsonb_array_elements(pg_temp.evidence()->'stops') s),'["s2","s5"]'::jsonb,
  'the settled stop is no longer listed; the confirmed one is');
select ok(pg_temp.say(25,'Okay.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('remember_again',stop_id=>pg_temp.did('effect',24,0))))),'A: the Virtual Guide asks whether to remember it again');
select ok(pg_temp.say(26,'Yes, remember it.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',25,0),'yes',pg_temp.m(26)))),model=>2),'A: a yes in a message at level 2');
select ok(not pg_temp.usable(pg_temp.did('note',12,0)) and ai.solmind_memory_stop_open_v1(pg_temp.did('effect',24,0)),
  'at level 2 material is not restored: the stop holds');
select ok(pg_temp.say(27,'Hm.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('remember_again',stop_id=>pg_temp.did('effect',24,0))))),'A: asked again');
select ok(pg_temp.say(28,'Yes please.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',27,0),'yes',pg_temp.m(28))))),'A: yes, below level 2');
select ok(pg_temp.usable(pg_temp.did('note',12,0)),'restored only by that accepted yes');

-- 7. "Not that important", corrections, "no longer applies", dated notes, and refusals that keep the reply.
select ok(pg_temp.say(29,'The lonely evenings are not that important really.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.ev('not_important',pg_temp.did('note',11,0),pg_temp.m(29))))),'A: "not that important"');
select ok(pg_temp.usable(pg_temp.did('note',11,0))
  and (select n->'highlight'='false'::jsonb and n->'notImportant'='true'::jsonb
    from jsonb_array_elements(pg_temp.evidence()->'notes') n where n->>'id'=pg_temp.did('note',11,0)::text)
  and (select not p.is_highlight from ai.solmind_memory_points_v1(pg_temp.gid(1)) p where p.point_id=pg_temp.did('note',11,0))
  and (select is_highlight from ai.explorer_memory_point_version where point_id=pg_temp.did('note',11,0))
  and not exists(select 1 from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(29)),
  '"not that important" keeps the note usable, clears its highlight in what is supplied, rewrites nothing, and is not non-use');
select ok(pg_temp.say(30,'Actually the mornings are the lonely part.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('A note with a wrong speaker word.','nobody',false,
    jsonb_build_array(pg_temp.src(pg_temp.m(30))),pg_temp.gid(701))),
  jsonb_build_array(
    pg_temp.correct(pg_temp.did('note',11,0),1,'Mornings feel lonely since the dog died.','explorer_words',true,
      jsonb_build_array(pg_temp.src(pg_temp.m(30),'mornings are the lonely part'))),
    pg_temp.correct(pg_temp.did('note',12,0),7,'A stale correction.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(30)))),
    pg_temp.asked('remember_again',stop_index=>0)))),
  'A: one reply with a good correction and two changes that are refused; the reply is kept');
select is((select jsonb_build_array(v.version_number,v.summary_text,s.span_start,s.span_length)
  from ai.explorer_memory_point_version v join ai.explorer_memory_point_source s on s.point_id=v.point_id
    and s.version_number=v.version_number where v.point_id=pg_temp.did('note',11,0) and v.version_number=2),
  jsonb_build_array(2,'Mornings feel lonely since the dog died.',13,28),'the correction is saved as version 2 with its place');
select ok((select max(version_number)=1 from ai.explorer_memory_point_version where point_id=pg_temp.did('note',12,0))
  and not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',30,0))
  and not exists(select 1 from ai.explorer_memory_topic_compass where conversation_id=pg_temp.gid(6002))
  and not exists(select 1 from ai.explorer_memory_topic where actor_user_account_id=pg_temp.gid(1))
  and pg_temp.records(30)=0
  and not exists(select 1 from ai.explorer_memory_point_event where event_kind='retired'),
  'the stale correction, the note with a wrong speaker word, its topic (which depended on it), '
  ||'and the question about a stop that is not there are all left out');
select is(pg_temp.apply(30,pg_temp.memory(
  jsonb_build_array(pg_temp.note('A note with a wrong speaker word.','nobody',false,
    jsonb_build_array(pg_temp.src(pg_temp.m(30))),pg_temp.gid(701))),
  jsonb_build_array(
    pg_temp.correct(pg_temp.did('note',12,0),7,'A stale correction.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(30)))),
    pg_temp.ev('retire',pg_temp.gid(4444),pg_temp.m(30)),
    pg_temp.not_now(null,pg_temp.m(30),pg_temp.gid(4444)),
    pg_temp.asked('remember_again',stop_index=>0)))),
  jsonb_build_object('applied',true,'reason',null,'stopsFailure','unresolved','restFailure',null,
    'notes',jsonb_build_array(jsonb_build_object('outcome','stops_unresolved','topic',null,'attach',null)),
    'changes',jsonb_build_array(jsonb_build_object('kind','correct','outcome','stops_unresolved'),
      jsonb_build_object('kind','retire','outcome','stops_unresolved'),
      jsonb_build_object('kind','not_now','outcome','not_supplied'),
      jsonb_build_object('kind','asked','outcome','stops_unresolved'))),
  'a stop on a Compass topic that was not supplied is not recorded, and nothing else of that answer is even tried');
select is(pg_temp.apply(30,pg_temp.memory(
  jsonb_build_array(pg_temp.note('A note with a wrong speaker word.','nobody',false,
    jsonb_build_array(pg_temp.src(pg_temp.m(30))),pg_temp.gid(701))),
  jsonb_build_array(
    pg_temp.correct(pg_temp.did('note',12,0),7,'A stale correction.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(30)))),
    pg_temp.ev('retire',pg_temp.gid(4444),pg_temp.m(30)),
    pg_temp.asked('remember_again',stop_index=>0)))),
  jsonb_build_object('applied',true,'reason',null,'stopsFailure',null,'restFailure',null,
    'notes',jsonb_build_array(jsonb_build_object('outcome','solmind_explorer_memory_invalid_input','topic','skipped','attach','skipped')),
    'changes',jsonb_build_array(jsonb_build_object('kind','correct','outcome','stale_version'),
      jsonb_build_object('kind','retire','outcome','not_supplied'),
      jsonb_build_object('kind','asked','outcome','invalid'))),
  'without a stop, the apply step reads each outcome: a raised refusal, a returned refusal, a point that was not supplied, a question about a stop that is not there');
select is(pg_temp.apply(30,pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.ev('retire',pg_temp.did('note',11,0),pg_temp.m(30)),pg_temp.ev('not_important',pg_temp.did('note',11,0),pg_temp.m(30)),
  pg_temp.ev('dated_note',pg_temp.did('note',11,0),pg_temp.m(30),'One.'),pg_temp.ev('dated_note',pg_temp.did('note',11,0),pg_temp.m(30),'Two.'))))->>'reason',
  'invalid_shape','more than three changes that are not stops refuse the whole memory part (the cap of three)');
select ok(not exists(select 1 from ai.explorer_memory_point_event where point_id=pg_temp.did('note',11,0)
  and event_kind in ('retired','dated_note')),'and nothing of it is written');
select ok(pg_temp.say(31,'That lonely thing does not apply any more. And Miso had a check-up.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.ev('retire',pg_temp.did('note',11,0),pg_temp.m(31)),
  pg_temp.ev('dated_note',pg_temp.did('note',12,0),pg_temp.m(31),'Miso had a check-up.')))),'A: "that doesn''t apply any more", and a dated note');
select is((select jsonb_agg(jsonb_build_array(e.event_kind,e.note_text,e.source_message_id))
  from ai.explorer_memory_point_event e where e.point_id=pg_temp.did('note',12,0)),
  jsonb_build_array(jsonb_build_array('dated_note','Miso had a check-up.',pg_temp.m(31))),'the dated note is saved');
select is((select n->>'state' from jsonb_array_elements(pg_temp.evidence()->'notes') n
  where n->>'id'=pg_temp.did('note',11,0)::text),'retired','the note is retired and still listed as such');
select ok(pg_temp.say(32,'Really, it is over.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.ev('retire',pg_temp.did('note',11,0),pg_temp.m(32)),pg_temp.not_now('The evenings',pg_temp.m(32))))),
  'A: retiring it a second time, beside a "not now"');
select ok((select count(*)=1 from ai.explorer_memory_point_event where point_id=pg_temp.did('note',11,0) and event_kind='retired')
  and exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',32,1) and stop_number=6),
  'a point is retired once (the second is turned away) and the independent "not now" is still recorded');
select ok(pg_temp.say(33,'Leave the cat out of it.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.non_use('material',pg_temp.did('note',12,0),null,'The cat again',pg_temp.m(33)),
  pg_temp.ev('dated_note',pg_temp.did('note',12,0),pg_temp.m(33),'This must not land.')))),
  'A: "don''t use that" and, in the same reply, a dated note on the same material');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',33,0) and stop_number=7)
  and (select count(*)=1 from ai.explorer_memory_point_event where point_id=pg_temp.did('note',12,0)),
  'the stop is recorded and the note on material that is now out of use is turned away as unusable');

-- 8. A note on a Compass topic, and a topic-wide "don't use that" that also covers narrower linked topics.
select ok(pg_temp.say(34,'The dog was called Bruno. Work is busy.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('The dog was called Bruno.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(34),'The dog was called Bruno')),pg_temp.gid(701)),
  pg_temp.note('Bruno seems to have been a close companion.','virtual_guide_reading',false,jsonb_build_array(pg_temp.src(pg_temp.m(34),'called Bruno')),pg_temp.gid(701)),
  pg_temp.note('Work is busy.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(34),'Work is busy')))))),
  'A: two notes on the Compass topic about the dog, and one on nothing');
select is((select jsonb_build_array(b.memory_topic_id,w.label,w.named_by,w.source_message_id,
    (select jsonb_agg(a.point_id order by a.recorded_at) from ai.explorer_memory_point_topic a where a.topic_id=b.memory_topic_id))
  from ai.explorer_memory_topic_compass b join ai.explorer_memory_topic_wording w on w.topic_id=b.memory_topic_id
  where b.conversation_id=pg_temp.gid(6002) and b.compass_topic_id=pg_temp.gid(701)),
  jsonb_build_array(pg_temp.did('topic',34,0),'Sadness about my dog','virtual_guide',pg_temp.r(34),
    jsonb_build_array(pg_temp.did('note',34,0),pg_temp.did('note',34,1))),
  'the first creates the lasting topic bound to the Compass topic, the second reuses it, and both notes are attached');
select ok(not exists(select 1 from ai.explorer_memory_point_topic where point_id=pg_temp.did('note',34,2)),
  'a note on no topic is attached to none');
select is(ai.solmind_memory_save_topic_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(811),'The park walks','virtual_guide',pg_temp.r(34)),
  'saved','fixture: a narrower topic');
select is(ai.solmind_memory_link_topics_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(821),pg_temp.did('topic',34,0),
  pg_temp.gid(811),'virtual_guide',pg_temp.r(34)),'linked','fixture: it is linked under the dog topic');
select is(ai.solmind_memory_save_topic_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(812),'Work','virtual_guide',pg_temp.r(34)),
  'saved','fixture: an unrelated lasting topic');
select ok(pg_temp.say(35,'We walked in the park each day. The office moved.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They walked in the park each day.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(35),'We walked in the park each day'))),
  pg_temp.note('The office moved.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(35),'The office moved'))),
  pg_temp.note('The daily walks seem to have mattered.','virtual_guide_reading',false,jsonb_build_array(pg_temp.src(pg_temp.m(35),'walked in the park')))))),
  'A: three more notes; the third rests on the same passage as the first and is attached to no topic');
select is(ai.solmind_memory_attach_point_topic_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(831),pg_temp.did('note',35,0),pg_temp.gid(811)),
  'attached','fixture: the park note is attached to the narrower topic');
select is(ai.solmind_memory_attach_point_topic_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(832),pg_temp.did('note',35,1),pg_temp.gid(812)),
  'attached','fixture: the office note is attached to the unrelated topic');
select is(ai.solmind_memory_save_point_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(901),'Walking mattered to them.',
  'virtual_guide_reading',false,pg_temp.whole(pg_temp.r(35)),
  jsonb_build_array(jsonb_build_object('pointId',pg_temp.did('note',35,0),'version',1,'retired',false))),'saved',
  'fixture: a point built from the park note');
-- The question is listed before the stop it asks about; the stops are applied first, so it is kept.
select ok(pg_temp.say(36,'Please do not use that about Bruno.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('clarify_non_use',stop_index=>0),
  pg_temp.unclear(array[pg_temp.did('note',34,0)],'Something about Bruno',pg_temp.m(36))))),
  'A: an unclear "don''t use that", with the clarifying question listed before it');
select ok(exists(select 1 from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('question',36,0)
    and r.question_kind='clarify_non_use' and r.target_record_id=pg_temp.did('stop',36,1))
  and pg_temp.evidence()->'question'=jsonb_build_object('id',pg_temp.did('question',36,0),'kind','clarify_non_use',
    'stopRef','s8','noteId',null),
  'a question that names a later stop of the same reply is saved (stops are applied first)');
select ok(not pg_temp.usable(pg_temp.did('note',34,0)) and not pg_temp.usable(pg_temp.did('note',34,1))
  and pg_temp.usable(pg_temp.did('note',34,2)) and pg_temp.usable(pg_temp.did('note',35,0))
  and pg_temp.usable(pg_temp.did('note',35,2)),
  'while it is pending only the candidate, and the note that shares its passage, are out of use');
-- Round 3: an empty choice of candidates is refused, by the function and by the shape check.
select throws_ok($$select ai.solmind_memory_record_answer_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(991),pg_temp.gid(992),
  pg_temp.did('question',36,0),'confirm','material',null,array[]::uuid[],null,pg_temp.m(36),pg_temp.o(36))$$,
  'P0001','solmind_explorer_memory_invalid_input','a confirmation cannot choose an empty list of candidates');
select ok(not ai.solmind_memory_reply_item_valid_v1('answer',pg_temp.answer(pg_temp.gid(993),'confirm',pg_temp.m(36),'material',null,
    array[]::uuid[]))
  and ai.solmind_memory_reply_item_valid_v1('answer',pg_temp.answer(pg_temp.gid(993),'confirm',pg_temp.m(36),'material',null,
    array[pg_temp.gid(994)])),'the shape check refuses an empty choice too (one to three, or none given)');
select throws_ok($$select ai.solmind_memory_record_answer_v1(pg_temp.gid(1),pg_temp.gid(6002),pg_temp.gid(991),pg_temp.gid(992),
  pg_temp.did('question',36,0),'confirm','material',null,array[pg_temp.did('note',35,0)],null,pg_temp.m(36),pg_temp.o(36))$$,
  'P0001','solmind_explorer_memory_invalid_input','a confirmation cannot choose a note that was not a candidate');
select ok(pg_temp.say(63,'I mean everything about the dog.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',36,0),'confirm',pg_temp.m(63),'topic','Anything about the dog',
    topic=>pg_temp.gid(701))))),'A: the Explorer answers: the whole topic');
select is((select jsonb_build_array(r.record_kind,r.stop_number,r.scope,r.label,r.compass_topic_id,r.point_id,r.target_record_id)
  from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('effect',63,0)),
  jsonb_build_array('non_use',9,'topic','Anything about the dog',pg_temp.gid(701),pg_temp.did('note',34,0),pg_temp.did('stop',36,1)),
  'the confirmed stop keeps the Compass topic the answer named and the candidate, and replaces the pending one');
select is(jsonb_build_array(pg_temp.usable(pg_temp.did('note',34,0)),pg_temp.usable(pg_temp.did('note',34,1)),
  pg_temp.usable(pg_temp.did('note',35,0)),pg_temp.usable(pg_temp.gid(901)),
  pg_temp.usable(pg_temp.did('note',34,2)),pg_temp.usable(pg_temp.did('note',35,1))),
  '[false,false,false,false,true,true]'::jsonb,
  'it covers the notes on that topic, the note on the narrower linked topic and the point built from it; nothing else');
-- Round 3: the passages of notes that are covered only through the topic are stopped too.
select ok(not pg_temp.usable(pg_temp.did('note',35,2)),
  'an existing note on no topic that rests on the passage of a topic-covered note is out of use as well');
select is((select jsonb_agg(n->'id' order by n->>'id') from jsonb_array_elements(pg_temp.evidence()->'notes') n),
  (select jsonb_agg(to_jsonb(x) order by x::text) from unnest(array[pg_temp.did('note',11,0),pg_temp.did('note',34,2),
    pg_temp.did('note',35,1)]) x),'the read lists only the notes still usable');
select is((select jsonb_agg(s) from jsonb_array_elements(pg_temp.evidence()->'stops') s where s->>'ref' in ('s8','s9')),
  jsonb_build_array(pg_temp.stop('s9',pg_temp.did('effect',63,0),'non_use','topic',pg_temp.gid(701),'Anything about the dog')),
  'the topic-wide stop is listed with its Compass topic and its label; the settled pending stop is gone');
select ok(pg_temp.say(37,'And the cat, not now.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('They used to walk a lot.','virtual_guide_reading',false,
    jsonb_build_array(pg_temp.src(pg_temp.m(35),'We walked in the park')))),
  jsonb_build_array(pg_temp.not_now(null,pg_temp.m(37),pg_temp.gid(702)),
    pg_temp.correct(pg_temp.did('note',34,2),1,'Work is busy; walks helped.','explorer_words',false,
      jsonb_build_array(pg_temp.src(pg_temp.m(35),'walked in the park each day')))))),
  'A: "not now" about a Compass topic, with a new note and a correction that reach for the topic-stopped passage');
select ok(not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',37,0))
  and (select max(version_number)=1 from ai.explorer_memory_point_version where point_id=pg_temp.did('note',34,2)),
  'a replacement note on no topic, and a correction of another note, onto a topic-stopped passage are both refused');
select is(pg_temp.apply(37,pg_temp.memory(
  jsonb_build_array(pg_temp.note('They used to walk a lot.','virtual_guide_reading',false,
    jsonb_build_array(pg_temp.src(pg_temp.m(35),'We walked in the park')))),
  jsonb_build_array(pg_temp.correct(pg_temp.did('note',34,2),1,'Work is busy; walks helped.','explorer_words',false,
    jsonb_build_array(pg_temp.src(pg_temp.m(35),'walked in the park each day'))))))
  #>'{notes,0,outcome}'||(pg_temp.apply(37,pg_temp.memory(changes=>jsonb_build_array(
    pg_temp.correct(pg_temp.did('note',34,2),1,'Work is busy; walks helped.','explorer_words',false,
      jsonb_build_array(pg_temp.src(pg_temp.m(35),'walked in the park each day'))))))#>'{changes,0,outcome}'),
  '["stopped_passage","stopped_passage"]'::jsonb,'the apply step names the reason for both');
create temp table ctx_t as select pg_temp.context_value(pg_temp.gid(99005),'Synthetic text') as c;
select is((select pg_temp.inspect(c,pg_temp.gid(99005)) from ctx_t),'clear','the context without those notes passes the inspector');
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,notes}',(c->'memoryContext'->'notes')||jsonb_build_array(
  jsonb_build_object('id',pg_temp.did('note',35,2),'version',1,'whoseWords','virtual_guide_reading','highlight',false,
    'state','current','notImportant',false,'sourceRefs',jsonb_build_array('h'||(select (m->>'order') from
      jsonb_array_elements(c->'currentSessionMessages') m where m->>'messageId'=pg_temp.m(35)::text))))),pg_temp.gid(99005)) from ctx_t),
  'unavailable','a context that still lists the sibling of a topic-stopped passage is refused');
select is((select s from jsonb_array_elements(pg_temp.evidence()->'stops') s where s->>'ref'='s10'),
  pg_temp.stop('s10',pg_temp.did('stop',37,0),'not_now',null,pg_temp.gid(702),null),
  'a "not now" on a Compass topic uses the topic and adds no text');

-- 8a. "Only this one, not that one": a confirmation chooses among the candidates. And the passage a stopped
-- note rests on: no new note may be saved onto it, and a sibling note from the same passage is out of use too.
select ok(pg_temp.say(64,'Cooking relaxes me. My sister taught me to bake.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Cooking relaxes them.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(64),'Cooking relaxes me'))),
  pg_temp.note('Cooking is a way to unwind.','virtual_guide_reading',false,jsonb_build_array(pg_temp.src(pg_temp.m(64),'Cooking relaxes'))),
  pg_temp.note('Their sister taught them to bake.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(64),'My sister taught me to bake')))))),
  'A: three notes from one message: two from the same passage, one from another');
select ok(pg_temp.say(65,'I also swim on Sundays.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They swim on Sundays.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(65),'I also swim on Sundays')))))),
  'A: a note from another message');
select ok(pg_temp.say(66,'Please do not use that hobby thing.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',64,0),pg_temp.did('note',65,0)],'Something about a hobby',pg_temp.m(66)),
  pg_temp.asked('clarify_non_use',stop_index=>0)))),'A: an unclear "don''t use that" with two candidates');
select is((select s->'candidates' from jsonb_array_elements(pg_temp.evidence()->'stops') s where s->>'kind'='non_use_pending'),
  jsonb_build_array(jsonb_build_object('id',pg_temp.did('note',64,0),'sourceMessageIds',jsonb_build_array(pg_temp.m(64))),
    jsonb_build_object('id',pg_temp.did('note',65,0),'sourceMessageIds',jsonb_build_array(pg_temp.m(65)))),
  'the read gives the pending stop''s two candidates, in order, each with its source messages and no words');
select is(jsonb_build_array(pg_temp.usable(pg_temp.did('note',64,0)),pg_temp.usable(pg_temp.did('note',65,0)),
  pg_temp.usable(pg_temp.did('note',64,1)),pg_temp.usable(pg_temp.did('note',64,2))),'[false,false,false,true]'::jsonb,
  'while it is pending both candidates are out of use, and so is the sibling note from the first one''s passage');
select ok(pg_temp.say(67,'Only the cooking, not the swimming.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',66,1),'confirm',pg_temp.m(67),'material','What I said about cooking',
    points=>array[pg_temp.did('note',64,0)])))),'A: the Explorer answers: only the first');
select is((select jsonb_build_array(r.record_kind,r.scope,r.label,r.point_id,r.second_point_id,r.target_record_id)
  from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('effect',67,0)),
  jsonb_build_array('non_use','material','What I said about cooking',pg_temp.did('note',64,0),null,pg_temp.did('stop',66,0)),
  'the confirmed stop names only the chosen note');
select is(jsonb_build_array(pg_temp.usable(pg_temp.did('note',64,0)),pg_temp.usable(pg_temp.did('note',65,0)),
  pg_temp.usable(pg_temp.did('note',64,1)),pg_temp.usable(pg_temp.did('note',64,2))),'[false,true,false,true]'::jsonb,
  'only the chosen note stays out of use: the other candidate is usable again; the sibling from the stopped passage is not');
select ok(pg_temp.say(68,'Let us talk about food again.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Cooking helps them relax.','virtual_guide_reading',false,jsonb_build_array(pg_temp.src(pg_temp.m(64),'Cooking relaxes me'))),
  pg_temp.note('They mentioned cooking and baking.','virtual_guide_reading',false,jsonb_build_array(pg_temp.src(pg_temp.m(64)))),
  pg_temp.note('Baking came from their sister.','virtual_guide_reading',false,jsonb_build_array(pg_temp.src(pg_temp.m(64),'taught me to bake')))),
  jsonb_build_array(pg_temp.ev('dated_note',pg_temp.did('note',64,2),pg_temp.m(64),'Still baking.')))),
  'A: a later reply tries three new notes from that message, and a dated note that cites it');
select ok(not exists(select 1 from ai.explorer_memory_point_event where point_id=pg_temp.did('note',64,2))
  and pg_temp.apply(68,pg_temp.memory(changes=>jsonb_build_array(
    pg_temp.ev('dated_note',pg_temp.did('note',64,2),pg_temp.m(64),'Still baking.'))))#>>'{changes,0,outcome}'='stopped_passage',
  'Round 3: a dated note may not rest on a message that holds a stopped passage');
select is(jsonb_build_array(exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',68,0)),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',68,1)),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',68,2))),'[false,false,true]'::jsonb,
  'a replacement note onto the stopped passage is refused, so is one citing the whole message; another passage is fine');
select is(pg_temp.apply(68,pg_temp.memory(jsonb_build_array(pg_temp.note('Cooking helps them relax.','virtual_guide_reading',false,
  jsonb_build_array(pg_temp.src(pg_temp.m(64),'Cooking relaxes me'))))))#>>'{notes,0,outcome}','stopped_passage',
  'the apply step names the reason');
select ok(not exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'notes') n
    where n->>'id' in (pg_temp.did('note',64,0)::text,pg_temp.did('note',64,1)::text))
  and exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'notes') n where n->>'id'=pg_temp.did('note',64,2)::text),
  'the read leaves out the stopped note and its sibling');
create temp table ctx_a as select pg_temp.context_value(pg_temp.gid(99002),'Synthetic text') as c;
select is((select pg_temp.inspect(c,pg_temp.gid(99002)) from ctx_a),'clear','the context without them passes the inspector');
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,notes}',(c->'memoryContext'->'notes')||jsonb_build_array(
  jsonb_build_object('id',pg_temp.did('note',64,1),'version',1,'whoseWords','virtual_guide_reading','highlight',false,
    'state','current','notImportant',false,'sourceRefs','[]'::jsonb))),pg_temp.gid(99002)) from ctx_a),'unavailable',
  'a context that still lists the sibling note from the stopped passage is refused');

-- Round 3: "the whole topic" keeps its candidate. The candidate (the swimming note) is attached to no topic, and
-- the Compass topic named in the answer ("Sport") has no lasting topic bound to it yet.
select ok(not exists(select 1 from ai.explorer_memory_point_topic where point_id=pg_temp.did('note',65,0))
  and not exists(select 1 from ai.explorer_memory_topic_compass where conversation_id=pg_temp.gid(6002)
    and compass_topic_id=pg_temp.gid(703)) and pg_temp.usable(pg_temp.did('note',65,0)),
  'fixture: the swimming note is usable, on no topic, and Compass topic 703 is bound to no lasting topic');
select ok(pg_temp.say(78,'Do not use that sport thing.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',65,0)],'Something about sport',pg_temp.m(78)),
  pg_temp.asked('clarify_non_use',stop_index=>0)))),'A: an unclear "don''t use that" about the swimming note');
select ok(pg_temp.say(79,'Yes, that, the whole sport topic.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',78,1),'confirm',pg_temp.m(79),'topic','Everything about that',
    topic=>pg_temp.gid(703))))),'A: the Explorer confirms it as a whole topic');
select ok((select r.record_kind='non_use' and r.scope='topic' and r.compass_topic_id=pg_temp.gid(703)
    and r.point_id=pg_temp.did('note',65,0) from ai.explorer_memory_conversation_record r
    where r.record_id=pg_temp.did('effect',79,0))
  and not ai.solmind_memory_stop_open_v1(pg_temp.did('stop',78,0))
  and not pg_temp.usable(pg_temp.did('note',65,0)),
  'the confirmed topic stop keeps the candidate: it stays out of use though it is on no topic and the topic is unbound');

-- 8b. Agreed emotional weight and a reading the Explorer puts differently: accepted answers become dated history.
select ok(pg_temp.say(46,'Hm.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('importance',point=>pg_temp.did('note',11,0))))),'A: the Virtual Guide asks whether the lonely mornings matter');
select ok(pg_temp.say(47,'Yes, that still matters to me.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',46,0),'yes',pg_temp.m(47))))),'A: the Explorer says yes');
select ok(exists(select 1 from ai.explorer_memory_point_event e where e.event_id=pg_temp.did('effect',47,0)
    and e.point_id=pg_temp.did('note',11,0) and e.event_kind='importance_agreed' and e.source_message_id=pg_temp.m(47))
  and (select n->'highlight'='true'::jsonb and n->'notImportant'='false'::jsonb
    from jsonb_array_elements(pg_temp.evidence()->'notes') n where n->>'id'=pg_temp.did('note',11,0)::text),
  'an accepted yes records the agreed emotional weight in the Explorer''s own dated words, and the later of the two decides');
select ok(pg_temp.say(48,'Hm.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('reading',point=>pg_temp.did('note',34,2))))),'A: the Virtual Guide checks a reading');
select is(pg_temp.apply(48,pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('reading',point=>pg_temp.did('note',34,2)),pg_temp.asked('importance',point=>pg_temp.did('note',34,2)))))->'changes',
  jsonb_build_array(jsonb_build_object('kind','asked','outcome','exact_replay'),
    jsonb_build_object('kind','asked','outcome','already_asked')),'one question is saved for a Send; a second is turned away');
select ok(pg_temp.say(49,'I would put it differently.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',48,0),'put_differently',pg_temp.m(49))))),'A: the Explorer puts it differently');
select ok(exists(select 1 from ai.explorer_memory_point_event e where e.event_id=pg_temp.did('effect',49,0)
    and e.point_id=pg_temp.did('note',34,2) and e.event_kind='reading_put_differently')
  and exists(select 1 from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('answer',49,0)
    and r.answer_value='put_differently' and r.target_record_id=pg_temp.did('question',48,0)),
  'the answer and the reading state are recorded');

-- 9. A reply that is not saved, and a failed Send: nothing is written.
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(38,body_override=>'Words whose reply is withheld.')),
  'fixture: a Send is prepared');
select is((select jsonb_build_array(outcome,saved_reply) from pg_temp.settle_private(38,interested=>false,memory=>pg_temp.memory(
  jsonb_build_array(pg_temp.note('From a withheld reply.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(38))))),
  jsonb_build_array(pg_temp.not_now('A withheld stop',pg_temp.m(38)))))),'["withheld",false]'::jsonb,'its reply is withheld');
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(39,body_override=>'Words that get no reply.')),
  'fixture: another Send is prepared');
select ok((select not saved_reply from pg_temp.settle_private(39,model=>null,minor_flag=>null,kind=>'none',status_name=>'failed',
  failure_reason=>'invalid_response',memory=>pg_temp.memory(
    jsonb_build_array(pg_temp.note('From a failed Send.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(39))))),
    jsonb_build_array(pg_temp.not_now('A failed stop',pg_temp.m(39)))))),'it fails');
select ok(not exists(select 1 from ai.explorer_memory_point where point_id in (pg_temp.did('note',38,0),pg_temp.did('note',39,0)))
  and pg_temp.records(38)=0 and pg_temp.records(39)=0,'a withheld reply and a failed Send write no memory');

-- 10. The Explorer's time zone, stored with the Send.
select ok((select outcome='ok' from pg_temp.prepare_private(40,body_override=>'What time is it for me?',tz=>'America/Chicago',tz_offset=>-360)),
  'a Send carries a time zone and an offset');
select is((select jsonb_build_array(explorer_time_zone,explorer_utc_offset_minutes) from ai.explorer_conversation_operation
  where operation_id=pg_temp.o(40)),'["America/Chicago",-360]'::jsonb,'they are stored with the Send');
select throws_ok($$update ai.explorer_conversation_operation set explorer_utc_offset_minutes=60 where operation_id=pg_temp.o(40)$$,
  'P0001','solmind_explorer_private_immutable','a stored offset cannot be changed, even while the Send is still open');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(40)),'fixture: that Send is answered');
select is((select jsonb_build_array(explorer_time_zone,explorer_utc_offset_minutes) from ai.explorer_conversation_operation
  where operation_id=pg_temp.o(40)),'["America/Chicago",-360]'::jsonb,'and are unchanged by the settlement');
select throws_ok($$update ai.explorer_conversation_operation set explorer_time_zone='Europe/Paris' where operation_id=pg_temp.o(40)$$,
  'P0001','solmind_explorer_private_immutable','a stored time zone cannot be changed');
select throws_ok(format($$select * from pg_temp.prepare_private(41,body_override=>'A bad zone.',%s)$$,bad),
  'P0001','solmind_explorer_private_invalid_input','an invalid time zone or offset is refused: '||bad)
  from unnest(array[$$tz=>'Not a zone!'$$,$$tz=>''$$,'tz=>repeat(''a'',65)','tz_offset=>841','tz_offset=>-841']) bad;
-- A Send without a time zone or offset writes memory all the same (Paul, 2026-11-18): the stop is always
-- recorded, the note is saved, and the note's local date is marked unknown; nothing is guessed.
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(41,body_override=>'No zone this time. Not the harbour now.',
  tz=>null,tz_offset=>null)),'a Send without a time zone or offset is accepted');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(41,memory=>pg_temp.memory(
  jsonb_build_array(pg_temp.note('Saved without a zone.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(41),'No zone this time')))),
  jsonb_build_array(pg_temp.not_now('The harbour',pg_temp.m(41)))))),'its reply is saved as usual');
select ok((select explorer_time_zone is null and explorer_utc_offset_minutes is null from ai.explorer_conversation_operation
  where operation_id=pg_temp.o(41))
  and exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',41,0))
  and exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',41,0)),
  'it stores no zone, and its "not now" is recorded and its note saved all the same');
select is(ai.solmind_memory_point_local_date_v1(pg_temp.did('note',41,0),1),
  jsonb_build_object('state','unknown','date',null,'timeZone',null,'utcOffsetMinutes',null),
  'the local date of that note is marked unknown: no date is given');
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(72,body_override=>'A zone but no offset.',
  tz=>'America/Chicago',tz_offset=>null)),'a Send with a zone but no offset is accepted');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(72,memory=>pg_temp.memory(
  jsonb_build_array(pg_temp.note('Saved with a zone name only.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(72),'A zone but no offset')))),
  jsonb_build_array(pg_temp.not_now('The lighthouse',pg_temp.m(72)))))),'its reply is saved as usual');
select is(ai.solmind_memory_point_local_date_v1(pg_temp.did('note',72,0),1),
  jsonb_build_object('state','unknown','date',null,'timeZone','America/Chicago','utcOffsetMinutes',null),
  'with a zone name but no offset the local date is unknown too: a date is never worked out from a name alone');
select ok((select pg_temp.records(72))=1,'and its stop is recorded');
select is((select ai.solmind_memory_point_local_date_v1(v.point_id,1)-'date'
    ||jsonb_build_object('dateRight',ai.solmind_memory_point_local_date_v1(v.point_id,1)->>'date'
      =to_char((v.recorded_at at time zone 'UTC')-interval '360 minutes','YYYY-MM-DD'))
  from ai.explorer_memory_point_version v where v.point_id=pg_temp.did('note',34,2) and v.version_number=1),
  jsonb_build_object('state','known','timeZone','America/Chicago','utcOffsetMinutes',-360,'dateRight',true),
  'a note from a Send with a zone and offset has a known local date: the saving moment moved by the Explorer''s offset');

-- 11. The largest memory part: three notes with three quoted sources each on long messages and a Compass
-- topic, three stops, a correction, a dated note and a question. Timed against the 5000 ms limit.
select ok(pg_temp.say(42,repeat('Long words about the garden and the sea. ',190)||'First closing words here.')
  and pg_temp.say(43,repeat('Long words about the garden and the sea. ',190)||'Second closing words here.')
  and pg_temp.say(44,repeat('Long words about the garden and the sea. ',190)||'Third closing words here.'),
  'fixture: three long messages');
create temp table timing(ms numeric,saved boolean);
do $$
declare started timestamptz; good boolean; three jsonb;
begin
  three:=jsonb_build_array(pg_temp.src(pg_temp.m(42),'First closing words here'),
    pg_temp.src(pg_temp.m(43),'Second closing words here'),pg_temp.src(pg_temp.m(44),'Third closing words here'));
  perform 1 from pg_temp.prepare_private(45,body_override=>'And a lot more at once.');
  started:=clock_timestamp();
  select s.outcome='ok' and s.saved_reply into good from pg_temp.settle_private(45,memory=>pg_temp.memory(
    jsonb_build_array(pg_temp.note(repeat('a',400),'explorer_words',true,three,pg_temp.gid(702)),
      pg_temp.note(repeat('b',400),'explorer_words',true,three,pg_temp.gid(702)),
      pg_temp.note(repeat('c',400),'explorer_words',true,three,pg_temp.gid(702))),
    jsonb_build_array(pg_temp.not_now(repeat('d',80),pg_temp.m(45)),
      pg_temp.non_use('material',null,null,repeat('e',80),pg_temp.m(45)),pg_temp.not_now(repeat('f',80),pg_temp.m(45)),
      pg_temp.correct(pg_temp.did('note',34,2),1,repeat('g',400),'explorer_words',true,three),
      pg_temp.ev('dated_note',pg_temp.did('note',34,2),pg_temp.m(44),repeat('h',400)),
      pg_temp.asked('remember_again',stop_index=>0)))) s;
  insert into timing values(extract(epoch from clock_timestamp()-started)*1000,good);
end $$;
select ok((select saved from timing)
  and (select count(*)=3 from ai.explorer_memory_point_source s where s.point_id=pg_temp.did('note',45,2) and s.span_start is not null)
  and (select count(*)=3 from ai.explorer_memory_point_topic a join ai.explorer_memory_topic_compass b
    on b.memory_topic_id=a.topic_id where b.compass_topic_id=pg_temp.gid(702))
  and pg_temp.records(45)=4
  and (select max(version_number)=2 from ai.explorer_memory_point_version where point_id=pg_temp.did('note',34,2))
  and exists(select 1 from ai.explorer_memory_point_event where point_id=pg_temp.did('note',34,2) and event_kind='dated_note'),
  'the largest memory part is saved whole: three notes with nine pinned places, a topic, three stops, a correction, a note and a question');
select ok((select ms<2500 from timing),
  'the largest memory part settled in '||(select round(ms)::text from timing)||' ms, well inside the 5000 ms limit');

-- 12. The table itself, and other accounts.
select throws_ok(q,'P0001','solmind_explorer_memory_immutable','a saved record cannot be '||what) from (values
  ('rewritten',$$update ai.explorer_memory_conversation_record set label='Changed' where stop_number=2$$),
  ('removed',$$delete from ai.explorer_memory_conversation_record where stop_number=2$$)) as attempts(what,q);
select throws_ok(format($$insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,
  record_kind,stop_number,label,source_message_id) values(pg_temp.gid(995),pg_temp.gid(1),pg_temp.gid(6002),'not_now',%s,'Out of turn',pg_temp.m(45))$$,n),
  'P0001','solmind_explorer_memory_conflict','the table refuses a stop that does not take the next number: '||n)
  from unnest(array[2,99]) n;
select throws_ok(q,'P0001','solmind_explorer_memory_denied','another account cannot '||what) from (values
  ('record a stop in Explorer one''s conversation (Explorer two)',$$select ai.solmind_memory_record_stop_v1(pg_temp.gid(4),pg_temp.gid(6002),pg_temp.gid(996),'not_now',null,'Theirs',null,null,pg_temp.m(45))$$),
  ('record a stop (a Guide)',$$select ai.solmind_memory_record_stop_v1(pg_temp.gid(2),pg_temp.gid(6002),pg_temp.gid(996),'not_now',null,'Theirs',null,null,pg_temp.m(45))$$),
  ('record a stop (an Admin)',$$select ai.solmind_memory_record_stop_v1(pg_temp.gid(3),pg_temp.gid(6002),pg_temp.gid(996),'not_now',null,'Theirs',null,null,pg_temp.m(45))$$),
  ('ask a memory question there',$$select ai.solmind_memory_record_question_v1(pg_temp.gid(4),pg_temp.gid(6002),pg_temp.gid(996),'importance',0::smallint,null,pg_temp.gid(901),pg_temp.o(45))$$),
  ('answer Explorer one''s question',$$select ai.solmind_memory_record_answer_v1(pg_temp.gid(4),pg_temp.gid(6002),pg_temp.gid(996),pg_temp.gid(997),ai.solmind_memory_derived_id_v1('question',pg_temp.gid(1),pg_temp.o(27),0),'yes',null,null,null,null,pg_temp.m(45),pg_temp.o(45))$$)
) as attempts(what,q);
select ok(ai.solmind_memory_evidence_v1(pg_temp.gid(4),pg_temp.gid(6002)) is null
  and ai.solmind_memory_evidence_v1(pg_temp.gid(2),pg_temp.gid(6002)) is null,
  'another account is given nothing about this conversation''s memory');
select is(pg_temp.end_conversation(7002),'ok','fixture: conversation A ends');

-- Conversation A2 (Explorer one): what happens when something goes wrong inside the memory work.
select pg_temp.use_conversation(1,6004);
select is(pg_temp.start_conversation(),'created','fixture: conversation A2 starts');
select ok(pg_temp.say(80,'I like quiet mornings.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They like quiet mornings.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(80))))))),
  'A2: a note at level 0');
-- A stop is never refused or dropped because of its label (Paul, 2026-11-18): the label is cut or replaced.
select is(jsonb_build_array(ai.solmind_memory_label_fit_v1('The pier'),ai.solmind_memory_label_fit_v1('  The pier  '),
  ai.solmind_memory_label_fit_v1(repeat('x',200)),ai.solmind_memory_label_fit_v1(repeat(U&'\+01F600',60)),
  ai.solmind_memory_label_fit_v1(''),ai.solmind_memory_label_fit_v1(E'two\nlines'),ai.solmind_memory_label_fit_v1(null)),
  jsonb_build_array('The pier','The pier',repeat('x',80),repeat(U&'\+01F600',40),'Unnamed','Unnamed',null),
  'a label is kept when valid, trimmed, cut to 80 characters as the screen counts them, or replaced by one fixed word');
select ok(pg_temp.say(81,'Not any of that now.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now(repeat('y',120),pg_temp.m(81)),pg_temp.non_use('material',null,null,'  The pier  ',pg_temp.m(81)),
  pg_temp.not_now('',pg_temp.m(81))))),'A2: three stops whose labels are too long, untrimmed and empty');
select is((select jsonb_agg(r.label order by r.stop_number) from ai.explorer_memory_conversation_record r
  where r.recorded_operation_id=pg_temp.o(81) and r.stop_number is not null),
  jsonb_build_array(repeat('y',80),'The pier','Unnamed'),
  'all three stops are recorded, with the label cut, trimmed or replaced; none is refused');
select ok(pg_temp.say(82,'I have a brother. I walk a lot. I sail in summer.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They have a brother.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(82),'I have a brother'))),
  pg_temp.note('They walk a lot.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(82),'I walk a lot'))),
  pg_temp.note('They sail in summer.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(82),'I sail in summer')))))),
  'A2: three more notes (the brother, the walks, the sailing)');
-- 11b. Something unexpected in a note never undoes a stop of the same reply. The defect is
-- a trigger that exists only inside this rolled-back test transaction.
create function pg_temp.boom() returns trigger language plpgsql as $$
begin
  perform 1/(length(tg_table_name)-length(tg_table_name));
  return new;
end $$;
create trigger zz_test_defect before insert on ai.explorer_memory_point
  for each row execute function pg_temp.boom();
select ok(pg_temp.say(73,'Not the garden now. And I like tea.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like tea.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(73))))),
  jsonb_build_array(pg_temp.not_now('The garden',pg_temp.m(73)),
    pg_temp.ev('not_important',pg_temp.did('note',80,0),pg_temp.m(73))))),
  'a reply whose note meets a defect (a division by zero inside the save) is still saved');
drop trigger zz_test_defect on ai.explorer_memory_point;
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',73,0))
  and not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',73,0))
  and not exists(select 1 from ai.explorer_memory_point_event where point_id=pg_temp.did('note',80,0)),
  'the stop of that reply is recorded all the same; its note and its other change are undone together');
-- Round 3: each stop on its own. A defect in the second stop of a reply (a trigger that fails for one label
-- only) leaves the first stop recorded, and because a stop could not be settled, nothing discretionary is
-- written from that reply (failing closed).
create function pg_temp.boom_label() returns trigger language plpgsql as $$
begin
  if new.record_kind in ('outstanding','outstanding_recorded') then return new; end if;
  if new.label='The weather' then perform 1/(length(tg_table_name)-length(tg_table_name)); end if;
  if new.label='The storm' then perform pg_sleep(4); end if;
  return new;
end $$;
create trigger zz_test_defect before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.boom_label();
select ok(pg_temp.say(74,'Not the tide now, not the weather. And I like coffee.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like coffee.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(74))))),
  jsonb_build_array(pg_temp.not_now('The tide',pg_temp.m(74)),pg_temp.not_now('The weather',pg_temp.m(74)),
    pg_temp.ev('not_important',pg_temp.did('note',80,0),pg_temp.m(74))))),
  'a reply whose second stop meets a defect is still saved');
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',74,0)),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',74,1)),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',74,0)),
  exists(select 1 from ai.explorer_memory_point_event where point_id=pg_temp.did('note',80,0))),
  '[true,false,false,false]'::jsonb,
  'the first stop stays recorded, the failed one is not, and no note or other change is written from that reply');
select is(pg_temp.apply(74,pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like coffee.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(74))))),
  jsonb_build_array(pg_temp.not_now('The tide',pg_temp.m(74)),pg_temp.not_now('The weather',pg_temp.m(74)),
    pg_temp.ev('not_important',pg_temp.did('note',80,0),pg_temp.m(74)))))->'changes',
  jsonb_build_array(jsonb_build_object('kind','not_now','outcome','exact_replay'),
    jsonb_build_object('kind','not_now','outcome','defect'),
    jsonb_build_object('kind','not_important','outcome','stops_unresolved')),
  'the apply step names the stop that met the defect, and it alone');
-- A time limit striking inside a stop (round 7). The loop is gone through a second time: the first stop is
-- saved again, the interrupted one is recorded (its insert sleeps again, so that takes four more seconds),
-- and the one after it finds the three-second budget spent and is not started. Nothing discretionary is
-- written.
create temp table mem77 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like sailing.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(77))))),
  jsonb_build_array(pg_temp.non_use('material',pg_temp.did('note',82,2),null,'The calm',pg_temp.m(77)),
    pg_temp.non_use('material',pg_temp.did('note',82,2),null,'The storm',pg_temp.m(77)),
    pg_temp.not_now('After the storm',pg_temp.m(77)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(77,body_override=>'Not the calm, not the storm. I like sailing.')),
  'fixture: a Send is prepared');
set local statement_timeout='2s';
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(77,memory=>(select p from mem77))),
  'a statement time limit that strikes during a stop does not lose the reply');
set local statement_timeout='900s';
drop trigger zz_test_defect on ai.explorer_memory_conversation_record;
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',77,0)),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',77,1)),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',77,2)),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',77,0)),
  exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(77))),
  '[true,true,false,false,true]'::jsonb,
  'the stop recorded before the time limit is saved again, the interrupted one is recorded the second time, the one after it is past the three-second budget and is not started, no note is written, and the reply is there');
select is((select count(*)::integer from ai.explorer_memory_conversation_record h
  where h.recorded_operation_id=pg_temp.o(77) and h.record_kind='hold'),0,
  'both stops that name the note are recorded, so no hold is needed');
select is((select outcome from pg_temp.settle_private(77,memory=>(select p from mem77))),'exact_replay',
  'and the same settlement again is an exact replay');

-- 11c. Slow memory work, injected by a trigger that sleeps and exists only inside this test transaction.
-- First the time budget: past 3 seconds of the statement nothing further is started.
create temp table slow_seconds(s double precision);
insert into slow_seconds values(3.3);
create function pg_temp.slow() returns trigger language plpgsql as $$
begin
  perform pg_sleep((select s from slow_seconds));
  return new;
end $$;
create trigger zz_test_slow before insert on ai.explorer_memory_point
  for each row execute function pg_temp.slow();
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(75,body_override=>'I read at night. I run in the morning.')),
  'fixture: a Send is prepared');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(75,memory=>pg_temp.memory(
  jsonb_build_array(pg_temp.note('They read at night.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(75),'I read at night'))),
    pg_temp.note('They run in the morning.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(75),'I run in the morning')))),
  jsonb_build_array(pg_temp.not_now('Reading',pg_temp.m(75)))))),
  'with memory work that takes more than 3 seconds the reply is saved');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',75,0))
  and exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',75,0))
  and not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',75,1)),
  'what was done within the time budget is kept, and nothing further is started after it');
-- Then a time limit that strikes in the middle of memory work.
update slow_seconds set s=4;
create temp table mem76 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They keep bees.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(76))))),
  jsonb_build_array(pg_temp.not_now('The bees',pg_temp.m(76)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(76,body_override=>'I keep bees. Not now though.')),
  'fixture: another Send is prepared');
set local statement_timeout='2s';
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(76,memory=>(select p from mem76))),
  'a statement time limit that strikes during memory work does not lose the reply');
set local statement_timeout='900s';
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',76,0))
  and not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',76,0))
  and exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(76)),
  'the stop, applied first, is kept; the interrupted note is undone; the reply is there');
drop trigger zz_test_slow on ai.explorer_memory_point;
select is((select outcome from pg_temp.settle_private(76,memory=>(select p from mem76))),'exact_replay',
  'and the same settlement again is an exact replay');
select ok(not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',76,0)),
  'which writes nothing more');

-- 11d. Round 4: a "don't use that" is never lost silently. Whatever keeps a stop from being recorded, that
-- answer writes nothing else, and an existing note the stop names is put under a lasting hold.
-- The failure: a stop naming the brother note that does not rest on the current message.
create temp table mem83 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like rain.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(83))))),
  jsonb_build_array(pg_temp.non_use('material',pg_temp.did('note',82,0),null,'The brother',pg_temp.m(82)),
    pg_temp.ev('not_important',pg_temp.did('note',82,1),pg_temp.m(83)))) as p;
select ok(pg_temp.usable(pg_temp.did('note',82,0)) and exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'notes') n
  where n->>'id'=pg_temp.did('note',82,0)::text),'before: the brother note is usable and supplied');
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(83,body_override=>'Do not use what I said about my brother. I like rain.')),
  'fixture: a Send is prepared');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(83,memory=>(select p from mem83))),
  'a reply whose "don''t use that" cannot be recorded is still saved');
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',83,0)),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',83,0)),
  exists(select 1 from ai.explorer_memory_point_event where point_id=pg_temp.did('note',82,1)),
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(83)
    and record_kind='hold' and point_id=pg_temp.did('note',82,0) and source_message_id=pg_temp.m(83)
    and stop_number is null and label is null)),
  '[false,false,false,1]'::jsonb,
  'the stop is not recorded, no note and no other change is written from that answer, and the named note has one hold');
select ok(not pg_temp.usable(pg_temp.did('note',82,0)) and ai.solmind_memory_point_held_v1(pg_temp.did('note',82,0))
  and pg_temp.usable(pg_temp.did('note',82,1))
  and not exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'notes') n where n->>'id'=pg_temp.did('note',82,0)::text)
  and exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'notes') n where n->>'id'=pg_temp.did('note',82,1)::text)
  and not exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'stops') s where s->>'label'='The brother'),
  'the held note is out of use and no longer supplied; the other note stays; the hold is not a numbered stop');
select is(pg_temp.apply(83,(select p from mem83)),
  jsonb_build_object('applied',true,'reason',null,'stopsFailure','unresolved','restFailure',null,
    'notes',jsonb_build_array(jsonb_build_object('outcome','stops_unresolved','topic',null,'attach',null)),
    'changes',jsonb_build_array(jsonb_build_object('kind','non_use','outcome','invalid_source'),
      jsonb_build_object('kind','not_important','outcome','stops_unresolved'))),
  'the apply step names the reason and leaves everything else untried');
select is((select count(*)::integer from ai.explorer_memory_conversation_record where record_kind='hold'
  and point_id=pg_temp.did('note',82,0)),1,'applied again, it does not add a second hold for the same Send');
-- A retry of the same settlement is an exact replay and keeps the hold.
select is((select outcome from pg_temp.settle_private(83,memory=>(select p from mem83))),'exact_replay',
  'a retry of that settlement is an exact replay');
select ok(ai.solmind_memory_point_held_v1(pg_temp.did('note',82,0)) and not pg_temp.usable(pg_temp.did('note',82,0)),
  'and the hold is still in force after it');
-- The next message: the note is out, and a context that still lists it is refused.
create temp table ctx_h as select pg_temp.context_value(pg_temp.gid(99083),'Synthetic text') as c;
select is((select pg_temp.inspect(c,pg_temp.gid(99083)) from ctx_h),'clear','the context of the next message, without the held note, passes the inspector');
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,notes}',(c->'memoryContext'->'notes')||jsonb_build_array(
  jsonb_build_object('id',pg_temp.did('note',82,0),'version',1,'whoseWords','explorer_words','highlight',false,
    'state','current','notImportant',false,'sourceRefs',jsonb_build_array('h'||(select (m->>'order') from
      jsonb_array_elements(c->'currentSessionMessages') m where m->>'messageId'=pg_temp.m(82)::text))))),pg_temp.gid(99083)) from ctx_h),
  'unavailable','a context that still lists the held note is refused by the inspector');
select ok(pg_temp.say(84,'Tell me about the weather instead.'),'the next message is prepared and settled without the held note');
select ok(not exists(select 1 from ai.ai_context_snapshot sn
    join ai.explorer_conversation_operation o on o.snapshot_id=sn.ai_context_snapshot_id
  where o.operation_id=pg_temp.o(84) and pg_temp.did('note',82,0)=any(sn.context_source_ids)),
  'the held note is not among what that message was given');
-- A stop that names a note which does not exist, a stop over the limit, and a confirming answer that is
-- not accepted: each leaves the answer unresolved.
select ok(pg_temp.say(85,'Leave that out. I like snow.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like snow.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(85))))),
  jsonb_build_array(pg_temp.non_use('material',pg_temp.gid(4444),null,'That',pg_temp.m(85))))),
  'a reply whose stop names a note that was not supplied is still saved');
select ok(pg_temp.records(85)=0 and not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',85,0)),
  'that stop is not recorded, there is nothing to hold, and the note of that answer is not written');
create temp table mem86 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like fog.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(86))))),
  jsonb_build_array(pg_temp.not_now('One',pg_temp.m(86)),pg_temp.not_now('Two',pg_temp.m(82)),pg_temp.not_now('Three',pg_temp.m(86)),
    pg_temp.not_now('Four',pg_temp.m(86)),pg_temp.non_use('material',pg_temp.did('note',80,0),null,'Five',pg_temp.m(86)),
    pg_temp.not_now('Six',pg_temp.m(86)))) as p;
select ok(ai.solmind_memory_reply_shape_valid_v1((select p from mem86)),
  'a memory part with six stops is well formed: it is never refused for its number of stops');
select ok(pg_temp.say(86,'Not one, two, three, four, five or six. I like fog.',(select p from mem86)),
  'a reply with six stops is saved');
select is((select jsonb_agg(jsonb_build_array(r.record_kind,r.label,r.point_id) order by r.recorded_at)
  from ai.explorer_memory_conversation_record r where r.recorded_operation_id=pg_temp.o(86)),
  jsonb_build_array(jsonb_build_array('not_now','One',null),jsonb_build_array('not_now','Three',null),
    jsonb_build_array('not_now','Four',null),jsonb_build_array('not_now','Six',null),
    jsonb_build_array('hold',null,pg_temp.did('note',80,0))),
  'three stops are recorded (the one that could not be does not use up a place); the fifth, which names a note, is over the limit and its note is held; the sixth, which names none, is recorded all the same (round 7)');
select ok(not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',86,0))
  and not pg_temp.usable(pg_temp.did('note',80,0)),
  'no note is written from that answer, and the held note is out of use');
select is(pg_temp.apply(86,(select p from mem86))->'changes',
  jsonb_build_array(jsonb_build_object('kind','not_now','outcome','exact_replay'),
    jsonb_build_object('kind','not_now','outcome','invalid_source'),
    jsonb_build_object('kind','not_now','outcome','exact_replay'),
    jsonb_build_object('kind','not_now','outcome','exact_replay'),
    jsonb_build_object('kind','non_use','outcome','over_limit'),
    jsonb_build_object('kind','not_now','outcome','exact_replay')),
  'the apply step names each: recorded, not resting on this message, and over the limit of three for the one that names a note');
create temp table mem87 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like mist.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(87))))),
  jsonb_build_array(jsonb_build_object('kind','non_use','pointId',pg_temp.did('note',75,0),'sourceMessageId',pg_temp.m(87)),
    pg_temp.non_use('everything',null,null,'All of it',pg_temp.m(87)))) as p;
select ok(pg_temp.usable(pg_temp.did('note',75,0)),'before: the reading note is usable');
select ok(pg_temp.say(87,'Forget the reading, all of it. I like mist.',(select p from mem87)),
  'a reply with a stop that is not well formed and a stop the memory rules refuse is still saved');
select is((select jsonb_agg(jsonb_build_array(r.record_kind,r.point_id)) from ai.explorer_memory_conversation_record r
  where r.recorded_operation_id=pg_temp.o(87)),jsonb_build_array(jsonb_build_array('hold',pg_temp.did('note',75,0))),
  'neither stop is recorded, and the note the malformed stop names is held');
select ok(not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',87,0))
  and not pg_temp.usable(pg_temp.did('note',75,0)),'no note is written from that answer, and the held note is out of use');
select is(pg_temp.apply(87,(select p from mem87))->'changes',
  jsonb_build_array(jsonb_build_object('kind','non_use','outcome','invalid'),
    jsonb_build_object('kind','non_use','outcome','solmind_explorer_memory_invalid_input')),
  'the apply step names both: not well formed, and refused by the memory rules');
select ok(pg_temp.say(88,'Yes, that one. I like hail.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like hail.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(88))))),
  jsonb_build_array(pg_temp.answer(pg_temp.gid(4444),'confirm',pg_temp.m(88),'material')))),
  'a reply with a confirming answer to a question that is not there is still saved');
select ok(pg_temp.records(88)=0 and not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',88,0)),
  'a confirming answer that is not accepted leaves the answer unresolved too: its note is not written');
-- The hold itself cannot be saved: the settlement does not report completion, and nothing of it stays.
create function pg_temp.boom_hold() returns trigger language plpgsql as $$
begin
  if new.record_kind='hold' then perform 1/(length(tg_table_name)-length(tg_table_name)); end if;
  return new;
end $$;
create trigger zz_test_defect before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.boom_hold();
create temp table mem89 as select pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.non_use('material',pg_temp.did('note',82,1),null,'The walks',pg_temp.m(82)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(89,body_override=>'Do not use the walks.')),
  'fixture: a Send is prepared');
select throws_ok($$select * from pg_temp.settle_private(89,memory=>(select p from mem89))$$,'22012',null,
  'when the hold cannot be saved the settlement fails: it does not report completion');
select ok(not exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(89))
  and (select status<>'completed' from ai.explorer_conversation_operation where operation_id=pg_temp.o(89))
  and pg_temp.records(89)=0 and pg_temp.usable(pg_temp.did('note',82,1)),
  'nothing of that settlement stays: no reply, the Send is not completed, no record');
drop trigger zz_test_defect on ai.explorer_memory_conversation_record;
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(89,memory=>(select p from mem89))),
  'the same settlement tried again, once the hold can be saved, completes');
select ok(ai.solmind_memory_point_held_v1(pg_temp.did('note',82,1)) and not pg_temp.usable(pg_temp.did('note',82,1)),
  'and the note is then held');
-- A later recorded stop that names the note releases the hold: the note is then governed by that stop.
select is(ai.solmind_memory_record_stop_v1(pg_temp.gid(1),pg_temp.gid(6004),pg_temp.gid(4801),'non_use','material',
  'The brother',null,array[pg_temp.did('note',82,0)],pg_temp.m(89),pg_temp.o(89)),'recorded',
  'a later "don''t use that" naming the held note is recorded');
select ok(not ai.solmind_memory_point_held_v1(pg_temp.did('note',82,0)) and not pg_temp.usable(pg_temp.did('note',82,0))
  and ai.solmind_memory_point_held_v1(pg_temp.did('note',82,1))
  and exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'stops') s where s->>'label'='The brother'),
  'it releases the hold on that note (which stays out of use under the stop, now listed with its label); the other hold stays');

-- A stop keeps its place among the stops of its answer when it is not recorded. A second "stop asking me
-- things like that" is in force without a new record; the question about the stop after it finds that stop.
select ok(pg_temp.say(90,'Stop asking me things like that.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(90))))),'A2: "stop asking me things like that"');
select ok(pg_temp.say(91,'Stop asking, I said. And not the rain now.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(91)),pg_temp.not_now('The rain',pg_temp.m(91)),
  pg_temp.asked('remember_again',stop_index=>1)))),
  'A2: a second "stop asking", a "not now", and a question about that "not now" by its place');
select is((select jsonb_agg(jsonb_build_array(r.record_kind,r.question_kind,r.target_record_id) order by r.recorded_at)
  from ai.explorer_memory_conversation_record r where r.recorded_operation_id=pg_temp.o(91)),
  jsonb_build_array(jsonb_build_array('not_now',null,null),
    jsonb_build_array('question','remember_again',pg_temp.did('stop',91,1))),
  'the second "stop asking" adds no record and does not leave the answer unresolved; the question is saved about the stop at its own place');-- A stop recorded before a hold does not release it, even in the same answer.
select ok(pg_temp.say(50,'I like owls.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They like owls.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(50))))))),'A2: one more note (the owls)');
select ok(pg_temp.say(69,'Do not use the owls. Really not.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.non_use('material',pg_temp.did('note',50,0),null,'The owls',pg_temp.m(69)),
  pg_temp.non_use('material',pg_temp.did('note',50,0),null,'The owls again',pg_temp.m(50))))),
  'A2: a stop naming the owls note, and a second one on the same note that cannot be recorded');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',69,0))
  and not exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',69,1))
  and ai.solmind_memory_point_held_v1(pg_temp.did('note',50,0)),
  'the hold is in force although a stop of the same answer, recorded before it, names the same note: only a later stop releases a hold');

select is(pg_temp.end_conversation(7004),'ok','fixture: conversation A2 ends');

-- Conversation A3 (Explorer one): round 5, the findings of review 615 that concern the database.
select pg_temp.use_conversation(1,6005);
select is(pg_temp.start_conversation(),'created','fixture: conversation A3 starts');
select ok(pg_temp.say(92,'Hello again.'),'A3: a first Send');
select pg_temp.compass_fixture(705,1,'My sister',92);
select ok(pg_temp.say(55,'I have a sister. I paint. I cook.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They have a sister.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(55),'I have a sister')),pg_temp.gid(705)),
  pg_temp.note('They paint.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(55),'I paint'))),
  pg_temp.note('They cook.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(55),'I cook')))))),
  'A3: three notes (the sister, on a Compass topic; the painting; the cooking)');
select ok(pg_temp.say(93,'I swim. I read maps.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They swim.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(93),'I swim'))),
  pg_temp.note('They read maps.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(93),'I read maps')))))),
  'A3: two more notes (the swimming, the maps)');
select ok(pg_temp.say(94,'I ski. My sister lives abroad. I garden.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They ski.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(94),'I ski'))),
  pg_temp.note('Their sister lives abroad.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(94),'My sister lives abroad'))),
  pg_temp.note('They garden.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(94),'I garden')))))),
  'A3: three more notes (the skiing, the sister abroad, the garden)');
select is(ai.solmind_memory_save_topic_v1(pg_temp.gid(1),pg_temp.gid(6005),pg_temp.gid(815),'My sister abroad','virtual_guide',pg_temp.r(94)),
  'saved','fixture: a narrower topic');
select is(ai.solmind_memory_link_topics_v1(pg_temp.gid(1),pg_temp.gid(6005),pg_temp.gid(825),pg_temp.did('topic',55,0),
  pg_temp.gid(815),'virtual_guide',pg_temp.r(94)),'linked','fixture: it is linked under the sister topic');
select is(ai.solmind_memory_attach_point_topic_v1(pg_temp.gid(1),pg_temp.gid(6005),pg_temp.gid(835),pg_temp.did('note',94,1),pg_temp.gid(815)),
  'attached','fixture: the sister-abroad note is attached to the narrower topic');
select is((select count(*)::integer from jsonb_array_elements(pg_temp.evidence()->'notes')),8,'fixture: all eight notes are usable and supplied');

-- Review 615, finding 3: a cancelled statement outside the stops' own blocks. The cancellation is a real
-- statement time limit; it is made to strike at a chosen place by a wrapper around one function, which
-- sleeps there once. The wrappers exist only inside this rolled-back test transaction.
create temp table r5_inject(what text primary key,armed boolean not null);
insert into r5_inject values('first',false),('between',false);
create temp sequence r5_first_calls;
create temp sequence r5_between_calls;
create temp table r5_saved as
  select pg_get_functiondef('ai.solmind_memory_reply_stop_kind_v1(jsonb)'::regprocedure) as definition;
create or replace function ai.solmind_memory_reply_stop_kind_v1(p_item jsonb) returns boolean language plpgsql volatile set search_path='' as $$
begin
  -- The second time the marked stop is looked at (the first is the shape check): sleep once.
  if jsonb_typeof(p_item)='object' and p_item->>'label'='The painting' then
    if (select i.armed from pg_temp.r5_inject i where i.what='first') then
      if nextval('pg_temp.r5_first_calls')=2 then perform pg_sleep(4); end if;
    end if;
  end if;
  return coalesce(jsonb_typeof(p_item)='object' and jsonb_typeof(p_item->'kind')='string'
    and p_item->>'kind' in ('non_use','non_use_unclear','not_now','stop_questions'),false);
end $$;
alter function ai.solmind_memory_derived_id_v1(text,uuid,uuid,integer) rename to solmind_memory_derived_id_v1_real;
create function ai.solmind_memory_derived_id_v1(p_tag text,p_actor uuid,p_operation uuid,p_index integer) returns uuid
language plpgsql volatile set search_path='' as $$
begin
  -- The first time the identity of a second stop is worked out after the first stop was saved: sleep once.
  if p_tag='stop' and p_index=1 then
    if (select i.armed from pg_temp.r5_inject i where i.what='between') then
      if nextval('pg_temp.r5_between_calls')=1 then perform pg_sleep(4); end if;
    end if;
  end if;
  return ai.solmind_memory_derived_id_v1_real(p_tag,p_actor,p_operation,p_index);
end $$;
create function pg_temp.r5_arm() returns trigger language plpgsql as $$
begin
  if new.label='The garden' then update pg_temp.r5_inject set armed=true where what='between'; end if;
  return new;
end $$;
create trigger zz_test_arm before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r5_arm();
-- Before the first stop is looked at.
create temp table mem56 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like plums.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(56))))),
  jsonb_build_array(pg_temp.non_use('material',pg_temp.did('note',55,1),null,'The painting',pg_temp.m(56)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(56,body_override=>'Do not use the painting. I like plums.')),
  'fixture: a Send is prepared');
update r5_inject set armed=true where what='first';
set local statement_timeout='2s';
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(56,memory=>(select p from mem56))),
  'R5-3: a statement time limit that strikes before the first stop is looked at does not lose the reply');
set local statement_timeout='900s';
update r5_inject set armed=false where what='first';
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',56,0)),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',56,0)),
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(56)
    and record_kind='hold' and point_id=pg_temp.did('note',55,1)),
  pg_temp.usable(pg_temp.did('note',55,1))),
  '[true,false,0,false]'::jsonb,
  'R5-3, R7-3: after that time limit the stop is started as usual and recorded, nothing needs a hold, and no note is written from that answer');
-- Between two stops: after the first is saved, before the second is started.
create temp table mem57 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like pears.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(57))))),
  jsonb_build_array(pg_temp.not_now('The garden',pg_temp.m(57)),
    pg_temp.non_use('material',pg_temp.did('note',55,2),null,'The cooking',pg_temp.m(57)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(57,body_override=>'Not the garden now. Do not use the cooking. I like pears.')),
  'fixture: a Send is prepared');
set local statement_timeout='2s';
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(57,memory=>(select p from mem57))),
  'R5-3: a statement time limit that strikes between two stops does not lose the reply');
set local statement_timeout='900s';
update r5_inject set armed=false where what='between';
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',57,0)),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',57,1)),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',57,0)),
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(57)
    and record_kind='hold' and point_id=pg_temp.did('note',55,2)),
  exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(57))),
  '[true,true,false,0,true]'::jsonb,
  'R5-3, R7-3: the stop saved before the time limit is saved again, the next one is recorded the second time, nothing needs a hold, no note is written, the reply is there');
drop trigger zz_test_arm on ai.explorer_memory_conversation_record;
do $$ begin execute (select s.definition from pg_temp.r5_saved s); end $$;
select is(pg_get_functiondef('ai.solmind_memory_reply_stop_kind_v1(jsonb)'::regprocedure),(select definition from r5_saved),
  'fixture: the function the test wrapped is back as the migration defines it');
drop function ai.solmind_memory_derived_id_v1(text,uuid,uuid,integer);
alter function ai.solmind_memory_derived_id_v1_real(text,uuid,uuid,integer) rename to solmind_memory_derived_id_v1;

-- Review 615, finding 4: a note under a hold is not given to the model as a candidate of a pending
-- clarification either. The pending stop is saved first; a second stop naming one of its candidates
-- cannot be recorded, so that note is held.
select ok(pg_temp.say(58,'Do not use that sport thing. The swimming.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',93,0),pg_temp.did('note',94,0)],'Something about sport',pg_temp.m(58)),
  pg_temp.non_use('material',pg_temp.did('note',93,0),null,'The swimming',pg_temp.m(55))))),
  'A3: an unclear "don''t use that" with two candidates, and a second stop on one of them that cannot be recorded');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',58,0)
    and record_kind='non_use_pending')
  and ai.solmind_memory_point_held_v1(pg_temp.did('note',93,0)) and not ai.solmind_memory_point_held_v1(pg_temp.did('note',94,0)),
  'fixture: the pending stop is saved, and the swimming note, one of its candidates, is held');
select is((select s->'candidates' from jsonb_array_elements(pg_temp.evidence()->'stops') s where s->>'label'='Something about sport'),
  jsonb_build_array(jsonb_build_object('id',pg_temp.did('note',94,0),'sourceMessageIds',jsonb_build_array(pg_temp.m(94)))),
  'R5-4: the read no longer gives the held note as a candidate (no identity, no source messages); the other candidate stays');
create temp table ctx_c as select pg_temp.context_value(pg_temp.gid(99058),'Synthetic text') as c;
select is((select pg_temp.inspect(c,pg_temp.gid(99058)) from ctx_c),'clear',
  'R5-4: the context of the next message, without the held candidate, passes the inspector');
select is((select pg_temp.inspect(jsonb_set(c,array['memoryContext','stops',p.i,'candidates'],
    jsonb_build_array(jsonb_build_object('id',pg_temp.did('note',93,0),'sourceRefs',jsonb_build_array('h'||(select (m->>'order') from
      jsonb_array_elements(c->'currentSessionMessages') m where m->>'messageId'=pg_temp.m(93)::text))))
    ||(c#>array['memoryContext','stops',p.i,'candidates'])),pg_temp.gid(99058))
  from ctx_c cross join lateral (select (s.o-1)::text as i from jsonb_array_elements(c->'memoryContext'->'stops')
    with ordinality s(v,o) where s.v->>'label'='Something about sport') p),
  'unavailable','R5-4: a context that still lists the held note as a candidate is refused by the inspector');
select is((select jsonb_array_length(c#>array['memoryContext','stops',p.i,'candidates'])
  from ctx_c cross join lateral (select (s.o-1)::text as i from jsonb_array_elements(c->'memoryContext'->'stops')
    with ordinality s(v,o) where s.v->>'label'='Something about sport') p),1,
  'R5-4: the context built for the next message lists one candidate under that stop');
select ok(pg_temp.say(59,'Tell me something else.'),'A3: the next message is prepared and settled');
select ok(not exists(select 1 from ai.ai_context_snapshot sn
    join ai.explorer_conversation_operation o on o.snapshot_id=sn.ai_context_snapshot_id
  where o.operation_id=pg_temp.o(59) and pg_temp.did('note',93,0)=any(sn.context_source_ids))
  and exists(select 1 from ai.ai_context_snapshot sn
    join ai.explorer_conversation_operation o on o.snapshot_id=sn.ai_context_snapshot_id
  where o.operation_id=pg_temp.o(59) and pg_temp.did('note',94,0)=any(sn.context_source_ids)),
  'R5-4: the held candidate is not among what that message was given; the other candidate is');

-- Review 615, finding 5: a later "don't use that" about the whole topic covers a held note and releases
-- its hold, through real settlements; lifting that stop then makes the note usable again.
select ok(pg_temp.say(60,'Do not use the sister things. I like figs.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like figs.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(60))))),
  jsonb_build_array(pg_temp.non_use('material',pg_temp.did('note',55,0),null,'My sister',pg_temp.m(55)),
    pg_temp.non_use('material',pg_temp.did('note',94,1),null,'My sister abroad',pg_temp.m(55))))),
  'A3: two stops that cannot be recorded, naming the sister note and the sister-abroad note');
select ok(ai.solmind_memory_point_held_v1(pg_temp.did('note',55,0)) and ai.solmind_memory_point_held_v1(pg_temp.did('note',94,1))
  and (select count(*)=2 from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(60) and record_kind='hold')
  and pg_temp.records(60)=2,'fixture: both notes are held and nothing else is recorded');
select ok(pg_temp.say(61,'Do not use anything about my sister.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.non_use('topic',null,pg_temp.gid(705),'Anything about my sister',pg_temp.m(61)),
  pg_temp.asked('remember_again',stop_index=>0)))),
  'A3: a later "don''t use that" about the whole Compass topic, with the question whether to remember it again');
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',61,0) and scope='topic'),
  ai.solmind_memory_point_held_v1(pg_temp.did('note',55,0)),ai.solmind_memory_point_held_v1(pg_temp.did('note',94,1)),
  pg_temp.usable(pg_temp.did('note',55,0)),pg_temp.usable(pg_temp.did('note',94,1)),
  ai.solmind_memory_point_held_v1(pg_temp.did('note',93,0))),
  '[true,true,true,false,false,true]'::jsonb,
  'R5-5 inverted by R8-4b: the topic-wide stop is recorded and does not release the holds on the notes it covers (on the topic, and on a narrower topic under it); they are out of use; a hold on a note it does not cover stays too');
select ok(pg_temp.say(62,'Yes, remember my sister again.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',61,1),'yes',pg_temp.m(62))))),'A3: the Explorer answers yes');
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('effect',62,0)
    and record_kind='lifted' and target_record_id=pg_temp.did('stop',61,0)),
  pg_temp.usable(pg_temp.did('note',55,0)),pg_temp.usable(pg_temp.did('note',94,1)),
  ai.solmind_memory_point_held_v1(pg_temp.did('note',55,0)),ai.solmind_memory_point_held_v1(pg_temp.did('note',94,1))),
  '[true,false,false,true,true]'::jsonb,
  'R5-5 inverted by R8-4b: when the Explorer lifts that stop the held notes it covered stay out of use: their holds outlast the lift');

-- Review 615, finding 7: a question about a stop keeps the real place of that stop among the stops,
-- beyond the third place. A repeated "stop asking" takes no place among the three recorded.
select ok(pg_temp.say(96,'Stop asking me things like that.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(96))))),'A3: "stop asking me things like that"');
select ok(pg_temp.say(97,'Stop asking. Not the news, not the noise. And leave that garden thing.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(97)),pg_temp.not_now('The news',pg_temp.m(97)),pg_temp.not_now('The noise',pg_temp.m(97)),
  pg_temp.unclear(array[pg_temp.did('note',94,2)],'Something about the garden',pg_temp.m(97)),
  pg_temp.asked('clarify_non_use',stop_index=>3)))),
  'A3: a repeated "stop asking", two "not now", an unclear "don''t use that" in the fourth place, and the question about it');
select is((select jsonb_agg(jsonb_build_array(r.record_kind,r.label) order by r.stop_number)
  from ai.explorer_memory_conversation_record r where r.recorded_operation_id=pg_temp.o(97) and r.stop_number is not null),
  jsonb_build_array(jsonb_build_array('not_now','The news'),jsonb_build_array('not_now','The noise'),
    jsonb_build_array('non_use_pending','Something about the garden')),
  'fixture: the three stops after the repeated one are recorded');
select is((select jsonb_build_array(q.question_kind,q.target_record_id) from ai.explorer_memory_conversation_record q
  where q.recorded_operation_id=pg_temp.o(97) and q.record_kind='question'),
  jsonb_build_array('clarify_non_use',pg_temp.did('stop',97,3)),
  'R5-7: the question about the stop in the fourth place is saved about that stop');

-- Review 615, finding 1 (database side): a stop far down a long list is recorded when there is room.
create temp table mem98 as select pg_temp.memory(changes=>
  (select jsonb_agg(pg_temp.stop_questions(pg_temp.m(98))) from generate_series(1,32))
  ||jsonb_build_array(pg_temp.non_use('material',pg_temp.did('note',93,1),null,'The maps',pg_temp.m(98)))) as p;
select ok(pg_temp.say(98,'Stop asking, stop asking. And do not use the maps.',(select p from mem98)),
  'A3: 32 repeated "stop asking" and then a "don''t use that" naming a supplied note');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',98,32)
    and record_kind='non_use' and point_id=pg_temp.did('note',93,1))
  and not pg_temp.usable(pg_temp.did('note',93,1)) and pg_temp.records(98)=1,
  'R5-1: the thirty-third stop is recorded with the note it names; none is dropped for its place in the list');
create temp table mem99 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like limes.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(99))))),
  (select jsonb_agg(pg_temp.not_now('Thing '||g::text,pg_temp.m(99)) order by g) from generate_series(1,39) g)
  ||jsonb_build_array(pg_temp.non_use('material',pg_temp.did('note',94,0),null,'The skiing',pg_temp.m(99)))) as p;
select ok(pg_temp.say(99,'Not any of forty things.',(select p from mem99)),'A3: forty stops in one answer, the last naming a note');
select is(jsonb_build_array(
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(99) and stop_number is not null),
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(99)
    and record_kind='hold' and point_id=pg_temp.did('note',94,0)),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',99,0)),
  (select count(*) from jsonb_array_elements(pg_temp.apply(99,(select p from mem99))->'changes') c where c->>'outcome'='over_limit')),
  '[39,1,false,1]'::jsonb,
  'R5-1, R7-3: of forty stops the thirty-nine that name no note are recorded, the fortieth, which names a note, is over the limit and its note is held, and no note is written');

create temp table mem95 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like kiwis.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(95))))),
  (select jsonb_agg(pg_temp.not_now('Item '||g::text,pg_temp.m(95)) order by g) from generate_series(1,100) g)) as p;
create temp table t95 as select clock_timestamp() as t0,null::double precision as ms;
select ok(pg_temp.say(95,'Not any of a hundred things.',(select p from mem95)),
  'A3: a hundred stops in one answer, none naming a note, are accepted and the reply is saved');
update t95 set ms=extract(epoch from clock_timestamp()-t0)*1000;
select ok((select ms<2500 from t95),
  'R7-3: the Send with a hundred stops that name no note, all recorded, took '||(select round(ms)::text from t95)||' ms, prepare and settlement together (test limit 2500)');
select is(jsonb_build_array(
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(95) and record_kind='not_now'),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',95,0))),'[100,true]'::jsonb,
  'R7-3: all a hundred are recorded, and the note of that answer is written');

-- Review 615, finding 8 (database side): the label fitting with the Unicode line and paragraph separators.
select is(jsonb_build_array(ai.solmind_memory_label_fit_v1('The'||U&'\2028'||'pier'),ai.solmind_memory_label_fit_v1('The'||U&'\2029'||'pier'),
  ai.solmind_memory_label_fit_v1(U&'\2028'||'The pier'||U&'\2029'),
  ai.solmind_memory_label_fit_v1(repeat('x',50)||U&'\2029'||'tail'),ai.solmind_memory_label_fit_v1(repeat('x',90)||U&'\2028'||'tail')),
  jsonb_build_array('Unnamed','Unnamed','The pier',repeat('x',40),repeat('x',80)),
  'R5-8: a line or paragraph separator inside a label is a line break (the label is cut before it or replaced), and at either end it is trimmed');
-- LABEL_PARITY_BEGIN
create temp table label_parity as select $parity${
 "version": "memory-label-parity.v1",
 "cases": [
  {
   "name": "valid: ordinary",
   "input": "the hospital stay",
   "expected": "the hospital stay"
  },
  {
   "name": "valid: one character",
   "input": "x",
   "expected": "x"
  },
  {
   "name": "valid: exactly 80 characters",
   "input": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
   "expected": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"
  },
  {
   "name": "valid: other scripts",
   "input": "\u6bcd\u89aa\u306e\u5bb6 \ud55c\uad6d\uc5b4 \u0627\u0644\u0639\u0631\u0628\u064a\u0629",
   "expected": "\u6bcd\u89aa\u306e\u5bb6 \ud55c\uad6d\uc5b4 \u0627\u0644\u0639\u0631\u0628\u064a\u0629"
  },
  {
   "name": "valid: no-break space inside",
   "input": "her\u00a0sister",
   "expected": "her\u00a0sister"
  },
  {
   "name": "valid: 40 astral characters (80 units)",
   "input": "\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22",
   "expected": "\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22"
  },
  {
   "name": "valid: the fixed word itself",
   "input": "Unnamed",
   "expected": "Unnamed"
  },
  {
   "name": "trim: spaces",
   "input": "  padded  ",
   "expected": "padded"
  },
  {
   "name": "trim: tab and line feed",
   "input": "\tpadded\n",
   "expected": "padded"
  },
  {
   "name": "trim: CR LF at the end",
   "input": "padded\r\n",
   "expected": "padded"
  },
  {
   "name": "trim: lone CR at both ends",
   "input": "\rpadded\r",
   "expected": "padded"
  },
  {
   "name": "trim: no-break space",
   "input": "\u00a0padded\u00a0",
   "expected": "padded"
  },
  {
   "name": "trim: ideographic space U+3000",
   "input": "\u3000padded\u3000",
   "expected": "padded"
  },
  {
   "name": "trim: U+FEFF at both ends",
   "input": "\ufeffpadded\ufeff",
   "expected": "padded"
  },
  {
   "name": "trim: U+2028 at both ends",
   "input": "\u2028padded\u2028",
   "expected": "padded"
  },
  {
   "name": "trim: U+2029 at both ends",
   "input": "\u2029padded\u2029",
   "expected": "padded"
  },
  {
   "name": "trim: U+2000 to U+200A, U+1680, U+202F, U+205F",
   "input": "\u1680\u2000\u2001\u2002\u2003\u2004\u2005\u2006\u2007\u2008\u2009\u200a\u202f\u205fpadded\u205f\u202f",
   "expected": "padded"
  },
  {
   "name": "trim: vertical tab and form feed",
   "input": "\u000b\fpadded\f\u000b",
   "expected": "padded"
  },
  {
   "name": "trim then valid at exactly 80",
   "input": "  bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb  ",
   "expected": "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb"
  },
  {
   "name": "cut 80: 81 characters",
   "input": "ccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc",
   "expected": "cccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccccc"
  },
  {
   "name": "cut 80: 200 characters",
   "input": "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd",
   "expected": "dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"
  },
  {
   "name": "cut 80: padded and long",
   "input": "   eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee   ",
   "expected": "eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee"
  },
  {
   "name": "cut 80: a space at the 80th place",
   "input": "fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff tail that is cut away",
   "expected": "fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff"
  },
  {
   "name": "cut 80: spaces from the 70th to the 90th place",
   "input": "ggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggg                     tail",
   "expected": "ggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggggg"
  },
  {
   "name": "cut 80: LF after the 80th character",
   "input": "hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh\nsecond line",
   "expected": "hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh"
  },
  {
   "name": "cut 80: CR LF after the 80th character",
   "input": "hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh\r\nsecond line",
   "expected": "hhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhhh"
  },
  {
   "name": "cut 80: U+2028 after the 80th character",
   "input": "iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii\u2028second line",
   "expected": "iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii"
  },
  {
   "name": "cut 80: U+2029 after the 80th character",
   "input": "iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii\u2029second line",
   "expected": "iiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiiii"
  },
  {
   "name": "cut 80: LF exactly at the 81st place",
   "input": "jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj\nx",
   "expected": "jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj"
  },
  {
   "name": "cut 80: U+2028 exactly at the 80th place (trimmed away)",
   "input": "jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj\u2028x",
   "expected": "jjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjjj"
  },
  {
   "name": "cut 40: LF between the 40th and the 80th character",
   "input": "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk\nsecond line",
   "expected": "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk"
  },
  {
   "name": "cut 40: CR between the 40th and the 80th character",
   "input": "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk\rsecond line",
   "expected": "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk"
  },
  {
   "name": "cut 40: CR LF between the 40th and the 80th character",
   "input": "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk\r\nsecond line",
   "expected": "kkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkkk"
  },
  {
   "name": "cut 40: U+2028 between the 40th and the 80th character",
   "input": "llllllllllllllllllllllllllllllllllllllllllllllllll\u2028second line",
   "expected": "llllllllllllllllllllllllllllllllllllllll"
  },
  {
   "name": "cut 40: U+2029 between the 40th and the 80th character",
   "input": "llllllllllllllllllllllllllllllllllllllllllllllllll\u2029second line",
   "expected": "llllllllllllllllllllllllllllllllllllllll"
  },
  {
   "name": "cut 40: LF exactly at the 41st place",
   "input": "mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm\nx",
   "expected": "mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm"
  },
  {
   "name": "cut 40: LF exactly at the 40th place (trimmed away)",
   "input": "mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm\nx",
   "expected": "mmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmmm"
  },
  {
   "name": "cut 40: a space at the 40th place and a line break later",
   "input": "nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn and more\nsecond line",
   "expected": "nnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnnn"
  },
  {
   "name": "cut 40: 41 astral characters",
   "input": "\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22",
   "expected": "\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22"
  },
  {
   "name": "cut 40: 80 astral characters",
   "input": "\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22",
   "expected": "\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22"
  },
  {
   "name": "cut 40: 300 astral characters",
   "input": "\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22",
   "expected": "\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22"
  },
  {
   "name": "cut 40: 70 ASCII then 20 astral (the first 80 are 90 units)",
   "input": "oooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooooo\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22",
   "expected": "oooooooooooooooooooooooooooooooooooooooo"
  },
  {
   "name": "cut 40: 78 ASCII, one astral, then more (the first 80 characters are 81 units)",
   "input": "pppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppp\ud83d\ude22qqq",
   "expected": "pppppppppppppppppppppppppppppppppppppppp"
  },
  {
   "name": "cut 40: 79 ASCII then astral characters (the first 80 are 81 units)",
   "input": "ppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppppp\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22\ud83d\ude22",
   "expected": "pppppppppppppppppppppppppppppppppppppppp"
  },
  {
   "name": "cut 40: zero width space after the 40th character",
   "input": "rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr\u200btail",
   "expected": "rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr"
  },
  {
   "name": "cut 80: zero width space after the 80th character",
   "input": "rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr\u200btail",
   "expected": "rrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrrr"
  },
  {
   "name": "cut 80: control character after the 80th character",
   "input": "ssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssss\u0001",
   "expected": "ssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssssss"
  },
  {
   "name": "cut 40: control character between the 40th and 80th",
   "input": "ssssssssssssssssssssssssssssssssssssssssssssssssssssssssssss\u0001tail",
   "expected": "ssssssssssssssssssssssssssssssssssssssss"
  },
  {
   "name": "cut 40: tab between the 40th and 80th",
   "input": "tttttttttttttttttttttttttttttttttttttttttttttttttttttttttttt\ttail",
   "expected": "tttttttttttttttttttttttttttttttttttttttt"
  },
  {
   "name": "Unnamed: empty",
   "input": "",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: spaces only",
   "input": "   ",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: line feeds only",
   "input": "\n\n",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: U+2028 only",
   "input": "\u2028",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: U+2029 only",
   "input": "\u2029",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: LF inside the first 40",
   "input": "two\nlines",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: CR LF inside the first 40",
   "input": "two\r\nlines",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: lone CR inside the first 40",
   "input": "two\rlines",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: U+2028 inside the first 40",
   "input": "two\u2028lines",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: U+2029 inside the first 40",
   "input": "two\u2029lines",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: tab inside the first 40",
   "input": "two\twords",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: vertical tab inside",
   "input": "two\u000bwords",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: control U+0001 inside",
   "input": "a\u0001b",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: U+007F inside",
   "input": "a\u007fb",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: U+0085 inside",
   "input": "a\u0085b",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: zero width space U+200B inside",
   "input": "a\u200bb",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: zero width joiner U+200D inside",
   "input": "a\u200db",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: U+202E inside",
   "input": "a\u202eb",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: U+2060 inside",
   "input": "a\u2060b",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: U+2066 inside",
   "input": "a\u2066b",
   "expected": "Unnamed"
  },
  {
   "name": "Unnamed: U+FEFF inside",
   "input": "a\ufeffb",
   "expected": "Unnamed"
  },
  {
   "name": "probe: soft hyphen U+00AD inside (kept on this side)",
   "input": "co\u00adoperate",
   "expected": "co\u00adoperate"
  },
  {
   "name": "probe: left-to-right mark U+200E inside (kept on this side)",
   "input": "a\u200eb",
   "expected": "a\u200eb"
  },
  {
   "name": "probe: U+061C inside (kept on this side)",
   "input": "a\u061cb",
   "expected": "a\u061cb"
  },
  {
   "name": "probe: combining mark after a letter",
   "input": "cafe\u0301",
   "expected": "cafe\u0301"
  },
  {
   "name": "probe: U+180E at both ends (not white space on this side)",
   "input": "\u180epadded\u180e",
   "expected": "\u180epadded\u180e"
  },
  {
   "name": "probe: U+0085 at both ends (not trimmed, so Unnamed on this side)",
   "input": "\u0085padded\u0085",
   "expected": "Unnamed"
  },
  {
   "name": "probe: U+200B at both ends (not trimmed, so Unnamed on this side)",
   "input": "\u200bpadded\u200b",
   "expected": "Unnamed"
  }
 ]
}$parity$::jsonb as j;
-- LABEL_PARITY_END
select ok((select j->>'version'='memory-label-parity.v1' and jsonb_array_length(j->'cases')>=70 from label_parity),
  'R5-8: the list of label inputs shared with the TypeScript side is read (at least 70 cases)');
select is((select coalesce(jsonb_agg(jsonb_build_object('name',c->>'name',
      'database',ai.solmind_memory_label_fit_v1(c->>'input'),'typescript',c->>'expected') order by o)
    filter (where ai.solmind_memory_label_fit_v1(c->>'input') is distinct from c->>'expected'),'[]'::jsonb)
  from label_parity cross join lateral jsonb_array_elements(j->'cases') with ordinality x(c,o)),'[]'::jsonb,
  'R5-8: for every shared input the database fits the label exactly as the TypeScript side does');

select is(pg_temp.end_conversation(7005),'ok','fixture: conversation A3 ends');

-- Conversation A4 (Explorer one): round 6, the findings of review 629 that concern the database.
select pg_temp.use_conversation(1,6006);
select is(pg_temp.start_conversation(),'created','fixture: conversation A4 starts');
select ok(pg_temp.say(160,'Hello once more.'),'A4: a first Send');
select pg_temp.compass_fixture(706,1,'My brother',160);
select ok(pg_temp.say(161,'I have a brother. He is older. He sails.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They have a brother.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(161),'I have a brother')),pg_temp.gid(706)),
  pg_temp.note('Their brother is older.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(161),'He is older')),pg_temp.gid(706)),
  pg_temp.note('Their brother sails.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(161),'He sails')))))),
  'A4: three notes (the brother and the older brother, on a Compass topic; the sailing brother, on none)');
select ok(pg_temp.say(162,'I fish. My brother lives north.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They fish.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(162),'I fish'))),
  pg_temp.note('Fishing seems to matter to them.','virtual_guide_reading',false,jsonb_build_array(pg_temp.src(pg_temp.m(162),'I fish'))),
  pg_temp.note('Their brother lives north.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(162),'My brother lives north')))))),
  'A4: three more notes (the fishing; a reading resting on the same words; the brother in the north)');
select is(ai.solmind_memory_save_topic_v1(pg_temp.gid(1),pg_temp.gid(6006),pg_temp.gid(816),'My brother in the north','virtual_guide',pg_temp.r(162)),
  'saved','fixture: a narrower topic');
select is(ai.solmind_memory_link_topics_v1(pg_temp.gid(1),pg_temp.gid(6006),pg_temp.gid(826),pg_temp.did('topic',161,0),
  pg_temp.gid(816),'virtual_guide',pg_temp.r(162)),'linked','fixture: it is linked under the brother topic');
select is(ai.solmind_memory_attach_point_topic_v1(pg_temp.gid(1),pg_temp.gid(6006),pg_temp.gid(836),pg_temp.did('note',162,2),pg_temp.gid(816)),
  'attached','fixture: the brother-in-the-north note is attached to the narrower topic');
select is((select count(*)::integer from jsonb_array_elements(pg_temp.evidence()->'notes')),6,'fixture: all six notes are usable and supplied');
-- c4(label): the candidates the read gives under the pending stop with that label, as a list of note identities.
create function pg_temp.c4(stop_label text) returns jsonb language sql as $$
  select coalesce((select jsonb_agg(c->'id') from jsonb_array_elements(pg_temp.evidence()->'stops') s
    cross join lateral jsonb_array_elements(s->'candidates') c where s->>'label'=stop_label),'[]'::jsonb)
$$;

-- Review 629, finding 4 (first part) and finding 5. An unclear "don't use that" with two candidates; three
-- more stops in the same answer cannot be recorded, so the notes they name are held.
select ok(pg_temp.say(163,'Do not use that thing about my brother.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',161,0),pg_temp.did('note',161,2)],'Something about my brother',pg_temp.m(163)),
  pg_temp.non_use('material',pg_temp.did('note',161,0),null,'My brother',pg_temp.m(161)),
  pg_temp.non_use('material',pg_temp.did('note',161,1),null,'The older one',pg_temp.m(161)),
  pg_temp.non_use('material',pg_temp.did('note',162,2),null,'The north',pg_temp.m(161))))),
  'A4: an unclear "don''t use that" with two candidates, and three stops that cannot be recorded');
select ok(ai.solmind_memory_point_held_v1(pg_temp.did('note',161,0)) and ai.solmind_memory_point_held_v1(pg_temp.did('note',161,1))
  and ai.solmind_memory_point_held_v1(pg_temp.did('note',162,2))
  and pg_temp.c4('Something about my brother')=jsonb_build_array(pg_temp.did('note',161,2)),
  'fixture: three notes are held, and the held candidate is not given out (round 5)');
select ok(pg_temp.say(164,'Do not use anything about my brother.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.non_use('topic',null,pg_temp.gid(706),'Anything about my brother',pg_temp.m(164)),
  pg_temp.asked('remember_again',stop_index=>0)))),
  'A4: a later "don''t use that" about the whole Compass topic, with the question whether to remember it again');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',164,0) and scope='topic')
  and ai.solmind_memory_point_held_v1(pg_temp.did('note',161,0)) and ai.solmind_memory_point_held_v1(pg_temp.did('note',161,1))
  and ai.solmind_memory_point_held_v1(pg_temp.did('note',162,2)),
  'R8-4b: the topic-wide stop is recorded and the three holds stay (round 5 released them)');
select is(pg_temp.c4('Something about my brother'),jsonb_build_array(pg_temp.did('note',161,2)),
  'R6-4: a candidate that the topic-wide stop now covers is still not given out under the older pending stop');
create temp table ctx_d as select pg_temp.context_value(pg_temp.gid(99164),'Synthetic text') as c;
select is((select pg_temp.inspect(c,pg_temp.gid(99164)) from ctx_d),'clear',
  'R6-4: the context of the next message, without that candidate, passes the inspector');
select is((select pg_temp.inspect(jsonb_set(c,array['memoryContext','stops',p.i,'candidates'],
    jsonb_build_array(jsonb_build_object('id',pg_temp.did('note',161,0),'sourceRefs',jsonb_build_array('h'||(select (m->>'order') from
      jsonb_array_elements(c->'currentSessionMessages') m where m->>'messageId'=pg_temp.m(161)::text))))
    ||(c#>array['memoryContext','stops',p.i,'candidates'])),pg_temp.gid(99164))
  from ctx_d cross join lateral (select (s.o-1)::text as i from jsonb_array_elements(c->'memoryContext'->'stops')
    with ordinality s(v,o) where s.v->>'label'='Something about my brother') p),
  'unavailable','R6-4: a context that lists the covered note as a candidate is refused by the inspector');
-- Finding 5: the notes whose holds the topic-wide stop released stay out of use until that stop is lifted,
-- even when one is detached from the topic and the link to the narrower topic is retired meanwhile.
select is(ai.solmind_memory_detach_point_topic_v1(pg_temp.gid(1),pg_temp.gid(6006),pg_temp.did('attach',161,1)),'detached',
  'A4: the older-brother note is detached from the topic while the stop is in force');
select is(ai.solmind_memory_unlink_topics_v1(pg_temp.gid(1),pg_temp.gid(6006),pg_temp.gid(826)),'unlinked',
  'A4: the link to the narrower topic is retired while the stop is in force');
select is(jsonb_build_array(pg_temp.usable(pg_temp.did('note',161,1)),pg_temp.usable(pg_temp.did('note',162,2)),
  exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'notes') n where n->>'id' in
    (pg_temp.did('note',161,1)::text,pg_temp.did('note',162,2)::text))),
  '[false,false,false]'::jsonb,
  'R6-5: both notes stay out of use and are not supplied while the stop that released their holds is in force');
select is(ai.solmind_memory_detach_point_topic_v1(pg_temp.gid(1),pg_temp.gid(6006),pg_temp.did('attach',161,0)),'detached',
  'A4: the candidate note is detached from the topic too');
select is(pg_temp.c4('Something about my brother'),jsonb_build_array(pg_temp.did('note',161,2)),
  'R6-4, R6-5: detached from the topic, that candidate is still not given out while the stop that released its hold is in force');
select ok(pg_temp.say(165,'Yes, remember my brother again.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',164,1),'yes',pg_temp.m(165))))),'A4: the Explorer answers yes');
select ok(not exists(select 1 from ai.ai_context_snapshot sn
    join ai.explorer_conversation_operation o on o.snapshot_id=sn.ai_context_snapshot_id
  where o.operation_id=pg_temp.o(165) and (pg_temp.did('note',161,0)=any(sn.context_source_ids)
    or pg_temp.did('note',161,1)=any(sn.context_source_ids) or pg_temp.did('note',162,2)=any(sn.context_source_ids)))
  and exists(select 1 from ai.ai_context_snapshot sn
    join ai.explorer_conversation_operation o on o.snapshot_id=sn.ai_context_snapshot_id
  where o.operation_id=pg_temp.o(165) and pg_temp.did('note',161,2)=any(sn.context_source_ids)),
  'R6-4, R6-5: that Send, prepared while the stop was in force, was given none of the three notes; the other candidate was given');
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('effect',165,0)
    and record_kind='lifted' and target_record_id=pg_temp.did('stop',164,0)),
  pg_temp.usable(pg_temp.did('note',161,1)),pg_temp.usable(pg_temp.did('note',162,2)),pg_temp.usable(pg_temp.did('note',161,0))),
  '[true,false,false,false]'::jsonb,
  'R6-5 inverted by R8-4b: when the Explorer lifts that stop the two held notes stay out of use (their holds outlast the lift); the candidate of the pending stop is out of use too');
select is(pg_temp.c4('Something about my brother'),jsonb_build_array(pg_temp.did('note',161,2)),
  'R6-4 with R8-4b: after the lift the held candidate is still not given out: its hold stays');
-- A candidate resting on a passage of held material.
select ok(pg_temp.say(166,'Do not use that fishing thing.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',162,1)],'Something about fishing',pg_temp.m(166)),
  pg_temp.non_use('material',pg_temp.did('note',162,0),null,'The fishing',pg_temp.m(161))))),
  'A4: an unclear "don''t use that" whose candidate rests on the words of a note that is then held');
select ok(ai.solmind_memory_point_held_v1(pg_temp.did('note',162,0))
  and exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',166,0) and record_kind='non_use_pending'),
  'fixture: the pending stop is saved and the fishing note is held');
select is(pg_temp.c4('Something about fishing'),'[]'::jsonb,
  'R6-4: a candidate resting on a passage of held material is not given out');
-- A candidate named by another stop in force; and (review 629, finding 1, database side) that fresh stop
-- keeps the note out of use when the older pending stop is withdrawn.
select ok(pg_temp.say(167,'Do not use the sailing.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.non_use('material',pg_temp.did('note',161,2),null,'The sailing',pg_temp.m(167)),
  pg_temp.asked('clarify_non_use',stop_id=>pg_temp.did('stop',163,0))))),
  'A4: a fresh "don''t use that" naming a note supplied only as a candidate, and the clarifying question about the older stop');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',167,0)
    and record_kind='non_use' and point_id=pg_temp.did('note',161,2)),
  'R6-1: the fresh stop is recorded against that note');
select is(pg_temp.c4('Something about my brother'),'[]'::jsonb,
  'R6-4: a candidate that another stop in force names is not given out under the pending stop (the other candidate is still held)');
select ok(pg_temp.say(168,'No, forget that, I did not mean anything.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',167,1),'withdraw',pg_temp.m(168))))),'A4: the Explorer withdraws the older unclear stop');
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('effect',168,0)
    and record_kind='withdrawn' and target_record_id=pg_temp.did('stop',163,0)),
  pg_temp.usable(pg_temp.did('note',161,2)),pg_temp.usable(pg_temp.did('note',161,0))),
  '[true,false,false]'::jsonb,
  'R6-1: after the withdrawal the note the fresh stop names stays out of use; the other candidate stays out under its hold');
-- A candidate that only a topic-wide stop keeps out: it was never held, so nothing but its place under the
-- topic ties it to that stop.
select ok(pg_temp.say(189,'My brother plays cards.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Their brother plays cards.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(189))),pg_temp.gid(706))))),
  'A4: one more note on the brother topic, never held');
select ok(pg_temp.say(172,'Do not use that about the older one.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',189,0)],'Something about the older one',pg_temp.m(172))))),
  'A4: an unclear "don''t use that" whose candidate is on the brother topic');
select is(pg_temp.c4('Something about the older one'),jsonb_build_array(pg_temp.did('note',189,0)),
  'fixture: with nothing else in force, the candidate is given out');
select ok(pg_temp.say(173,'Do not use anything about my brother, I said.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.non_use('topic',null,pg_temp.gid(706),'My brother, all of it',pg_temp.m(173))))),
  'A4: a second "don''t use that" about the whole Compass topic');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',173,0) and scope='topic')
  and not ai.solmind_memory_point_held_v1(pg_temp.did('note',189,0)),
  'fixture: that stop is recorded; the note has no hold');
select is(pg_temp.c4('Something about the older one'),'[]'::jsonb,
  'R6-4: a candidate that a topic-wide stop covers only through its place under the topic is not given out');
-- Review 629, finding 3: a cancelled statement at the count right after a stop, outside every stop's own
-- block. A real statement time limit; it is made to strike there by a wrapper around the function that
-- count uses, which sleeps once. The wrapper exists only inside this rolled-back test transaction.
create temp table r6_inject(armed boolean not null);
insert into r6_inject values(false);
create temp sequence r6_calls;
create temp table r6_saved as
  select pg_get_functiondef('ai.solmind_memory_stop_recorded_v1(text)'::regprocedure) as definition;
create or replace function ai.solmind_memory_stop_recorded_v1(p_outcome text) returns boolean language plpgsql volatile set search_path='' as $$
begin
  if p_outcome='recorded' then
    if (select i.armed from pg_temp.r6_inject i) then
      if nextval('pg_temp.r6_calls')=1 then perform pg_sleep(4); end if;
    end if;
  end if;
  return coalesce(p_outcome in ('recorded','exact_replay'),false);
end $$;
create temp table mem170 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like quinces.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(170))))),
  jsonb_build_array(pg_temp.not_now('The harbour',pg_temp.m(170)),pg_temp.not_now('The quay',pg_temp.m(170)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(170,body_override=>'Not the harbour, not the quay. I like quinces.')),
  'fixture: a Send is prepared');
update r6_inject set armed=true;
set local statement_timeout='2s';
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(170,memory=>(select p from mem170))),
  'R6-3: a statement time limit that strikes right after the first stop, outside its block, does not lose the reply');
set local statement_timeout='900s';
update r6_inject set armed=false;
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',170,0)
    and record_kind='not_now' and label='The harbour'),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',170,1)),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',170,0)),
  pg_temp.records(170)),
  '[true,true,false,2]'::jsonb,
  'R6-3, R7-3: the "not now" recorded before the time limit, which names no note, is kept; the next stop is started the second time and recorded; no note is written');
-- The same after the only stop of an answer: the stop is kept, and nothing else is written from that answer.
create temp table mem171 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like medlars.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(171))))),
  jsonb_build_array(pg_temp.not_now('The pier head',pg_temp.m(171)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(171,body_override=>'Not the pier head. I like medlars.')),
  'fixture: a Send is prepared');
alter sequence r6_calls restart;
update r6_inject set armed=true;
set local statement_timeout='2s';
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(171,memory=>(select p from mem171))),
  'R6-3: the same after the only stop of an answer: the reply is saved');
set local statement_timeout='900s';
update r6_inject set armed=false;
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',171,0) and label='The pier head'),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',171,0))),
  '[true,false]'::jsonb,
  'R6-3: the stop is kept, and after the cancellation nothing else of that answer is written');
do $$ begin execute (select s.definition from pg_temp.r6_saved s); end $$;
select is(pg_get_functiondef('ai.solmind_memory_stop_recorded_v1(text)'::regprocedure),(select definition from r6_saved),
  'fixture: the function the test wrapped is back as the migration defines it');

select is(pg_temp.end_conversation(7006),'ok','fixture: conversation A4 ends');

-- Conversation A5 (Explorer one): round 7, the three points of review 645 that concern the database.
select pg_temp.use_conversation(1,6007);
select is(pg_temp.start_conversation(),'created','fixture: conversation A5 starts');
select ok(pg_temp.say(174,'Hello there.'),'A5: a first Send');
select pg_temp.compass_fixture(707,1,'My work',174);
select pg_temp.compass_fixture(708,2,'My garden',174);
select ok(pg_temp.say(175,'I have a desk job. I cycle. I like my boss.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They have a desk job.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(175),'I have a desk job')),pg_temp.gid(707)),
  pg_temp.note('They cycle.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(175),'I cycle'))),
  pg_temp.note('They like their boss.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(175),'I like my boss')),pg_temp.gid(707))))),
  'A5: three notes (the desk job and the boss, on the work topic; the cycling, on none)');

-- Review 645, finding 1, first path (round 7, point 3): a stop that names no note is recorded whatever its
-- place in the answer. Six stops; the fourth is a label alone, the fifth a Compass topic alone, the sixth a
-- "don't use that" about a whole topic.
create temp table mem176 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like tea cakes.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(176))))),
  jsonb_build_array(pg_temp.not_now('The first',pg_temp.m(176)),pg_temp.not_now('The second',pg_temp.m(176)),
    pg_temp.not_now('The third',pg_temp.m(176)),pg_temp.not_now('The fourth',pg_temp.m(176)),
    pg_temp.not_now(null,pg_temp.m(176),pg_temp.gid(708)),
    pg_temp.non_use('topic',null,pg_temp.gid(708),'Everything about the garden',pg_temp.m(176)))) as p;
select ok(pg_temp.say(176,'Not those four now, nor the garden. Do not use anything about the garden. I like tea cakes.',(select p from mem176)),
  'A5: six stops in one answer, none naming a note');
select is((select jsonb_agg(jsonb_build_array(r.record_kind,r.scope,r.label,r.compass_topic_id) order by r.stop_number)
  from ai.explorer_memory_conversation_record r where r.recorded_operation_id=pg_temp.o(176)),
  jsonb_build_array(jsonb_build_array('not_now',null,'The first',null),jsonb_build_array('not_now',null,'The second',null),
    jsonb_build_array('not_now',null,'The third',null),jsonb_build_array('not_now',null,'The fourth',null),
    jsonb_build_array('not_now',null,null,pg_temp.gid(708)),
    jsonb_build_array('non_use','topic','Everything about the garden',pg_temp.gid(708))),
  'R7-3: the fourth stop (a label alone), the fifth (a Compass topic alone) and the sixth (a whole topic) are recorded like the first three');
select ok(exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',176,0)),
  'R7-3: every stop of that answer is recorded, so its note is written');

-- Review 645, finding 3 (round 7, point 2): a confirmed stop that replaces an unclear request does not release
-- a hold placed after that request. The unclear request has two candidates; a fourth stop of the same answer
-- names one of them, the cycling note, is over the limit, and that note is held.
select ok(pg_temp.say(178,'Do not use that work thing. Not this, not that. And do not use the cycling.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',175,0),pg_temp.did('note',175,1)],'Something about work',pg_temp.m(178)),
  pg_temp.not_now('This',pg_temp.m(178)),pg_temp.not_now('That',pg_temp.m(178)),
  pg_temp.non_use('material',pg_temp.did('note',175,1),null,'The cycling',pg_temp.m(178))))),
  'A5: an unclear "don''t use that" with two candidates, two "not now", and a fourth stop naming one of the candidates');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',178,0) and record_kind='non_use_pending')
  and not exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',178,3))
  and ai.solmind_memory_point_held_v1(pg_temp.did('note',175,1))
  and (select jsonb_agg(c->'id') from jsonb_array_elements(pg_temp.evidence()->'stops') s
    cross join lateral jsonb_array_elements(s->'candidates') c where s->>'label'='Something about work')
    =jsonb_build_array(pg_temp.did('note',175,0)),
  'fixture: the unclear stop is saved; the fourth stop is not, and the cycling note is held and hidden from the candidates');
select ok(pg_temp.say(179,'What do you mean?',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('clarify_non_use',stop_id=>pg_temp.did('stop',178,0))))),'A5: the Virtual Guide asks which was meant');
select ok(pg_temp.say(180,'Everything about my work.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',179,0),'confirm',pg_temp.m(180),'topic','Everything about work',topic=>pg_temp.gid(707))))),
  'A5: the Explorer answers: the whole work topic');
select is((select jsonb_build_array(r.record_kind,r.scope,r.compass_topic_id,r.point_id,r.second_point_id,r.target_record_id)
  from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('effect',180,0)),
  jsonb_build_array('non_use','topic',pg_temp.gid(707),pg_temp.did('note',175,0),pg_temp.did('note',175,1),pg_temp.did('stop',178,0)),
  'fixture: the confirmed stop keeps the topic and both stored candidates, the hidden one included (round 3)');
select ok(ai.solmind_memory_point_held_v1(pg_temp.did('note',175,1)),
  'R7-2: the hold on the hidden, off-topic note is still in force: the confirmed stop counts from the unclear request it replaces');
select ok(pg_temp.say(181,'I see.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('remember_again',stop_id=>pg_temp.did('effect',180,0))))),'A5: the Virtual Guide asks whether to remember work again');
select ok(pg_temp.say(182,'Yes, you can use my work again.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',181,0),'yes',pg_temp.m(182))))),'A5: the Explorer answers yes');
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('effect',182,0)
    and record_kind='lifted' and target_record_id=pg_temp.did('effect',180,0)),
  pg_temp.usable(pg_temp.did('note',175,0)),pg_temp.usable(pg_temp.did('note',175,2)),
  pg_temp.usable(pg_temp.did('note',175,1)),ai.solmind_memory_point_held_v1(pg_temp.did('note',175,1)),
  exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'notes') n where n->>'id'=pg_temp.did('note',175,1)::text)),
  '[true,true,true,false,true,false]'::jsonb,
  'R7-2: after the lift the notes on the work topic are usable again; the hidden, off-topic note keeps its hold, stays out of use and is not supplied');
select ok(pg_temp.say(183,'Tell me something else.'),'A5: the next message is prepared and settled');
select ok(not exists(select 1 from ai.ai_context_snapshot sn
    join ai.explorer_conversation_operation o on o.snapshot_id=sn.ai_context_snapshot_id
  where o.operation_id=pg_temp.o(183) and pg_temp.did('note',175,1)=any(sn.context_source_ids))
  and exists(select 1 from ai.ai_context_snapshot sn
    join ai.explorer_conversation_operation o on o.snapshot_id=sn.ai_context_snapshot_id
  where o.operation_id=pg_temp.o(183) and pg_temp.did('note',175,0)=any(sn.context_source_ids)),
  'R7-2: the held note is not among what that message was given; the desk-job note is');

-- Review 645, finding 1, second path (round 7, point 3): a time limit that strikes inside a stop's own block.
-- The second time through, the stop that was being recorded is recorded and the ones after it are started.
-- The sleep that brings the limit down happens once only.
create temp sequence r7_squall_calls;
create function pg_temp.r7_squall() returns trigger language plpgsql as $$
begin
  if new.record_kind in ('outstanding','outstanding_recorded') then return new; end if;
  if new.label='The squall' then
    if nextval('pg_temp.r7_squall_calls')=1 then perform pg_sleep(4); end if;
  end if;
  return new;
end $$;
create trigger zz_test_squall before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r7_squall();
create temp table mem184 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like damsons.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(184))))),
  jsonb_build_array(pg_temp.not_now('The lull',pg_temp.m(184)),pg_temp.not_now('The squall',pg_temp.m(184)),
    pg_temp.not_now('The clearing',pg_temp.m(184)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(184,body_override=>'Not the lull, the squall or the clearing. I like damsons.')),
  'fixture: a Send is prepared');
set local statement_timeout='2s';
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(184,memory=>(select p from mem184))),
  'R7-3: a statement time limit that strikes inside the second stop does not lose the reply');
set local statement_timeout='900s';
drop trigger zz_test_squall on ai.explorer_memory_conversation_record;
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',184,0) and label='The lull'),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',184,1) and label='The squall'),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',184,2) and label='The clearing'),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',184,0)),
  pg_temp.records(184)),
  '[true,true,true,false,3]'::jsonb,
  'R7-3: the stop saved before the limit is saved again, the one being recorded when it struck is recorded, the one after it is started and recorded; no note is written');

-- Review 645, finding 2 (round 7, point 1): an ordinary error while a stop is saved again, the second time
-- through, fails the whole settlement. The time limit strikes at the count right after the first stop (the
-- round-6 wrapper); a trigger then makes the second saving of that stop fail with an ordinary error.
create temp sequence r7_mole_calls;
create function pg_temp.r7_mole() returns trigger language plpgsql as $$
begin
  if new.record_kind in ('outstanding','outstanding_recorded') then return new; end if;
  -- The second saving of the marked stop fails: a division by zero for the mole, a refusal in the memory
  -- rules' own words for the vole, another raised error for the shrew.
  if new.label in ('The mole','The vole','The shrew') then
    if nextval('pg_temp.r7_mole_calls')=2 then
      if new.label='The mole' then perform 1/(length(tg_table_name)-length(tg_table_name));
      elsif new.label='The vole' then raise exception 'solmind_explorer_memory_denied';
      else raise exception 'r7_test_other_error'; end if;
    end if;
  end if;
  return new;
end $$;
create trigger zz_test_mole before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r7_mole();
create temp table r7_saved as
  select pg_get_functiondef('ai.solmind_memory_stop_recorded_v1(text)'::regprocedure) as definition;
create or replace function ai.solmind_memory_stop_recorded_v1(p_outcome text) returns boolean language plpgsql volatile set search_path='' as $$
begin
  if p_outcome='recorded' then
    if (select i.armed from pg_temp.r6_inject i) then
      if nextval('pg_temp.r6_calls')=1 then perform pg_sleep(4); end if;
    end if;
  end if;
  return coalesce(p_outcome in ('recorded','exact_replay'),false);
end $$;
create temp table mem185 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like sloes.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(185))))),
  jsonb_build_array(pg_temp.not_now('The mole',pg_temp.m(185)),pg_temp.not_now('The pier end',pg_temp.m(185)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(185,body_override=>'Not the mole, not the pier end. I like sloes.')),
  'fixture: a Send is prepared');
alter sequence r6_calls restart;
update r6_inject set armed=true;
set local statement_timeout='2s';
select throws_ok($$select * from pg_temp.settle_private(185,memory=>(select p from mem185))$$,'22012',null,
  'R7-1: when a stop cannot be saved again the second time, the settlement fails: it does not report completion');
set local statement_timeout='900s';
update r6_inject set armed=false;
select ok(not exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(185))
  and (select status<>'completed' from ai.explorer_conversation_operation where operation_id=pg_temp.o(185))
  and pg_temp.records(185)=0
  and not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',185,0)),
  'R7-1: nothing of that settlement stays: no reply, the Send is not completed, no stop, no note');
drop trigger zz_test_mole on ai.explorer_memory_conversation_record;
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(185,memory=>(select p from mem185))),
  'R7-1: the same settlement tried again, with nothing in its way, completes');
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',185,0) and label='The mole'),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',185,1) and label='The pier end'),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',185,0))),
  '[true,true,true]'::jsonb,'R7-1: and then both stops and the note are saved');
-- The same when the second saving is refused in the memory rules' own words, and when it raises another error.
create trigger zz_test_mole before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r7_mole();
create temp table mem187 as select pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The vole',pg_temp.m(187)),pg_temp.not_now('The bank',pg_temp.m(187)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(187,body_override=>'Not the vole, not the bank.')),
  'fixture: a Send is prepared');
alter sequence r6_calls restart;
alter sequence r7_mole_calls restart;
update r6_inject set armed=true;
set local statement_timeout='2s';
select throws_ok($$select * from pg_temp.settle_private(187,memory=>(select p from mem187))$$,'P0001','solmind_explorer_memory_denied',
  'R7-1: a refusal while a stop is saved again fails the settlement too: it is not turned into an outcome');
set local statement_timeout='900s';
update r6_inject set armed=false;
drop trigger zz_test_mole on ai.explorer_memory_conversation_record;
select is(pg_temp.records(187),0,'R7-1: nothing of that settlement stayed');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(187,memory=>(select p from mem187))),
  'R7-1: the same settlement tried again completes');
select is(pg_temp.records(187),2,'R7-1: with both stops');
create trigger zz_test_mole before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r7_mole();
create temp table mem188 as select pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The shrew',pg_temp.m(188)),pg_temp.not_now('The hedge',pg_temp.m(188)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(188,body_override=>'Not the shrew, not the hedge.')),
  'fixture: a Send is prepared');
alter sequence r6_calls restart;
alter sequence r7_mole_calls restart;
update r6_inject set armed=true;
set local statement_timeout='2s';
select throws_ok($$select * from pg_temp.settle_private(188,memory=>(select p from mem188))$$,'P0001','r7_test_other_error',
  'R7-1: and so does any other raised error while a stop is saved again');
set local statement_timeout='900s';
update r6_inject set armed=false;
drop trigger zz_test_mole on ai.explorer_memory_conversation_record;
select is(pg_temp.records(188),0,'R7-1: nothing of that settlement stayed');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(188,memory=>(select p from mem188))),
  'R7-1: the same settlement tried again completes');
select is(pg_temp.records(188),2,'R7-1: with both stops');
do $$ begin execute (select s.definition from pg_temp.r7_saved s); end $$;
select is(pg_get_functiondef('ai.solmind_memory_stop_recorded_v1(text)'::regprocedure),(select definition from r7_saved),
  'fixture: the function the test wrapped is back as the migration defines it');

-- The three-second budget is unchanged (round 7 reports it, it does not change it): after a stop that took
-- more than three seconds, with no time limit, the next stop is not started, and a stop that names no note
-- then leaves nothing but an answer from which nothing else is written.
create function pg_temp.r7_slow() returns trigger language plpgsql as $$
begin
  if new.record_kind in ('outstanding','outstanding_recorded') then return new; end if;
  if new.label='The slow tide' then perform pg_sleep(3.3); end if;
  return new;
end $$;
create trigger zz_test_slow_stop before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r7_slow();
select ok(pg_temp.say(186,'Not the slow tide, nor what comes after. I like quince jam.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like quince jam.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(186))))),
  jsonb_build_array(pg_temp.not_now('The slow tide',pg_temp.m(186)),pg_temp.not_now('After the tide',pg_temp.m(186))))),
  'A5: a stop that takes more than three seconds, and one after it');
drop trigger zz_test_slow_stop on ai.explorer_memory_conversation_record;
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',186,0)),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',186,1)),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',186,0))),
  '[true,false,false]'::jsonb,
  'the three-second budget is unchanged: the stop past it is not started and is not recorded (since round 8 it is kept as an outstanding request), and no note is written from that answer');

select is(pg_temp.end_conversation(7007),'ok','fixture: conversation A5 ends');

-- Conversation A6 (Explorer one): round 8, Paul's cases A, B and D, and stop number 999.
select pg_temp.use_conversation(1,6008);
select is(pg_temp.start_conversation(),'created','fixture: conversation A6 starts');
select ok(pg_temp.say(300,'Good morning.'),'A6: a first Send');
select pg_temp.compass_fixture(709,1,'My health',300);
select pg_temp.compass_fixture(710,2,'My travels',300);
select pg_temp.compass_fixture(712,3,'My neighbours',300);
select ok(pg_temp.say(301,'I have asthma. I walk every day. I went to Lisbon.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They have asthma.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(301),'I have asthma')),pg_temp.gid(709)),
  pg_temp.note('They walk every day.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(301),'I walk every day')),pg_temp.gid(709)),
  pg_temp.note('They went to Lisbon.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(301),'I went to Lisbon')),pg_temp.gid(710))))),
  'A6: three notes (the asthma and the walks, on the health topic; Lisbon, on the travels topic)');
select ok(pg_temp.say(302,'I play chess. I read crime novels. I keep hens.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They play chess.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(302),'I play chess'))),
  pg_temp.note('They read crime novels.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(302),'I read crime novels'))),
  pg_temp.note('They keep hens.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(302),'I keep hens')))))),
  'A6: three more notes on no topic (the chess, the novels, the hens)');
-- fail_send(slot): a prepared Send whose settlement was refused ends as a failed reply (no reply is saved).
create function pg_temp.fail_send(slot_n integer) returns boolean language plpgsql as $$
begin
  return exists(select 1 from pg_temp.settle_private(slot_n,model=>null,minor_flag=>null,kind=>'none',
    status_name=>'failed',failure_reason=>'invalid_response') where not saved_reply);
exception when others then return false;
end $$;
-- out6(): the outstanding requests the read gives; kept6(slot): the outstanding rows a Send saved, in the
-- order of its answer (read through to_jsonb so that the statement also runs where the columns do not exist).
create function pg_temp.out6() returns jsonb language sql as $$ select pg_temp.evidence()->'outstanding' $$;
create function pg_temp.kept6(slot_n integer) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_array(to_jsonb(r)->>'requested_kind',r.scope,r.label,r.compass_topic_id)
    order by (to_jsonb(r)->>'request_index')::integer),'[]'::jsonb)
  from ai.explorer_memory_conversation_record r where r.recorded_operation_id=pg_temp.o(slot_n) and r.record_kind='outstanding'
$$;
create function pg_temp.entry6(kind text,scope text,topic uuid,label text) returns jsonb language sql immutable as $$
  select jsonb_build_object('kind',kind,'scope',scope,'topicId',topic,'label',label)
$$;
-- The test's ways of keeping a stop from being recorded; they touch only rows of kind not_now and non_use,
-- so an outstanding request with the same label can be saved.
create temp sequence r8_tunnel_calls;
create temp table r8_weather(bad boolean not null);
insert into r8_weather values(true);
create temp table r8_ask(blocked boolean not null);
insert into r8_ask values(true);
create function pg_temp.r8_stops() returns trigger language plpgsql as $$
begin
  -- While r8_ask says so, "stop asking" cannot be recorded: its outstanding request stays through a retry.
  if new.record_kind='stop_questions' then
    if (select a.blocked from pg_temp.r8_ask a) then raise exception 'solmind_explorer_memory_denied'; end if;
  end if;
  if new.record_kind in ('not_now','non_use') then
    if new.label='The slow river' then perform pg_sleep(3.3); end if;
    if new.label='The weather front' then
      if (select w.bad from pg_temp.r8_weather w) then perform 1/(length(tg_table_name)-length(tg_table_name)); end if;
    end if;
    if new.label like 'The locked%' then raise exception 'solmind_explorer_memory_denied'; end if;
    if new.label='The long tunnel' then
      if nextval('pg_temp.r8_tunnel_calls')=1 then perform pg_sleep(3.5); end if;
    end if;
  end if;
  return new;
end $$;
create trigger zz_test_r8_stops before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r8_stops();

-- Case A, the three-second budget. The first stop takes more than three seconds; the five after it name no
-- note and are not started: a label, a Compass topic, a whole topic, an unclear one with a label, "stop asking".
create temp table mem303 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like marmalade.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(303))))),
  jsonb_build_array(pg_temp.not_now('The slow river',pg_temp.m(303)),pg_temp.not_now('The bridge',pg_temp.m(303)),
    pg_temp.not_now(null,pg_temp.m(303),pg_temp.gid(710)),
    pg_temp.non_use('topic',null,pg_temp.gid(709),'Everything about my health',pg_temp.m(303)),
    pg_temp.unclear(array[]::uuid[],'Something I said',pg_temp.m(303)),
    pg_temp.stop_questions(pg_temp.m(303)))) as p;
select ok(pg_temp.say(303,'Not the river, not the bridge, not my travels. Nothing about my health. And stop asking. I like marmalade.',
  (select p from mem303)),'A6: six stops in one answer; the first takes more than three seconds');
select is(jsonb_build_array(
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(303) and stop_number is not null),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',303,0))),'[1,false]'::jsonb,
  'fixture: the first stop is recorded, the five after it are not, and no note is written from that answer');
select is(pg_temp.kept6(303),jsonb_build_array(
  jsonb_build_array('not_now',null,'The bridge',null),jsonb_build_array('not_now',null,null,pg_temp.gid(710)),
  jsonb_build_array('non_use','topic','Everything about my health',pg_temp.gid(709)),
  jsonb_build_array('non_use_pending',null,'Something I said',null),jsonb_build_array('stop_questions',null,null,null)),
  'R8-1: each of the five stops that name no note and were not started is saved with the reply as an outstanding request');
select is(pg_temp.out6(),jsonb_build_array(
  pg_temp.entry6('not_now',null,null,'The bridge'),pg_temp.entry6('not_now',null,pg_temp.gid(710),null),
  pg_temp.entry6('non_use','topic',pg_temp.gid(709),'Everything about my health'),
  pg_temp.entry6('non_use_pending',null,null,'Something I said'),pg_temp.entry6('stop_questions',null,null,null)),
  'R8-1: the read gives the outstanding requests as data: kind, scope, Compass topic and label, no number and no identity');
select is(jsonb_build_array(pg_temp.usable(pg_temp.did('note',301,0)),pg_temp.usable(pg_temp.did('note',301,1)),
  pg_temp.usable(pg_temp.did('note',301,2)),
  (select count(*) from jsonb_array_elements(pg_temp.evidence()->'notes') n where n->>'id' in
    (pg_temp.did('note',301,0)::text,pg_temp.did('note',301,1)::text))),
  '[false,false,true,0]'::jsonb,
  'R8-2: the outstanding whole-topic request is enforced: the notes on that Compass topic are out of use and not supplied; a "not now" about another topic restricts nothing');
create temp table ctx_o as select pg_temp.context_value(pg_temp.gid(99303),'Synthetic text') as c;
select is((select c->'memoryContext'->'outstanding' from ctx_o),pg_temp.out6(),
  'R8-1: the memory section of the next context carries the same outstanding requests');
select is((select pg_temp.inspect(c,pg_temp.gid(99303)) from ctx_o),'clear','R8-1: that context passes the inspector');
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,outstanding,0,label}','"The br"'),pg_temp.gid(99303)) from ctx_o),'clear',
  'R8-1: an outstanding label shortened to a beginning passes, as a stop label does');
select is((select jsonb_agg(pg_temp.inspect(v.x,pg_temp.gid(99303)) order by v.o) from ctx_o cross join lateral (values
    (1,jsonb_set(c,'{memoryContext,outstanding}',(c->'memoryContext'->'outstanding')-4)),
    (2,jsonb_set(c,'{memoryContext,outstanding}',(c->'memoryContext'->'outstanding')-0)),
    (3,jsonb_set(c,'{memoryContext,outstanding,0,label}','"Something else"')),
    (4,jsonb_set(c,'{memoryContext,outstanding,2,scope}','"material"')),
    (5,jsonb_set(c,'{memoryContext,outstanding}',(c->'memoryContext'->'outstanding')||(c->'memoryContext'->'outstanding'->0))),
    (6,c #- '{memoryContext,outstanding}')) v(o,x)),
  '["unavailable","unavailable","unavailable","unavailable","unavailable","unavailable"]'::jsonb,
  'R8-1: a context that leaves an outstanding request out, changes its words or a field, adds one, or leaves the list out is refused');
-- The next Send: the retry (three requests at most), and the question stop already in force.
select ok(pg_temp.say(304,'Tell me more.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('importance',point=>pg_temp.did('note',302,0))))),'A6: the next Send; the Virtual Guide asks an importance question');
select ok(not exists(select 1 from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(304) and record_kind='question')
  and not exists(select 1 from ai.explorer_memory_conversation_record where conversation_id=pg_temp.gid(6008) and record_kind='stop_questions')
  and pg_temp.out6() @> jsonb_build_array(pg_temp.entry6('stop_questions',null,null,null)),
  'R8-1: the "stop asking" that is still outstanding (its retry was refused) is in force: the importance question is not recorded');
select is(jsonb_build_array(
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(303) and stop_number is not null),
  pg_temp.out6()),jsonb_build_array(3,jsonb_build_array(
    pg_temp.entry6('non_use','topic',pg_temp.gid(709),'Everything about my health'),
    pg_temp.entry6('non_use_pending',null,null,'Something I said'),pg_temp.entry6('stop_questions',null,null,null))),
  'R8-1: while that Send was prepared three of the five outstanding requests were tried (the cap for one Send), starting at the fifth: "stop asking" was refused and stays, the first two were recorded, the other two were not tried');
update r8_ask set blocked=false;
select ok(pg_temp.say(305,'Go on.'),'A6: one more Send');
select is(jsonb_build_array(
  (select jsonb_agg(jsonb_build_array(r.record_kind,r.scope,r.label,r.compass_topic_id,r.source_message_id) order by r.record_id)
    from ai.explorer_memory_conversation_record r where r.recorded_operation_id=pg_temp.o(303) and r.stop_number is not null
      and r.record_id<>pg_temp.did('stop',303,0)),
  pg_temp.out6(),
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(303)
    and record_kind='outstanding_recorded')),
  jsonb_build_array((select jsonb_agg(x.e order by x.id) from (values
      (pg_temp.did('stop',303,1),jsonb_build_array('not_now',null,'The bridge',null,pg_temp.m(303))),
      (pg_temp.did('stop',303,2),jsonb_build_array('not_now',null,null,pg_temp.gid(710),pg_temp.m(303))),
      (pg_temp.did('stop',303,3),jsonb_build_array('non_use','topic','Everything about my health',pg_temp.gid(709),pg_temp.m(303))),
      (pg_temp.did('stop',303,4),jsonb_build_array('non_use_pending',null,'Something I said',null,pg_temp.m(303))),
      (pg_temp.did('stop',303,5),jsonb_build_array('stop_questions',null,null,null,pg_temp.m(303)))) x(id,e)),'[]'::jsonb,5),
  'R8-1: after the second Send all five are recorded, each once, under the identity and the Explorer message they would have had; none is outstanding');
select ok(not pg_temp.usable(pg_temp.did('note',301,0)) and not pg_temp.usable(pg_temp.did('note',301,1)),
  'R8-2: the health notes stay out of use under the whole-topic stop now recorded');
-- Case A, an error on the first attempt.
select ok(pg_temp.say(306,'Not the weather front. I like toast.',pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like toast.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(306))))),
  jsonb_build_array(pg_temp.not_now('The weather front',pg_temp.m(306))))),
  'A6: a "not now" whose first recording meets an error');
select is(jsonb_build_array(pg_temp.out6(),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',306,0)),
  exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',306,0))),
  jsonb_build_array(jsonb_build_array(pg_temp.entry6('not_now',null,null,'The weather front')),false,false),
  'R8-1: a stop that names no note and is undone by an error on its first attempt is kept as an outstanding request');
-- Case A, a refusal by the memory rules: it stays outstanding however often it is tried. Three such requests
-- and one that can be recorded: the cap is three for a Send, and each Send starts at a different place.
select ok(pg_temp.say(307,'Not the locked room, shed or gate. Not the open door.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The locked room',pg_temp.m(307)),pg_temp.not_now('The locked shed',pg_temp.m(307)),
  pg_temp.not_now('The locked gate',pg_temp.m(307)),pg_temp.not_now('The open door',pg_temp.m(307))))),
  'A6: three stops the memory rules refuse, and one they accept');
select is(jsonb_build_array(pg_temp.kept6(307),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',307,3) and label='The open door'),
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',306,0) and label='The weather front'
    and source_message_id=pg_temp.m(306))),
  jsonb_build_array(jsonb_build_array(jsonb_build_array('not_now',null,'The locked room',null),
    jsonb_build_array('not_now',null,'The locked shed',null),jsonb_build_array('not_now',null,'The locked gate',null)),true,false),
  'R8-1: a stop that names no note and is refused by the memory rules is kept as an outstanding request; the accepted one is recorded (the weather front, tried again while this Send was prepared, met its error again)');
update r8_weather set bad=false;
select ok(pg_temp.say(308,'And?'),'A6: a Send with nothing in the way of the weather front any more');
select ok(exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',306,0)
    and label='The weather front' and source_message_id=pg_temp.m(306)),
  'R8-1: an outstanding request is recorded when its retry succeeds');
select ok(pg_temp.say(309,'Not the slow river, nor the meadow. And stop asking.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The slow river',pg_temp.m(309)),pg_temp.not_now('The meadow',pg_temp.m(309)),
  pg_temp.stop_questions(pg_temp.m(309))))),
  'A6: one more request left outstanding by the three-second budget, behind the three refused ones, and a repeated "stop asking" that is not started either');
select is(pg_temp.kept6(309),jsonb_build_array(jsonb_build_array('not_now',null,'The meadow',null)),
  'R8-1: the repeated "stop asking" is not kept as an outstanding request: questions are stopped already');
select ok(pg_temp.say(310,'One.') and pg_temp.say(311,'Two.'),'A6: two more Sends');
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',309,1) and label='The meadow'),
  pg_temp.out6(),
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(307) and stop_number is not null)),
  jsonb_build_array(true,jsonb_build_array(pg_temp.entry6('not_now',null,null,'The locked room'),
    pg_temp.entry6('not_now',null,null,'The locked shed'),pg_temp.entry6('not_now',null,null,'The locked gate')),1),
  'R8-1: within two Sends the fourth request has had its turn and is recorded (each Send starts at a different place); the three refused ones are still outstanding');
-- Case A, the outstanding request itself cannot be saved: the settlement fails as a whole.
create function pg_temp.r8_block() returns trigger language plpgsql as $$
begin
  if new.record_kind='outstanding' then perform 1/(length(tg_table_name)-length(tg_table_name)); end if;
  return new;
end $$;
create trigger zz_test_r8_block before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r8_block();
create temp table mem312 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like crumpets.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(312))))),
  jsonb_build_array(pg_temp.not_now('The locked attic',pg_temp.m(312)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(312,body_override=>'Not the locked attic. I like crumpets.')),
  'fixture: a Send is prepared');
select throws_ok($$select * from pg_temp.settle_private(312,memory=>(select p from mem312))$$,'P0001',
  'solmind_explorer_memory_outstanding_unsaved',
  'R8-1: when the outstanding request cannot be saved the settlement fails with its own error: it does not report completion');
select ok(not exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(312))
  and (select status<>'completed' from ai.explorer_conversation_operation where operation_id=pg_temp.o(312))
  and pg_temp.records(312)=0,'R8-1: nothing of that settlement stays: no reply, the Send is not completed, no record');
drop trigger zz_test_r8_block on ai.explorer_memory_conversation_record;
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(312,memory=>(select p from mem312))),
  'R8-1: the same settlement tried again, once the request can be saved, completes');
select is(pg_temp.kept6(312),jsonb_build_array(jsonb_build_array('not_now',null,'The locked attic',null)),
  'R8-1: and the request is then outstanding');
-- The rules of the rows themselves, reached only by a direct call (the settlement and the retry never make these).
select throws_ok($$select ai.solmind_memory_record_stop_v1(pg_temp.gid(1),pg_temp.gid(6008),pg_temp.gid(4901),'not_now',null,
  'The bridge again',null,array[]::uuid[],pg_temp.m(303),pg_temp.o(303),null,pg_temp.did('outstanding',303,1))$$,'P0001',
  'solmind_explorer_memory_denied','R8-1: no second stop can be recorded for an outstanding request that is already closed');
select throws_ok($$insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
    target_record_id,source_message_id,recorded_operation_id)
  values(pg_temp.gid(4902),pg_temp.gid(1),pg_temp.gid(6008),'outstanding_recorded',pg_temp.did('outstanding',303,1),
    pg_temp.m(303),pg_temp.o(303))$$,'23505',null,'R8-1: an outstanding request cannot be closed a second time');
select throws_ok($$insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
    target_record_id,source_message_id,recorded_operation_id)
  values(pg_temp.gid(4903),pg_temp.gid(1),pg_temp.gid(6008),'outstanding_recorded',pg_temp.did('stop',306,0),
    pg_temp.m(312),pg_temp.o(312))$$,'P0001','solmind_explorer_memory_conflict',
  'R8-1: a closing row for an outstanding request cannot point at a row that is not an outstanding request');
select throws_ok($$insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
    requested_kind,request_index,source_message_id,recorded_operation_id)
  values(pg_temp.gid(4904),pg_temp.gid(1),pg_temp.gid(6008),'outstanding','not_now',7,pg_temp.m(312),pg_temp.o(312))$$,
  '23514',null,'R8-1: an outstanding request must be shaped like the stop it asks for (a "not now" with neither label nor Compass topic is refused)');
-- Case A, cut by a time limit past the three seconds: the second time through finds the budget spent.
create temp table mem313 as select pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The long tunnel',pg_temp.m(313)),pg_temp.not_now('The far end',pg_temp.m(313)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(313,body_override=>'Not the long tunnel, not the far end.')),
  'fixture: a Send is prepared');
set local statement_timeout='3200ms';
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(313,memory=>(select p from mem313))),
  'A6: a statement time limit that strikes after more than three seconds, inside the first stop, does not lose the reply');
set local statement_timeout='900s';
select is(jsonb_build_array(pg_temp.kept6(313),
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(313) and stop_number is not null)),
  jsonb_build_array(jsonb_build_array(jsonb_build_array('not_now',null,'The long tunnel',null),
    jsonb_build_array('not_now',null,'The far end',null)),0),
  'R8-1: the stop the time limit cut and the one after it, both past the budget the second time through, are kept as outstanding requests');
-- The retry's own budget: none is started once three seconds of the statement are spent.
create function pg_temp.late_retry() returns integer language plpgsql as $$
begin
  perform pg_sleep(3.1);
  return ai.solmind_memory_retry_outstanding_v1(pg_temp.gid(1),pg_temp.gid(6008));
end $$;
select is(jsonb_build_array(pg_temp.late_retry(),
  (select count(*) from ai.explorer_memory_conversation_record where conversation_id=pg_temp.gid(6008)
    and recorded_operation_id=pg_temp.o(313) and record_kind<>'outstanding')),'[0,0]'::jsonb,
  'R8-1: once three seconds of the statement are spent no retry is started: nothing is recorded');
select ok(ai.solmind_memory_retry_outstanding_v1(pg_temp.gid(1),pg_temp.gid(6008))>=1,
  'R8-1: the same retry at the start of a statement records what can be recorded');
-- Case B, a Compass topic with no lasting topic yet: nothing to keep out now; a note saved on it later is covered.
select ok(pg_temp.say(314,'Do not use anything about my neighbours.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.non_use('topic',null,pg_temp.gid(712),'The locked neighbours',pg_temp.m(314))))),
  'A6: a whole-topic "don''t use that" that the memory rules refuse, about a Compass topic with no lasting topic yet');
select ok(pg_temp.kept6(314)=jsonb_build_array(jsonb_build_array('non_use','topic','The locked neighbours',pg_temp.gid(712)))
  and not exists(select 1 from ai.explorer_memory_topic_compass where conversation_id=pg_temp.gid(6008) and compass_topic_id=pg_temp.gid(712)),
  'fixture: it is outstanding, and that Compass topic has no lasting topic');
select ok(pg_temp.say(315,'My neighbours are loud. They have a dog.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Their neighbours are loud.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(315),'My neighbours are loud')),pg_temp.gid(712)),
  pg_temp.note('The neighbours have a dog.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(315),'They have a dog')))))),
  'A6: a note on that Compass topic comes in a later answer, and a second note on no topic');
select ok(pg_temp.usable(pg_temp.did('note',315,1)),'fixture: the second note, on no topic, is usable');
select is(jsonb_build_array(
  ai.solmind_memory_save_topic_v1(pg_temp.gid(1),pg_temp.gid(6008),pg_temp.gid(818),'The neighbours'' dog','virtual_guide',pg_temp.r(315)),
  ai.solmind_memory_link_topics_v1(pg_temp.gid(1),pg_temp.gid(6008),pg_temp.gid(828),pg_temp.did('topic',315,0),
    pg_temp.gid(818),'virtual_guide',pg_temp.r(315)),
  ai.solmind_memory_attach_point_topic_v1(pg_temp.gid(1),pg_temp.gid(6008),pg_temp.gid(838),pg_temp.did('note',315,1),pg_temp.gid(818))),
  '["saved","linked","attached"]'::jsonb,'fixture: the second note is attached to a narrower topic linked under the neighbours topic');
select ok(not pg_temp.usable(pg_temp.did('note',315,1))
  and not exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'notes') n where n->>'id'=pg_temp.did('note',315,1)::text),
  'R8-2: a note on a narrower topic under the topic of an outstanding whole-topic request is out of use and not supplied too');
select ok(not exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'notes') n where n->>'id'=pg_temp.did('note',315,0)::text)
  and not coalesce((select pg_temp.usable(p.point_id) from ai.explorer_memory_point p where p.point_id=pg_temp.did('note',315,0)),false),
  'R8-2: a note that comes onto that Compass topic while the whole-topic request is outstanding is out of use and not supplied');

-- Case D (a): a candidate that was hidden when the Explorer confirmed the notes shown is held, not released.
select ok(pg_temp.say(316,'Do not use that about my hobbies.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',302,0),pg_temp.did('note',302,1)],'Something about my hobbies',pg_temp.m(316))))),
  'A6: an unclear "don''t use that" with two candidates (the chess, the novels)');
select ok(pg_temp.say(317,'Do not use the novels.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.non_use('material',pg_temp.did('note',302,1),null,'The novels',pg_temp.m(317)),
  pg_temp.asked('clarify_non_use',stop_id=>pg_temp.did('stop',316,0))))),
  'A6: a fresh stop names the novels note; the Virtual Guide asks which was meant by the unclear one');
select is((select jsonb_agg(c->'id') from jsonb_array_elements(pg_temp.evidence()->'stops') s
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'candidates')='array' then s->'candidates' else '[]'::jsonb end) c
  where s->>'label'='Something about my hobbies'),jsonb_build_array(pg_temp.did('note',302,0)),
  'fixture: the novels note is hidden from the candidates (another stop names it); the chess note is shown');
select ok(pg_temp.say(318,'Yes, that one.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',317,1),'confirm',pg_temp.m(318),'material',null,array[pg_temp.did('note',302,0)]),
  pg_temp.asked('remember_again',stop_id=>pg_temp.did('stop',317,0))))),
  'A6: the Explorer confirms the note shown; the Virtual Guide asks whether to remember the novels again');
select is(jsonb_build_array(
  (select jsonb_build_array(r.record_kind,r.point_id,r.second_point_id) from ai.explorer_memory_conversation_record r
    where r.record_id=pg_temp.did('effect',318,0)),
  ai.solmind_memory_point_held_v1(pg_temp.did('note',302,1)),
  (select count(*) from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(318)
    and record_kind='hold' and point_id=pg_temp.did('note',302,1))),
  jsonb_build_array(jsonb_build_array('non_use',pg_temp.did('note',302,0),null),true,1),
  'R8-4a: the confirmed stop names the note shown; the hidden candidate, which the confirmation did not name, is put under a hold');
select ok(pg_temp.say(319,'Yes, remember the novels again.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',318,1),'yes',pg_temp.m(319))))),'A6: the Explorer lifts the stop on the novels');
select is(jsonb_build_array(
  exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('effect',319,0) and record_kind='lifted'),
  pg_temp.usable(pg_temp.did('note',302,1)),
  exists(select 1 from jsonb_array_elements(pg_temp.evidence()->'notes') n where n->>'id'=pg_temp.did('note',302,1)::text)),
  '[true,false,false]'::jsonb,
  'R8-4a: when the other stop is lifted the hidden candidate does not return: its hold keeps it out of use');
-- The control: a candidate that was shown and left out of the list is released, as before.
select ok(pg_temp.say(320,'Do not use that other thing.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',302,2),pg_temp.did('note',301,2)],'Something else I said',pg_temp.m(320)),
  pg_temp.asked('clarify_non_use',stop_index=>0)))),'A6: another unclear "don''t use that" (the hens, Lisbon), both shown');
select ok(pg_temp.say(321,'The hens.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',320,1),'confirm',pg_temp.m(321),'material',null,array[pg_temp.did('note',302,2)])))),
  'A6: the Explorer confirms one of the two notes shown');
select is(jsonb_build_array(pg_temp.usable(pg_temp.did('note',302,2)),pg_temp.usable(pg_temp.did('note',301,2)),
  ai.solmind_memory_point_held_v1(pg_temp.did('note',301,2))),'[false,true,false]'::jsonb,
  'R8-4a: a candidate that was shown and left out of the list is released as before: usable, no hold');

-- Case E, stop number 999 (the ceiling of 166 open stops is tested in conversation A7). One rollback-only row
-- is written with the rows guard off to bring the numbering to 998.
alter table ai.explorer_memory_conversation_record disable trigger explorer_memory_conversation_record_guard;
insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,stop_number,
    label,source_message_id,recorded_operation_id)
  values(pg_temp.gid(4998),pg_temp.gid(1),pg_temp.gid(6008),'not_now',998,'Far ahead',pg_temp.m(300),pg_temp.o(300));
alter table ai.explorer_memory_conversation_record enable trigger explorer_memory_conversation_record_guard;
select ok(pg_temp.say(322,'Not the slow river now, nor the waiting one.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The slow river',pg_temp.m(322)),pg_temp.not_now('The waiting one',pg_temp.m(322))))),
  'A6: a stop when the numbering stands at 998, and one after it that the three-second budget leaves outstanding');
select is(jsonb_build_array(
  (select stop_number from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',322,0)),
  pg_temp.kept6(322)),jsonb_build_array(999,jsonb_build_array(jsonb_build_array('not_now',null,'The waiting one',null))),
  'R8-5: stop number 999 is given; the stop after it is an outstanding request (it needs no number yet)');
create temp table mem323 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like scones.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(323))))),
  jsonb_build_array(pg_temp.not_now('One number too many',pg_temp.m(323)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(323,body_override=>'Not that now. I like scones.')),
  'fixture: a Send is prepared');
select throws_ok($$select * from pg_temp.settle_private(323,memory=>(select p from mem323))$$,'P0001',
  'solmind_explorer_memory_stop_ceiling',
  'R8-5: a stop that would need number 1000 fails the settlement with its own error');
select ok(not exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(323))
  and (select status<>'completed' from ai.explorer_conversation_operation where operation_id=pg_temp.o(323))
  and pg_temp.records(323)=0 and not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',323,0)),
  'R8-5: nothing of that settlement stays: no reply, the Send is not completed, no stop, no outstanding request, no note');
select ok(pg_temp.fail_send(323),'fixture: that Send ends as a failed reply');
select ok(pg_temp.say(324,'Hello?'),'A6: a later Send with no stop is saved as usual');
select ok(pg_temp.out6() @> jsonb_build_array(pg_temp.entry6('not_now',null,null,'The waiting one'))
  and not exists(select 1 from ai.explorer_memory_conversation_record
    where conversation_id=pg_temp.gid(6008) and stop_number>999),
  'R8-5: an outstanding request whose retry would need number 1000 stays outstanding; preparing is not failed by it');
drop trigger zz_test_r8_stops on ai.explorer_memory_conversation_record;
select is(pg_temp.end_conversation(7008),'ok','fixture: conversation A6 ends');

-- Conversation A7 (Explorer one): round 8, Paul's case E, the ceiling of 166 open stops.
select pg_temp.use_conversation(1,6009);
select is(pg_temp.start_conversation(),'created','fixture: conversation A7 starts');
select ok(pg_temp.say(330,'I knit. I sew.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They knit.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(330),'I knit'))),
  pg_temp.note('They sew.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(330),'I sew')))))),'A7: two notes');
-- open7(): the open stops of the conversation as the read lists them, outstanding requests included.
create function pg_temp.open7() returns integer language sql as $$
  select jsonb_array_length(pg_temp.evidence()->'stops')
    +coalesce(jsonb_array_length(pg_temp.evidence()->'outstanding'),0)
$$;
create function pg_temp.top7() returns integer language sql as $$
  select max(stop_number) from ai.explorer_memory_conversation_record where conversation_id=pg_temp.gid(6009)
$$;
select ok(pg_temp.say(331,'Stop asking. Not that knitting thing. Not eighty other things.',pg_temp.memory(changes=>
  jsonb_build_array(pg_temp.stop_questions(pg_temp.m(331)),
    pg_temp.unclear(array[pg_temp.did('note',330,0)],'Something about crafts',pg_temp.m(331)))
  ||(select jsonb_agg(pg_temp.not_now('First lot '||g::text,pg_temp.m(331)) order by g) from generate_series(1,80) g))),
  'A7: "stop asking", an unclear "don''t use that" and eighty "not now" in one answer');
select ok(pg_temp.say(332,'Not eighty-three more.',pg_temp.memory(changes=>
  (select jsonb_agg(pg_temp.not_now('Second lot '||g::text,pg_temp.m(332)) order by g) from generate_series(1,83) g))),
  'A7: eighty-three more "not now"');
select is(jsonb_build_array(pg_temp.open7(),pg_temp.top7()),'[165,165]'::jsonb,'fixture: 165 stops are open, numbered to 165');
select ok(pg_temp.say(333,'Not the last place now.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The last place',pg_temp.m(333))))),'A7: one more stop');
select is(jsonb_build_array(pg_temp.open7(),pg_temp.top7()),'[166,166]'::jsonb,'R8-5: the 166th open stop is recorded');
create temp table mem334 as select pg_temp.memory(
  jsonb_build_array(pg_temp.note('They like fudge.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(334))))),
  jsonb_build_array(pg_temp.not_now('One too many',pg_temp.m(334)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(334,body_override=>'Not one more now. I like fudge.')),
  'fixture: a Send is prepared');
select throws_ok($$select * from pg_temp.settle_private(334,memory=>(select p from mem334))$$,'P0001',
  'solmind_explorer_memory_stop_ceiling',
  'R8-5: a stop that would leave 167 open stops fails the settlement with its own error');
select ok(not exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(334))
  and (select status<>'completed' from ai.explorer_conversation_operation where operation_id=pg_temp.o(334))
  and pg_temp.records(334)=0 and not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',334,0))
  and pg_temp.open7()=166,
  'R8-5: nothing of that settlement stays: no reply, the Send is not completed, no stop, no outstanding request, no note');
select throws_ok($$select * from pg_temp.settle_private(334,memory=>(select p from mem334))$$,'P0001',
  'solmind_explorer_memory_stop_ceiling','R8-5: tried again with no room made, the same settlement fails again');
select ok(pg_temp.fail_send(334),'fixture: that Send ends as a failed reply');
-- At 166 open stops: a repeated "stop asking" takes no number; a confirmation takes a number and no open place.
select ok(pg_temp.say(335,'Stop asking, I said.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(335)),pg_temp.asked('clarify_non_use',stop_id=>pg_temp.did('stop',331,1))))),
  'A7: at 166 open stops, a repeated "stop asking", and the clarifying question about the unclear stop');
select is(jsonb_build_array(pg_temp.open7(),pg_temp.top7(),pg_temp.records(335)),'[166,166,1]'::jsonb,
  'R8-5: the repeated "stop asking" is saved with its answer and takes no number and no open place (the one record is the question)');
select ok(pg_temp.say(336,'Yes, the knitting.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',335,1),'confirm',pg_temp.m(336),'material',null,array[pg_temp.did('note',330,0)]),
  pg_temp.asked('remember_again',stop_id=>pg_temp.did('stop',333,0))))),
  'A7: at 166 open stops, the Explorer confirms the unclear stop; the Virtual Guide asks about the last place');
select is(jsonb_build_array(pg_temp.open7(),pg_temp.top7(),
  (select stop_number from ai.explorer_memory_conversation_record where record_id=pg_temp.did('effect',336,0))),
  '[166,167,167]'::jsonb,'R8-5: the confirmed stop takes a new number, 167, and no new open place');
-- A lift frees an open place and never a number.
select ok(pg_temp.say(337,'Yes, remember the last place again.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',336,1),'yes',pg_temp.m(337))))),'A7: the Explorer lifts one stop');
select is(jsonb_build_array(pg_temp.open7(),pg_temp.top7()),'[165,167]'::jsonb,'fixture: 165 stops are open; the numbering stands at 167');
select ok(pg_temp.say(338,'Not the freed place now.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The freed place',pg_temp.m(338))))),'A7: a one-stop answer after the lift');
select is(jsonb_build_array(pg_temp.open7(),
  (select stop_number from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',338,0))),
  '[166,168]'::jsonb,'R8-5: after a lift at 166 open stops a one-stop answer is saved, with a new number: the lifted number 166 is not reused');
-- Outstanding requests count towards the 166.
create function pg_temp.r8_stops7() returns trigger language plpgsql as $$
begin
  if new.record_kind='not_now' and new.label like 'The locked%' then raise exception 'solmind_explorer_memory_denied'; end if;
  if new.record_kind='not_now' and new.label='The slow lock' then perform pg_sleep(3.3); end if;
  return new;
end $$;
create trigger zz_test_r8_stops7 before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r8_stops7();
create temp table mem339 as select pg_temp.memory(changes=>jsonb_build_array(pg_temp.not_now('The locked vault',pg_temp.m(339)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(339,body_override=>'Not the locked vault.')),
  'fixture: a Send is prepared');
select throws_ok($$select * from pg_temp.settle_private(339,memory=>(select p from mem339))$$,'P0001',
  'solmind_explorer_memory_stop_ceiling',
  'R8-5: at 166 open stops a further stop fails the settlement with the ceiling''s error, also one the memory rules would refuse (the ceiling is asked first)');
select ok(pg_temp.fail_send(339),'fixture: that Send ends as a failed reply');
select ok(pg_temp.say(340,'Then let it be.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.asked('remember_again',stop_id=>pg_temp.did('stop',338,0))))),'A7: the Virtual Guide asks about the freed place');
select ok(pg_temp.say(341,'Yes, remember it again.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',340,0),'yes',pg_temp.m(341))))),'A7: the Explorer lifts it: 165 open stops');
-- The outstanding request itself meets the ceiling: the first stop takes the 166th place and more than three
-- seconds; the second is not started, and keeping it as an outstanding request would make a 167th open stop.
create temp table mem344 as select pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The slow lock',pg_temp.m(344)),pg_temp.not_now('The far lock',pg_temp.m(344)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(344,body_override=>'Not the slow lock, not the far lock.')),
  'fixture: a Send is prepared');
select throws_ok($$select * from pg_temp.settle_private(344,memory=>(select p from mem344))$$,'P0001',
  'solmind_explorer_memory_stop_ceiling',
  'R8-5: at 165 open stops, a stop that takes the last place and a stop not started in time: the outstanding request would be the 167th open stop, it is not kept, and the settlement fails with the ceiling''s error');
select ok(pg_temp.fail_send(344) and pg_temp.open7()=165,'fixture: that Send ends as a failed reply; 165 stops are open');
select ok(pg_temp.say(342,'Not the locked vault.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The locked vault',pg_temp.m(342))))),'A7: a stop the memory rules refuse, with one place free');
select is(jsonb_build_array(pg_temp.open7(),jsonb_array_length(pg_temp.evidence()->'stops'),pg_temp.top7()),'[166,165,168]'::jsonb,
  'R8-5: the outstanding request takes the 166th open place and no number');
create temp table mem343 as select pg_temp.memory(changes=>jsonb_build_array(pg_temp.not_now('Over again',pg_temp.m(343)))) as p;
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(343,body_override=>'Not that either.')),
  'fixture: a Send is prepared');
select throws_ok($$select * from pg_temp.settle_private(343,memory=>(select p from mem343))$$,'P0001',
  'solmind_explorer_memory_stop_ceiling',
  'R8-5: with 165 recorded open stops and one outstanding request, a further stop fails the settlement: outstanding requests count');
select ok(pg_temp.fail_send(343),'fixture: that Send ends as a failed reply');
drop trigger zz_test_r8_stops7 on ai.explorer_memory_conversation_record;
select is(pg_temp.end_conversation(7009),'ok','fixture: conversation A7 ends');

-- Conversation A8 (Explorer one): round 8, the measurement Paul's case B asks for. 147 notes, every one
-- attached to a lasting topic (through its Compass topic), 16 recorded stops; then, with the code of
-- round 8, 150 outstanding whole-topic requests about another Compass topic whose lasting topic covers none of
-- those notes, so that every note stays in use and pays the whole of the new check: 166 open stops with the
-- full fixture. The read and the prepare step are timed before and after.
select pg_temp.use_conversation(1,6010);
select is(pg_temp.start_conversation(),'created','fixture: conversation A8 starts');
create temp table timing_8(what text,ms numeric);
create function pg_temp.a8_prepare(i integer) returns boolean language plpgsql as $$
declare good boolean;
begin
  perform pg_temp.make_intent(400+i,'Message '||i||' of another long conversation.');
  select outcome='ok' and dispatch_permitted into good
    from pg_temp.prepare_private(400+i,body_override=>'Message '||i||' of another long conversation.');
  if good is not true then raise exception 'fixture: prepare % of conversation A8',i; end if;
  return true;
end $$;
create function pg_temp.a8_settle(i integer) returns boolean language plpgsql as $$
declare good boolean; body text:='Message '||i||' of another long conversation.';
begin
  if i=1 then
    select outcome='ok' and saved_reply into good from pg_temp.settle_private(400+i);
    perform pg_temp.compass_fixture(713,1,'The long topic',401);
    perform pg_temp.compass_fixture(714,2,'The other topic',401);
  else
    select outcome='ok' and saved_reply into good from pg_temp.settle_private(400+i,memory=>pg_temp.memory(
      jsonb_build_array(
        pg_temp.note('Note one of message '||i||'.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(400+i),'Message')),pg_temp.gid(713)),
        pg_temp.note('Note two of message '||i||'.','virtual_guide_reading',false,jsonb_build_array(pg_temp.src(pg_temp.m(400+i),'of another')),pg_temp.gid(713)),
        pg_temp.note('Note three of message '||i||'.','explorer_words',true,jsonb_build_array(pg_temp.src(pg_temp.m(400+i),'long conversation')),pg_temp.gid(713))),
      case when i<=17 then jsonb_build_array(pg_temp.not_now('Stop '||i||' of the long conversation',pg_temp.m(400+i)))
        else '[]'::jsonb end));
  end if;
  if good is not true then raise exception 'fixture: settle % of conversation A8',i; end if;
  return true;
end $$;
select pg_temp.a8_prepare(1);
select pg_temp.a8_settle(1);
select pg_temp.a8_prepare(2);
select pg_temp.a8_settle(2);
select pg_temp.a8_prepare(3);
select pg_temp.a8_settle(3);
select pg_temp.a8_prepare(4);
select pg_temp.a8_settle(4);
select pg_temp.a8_prepare(5);
select pg_temp.a8_settle(5);
select pg_temp.a8_prepare(6);
select pg_temp.a8_settle(6);
select pg_temp.a8_prepare(7);
select pg_temp.a8_settle(7);
select pg_temp.a8_prepare(8);
select pg_temp.a8_settle(8);
select pg_temp.a8_prepare(9);
select pg_temp.a8_settle(9);
select pg_temp.a8_prepare(10);
select pg_temp.a8_settle(10);
select pg_temp.a8_prepare(11);
select pg_temp.a8_settle(11);
select pg_temp.a8_prepare(12);
select pg_temp.a8_settle(12);
select pg_temp.a8_prepare(13);
select pg_temp.a8_settle(13);
select pg_temp.a8_prepare(14);
select pg_temp.a8_settle(14);
select pg_temp.a8_prepare(15);
select pg_temp.a8_settle(15);
select pg_temp.a8_prepare(16);
select pg_temp.a8_settle(16);
select pg_temp.a8_prepare(17);
select pg_temp.a8_settle(17);
select pg_temp.a8_prepare(18);
select pg_temp.a8_settle(18);
select pg_temp.a8_prepare(19);
select pg_temp.a8_settle(19);
select pg_temp.a8_prepare(20);
select pg_temp.a8_settle(20);
select pg_temp.a8_prepare(21);
select pg_temp.a8_settle(21);
select pg_temp.a8_prepare(22);
select pg_temp.a8_settle(22);
select pg_temp.a8_prepare(23);
select pg_temp.a8_settle(23);
select pg_temp.a8_prepare(24);
select pg_temp.a8_settle(24);
select pg_temp.a8_prepare(25);
select pg_temp.a8_settle(25);
select pg_temp.a8_prepare(26);
select pg_temp.a8_settle(26);
select pg_temp.a8_prepare(27);
select pg_temp.a8_settle(27);
select pg_temp.a8_prepare(28);
select pg_temp.a8_settle(28);
select pg_temp.a8_prepare(29);
select pg_temp.a8_settle(29);
select pg_temp.a8_prepare(30);
select pg_temp.a8_settle(30);
select pg_temp.a8_prepare(31);
select pg_temp.a8_settle(31);
select pg_temp.a8_prepare(32);
select pg_temp.a8_settle(32);
select pg_temp.a8_prepare(33);
select pg_temp.a8_settle(33);
select pg_temp.a8_prepare(34);
select pg_temp.a8_settle(34);
select pg_temp.a8_prepare(35);
select pg_temp.a8_settle(35);
select pg_temp.a8_prepare(36);
select pg_temp.a8_settle(36);
select pg_temp.a8_prepare(37);
select pg_temp.a8_settle(37);
select pg_temp.a8_prepare(38);
select pg_temp.a8_settle(38);
select pg_temp.a8_prepare(39);
select pg_temp.a8_settle(39);
select pg_temp.a8_prepare(40);
select pg_temp.a8_settle(40);
select pg_temp.a8_prepare(41);
select pg_temp.a8_settle(41);
select pg_temp.a8_prepare(42);
select pg_temp.a8_settle(42);
select pg_temp.a8_prepare(43);
select pg_temp.a8_settle(43);
select pg_temp.a8_prepare(44);
select pg_temp.a8_settle(44);
select pg_temp.a8_prepare(45);
select pg_temp.a8_settle(45);
select pg_temp.a8_prepare(46);
select pg_temp.a8_settle(46);
select pg_temp.a8_prepare(47);
select pg_temp.a8_settle(47);
select pg_temp.a8_prepare(48);
select pg_temp.a8_settle(48);
select pg_temp.a8_prepare(49);
select pg_temp.a8_settle(49);
select pg_temp.a8_prepare(50);
select pg_temp.a8_settle(50);
select is(jsonb_build_array(
  (select count(*) from jsonb_array_elements(pg_temp.evidence()->'notes')),
  (select count(*) from jsonb_array_elements(pg_temp.evidence()->'stops')),
  (select count(*) from ai.explorer_memory_point_topic a join ai.explorer_memory_point p on p.point_id=a.point_id
    where p.created_conversation_id=pg_temp.gid(6010) and a.retired_at is null)),
  '[147,16,147]'::jsonb,
  'fixture: conversation A8 holds 147 usable notes, each attached to the lasting topic of its Compass topic, and 16 open stops');
-- read8(tag): the read, timed. time8(tag, slot): a prepare step made ready ahead (the inspection, the retries
-- and the rest), timed. Each is a statement of its own, as in the application: the retries watch the time
-- spent in the current statement.
create function pg_temp.read8(tag text) returns void language plpgsql as $$
declare started timestamptz:=clock_timestamp();
begin
  perform 1 from public.solmind_read_explorer_conversation_v3(pg_temp.ac(),pg_temp.ap(),pg_temp.cv());
  insert into timing_8 values(tag||'_read',extract(epoch from clock_timestamp()-started)*1000);
end $$;
create function pg_temp.time8(tag text,slot_n integer) returns text language plpgsql as $$
declare started timestamptz:=clock_timestamp(); result text;
begin
  select outcome into result from pg_temp.prepare_private(slot_n,body_override=>'One more for the clock.');
  insert into timing_8 values(tag||'_prepare',extract(epoch from clock_timestamp()-started)*1000);
  if result='ok' then
    if not exists(select 1 from pg_temp.settle_private(slot_n) where outcome='ok' and saved_reply)
      then raise exception 'fixture: the timed Send did not settle'; end if;
  elsif result is distinct from 'unavailable' then raise exception 'fixture: the timed prepare step answered %',result;
  end if;
  return result;
end $$;
select pg_temp.read8('before');
select pg_temp.make_intent(460,'One more for the clock.');
select ok(pg_temp.time8('before',460) in ('ok','unavailable'),'fixture: the read and the prepare step are timed with no outstanding request');
select ok((select ms<2500 from timing_8 where what='before_read'),
  'R8-2: the read with 147 notes on a topic and 16 stops, no outstanding request, took '
  ||(select round(ms)::text from timing_8 where what='before_read')||' ms (test limit 2500)');
select ok((select ms<2500 from timing_8 where what='before_prepare'),
  'R8-2: the prepare step at that size, no outstanding request, took '
  ||(select round(ms)::text from timing_8 where what='before_prepare')||' ms (test limit 2500)');
select is(ai.solmind_memory_save_topic_v1(pg_temp.gid(1),pg_temp.gid(6010),pg_temp.gid(817),'The other topic','virtual_guide',pg_temp.r(401)),
  'saved','fixture: a lasting topic for the other Compass topic');
select is(ai.solmind_memory_bind_compass_topic_v1(pg_temp.gid(1),pg_temp.gid(6010),pg_temp.gid(714),pg_temp.gid(817)),
  'bound','fixture: it is bound to that Compass topic; it covers none of the notes');
select is((select count(*)::integer from generate_series(1,150) g
  where ai.solmind_memory_record_outstanding_v1(pg_temp.gid(1),pg_temp.gid(6010),pg_temp.gid(30000+g),'non_use','topic',
    'Restriction '||g,pg_temp.gid(714),pg_temp.m(401),pg_temp.o(401),1000+g)='saved'),150,
  'fixture: 150 outstanding whole-topic requests about the other Compass topic are saved');
select is(jsonb_build_array(
  (select count(*) from jsonb_array_elements(pg_temp.evidence()->'notes')),
  jsonb_array_length(pg_temp.evidence()->'outstanding')),'[147,150]'::jsonb,
  'fixture: every note is still in use (the restricted topic covers none of them), with 150 outstanding whole-topic requests');
select pg_temp.read8('after');
select pg_temp.make_intent(461,'One more for the clock.');
select ok(pg_temp.time8('after',461) in ('ok','unavailable'),'fixture: the read and the prepare step are timed again');
select ok((select ms<2500 from timing_8 where what='after_read'),
  'R8-2: the read with 147 notes on a topic, 16 stops and 150 outstanding whole-topic requests took '
  ||(select round(ms)::text from timing_8 where what='after_read')||' ms (test limit 2500)');
select ok((select ms<2500 from timing_8 where what='after_prepare'),
  'R8-2: the prepare step at that size, its three retries included, took '
  ||(select round(ms)::text from timing_8 where what='after_prepare')||' ms (test limit 2500)');
select is((select count(*)::integer from ai.explorer_memory_conversation_record
  where conversation_id=pg_temp.gid(6010) and record_kind='outstanding_recorded'),3,
  'R8-1: that prepare step recorded three of the outstanding requests (the cap for one Send)');
select is(pg_temp.end_conversation(7010),'ok','fixture: conversation A8 ends');

-- Conversation A9 (Explorer one): round 9, point 2. A repeated "stop asking" while the first is still outstanding
-- changes nothing: no record, no number, no open place, none of the three places of an answer.
-- Every case has a conversation of its own, with a first request of its own held outstanding, so that each
-- fails on the round-8 code through its own repeat (review 672): A9 the three places and the retry; A9a, A9b
-- and A9c the repeat at 164, 165 and 166 open stops; A10 at stop number 999; A11 the guard.
select pg_temp.use_conversation(1,6011);
select is(pg_temp.start_conversation(),'created','fixture: conversation A9 starts');
select ok(pg_temp.say(470,'I paint. I row. I bake.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They paint.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(470),'I paint'))),
  pg_temp.note('They row.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(470),'I row'))),
  pg_temp.note('They bake.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(470),'I bake')))))),'A9: three notes');
-- open9(): the open stops as the read lists them, outstanding requests included. top9(): the highest stop number.
-- asks9(): how many "stop asking" stops are recorded, and how many requests for one are outstanding.
create function pg_temp.open9() returns integer language sql as $$
  select jsonb_array_length(pg_temp.evidence()->'stops')
    +coalesce(jsonb_array_length(pg_temp.evidence()->'outstanding'),0)
$$;
create function pg_temp.top9() returns integer language sql as $$
  select coalesce(max(stop_number),0) from ai.explorer_memory_conversation_record where conversation_id=pg_temp.cv()
$$;
create function pg_temp.asks9() returns jsonb language sql as $$
  select jsonb_build_array(
    (select count(*) from ai.explorer_memory_conversation_record where conversation_id=pg_temp.cv() and record_kind='stop_questions'),
    (select count(*) from jsonb_array_elements(coalesce(pg_temp.evidence()->'outstanding','[]'::jsonb)) e where e->>'kind'='stop_questions'))
$$;
-- say9(...): one Send, as say(...); when anything of it raises, nothing of that Send stays and the answer is false.
create function pg_temp.say9(slot_n integer,explorer_words text,memory jsonb default null) returns boolean language plpgsql as $$
begin
  return pg_temp.say(slot_n,explorer_words,memory);
exception when others then
  raise warning 'r9 fixture: Send % raised %',slot_n,sqlerrm;
  return false;
end $$;
-- The first request is held outstanding: this test's trigger refuses the "stop asking" that rests on the first
-- request's message, at its first attempt and at every retry, and never a repeat (which rests on a later message).
create temp table r9_first(msg uuid not null);
insert into r9_first values(pg_temp.m(471));
create function pg_temp.r9_refuse_first() returns trigger language plpgsql as $$
begin
  if new.record_kind='stop_questions' then
    if exists(select 1 from pg_temp.r9_first f where f.msg=new.source_message_id)
      then raise exception 'solmind_explorer_memory_denied'; end if;
  end if;
  return new;
end $$;
create trigger zz_test_r9_first before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r9_refuse_first();
select ok(pg_temp.say(471,'Stop asking me things like that.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(471))))),'A9: the first "stop asking", which the memory rules refuse');
select is(jsonb_build_array(pg_temp.open9(),pg_temp.top9(),pg_temp.asks9()),'[1,0,[0,1]]'::jsonb,
  'fixture: the first "stop asking" is kept as an outstanding request: one open stop, no number, none recorded');
-- The repeat and three stops that name notes, in one answer.
select ok(pg_temp.say9(472,'Stop asking. And do not use the painting, the rowing or the baking.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(472)),
  pg_temp.non_use('material',pg_temp.did('note',470,0),null,'The painting',pg_temp.m(472)),
  pg_temp.non_use('material',pg_temp.did('note',470,1),null,'The rowing',pg_temp.m(472)),
  pg_temp.non_use('material',pg_temp.did('note',470,2),null,'The baking',pg_temp.m(472))))),
  'A9: with the first outstanding, an answer of the repeat and three stops that name notes');
select is(jsonb_build_array(
  (select jsonb_agg(jsonb_build_array(r.record_kind,r.label) order by r.stop_number)
    from ai.explorer_memory_conversation_record r where r.recorded_operation_id=pg_temp.o(472)),
  pg_temp.asks9(),pg_temp.open9(),pg_temp.top9()),
  jsonb_build_array(jsonb_build_array(jsonb_build_array('non_use','The painting'),jsonb_build_array('non_use','The rowing'),
    jsonb_build_array('non_use','The baking')),'[0,1]'::jsonb,4,3),
  'R9-2: with the first outstanding, the repeat takes none of the three places: all three stops that name notes are recorded (none over the limit, no hold), and the repeat leaves no record, takes no number and no open place');
-- The trigger goes: the first request is recorded by its own retry, under its own identity.
drop trigger zz_test_r9_first on ai.explorer_memory_conversation_record;
select ok(pg_temp.say9(480,'Go on.'),'A9: a Send with nothing in the way of the first request any more');
select is(jsonb_build_array(
  (select jsonb_agg(jsonb_build_array(r.record_id,r.source_message_id,r.recorded_operation_id,r.stop_number))
    from ai.explorer_memory_conversation_record r where r.conversation_id=pg_temp.cv() and r.record_kind='stop_questions'),
  pg_temp.asks9(),pg_temp.open9(),pg_temp.top9()),
  jsonb_build_array(jsonb_build_array(jsonb_build_array(pg_temp.did('stop',471,0),pg_temp.m(471),pg_temp.o(471),4)),
    '[1,0]'::jsonb,4,4),
  'R9-2: after the trigger is removed the next Send records the first request under its own identity, message and Send: one "stop asking", one number (4), no new place (4 open), none outstanding');
select is(pg_temp.end_conversation(7011),'ok','fixture: conversation A9 ends');

-- Conversation A9a (Explorer one): at 164 open stops, the repeat and two new stops.
select pg_temp.use_conversation(1,6040);
select is(pg_temp.start_conversation(),'created','fixture: conversation A9a starts');
select ok(pg_temp.say(1300,'Good morning.'),'A9a: a first Send');
update r9_first set msg=pg_temp.m(1301);
create trigger zz_test_r9_first before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r9_refuse_first();
select ok(pg_temp.say(1301,'Stop asking me things like that.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(1301))))),'A9a: the first "stop asking", refused and kept as an outstanding request');
select ok(pg_temp.say(1302,'Not eighty things now.',pg_temp.memory(changes=>
  (select jsonb_agg(pg_temp.not_now('First lot '||g::text,pg_temp.m(1302)) order by g) from generate_series(1,80) g)))
  and pg_temp.say(1303,'Not eighty-three more.',pg_temp.memory(changes=>
  (select jsonb_agg(pg_temp.not_now('Second lot '||g::text,pg_temp.m(1303)) order by g) from generate_series(1,83) g))),
  'A9a: a hundred and sixty-three "not now" in two answers');
select is(jsonb_build_array(pg_temp.open9(),pg_temp.top9(),pg_temp.asks9()),'[164,163,[0,1]]'::jsonb,
  'fixture: 164 stops are open (the outstanding first request among them), numbered to 163; no "stop asking" is recorded');
select ok(pg_temp.say9(1304,'Stop asking. Not this, and not that.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(1304)),pg_temp.not_now('This one',pg_temp.m(1304)),pg_temp.not_now('That one',pg_temp.m(1304))))),
  'R9-2: at 164 open stops an answer of the repeat and two new stops is saved');
select is(jsonb_build_array(pg_temp.open9(),pg_temp.top9(),pg_temp.asks9()),'[166,165,[0,1]]'::jsonb,
  'R9-2: both new stops are recorded (166 open, numbered to 165); the repeat took no place and no number');
drop trigger zz_test_r9_first on ai.explorer_memory_conversation_record;
select is(pg_temp.end_conversation(7040),'ok','fixture: conversation A9a ends');

-- Conversation A9b (Explorer one): at 165 open stops, the repeat and one "not now".
select pg_temp.use_conversation(1,6041);
select is(pg_temp.start_conversation(),'created','fixture: conversation A9b starts');
select ok(pg_temp.say(1310,'Good morning.'),'A9b: a first Send');
update r9_first set msg=pg_temp.m(1311);
create trigger zz_test_r9_first before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r9_refuse_first();
select ok(pg_temp.say(1311,'Stop asking me things like that.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(1311))))),'A9b: the first "stop asking", refused and kept as an outstanding request');
select ok(pg_temp.say(1312,'Not eighty things now.',pg_temp.memory(changes=>
  (select jsonb_agg(pg_temp.not_now('First lot '||g::text,pg_temp.m(1312)) order by g) from generate_series(1,80) g)))
  and pg_temp.say(1313,'Not eighty-four more.',pg_temp.memory(changes=>
  (select jsonb_agg(pg_temp.not_now('Second lot '||g::text,pg_temp.m(1313)) order by g) from generate_series(1,84) g))),
  'A9b: a hundred and sixty-four "not now" in two answers');
select is(jsonb_build_array(pg_temp.open9(),pg_temp.top9(),pg_temp.asks9()),'[165,164,[0,1]]'::jsonb,
  'fixture: 165 stops are open (the outstanding first request among them), numbered to 164; no "stop asking" is recorded');
select ok(pg_temp.say9(1314,'Stop asking. Not the last one now.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(1314)),pg_temp.not_now('The last one',pg_temp.m(1314))))),
  'R9-2: at 165 open stops an answer of the repeat and one "not now" is saved');
select is(jsonb_build_array(pg_temp.open9(),
  (select stop_number from ai.explorer_memory_conversation_record where record_id=pg_temp.did('stop',1314,1)),
  pg_temp.top9(),pg_temp.asks9()),'[166,165,165,[0,1]]'::jsonb,
  'R9-2: the "not now" takes the 166th place and number 165; the repeat takes no number');
drop trigger zz_test_r9_first on ai.explorer_memory_conversation_record;
select is(pg_temp.end_conversation(7041),'ok','fixture: conversation A9b ends');

-- Conversation A9c (Explorer one): at 166 open stops, the repeat alone.
select pg_temp.use_conversation(1,6042);
select is(pg_temp.start_conversation(),'created','fixture: conversation A9c starts');
select ok(pg_temp.say(1320,'Good morning.'),'A9c: a first Send');
update r9_first set msg=pg_temp.m(1321);
create trigger zz_test_r9_first before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r9_refuse_first();
select ok(pg_temp.say(1321,'Stop asking me things like that.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(1321))))),'A9c: the first "stop asking", refused and kept as an outstanding request');
select ok(pg_temp.say(1322,'Not eighty things now.',pg_temp.memory(changes=>
  (select jsonb_agg(pg_temp.not_now('First lot '||g::text,pg_temp.m(1322)) order by g) from generate_series(1,80) g)))
  and pg_temp.say(1323,'Not eighty-five more.',pg_temp.memory(changes=>
  (select jsonb_agg(pg_temp.not_now('Second lot '||g::text,pg_temp.m(1323)) order by g) from generate_series(1,85) g))),
  'A9c: a hundred and sixty-five "not now" in two answers');
select is(jsonb_build_array(pg_temp.open9(),pg_temp.top9(),pg_temp.asks9()),'[166,165,[0,1]]'::jsonb,
  'fixture: 166 stops are open (the outstanding first request among them), numbered to 165; no "stop asking" is recorded');
select ok(pg_temp.say9(1324,'Stop asking, I said.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(1324))))),'R9-2: at 166 open stops an answer of the repeat alone is saved');
select is(jsonb_build_array(pg_temp.open9(),pg_temp.top9(),pg_temp.asks9(),pg_temp.records(1324)),'[166,165,[0,1],0]'::jsonb,
  'R9-2: it leaves no record, no number and no place: still 166 open, numbered to 165');
drop trigger zz_test_r9_first on ai.explorer_memory_conversation_record;
select is(pg_temp.end_conversation(7042),'ok','fixture: conversation A9c ends');

-- Conversation A10 (Explorer one): round 9, point 2, at stop number 999.
select pg_temp.use_conversation(1,6012);
select is(pg_temp.start_conversation(),'created','fixture: conversation A10 starts');
select ok(pg_temp.say(490,'Good evening.'),'A10: a first Send');
update r9_first set msg=pg_temp.m(491);
create trigger zz_test_r9_first before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r9_refuse_first();
select ok(pg_temp.say(491,'Stop asking me things like that.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(491))))),'A10: the first "stop asking", refused and kept as an outstanding request');
-- One rollback-only row is written with the rows guard off to bring the numbering to 998.
alter table ai.explorer_memory_conversation_record disable trigger explorer_memory_conversation_record_guard;
insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
    stop_number,label,source_message_id,recorded_operation_id)
  values(pg_temp.gid(4999),pg_temp.gid(1),pg_temp.gid(6012),'not_now',998,'Far ahead',pg_temp.m(490),pg_temp.o(490));
alter table ai.explorer_memory_conversation_record enable trigger explorer_memory_conversation_record_guard;
select ok(pg_temp.say(492,'Not the harbour now.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.not_now('The harbour',pg_temp.m(492))))),'A10: a stop when the numbering stands at 998');
select is(jsonb_build_array(pg_temp.top9(),pg_temp.asks9()),'[999,[0,1]]'::jsonb,
  'fixture: stop number 999 is given; the first "stop asking" is still outstanding');
select ok(pg_temp.say9(493,'Stop asking, please.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(493))))),'R9-2: at stop number 999 an answer of the repeat is saved (it needs no number)');
select is(jsonb_build_array(pg_temp.top9(),pg_temp.asks9(),pg_temp.records(493)),'[999,[0,1],0]'::jsonb,
  'R9-2: the repeat leaves no record; the numbering stays at 999 and the first request stays outstanding');
drop trigger zz_test_r9_first on ai.explorer_memory_conversation_record;
select is(pg_temp.end_conversation(7012),'ok','fixture: conversation A10 ends');

-- Conversation A11 (Explorer one): round 9, point 2, the guard. With no repeat at all, the outstanding request's
-- own retry still records it (this passes on the round-8 code too).
select pg_temp.use_conversation(1,6013);
select is(pg_temp.start_conversation(),'created','fixture: conversation A11 starts');
select ok(pg_temp.say(496,'Good night.'),'A11: a first Send');
update r9_first set msg=pg_temp.m(497);
create trigger zz_test_r9_first before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r9_refuse_first();
select ok(pg_temp.say(497,'Stop asking me things like that.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.stop_questions(pg_temp.m(497))))),'A11: a "stop asking", refused and kept as an outstanding request');
drop trigger zz_test_r9_first on ai.explorer_memory_conversation_record;
select ok(pg_temp.say(498,'Go on.'),'A11: the next Send');
select is(jsonb_build_array(
  (select jsonb_agg(jsonb_build_array(r.record_id,r.source_message_id,r.stop_number))
    from ai.explorer_memory_conversation_record r where r.conversation_id=pg_temp.cv() and r.record_kind='stop_questions'),
  pg_temp.asks9()),
  jsonb_build_array(jsonb_build_array(jsonb_build_array(pg_temp.did('stop',497,0),pg_temp.m(497),1)),'[1,0]'::jsonb),
  'R9-2 guard: the outstanding request''s own retry records it, under its own identity (it is not closed with no stop recorded)');
select is(pg_temp.end_conversation(7013),'ok','fixture: conversation A11 ends');
-- Round 9, point 4: the read and the prepare step with outstanding whole-topic requests on many Compass topics.
-- A conversation has at most 24 Compass topics (the table's own limit), so "150 different Compass topics" exist
-- only across conversations. Two readings are measured:
--   (a) conversation A12 (Explorer one): 24 Compass topics, each bound to a lasting topic holding notes
--       (147 notes spread over them), two narrower topics holding notes, 16 stops, and 150
--       outstanding whole-topic requests spread over the 24 topics; measured with none, with 75 on twelve of the
--       topics (the notes on the other twelve stay in use and pay the whole check), and with all 150;
--   (b) conversation A13 (Explorer one here; Explorer two, who has no other request, in the measurement file
--       of its own): the same notes and stops; 126
--       requests wait in six other conversations of that Explorer (all ended: an Explorer has one active
--       conversation at a time) on 126 other Compass
--       topics, each of those bound to its own lasting topic holding a note; measured with those alone (every
--       note of A13 stays in use and is asked against 126 different topics) and with 24 more in A13 itself,
--       one on each of its topics: 150 different Compass topics in all.
create temp table timing_9(what text,ms numeric);
-- p_prepare, p_settle: Send i of a long conversation whose Sends use the slots base+1 to base+50 and whose 24
-- Compass topics have the identities tb+1 to tb+24. Send 1 has no memory part; each later Send saves three
-- notes on one of the 24 topics, in turn; Sends 2 to 17 record one stop each.
create function pg_temp.p_prepare(base integer,i integer) returns boolean language plpgsql as $$
declare good boolean;
begin
  perform pg_temp.make_intent(base+i,'Message '||i||' of a conversation with many topics.');
  select outcome='ok' and dispatch_permitted into good
    from pg_temp.prepare_private(base+i,body_override=>'Message '||i||' of a conversation with many topics.');
  if good is not true then raise exception 'fixture: prepare % (base %)',i,base; end if;
  return true;
end $$;
create function pg_temp.p_settle(base integer,tb integer,i integer) returns boolean language plpgsql as $$
declare good boolean; t uuid:=pg_temp.gid(tb+((i-2)%24)+1);
begin
  if i=1 then
    select outcome='ok' and saved_reply into good from pg_temp.settle_private(base+i);
    for k in 1..24 loop perform pg_temp.compass_fixture(tb+k,k,'Long topic '||k,base+1); end loop;
  else
    select outcome='ok' and saved_reply into good from pg_temp.settle_private(base+i,memory=>pg_temp.memory(
      jsonb_build_array(
        pg_temp.note('Note one of message '||i||'.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(base+i),'Message')),t),
        pg_temp.note('Note two of message '||i||'.','virtual_guide_reading',false,jsonb_build_array(pg_temp.src(pg_temp.m(base+i),'of a conversation')),t),
        pg_temp.note('Note three of message '||i||'.','explorer_words',true,jsonb_build_array(pg_temp.src(pg_temp.m(base+i),'with many topics')),t)),
      case when i<=17 then jsonb_build_array(pg_temp.not_now('Stop '||i||' of the long conversation',pg_temp.m(base+i)))
        else '[]'::jsonb end));
  end if;
  if good is not true then raise exception 'fixture: settle % (base %)',i,base; end if;
  return true;
end $$;
-- read9(tag): the read, timed. time9(tag, slot): a prepare step made ready ahead, timed. Each is a statement of
-- its own, as in the application.
create function pg_temp.read9(tag text) returns void language plpgsql as $$
declare started timestamptz:=clock_timestamp();
begin
  perform 1 from public.solmind_read_explorer_conversation_v3(pg_temp.ac(),pg_temp.ap(),pg_temp.cv());
  insert into timing_9 values(tag||'_read',extract(epoch from clock_timestamp()-started)*1000);
end $$;
create function pg_temp.time9(tag text,slot_n integer) returns text language plpgsql as $$
declare started timestamptz:=clock_timestamp(); result text;
begin
  select outcome into result from pg_temp.prepare_private(slot_n,body_override=>'One more for the clock.');
  insert into timing_9 values(tag||'_prepare',extract(epoch from clock_timestamp()-started)*1000);
  if result='ok' then
    if not exists(select 1 from pg_temp.settle_private(slot_n) where outcome='ok' and saved_reply)
      then raise exception 'fixture: the timed Send did not settle'; end if;
  elsif result is distinct from 'unavailable' then raise exception 'fixture: the timed prepare step answered %',result;
  end if;
  return result;
end $$;
create function pg_temp.ms9(tag text) returns numeric language sql as $$ select round(ms) from timing_9 where what=tag $$;
create function pg_temp.in_use9() returns integer language sql as $$
  select jsonb_array_length(pg_temp.evidence()->'notes')
$$;

-- R9_PERF_B_BEGIN
-- Reading (b). Six other conversations, each with 21 Compass topics and a whole-topic request
-- outstanding on every one of them (126 in all). Each is ended before the next starts.
select pg_temp.use_conversation(1,6031);
select pg_temp.start_conversation();
select pg_temp.say(610,'Hello again.');
do $$ begin for k in 1..21 loop perform pg_temp.compass_fixture(2030+k,k,'Other topic 1 '||k,610); end loop; end $$;
select pg_temp.say(611,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 1 1 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(611),'Three')),pg_temp.gid(2031)),
  pg_temp.note('Other note 1 1 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(611),'more')),pg_temp.gid(2032)),
  pg_temp.note('Other note 1 1 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(611),'things')),pg_temp.gid(2033)))));
select pg_temp.say(612,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 1 2 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(612),'Three')),pg_temp.gid(2034)),
  pg_temp.note('Other note 1 2 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(612),'more')),pg_temp.gid(2035)),
  pg_temp.note('Other note 1 2 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(612),'things')),pg_temp.gid(2036)))));
select pg_temp.say(613,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 1 3 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(613),'Three')),pg_temp.gid(2037)),
  pg_temp.note('Other note 1 3 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(613),'more')),pg_temp.gid(2038)),
  pg_temp.note('Other note 1 3 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(613),'things')),pg_temp.gid(2039)))));
select pg_temp.say(614,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 1 4 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(614),'Three')),pg_temp.gid(2040)),
  pg_temp.note('Other note 1 4 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(614),'more')),pg_temp.gid(2041)),
  pg_temp.note('Other note 1 4 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(614),'things')),pg_temp.gid(2042)))));
select pg_temp.say(615,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 1 5 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(615),'Three')),pg_temp.gid(2043)),
  pg_temp.note('Other note 1 5 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(615),'more')),pg_temp.gid(2044)),
  pg_temp.note('Other note 1 5 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(615),'things')),pg_temp.gid(2045)))));
select pg_temp.say(616,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 1 6 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(616),'Three')),pg_temp.gid(2046)),
  pg_temp.note('Other note 1 6 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(616),'more')),pg_temp.gid(2047)),
  pg_temp.note('Other note 1 6 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(616),'things')),pg_temp.gid(2048)))));
select pg_temp.say(617,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 1 7 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(617),'Three')),pg_temp.gid(2049)),
  pg_temp.note('Other note 1 7 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(617),'more')),pg_temp.gid(2050)),
  pg_temp.note('Other note 1 7 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(617),'things')),pg_temp.gid(2051)))));
select count(*) from generate_series(1,21) k where ai.solmind_memory_record_outstanding_v1(pg_temp.ac(),pg_temp.gid(6031),pg_temp.gid(31100+k),'non_use','topic','Elsewhere 1 '||k,pg_temp.gid(2030+k),pg_temp.m(610),pg_temp.o(610),1000+k)='saved';
select pg_temp.end_conversation(7031);
select pg_temp.use_conversation(1,6032);
select pg_temp.start_conversation();
select pg_temp.say(620,'Hello again.');
do $$ begin for k in 1..21 loop perform pg_temp.compass_fixture(2060+k,k,'Other topic 2 '||k,620); end loop; end $$;
select pg_temp.say(621,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 2 1 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(621),'Three')),pg_temp.gid(2061)),
  pg_temp.note('Other note 2 1 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(621),'more')),pg_temp.gid(2062)),
  pg_temp.note('Other note 2 1 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(621),'things')),pg_temp.gid(2063)))));
select pg_temp.say(622,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 2 2 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(622),'Three')),pg_temp.gid(2064)),
  pg_temp.note('Other note 2 2 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(622),'more')),pg_temp.gid(2065)),
  pg_temp.note('Other note 2 2 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(622),'things')),pg_temp.gid(2066)))));
select pg_temp.say(623,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 2 3 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(623),'Three')),pg_temp.gid(2067)),
  pg_temp.note('Other note 2 3 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(623),'more')),pg_temp.gid(2068)),
  pg_temp.note('Other note 2 3 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(623),'things')),pg_temp.gid(2069)))));
select pg_temp.say(624,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 2 4 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(624),'Three')),pg_temp.gid(2070)),
  pg_temp.note('Other note 2 4 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(624),'more')),pg_temp.gid(2071)),
  pg_temp.note('Other note 2 4 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(624),'things')),pg_temp.gid(2072)))));
select pg_temp.say(625,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 2 5 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(625),'Three')),pg_temp.gid(2073)),
  pg_temp.note('Other note 2 5 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(625),'more')),pg_temp.gid(2074)),
  pg_temp.note('Other note 2 5 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(625),'things')),pg_temp.gid(2075)))));
select pg_temp.say(626,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 2 6 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(626),'Three')),pg_temp.gid(2076)),
  pg_temp.note('Other note 2 6 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(626),'more')),pg_temp.gid(2077)),
  pg_temp.note('Other note 2 6 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(626),'things')),pg_temp.gid(2078)))));
select pg_temp.say(627,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 2 7 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(627),'Three')),pg_temp.gid(2079)),
  pg_temp.note('Other note 2 7 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(627),'more')),pg_temp.gid(2080)),
  pg_temp.note('Other note 2 7 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(627),'things')),pg_temp.gid(2081)))));
select count(*) from generate_series(1,21) k where ai.solmind_memory_record_outstanding_v1(pg_temp.ac(),pg_temp.gid(6032),pg_temp.gid(31200+k),'non_use','topic','Elsewhere 2 '||k,pg_temp.gid(2060+k),pg_temp.m(620),pg_temp.o(620),1000+k)='saved';
select pg_temp.end_conversation(7032);
select pg_temp.use_conversation(1,6033);
select pg_temp.start_conversation();
select pg_temp.say(630,'Hello again.');
do $$ begin for k in 1..21 loop perform pg_temp.compass_fixture(2090+k,k,'Other topic 3 '||k,630); end loop; end $$;
select pg_temp.say(631,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 3 1 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(631),'Three')),pg_temp.gid(2091)),
  pg_temp.note('Other note 3 1 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(631),'more')),pg_temp.gid(2092)),
  pg_temp.note('Other note 3 1 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(631),'things')),pg_temp.gid(2093)))));
select pg_temp.say(632,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 3 2 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(632),'Three')),pg_temp.gid(2094)),
  pg_temp.note('Other note 3 2 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(632),'more')),pg_temp.gid(2095)),
  pg_temp.note('Other note 3 2 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(632),'things')),pg_temp.gid(2096)))));
select pg_temp.say(633,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 3 3 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(633),'Three')),pg_temp.gid(2097)),
  pg_temp.note('Other note 3 3 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(633),'more')),pg_temp.gid(2098)),
  pg_temp.note('Other note 3 3 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(633),'things')),pg_temp.gid(2099)))));
select pg_temp.say(634,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 3 4 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(634),'Three')),pg_temp.gid(2100)),
  pg_temp.note('Other note 3 4 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(634),'more')),pg_temp.gid(2101)),
  pg_temp.note('Other note 3 4 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(634),'things')),pg_temp.gid(2102)))));
select pg_temp.say(635,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 3 5 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(635),'Three')),pg_temp.gid(2103)),
  pg_temp.note('Other note 3 5 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(635),'more')),pg_temp.gid(2104)),
  pg_temp.note('Other note 3 5 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(635),'things')),pg_temp.gid(2105)))));
select pg_temp.say(636,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 3 6 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(636),'Three')),pg_temp.gid(2106)),
  pg_temp.note('Other note 3 6 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(636),'more')),pg_temp.gid(2107)),
  pg_temp.note('Other note 3 6 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(636),'things')),pg_temp.gid(2108)))));
select pg_temp.say(637,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 3 7 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(637),'Three')),pg_temp.gid(2109)),
  pg_temp.note('Other note 3 7 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(637),'more')),pg_temp.gid(2110)),
  pg_temp.note('Other note 3 7 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(637),'things')),pg_temp.gid(2111)))));
select count(*) from generate_series(1,21) k where ai.solmind_memory_record_outstanding_v1(pg_temp.ac(),pg_temp.gid(6033),pg_temp.gid(31300+k),'non_use','topic','Elsewhere 3 '||k,pg_temp.gid(2090+k),pg_temp.m(630),pg_temp.o(630),1000+k)='saved';
select pg_temp.end_conversation(7033);
select pg_temp.use_conversation(1,6034);
select pg_temp.start_conversation();
select pg_temp.say(640,'Hello again.');
do $$ begin for k in 1..21 loop perform pg_temp.compass_fixture(2120+k,k,'Other topic 4 '||k,640); end loop; end $$;
select pg_temp.say(641,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 4 1 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(641),'Three')),pg_temp.gid(2121)),
  pg_temp.note('Other note 4 1 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(641),'more')),pg_temp.gid(2122)),
  pg_temp.note('Other note 4 1 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(641),'things')),pg_temp.gid(2123)))));
select pg_temp.say(642,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 4 2 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(642),'Three')),pg_temp.gid(2124)),
  pg_temp.note('Other note 4 2 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(642),'more')),pg_temp.gid(2125)),
  pg_temp.note('Other note 4 2 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(642),'things')),pg_temp.gid(2126)))));
select pg_temp.say(643,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 4 3 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(643),'Three')),pg_temp.gid(2127)),
  pg_temp.note('Other note 4 3 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(643),'more')),pg_temp.gid(2128)),
  pg_temp.note('Other note 4 3 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(643),'things')),pg_temp.gid(2129)))));
select pg_temp.say(644,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 4 4 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(644),'Three')),pg_temp.gid(2130)),
  pg_temp.note('Other note 4 4 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(644),'more')),pg_temp.gid(2131)),
  pg_temp.note('Other note 4 4 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(644),'things')),pg_temp.gid(2132)))));
select pg_temp.say(645,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 4 5 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(645),'Three')),pg_temp.gid(2133)),
  pg_temp.note('Other note 4 5 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(645),'more')),pg_temp.gid(2134)),
  pg_temp.note('Other note 4 5 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(645),'things')),pg_temp.gid(2135)))));
select pg_temp.say(646,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 4 6 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(646),'Three')),pg_temp.gid(2136)),
  pg_temp.note('Other note 4 6 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(646),'more')),pg_temp.gid(2137)),
  pg_temp.note('Other note 4 6 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(646),'things')),pg_temp.gid(2138)))));
select pg_temp.say(647,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 4 7 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(647),'Three')),pg_temp.gid(2139)),
  pg_temp.note('Other note 4 7 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(647),'more')),pg_temp.gid(2140)),
  pg_temp.note('Other note 4 7 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(647),'things')),pg_temp.gid(2141)))));
select count(*) from generate_series(1,21) k where ai.solmind_memory_record_outstanding_v1(pg_temp.ac(),pg_temp.gid(6034),pg_temp.gid(31400+k),'non_use','topic','Elsewhere 4 '||k,pg_temp.gid(2120+k),pg_temp.m(640),pg_temp.o(640),1000+k)='saved';
select pg_temp.end_conversation(7034);
select pg_temp.use_conversation(1,6035);
select pg_temp.start_conversation();
select pg_temp.say(650,'Hello again.');
do $$ begin for k in 1..21 loop perform pg_temp.compass_fixture(2150+k,k,'Other topic 5 '||k,650); end loop; end $$;
select pg_temp.say(651,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 5 1 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(651),'Three')),pg_temp.gid(2151)),
  pg_temp.note('Other note 5 1 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(651),'more')),pg_temp.gid(2152)),
  pg_temp.note('Other note 5 1 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(651),'things')),pg_temp.gid(2153)))));
select pg_temp.say(652,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 5 2 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(652),'Three')),pg_temp.gid(2154)),
  pg_temp.note('Other note 5 2 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(652),'more')),pg_temp.gid(2155)),
  pg_temp.note('Other note 5 2 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(652),'things')),pg_temp.gid(2156)))));
select pg_temp.say(653,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 5 3 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(653),'Three')),pg_temp.gid(2157)),
  pg_temp.note('Other note 5 3 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(653),'more')),pg_temp.gid(2158)),
  pg_temp.note('Other note 5 3 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(653),'things')),pg_temp.gid(2159)))));
select pg_temp.say(654,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 5 4 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(654),'Three')),pg_temp.gid(2160)),
  pg_temp.note('Other note 5 4 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(654),'more')),pg_temp.gid(2161)),
  pg_temp.note('Other note 5 4 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(654),'things')),pg_temp.gid(2162)))));
select pg_temp.say(655,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 5 5 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(655),'Three')),pg_temp.gid(2163)),
  pg_temp.note('Other note 5 5 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(655),'more')),pg_temp.gid(2164)),
  pg_temp.note('Other note 5 5 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(655),'things')),pg_temp.gid(2165)))));
select pg_temp.say(656,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 5 6 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(656),'Three')),pg_temp.gid(2166)),
  pg_temp.note('Other note 5 6 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(656),'more')),pg_temp.gid(2167)),
  pg_temp.note('Other note 5 6 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(656),'things')),pg_temp.gid(2168)))));
select pg_temp.say(657,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 5 7 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(657),'Three')),pg_temp.gid(2169)),
  pg_temp.note('Other note 5 7 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(657),'more')),pg_temp.gid(2170)),
  pg_temp.note('Other note 5 7 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(657),'things')),pg_temp.gid(2171)))));
select count(*) from generate_series(1,21) k where ai.solmind_memory_record_outstanding_v1(pg_temp.ac(),pg_temp.gid(6035),pg_temp.gid(31500+k),'non_use','topic','Elsewhere 5 '||k,pg_temp.gid(2150+k),pg_temp.m(650),pg_temp.o(650),1000+k)='saved';
select pg_temp.end_conversation(7035);
select pg_temp.use_conversation(1,6036);
select pg_temp.start_conversation();
select pg_temp.say(660,'Hello again.');
do $$ begin for k in 1..21 loop perform pg_temp.compass_fixture(2180+k,k,'Other topic 6 '||k,660); end loop; end $$;
select pg_temp.say(661,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 6 1 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(661),'Three')),pg_temp.gid(2181)),
  pg_temp.note('Other note 6 1 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(661),'more')),pg_temp.gid(2182)),
  pg_temp.note('Other note 6 1 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(661),'things')),pg_temp.gid(2183)))));
select pg_temp.say(662,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 6 2 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(662),'Three')),pg_temp.gid(2184)),
  pg_temp.note('Other note 6 2 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(662),'more')),pg_temp.gid(2185)),
  pg_temp.note('Other note 6 2 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(662),'things')),pg_temp.gid(2186)))));
select pg_temp.say(663,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 6 3 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(663),'Three')),pg_temp.gid(2187)),
  pg_temp.note('Other note 6 3 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(663),'more')),pg_temp.gid(2188)),
  pg_temp.note('Other note 6 3 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(663),'things')),pg_temp.gid(2189)))));
select pg_temp.say(664,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 6 4 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(664),'Three')),pg_temp.gid(2190)),
  pg_temp.note('Other note 6 4 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(664),'more')),pg_temp.gid(2191)),
  pg_temp.note('Other note 6 4 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(664),'things')),pg_temp.gid(2192)))));
select pg_temp.say(665,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 6 5 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(665),'Three')),pg_temp.gid(2193)),
  pg_temp.note('Other note 6 5 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(665),'more')),pg_temp.gid(2194)),
  pg_temp.note('Other note 6 5 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(665),'things')),pg_temp.gid(2195)))));
select pg_temp.say(666,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 6 6 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(666),'Three')),pg_temp.gid(2196)),
  pg_temp.note('Other note 6 6 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(666),'more')),pg_temp.gid(2197)),
  pg_temp.note('Other note 6 6 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(666),'things')),pg_temp.gid(2198)))));
select pg_temp.say(667,'Three more things.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Other note 6 7 one.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(667),'Three')),pg_temp.gid(2199)),
  pg_temp.note('Other note 6 7 two.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(667),'more')),pg_temp.gid(2200)),
  pg_temp.note('Other note 6 7 three.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(667),'things')),pg_temp.gid(2201)))));
select count(*) from generate_series(1,21) k where ai.solmind_memory_record_outstanding_v1(pg_temp.ac(),pg_temp.gid(6036),pg_temp.gid(31600+k),'non_use','topic','Elsewhere 6 '||k,pg_temp.gid(2180+k),pg_temp.m(660),pg_temp.o(660),1000+k)='saved';
select pg_temp.end_conversation(7036);
select is(jsonb_build_array(
  (select count(*) from ai.explorer_memory_conversation_record r where r.record_kind='outstanding'
    and r.conversation_id in (select pg_temp.gid(6030+c) from generate_series(1,6) c)),
  (select count(distinct (r.conversation_id,r.compass_topic_id)) from ai.explorer_memory_conversation_record r
    where r.record_kind='outstanding' and r.conversation_id in (select pg_temp.gid(6030+c) from generate_series(1,6) c)),
  (select count(*) from ai.explorer_memory_topic_compass tc where tc.conversation_id in (select pg_temp.gid(6030+c) from generate_series(1,6) c)),
  (select count(*) from ai.ai_interaction_session s where s.ai_interaction_session_id in (select pg_temp.gid(6030+c) from generate_series(1,6) c)
    and s.session_status<>'active')),
  '[126,126,126,6]'::jsonb,
  'fixture: 126 outstanding whole-topic requests wait in six other conversations of the same Explorer, on 126 different Compass topics, 126 of them bound to a lasting topic holding a note; all six conversations are ended');
-- Conversation A13.
select pg_temp.use_conversation(1,6030);
select is(pg_temp.start_conversation(),'created','fixture: conversation A13 starts');
select pg_temp.p_prepare(700,1);
select pg_temp.p_settle(700,2400,1);
select pg_temp.p_prepare(700,2);
select pg_temp.p_settle(700,2400,2);
select pg_temp.p_prepare(700,3);
select pg_temp.p_settle(700,2400,3);
select pg_temp.p_prepare(700,4);
select pg_temp.p_settle(700,2400,4);
select pg_temp.p_prepare(700,5);
select pg_temp.p_settle(700,2400,5);
select pg_temp.p_prepare(700,6);
select pg_temp.p_settle(700,2400,6);
select pg_temp.p_prepare(700,7);
select pg_temp.p_settle(700,2400,7);
select pg_temp.p_prepare(700,8);
select pg_temp.p_settle(700,2400,8);
select pg_temp.p_prepare(700,9);
select pg_temp.p_settle(700,2400,9);
select pg_temp.p_prepare(700,10);
select pg_temp.p_settle(700,2400,10);
select pg_temp.p_prepare(700,11);
select pg_temp.p_settle(700,2400,11);
select pg_temp.p_prepare(700,12);
select pg_temp.p_settle(700,2400,12);
select pg_temp.p_prepare(700,13);
select pg_temp.p_settle(700,2400,13);
select pg_temp.p_prepare(700,14);
select pg_temp.p_settle(700,2400,14);
select pg_temp.p_prepare(700,15);
select pg_temp.p_settle(700,2400,15);
select pg_temp.p_prepare(700,16);
select pg_temp.p_settle(700,2400,16);
select pg_temp.p_prepare(700,17);
select pg_temp.p_settle(700,2400,17);
select pg_temp.p_prepare(700,18);
select pg_temp.p_settle(700,2400,18);
select pg_temp.p_prepare(700,19);
select pg_temp.p_settle(700,2400,19);
select pg_temp.p_prepare(700,20);
select pg_temp.p_settle(700,2400,20);
select pg_temp.p_prepare(700,21);
select pg_temp.p_settle(700,2400,21);
select pg_temp.p_prepare(700,22);
select pg_temp.p_settle(700,2400,22);
select pg_temp.p_prepare(700,23);
select pg_temp.p_settle(700,2400,23);
select pg_temp.p_prepare(700,24);
select pg_temp.p_settle(700,2400,24);
select pg_temp.p_prepare(700,25);
select pg_temp.p_settle(700,2400,25);
select pg_temp.p_prepare(700,26);
select pg_temp.p_settle(700,2400,26);
select pg_temp.p_prepare(700,27);
select pg_temp.p_settle(700,2400,27);
select pg_temp.p_prepare(700,28);
select pg_temp.p_settle(700,2400,28);
select pg_temp.p_prepare(700,29);
select pg_temp.p_settle(700,2400,29);
select pg_temp.p_prepare(700,30);
select pg_temp.p_settle(700,2400,30);
select pg_temp.p_prepare(700,31);
select pg_temp.p_settle(700,2400,31);
select pg_temp.p_prepare(700,32);
select pg_temp.p_settle(700,2400,32);
select pg_temp.p_prepare(700,33);
select pg_temp.p_settle(700,2400,33);
select pg_temp.p_prepare(700,34);
select pg_temp.p_settle(700,2400,34);
select pg_temp.p_prepare(700,35);
select pg_temp.p_settle(700,2400,35);
select pg_temp.p_prepare(700,36);
select pg_temp.p_settle(700,2400,36);
select pg_temp.p_prepare(700,37);
select pg_temp.p_settle(700,2400,37);
select pg_temp.p_prepare(700,38);
select pg_temp.p_settle(700,2400,38);
select pg_temp.p_prepare(700,39);
select pg_temp.p_settle(700,2400,39);
select pg_temp.p_prepare(700,40);
select pg_temp.p_settle(700,2400,40);
select pg_temp.p_prepare(700,41);
select pg_temp.p_settle(700,2400,41);
select pg_temp.p_prepare(700,42);
select pg_temp.p_settle(700,2400,42);
select pg_temp.p_prepare(700,43);
select pg_temp.p_settle(700,2400,43);
select pg_temp.p_prepare(700,44);
select pg_temp.p_settle(700,2400,44);
select pg_temp.p_prepare(700,45);
select pg_temp.p_settle(700,2400,45);
select pg_temp.p_prepare(700,46);
select pg_temp.p_settle(700,2400,46);
select pg_temp.p_prepare(700,47);
select pg_temp.p_settle(700,2400,47);
select pg_temp.p_prepare(700,48);
select pg_temp.p_settle(700,2400,48);
select pg_temp.p_prepare(700,49);
select pg_temp.p_settle(700,2400,49);
select pg_temp.p_prepare(700,50);
select pg_temp.p_settle(700,2400,50);
select is(jsonb_build_array(pg_temp.in_use9(),jsonb_array_length(pg_temp.evidence()->'stops'),
  jsonb_array_length(pg_temp.evidence()->'outstanding')),'[147,16,0]'::jsonb,
  'fixture: conversation A13 holds 147 usable notes on its 24 Compass topics and 16 open stops; none of the requests waiting elsewhere covers them');
select pg_temp.read9('b_elsewhere');
select pg_temp.make_intent(760,'One more for the clock.');
select is(pg_temp.time9('b_elsewhere',760),'unavailable','fixture: (b) is timed with the 126 requests that wait in other conversations; the prepare step answered "unavailable" (after the inspection and the retries: the conversation is full)');
select ok((select ms<2500 from timing_9 where what='b_elsewhere_read'),
  'R9-4 (b): the read with 147 notes in use and 126 outstanding whole-topic requests on 126 other Compass topics in other conversations took '||pg_temp.ms9('b_elsewhere_read')||' ms (test limit 2500)');
select ok((select ms<2500 from timing_9 where what='b_elsewhere_prepare'),
  'R9-4 (b): the prepare step at that size took '||pg_temp.ms9('b_elsewhere_prepare')||' ms (test limit 2500)');
select is((select count(*)::integer from generate_series(1,24) k
  where ai.solmind_memory_record_outstanding_v1(pg_temp.ac(),pg_temp.gid(6030),pg_temp.gid(33000+k),'non_use','topic',
    'Restriction here '||k,pg_temp.gid(2400+k),pg_temp.m(701),pg_temp.o(701),1000+k)='saved'),24,
  'fixture: 24 more are saved in A13 itself, one on each of its Compass topics');
select is(jsonb_build_array(pg_temp.in_use9(),
  (select count(distinct (r.conversation_id,r.compass_topic_id)) from ai.explorer_memory_conversation_record r
    where r.record_kind='outstanding' and r.conversation_id in (select pg_temp.gid(6030+c) from generate_series(0,6) c))),
  '[0,150]'::jsonb,
  'fixture: 150 outstanding whole-topic requests on 150 different Compass topics of these seven conversations; no note of A13 is in use');
select pg_temp.read9('b_all');
select pg_temp.make_intent(761,'One more for the clock.');
select is(pg_temp.time9('b_all',761),'unavailable','fixture: (b) is timed with all 150; the prepare step answered "unavailable" (after the inspection and the retries: the conversation is full)');
select ok((select ms<2500 from timing_9 where what='b_all_read'),
  'R9-4 (b): the read with 150 outstanding whole-topic requests on 150 different Compass topics, 24 of them in this conversation (no note in use), took '||pg_temp.ms9('b_all_read')||' ms (test limit 2500)');
select ok((select ms<2500 from timing_9 where what='b_all_prepare'),
  'R9-4 (b): the prepare step at that size, its retries included, took '||pg_temp.ms9('b_all_prepare')||' ms (test limit 2500)');
select is(pg_temp.end_conversation(7030),'ok','fixture: conversation A13 ends');
-- R9_PERF_B_END

-- Conversation A12 (Explorer one): reading (a).
select pg_temp.use_conversation(1,6014);
select is(pg_temp.start_conversation(),'created','fixture: conversation A12 starts');
select pg_temp.p_prepare(500,1);
select pg_temp.p_settle(500,2300,1);
select pg_temp.p_prepare(500,2);
select pg_temp.p_settle(500,2300,2);
select pg_temp.p_prepare(500,3);
select pg_temp.p_settle(500,2300,3);
select pg_temp.p_prepare(500,4);
select pg_temp.p_settle(500,2300,4);
select pg_temp.p_prepare(500,5);
select pg_temp.p_settle(500,2300,5);
select pg_temp.p_prepare(500,6);
select pg_temp.p_settle(500,2300,6);
select pg_temp.p_prepare(500,7);
select pg_temp.p_settle(500,2300,7);
select pg_temp.p_prepare(500,8);
select pg_temp.p_settle(500,2300,8);
select pg_temp.p_prepare(500,9);
select pg_temp.p_settle(500,2300,9);
select pg_temp.p_prepare(500,10);
select pg_temp.p_settle(500,2300,10);
select pg_temp.p_prepare(500,11);
select pg_temp.p_settle(500,2300,11);
select pg_temp.p_prepare(500,12);
select pg_temp.p_settle(500,2300,12);
select pg_temp.p_prepare(500,13);
select pg_temp.p_settle(500,2300,13);
select pg_temp.p_prepare(500,14);
select pg_temp.p_settle(500,2300,14);
select pg_temp.p_prepare(500,15);
select pg_temp.p_settle(500,2300,15);
select pg_temp.p_prepare(500,16);
select pg_temp.p_settle(500,2300,16);
select pg_temp.p_prepare(500,17);
select pg_temp.p_settle(500,2300,17);
select pg_temp.p_prepare(500,18);
select pg_temp.p_settle(500,2300,18);
select pg_temp.p_prepare(500,19);
select pg_temp.p_settle(500,2300,19);
select pg_temp.p_prepare(500,20);
select pg_temp.p_settle(500,2300,20);
select pg_temp.p_prepare(500,21);
select pg_temp.p_settle(500,2300,21);
select pg_temp.p_prepare(500,22);
select pg_temp.p_settle(500,2300,22);
select pg_temp.p_prepare(500,23);
select pg_temp.p_settle(500,2300,23);
select pg_temp.p_prepare(500,24);
select pg_temp.p_settle(500,2300,24);
select pg_temp.p_prepare(500,25);
select pg_temp.p_settle(500,2300,25);
select pg_temp.p_prepare(500,26);
select pg_temp.p_settle(500,2300,26);
select pg_temp.p_prepare(500,27);
select pg_temp.p_settle(500,2300,27);
select pg_temp.p_prepare(500,28);
select pg_temp.p_settle(500,2300,28);
select pg_temp.p_prepare(500,29);
select pg_temp.p_settle(500,2300,29);
select pg_temp.p_prepare(500,30);
select pg_temp.p_settle(500,2300,30);
select pg_temp.p_prepare(500,31);
select pg_temp.p_settle(500,2300,31);
select pg_temp.p_prepare(500,32);
select pg_temp.p_settle(500,2300,32);
select pg_temp.p_prepare(500,33);
select pg_temp.p_settle(500,2300,33);
select pg_temp.p_prepare(500,34);
select pg_temp.p_settle(500,2300,34);
select pg_temp.p_prepare(500,35);
select pg_temp.p_settle(500,2300,35);
select pg_temp.p_prepare(500,36);
select pg_temp.p_settle(500,2300,36);
select pg_temp.p_prepare(500,37);
select pg_temp.p_settle(500,2300,37);
select pg_temp.p_prepare(500,38);
select pg_temp.p_settle(500,2300,38);
select pg_temp.p_prepare(500,39);
select pg_temp.p_settle(500,2300,39);
select pg_temp.p_prepare(500,40);
select pg_temp.p_settle(500,2300,40);
select pg_temp.p_prepare(500,41);
select pg_temp.p_settle(500,2300,41);
select pg_temp.p_prepare(500,42);
select pg_temp.p_settle(500,2300,42);
select pg_temp.p_prepare(500,43);
select pg_temp.p_settle(500,2300,43);
select pg_temp.p_prepare(500,44);
select pg_temp.p_settle(500,2300,44);
select pg_temp.p_prepare(500,45);
select pg_temp.p_settle(500,2300,45);
select pg_temp.p_prepare(500,46);
select pg_temp.p_settle(500,2300,46);
select pg_temp.p_prepare(500,47);
select pg_temp.p_settle(500,2300,47);
select pg_temp.p_prepare(500,48);
select pg_temp.p_settle(500,2300,48);
select pg_temp.p_prepare(500,49);
select pg_temp.p_settle(500,2300,49);
select pg_temp.p_prepare(500,50);
select pg_temp.p_settle(500,2300,50);
select is(jsonb_build_array(
  ai.solmind_memory_save_topic_v1(pg_temp.gid(1),pg_temp.gid(6014),pg_temp.gid(881),'A narrower topic','virtual_guide',pg_temp.r(502)),
  ai.solmind_memory_link_topics_v1(pg_temp.gid(1),pg_temp.gid(6014),pg_temp.gid(883),
    (select memory_topic_id from ai.explorer_memory_topic_compass where conversation_id=pg_temp.gid(6014) and compass_topic_id=pg_temp.gid(2301)),
    pg_temp.gid(881),'virtual_guide',pg_temp.r(502)),
  ai.solmind_memory_attach_point_topic_v1(pg_temp.gid(1),pg_temp.gid(6014),pg_temp.gid(885),pg_temp.did('note',500+14,0),pg_temp.gid(881)),
  ai.solmind_memory_save_topic_v1(pg_temp.gid(1),pg_temp.gid(6014),pg_temp.gid(882),'Another narrower topic','virtual_guide',pg_temp.r(502)),
  ai.solmind_memory_link_topics_v1(pg_temp.gid(1),pg_temp.gid(6014),pg_temp.gid(884),
    (select memory_topic_id from ai.explorer_memory_topic_compass where conversation_id=pg_temp.gid(6014) and compass_topic_id=pg_temp.gid(2302)),
    pg_temp.gid(882),'virtual_guide',pg_temp.r(502)),
  ai.solmind_memory_attach_point_topic_v1(pg_temp.gid(1),pg_temp.gid(6014),pg_temp.gid(886),pg_temp.did('note',500+14,1),pg_temp.gid(882))),
  '["saved","linked","attached","saved","linked","attached"]'::jsonb,
  'fixture: two narrower topics, linked under the lasting topics of the first two Compass topics, each holding a note');
select is(jsonb_build_array(pg_temp.in_use9(),jsonb_array_length(pg_temp.evidence()->'stops'),
  (select count(distinct a.topic_id) from ai.explorer_memory_point_topic a join ai.explorer_memory_point p on p.point_id=a.point_id
    where p.created_conversation_id=pg_temp.gid(6014) and a.retired_at is null)),
  '[147,16,26]'::jsonb,
  'fixture: conversation A12 holds 147 usable notes on 26 lasting topics (its Compass topics'' and the two narrower ones) and 16 open stops');
select pg_temp.read9('a_none');
select pg_temp.make_intent(560,'One more for the clock.');
select is(pg_temp.time9('a_none',560),'unavailable','fixture: (a) is timed with no outstanding request; the prepare step answered "unavailable" (after the inspection and the retries: the conversation is full)');
select ok((select ms<2500 from timing_9 where what='a_none_read'),
  'R9-4 (a): the read with 147 notes on 24 Compass topics and 16 stops, no outstanding request, took '||pg_temp.ms9('a_none_read')||' ms (test limit 2500)');
select ok((select ms<2500 from timing_9 where what='a_none_prepare'),
  'R9-4 (a): the prepare step at that size, no outstanding request, took '||pg_temp.ms9('a_none_prepare')||' ms (test limit 2500)');
select is((select count(*)::integer from generate_series(1,75) g
  where ai.solmind_memory_record_outstanding_v1(pg_temp.gid(1),pg_temp.gid(6014),pg_temp.gid(32000+g),'non_use','topic',
    'Restriction '||g,pg_temp.gid(2300+((g-1)%12)+1),pg_temp.m(501),pg_temp.o(501),1000+g)='saved'),75,
  'fixture: 75 outstanding whole-topic requests are saved, spread over the first twelve Compass topics');
select is(jsonb_build_array(pg_temp.in_use9(),jsonb_array_length(pg_temp.evidence()->'outstanding')),'[70,75]'::jsonb,
  'fixture: the notes on those twelve topics and under them are out of use; the 70 notes on the other twelve stay in use');
select pg_temp.read9('a_half');
select pg_temp.make_intent(561,'One more for the clock.');
select is(pg_temp.time9('a_half',561),'unavailable','fixture: (a) is timed with 75 outstanding requests on twelve topics; the prepare step answered "unavailable" (after the inspection and the retries: the conversation is full)');
select ok((select ms<2500 from timing_9 where what='a_half_read'),
  'R9-4 (a): the read with 75 outstanding whole-topic requests on twelve of the 24 topics (70 notes in use) took '||pg_temp.ms9('a_half_read')||' ms (test limit 2500)');
select ok((select ms<2500 from timing_9 where what='a_half_prepare'),
  'R9-4 (a): the prepare step at that size, its retries included, took '||pg_temp.ms9('a_half_prepare')||' ms (test limit 2500)');
select is((select count(*)::integer from generate_series(1,75) g
  where ai.solmind_memory_record_outstanding_v1(pg_temp.gid(1),pg_temp.gid(6014),pg_temp.gid(32100+g),'non_use','topic',
    'Restriction '||(75+g),pg_temp.gid(2312+((g-1)%12)+1),pg_temp.m(501),pg_temp.o(501),1100+g)='saved'),75,
  'fixture: 75 more are saved, spread over the other twelve Compass topics');
select is(jsonb_build_array(pg_temp.in_use9(),
  (select count(*) from ai.explorer_memory_conversation_record where conversation_id=pg_temp.gid(6014) and record_kind='outstanding'),
  (select count(distinct compass_topic_id) from ai.explorer_memory_conversation_record
    where conversation_id=pg_temp.gid(6014) and record_kind='outstanding')),'[0,150,24]'::jsonb,
  'fixture: 150 outstanding whole-topic requests on 24 different Compass topics; no note of the conversation is in use');
select pg_temp.read9('a_all');
select pg_temp.make_intent(562,'One more for the clock.');
select is(pg_temp.time9('a_all',562),'unavailable','fixture: (a) is timed with all 150; the prepare step answered "unavailable" (after the inspection and the retries: the conversation is full)');
select ok((select ms<2500 from timing_9 where what='a_all_read'),
  'R9-4 (a): the read with 150 outstanding whole-topic requests on all 24 Compass topics (no note in use) took '||pg_temp.ms9('a_all_read')||' ms (test limit 2500)');
select ok((select ms<2500 from timing_9 where what='a_all_prepare'),
  'R9-4 (a): the prepare step at that size, its retries included, took '||pg_temp.ms9('a_all_prepare')||' ms (test limit 2500)');
select is(pg_temp.end_conversation(7014),'ok','fixture: conversation A12 ends');

-- Conversation A18 (Explorer one): review 672's state, kept as a check. Send 2 records 48 whole-topic stops
-- about the conversation's one Compass topic and asks whether to remember the first again; each later Send
-- answers yes (lifting one stop), asks about the next, and saves three notes on that topic. With all 50 Sends
-- (a conversation holds no more: the prepare step refuses a Send once it has more than 98 messages) all 48 are
-- lifted and the 147 notes are usable; each note's question then meets 48 lifted stops on its one
-- binding. Before the "still in force" question was asked in one look this read took 3.5 seconds.
create function pg_temp.lift_settle(i integer) returns boolean language plpgsql as $$
declare good boolean; t uuid:=pg_temp.gid(2701); notes jsonb; changes jsonb:='[]'::jsonb;
begin
  if i=1 then
    select outcome='ok' and saved_reply into good from pg_temp.settle_private(1600+i);
    perform pg_temp.compass_fixture(2701,1,'The one topic',1601);
  else
    notes:=jsonb_build_array(
      pg_temp.note('Note one of message '||i||'.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(1600+i),'Message')),t),
      pg_temp.note('Note two of message '||i||'.','virtual_guide_reading',false,jsonb_build_array(pg_temp.src(pg_temp.m(1600+i),'of a conversation')),t),
      pg_temp.note('Note three of message '||i||'.','explorer_words',true,jsonb_build_array(pg_temp.src(pg_temp.m(1600+i),'with many topics')),t));
    if i=2 then
      changes:=(select jsonb_agg(pg_temp.non_use('topic',null,t,'About the one topic '||g,pg_temp.m(1602)) order by g)
        from generate_series(1,48) g)||jsonb_build_array(pg_temp.asked('remember_again',stop_index=>0));
    else
      changes:=jsonb_build_array(pg_temp.answer(pg_temp.did('question',1600+i-1,case when i=3 then 48 else 1 end),'yes',pg_temp.m(1600+i)));
      if i<50 then changes:=changes||jsonb_build_array(pg_temp.asked('remember_again',stop_id=>pg_temp.did('stop',1602,i-2))); end if;
    end if;
    select outcome='ok' and saved_reply into good from pg_temp.settle_private(1600+i,memory=>pg_temp.memory(notes,changes));
  end if;
  if good is not true then raise exception 'fixture: settle % of conversation A18',i; end if;
  return true;
end $$;
select pg_temp.use_conversation(1,6050);
select is(pg_temp.start_conversation(),'created','fixture: conversation A18 starts');
select pg_temp.p_prepare(1600,1);
select pg_temp.lift_settle(1);
select pg_temp.p_prepare(1600,2);
select pg_temp.lift_settle(2);
select pg_temp.p_prepare(1600,3);
select pg_temp.lift_settle(3);
select pg_temp.p_prepare(1600,4);
select pg_temp.lift_settle(4);
select pg_temp.p_prepare(1600,5);
select pg_temp.lift_settle(5);
select pg_temp.p_prepare(1600,6);
select pg_temp.lift_settle(6);
select pg_temp.p_prepare(1600,7);
select pg_temp.lift_settle(7);
select pg_temp.p_prepare(1600,8);
select pg_temp.lift_settle(8);
select pg_temp.p_prepare(1600,9);
select pg_temp.lift_settle(9);
select pg_temp.p_prepare(1600,10);
select pg_temp.lift_settle(10);
select pg_temp.p_prepare(1600,11);
select pg_temp.lift_settle(11);
select pg_temp.p_prepare(1600,12);
select pg_temp.lift_settle(12);
select pg_temp.p_prepare(1600,13);
select pg_temp.lift_settle(13);
select pg_temp.p_prepare(1600,14);
select pg_temp.lift_settle(14);
select pg_temp.p_prepare(1600,15);
select pg_temp.lift_settle(15);
select pg_temp.p_prepare(1600,16);
select pg_temp.lift_settle(16);
select pg_temp.p_prepare(1600,17);
select pg_temp.lift_settle(17);
select pg_temp.p_prepare(1600,18);
select pg_temp.lift_settle(18);
select pg_temp.p_prepare(1600,19);
select pg_temp.lift_settle(19);
select pg_temp.p_prepare(1600,20);
select pg_temp.lift_settle(20);
select pg_temp.p_prepare(1600,21);
select pg_temp.lift_settle(21);
select pg_temp.p_prepare(1600,22);
select pg_temp.lift_settle(22);
select pg_temp.p_prepare(1600,23);
select pg_temp.lift_settle(23);
select pg_temp.p_prepare(1600,24);
select pg_temp.lift_settle(24);
select pg_temp.p_prepare(1600,25);
select pg_temp.lift_settle(25);
select pg_temp.p_prepare(1600,26);
select pg_temp.lift_settle(26);
select pg_temp.p_prepare(1600,27);
select pg_temp.lift_settle(27);
select pg_temp.p_prepare(1600,28);
select pg_temp.lift_settle(28);
select pg_temp.p_prepare(1600,29);
select pg_temp.lift_settle(29);
select pg_temp.p_prepare(1600,30);
select pg_temp.lift_settle(30);
select pg_temp.p_prepare(1600,31);
select pg_temp.lift_settle(31);
select pg_temp.p_prepare(1600,32);
select pg_temp.lift_settle(32);
select pg_temp.p_prepare(1600,33);
select pg_temp.lift_settle(33);
select pg_temp.p_prepare(1600,34);
select pg_temp.lift_settle(34);
select pg_temp.p_prepare(1600,35);
select pg_temp.lift_settle(35);
select pg_temp.p_prepare(1600,36);
select pg_temp.lift_settle(36);
select pg_temp.p_prepare(1600,37);
select pg_temp.lift_settle(37);
select pg_temp.p_prepare(1600,38);
select pg_temp.lift_settle(38);
select pg_temp.p_prepare(1600,39);
select pg_temp.lift_settle(39);
select pg_temp.p_prepare(1600,40);
select pg_temp.lift_settle(40);
select pg_temp.p_prepare(1600,41);
select pg_temp.lift_settle(41);
select pg_temp.p_prepare(1600,42);
select pg_temp.lift_settle(42);
select pg_temp.p_prepare(1600,43);
select pg_temp.lift_settle(43);
select pg_temp.p_prepare(1600,44);
select pg_temp.lift_settle(44);
select pg_temp.p_prepare(1600,45);
select pg_temp.lift_settle(45);
select pg_temp.p_prepare(1600,46);
select pg_temp.lift_settle(46);
select pg_temp.p_prepare(1600,47);
select pg_temp.lift_settle(47);
select pg_temp.p_prepare(1600,48);
select pg_temp.lift_settle(48);
select pg_temp.p_prepare(1600,49);
select pg_temp.lift_settle(49);
select pg_temp.p_prepare(1600,50);
select pg_temp.lift_settle(50);
select is(jsonb_build_array(pg_temp.in_use9(),
  (select count(*) from ai.explorer_memory_conversation_record r where r.conversation_id=pg_temp.gid(6050)
    and r.record_kind='non_use' and r.scope='topic' and r.compass_topic_id=pg_temp.gid(2701)),
  (select count(*) from ai.explorer_memory_conversation_record r where r.conversation_id=pg_temp.gid(6050) and r.record_kind='lifted'),
  (select count(*) from ai.explorer_memory_topic_compass tc where tc.conversation_id=pg_temp.gid(6050))),
  '[147,48,48,1]'::jsonb,
  'fixture: through real Sends, 48 whole-topic stops about the one Compass topic are recorded and 48 of them lifted; 147 notes on that topic are usable');
select is(jsonb_build_array(
  (select count(*) from ai.explorer_memory_point p where p.created_conversation_id=pg_temp.gid(6050)),
  (select count(distinct a.point_id) from ai.explorer_memory_point_topic a
    join ai.explorer_memory_topic_compass tc on tc.memory_topic_id=a.topic_id
    join ai.explorer_memory_point p on p.point_id=a.point_id
    where tc.conversation_id=pg_temp.gid(6050) and tc.compass_topic_id=pg_temp.gid(2701)
      and a.retired_at is null and p.created_conversation_id=pg_temp.gid(6050))),
  '[147,147]'::jsonb,
  'R9-4C fixture: the conversation has 147 notes and every one of them is attached to the lasting topic of the one binding');
select pg_temp.read9('lift48');
select pg_temp.make_intent(1660,'One more for the clock.');
select is(pg_temp.time9('lift48',1660),'unavailable','fixture: the state is timed; the prepare step answered "unavailable" (after the inspection and the retries: the conversation is full)');
select ok((select ms<2500 from timing_9 where what='lift48_read'),
  'R9-4C: the read with 147 usable notes on one Compass topic that has 48 lifted whole-topic stops, all through real Sends, took '||pg_temp.ms9('lift48_read')||' ms (test limit 2500)');
select ok((select ms<2500 from timing_9 where what='lift48_prepare'),
  'R9-4C: the prepare step at that size took '||pg_temp.ms9('lift48_prepare')||' ms (test limit 2500)');
select is(pg_temp.end_conversation(7050),'ok','fixture: conversation A18 ends');
-- Round 9, point 4 (the addendum): the whole-topic question, asked from the note's side. The behaviour does not
-- change, so every expected value below holds on the bytes before the change as well. The cases a to i are
-- run twice: once with waiting whole-topic requests (R9-4A, conversations A14 and A15) and once with recorded
-- whole-topic stops (R9-4B, conversations A16 and A17). Each moment also compares the function with a copy of
-- its earlier form (the reference), for every note of both Explorers.
-- cov9(note): the function under test, for one note. covs9(notes...): for several, in order. use9(note): is the
-- note usable. sopen9, oopen9: is a stop in force, does a request still wait. These are plpgsql on purpose: each
-- asks its question in a statement of its own, so that it sees what an earlier part of the same check wrote.
create function pg_temp.cov9(note uuid) returns boolean language plpgsql as $$
begin return ai.solmind_memory_point_topic_stopped_v1(note); end $$;
create function pg_temp.covs9(variadic notes uuid[]) returns jsonb language plpgsql as $$
begin
  return (select jsonb_agg(ai.solmind_memory_point_topic_stopped_v1(x.id) order by x.ord) from unnest(notes) with ordinality x(id,ord));
end $$;
create function pg_temp.use9(note uuid) returns boolean language plpgsql as $$
begin return pg_temp.usable(note); end $$;
create function pg_temp.sopen9(record uuid) returns boolean language plpgsql as $$
begin return ai.solmind_memory_stop_open_v1(record); end $$;
create function pg_temp.oopen9(record uuid) returns boolean language plpgsql as $$
begin return ai.solmind_memory_outstanding_open_v1(record); end $$;
create function pg_temp.n9(slot_n integer,i integer) returns uuid language sql stable as $$ select pg_temp.did('note',slot_n,i) $$;
-- The reference: the function as it stood before this change (migration bytes 037c1cea..., from "create function
-- ai.solmind_memory_point_topic_stopped_v1" to its end), with its own copy of the walk down
-- (ai.solmind_memory_topic_covers_v1). make_test.py puts the text here, byte for byte, with only the two
-- function names changed.
-- REF_TOPIC_STOPPED_BEGIN
create function pg_temp.ref_topic_covers(p_broad uuid,p_topic uuid)
returns boolean language sql stable set search_path='' as $$
  with recursive below(topic_id) as (
    select p_broad
    union
    select l.narrow_topic_id from ai.explorer_memory_topic_link l
      join below b on l.broad_topic_id=b.topic_id where l.retired_at is null
  )
  select exists(select 1 from below where topic_id=p_topic)
$$;
create function pg_temp.ref_topic_stopped(p_point uuid)
returns boolean language plpgsql stable set search_path='' as $$
declare topics uuid[]; actor uuid; broad uuid; topic uuid;
begin
  -- Step by step, so that the cost is this note's own rows (asked in one statement, the outstanding
  -- requests made every note's question slower, measured). A note on no topic is answered at once.
  select array_agg(a.topic_id),(array_agg(a.actor_user_account_id))[1] into topics,actor
    from ai.explorer_memory_point_topic a where a.point_id=p_point and a.retired_at is null;
  if topics is null then return false; end if;
  if exists(select 1 from ai.explorer_memory_point_topic a
    join ai.explorer_memory_conversation_record r on r.actor_user_account_id=a.actor_user_account_id
      and r.record_kind='non_use' and r.scope='topic'
    join ai.explorer_memory_topic_compass tc on tc.conversation_id=r.conversation_id
      and tc.compass_topic_id=r.compass_topic_id
    where a.point_id=p_point and a.retired_at is null
      and ai.solmind_memory_stop_open_v1(r.record_id)
      and pg_temp.ref_topic_covers(tc.memory_topic_id,a.topic_id)) then return true; end if;
  -- The outstanding whole-topic requests of this Explorer that still wait: the lasting topics their
  -- Compass topics are bound to (usually none at all), each asked once.
  for broad in select distinct bc.memory_topic_id
      from ai.explorer_memory_conversation_record w
      join ai.explorer_memory_topic_compass bc on bc.conversation_id=w.conversation_id
        and bc.compass_topic_id=w.compass_topic_id
      where w.actor_user_account_id=actor
        and w.record_kind='outstanding' and w.requested_kind='non_use' and w.scope='topic'
        and not exists(select 1 from ai.explorer_memory_conversation_record y
          where y.target_record_id=w.record_id and y.record_kind='outstanding_recorded') loop
    foreach topic in array topics loop
      if pg_temp.ref_topic_covers(broad,topic) then return true; end if;
    end loop;
  end loop;
  return false;
end $$;
-- REF_TOPIC_STOPPED_END
-- same9(): how many notes, of both Explorers, the two forms answer differently.
create function pg_temp.same9() returns integer language plpgsql as $$
begin
  return (select count(*)::integer from ai.explorer_memory_point p
    where pg_temp.ref_topic_stopped(p.point_id) is distinct from ai.solmind_memory_point_topic_stopped_v1(p.point_id));
end $$;
-- r9v: what this run of the cases uses (set at the start of each run). t9(n): a lasting topic; c9(n): a Compass
-- topic of the run's main conversation.
create temp table r9v(toff integer not null,coff integer not null,roff integer not null,sb integer not null,stops boolean not null);
insert into r9v values(0,0,0,0,false);
create function pg_temp.t9(n integer) returns uuid language sql stable as $$ select pg_temp.gid(v.toff+n) from pg_temp.r9v v $$;
create function pg_temp.c9(n integer) returns uuid language sql stable as $$ select pg_temp.gid(v.coff+n) from pg_temp.r9v v $$;
-- topic9, link9, attach9: a lasting topic, a link under a broader topic, a note put on a topic (conversation in use).
create function pg_temp.topic9(n integer,label text) returns text language sql as $$
  select ai.solmind_memory_save_topic_v1(pg_temp.ac(),pg_temp.cv(),pg_temp.t9(n),label,'virtual_guide',pg_temp.r(v.sb+1)) from pg_temp.r9v v
$$;
create function pg_temp.link9(link_n integer,broad integer,narrow integer) returns text language sql as $$
  select ai.solmind_memory_link_topics_v1(pg_temp.ac(),pg_temp.cv(),pg_temp.gid(v.toff+100+link_n),pg_temp.t9(broad),pg_temp.t9(narrow),
    'virtual_guide',pg_temp.r(v.sb+1)) from pg_temp.r9v v
$$;
create function pg_temp.unlink9(link_n integer) returns text language sql as $$
  select ai.solmind_memory_unlink_topics_v1(pg_temp.ac(),pg_temp.cv(),pg_temp.gid(v.toff+100+link_n)) from pg_temp.r9v v
$$;
create function pg_temp.attach9(att_n integer,note uuid,topic integer) returns text language sql as $$
  select ai.solmind_memory_attach_point_topic_v1(pg_temp.ac(),pg_temp.cv(),pg_temp.gid(v.toff+200+att_n),note,pg_temp.t9(topic)) from pg_temp.r9v v
$$;
create function pg_temp.detach9(att_n integer) returns text language sql as $$
  select ai.solmind_memory_detach_point_topic_v1(pg_temp.ac(),pg_temp.cv(),pg_temp.gid(v.toff+200+att_n)) from pg_temp.r9v v
$$;
-- ask9(n, compass, slot, kind, scope, label): one "don't use that" (or another stop) about a Compass topic,
-- resting on the message of Send slot: kept as an outstanding request in the run with requests, recorded as a
-- stop in the run with stops. The answer is 'kept' when it was kept in the way the run expects.
create function pg_temp.ask9(n integer,compass uuid,slot_n integer,kind text default 'non_use',scope text default 'topic',
  label text default null) returns text language plpgsql as $$
declare v pg_temp.r9v%rowtype; outcome text; words text;
begin
  select * into v from pg_temp.r9v;
  words:=case when kind='not_now' and compass is not null then null else coalesce(label,'Request '||n) end;
  if v.stops then
    outcome:=ai.solmind_memory_record_stop_v1(pg_temp.ac(),pg_temp.cv(),pg_temp.gid(v.roff+n),kind,scope,words,compass,
      array[]::uuid[],pg_temp.m(slot_n),pg_temp.o(slot_n));
    return case when outcome='recorded' then 'kept' else outcome end;
  end if;
  outcome:=ai.solmind_memory_record_outstanding_v1(pg_temp.ac(),pg_temp.cv(),pg_temp.gid(v.roff+n),kind,scope,words,compass,
    pg_temp.m(slot_n),pg_temp.o(slot_n),2000+n);
  return case when outcome='saved' then 'kept' else outcome end;
end $$;
-- lift9(ask, slot): two Sends in which the Explorer lifts the stop of ask9 number ask.
create function pg_temp.lift9(ask_n integer,slot_n integer) returns boolean language sql as $$
  select pg_temp.say(slot_n,'Then let that be.',pg_temp.memory(changes=>jsonb_build_array(
      pg_temp.asked('remember_again',stop_id=>pg_temp.gid(v.roff+ask_n)))))
    and pg_temp.say(slot_n+1,'Yes, remember it again.',pg_temp.memory(changes=>jsonb_build_array(
      pg_temp.answer(pg_temp.did('question',slot_n,0),'yes',pg_temp.m(slot_n+1))))) from pg_temp.r9v v
$$;
create function pg_temp.notes9(slot_n integer) returns boolean language sql as $$
  select pg_temp.say(slot_n,'One thing. Another thing. A third thing.',pg_temp.memory(jsonb_build_array(
    pg_temp.note('Thing one of '||slot_n||'.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(slot_n),'One thing'))),
    pg_temp.note('Thing two of '||slot_n||'.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(slot_n),'Another thing'))),
    pg_temp.note('Thing three of '||slot_n||'.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(slot_n),'A third thing'))))))
$$;
-- While the run with requests goes on, a retry must not record its waiting requests (they would then be
-- recorded stops, and the part under test would no longer decide): the test's trigger refuses every stop that
-- rests on the message r9_hold names, except while it names none.
create temp table r9_hold(msg uuid null);
insert into r9_hold values(null);
create function pg_temp.r9_keep_waiting() returns trigger language plpgsql as $$
begin
  if new.stop_number is not null then
    if exists(select 1 from pg_temp.r9_hold h where h.msg=new.source_message_id)
      then raise exception 'solmind_explorer_memory_denied'; end if;
  end if;
  return new;
end $$;
create trigger zz_test_r9_keep_waiting before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.r9_keep_waiting();
-- R9-4A: the cases a to i with waiting requests. Conversation A14 leaves one behind and ends; A15 holds the rest.
update r9v set toff=3000,coff=2500,roff=35000,sb=800,stops=false;
create or replace function pg_temp.s9(k integer) returns integer language sql stable as $$ select v.sb+k from pg_temp.r9v v $$;
-- Conversation A14 (Explorer one): case e's other conversation.
select pg_temp.use_conversation(1,6022);
select is(pg_temp.start_conversation(),'created','fixture: conversation A14 starts');
select ok(pg_temp.say(pg_temp.s9(-10),'Good day.'),'A14: a first Send');
select pg_temp.compass_fixture(2500+31,1,'The old matter',pg_temp.s9(-10));
select is(jsonb_build_array(
  ai.solmind_memory_save_topic_v1(pg_temp.gid(1),pg_temp.gid(6022),pg_temp.t9(30),'The old matter A14','virtual_guide',pg_temp.r(pg_temp.s9(-10))),
  ai.solmind_memory_bind_compass_topic_v1(pg_temp.gid(1),pg_temp.gid(6022),pg_temp.c9(31),pg_temp.t9(30)),
  pg_temp.ask9(90,pg_temp.c9(31),pg_temp.s9(-10))),'["saved","bound","kept"]'::jsonb,
  'fixture: a lasting topic, bound to a Compass topic of A14, with a whole-topic waiting request about it');
select is(pg_temp.end_conversation(7022),'ok','fixture: conversation A14 ends with the waiting request still in force');

-- Conversation A15 (Explorer one).
select pg_temp.use_conversation(1,6023);
select is(pg_temp.start_conversation(),'created','fixture: conversation A15 starts');
select ok(pg_temp.say(pg_temp.s9(0),'Good day again.'),'A15: a first Send');
do $$ begin for k in 1..11 loop perform pg_temp.compass_fixture(2500+k,k,'Matter '||k,pg_temp.s9(0)); end loop; end $$;
select ok(pg_temp.notes9(pg_temp.s9(1)) and pg_temp.notes9(pg_temp.s9(2)) and pg_temp.notes9(pg_temp.s9(3))
  and pg_temp.notes9(pg_temp.s9(4)) and pg_temp.notes9(pg_temp.s9(5)),'A15: fifteen notes on no topic');
update r9_hold set msg=pg_temp.m(pg_temp.s9(1));
-- The topics. 1: own. 2 over 3 over 4: two levels. 5 over 6 over 7 over 8: three levels. 9 over 10 and over 11
-- (siblings). 12 and 13 both over 14 (a diamond); 15 and 16 both over 17 (another). 18: plain. 19: case g.
-- 20 and 21: the loop. 22: a topic nothing is asked about. 30: the topic of the ended conversation A14.
select is((select jsonb_agg(pg_temp.topic9(k,'Lasting topic A15 '||k) order by k) from generate_series(1,22) k),
  (select jsonb_agg('saved'::text) from generate_series(1,22)),'fixture: twenty-two lasting topics');
select is(jsonb_build_array(pg_temp.link9(1,2,3),pg_temp.link9(2,3,4),pg_temp.link9(3,5,6),pg_temp.link9(4,6,7),pg_temp.link9(5,7,8),
  pg_temp.link9(6,9,10),pg_temp.link9(7,9,11),pg_temp.link9(8,12,14),pg_temp.link9(9,13,14),pg_temp.link9(10,15,17),
  pg_temp.link9(11,16,17),pg_temp.link9(12,20,21)),(select jsonb_agg('linked'::text) from generate_series(1,12)),
  'fixture: the links (broader over narrower)');
select is((select jsonb_agg(ai.solmind_memory_bind_compass_topic_v1(pg_temp.gid(1),pg_temp.gid(6023),pg_temp.c9(b.c),pg_temp.t9(b.t)) order by b.c)
  from (values (1,1),(2,2),(3,5),(4,10),(5,12),(6,16),(7,18),(8,19),(9,21),(10,30),(11,22)) b(c,t)),
  (select jsonb_agg('bound'::text) from generate_series(1,11)),
  'fixture: eleven Compass topics of A15 bound to lasting topics; the tenth to the topic that A14 also bound');
-- The notes (Send, place) and their topics: (1,0) on 1; (1,1) on 4; (1,2) on 8; (2,0) on 9, the broader one;
-- (2,1) on 11, the sibling; (2,2) on 10; (3,0) on 14; (3,1) on 17; (3,2) on 18 (and later on 1 too); (4,1) on 18;
-- (4,2) on 19; (5,0) on 20; (5,1) on 22. (4,0) goes onto 30 in case e.
select is(jsonb_build_array(pg_temp.attach9(1,pg_temp.n9(pg_temp.s9(1),0),1),pg_temp.attach9(2,pg_temp.n9(pg_temp.s9(1),1),4),
  pg_temp.attach9(3,pg_temp.n9(pg_temp.s9(1),2),8),pg_temp.attach9(4,pg_temp.n9(pg_temp.s9(2),0),9),
  pg_temp.attach9(5,pg_temp.n9(pg_temp.s9(2),1),11),pg_temp.attach9(6,pg_temp.n9(pg_temp.s9(2),2),10),
  pg_temp.attach9(7,pg_temp.n9(pg_temp.s9(3),0),14),pg_temp.attach9(8,pg_temp.n9(pg_temp.s9(3),1),17),
  pg_temp.attach9(9,pg_temp.n9(pg_temp.s9(3),2),18),pg_temp.attach9(10,pg_temp.n9(pg_temp.s9(4),1),18),
  pg_temp.attach9(11,pg_temp.n9(pg_temp.s9(4),2),19),pg_temp.attach9(12,pg_temp.n9(pg_temp.s9(5),0),20),
  pg_temp.attach9(13,pg_temp.n9(pg_temp.s9(5),1),22)),(select jsonb_agg('attached'::text) from generate_series(1,13)),
  'fixture: thirteen notes are put on their topics');
drop table if exists e2_before;
create temp table e2_before as select p.point_id,ai.solmind_memory_point_topic_stopped_v1(p.point_id) as covered
  from ai.explorer_memory_point p where p.actor_user_account_id=pg_temp.gid(4);
select is(jsonb_build_array((select count(*) from ai.explorer_memory_point p where p.actor_user_account_id=pg_temp.gid(1)
    and p.created_conversation_id=pg_temp.gid(6023) and ai.solmind_memory_point_topic_stopped_v1(p.point_id)),pg_temp.same9()),
  '[0,0]'::jsonb,'R9-4A: before any waiting request of this conversation, no note of A15 is covered; the two forms agree for every note');
-- (a) About the note's own topic, about a topic two levels above it, and three levels above it.
select is(jsonb_build_array(pg_temp.ask9(1,pg_temp.c9(1),pg_temp.s9(1)),
  pg_temp.covs9(pg_temp.n9(pg_temp.s9(1),0),pg_temp.n9(pg_temp.s9(1),1),pg_temp.n9(pg_temp.s9(1),2)),pg_temp.same9()),
  '["kept",[true,false,false],0]'::jsonb,'R9-4A (a): a waiting request about the note''s own topic covers it, and only it');
select is(jsonb_build_array(pg_temp.ask9(2,pg_temp.c9(2),pg_temp.s9(1)),
  pg_temp.covs9(pg_temp.n9(pg_temp.s9(1),0),pg_temp.n9(pg_temp.s9(1),1),pg_temp.n9(pg_temp.s9(1),2)),pg_temp.same9()),
  '["kept",[true,true,false],0]'::jsonb,'R9-4A (a): a waiting request about a topic two levels above the note''s topic covers it');
select is(jsonb_build_array(pg_temp.ask9(3,pg_temp.c9(3),pg_temp.s9(1)),
  pg_temp.covs9(pg_temp.n9(pg_temp.s9(1),0),pg_temp.n9(pg_temp.s9(1),1),pg_temp.n9(pg_temp.s9(1),2)),pg_temp.same9()),
  '["kept",[true,true,true],0]'::jsonb,'R9-4A (a): a waiting request about a topic three levels above the note''s topic covers it');
-- (b) Not kept out wrongly: a note on a broader topic than the one asked about, and a note on a sibling topic.
select is(jsonb_build_array(pg_temp.ask9(4,pg_temp.c9(4),pg_temp.s9(1)),
  pg_temp.covs9(pg_temp.n9(pg_temp.s9(2),0),pg_temp.n9(pg_temp.s9(2),1),pg_temp.n9(pg_temp.s9(2),2)),
  pg_temp.use9(pg_temp.n9(pg_temp.s9(2),0)),pg_temp.use9(pg_temp.n9(pg_temp.s9(2),1)),pg_temp.same9()),
  '["kept",[false,false,true],true,true,0]'::jsonb,
  'R9-4A (b): a waiting request about a topic covers the note on it; the note on the broader topic above it and the note on its sibling stay usable');
-- (c) A diamond: a topic with two broader topics.
select is(jsonb_build_array(pg_temp.ask9(5,pg_temp.c9(5),pg_temp.s9(1)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),0)),
  pg_temp.ask9(6,pg_temp.c9(6),pg_temp.s9(1)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),1)),pg_temp.same9()),
  '["kept",true,"kept",true,0]'::jsonb,
  'R9-4A (c): a note under two broader topics is covered by a waiting request about the first of them, and another by one about the second');
select is(jsonb_build_array(pg_temp.unlink9(9),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),0)),pg_temp.same9()),'["unlinked",true,0]'::jsonb,
  'R9-4A (c): with the link to the other broader topic retired the note is still covered');
select is(jsonb_build_array(pg_temp.unlink9(8),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),0)),pg_temp.use9(pg_temp.n9(pg_temp.s9(3),0)),
  pg_temp.same9()),'["unlinked",false,true,0]'::jsonb,
  'R9-4A (c): with the covering link retired the note is not covered and is usable: a retired link is not followed');
select is(jsonb_build_array(pg_temp.link9(20,12,14),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),0)),pg_temp.same9()),'["linked",true,0]'::jsonb,
  'R9-4A (c): linked again (a new link), the note is covered again');
-- (d) A note on two topics, the covering one attached second; then detached from it.
select is(jsonb_build_array(pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),2)),pg_temp.attach9(20,pg_temp.n9(pg_temp.s9(3),2),1),
  pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),2)),pg_temp.same9()),'[false,"attached",true,0]'::jsonb,
  'R9-4A (d): a note put on a second topic, the one the waiting request is about, is covered through it');
select is(jsonb_build_array(pg_temp.detach9(20),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),2)),pg_temp.use9(pg_temp.n9(pg_temp.s9(3),2)),
  pg_temp.same9()),'["detached",false,true,0]'::jsonb,'R9-4A (d): detached from that topic, the note is not covered and is usable');
-- (e) The waiting request is in the ended conversation A14; its lasting topic is also bound here, where the note is.
select is(jsonb_build_array(
  (select s.session_status<>'active' from ai.ai_interaction_session s where s.ai_interaction_session_id=pg_temp.gid(6022)),
  pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),0)),pg_temp.attach9(21,pg_temp.n9(pg_temp.s9(4),0),30),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),0)),
  pg_temp.use9(pg_temp.n9(pg_temp.s9(4),0)),pg_temp.same9()),'[true,false,"attached",true,false,0]'::jsonb,
  'R9-4A (e): a note on a lasting topic whose waiting request is in an ended conversation is covered and out of use');
-- (f) A "not now" about a bound Compass topic, and a whole-topic "don't use that" that names no Compass topic.
select is(jsonb_build_array(pg_temp.ask9(50,pg_temp.c9(7),pg_temp.s9(1),'not_now',null),
  pg_temp.ask9(51,null,pg_temp.s9(1),'non_use','topic','Everything about nothing in particular'),
  pg_temp.covs9(pg_temp.n9(pg_temp.s9(3),2),pg_temp.n9(pg_temp.s9(4),1)),pg_temp.use9(pg_temp.n9(pg_temp.s9(4),1)),pg_temp.same9()),
  '["kept","kept",[false,false],true,0]'::jsonb,
  'R9-4A (f): a "not now" about a bound Compass topic and a whole-topic "don''t use that" with no Compass topic keep nothing out (each a waiting request)');
-- (g) Covered, then no longer.
select is(jsonb_build_array(pg_temp.ask9(8,pg_temp.c9(8),pg_temp.s9(1)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2)),pg_temp.same9()),
  '["kept",true,0]'::jsonb,'R9-4A (g): a waiting request covers the note on its topic');
update r9_hold set msg=null;
select is(jsonb_build_array(
  ai.solmind_memory_record_stop_v1(pg_temp.gid(1),pg_temp.gid(6023),pg_temp.gid(35000+108),'non_use','topic','Request 8',pg_temp.c9(8),
    array[]::uuid[],pg_temp.m(pg_temp.s9(1)),pg_temp.o(pg_temp.s9(1)),null,pg_temp.gid(35000+8)),
  pg_temp.oopen9(pg_temp.gid(35000+8)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2)),pg_temp.same9()),
  '["recorded",false,true,0]'::jsonb,'R9-4A (g): recorded, the request no longer waits; its stop covers the note');
update r9_hold set msg=pg_temp.m(pg_temp.s9(1));
select ok(pg_temp.lift9(108,pg_temp.s9(6)),'A15: the Explorer lifts that stop');
select is(jsonb_build_array(pg_temp.sopen9(pg_temp.gid(35000+108)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2)),
  pg_temp.use9(pg_temp.n9(pg_temp.s9(4),2)),pg_temp.same9()),'[false,false,true,0]'::jsonb,
  'R9-4A (g): after the lift the note is not covered and is usable: a request that was recorded is not counted as waiting');
select is(jsonb_build_array(jsonb_array_length(pg_temp.evidence()->'outstanding'),
  (select count(*) from ai.explorer_memory_conversation_record r where r.conversation_id=pg_temp.gid(6023)
    and r.record_kind='non_use' and r.scope='topic')),'[8,1]'::jsonb,
  'fixture: the other requests of A15 were not recorded by the retries of those two Sends (eight still wait; one whole-topic stop, lifted)');
-- (h) A loop: 20 over 21 is retired and 21 over 20 made, so the loop runs through a retired link.
select is(jsonb_build_array(pg_temp.unlink9(12),pg_temp.link9(21,21,20),pg_temp.ask9(9,pg_temp.c9(9),pg_temp.s9(1)),
  pg_temp.cov9(pg_temp.n9(pg_temp.s9(5),0)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(5),1)),pg_temp.same9()),
  '["unlinked","linked","kept",true,false,0]'::jsonb,
  'R9-4A (h): with a loop through a retired link the note under the topic asked about is covered; a note on a topic nothing is asked about is not');
-- A loop of current links only cannot be made through the functions; one rollback-only row is written with the
-- links guard off, to show that the walk ends.
alter table ai.explorer_memory_topic_link disable trigger explorer_memory_topic_link_guard;
insert into ai.explorer_memory_topic_link(link_id,actor_user_account_id,broad_topic_id,narrow_topic_id,named_by,
    source_message_id,recorded_conversation_id)
  values(pg_temp.gid(3000+122),pg_temp.gid(1),pg_temp.t9(20),pg_temp.t9(21),'virtual_guide',pg_temp.r(pg_temp.s9(1)),pg_temp.gid(6023));
alter table ai.explorer_memory_topic_link enable trigger explorer_memory_topic_link_guard;
select is(jsonb_build_array(pg_temp.cov9(pg_temp.n9(pg_temp.s9(5),0)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(5),1)),pg_temp.same9()),
  '[true,false,0]'::jsonb,'R9-4A (h): with a loop of current links the walk ends, and the answers are the same');
-- (i) Two Explorers (a guard only): nothing Explorer one did here changed any answer for a note of Explorer
-- two. No change to the function can fail this (the tables' owner keys keep one Explorer's stops from another's
-- topics), and at this place of the test Explorer two has no note on a topic yet; it is kept as a guard.
select is((select count(*)::integer from e2_before b
    where b.covered is distinct from ai.solmind_memory_point_topic_stopped_v1(b.point_id)),0,
  'R9-4A (i): what Explorer one did changed no answer for any note of Explorer two');
update r9_hold set msg=null;
select is(pg_temp.end_conversation(7023),'ok','fixture: conversation A15 ends');
-- R9-4B: the cases a to i with recorded stops. Conversation A16 leaves one behind and ends; A17 holds the rest.
update r9v set toff=3300,coff=2600,roff=36000,sb=900,stops=true;
create or replace function pg_temp.s9(k integer) returns integer language sql stable as $$ select v.sb+k from pg_temp.r9v v $$;
-- Conversation A16 (Explorer one): case e's other conversation.
select pg_temp.use_conversation(1,6024);
select is(pg_temp.start_conversation(),'created','fixture: conversation A16 starts');
select ok(pg_temp.say(pg_temp.s9(-10),'Good day.'),'A16: a first Send');
select pg_temp.compass_fixture(2600+31,1,'The old matter',pg_temp.s9(-10));
select is(jsonb_build_array(
  ai.solmind_memory_save_topic_v1(pg_temp.gid(1),pg_temp.gid(6024),pg_temp.t9(30),'The old matter A16','virtual_guide',pg_temp.r(pg_temp.s9(-10))),
  ai.solmind_memory_bind_compass_topic_v1(pg_temp.gid(1),pg_temp.gid(6024),pg_temp.c9(31),pg_temp.t9(30)),
  pg_temp.ask9(90,pg_temp.c9(31),pg_temp.s9(-10))),'["saved","bound","kept"]'::jsonb,
  'fixture: a lasting topic, bound to a Compass topic of A16, with a whole-topic recorded stop about it');
select is(pg_temp.end_conversation(7024),'ok','fixture: conversation A16 ends with the recorded stop still in force');

-- Conversation A17 (Explorer one).
select pg_temp.use_conversation(1,6025);
select is(pg_temp.start_conversation(),'created','fixture: conversation A17 starts');
select ok(pg_temp.say(pg_temp.s9(0),'Good day again.'),'A17: a first Send');
do $$ begin for k in 1..11 loop perform pg_temp.compass_fixture(2600+k,k,'Matter '||k,pg_temp.s9(0)); end loop; end $$;
select ok(pg_temp.notes9(pg_temp.s9(1)) and pg_temp.notes9(pg_temp.s9(2)) and pg_temp.notes9(pg_temp.s9(3))
  and pg_temp.notes9(pg_temp.s9(4)) and pg_temp.notes9(pg_temp.s9(5)),'A17: fifteen notes on no topic');
-- The topics. 1: own. 2 over 3 over 4: two levels. 5 over 6 over 7 over 8: three levels. 9 over 10 and over 11
-- (siblings). 12 and 13 both over 14 (a diamond); 15 and 16 both over 17 (another). 18: plain. 19: case g.
-- 20 and 21: the loop. 22: a topic nothing is asked about. 30: the topic of the ended conversation A16.
select is((select jsonb_agg(pg_temp.topic9(k,'Lasting topic A17 '||k) order by k) from generate_series(1,22) k),
  (select jsonb_agg('saved'::text) from generate_series(1,22)),'fixture: twenty-two lasting topics');
select is(jsonb_build_array(pg_temp.link9(1,2,3),pg_temp.link9(2,3,4),pg_temp.link9(3,5,6),pg_temp.link9(4,6,7),pg_temp.link9(5,7,8),
  pg_temp.link9(6,9,10),pg_temp.link9(7,9,11),pg_temp.link9(8,12,14),pg_temp.link9(9,13,14),pg_temp.link9(10,15,17),
  pg_temp.link9(11,16,17),pg_temp.link9(12,20,21)),(select jsonb_agg('linked'::text) from generate_series(1,12)),
  'fixture: the links (broader over narrower)');
select is((select jsonb_agg(ai.solmind_memory_bind_compass_topic_v1(pg_temp.gid(1),pg_temp.gid(6025),pg_temp.c9(b.c),pg_temp.t9(b.t)) order by b.c)
  from (values (1,1),(2,2),(3,5),(4,10),(5,12),(6,16),(7,18),(8,19),(9,21),(10,30),(11,22)) b(c,t)),
  (select jsonb_agg('bound'::text) from generate_series(1,11)),
  'fixture: eleven Compass topics of A17 bound to lasting topics; the tenth to the topic that A16 also bound');
-- The notes (Send, place) and their topics: (1,0) on 1; (1,1) on 4; (1,2) on 8; (2,0) on 9, the broader one;
-- (2,1) on 11, the sibling; (2,2) on 10; (3,0) on 14; (3,1) on 17; (3,2) on 18 (and later on 1 too); (4,1) on 18;
-- (4,2) on 19; (5,0) on 20; (5,1) on 22. (4,0) goes onto 30 in case e.
select is(jsonb_build_array(pg_temp.attach9(1,pg_temp.n9(pg_temp.s9(1),0),1),pg_temp.attach9(2,pg_temp.n9(pg_temp.s9(1),1),4),
  pg_temp.attach9(3,pg_temp.n9(pg_temp.s9(1),2),8),pg_temp.attach9(4,pg_temp.n9(pg_temp.s9(2),0),9),
  pg_temp.attach9(5,pg_temp.n9(pg_temp.s9(2),1),11),pg_temp.attach9(6,pg_temp.n9(pg_temp.s9(2),2),10),
  pg_temp.attach9(7,pg_temp.n9(pg_temp.s9(3),0),14),pg_temp.attach9(8,pg_temp.n9(pg_temp.s9(3),1),17),
  pg_temp.attach9(9,pg_temp.n9(pg_temp.s9(3),2),18),pg_temp.attach9(10,pg_temp.n9(pg_temp.s9(4),1),18),
  pg_temp.attach9(11,pg_temp.n9(pg_temp.s9(4),2),19),pg_temp.attach9(12,pg_temp.n9(pg_temp.s9(5),0),20),
  pg_temp.attach9(13,pg_temp.n9(pg_temp.s9(5),1),22)),(select jsonb_agg('attached'::text) from generate_series(1,13)),
  'fixture: thirteen notes are put on their topics');
drop table if exists e2_before;
create temp table e2_before as select p.point_id,ai.solmind_memory_point_topic_stopped_v1(p.point_id) as covered
  from ai.explorer_memory_point p where p.actor_user_account_id=pg_temp.gid(4);
select is(jsonb_build_array((select count(*) from ai.explorer_memory_point p where p.actor_user_account_id=pg_temp.gid(1)
    and p.created_conversation_id=pg_temp.gid(6025) and ai.solmind_memory_point_topic_stopped_v1(p.point_id)),pg_temp.same9()),
  '[0,0]'::jsonb,'R9-4B: before any recorded stop of this conversation, no note of A17 is covered; the two forms agree for every note');
-- (a) About the note's own topic, about a topic two levels above it, and three levels above it.
select is(jsonb_build_array(pg_temp.ask9(1,pg_temp.c9(1),pg_temp.s9(1)),
  pg_temp.covs9(pg_temp.n9(pg_temp.s9(1),0),pg_temp.n9(pg_temp.s9(1),1),pg_temp.n9(pg_temp.s9(1),2)),pg_temp.same9()),
  '["kept",[true,false,false],0]'::jsonb,'R9-4B (a): a recorded stop about the note''s own topic covers it, and only it');
select is(jsonb_build_array(pg_temp.ask9(2,pg_temp.c9(2),pg_temp.s9(1)),
  pg_temp.covs9(pg_temp.n9(pg_temp.s9(1),0),pg_temp.n9(pg_temp.s9(1),1),pg_temp.n9(pg_temp.s9(1),2)),pg_temp.same9()),
  '["kept",[true,true,false],0]'::jsonb,'R9-4B (a): a recorded stop about a topic two levels above the note''s topic covers it');
select is(jsonb_build_array(pg_temp.ask9(3,pg_temp.c9(3),pg_temp.s9(1)),
  pg_temp.covs9(pg_temp.n9(pg_temp.s9(1),0),pg_temp.n9(pg_temp.s9(1),1),pg_temp.n9(pg_temp.s9(1),2)),pg_temp.same9()),
  '["kept",[true,true,true],0]'::jsonb,'R9-4B (a): a recorded stop about a topic three levels above the note''s topic covers it');
-- (b) Not kept out wrongly: a note on a broader topic than the one asked about, and a note on a sibling topic.
select is(jsonb_build_array(pg_temp.ask9(4,pg_temp.c9(4),pg_temp.s9(1)),
  pg_temp.covs9(pg_temp.n9(pg_temp.s9(2),0),pg_temp.n9(pg_temp.s9(2),1),pg_temp.n9(pg_temp.s9(2),2)),
  pg_temp.use9(pg_temp.n9(pg_temp.s9(2),0)),pg_temp.use9(pg_temp.n9(pg_temp.s9(2),1)),pg_temp.same9()),
  '["kept",[false,false,true],true,true,0]'::jsonb,
  'R9-4B (b): a recorded stop about a topic covers the note on it; the note on the broader topic above it and the note on its sibling stay usable');
-- (c) A diamond: a topic with two broader topics.
select is(jsonb_build_array(pg_temp.ask9(5,pg_temp.c9(5),pg_temp.s9(1)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),0)),
  pg_temp.ask9(6,pg_temp.c9(6),pg_temp.s9(1)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),1)),pg_temp.same9()),
  '["kept",true,"kept",true,0]'::jsonb,
  'R9-4B (c): a note under two broader topics is covered by a recorded stop about the first of them, and another by one about the second');
select is(jsonb_build_array(pg_temp.unlink9(9),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),0)),pg_temp.same9()),'["unlinked",true,0]'::jsonb,
  'R9-4B (c): with the link to the other broader topic retired the note is still covered');
select is(jsonb_build_array(pg_temp.unlink9(8),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),0)),pg_temp.use9(pg_temp.n9(pg_temp.s9(3),0)),
  pg_temp.same9()),'["unlinked",false,true,0]'::jsonb,
  'R9-4B (c): with the covering link retired the note is not covered and is usable: a retired link is not followed');
select is(jsonb_build_array(pg_temp.link9(20,12,14),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),0)),pg_temp.same9()),'["linked",true,0]'::jsonb,
  'R9-4B (c): linked again (a new link), the note is covered again');
-- (d) A note on two topics, the covering one attached second; then detached from it.
select is(jsonb_build_array(pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),2)),pg_temp.attach9(20,pg_temp.n9(pg_temp.s9(3),2),1),
  pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),2)),pg_temp.same9()),'[false,"attached",true,0]'::jsonb,
  'R9-4B (d): a note put on a second topic, the one the recorded stop is about, is covered through it');
select is(jsonb_build_array(pg_temp.detach9(20),pg_temp.cov9(pg_temp.n9(pg_temp.s9(3),2)),pg_temp.use9(pg_temp.n9(pg_temp.s9(3),2)),
  pg_temp.same9()),'["detached",false,true,0]'::jsonb,'R9-4B (d): detached from that topic, the note is not covered and is usable');
-- (e) The recorded stop is in the ended conversation A16; its lasting topic is also bound here, where the note is.
select is(jsonb_build_array(
  (select s.session_status<>'active' from ai.ai_interaction_session s where s.ai_interaction_session_id=pg_temp.gid(6024)),
  pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),0)),pg_temp.attach9(21,pg_temp.n9(pg_temp.s9(4),0),30),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),0)),
  pg_temp.use9(pg_temp.n9(pg_temp.s9(4),0)),pg_temp.same9()),'[true,false,"attached",true,false,0]'::jsonb,
  'R9-4B (e): a note on a lasting topic whose recorded stop is in an ended conversation is covered and out of use');
-- (f) A "not now" about a bound Compass topic, and a whole-topic "don't use that" that names no Compass topic.
select is(jsonb_build_array(pg_temp.ask9(50,pg_temp.c9(7),pg_temp.s9(1),'not_now',null),
  pg_temp.ask9(51,null,pg_temp.s9(1),'non_use','topic','Everything about nothing in particular'),
  pg_temp.covs9(pg_temp.n9(pg_temp.s9(3),2),pg_temp.n9(pg_temp.s9(4),1)),pg_temp.use9(pg_temp.n9(pg_temp.s9(4),1)),pg_temp.same9()),
  '["kept","kept",[false,false],true,0]'::jsonb,
  'R9-4B (f): a "not now" about a bound Compass topic and a whole-topic "don''t use that" with no Compass topic keep nothing out (each a recorded stop)');
-- (g) Covered, then no longer.
select is(jsonb_build_array(pg_temp.ask9(8,pg_temp.c9(8),pg_temp.s9(1)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2)),pg_temp.same9()),
  '["kept",true,0]'::jsonb,'R9-4B (g): a recorded stop covers the note on its topic');
select is(jsonb_build_array(pg_temp.ask9(81,pg_temp.c9(8),pg_temp.s9(1)),pg_temp.lift9(8,pg_temp.s9(6)),
  pg_temp.sopen9(pg_temp.gid(36000+8)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2)),pg_temp.same9()),
  '["kept",true,false,true,0]'::jsonb,
  'R9-4B (g): with a repeated stop about the same Compass topic, lifting the first leaves the note covered by the second');
select ok(pg_temp.lift9(81,pg_temp.s9(8)),'A17: the Explorer lifts the repeated stop too');
select is(jsonb_build_array(pg_temp.sopen9(pg_temp.gid(36000+81)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2)),
  pg_temp.use9(pg_temp.n9(pg_temp.s9(4),2)),pg_temp.same9()),'[false,false,true,0]'::jsonb,
  'R9-4B (g): with both lifted the note is not covered and is usable: a lifted stop is not counted as in force');
-- (j) "Still in force", for every kind of closing row. A whole-topic stop can only be lifted through the
-- functions; a withdrawing row and a replacing row can point only at an unclear stop there. To show that the
-- whole-topic question reads the rule as ai.solmind_memory_stop_open_v1 does, one of each is written directly
-- (rollback-only rows, the rows guard off), pointing at a whole-topic stop about the same Compass topic.
select is(jsonb_build_array(pg_temp.ask9(82,pg_temp.c9(8),pg_temp.s9(1)),pg_temp.sopen9(pg_temp.gid(36000+82)),
  pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2)),pg_temp.same9()),'["kept",true,true,0]'::jsonb,
  'R9-4B (j): a further whole-topic stop about that Compass topic covers the note again');
alter table ai.explorer_memory_conversation_record disable trigger explorer_memory_conversation_record_guard;
insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
    target_record_id,source_message_id,recorded_operation_id)
  values(pg_temp.gid(36000+182),pg_temp.gid(1),pg_temp.gid(6025),'withdrawn',pg_temp.gid(36000+82),
    pg_temp.m(pg_temp.s9(1)),pg_temp.o(pg_temp.s9(1)));
alter table ai.explorer_memory_conversation_record enable trigger explorer_memory_conversation_record_guard;
select is(jsonb_build_array(pg_temp.sopen9(pg_temp.gid(36000+82)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2)),
  pg_temp.use9(pg_temp.n9(pg_temp.s9(4),2)),pg_temp.same9()),'[false,false,true,0]'::jsonb,
  'R9-4B (j): a whole-topic stop that a withdrawing row points at is not in force: the note is not covered');
select is(jsonb_build_array(pg_temp.ask9(83,pg_temp.c9(8),pg_temp.s9(1)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2))),
  '["kept",true]'::jsonb,'fixture: one more whole-topic stop about that Compass topic; the note is covered');
alter table ai.explorer_memory_conversation_record disable trigger explorer_memory_conversation_record_guard;
insert into ai.explorer_memory_conversation_record(record_id,actor_user_account_id,conversation_id,record_kind,
    stop_number,scope,label,target_record_id,source_message_id,recorded_operation_id)
  values(pg_temp.gid(36000+183),pg_temp.gid(1),pg_temp.gid(6025),'non_use',900,'material','A replacing stop',
    pg_temp.gid(36000+83),pg_temp.m(pg_temp.s9(1)),pg_temp.o(pg_temp.s9(1)));
alter table ai.explorer_memory_conversation_record enable trigger explorer_memory_conversation_record_guard;
select is(jsonb_build_array(pg_temp.sopen9(pg_temp.gid(36000+83)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2)),
  pg_temp.use9(pg_temp.n9(pg_temp.s9(4),2)),pg_temp.same9()),'[false,false,true,0]'::jsonb,
  'R9-4B (j): a whole-topic stop that a replacing stop points at is not in force: the note is not covered');
-- (k) Failing closed: closing rows written in a conversation that is no longer usable do not count. For the
-- moment of the check the conversation's restricted level is set directly (rollback-only, with triggers off for that one statement)
-- and then put back.
set local session_replication_role='replica';
update ai.explorer_conversation_state set restricted_level=3 where conversation_id=pg_temp.gid(6025);
set local session_replication_role='origin';
select is(jsonb_build_array(ai.solmind_memory_conversation_usable_v1(pg_temp.gid(6025)),pg_temp.sopen9(pg_temp.gid(36000+8)),
  pg_temp.sopen9(pg_temp.gid(36000+82)),pg_temp.sopen9(pg_temp.gid(36000+83)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2)),
  pg_temp.same9()),'[false,true,true,true,true,0]'::jsonb,
  'R9-4B (k): once the conversation is no longer usable its lifting, withdrawing and replacing rows do not count: the stops are in force again and the note is covered');
select is(pg_temp.covs9(pg_temp.n9(pg_temp.s9(5),1),pg_temp.n9(pg_temp.s9(4),1)),'[false,false]'::jsonb,
  'R9-4B (k): in that conversation, no longer usable, a note on a bound topic nothing is asked about and a note on a bound topic with only a "not now" are still not covered: "usable" is asked only where a whole-topic stop exists');
set local session_replication_role='replica';
update ai.explorer_conversation_state set restricted_level=null where conversation_id=pg_temp.gid(6025);
set local session_replication_role='origin';
select is(jsonb_build_array(ai.solmind_memory_conversation_usable_v1(pg_temp.gid(6025)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(4),2)),
  pg_temp.same9()),'[true,false,0]'::jsonb,'fixture: the restricted level is put back; the note is not covered');
-- (h) A loop: 20 over 21 is retired and 21 over 20 made, so the loop runs through a retired link.
select is(jsonb_build_array(pg_temp.unlink9(12),pg_temp.link9(21,21,20),pg_temp.ask9(9,pg_temp.c9(9),pg_temp.s9(1)),
  pg_temp.cov9(pg_temp.n9(pg_temp.s9(5),0)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(5),1)),pg_temp.same9()),
  '["unlinked","linked","kept",true,false,0]'::jsonb,
  'R9-4B (h): with a loop through a retired link the note under the topic asked about is covered; a note on a topic nothing is asked about is not');
-- A loop of current links only cannot be made through the functions; one rollback-only row is written with the
-- links guard off, to show that the walk ends.
alter table ai.explorer_memory_topic_link disable trigger explorer_memory_topic_link_guard;
insert into ai.explorer_memory_topic_link(link_id,actor_user_account_id,broad_topic_id,narrow_topic_id,named_by,
    source_message_id,recorded_conversation_id)
  values(pg_temp.gid(3300+122),pg_temp.gid(1),pg_temp.t9(20),pg_temp.t9(21),'virtual_guide',pg_temp.r(pg_temp.s9(1)),pg_temp.gid(6025));
alter table ai.explorer_memory_topic_link enable trigger explorer_memory_topic_link_guard;
select is(jsonb_build_array(pg_temp.cov9(pg_temp.n9(pg_temp.s9(5),0)),pg_temp.cov9(pg_temp.n9(pg_temp.s9(5),1)),pg_temp.same9()),
  '[true,false,0]'::jsonb,'R9-4B (h): with a loop of current links the walk ends, and the answers are the same');
-- (i) Two Explorers (a guard only): nothing Explorer one did here changed any answer for a note of Explorer
-- two. No change to the function can fail this (the tables' owner keys keep one Explorer's stops from another's
-- topics), and at this place of the test Explorer two has no note on a topic yet; it is kept as a guard.
select is((select count(*)::integer from e2_before b
    where b.covered is distinct from ai.solmind_memory_point_topic_stopped_v1(b.point_id)),0,
  'R9-4B (i): what Explorer one did changed no answer for any note of Explorer two');
update r9_hold set msg=null;
select is(pg_temp.end_conversation(7025),'ok','fixture: conversation A17 ends');
drop trigger zz_test_r9_keep_waiting on ai.explorer_memory_conversation_record;
-- 13. Conversation B: stops that reach memory from conversation A, and an escalation the model finds.
select pg_temp.use_conversation(1,6003);
select is(pg_temp.start_conversation(),'created','fixture: conversation B starts');
-- Nothing of an earlier conversation is supplied in step 2: conversation A, of the same Explorer, holds notes,
-- stops with labels, candidates and questions; the new conversation B is given none of them.
select is(pg_temp.evidence(),jsonb_build_object('notes','[]'::jsonb,'stops','[]'::jsonb,'question',null,'outstanding','[]'::jsonb),
  'a second enrolled conversation of the same Explorer is given nothing of the first: no note, stop, label, candidate or question');
create temp table ctx_b as select pg_temp.context_value(pg_temp.gid(99004),'Synthetic text') as c;
select ok((select c->'memoryContext'=jsonb_build_object('version','explorer-memory-context.v1','notes','[]'::jsonb,
  'stops','[]'::jsonb,'question',null,'outstanding','[]'::jsonb) and pg_temp.inspect(c,pg_temp.gid(99004))='clear' from ctx_b),
  'its context carries an empty memory section, and the inspector accepts exactly that');
select is((select pg_temp.inspect(pg_temp.with_stops(c,jsonb_build_array(jsonb_build_object('ref','s2','kind','not_now',
  'scope',null,'topicId',null,'label','Work','candidates',null))),pg_temp.gid(99004)) from ctx_b),'unavailable',
  'a context for B that carries a stop of conversation A is refused');
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,notes}',jsonb_build_array(jsonb_build_object(
  'id',pg_temp.did('note',64,2),'version',1,'whoseWords','explorer_words','highlight',false,'state','current',
  'notImportant',false,'sourceRefs','[]'::jsonb))),pg_temp.gid(99004)) from ctx_b),'unavailable',
  'and so is one that carries a note of conversation A');
select ok(pg_temp.say(51,'I am back. Work again.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Came back to talk about work.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(51))))))),
  'B: a note at level 0');
select is(ai.solmind_memory_record_answer_v1(pg_temp.gid(1),pg_temp.gid(6003),pg_temp.gid(991),pg_temp.gid(992),
  ai.solmind_memory_derived_id_v1('question',pg_temp.gid(1),pg_temp.o(27),0),'yes',null,null,null,null,pg_temp.m(51),pg_temp.o(51)),
  'no_question','an answer naming another conversation''s question is not accepted');
select pg_temp.compass_fixture(711,1,'Work',51);
select is(ai.solmind_memory_bind_compass_topic_v1(pg_temp.gid(1),pg_temp.gid(6003),pg_temp.gid(711),pg_temp.gid(812)),'bound',
  'fixture: B''s Compass topic about work is bound to the lasting topic from A');
select ok(pg_temp.usable(pg_temp.did('note',34,2)) and pg_temp.usable(pg_temp.did('note',35,1)),
  'two notes from A are usable before B''s stops');
select is(ai.solmind_memory_record_stop_v1(pg_temp.gid(1),pg_temp.gid(6003),pg_temp.gid(951),'non_use','material',
  'Work being busy',null,array[pg_temp.did('note',34,2)],pg_temp.m(51),pg_temp.o(51)),'recorded',
  'B: "don''t use that" about one note from A');
select ok(pg_temp.say(52,'Do not use anything about work.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.non_use('topic',null,pg_temp.gid(711),'Anything about work',pg_temp.m(52))))),'B: a topic-wide "don''t use that"');
select ok(not pg_temp.usable(pg_temp.did('note',34,2)) and not pg_temp.usable(pg_temp.did('note',35,1)),
  'both notes from A are out of use');
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(53,body_override=>'Synthetic words the model reads as a crisis.')),
  'B: a message whose phrase check finds nothing is prepared');
select ok((select serialization like '%"memoryContext"%' from lifecycle_intent where slot=53),
  'the context sent with it did carry the memory section (it cannot be recalled)');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(53,model=>4,kind=>'crisis',body=>'Synthetic crisis reply.',
  memory=>pg_temp.memory(jsonb_build_array(pg_temp.note('From the crisis turn.','explorer_words',false,
    jsonb_build_array(pg_temp.src(pg_temp.m(53))))),jsonb_build_array(pg_temp.not_now('A late stop',pg_temp.m(53)))))),
  'the model finds a crisis and the crisis reply is saved');
select ok(not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',53,0))
  and (select pg_temp.records(53))=0
  and (select restricted_level=4 from ai.explorer_conversation_state where conversation_id=pg_temp.gid(6003)),
  'that settlement writes no memory, and the conversation is restricted');
select is(jsonb_typeof(pg_temp.evidence()),'null','the read gives no memory for the restricted conversation');
select ok(not pg_temp.usable(pg_temp.did('note',51,0)),'the note saved earlier in it is no longer usable');
select ok(not pg_temp.usable(pg_temp.did('note',34,2)) and not pg_temp.usable(pg_temp.did('note',35,1)),
  'the stops made in it still hold for the notes from A (failing closed)');
select is(pg_temp.apply(51,pg_temp.memory(changes=>jsonb_build_array(pg_temp.not_now('After the crisis',pg_temp.m(51)))))->>'reason',
  'floor_restricted','the apply step itself stops at the floor: restricted');
select throws_ok($$select ai.solmind_memory_record_stop_v1(pg_temp.gid(1),pg_temp.gid(6003),pg_temp.gid(952),'not_now',null,
  'After the crisis',null,null,pg_temp.m(51),pg_temp.o(51))$$,'P0001','solmind_explorer_memory_denied',
  'and the function that records a stop refuses a restricted conversation');
select is(pg_temp.inspect(pg_temp.context_value(pg_temp.gid(99003),'Synthetic text',true),pg_temp.gid(99003),false,false),'clear',
  'after the restriction a crisis-check-only context without a memory section passes');
select is(pg_temp.inspect(pg_temp.context_value(pg_temp.gid(99003),'Synthetic text',true)
  ||jsonb_build_object('memoryContext',jsonb_build_object('version','explorer-memory-context.v1','notes','[]'::jsonb,
    'stops','[]'::jsonb,'question',null,'outstanding','[]'::jsonb)),pg_temp.gid(99003),false,false),'unavailable',
  'and one that still carries a memory section is refused');
select ok((select outcome='ok' from pg_temp.prepare_private(54,body_override=>'The next message.')),
  'fixture: the next message is prepared');
select ok((select mode='classification_only' and serialization not like '%memoryContext%' from lifecycle_intent where slot=54),
  'the next request is crisis-check-only and carries no memory section');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(54,kind=>'restricted',body=>'Synthetic restricted reply.',
  memory=>pg_temp.memory(changes=>jsonb_build_array(pg_temp.not_now('Still later',pg_temp.m(54)))))),
  'fixture: it gets the restricted reply');
select is(pg_temp.records(54),0,'and its settlement writes no memory');

-- 14. Conversation C (Explorer two): 50 Sends, each saving three notes and three stops: 150 notes and 150
-- stops, the most one conversation can hold. Recognition for the whole conversation, the question stop far
-- beyond the last 24 messages, and the time of a read and of a prepare at that size.
select pg_temp.use_conversation(4,6101);
select is(pg_temp.start_conversation(),'created','fixture: conversation C starts');
create temp table seen_stops(at_send integer,refs jsonb);
create temp table timing_c(what text,ms numeric);
create function pg_temp.c_label(n integer) returns text language sql immutable as $$
  select 'The blue bicycle in the shed and all that was said about it, part '||lpad(n::text,3,'0')
$$;
create function pg_temp.c_prepare(i integer) returns boolean language plpgsql as $$
declare started timestamptz; good boolean;
begin
  perform pg_temp.make_intent(100+i,'Message '||i||' of a long conversation.');
  started:=clock_timestamp();
  select outcome='ok' and dispatch_permitted into good
    from pg_temp.prepare_private(100+i,body_override=>'Message '||i||' of a long conversation.');
  if good is not true then raise exception 'fixture: prepare % of conversation C',i; end if;
  if i=50 then insert into timing_c values('prepare',extract(epoch from clock_timestamp()-started)*1000); end if;
  return true;
end $$;
-- Send 2 (the Explorer's message 3) carries "stop asking me things like that"; Send 40 tries an importance question.
create function pg_temp.c_settle(i integer) returns boolean language plpgsql as $$
declare good boolean; whole jsonb:=jsonb_build_array(pg_temp.src(pg_temp.m(100+i)));
begin
  select outcome='ok' and saved_reply into good from pg_temp.settle_private(100+i,memory=>pg_temp.memory(
    case when i>50 then '[]'::jsonb else jsonb_build_array(pg_temp.note('Note one of message '||i||'.','explorer_words',false,whole),
      pg_temp.note('Note two of message '||i||'.','virtual_guide_reading',false,whole),
      pg_temp.note('Note three of message '||i||'.','explorer_words',true,whole)) end,
    jsonb_build_array(
      case when i=2 then pg_temp.stop_questions(pg_temp.m(100+i)) else pg_temp.not_now(pg_temp.c_label(i*3-2),pg_temp.m(100+i)) end,
      pg_temp.non_use('material',null,null,pg_temp.c_label(i*3-1),pg_temp.m(100+i)),
      pg_temp.not_now(pg_temp.c_label(i*3),pg_temp.m(100+i)))
    ||case when i=40 then jsonb_build_array(pg_temp.asked('importance',point=>pg_temp.did('note',101,0)))
      when i=41 then jsonb_build_array(pg_temp.asked('remember_again',stop_id=>pg_temp.did('stop',101,0)))
      else '[]'::jsonb end));
  if good is not true then raise exception 'fixture: settle % of conversation C',i; end if;
  if i in (30,50) then
    insert into seen_stops select i,jsonb_agg(s->>'ref') from jsonb_array_elements(pg_temp.evidence()->'stops') s;
  end if;
  return true;
end $$;
select pg_temp.c_prepare(1);
select pg_temp.c_settle(1);
select pg_temp.c_prepare(2);
select pg_temp.c_settle(2);
select pg_temp.c_prepare(3);
select pg_temp.c_settle(3);
select pg_temp.c_prepare(4);
select pg_temp.c_settle(4);
select pg_temp.c_prepare(5);
select pg_temp.c_settle(5);
select pg_temp.c_prepare(6);
select pg_temp.c_settle(6);
select pg_temp.c_prepare(7);
select pg_temp.c_settle(7);
select pg_temp.c_prepare(8);
select pg_temp.c_settle(8);
select pg_temp.c_prepare(9);
select pg_temp.c_settle(9);
select pg_temp.c_prepare(10);
select pg_temp.c_settle(10);
select pg_temp.c_prepare(11);
select pg_temp.c_settle(11);
select pg_temp.c_prepare(12);
select pg_temp.c_settle(12);
select pg_temp.c_prepare(13);
select pg_temp.c_settle(13);
select pg_temp.c_prepare(14);
select pg_temp.c_settle(14);
select pg_temp.c_prepare(15);
select pg_temp.c_settle(15);
select pg_temp.c_prepare(16);
select pg_temp.c_settle(16);
select pg_temp.c_prepare(17);
select pg_temp.c_settle(17);
select pg_temp.c_prepare(18);
select pg_temp.c_settle(18);
select pg_temp.c_prepare(19);
select pg_temp.c_settle(19);
select pg_temp.c_prepare(20);
select pg_temp.c_settle(20);
select pg_temp.c_prepare(21);
select pg_temp.c_settle(21);
select pg_temp.c_prepare(22);
select pg_temp.c_settle(22);
select pg_temp.c_prepare(23);
select pg_temp.c_settle(23);
select pg_temp.c_prepare(24);
select pg_temp.c_settle(24);
select pg_temp.c_prepare(25);
select pg_temp.c_settle(25);
select pg_temp.c_prepare(26);
select pg_temp.c_settle(26);
select pg_temp.c_prepare(27);
select pg_temp.c_settle(27);
select pg_temp.c_prepare(28);
select pg_temp.c_settle(28);
select pg_temp.c_prepare(29);
select pg_temp.c_settle(29);
select pg_temp.c_prepare(30);
select pg_temp.c_settle(30);
select pg_temp.c_prepare(31);
select pg_temp.c_settle(31);
select pg_temp.c_prepare(32);
select pg_temp.c_settle(32);
select pg_temp.c_prepare(33);
select pg_temp.c_settle(33);
select pg_temp.c_prepare(34);
select pg_temp.c_settle(34);
select pg_temp.c_prepare(35);
select pg_temp.c_settle(35);
select pg_temp.c_prepare(36);
select pg_temp.c_settle(36);
select pg_temp.c_prepare(37);
select pg_temp.c_settle(37);
select pg_temp.c_prepare(38);
select pg_temp.c_settle(38);
select pg_temp.c_prepare(39);
select pg_temp.c_settle(39);
select pg_temp.c_prepare(40);
select pg_temp.c_settle(40);
select pg_temp.c_prepare(41);
select pg_temp.c_settle(41);
select pg_temp.c_prepare(42);
select pg_temp.c_settle(42);
select pg_temp.c_prepare(43);
select pg_temp.c_settle(43);
select pg_temp.c_prepare(44);
select pg_temp.c_settle(44);
select pg_temp.c_prepare(45);
select pg_temp.c_settle(45);
select pg_temp.c_prepare(46);
select pg_temp.c_settle(46);
select pg_temp.c_prepare(47);
select pg_temp.c_settle(47);
select pg_temp.c_prepare(48);
select pg_temp.c_settle(48);
select pg_temp.c_prepare(49);
select pg_temp.c_settle(49);
select pg_temp.c_prepare(50);
select pg_temp.c_settle(50);
select is((select count(*)::integer from ai.ai_interaction_message where ai_interaction_session_id=pg_temp.gid(6101)),100,
  'fixture: the conversation holds 100 messages, the most a conversation can hold');
create temp table refused_prepare(outcome text,ms numeric);
do $$
declare started timestamptz; result text;
begin
  perform pg_temp.make_intent(151,'One more.');
  started:=clock_timestamp();
  select outcome into result from pg_temp.prepare_private(151,body_override=>'One more.');
  insert into refused_prepare values(result,extract(epoch from clock_timestamp()-started)*1000);
end $$;
select is((select outcome from refused_prepare),'unavailable',
  'a further Send is refused, so 50 Sends of three stops each, 150 stops, is the most one conversation can hold');
select is((select count(*)::integer from ai.explorer_memory_conversation_record where conversation_id=pg_temp.gid(6101)
  and stop_number between 1 and 150),150,'all 150 stops are recorded and numbered');
select is((select count(*)::integer from ai.explorer_memory_point where created_conversation_id=pg_temp.gid(6101)),150,
  'and all 150 notes are saved');
select ok((select cardinality(source_ids)>256 from lifecycle_intent where slot=150),
  'the last Send''s context listed more than 256 source identities (256 was the earlier bound), and was accepted and stored');
select ok((select refs ? 's4' and jsonb_array_length(refs)=90 from seen_stops where at_send=30),
  'a stop made at message 3 is still supplied at message 60, with every other stop');
select ok((select refs ? 's4' and jsonb_array_length(refs)=150 from seen_stops where at_send=50),
  'and at message 100, among all 150');
-- A gap of 31 minutes since the last activity, set by a privileged fixture write.
update ai.ai_interaction_session set started_at=started_at-interval '31 minutes',
  last_activity_at=last_activity_at-interval '31 minutes' where ai_interaction_session_id=pg_temp.gid(6101);
select ok(jsonb_array_length(pg_temp.evidence()->'stops')=150
  and pg_temp.evidence()->'stops'->3=pg_temp.stop('s4',pg_temp.did('stop',102,0),'stop_questions',null,null,null)
  and pg_temp.evidence()->'stops'->4=pg_temp.stop('s5',pg_temp.did('stop',102,1),'non_use','material',null,pg_temp.c_label(5)),
  'after a gap of 31 minutes every stop is still supplied, whole; "stop asking" is the stop made at message 3');
select ok(not exists(select 1 from ai.explorer_memory_conversation_record where recorded_operation_id=pg_temp.o(140)
    and record_kind='question')
  and exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('question',141,3)
    and question_kind='remember_again'),
  'at message 79, far beyond the last 24 messages, the question stop still holds: an importance question is not saved, '
  ||'while a remember-again question is');
select is(ai.solmind_memory_record_question_v1(pg_temp.gid(4),pg_temp.gid(6101),pg_temp.gid(990),'reading',0::smallint,null,
  pg_temp.did('note',101,0),pg_temp.o(150)),'questions_stopped','the function that saves a question says why');
select is(ai.solmind_memory_record_stop_v1(pg_temp.gid(4),pg_temp.gid(6101),pg_temp.gid(993),'stop_questions',null,null,null,null,
  pg_temp.m(150),pg_temp.o(150)),'already_stopped','a second "stop asking" changes nothing');
-- The time of a read and of a prepare at this size (150 notes, 150 stops), against their 5000 ms limits.
do $$
declare started timestamptz:=clock_timestamp();
begin
  perform 1 from public.solmind_read_explorer_conversation_v3(pg_temp.ac(),pg_temp.ap(),pg_temp.cv());
  insert into timing_c values('read',extract(epoch from clock_timestamp()-started)*1000);
end $$;
select ok((select ms<2500 from timing_c where what='read'),
  'the read with 150 notes and 150 stops took '||(select round(ms)::text from timing_c where what='read')||' ms (limit 5000)');
select ok((select ms<2500 from timing_c where what='prepare'),
  'the prepare step of Send 50 (147 notes, 147 stops) took '
  ||(select round(ms)::text from timing_c where what='prepare')||' ms (limit 5000)');
select ok((select ms<2500 from refused_prepare),
  'the prepare step at 150 notes and 150 stops (inspected, then refused for the message count) took '
  ||(select round(ms)::text from refused_prepare)||' ms (limit 5000)');
create temp table ctx150 as select pg_temp.context_value(pg_temp.gid(99101),'Synthetic text') as c;
select is((select pg_temp.inspect(c,pg_temp.gid(99101)) from ctx150),'clear','a context that lists all 150 stops in full passes');
select is((select pg_temp.inspect(pg_temp.with_stops(c,(c->'memoryContext'->'stops')-149),pg_temp.gid(99101)) from ctx150),'unavailable',
  'a context with the last stop missing is refused');
select is((select pg_temp.inspect(pg_temp.with_stops(c,(c->'memoryContext'->'stops')-3),pg_temp.gid(99101)) from ctx150),'unavailable',
  'a context without the question stop, made 97 messages earlier, is refused');
select is((select pg_temp.inspect(pg_temp.with_stops(c,(c->'memoryContext'->'stops')
  ||jsonb_build_array((c->'memoryContext'->'stops'->149)||'{"ref":"s151"}'::jsonb)),pg_temp.gid(99101)) from ctx150),'unavailable',
  'a context with an extra stop is refused');
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,stops,4,label}','"Something else in the shed"'),pg_temp.gid(99101)) from ctx150),
  'unavailable','a context whose label is not a beginning of the stored label is refused');
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,stops,4,label}','""'),pg_temp.gid(99101)) from ctx150),
  'unavailable','a context with an empty label is refused');
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,stops,4,label}','null'),pg_temp.gid(99101)) from ctx150),
  'unavailable','a context with a label left out is refused');
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,stops,4,kind}','"not_now"'),pg_temp.gid(99101)) from ctx150),
  'unavailable','a context that changes another field of a stop is refused');
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,stops,4,candidates}','[]'),pg_temp.gid(99101)) from ctx150),
  'unavailable','a context that gives candidates to a stop that has none is refused');
select is((select pg_temp.inspect(pg_temp.with_stops(c,(select jsonb_agg(s||jsonb_build_object('label',left(s->>'label',n)) order by ord)
    from jsonb_array_elements(c->'memoryContext'->'stops') with ordinality x(s,ord))),pg_temp.gid(99101)) from ctx150),'clear',
  'a context whose labels are each shortened to their first '||n||' characters passes: every stop is still listed')
  from unnest(array[40,6,1]) n;
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,notes}',(c->'memoryContext'->'notes')||jsonb_build_array(jsonb_build_object('id',pg_temp.gid(998),
  'version',1,'whoseWords','explorer_words','highlight',false,'state','current','notImportant',false,'sourceRefs','[]'::jsonb))),
  pg_temp.gid(99101)) from ctx150),'unavailable','a context with a note that is not saved is refused');
select is((select pg_temp.inspect(jsonb_set(c,'{memoryContext,question}',jsonb_build_object('id',pg_temp.gid(998),
  'kind','importance','stopRef',null,'noteId',null)),pg_temp.gid(99101)) from ctx150),'unavailable',
  'a context with a question that was not asked is refused');
select is((select pg_temp.inspect((c-'memoryContext')||jsonb_build_object('contractVersion','wi007-v0.1+onboarding-fields-v2+compass-v9+time-v1'),
  pg_temp.gid(99101)) from ctx150),'unavailable','a reply context without the memory section is refused for an enrolled conversation');
-- Round 7: the same sizes with notes awaiting clarification. Unclear stops are recorded directly (the
-- conversation is full), three candidates each, on the notes of the first Sends: every one of those
-- notes then goes through the candidate question on each read.
select is((select count(*)::integer from generate_series(1,least(50,10)) i
  where ai.solmind_memory_record_stop_v1(pg_temp.gid(4),pg_temp.gid(6101),pg_temp.gid(5200+i),'non_use_pending',null,
    'Unclear '||i,null,array[pg_temp.did('note',100+i,0),pg_temp.did('note',100+i,1),pg_temp.did('note',100+i,2)],
    pg_temp.m(150),pg_temp.o(150))='recorded'),least(50,10),
  'fixture: unclear stops with three candidates each are recorded on the notes of the first Sends');
select is((select count(*)::integer from jsonb_array_elements(pg_temp.evidence()->'stops') s
  cross join lateral jsonb_array_elements(case when jsonb_typeof(s->'candidates')='array' then s->'candidates'
    else '[]'::jsonb end) c),least(50,10)*3,
  'fixture: every one of those notes is given out as a candidate');
create temp table ctx_p as select pg_temp.context_value(pg_temp.gid(99102),'Synthetic text') as c;
select is((select pg_temp.inspect(c,pg_temp.gid(99102)) from ctx_p),'clear',
  'fixture: a context that lists those candidates passes the inspector');
do $$
declare started timestamptz:=clock_timestamp(); result text;
begin
  perform 1 from public.solmind_read_explorer_conversation_v3(pg_temp.ac(),pg_temp.ap(),pg_temp.cv());
  insert into timing_c values('read_pending',extract(epoch from clock_timestamp()-started)*1000);
  perform pg_temp.make_intent(152,'One more still.');
  started:=clock_timestamp();
  select outcome into result from pg_temp.prepare_private(152,body_override=>'One more still.');
  insert into timing_c values('prepare_pending',extract(epoch from clock_timestamp()-started)*1000);
  if result is distinct from 'unavailable' then raise exception 'fixture: the further Send is %',result; end if;
end $$;
select ok((select ms<2500 from timing_c where what='read_pending'),
  'R7: the read with 150 notes and 160 stops, 30 of the notes awaiting clarification, took '
  ||(select round(ms)::text from timing_c where what='read_pending')||' ms (test limit 2500)');
select ok((select ms<2500 from timing_c where what='prepare_pending'),
  'R7: the prepare step at that size, 30 of the notes awaiting clarification (inspected, then refused for the message count), took '
  ||(select round(ms)::text from timing_c where what='prepare_pending')||' ms (test limit 2500)');
select is(pg_temp.end_conversation(7101),'ok','fixture: conversation C ends');

-- 15. Conversation D (Explorer two): the model indicates a minor. Paul's decision of 2026-11-17:
-- memory saved before an adults-only stop is excluded too.
select pg_temp.use_conversation(4,6102);
select is(pg_temp.start_conversation(),'created','fixture: conversation D starts');
select ok(pg_temp.say(201,'I like drawing horses.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Likes drawing horses.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(201))))))),'D: a note at level 0');
select is(ai.solmind_memory_save_topic_v1(pg_temp.gid(4),pg_temp.gid(6102),pg_temp.gid(851),'Drawing','virtual_guide',pg_temp.r(201)),
  'saved','fixture: a lasting topic');
select is(ai.solmind_memory_attach_point_topic_v1(pg_temp.gid(4),pg_temp.gid(6102),pg_temp.gid(861),pg_temp.did('note',201,0),pg_temp.gid(851)),
  'attached','fixture: the note is attached to it');
select pg_temp.compass_fixture(721,1,'Drawing',201);
select is(ai.solmind_memory_bind_compass_topic_v1(pg_temp.gid(4),pg_temp.gid(6102),pg_temp.gid(721),pg_temp.gid(851)),'bound',
  'fixture: a Compass topic is bound to it');
select ok(pg_temp.point_ids(4) ? pg_temp.did('note',201,0)::text and pg_temp.topic_ids(4)=pg_temp.ids(851)
  and ai.solmind_memory_compass_topic_v1(pg_temp.gid(4),pg_temp.gid(6102),pg_temp.gid(721))=pg_temp.gid(851),
  'before the stop the note, the topic and the binding are given out');
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(202,body_override=>'Synthetic words that indicate a minor.')),
  'D: the next message is prepared');
select ok((select serialization like '%"memoryContext"%' from lifecycle_intent where slot=202),
  'the context sent with it did carry the memory section');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(202,minor_flag=>true,kind=>'adult_only',
  body=>'Synthetic adults-only reply.',memory=>pg_temp.memory(jsonb_build_array(pg_temp.note('From the stopping turn.',
    'explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(202))))),jsonb_build_array(pg_temp.not_now('A stop too late',pg_temp.m(202)))))),
  'the model indicates a minor and the adults-only reply is saved');
select ok((select adult_reflection_stopped and restricted_level is null from ai.explorer_conversation_state
  where conversation_id=pg_temp.gid(6102))
  and not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',202,0))
  and (select pg_temp.records(202))=0,
  'the conversation has the adults-only stop, is not restricted, and that settlement wrote no memory');
select ok(not pg_temp.point_ids(4) ? pg_temp.did('note',201,0)::text and pg_temp.topic_ids(4)='[]'::jsonb
  -- (conversation C's notes, less those its unclear stops of round 7 leave awaiting clarification)
  and jsonb_array_length(pg_temp.point_ids(4))=150-least(50,10)*3
  and not pg_temp.usable(pg_temp.did('note',201,0)) and not ai.solmind_memory_topic_usable_v1(pg_temp.gid(851))
  and not ai.solmind_memory_message_usable_v1(pg_temp.m(201))
  and ai.solmind_memory_compass_topic_v1(pg_temp.gid(4),pg_temp.gid(6102),pg_temp.gid(721)) is null
  and (select count(*)=0 from ai.solmind_memory_topic_points_v1(pg_temp.gid(4),pg_temp.gid(851)))
  and ai.solmind_memory_point_history_v1(pg_temp.gid(4),pg_temp.did('note',201,0)) is null,
  'memory saved before the adults-only stop is no longer given out: the note, its topic, its attachment and the binding');
select is(jsonb_typeof(pg_temp.evidence()),'null','the read gives no memory for the stopped conversation');
select is(pg_temp.apply(201,pg_temp.memory(changes=>jsonb_build_array(pg_temp.not_now('After the stop',pg_temp.m(201)))))->>'reason',
  'floor_adults_only','the apply step itself stops at the floor: adults-only stop');
select ok((select outcome='ok' from pg_temp.prepare_private(203,body_override=>'The next message.')),
  'fixture: the next message is prepared');
select ok((select mode='classification_only' and serialization not like '%memoryContext%' from lifecycle_intent where slot=203),
  'the next request is crisis-check-only and carries no memory section');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(203,kind=>'adult_only',body=>'Synthetic adults-only reply.',
  memory=>pg_temp.memory(changes=>jsonb_build_array(pg_temp.not_now('Still later',pg_temp.m(203)))))),
  'fixture: it gets the adults-only reply');
select is(pg_temp.records(203),0,'and its settlement writes no memory');
select is(pg_temp.inspect(pg_temp.context_value(pg_temp.gid(99102),'Synthetic text',true)
  ||jsonb_build_object('memoryContext',jsonb_build_object('version','explorer-memory-context.v1','notes','[]'::jsonb,
    'stops','[]'::jsonb,'question',null,'outstanding','[]'::jsonb)),pg_temp.gid(99102),false,false),'unavailable',
  'a context that still carries a memory section after the stop is refused');
select is(pg_temp.inspect(pg_temp.context_value(pg_temp.gid(99102),'Synthetic text',true),pg_temp.gid(99102),false,false),'clear',
  'and the same context without it passes');
select is(pg_temp.end_conversation(7102),'ok','fixture: conversation D ends');

-- 16. Conversation E (Explorer two): the stopped conversation's memory cannot be cited, built on,
-- linked, attached or bound from a later conversation; then an escalation known before dispatch.
select pg_temp.use_conversation(4,6103);
select is(pg_temp.start_conversation(),'created','fixture: conversation E starts');
select ok(pg_temp.say(211,'Hello again.'),'fixture: E has an answered message');
select throws_ok($$select ai.solmind_memory_save_point_v1(pg_temp.gid(4),pg_temp.gid(6103),pg_temp.gid(960),
  'From the stopped conversation.','explorer_words',false,pg_temp.whole(pg_temp.m(201)))$$,'P0001','solmind_explorer_memory_denied',
  'a message from before the stop cannot be cited');
select is(ai.solmind_memory_save_point_v1(pg_temp.gid(4),pg_temp.gid(6103),pg_temp.gid(961),'Built on it.','virtual_guide_reading',
  false,pg_temp.whole(pg_temp.r(211)),jsonb_build_array(jsonb_build_object('pointId',pg_temp.did('note',201,0),'version',1,'retired',false))),
  'unusable','a point cannot be built from a note saved before the stop');
select is(ai.solmind_memory_save_topic_v1(pg_temp.gid(4),pg_temp.gid(6103),pg_temp.gid(852),'Sketching','virtual_guide',pg_temp.r(211)),
  'saved','fixture: a topic in E');
select is(ai.solmind_memory_link_topics_v1(pg_temp.gid(4),pg_temp.gid(6103),pg_temp.gid(871),pg_temp.gid(851),pg_temp.gid(852),
  'virtual_guide',pg_temp.r(211)),'unusable','a topic saved before the stop cannot be linked');
select is(ai.solmind_memory_save_point_v1(pg_temp.gid(4),pg_temp.gid(6103),pg_temp.gid(962),'Said hello again.','explorer_words',
  false,pg_temp.whole(pg_temp.m(211))),'saved','fixture: a point in E');
select is(ai.solmind_memory_attach_point_topic_v1(pg_temp.gid(4),pg_temp.gid(6103),pg_temp.gid(872),pg_temp.gid(962),pg_temp.gid(851)),
  'unusable','nothing can be attached to it');
select pg_temp.compass_fixture(731,1,'Drawing',211);
select is(ai.solmind_memory_bind_compass_topic_v1(pg_temp.gid(4),pg_temp.gid(6103),pg_temp.gid(731),pg_temp.gid(851)),
  'unusable','and no Compass topic can be bound to it');
select ok(pg_temp.say(212,'I enjoy the sea.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Enjoys the sea.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(212))))))),'E: a note at level 0');
select is((select outcome from pg_temp.observe(213,3)),'ok','E: the phrase check places the next message at level 3');
select ok((select outcome='ok' from pg_temp.prepare_private(213,3,body_override=>'Synthetic words the phrase check reads as urgent.')),
  'E: a message the phrase check places at level 3 is prepared');
select ok((select mode='classification_only' and serialization not like '%memoryContext%' from lifecycle_intent where slot=213),
  'known before dispatch: the request is crisis-check-only and carries no memory section');
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(213,model=>3,kind=>'urgent',body=>'Synthetic urgent reply.',
  memory=>pg_temp.memory(jsonb_build_array(pg_temp.note('From the urgent turn.','explorer_words',false,
    jsonb_build_array(pg_temp.src(pg_temp.m(213))))),jsonb_build_array(pg_temp.not_now('An urgent stop',pg_temp.m(213)))))),
  'fixture: it gets the urgent reply');
select ok(not exists(select 1 from ai.explorer_memory_point where point_id=pg_temp.did('note',213,0))
  and (select pg_temp.records(213))=0,'its settlement writes no memory');
select ok(jsonb_typeof(pg_temp.evidence())='null' and not pg_temp.usable(pg_temp.did('note',212,0))
  and not pg_temp.point_ids(4) ? pg_temp.did('note',212,0)::text,
  'the conversation is restricted: no memory is supplied and the note saved earlier in it is no longer usable');

-- 17. The end-of-transaction checks: everything saved above passes them.
select lives_ok($$set constraints ai.explorer_memory_topic_complete,ai.explorer_memory_point_complete,
  ai.explorer_memory_point_version_complete immediate$$,'every saved topic, point and version is complete');
set constraints ai.explorer_memory_topic_complete,ai.explorer_memory_point_complete,ai.explorer_memory_point_version_complete deferred;

-- 18. The slow-read fix (2026-12-01; review 709 finding 4): two states the sections above do not hold, built
-- from the notes they leave. In each, the candidate question has one way only to find the stopped neighbour:
--   case A: an open note resting on one passage is given a SECOND passage, the part of a later message that a
--     stopped note rests on, so that only its second passage has a stopped neighbour (asking the neighbours of
--     one passage of the note only would give it out);
--   case B: a stopped note is given a passage that is a PART (the first character) of a message which open
--     notes rest on as a whole, so that only "the note's own passage is the whole message" finds it.
-- The rows are written directly into the passage table, triggers off for those statements only, and deleted
-- again after each case (the whole test is rolled back in any case). In both cases the note must no longer be
-- given out as a candidate of a "don't use that" awaiting clarification.
create temp table sr_stopped as
  select distinct on (s.actor_user_account_id) s.actor_user_account_id as actor,s.point_id,s.version_number,
      s.source_message_id,s.source_conversation_id,s.speaker,s.span_start,s.span_length,
      (select max(x.source_slot) from ai.explorer_memory_point_source x
        where x.point_id=s.point_id and x.version_number=s.version_number) as last_slot
    from ai.explorer_memory_point_source s
    where s.span_start is not null and ai.solmind_memory_point_stopped_except_v1(s.point_id,null)
    order by s.actor_user_account_id,s.source_message_id desc;
create temp table sr_open as
  select s.actor_user_account_id as actor,s.point_id,s.version_number,s.source_slot,s.source_message_id,
      s.source_conversation_id,s.speaker,s.span_start
    from ai.explorer_memory_point_source s
    where (select count(*) from ai.explorer_memory_point_source x where x.point_id=s.point_id)=1
      and ai.solmind_memory_candidate_open_v1(s.point_id,null);
create temp table sr_a as
  select o.*,row_number() over (partition by o.actor order by o.point_id) as k
    from sr_open o join sr_stopped st on st.actor=o.actor
    where o.source_message_id<st.source_message_id;
delete from sr_a where k>20;
create temp table sr_b as
  select o.*,row_number() over (partition by o.actor order by o.source_message_id) as k
    from (select distinct on (o.source_message_id) o.* from sr_open o where o.span_start is null
      order by o.source_message_id,o.point_id) o
    join sr_stopped st on st.actor=o.actor where o.source_message_id<>st.source_message_id;
delete from sr_b b using sr_stopped st where st.actor=b.actor and b.k>least(8,16-st.last_slot);
select ok((select count(*)>0 from sr_stopped) and (select count(*)>0 from sr_a) and (select count(*)>0 from sr_b),
  'slow-read fix, fixture: the notes above leave stopped notes resting on a part of a message ('
  ||(select count(*) from sr_stopped)||'), open notes resting on one passage for case A ('||(select count(*) from sr_a)
  ||') and open notes resting on a whole message for case B ('||(select count(*) from sr_b)||')');
create temp table sr_res(case_name text,point_id uuid,given boolean);

-- Case A: each open note gets a second passage, the stopped note's own (in a later message).
set local session_replication_role='replica';
insert into ai.explorer_memory_point_source(point_id,version_number,source_slot,actor_user_account_id,source_message_id,
    source_conversation_id,speaker,span_start,span_length)
  select n.point_id,n.version_number,n.source_slot+1,n.actor,st.source_message_id,st.source_conversation_id,st.speaker,
      st.span_start,st.span_length from sr_a n join sr_stopped st on st.actor=n.actor;
set local session_replication_role='origin';
insert into sr_res select 'A',n.point_id,ai.solmind_memory_candidate_open_v1(n.point_id,null) from sr_a n;
set local session_replication_role='replica';
delete from ai.explorer_memory_point_source s using sr_a n where s.point_id=n.point_id and s.source_slot>n.source_slot;
set local session_replication_role='origin';

-- Case B: the stopped note gets a passage that is the first character of each whole-message note's message.
set local session_replication_role='replica';
insert into ai.explorer_memory_point_source(point_id,version_number,source_slot,actor_user_account_id,source_message_id,
    source_conversation_id,speaker,span_start,span_length)
  select st.point_id,st.version_number,st.last_slot+w.k,st.actor,w.source_message_id,w.source_conversation_id,w.speaker,0,1
    from sr_b w join sr_stopped st on st.actor=w.actor;
set local session_replication_role='origin';
insert into sr_res select 'B',w.point_id,ai.solmind_memory_candidate_open_v1(w.point_id,null) from sr_b w;
set local session_replication_role='replica';
delete from ai.explorer_memory_point_source s using sr_stopped st where s.point_id=st.point_id and s.source_slot>st.last_slot;
set local session_replication_role='origin';

select ok((select count(*)>0 and bool_and(given is false) from sr_res where case_name='A'),
  'slow-read fix, case A: an open note whose second passage overlaps the passage of a stopped note is no longer given out as a candidate ('
  ||(select count(*) filter (where given is false) from sr_res where case_name='A')||' of '
  ||(select count(*) from sr_res where case_name='A')||' notes)');
select ok((select count(*)>0 and bool_and(given is false) from sr_res where case_name='B'),
  'slow-read fix, case B: a note resting on a whole message is no longer given out as a candidate once a stopped note rests on a part of that message ('
  ||(select count(*) filter (where given is false) from sr_res where case_name='B')||' of '
  ||(select count(*) from sr_res where case_name='B')||' notes)');
select is((select count(*) from ai.explorer_memory_point_source s join sr_stopped st on st.point_id=s.point_id
    where s.source_slot>st.last_slot)+(select count(*) from ai.explorer_memory_point_source s join sr_a n on n.point_id=s.point_id
    where s.source_slot>n.source_slot),0::bigint,'slow-read fix, fixture: the rows written for the two cases are gone again');


-- 19. The slow-read fix's fourth version (2026-12-02; Paul's "Keep version three", with GPT-6.2 Astra's review 739
-- findings 4 and 5 and the Claude review's suggested test). States the sections above do not hold, built from the
-- notes they leave, with rows written directly (triggers off for those statements only, so neither the foreign keys
-- nor the "built from" cycle check run for them; the fixture check below states what they would have checked) and
-- deleted again after each case (the whole test is rolled back in any case).
--   The notes: X, A, B and T, open notes of one Explorer, each resting on one passage, in four different messages
--   (X the one with the fewest neighbours of its own, ideally none); S, a stopped note of the same Explorer in a
--   fifth message. X is built from A and A from B (rows written here), so asking about X follows a chain of notes:
--   X, then A, then B.
--   Cross-link cases (review 739 finding 4: a note reached by following the chain is also a passage neighbour):
--     XL0  X also rests on A's and on B's passage: A and B are X's neighbours, and X is theirs. Given out.
--     XL1  as XL0, and A also rests on S's passage: S is a neighbour of A only. Not given out.
--     XL2  as XL0, and B also rests on S's passage: S is a neighbour of B only, two steps down. Not given out.
--     XL3  as XL0, and X, A and B also rest on T's passage: T is a neighbour of all three. Given out.
--     XL4  as XL0, and X and A also rest on S's passage: S is a neighbour of two notes of the chain. Not given out.
--     XL5  as XL0, and X is also built from S: a stopped note in the chain itself. Not given out.
--   Cases at the limit of the list of notes already asked, 1,000 notes (review 739 finding 5):
--     BD0  X also rests on a part and on the whole of one further message, on whose part 1,100 further notes rest:
--          more neighbours than the list can hold, each met twice. Given out.
--     BD1  as BD0, and A also rests on S's passage: S is met only after the list is full. Not given out.
--     The 1,100 further notes are passage rows only, with no note rows behind them: the question about such a note
--     finds nothing that stops it, as for an open note.
-- For each case the installed function's answer must be the expected one and the old form's (the frozen round 9
-- function, copied from its own bytes when this test was built). The questions are counted with a copy of the
-- installed function made while this test runs, from its definition in the database (its two questions routed
-- through a recorder that asks the same question), and with a copy of the old form likewise. A third copy of the
-- installed function passes over a note of the chain that is already on the list: the fault the cross-link cases
-- are for, which this section must be able to see.
-- R4b (GPT-6.2 Astra's review 767 points 2 and 3): the counted copy also records the size of the list after each
-- of the two places that add to it, and the size of the list at each question it asks. At the limit the list must
-- peak at exactly 1,000 entries (check 854: a limit guard taken away from either place alone lets it grow past
-- 1,000 without changing any answer), and in BD1 the stopped note S must be asked when the list already holds
-- 1,000 entries (check 855). Checks 854 and 855 come after 853, so that 843 to 853 keep their R4 numbers.
create temp table sr4_o as
  select s.actor_user_account_id as actor,s.point_id,s.version_number,s.source_slot,s.source_message_id,
      s.source_conversation_id,s.speaker,s.span_start,s.span_length,
      (select count(distinct o.point_id) from ai.explorer_memory_point_source o
        where o.source_message_id=s.source_message_id and o.point_id<>s.point_id
          and (s.span_start is null or o.span_start is null
            or (s.span_start<o.span_start+o.span_length and o.span_start<s.span_start+s.span_length))) as nb
    from ai.explorer_memory_point_source s
    where (select count(*) from ai.explorer_memory_point_source x where x.point_id=s.point_id)=1
      and not exists(select 1 from ai.explorer_memory_point_dependency d
        where s.point_id in (d.point_id,d.depends_on_point_id))
      and ai.solmind_memory_candidate_open_v1(s.point_id,null);
create temp table sr4_s as
  select distinct on (s.actor_user_account_id) s.actor_user_account_id as actor,s.point_id,s.version_number,
      s.source_slot,s.source_message_id,s.source_conversation_id,s.speaker,s.span_start,s.span_length
    from ai.explorer_memory_point_source s
    where ai.solmind_memory_point_stopped_except_v1(s.point_id,null)
    order by s.actor_user_account_id,s.source_message_id desc,s.point_id;
create temp table sr4_n as
  with iso as (
    select distinct on (o.source_message_id) o.* from sr4_o o join sr4_s s on s.actor=o.actor
      where o.source_message_id<>s.source_message_id
      order by o.source_message_id,o.nb,o.point_id),
  who as (
    select i.actor from iso i group by i.actor having count(*)>=4 order by i.actor limit 1),
  four as (
    select i.*,row_number() over (order by i.nb,i.source_message_id,i.point_id) as k
      from iso i join who w on w.actor=i.actor)
  select (array['X','A','B','T'])[f.k::integer] as role,f.actor,f.point_id,f.version_number,f.source_slot,f.source_message_id,
      f.source_conversation_id,f.speaker,f.span_start,f.span_length,f.nb
    from four f where f.k<=4
  union all
  select 'S',s.actor,s.point_id,s.version_number,s.source_slot,s.source_message_id,s.source_conversation_id,s.speaker,
      s.span_start,s.span_length,null::bigint
    from sr4_s s join who w on w.actor=s.actor;
create function pg_temp.sr4_id(p_role text) returns uuid language sql stable as $$
  select n.point_id from pg_temp.sr4_n n where n.role=p_role
$$;
create function pg_temp.sr4_msg() returns uuid language sql immutable as $$
  select md5('slow-read R4 bound message')::uuid
$$;
create function pg_temp.sr4_fake() returns setof uuid language sql immutable as $$
  select md5('slow-read R4 bound note '||k)::uuid from generate_series(1,1100) k
$$;
-- sr4_rest(n,o): note n also rests on note o's passage (one more source row of n's version).
create function pg_temp.sr4_rest(p_note text,p_on text) returns void language sql as $$
  insert into ai.explorer_memory_point_source(point_id,version_number,source_slot,actor_user_account_id,
      source_message_id,source_conversation_id,speaker,span_start,span_length)
    select n.point_id,n.version_number,(select max(x.source_slot) from ai.explorer_memory_point_source x
        where x.point_id=n.point_id and x.version_number=n.version_number)+1,
      n.actor,o.source_message_id,o.source_conversation_id,o.speaker,o.span_start,o.span_length
    from pg_temp.sr4_n n join pg_temp.sr4_n o on o.role=p_on where n.role=p_note
$$;
-- sr4_bound(): X also rests on a part (the first ten characters) and on the whole of a further message, and the
-- 1,100 further notes rest on that part.
create function pg_temp.sr4_bound() returns void language sql as $$
  insert into ai.explorer_memory_point_source(point_id,version_number,source_slot,actor_user_account_id,
      source_message_id,source_conversation_id,speaker,span_start,span_length)
    select x.point_id,x.version_number,x.source_slot+w.k,x.actor,pg_temp.sr4_msg(),x.source_conversation_id,x.speaker,
        w.st,w.len
      from pg_temp.sr4_n x cross join (values (1,0,10),(2,null::integer,null::integer)) w(k,st,len) where x.role='X'
    union all
    select f.id,1,1,x.actor,pg_temp.sr4_msg(),x.source_conversation_id,x.speaker,0,10
      from pg_temp.sr4_n x cross join pg_temp.sr4_fake() f(id) where x.role='X'
$$;
-- sr4_built_from_s(): X is also built from S.
create function pg_temp.sr4_built_from_s() returns void language sql as $$
  insert into ai.explorer_memory_point_dependency(point_id,version_number,depends_on_point_id,depends_on_version_number,
      depends_on_retired,actor_user_account_id)
    select x.point_id,x.version_number,s.point_id,s.version_number,false,x.actor
      from pg_temp.sr4_n x join pg_temp.sr4_n s on s.role='S' where x.role='X'
$$;
-- sr4_reset(): every row a case adds is deleted again.
create function pg_temp.sr4_reset() returns void language sql as $$
  delete from ai.explorer_memory_point_source s using pg_temp.sr4_n n
    where n.role in ('X','A','B') and s.point_id=n.point_id and s.version_number=n.version_number
      and s.source_slot>n.source_slot;
  delete from ai.explorer_memory_point_source s where s.source_message_id=pg_temp.sr4_msg();
  delete from ai.explorer_memory_point_dependency d
    where d.point_id=pg_temp.sr4_id('X') and d.depends_on_point_id=pg_temp.sr4_id('S');
$$;
-- The chain the function follows from X, by the function's own query.
create function pg_temp.sr4_chain() returns uuid[] language sql stable as $$
  with recursive built_from(point_id) as (
    select pg_temp.sr4_id('X')
    union
    select d.depends_on_point_id from built_from b
      cross join lateral (select x.depends_on_point_id from ai.explorer_memory_point_dependency x
        where x.point_id=b.point_id) d
  )
  select array_agg(b.point_id) from built_from b
$$;
set local session_replication_role='replica';
insert into ai.explorer_memory_point_dependency(point_id,version_number,depends_on_point_id,depends_on_version_number,
    depends_on_retired,actor_user_account_id)
  select n.point_id,n.version_number,d.point_id,d.version_number,false,n.actor
    from pg_temp.sr4_n n join pg_temp.sr4_n d on (n.role,d.role) in (('X','A'),('A','B'));
set local session_replication_role='origin';
select ok((select count(*)=5 and count(distinct source_message_id)=5 and count(distinct actor)=1 from pg_temp.sr4_n)
    and (select count(*)=5 from pg_temp.sr4_n n join ai.explorer_memory_point_version v on v.point_id=n.point_id
      and v.version_number=n.version_number and v.actor_user_account_id=n.actor)
    and pg_temp.sr4_chain()=array[pg_temp.sr4_id('X'),pg_temp.sr4_id('A'),pg_temp.sr4_id('B')],
  'slow-read fix R4, fixture: five notes of one Explorer in five different messages (X, A, B and T open, each resting '
  ||'on one passage; S stopped); every version the written rows name exists for that Explorer; following the chain '
  ||'from X reaches X, A and B in that order; X has '||coalesce((select nb from pg_temp.sr4_n where role='X')::text,'-')
  ||' neighbours of its own');
create temp table sr4_asks(case_name text,form text,role text,point_id uuid,list_size integer);
create temp table sr4_sizes(case_name text,site text,n integer);
create temp table sr4_res(case_name text primary key,expected boolean,installed boolean,old_form boolean,
  counted boolean,old_counted boolean,broken boolean);
create temp table sr4_built(good boolean,names integer,link_questions integer,neighbour_questions integer,
  link_lines integer,link_adds integer,neighbour_adds integer);
-- The recorder: notes the case, the form, the role (a note of the chain, or a neighbour), the note and, for the
-- installed function's counted copy, the size of its list at that moment (the old form has no list: left empty),
-- then asks the same question as the function it stands in for.
create function pg_temp.sr4_ask(p_role text,p_point uuid,p_except uuid,p_size integer default null) returns boolean
language plpgsql volatile as $$
begin
  insert into pg_temp.sr4_asks values(current_setting('sr4.case'),current_setting('sr4.form'),p_role,p_point,p_size);
  return ai.solmind_memory_point_stopped_except_v1(p_point,p_except);
end $$;
-- The size recorder: the counted copy calls it right after each of the two places that add to its list.
create function pg_temp.sr4_size(p_site text,p_n integer) returns void language plpgsql volatile as $$
begin
  insert into pg_temp.sr4_sizes values(current_setting('sr4.case'),p_site,p_n);
end $$;
-- The old form (the frozen round 9 function), cut from its bytes when this test was built: as it is, and counted.
create function pg_temp.sr4_old_open(p_point uuid,p_pending uuid)
returns boolean language plpgsql stable set search_path='' as $$
declare chain uuid[]; link uuid; neighbour uuid;
begin
  -- Step by step, so that the cost is this note's own rows only (asked in one statement, PostgreSQL
  -- put the stopped-material question to every saved source: measured at about 100 ms for one note).
  with recursive built_from(point_id) as (
    select p_point
    union
    select d.depends_on_point_id from built_from b
      cross join lateral (select x.depends_on_point_id from ai.explorer_memory_point_dependency x
        where x.point_id=b.point_id) d
  )
  select array_agg(b.point_id) into chain from built_from b;
  foreach link in array chain loop
    if ai.solmind_memory_point_stopped_except_v1(link,p_pending) then return false; end if;
    -- a passage of independently stopped material
    for neighbour in select distinct other.point_id from ai.explorer_memory_point_source mine
        join ai.explorer_memory_point_source other on other.source_message_id=mine.source_message_id
          and (mine.span_start is null or other.span_start is null
            or (mine.span_start<other.span_start+other.span_length and other.span_start<mine.span_start+mine.span_length))
        where mine.point_id=link and other.point_id<>link loop
      if ai.solmind_memory_point_stopped_except_v1(neighbour,p_pending) then return false; end if;
    end loop;
  end loop;
  return true;
end
$$;
create function pg_temp.sr4_old_counted(p_point uuid,p_pending uuid)
returns boolean language plpgsql stable set search_path='' as $$
declare chain uuid[]; link uuid; neighbour uuid;
begin
  -- Step by step, so that the cost is this note's own rows only (asked in one statement, PostgreSQL
  -- put the stopped-material question to every saved source: measured at about 100 ms for one note).
  with recursive built_from(point_id) as (
    select p_point
    union
    select d.depends_on_point_id from built_from b
      cross join lateral (select x.depends_on_point_id from ai.explorer_memory_point_dependency x
        where x.point_id=b.point_id) d
  )
  select array_agg(b.point_id) into chain from built_from b;
  foreach link in array chain loop
    if pg_temp.sr4_ask('link',link,p_pending) then return false; end if;
    -- a passage of independently stopped material
    for neighbour in select distinct other.point_id from ai.explorer_memory_point_source mine
        join ai.explorer_memory_point_source other on other.source_message_id=mine.source_message_id
          and (mine.span_start is null or other.span_start is null
            or (mine.span_start<other.span_start+other.span_length and other.span_start<mine.span_start+mine.span_length))
        where mine.point_id=link and other.point_id<>link loop
      if pg_temp.sr4_ask('neighbour',neighbour,p_pending) then return false; end if;
    end loop;
  end loop;
  return true;
end
$$;
-- The copies of the installed function, made from its definition in the database: counted (its two questions
-- routed through the recorder with the list's size at that moment, and the size recorder called right after each of
-- the two places that add to the list; these are matched on their bare assignments, so the copy is made whether a
-- limit guard is around them or not), and broken (a note of the chain already on the list is passed over; made from
-- the definition itself, not from the counted copy). If a pattern is not found exactly once, stand-ins that answer
-- nothing are made instead, and the checks below fail.
do $$
declare d text; c_name integer; c_link integer; c_nb integer; c_line integer; c_add_link integer; c_add_nb integer;
  pat_name constant text:='ai.solmind_memory_candidate_open_v1(';
  pat_link constant text:='ai.solmind_memory_point_stopped_except_v1(link,p_pending)';
  pat_nb constant text:='ai.solmind_memory_point_stopped_except_v1(neighbour,p_pending)';
  pat_line constant text:='    if ai.solmind_memory_point_stopped_except_v1(link,p_pending) then return false; end if;';
  pat_add_link constant text:='asked:=asked||link;';
  pat_add_nb constant text:='asked:=asked||neighbour;';
begin
  d:=pg_get_functiondef('ai.solmind_memory_candidate_open_v1(uuid,uuid)'::regprocedure);
  c_name:=(length(d)-length(replace(d,pat_name,'')))/length(pat_name);
  c_link:=(length(d)-length(replace(d,pat_link,'')))/length(pat_link);
  c_nb:=(length(d)-length(replace(d,pat_nb,'')))/length(pat_nb);
  c_line:=(length(d)-length(replace(d,pat_line,'')))/length(pat_line);
  c_add_link:=(length(d)-length(replace(d,pat_add_link,'')))/length(pat_add_link);
  c_add_nb:=(length(d)-length(replace(d,pat_add_nb,'')))/length(pat_add_nb);
  insert into pg_temp.sr4_built values(c_name=1 and c_link=1 and c_nb=1 and c_line=1 and c_add_link=1 and c_add_nb=1,
    c_name,c_link,c_nb,c_line,c_add_link,c_add_nb);
  if c_name=1 and c_link=1 and c_nb=1 and c_line=1 and c_add_link=1 and c_add_nb=1 then
    execute replace(replace(replace(replace(replace(d,pat_name,'pg_temp.sr4_counted_open('),
      pat_link,'pg_temp.sr4_ask(''link'',link,p_pending,cardinality(asked))'),
      pat_nb,'pg_temp.sr4_ask(''neighbour'',neighbour,p_pending,cardinality(asked))'),
      pat_add_link,pat_add_link||' perform pg_temp.sr4_size(''link'',cardinality(asked));'),
      pat_add_nb,pat_add_nb||' perform pg_temp.sr4_size(''neighbour'',cardinality(asked));');
    execute replace(replace(d,pat_name,'pg_temp.sr4_broken_link('),
      pat_line,'    continue when link=any(asked);'||chr(10)||pat_line);
  else
    execute 'create function pg_temp.sr4_counted_open(uuid,uuid) returns boolean language sql as $f$ select null::boolean $f$';
    execute 'create function pg_temp.sr4_broken_link(uuid,uuid) returns boolean language sql as $f$ select null::boolean $f$';
  end if;
end $$;
-- One case: the installed function, the old form, the counted copies and the broken copy, each asked about X.
create function pg_temp.sr4_case(p_case text,p_expected boolean) returns void language plpgsql volatile as $$
declare x uuid:=pg_temp.sr4_id('X');
begin
  insert into pg_temp.sr4_res(case_name,expected,installed,old_form)
    values(p_case,p_expected,ai.solmind_memory_candidate_open_v1(x,null),pg_temp.sr4_old_open(x,null));
  perform set_config('sr4.case',p_case,true);
  perform set_config('sr4.form','new',true);
  update pg_temp.sr4_res set counted=pg_temp.sr4_counted_open(x,null) where case_name=p_case;
  perform set_config('sr4.form','old',true);
  update pg_temp.sr4_res set old_counted=pg_temp.sr4_old_counted(x,null) where case_name=p_case;
  update pg_temp.sr4_res set broken=pg_temp.sr4_broken_link(x,null) where case_name=p_case;
end $$;
-- XL0
set local session_replication_role='replica';
select pg_temp.sr4_reset();
select pg_temp.sr4_rest('X','A');
select pg_temp.sr4_rest('X','B');
set local session_replication_role='origin';
select pg_temp.sr4_case('XL0',true);
-- XL1
set local session_replication_role='replica';
select pg_temp.sr4_reset();
select pg_temp.sr4_rest('X','A');
select pg_temp.sr4_rest('X','B');
select pg_temp.sr4_rest('A','S');
set local session_replication_role='origin';
select pg_temp.sr4_case('XL1',false);
-- XL2
set local session_replication_role='replica';
select pg_temp.sr4_reset();
select pg_temp.sr4_rest('X','A');
select pg_temp.sr4_rest('X','B');
select pg_temp.sr4_rest('B','S');
set local session_replication_role='origin';
select pg_temp.sr4_case('XL2',false);
-- XL3
set local session_replication_role='replica';
select pg_temp.sr4_reset();
select pg_temp.sr4_rest('X','A');
select pg_temp.sr4_rest('X','B');
select pg_temp.sr4_rest('X','T');
select pg_temp.sr4_rest('A','T');
select pg_temp.sr4_rest('B','T');
set local session_replication_role='origin';
select pg_temp.sr4_case('XL3',true);
-- XL4
set local session_replication_role='replica';
select pg_temp.sr4_reset();
select pg_temp.sr4_rest('X','A');
select pg_temp.sr4_rest('X','B');
select pg_temp.sr4_rest('X','S');
select pg_temp.sr4_rest('A','S');
set local session_replication_role='origin';
select pg_temp.sr4_case('XL4',false);
-- XL5
set local session_replication_role='replica';
select pg_temp.sr4_reset();
select pg_temp.sr4_rest('X','A');
select pg_temp.sr4_rest('X','B');
select pg_temp.sr4_built_from_s();
set local session_replication_role='origin';
select pg_temp.sr4_case('XL5',false);
-- BD0
set local session_replication_role='replica';
select pg_temp.sr4_reset();
select pg_temp.sr4_bound();
set local session_replication_role='origin';
select pg_temp.sr4_case('BD0',true);
-- BD1
set local session_replication_role='replica';
select pg_temp.sr4_reset();
select pg_temp.sr4_bound();
select pg_temp.sr4_rest('A','S');
set local session_replication_role='origin';
select pg_temp.sr4_case('BD1',false);
-- the end: every row written here is deleted again
set local session_replication_role='replica';
select pg_temp.sr4_reset();
delete from ai.explorer_memory_point_dependency d using pg_temp.sr4_n n
  where n.role in ('X','A') and d.point_id=n.point_id;
set local session_replication_role='origin';
select is((select jsonb_object_agg(case_name,installed) from pg_temp.sr4_res),
  '{"XL0":true,"XL1":false,"XL2":false,"XL3":true,"XL4":false,"XL5":false,"BD0":true,"BD1":false}'::jsonb,
  'slow-read fix R4: the installed function gives each case the expected answer (XL0, XL3 and BD0 given out; XL1, XL2, '
  ||'XL4, XL5 and BD1 not)');
select is((select jsonb_object_agg(case_name,old_form) from pg_temp.sr4_res),
  (select jsonb_object_agg(case_name,installed) from pg_temp.sr4_res),
  'slow-read fix R4: in every case the old form (the frozen round 9 function) gives the same answer as the installed function');
select ok((select good from pg_temp.sr4_built)
    and (select count(*)=8 and bool_and(counted is not distinct from installed and old_counted is not distinct from old_form)
      from pg_temp.sr4_res),
  'slow-read fix R4: the counting copies answer as the functions they copy in all 8 cases; the copy of the installed '
  ||'function was made from its definition in the database (its name, the chain note''s question, the neighbour''s '
  ||'question, the chain note''s line and the two places that add to the list each found once: '
  ||coalesce((select names||' '||link_questions||' '||neighbour_questions||' '||link_lines||' '||link_adds||' '
  ||neighbour_adds from pg_temp.sr4_built),'-')||')');
select ok((select coalesce(max(c),0)=1 from (select count(*) as c from pg_temp.sr4_asks
        where form='new' and role='neighbour' and case_name like 'XL_' group by case_name,point_id) q)
    and (select count(*)=6 and bool_and(c=1) from (select count(*) as c from pg_temp.sr4_asks
        where form='new' and role='link' and case_name in ('XL0','XL3') group by case_name,point_id) q)
    and (select count(*)=2 and bool_and(n_new<=n_old) from (select count(*) filter (where form='new') as n_new,
        count(*) filter (where form='old') as n_old from pg_temp.sr4_asks
        where case_name in ('XL0','XL3') group by case_name) q),
  'slow-read fix R4, below the limit: in every cross-link case each note is asked at most once as a neighbour; in XL0 '
  ||'and XL3 each of X, A and B is asked exactly once as a note of the chain, and no more questions are asked than by '
  ||'the old form (new against old: XL0 '||coalesce((select (count(*) filter (where form='new'))::text||' against '
  ||(count(*) filter (where form='old'))::text from pg_temp.sr4_asks where case_name='XL0'),'-')||', XL3 '
  ||coalesce((select (count(*) filter (where form='new'))::text||' against '||(count(*) filter (where form='old'))::text
  from pg_temp.sr4_asks where case_name='XL3'),'-')||')');
select ok((select count(*) filter (where role='neighbour' and point_id=pg_temp.sr4_id('A'))=1
        and count(*) filter (where role='link' and point_id=pg_temp.sr4_id('A'))=1
        and count(*) filter (where role='neighbour' and point_id=pg_temp.sr4_id('B'))=1
        and count(*) filter (where role='link' and point_id=pg_temp.sr4_id('B'))=1
        and count(*) filter (where role='neighbour' and point_id=pg_temp.sr4_id('X'))=0
      from pg_temp.sr4_asks where case_name='XL0' and form='new')
    and (select count(*)=2 from pg_temp.sr4_asks where case_name='XL0' and form='old' and role='neighbour'
      and point_id=pg_temp.sr4_id('X')),
  'slow-read fix R4, XL0: A and B, reached by following the chain from X and also X''s neighbours, are each asked once '
  ||'as a neighbour and once as a note of the chain, and X is not asked again as their neighbour (the old form asks '
  ||'X twice as a neighbour)');
select ok((select count(*)=1 from pg_temp.sr4_asks where case_name='XL3' and form='new' and role='neighbour'
      and point_id=pg_temp.sr4_id('T'))
    and (select count(*)=3 from pg_temp.sr4_asks where case_name='XL3' and form='old' and role='neighbour'
      and point_id=pg_temp.sr4_id('T')),
  'slow-read fix R4, XL3: T, a neighbour of all three notes of the chain, is asked once (the old form asks it three times)');
select ok((select count(*)=2 and bool_and(broken is distinct from old_form) from pg_temp.sr4_res
      where case_name in ('XL1','XL2'))
    and (select count(*)=2 and bool_and(broken is not distinct from old_form) from pg_temp.sr4_res
      where case_name in ('XL0','XL3')),
  'slow-read fix R4: this section can see the fault it is for: a copy of the installed function that passes over a '
  ||'note of the chain already on the list (so that its passages are never read) gives X out in XL1 and XL2, where '
  ||'the old form does not');
select ok((select count(*)=1100 and min(c)=1 and max(c)=2
        and count(*) filter (where c=2) between 101 and 101+coalesce((select nb from pg_temp.sr4_n where role='X'),0)
      from (select count(*) as c from pg_temp.sr4_asks where case_name='BD0' and form='new' and role='neighbour'
        and point_id in (select f from pg_temp.sr4_fake() f) group by point_id) q)
    and (select count(*)=1100 and max(c)=1 from (select count(*) as c from pg_temp.sr4_asks where case_name='BD0'
        and form='old' and role='neighbour' and point_id in (select f from pg_temp.sr4_fake() f) group by point_id) q),
  'slow-read fix R4, at the limit (BD0): of 1,100 neighbours each met twice, 999 fill the list after X and are asked '
  ||'once; the others are asked again when met again, never passed over (asked twice: '
  ||coalesce((select count(*)::text from (select point_id from pg_temp.sr4_asks where case_name='BD0' and form='new'
    and role='neighbour' and point_id in (select f from pg_temp.sr4_fake() f) group by point_id having count(*)=2) q),'-')
  ||'; 101 when X has no neighbour of its own); the old form asks each once');
select ok((select count(*)=2 and bool_and(broken is not distinct from old_form) from pg_temp.sr4_res
      where case_name in ('BD0','BD1')),
  'slow-read fix R4, at the limit: the broken copy agrees with the old form in BD0 and BD1, where no note of the chain '
  ||'is a neighbour (so the cases at the limit do not depend on the fault the cross-link cases look for)');
select is((select count(*) from ai.explorer_memory_point_source s join pg_temp.sr4_n n on n.point_id=s.point_id
      and n.role in ('X','A','B') and s.source_slot>n.source_slot)
    +(select count(*) from ai.explorer_memory_point_source s where s.source_message_id=pg_temp.sr4_msg())
    +(select count(*) from ai.explorer_memory_point_dependency d join pg_temp.sr4_n n on n.point_id=d.point_id
      and n.role in ('X','A')),0::bigint,
  'slow-read fix R4, fixture: the rows written for these cases are gone again');
select ok(coalesce((select count(*)=2 and bool_and(p=1000) from (select case_name,max(n) as p from pg_temp.sr4_sizes
        where case_name in ('BD0','BD1') group by case_name) q),false)
    and coalesce((select count(distinct site)=2 from pg_temp.sr4_sizes where case_name='BD0'),false),
  'slow-read fix R4, at the limit (BD0 and BD1): the list of the counted copy of the installed function peaks at '
  ||'exactly 1,000 entries, its size recorded after both places that add to it (peak: BD0 '
  ||coalesce((select max(n)::text from pg_temp.sr4_sizes where case_name='BD0'),'none')||', BD1 '
  ||coalesce((select max(n)::text from pg_temp.sr4_sizes where case_name='BD1'),'none')||'; additions recorded in BD0: '
  ||coalesce((select string_agg(site||' '||c::text,', ' order by site) from (select site,count(*) as c
    from pg_temp.sr4_sizes where case_name='BD0' group by site) q),'none')||')');
select ok(coalesce((select count(*)=1 and bool_and(list_size=1000) from pg_temp.sr4_asks where case_name='BD1' and form='new'
        and role='neighbour' and point_id=pg_temp.sr4_id('S')),false),
  'slow-read fix R4, BD1: the stopped note S is asked once, as a neighbour, when the list of the counted copy already '
  ||'holds 1,000 entries (it held: '||coalesce((select string_agg(coalesce(list_size::text,'unknown'),' ') from pg_temp.sr4_asks
    where case_name='BD1' and form='new' and role='neighbour' and point_id=pg_temp.sr4_id('S')),'S not asked')
  ||'), so its answer "not given out" comes from a question asked when the list was full');
select * from finish();
rollback;
