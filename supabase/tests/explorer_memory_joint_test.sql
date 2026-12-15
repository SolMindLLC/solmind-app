-- Memory step 2: the two sides together. Synthetic, rollback-only, plain psql proof.
-- (The fixture head and the helpers are those of explorer_memory_saving_test.sql.)
-- Accounts, governance, conversations and replies below are invented fixtures; no AI call.
-- The fixture head is the one of explorer_memory_records_test.sql (itself the Waypoint offers
-- one), with the memory section in each context, the memory part in the settlement and the
-- time zone in the prepare step. Every settlement below goes through the public functions.
begin;
create extension if not exists pgtap with schema extensions;
set local search_path=public,extensions,pg_catalog,pg_temp;
set local statement_timeout='900s';
select plan(47);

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
create function pg_temp.evidence() returns jsonb language sql as $$
  select r.authority_context->'memoryEvidence' from public.solmind_read_explorer_conversation_v3(
    pg_temp.ac(),pg_temp.ap(),pg_temp.cv()) r
$$;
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
-- The joint test. Every identity here is fixed (accounts, login, conversation 6201, Sends 301 to 329 and
-- everything derived from them), so the read's memory evidence is the same on every run. The TypeScript side
-- built its golden files from that evidence with its real context builder and its real mapper; they are
-- embedded below, byte for byte, between marker comments, and a TypeScript unit test checks that they are
-- still what its code produces and still what this file contains.
-- ===========================================================================
create function pg_temp.j_label(n integer) returns text language sql immutable as $$
  select 'The long walk along the river and everything that was said about it, part '||lpad(n::text,3,'0')
$$;
select pg_temp.use_conversation(1,6201);
select is(pg_temp.start_conversation(),'created','joint fixture: the conversation starts');
select ok(pg_temp.say(301,'My dog Bruno died last spring. Evenings feel lonely.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Evenings feel lonely since Bruno died.','explorer_words',true,
    jsonb_build_array(pg_temp.src(pg_temp.m(301),'Evenings feel lonely')))))),'joint fixture: Send 301');
select pg_temp.compass_fixture(701,1,'Sadness about my dog',301);
select pg_temp.compass_fixture(702,2,'My cat',301);
-- A real Compass topic always has at least one supporting Explorer message (the application refuses a
-- topic without one), so each fixture topic gets one, written like the topic rows with the guard off.
create function pg_temp.compass_support(topic_n integer,op_slot integer) returns void language plpgsql as $$
begin
  alter table ai.explorer_compass_topic_support disable trigger explorer_compass_topic_support_guard;
  insert into ai.explorer_compass_topic_support(conversation_id,topic_id,support_message_id,support_slot,
      actor_user_account_id,observed_operation_id,observed_reply_message_id,snapshot_id)
    values(pg_temp.cv(),pg_temp.gid(topic_n),pg_temp.m(op_slot),1,pg_temp.ac(),pg_temp.o(op_slot),pg_temp.r(op_slot),
      pg_temp.gid(10002+op_slot*10));
  alter table ai.explorer_compass_topic_support enable trigger explorer_compass_topic_support_guard;
end $$;
select pg_temp.compass_support(701,301);
select pg_temp.compass_support(702,301);
select ok(pg_temp.say(302,'I cook on Sundays. I also swim.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They cook on Sundays.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(302),'I cook on Sundays'))),
  pg_temp.note('They also swim.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(302),'I also swim')))))),
  'joint fixture: Send 302');
select ok(pg_temp.say(303,'My sister lives far away. Work is busy. I like the sea.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('Their sister lives far away.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(303),'My sister lives far away'))),
  pg_temp.note('Work is busy.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(303),'Work is busy'))),
  pg_temp.note('They seem drawn to the sea.','virtual_guide_reading',true,jsonb_build_array(pg_temp.src(pg_temp.m(303),'I like the sea')))))),
  'joint fixture: Send 303');
select ok(pg_temp.say(304,'I keep bees. I read at night.',pg_temp.memory(jsonb_build_array(
  pg_temp.note('They keep bees.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(304),'I keep bees'))),
  pg_temp.note('They read at night.','explorer_words',false,jsonb_build_array(pg_temp.src(pg_temp.m(304),'I read at night')))))),
  'joint fixture: Send 304');
select ok(pg_temp.say(305,'Not the cat now. Not the river walk either. And please do not use the lonely evenings.',
  pg_temp.memory(changes=>jsonb_build_array(pg_temp.not_now(null,pg_temp.m(305),pg_temp.gid(702)),
    pg_temp.not_now(pg_temp.j_label(2),pg_temp.m(305)),
    pg_temp.non_use('material',pg_temp.did('note',301,0),null,pg_temp.j_label(3),pg_temp.m(305))))),'joint fixture: Send 305');
-- Round 8: three stops of Send 306 that name no note are refused (this test's trigger stands in for the memory
-- rules) and stay outstanding requests to the end: a "not now" with a label, a "not now" about a Compass topic,
-- and a whole-topic "don't use that" that names no Compass topic.
create function pg_temp.j_locked() returns trigger language plpgsql as $$
begin
  if new.record_kind in ('not_now','non_use') and (new.label like 'The locked%'
      or (new.record_kind='not_now' and new.compass_topic_id is not null and new.source_message_id=pg_temp.m(306)))
    then raise exception 'solmind_explorer_memory_denied'; end if;
  return new;
end $$;
create trigger zz_test_j_locked before insert on ai.explorer_memory_conversation_record
  for each row execute function pg_temp.j_locked();
select ok(pg_temp.say(306,'Do not use anything about the dog. And stop asking me things like that.',
  pg_temp.memory(changes=>jsonb_build_array(pg_temp.non_use('topic',null,pg_temp.gid(701),pg_temp.j_label(4),pg_temp.m(306)),
    pg_temp.stop_questions(pg_temp.m(306)),pg_temp.not_now(pg_temp.j_label(6),pg_temp.m(306)),
    pg_temp.not_now('The locked drawer',pg_temp.m(306)),pg_temp.not_now(null,pg_temp.m(306),pg_temp.gid(702)),
    pg_temp.non_use('topic',null,null,'The locked cupboard',pg_temp.m(306))))),'joint fixture: Send 306');
create function pg_temp.j_send(i integer) returns boolean language sql as $$
  select pg_temp.say(i,'Message '||i||' of the joint conversation. The garden is quiet today.',pg_temp.memory(
    case when i=320 then jsonb_build_array(pg_temp.note('The garden is quiet.','explorer_words',false,
      jsonb_build_array(pg_temp.src(pg_temp.m(i),'The garden is quiet today')))) else '[]'::jsonb end,
    jsonb_build_array(pg_temp.not_now(pg_temp.j_label((i-305)*3+4),pg_temp.m(i)),
      pg_temp.non_use('material',null,null,pg_temp.j_label((i-305)*3+5),pg_temp.m(i)),
      pg_temp.not_now(pg_temp.j_label((i-305)*3+6),pg_temp.m(i)))))
$$;
select ok(pg_temp.j_send(307),'joint fixture: Send 307');
select ok(pg_temp.j_send(308),'joint fixture: Send 308');
select ok(pg_temp.j_send(309),'joint fixture: Send 309');
select ok(pg_temp.j_send(310),'joint fixture: Send 310');
select ok(pg_temp.j_send(311),'joint fixture: Send 311');
select ok(pg_temp.j_send(312),'joint fixture: Send 312');
select ok(pg_temp.j_send(313),'joint fixture: Send 313');
select ok(pg_temp.j_send(314),'joint fixture: Send 314');
select ok(pg_temp.j_send(315),'joint fixture: Send 315');
select ok(pg_temp.j_send(316),'joint fixture: Send 316');
select ok(pg_temp.j_send(317),'joint fixture: Send 317');
select ok(pg_temp.j_send(318),'joint fixture: Send 318');
select ok(pg_temp.j_send(319),'joint fixture: Send 319');
select ok(pg_temp.j_send(320),'joint fixture: Send 320');
select ok(pg_temp.j_send(321),'joint fixture: Send 321');
select ok(pg_temp.j_send(322),'joint fixture: Send 322');
select ok(pg_temp.j_send(323),'joint fixture: Send 323');
select ok(pg_temp.j_send(324),'joint fixture: Send 324');
select ok(pg_temp.say(325,'Please do not use that hobby thing.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.unclear(array[pg_temp.did('note',302,0),pg_temp.did('note',302,1)],pg_temp.j_label(64),pg_temp.m(325)),
  pg_temp.asked('clarify_non_use',stop_index=>0),
  pg_temp.not_now(pg_temp.j_label(65),pg_temp.m(325)),
  pg_temp.non_use('material',null,null,pg_temp.j_label(66),pg_temp.m(325))))),'joint fixture: Send 325, with the saved question');
select is(jsonb_build_array(jsonb_array_length(pg_temp.evidence()->'stops'),jsonb_array_length(pg_temp.evidence()->'notes'),
  pg_temp.evidence()->'question'->>'kind',
  (select jsonb_agg(distinct s->>'kind' order by s->>'kind') from jsonb_array_elements(pg_temp.evidence()->'stops') s),
  pg_temp.evidence()->'outstanding'),
  jsonb_build_array(63,6,'clarify_non_use','["non_use","non_use_pending","not_now","stop_questions"]'::jsonb,
    jsonb_build_array(jsonb_build_object('kind','not_now','scope',null,'topicId',null,'label','The locked drawer'),
      jsonb_build_object('kind','not_now','scope',null,'topicId',pg_temp.gid(702),'label',null),
      jsonb_build_object('kind','non_use','scope','topic','topicId',null,'label','The locked cupboard'))),
  'joint fixture: 63 stops in force of every kind, six current notes that are not candidates, the saved question, and three outstanding requests (round 8)');
-- What the TypeScript side was given (joint/evidence.json, joint/window.json, joint/compass_topics.json).
create function pg_temp.joint_window() returns jsonb language sql stable as $$
  select jsonb_build_object('messages',(select jsonb_agg(jsonb_build_object('id',h.ai_interaction_message_id,
      'role',case when h.sender_type='user' then 'explorer' else 'virtualGuide' end,'body',h.content_text)
      order by h.sequence_number)
    from (select * from ai.ai_interaction_message where ai_interaction_session_id=pg_temp.cv()
      order by sequence_number desc limit 24) h),
    'nextMessageId',pg_temp.m(326),
    'nextMessageBody','Only the cooking, not the swimming. And my garden is doing well this year.')
$$;
-- The TypeScript side's golden texts, byte for byte (copied by build_sql/make_joint.py from
-- src/lib/solmind/virtual-guide/__tests__/fixtures/memoryJoint.*.json; do not edit them here).
create temp table joint_golden(name text primary key,v jsonb);
-- JOINT_SECTION_BEGIN
insert into joint_golden values('section',$joint${"version":"explorer-memory-context.v1","notes":[{"id":"5bb05a7f-7161-579d-ad4d-a1a691584ff4","version":1,"whoseWords":"explorer_words","highlight":false,"state":"current","notImportant":false,"sourceRefs":[]},{"id":"1e53c0f5-9bf8-5721-9cab-695ac5f789b3","version":1,"whoseWords":"explorer_words","highlight":false,"state":"current","notImportant":false,"sourceRefs":[]},{"id":"2e1e0e24-3c14-5941-92aa-b6a1c6e962c0","version":1,"whoseWords":"virtual_guide_reading","highlight":true,"state":"current","notImportant":false,"sourceRefs":[]},{"id":"0122fbdb-b00c-5474-813f-888120edf237","version":1,"whoseWords":"explorer_words","highlight":false,"state":"current","notImportant":false,"sourceRefs":[]},{"id":"149def90-33c3-5db2-8f43-e1f2dc392d15","version":1,"whoseWords":"explorer_words","highlight":false,"state":"current","notImportant":false,"sourceRefs":[]},{"id":"d96b1365-9f44-5ba6-b082-2a66da7523bc","version":1,"whoseWords":"explorer_words","highlight":false,"state":"current","notImportant":false,"sourceRefs":["h12"]}],"stops":[{"ref":"s1","kind":"not_now","scope":null,"topicId":"f4a10000-0000-4000-8000-000000000702","label":null,"candidates":null},{"ref":"s2","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s3","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s4","kind":"non_use","scope":"topic","topicId":"f4a10000-0000-4000-8000-000000000701","label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s5","kind":"stop_questions","scope":null,"topicId":null,"label":null,"candidates":null},{"ref":"s6","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s7","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s8","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s9","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s10","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s11","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s12","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s13","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s14","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s15","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s16","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s17","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s18","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s19","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s20","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s21","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s22","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s23","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s24","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s25","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s26","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s27","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s28","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s29","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s30","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s31","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s32","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s33","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s34","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s35","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s36","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s37","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s38","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s39","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s40","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s41","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s42","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s43","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s44","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s45","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s46","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s47","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s48","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s49","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s50","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s51","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s52","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s53","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s54","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s55","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s56","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s57","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s58","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s59","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s60","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s61","kind":"non_use_pending","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":[{"id":"173376b5-ebb8-5b74-99a7-a012ec015e90","sourceRefs":[]},{"id":"2e3b6227-ad0f-5d67-a2b6-9ee38586d4f8","sourceRefs":[]}]},{"ref":"s62","kind":"not_now","scope":null,"topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null},{"ref":"s63","kind":"non_use","scope":"material","topicId":null,"label":"The long walk along the river and everything that was said about","candidates":null}],"outstanding":[{"kind":"not_now","scope":null,"topicId":null,"label":"The locked drawer"},{"kind":"not_now","scope":null,"topicId":"f4a10000-0000-4000-8000-000000000702","label":null},{"kind":"non_use","scope":"topic","topicId":null,"label":"The locked cupboard"}],"question":{"id":"6c8fbc35-ef89-5af8-beff-fa0a7736929a","kind":"clarify_non_use","stopRef":"s61","noteId":null}}$joint$::jsonb);
-- JOINT_SECTION_END
-- JOINT_PMEMORY_BEGIN
insert into joint_golden values('pmemory',$joint${"version":"explorer-memory-reply.v1","notes":[{"text":"Joint test: a new note with a pinned quote.","whoseWords":"explorer_words","highlight":true,"sources":[{"messageId":"f4a10000-0000-4000-8000-000000013251","quote":"Please do not use that hobby thing."}],"compassTopicId":"f4a10000-0000-4000-8000-000000000701"}],"changes":[{"kind":"asked","question":"clarify_non_use","stopId":null,"stopIndex":0,"pointId":null},{"kind":"non_use_unclear","pointIds":[],"label":"Joint test: something unclear","sourceMessageId":"f4a10000-0000-4000-8000-000000013261"},{"kind":"answer","questionId":"6c8fbc35-ef89-5af8-beff-fa0a7736929a","value":"confirm","scope":"material","label":"Joint test: only the first","pointIds":["173376b5-ebb8-5b74-99a7-a012ec015e90"],"compassTopicId":null,"sourceMessageId":"f4a10000-0000-4000-8000-000000013261"},{"kind":"non_use","scope":"material","pointId":"1e53c0f5-9bf8-5721-9cab-695ac5f789b3","compassTopicId":null,"label":"Joint test: that material","sourceMessageId":"f4a10000-0000-4000-8000-000000013261"},{"kind":"not_now","compassTopicId":"f4a10000-0000-4000-8000-000000000701","label":null,"sourceMessageId":"f4a10000-0000-4000-8000-000000013261"},{"kind":"correct","pointId":"5bb05a7f-7161-579d-ad4d-a1a691584ff4","expectedVersion":1,"text":"Joint test: the corrected note.","whoseWords":"explorer_words","highlight":false,"sources":[{"messageId":"f4a10000-0000-4000-8000-000000013261","quote":null}]}]}$joint$::jsonb);
-- JOINT_PMEMORY_END
-- JOINT_PMEMORY2_BEGIN
insert into joint_golden values('pmemory2',$joint${"version":"explorer-memory-reply.v1","notes":[],"changes":[{"kind":"stop_questions","sourceMessageId":"f4a10000-0000-4000-8000-000000013261"},{"kind":"retire","pointId":"2e1e0e24-3c14-5941-92aa-b6a1c6e962c0","sourceMessageId":"f4a10000-0000-4000-8000-000000013261"},{"kind":"dated_note","pointId":"0122fbdb-b00c-5474-813f-888120edf237","text":"Joint test: a dated update.","sourceMessageId":"f4a10000-0000-4000-8000-000000013261"},{"kind":"not_important","pointId":"149def90-33c3-5db2-8f43-e1f2dc392d15","sourceMessageId":"f4a10000-0000-4000-8000-000000013261"}]}$joint$::jsonb);
-- JOINT_PMEMORY2_END
-- JOINT_SOURCE_IDS_BEGIN
insert into joint_golden values('sourceIds',$joint$["0122fbdb-b00c-5474-813f-888120edf237","01689fa6-1936-52e3-8519-047efc86988b","031bbcab-d2f8-5e69-b6df-b2fd093c1249","09668499-d2a1-5c40-b5c4-c9c5659f0cbc","0d2ce090-7459-59ba-979f-28bf5092d3ab","10b3e29d-e4c6-5115-8d4b-80d440df3601","1418325f-22ee-5527-92b6-b2397dd8c619","149def90-33c3-5db2-8f43-e1f2dc392d15","15e8439d-f9a7-57c5-928c-ef5613349673","173376b5-ebb8-5b74-99a7-a012ec015e90","1e53c0f5-9bf8-5721-9cab-695ac5f789b3","1fb1ca21-9702-50b7-97b4-5f41a15c665b","2e1e0e24-3c14-5941-92aa-b6a1c6e962c0","2e3b6227-ad0f-5d67-a2b6-9ee38586d4f8","2e41af20-d6c7-5458-8d02-130dea7aa03a","36e8985a-f5e7-5cd0-af70-3195ae5489e8","3d1e92d1-34b7-5977-82f7-bca45c470a5d","3da24d72-076d-54eb-b6ec-9aa805a7e7cc","41c42758-f23b-5c31-bce9-cc4636f7b800","4699860b-c19c-5b24-a0c0-230eac08786b","47d3688c-349f-5da9-9f4d-957080a08990","4b3b4142-450b-5430-a47d-43370f50d2c9","5017b7b7-0bd1-5b4d-97fc-1720a53e03dd","58b904f2-dd9e-5895-85f3-dcbaffcb70e2","5b59e9b1-dbc6-5c71-91b1-7c0f419f60bd","5bb05a7f-7161-579d-ad4d-a1a691584ff4","5c10e521-dbca-5698-89d0-0fefbfc0b8f2","5c8beff9-522f-568a-ada2-b128ec58ad04","60da2da0-d2df-59ba-8fa8-96dcaaee62cf","632c79a3-1a63-5994-8b86-109e47bdab5a","643a5284-3bb4-5f76-ba55-43637650c0a8","6b95e875-d01a-584b-a8ec-1ca23e37ca07","6c8fbc35-ef89-5af8-beff-fa0a7736929a","6ea28aa0-be03-588e-8c90-f08882b0638a","70a479ff-ad78-50f0-ac1f-daf7cf7754e8","70d3a07e-0eef-5f0c-9037-4926c02a61b5","726cd643-a034-5c72-a8f8-887a1065a3a4","7f5f7a6e-f2ff-56b8-8bea-da3a2472bdb6","7f7e4460-3afb-5ba3-a61f-6efda84d4965","8889fccd-2bc1-59c4-ae1c-1f3a53ec43b7","898c5694-adfc-5056-ac18-8a60256f068d","8eae17ca-2961-5513-b52f-76110499f740","90e944a4-d66c-5229-9a1d-fb1f2e583bf7","9415d371-3f6a-55e8-97b3-c48fa73ad923","9b07cbc7-a9fd-525b-a18d-1ee8c0d658fd","b28a1982-eb88-54a3-8190-57d4d0fb1bd4","c03ff453-a3f8-59a5-a346-8ba2a4aa23f4","c2c974e1-6f79-5eee-9bb5-a09b284a91b0","c78036b8-b6b2-51d4-bebb-eb8c423fb4a3","ca9e04fc-3de4-52c0-9c91-84a244509cf1","caa533a8-43d8-5411-9e45-697b53766ba7","cde62caa-6231-5aec-b4f4-85a64d4bb421","d09be9eb-4ad9-597b-833a-cf73f2950752","d37a3d90-b930-55f6-8e15-c9d354745fc5","d95b0edb-a957-5115-8514-9188eee198c1","d96b1365-9f44-5ba6-b082-2a66da7523bc","de8c287e-a833-58ad-97d4-a09ebeda7d10","e1bcf4cb-5cc8-591a-84fb-24c2455847f7","e2300e05-b1f4-5991-9a6e-3bacca822fa3","e4190c74-e44d-5e1d-9c31-1dab9128e63a","e59ec7a7-2a46-5e13-88fe-94e27d808f59","e87995a3-dda9-5e8d-8855-8502f014a13f","ed5607a8-5613-55c1-a402-2d36119d6779","f42d6a0e-86c4-5b92-8804-d9a3a018bf48","f4a10000-0000-4000-8000-000000000052","f4a10000-0000-4000-8000-000000000701","f4a10000-0000-4000-8000-000000000702","f4a10000-0000-4000-8000-000000001001","f4a10000-0000-4000-8000-000000013011","f4a10000-0000-4000-8000-000000013021","f4a10000-0000-4000-8000-000000013031","f4a10000-0000-4000-8000-000000013041","f4a10000-0000-4000-8000-000000013141","f4a10000-0000-4000-8000-000000013145","f4a10000-0000-4000-8000-000000013151","f4a10000-0000-4000-8000-000000013155","f4a10000-0000-4000-8000-000000013161","f4a10000-0000-4000-8000-000000013165","f4a10000-0000-4000-8000-000000013171","f4a10000-0000-4000-8000-000000013175","f4a10000-0000-4000-8000-000000013181","f4a10000-0000-4000-8000-000000013185","f4a10000-0000-4000-8000-000000013191","f4a10000-0000-4000-8000-000000013195","f4a10000-0000-4000-8000-000000013201","f4a10000-0000-4000-8000-000000013205","f4a10000-0000-4000-8000-000000013211","f4a10000-0000-4000-8000-000000013215","f4a10000-0000-4000-8000-000000013221","f4a10000-0000-4000-8000-000000013225","f4a10000-0000-4000-8000-000000013231","f4a10000-0000-4000-8000-000000013235","f4a10000-0000-4000-8000-000000013241","f4a10000-0000-4000-8000-000000013245","f4a10000-0000-4000-8000-000000013251","f4a10000-0000-4000-8000-000000013255","f4a10000-0000-4000-8000-000000013261","f4ad2dbc-5499-52fc-b4b8-14fe96722aad","f4d63d8d-3a57-5402-a4a1-fcb9ad50f6c7","f75391b2-49fa-534b-afd0-9cc20da331f4","f8189854-7851-5afb-8ca1-189c6f21a97d","fc236301-2d55-594c-807a-a919f08c1dc5","fd0d108d-bf42-5d08-ab1c-4430e305fa29","fd47f047-1b97-5ded-9d22-a74f09bec452","fd5d03e6-3425-5963-bcb6-143751df882a"]$joint$::jsonb);
-- JOINT_SOURCE_IDS_END
create function pg_temp.golden(n text) returns jsonb language sql stable as $$ select v from joint_golden where name=n $$;
create function pg_temp.next_body() returns text language sql immutable as $$
  select 'Only the cooking, not the swimming. And my garden is doing well this year.'::text
$$;

-- The context: the fixture's own context for the next Send, carrying exactly the golden memory section
-- (63 stops, the 61 labels shortened by the real counter) under the contract version that goes with it.
select ok((select bool_and(char_length(s->>'label')<77) and count(*)=61
  from jsonb_array_elements(pg_temp.golden('section')->'stops') s where jsonb_typeof(s->'label')='string'),
  'the golden section carries 61 labels, every one shortened');
select pg_temp.make_intent(326,pg_temp.next_body(),pg_temp.tim(pg_temp.context_value_plain(pg_temp.m(326),pg_temp.next_body(),false)
  ||jsonb_build_object('contractVersion','wi007-v0.1+onboarding-fields-v2+compass-v9+memory-v1',
    'memoryContext',pg_temp.golden('section')),-360),
  array(select x::uuid from jsonb_array_elements_text(pg_temp.golden('sourceIds')) x));
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(326,body_override=>pg_temp.next_body())),
  'a context carrying exactly the TypeScript-built section, with exactly the TypeScript-built list of source identities, '
  ||'passes the real prepare step and its inspector');
select is((select source_ids from lifecycle_intent where slot=326),
  array(select x::uuid from jsonb_array_elements_text(pg_temp.golden('sourceIds')) x),
  'the list sent to the prepare step is the golden list, element for element (105 identities)');

-- The second alternative answer to this Send, settled for real and then rolled back.
create function pg_temp.joint_alternative() returns jsonb language plpgsql as $$
declare result jsonb; good boolean;
begin
  begin
    select s.outcome='ok' and s.saved_reply into good from pg_temp.settle_private(326,memory=>pg_temp.golden('pmemory2')) s;
    result:=jsonb_build_object('settled',good,
      'noSecondQuestionStop',(select count(*)=1 from ai.explorer_memory_conversation_record
        where conversation_id=pg_temp.cv() and record_kind='stop_questions'),
      'events',(select jsonb_agg(jsonb_build_array(e.point_id,e.event_kind,e.note_text,e.source_message_id) order by e.event_kind)
        from ai.explorer_memory_point_event e where e.recorded_operation_id=pg_temp.o(326)),
      'again',pg_temp.apply(326,pg_temp.golden('pmemory2'))->'changes');
    raise exception 'synthetic_rollback';
  exception when raise_exception then
    if sqlerrm<>'synthetic_rollback' then raise; end if;
  end;
  return result;
end $$;
select is(pg_temp.joint_alternative(),jsonb_build_object('settled',true,'noSecondQuestionStop',true,
  'events',jsonb_build_array(
    jsonb_build_array('0122fbdb-b00c-5474-813f-888120edf237','dated_note','Joint test: a dated update.',pg_temp.m(326)),
    jsonb_build_array('149def90-33c3-5db2-8f43-e1f2dc392d15','not_important',null,pg_temp.m(326)),
    jsonb_build_array('2e1e0e24-3c14-5941-92aa-b6a1c6e962c0','retired',null,pg_temp.m(326))),
  'again',jsonb_build_array(jsonb_build_object('kind','stop_questions','outcome','already_stopped'),
    jsonb_build_object('kind','retire','outcome','exact_replay'),
    jsonb_build_object('kind','dated_note','outcome','exact_replay'),
    jsonb_build_object('kind','not_important','outcome','exact_replay'))),
  'the second mapper-built memory part settles: a retirement, a dated note and "not that important" are recorded; '
  ||'"stop asking" changes nothing because this conversation already has one (already_stopped)');
select ok(not exists(select 1 from ai.explorer_memory_point_event where recorded_operation_id=pg_temp.o(326))
  and (select status='started' from ai.explorer_conversation_operation where operation_id=pg_temp.o(326)),
  'that alternative is undone: the Send is open again');

-- The first alternative, for real.
select ok((select outcome='ok' and saved_reply from pg_temp.settle_private(326,memory=>pg_temp.golden('pmemory'))),
  'the mapper-built memory part settles with its reply');
select is(pg_temp.apply(326,pg_temp.golden('pmemory')),jsonb_build_object('applied',true,'reason',null,
  'stopsFailure',null,'restFailure',null,
  'notes',jsonb_build_array(jsonb_build_object('outcome','stopped_passage','topic','skipped','attach','skipped')),
  'changes',jsonb_build_array(jsonb_build_object('kind','asked','outcome','exact_replay'),
    jsonb_build_object('kind','non_use_unclear','outcome','exact_replay'),
    jsonb_build_object('kind','answer','outcome','exact_replay'),
    jsonb_build_object('kind','non_use','outcome','exact_replay'),
    jsonb_build_object('kind','not_now','outcome','exact_replay'),
    jsonb_build_object('kind','correct','outcome','exact_replay'))),
  'every change of it was applied: applying the same part again finds each one already there; its note, saved and '
  ||'at once under the topic-wide stop on Compass topic 701 (checked below), is now refused as a stopped passage');
select is((select jsonb_agg(jsonb_build_array(r.stop_number,r.record_kind,r.scope,r.label,r.compass_topic_id,r.point_id,
    r.target_record_id) order by r.stop_number)
  from ai.explorer_memory_conversation_record r where r.recorded_operation_id=pg_temp.o(326) and r.stop_number is not null),
  jsonb_build_array(
    jsonb_build_array(64,'non_use_pending',null,'Joint test: something unclear',null,null,null),
    jsonb_build_array(65,'non_use','material','Joint test: only the first',null,'173376b5-ebb8-5b74-99a7-a012ec015e90',
      pg_temp.did('stop',325,0)),
    jsonb_build_array(66,'non_use','material','Joint test: that material',null,'1e53c0f5-9bf8-5721-9cab-695ac5f789b3',null),
    jsonb_build_array(67,'not_now',null,null,pg_temp.gid(701),null,null)),
  'its four stops are recorded in order: the new unclear one, the confirmed one in place of s61, the material one, "not now"');
select ok(exists(select 1 from ai.explorer_memory_conversation_record r where r.record_id=pg_temp.did('question',326,0)
    and r.question_kind='clarify_non_use' and r.target_record_id=pg_temp.did('stop',326,1)),
  'the question listed first, with stopIndex 0, is saved against the unclear stop listed after it');
select is(jsonb_build_array(pg_temp.usable('173376b5-ebb8-5b74-99a7-a012ec015e90'),pg_temp.usable('2e3b6227-ad0f-5d67-a2b6-9ee38586d4f8'),
  pg_temp.usable('1e53c0f5-9bf8-5721-9cab-695ac5f789b3'),ai.solmind_memory_stop_open_v1(pg_temp.did('stop',325,0))),
  '[false,true,false,false]'::jsonb,
  '"only the first": the chosen candidate stays out of use, the other candidate is usable again, the pending stop is settled');
select is((select jsonb_build_array(v.version_number,v.summary_text,s.source_message_id,s.span_start)
  from ai.explorer_memory_point_version v join ai.explorer_memory_point_source s on s.point_id=v.point_id
    and s.version_number=v.version_number
  where v.point_id='5bb05a7f-7161-579d-ad4d-a1a691584ff4' and v.version_number=2),
  jsonb_build_array(2,'Joint test: the corrected note.',pg_temp.m(326),null),'the correction is version 2, resting on the Send''s own message');
select is((select jsonb_build_array(v.summary_text,s.source_message_id,substr(m.content_text,s.span_start+1,s.span_length),
    exists(select 1 from ai.explorer_memory_point_topic a join ai.explorer_memory_topic_compass b on b.memory_topic_id=a.topic_id
      where a.point_id=v.point_id and b.conversation_id=pg_temp.cv() and b.compass_topic_id=pg_temp.gid(701)),
    pg_temp.usable(v.point_id))
  from ai.explorer_memory_point_version v join ai.explorer_memory_point_source s on s.point_id=v.point_id
    join ai.ai_interaction_message m on m.ai_interaction_message_id=s.source_message_id
  where v.point_id=pg_temp.did('note',326,0)),
  jsonb_build_array('Joint test: a new note with a pinned quote.',pg_temp.m(325),'Please do not use that hobby thing',true,false),
  'the new note is saved with its quote pinned (from its first to its last word) and attached to the lasting topic of Compass topic 701; '
  ||'that topic is under "don''t use that" (s4), so the note is out of use at once');
select is(jsonb_build_array(jsonb_array_length(pg_temp.evidence()->'stops'),pg_temp.evidence()->'question'),
  jsonb_build_array(66,jsonb_build_object('id',pg_temp.did('question',326,0),'kind','clarify_non_use','stopRef','s64','noteId',null)),
  'the read now lists 66 stops and the new question');
-- The next Send: the Explorer answers that question.
select ok(pg_temp.say(327,'Never mind that, you can use it.',pg_temp.memory(changes=>jsonb_build_array(
  pg_temp.answer(pg_temp.did('question',326,0),'withdraw',pg_temp.m(327))))),'the next Send answers the question');
select ok(not ai.solmind_memory_stop_open_v1(pg_temp.did('stop',326,1))
  and exists(select 1 from ai.explorer_memory_conversation_record where record_id=pg_temp.did('effect',327,0)
    and record_kind='withdrawn' and target_record_id=pg_temp.did('stop',326,1))
  and jsonb_array_length(pg_temp.evidence()->'stops')=65,
  'and the answer applies: the unclear stop is withdrawn');

-- A context that cannot fit its labels (fix A3): the application builds a context with every label cut to
-- its first character, the prepare step saves the message, no AI call is made, and the Send is settled as
-- failed with the existing reason dispatch_not_admitted.
select pg_temp.make_intent(328,'One more message.',(select jsonb_set(c,'{memoryContext,stops}',
    (select jsonb_agg(s||jsonb_build_object('label',left(s->>'label',1)) order by ord)
      from jsonb_array_elements(c->'memoryContext'->'stops') with ordinality x(s,ord)))
  from (select pg_temp.context_value(pg_temp.m(328),'One more message.',false) as c) built));
select ok((select outcome='ok' and dispatch_permitted from pg_temp.prepare_private(328,body_override=>'One more message.')),
  'the inspector accepts a context whose labels are one character each');
select ok(exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.m(328)),
  'and the prepare step saves the message');
select is((select jsonb_build_array(outcome,saved_reply) from pg_temp.settle_private(328,model=>null,minor_flag=>null,kind=>'none',
  status_name=>'failed',failure_reason=>'dispatch_not_admitted',
  memory=>pg_temp.memory(changes=>jsonb_build_array(pg_temp.not_now('A stop that must not land',pg_temp.m(328)))))),
  '["ok",false]'::jsonb,'that Send is settled as failed with the reason dispatch_not_admitted');
select ok((select pg_temp.records(328))=0
  and (select status='failed' from ai.explorer_conversation_operation where operation_id=pg_temp.o(328))
  and not exists(select 1 from ai.ai_interaction_message where ai_interaction_message_id=pg_temp.r(328)),
  'it saves no reply and no memory');
select ok(pg_temp.say(329,'And one after that.'),'and the conversation goes on with the next Send');
select * from finish();
rollback;
