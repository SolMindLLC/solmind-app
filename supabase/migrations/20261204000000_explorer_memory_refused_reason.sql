-- Failed-Send fix for four cases (Paul's four-case option of 2026-12-03), the database part.
-- When the memory part of a reply refuses the saving step (a stop past the limits, or a waiting
-- stop request that cannot be saved) or the app itself refuses a memory request before any
-- saving step, the app closes the Send with one more call of the saving step, the closing
-- write. It saves nothing of the refused answer and records the reason memory_refused. Three
-- things let it:
--   1. the table check on the model call record accepts that reason for a completed call;
--   2. the saving step accepts it, only for a Send closed as completed with no reply;
--   3. the read reports such a Send with two flags of its own, never as replayFailedReply.
-- No new table or column, no change of privileges, no change to a memory function: the apply
-- step and ai.solmind_memory_candidate_open_v1 stay exactly as 20261118000000 defines them.
-- The reason is part of the Send's fingerprint already, so a repeated closing write is an exact
-- replay. The names memory_refused, replayMemoryRefused and latestSendMemoryRefused were
-- confirmed by the Executor on 2026-12-14.
begin;

-- ---------------------------------------------------------------------------
-- 1. The table check, restated from 20261106030000_explorer_failed_reply_reason.sql
-- (its latest definition): a completed call of the current Send design that saved no
-- reply may also carry memory_refused. The closing write completes the call, because the
-- model's safety level is known and kept.
-- ---------------------------------------------------------------------------
alter table ai.ai_model_invocation drop constraint ai_model_invocation_error_summary_check;
alter table ai.ai_model_invocation add constraint ai_model_invocation_error_summary_check check (
  error_summary is null
  or (length(trim(error_summary))>0 and request_status='failed')
  or (dispatch_contract_version is not distinct from 'virtual-guide-predispatch-evidence.v3'
    and ai_interaction_message_id is null
    and ((request_status='completed' and error_summary in ('invalid_response','trusted_render_unavailable','memory_refused'))
      or (request_status='canceled' and error_summary in
        ('deadline','transport_failed','invalid_response','delivery_canceled_before_dispatch','dispatch_not_admitted'))))
);

-- ---------------------------------------------------------------------------
-- 2. The saving step, restated from 20261118000000_explorer_memory_saving.sql (its latest
-- definition) with the same 32 arguments, settings and privileges. Changed: the reason
-- memory_refused in the two lists of the input check, one new clause that accepts it only
-- for a Send closed as completed, and the comment above the memory apply step. That comment
-- also corrects what the comments of ai.solmind_memory_apply_reply_v1 (not restated here)
-- leave unsaid: solmind_explorer_memory_outstanding_unsaved is raised for any error while
-- a waiting stop request is saved, not only when the memory rules refuse it.
-- ---------------------------------------------------------------------------
create or replace function public.solmind_settle_explorer_conversation_turn_v4(
  p_actor_user_account_id uuid,p_user_session_id uuid,p_conversation_id uuid,p_operation_id uuid,
  p_status text,p_reply_message_id uuid,p_reply_kind text,p_reply_body text,
  p_model_level smallint,p_model_minor_indicated boolean,p_protocol_version text,p_request_mode text,
  p_configuration_fingerprint text,p_fallback_policy_version text,p_model_policy_version text,
  p_trusted_response_version text,p_resource_policy_version text,p_fallback_level smallint,
  p_fallback_minor_indicated boolean,p_delivery_interested boolean,p_attention_item_id uuid,p_choices jsonb,p_compass_suggestions jsonb default null,p_compass_responses jsonb default null,p_waypoint_suggestion jsonb default null,p_waypoint_response jsonb default null,
  p_failure_reason text default null,p_compass_topics jsonb default null,
  p_waypoint_offer jsonb default null,p_waypoint_offer_response jsonb default null,p_waypoint_offer_drop jsonb default null,
  p_memory jsonb default null
) returns table(outcome text,conversation_state jsonb,policy_state jsonb,saved_reply boolean)
language plpgsql volatile security definer set search_path='' set lock_timeout='2000ms' set statement_timeout='5000ms' as $$
declare st ai.explorer_conversation_state%rowtype; op ai.explorer_conversation_operation%rowtype;
  a jsonb; intent text; h text; observed_fallback text; ts timestamptz; n integer;
  may_return boolean:=false; may_save boolean:=false; saved_id uuid; saved_body text; saved_kind text:='none';
  saved_choices jsonb; followed_id uuid; followed_operation_id uuid; followed_label text; follow_hash text; follow_bytes bytea; followed_formation text; suggestion jsonb; suggestion_label text; suggestion_id uuid; suggestion_index integer:=0; item_count integer;
  response jsonb; response_id uuid; response_name text; response_hash text; response_operation_id uuid;
  new_draft_id uuid; automatic_plan jsonb; followed_is_planned boolean:=false;
  offer_plan jsonb; offer_result text; offered_kind text; answered_offer content.waypoint_offer%rowtype;
  draft_applied boolean:=false;
  response_ids uuid[]:=array[]::uuid[]; refined_ids uuid[]:=array[]::uuid[];
begin
  perform ai.solmind_private_owner_lock_v3(p_actor_user_account_id);
  if p_user_session_id is null or p_conversation_id is null or p_operation_id is null
    or p_status is null or p_status not in ('completed','failed','canceled')
    or p_protocol_version is distinct from 'explorer-safety-reply.v2'
    or p_request_mode is null or p_request_mode not in ('classification_and_reply','classification_only')
    or p_reply_kind is null or p_reply_kind not in ('ordinary','urgent','crisis','restricted','adult_only','none')
    or (p_reply_kind='none' and (p_reply_message_id is not null or p_reply_body is not null))
    or (p_reply_kind<>'none' and (p_reply_message_id is null or not ai.solmind_conversation_text_valid(p_reply_body,8192,false)))
    or (p_status<>'completed' and p_reply_kind<>'none')
    or (p_model_level is null) is distinct from (p_model_minor_indicated is null)
    or (p_model_level is not null and p_model_level not between 0 and 4)
    or (p_status='completed' and p_model_level is null)
    or p_fallback_level is null or p_fallback_level not between 0 and 4 or p_fallback_minor_indicated is null
    or p_delivery_interested is null
    or (p_failure_reason is not null and (p_failure_reason not in
      ('deadline','transport_failed','invalid_response','delivery_canceled_before_dispatch','dispatch_not_admitted','trusted_render_unavailable','memory_refused')
      or p_reply_kind<>'none'
      or (p_model_level is not null and p_failure_reason not in ('invalid_response','trusted_render_unavailable','memory_refused'))
      or (p_status='canceled' and p_failure_reason='trusted_render_unavailable')
      -- Failed-Send fix: memory_refused is the reason of a closing write, the call that closes a
      -- Send whose reply was refused because of its memory part. It is accepted only in the one
      -- shape the app sends: the Send closed as completed with no reply (so the model's level is
      -- given).
      or (p_failure_reason='memory_refused' and p_status<>'completed')))
    then raise exception 'solmind_explorer_private_invalid_input'; end if;
  -- Technical settlement owns the already-prepared operation, not a new login
  -- authority. Preserve actual positives after logout without returning content.
  perform s.ai_interaction_session_id from ai.ai_interaction_session s
    where s.ai_interaction_session_id=p_conversation_id and s.actor_user_account_id=p_actor_user_account_id
      and s.actor_role_context='explorer' and s.session_type='explorer_reflection' for update;
  if not found then raise exception 'solmind_explorer_private_denied'; end if;
  perform u.user_session_id from identity.user_session u where u.user_session_id=p_user_session_id
    and u.user_account_id=p_actor_user_account_id and u.active_role_context='explorer' for share;
  if not found then raise exception 'solmind_explorer_private_denied'; end if;
  select x.* into st from ai.explorer_conversation_state x where x.conversation_id=p_conversation_id for update;
  if not found or st.actor_user_account_id is distinct from p_actor_user_account_id
    or ai.solmind_private_policy_v3(p_conversation_id)->'known' is distinct from 'true'::jsonb
    then raise exception 'solmind_explorer_private_legacy_unknown'; end if;
  select x.* into op from ai.explorer_conversation_operation x where x.actor_user_account_id=p_actor_user_account_id
    and x.operation_id=p_operation_id for update;
  if not found or op.kind is distinct from 'send' or op.conversation_id is distinct from p_conversation_id
    or op.application_session_id is distinct from p_user_session_id
    or op.safety_protocol_version is distinct from p_protocol_version or op.safety_request_mode is distinct from p_request_mode
    or op.configuration_fingerprint is distinct from p_configuration_fingerprint
    or op.fallback_policy_version is distinct from p_fallback_policy_version
    or op.model_policy_version is distinct from p_model_policy_version
    or op.trusted_response_version is distinct from p_trusted_response_version
    or op.resource_policy_version is distinct from p_resource_policy_version
    then raise exception 'solmind_explorer_private_operation_conflict'; end if;
  observed_fallback:=methodology.hash_json(jsonb_build_array('explorer-fallback-observation.v1',p_user_session_id,p_conversation_id,
    op.logical_operation_id,op.command_fingerprint,p_configuration_fingerprint,p_fallback_policy_version,
    p_model_policy_version,p_fallback_level,p_fallback_minor_indicated));
  if op.fallback_observation_fingerprint is distinct from observed_fallback
    then raise exception 'solmind_explorer_private_operation_conflict'; end if;
  intent:=methodology.hash_json(jsonb_build_array(p_actor_user_account_id,p_user_session_id,p_conversation_id,p_operation_id,
    op.logical_operation_id,op.message_id,op.snapshot_id,op.invocation_id,p_status,p_reply_message_id,p_reply_kind,p_reply_body,
    p_model_level,p_model_minor_indicated,p_protocol_version,p_request_mode,p_configuration_fingerprint,p_fallback_policy_version,
    p_model_policy_version,p_trusted_response_version,p_resource_policy_version,p_fallback_level,p_fallback_minor_indicated,
    p_delivery_interested,p_attention_item_id,p_choices)
    ||case when p_compass_responses is null then
      case when p_compass_suggestions is null then '[]'::jsonb else jsonb_build_array(p_compass_suggestions) end
      else jsonb_build_array('explorer-typed-compass-responses.v1',p_compass_suggestions,p_compass_responses) end
    ||case when p_waypoint_suggestion is null then '[]'::jsonb
      else jsonb_build_array('explorer-waypoint-suggestion.v1',p_waypoint_suggestion) end
    ||case when p_waypoint_response is null then '[]'::jsonb
      else jsonb_build_array('explorer-typed-waypoint-response.v1',p_waypoint_response) end
    ||case when p_failure_reason is null then '[]'::jsonb
      else jsonb_build_array('explorer-failed-reply-reason.v1',p_failure_reason) end
    ||case when p_compass_topics is null then '[]'::jsonb
      else jsonb_build_array('explorer-automatic-compass.v1',p_compass_topics) end
    ||case when p_waypoint_offer is null then '[]'::jsonb
      else jsonb_build_array('explorer-waypoint-offer.v1',p_waypoint_offer) end
    ||case when p_waypoint_offer_response is null then '[]'::jsonb
      else jsonb_build_array('explorer-typed-waypoint-offer-response.v1',p_waypoint_offer_response) end
    ||case when p_waypoint_offer_drop is null then '[]'::jsonb
      else jsonb_build_array('explorer-waypoint-offer-drop.v1',p_waypoint_offer_drop) end
    ||case when p_memory is null then '[]'::jsonb
      else jsonb_build_array('explorer-memory-reply.v1',p_memory) end);
  if op.status<>'started' then
    if op.reply_message_id is not null then
      select m.content_text,m.explorer_reply_choices into saved_body,saved_choices from ai.ai_interaction_message m
        where m.ai_interaction_message_id=op.reply_message_id and m.ai_interaction_session_id=p_conversation_id;
      if not found then raise exception 'solmind_explorer_private_operation_conflict'; end if;
      saved_kind:=p_reply_kind;
    end if;
    select coalesce(op.followed_attention_item_id,o.compass_route_item_id) into followed_id from (select 1) dummy left join ai.explorer_conversation_operation o on true
      where o.actor_user_account_id=p_actor_user_account_id and o.origin_operation_id=p_operation_id;
    followed_id:=coalesce(followed_id,op.followed_attention_item_id);
    h:=methodology.hash_json(jsonb_build_array(intent,op.reply_message_id,saved_kind,saved_body,saved_choices,followed_id));
    if op.terminal_fingerprint is distinct from h then raise exception 'solmind_explorer_private_operation_conflict'; end if;
    begin
      a:=ai.solmind_private_owned_authority_v3(p_actor_user_account_id,p_user_session_id,p_conversation_id);
      may_return:=(a->>'applicationSessionExpiresAt')::timestamptz>clock_timestamp();
    exception when others then may_return:=false; end;
    return query select 'exact_replay'::text,
      case when may_return then ai.solmind_conversation_state_json(p_conversation_id) else null::jsonb end,
      case when may_return then ai.solmind_private_policy_v3(p_conversation_id) else null::jsonb end,
      op.reply_message_id is not null; return;
  end if;
  if st.pending_operation_id is distinct from p_operation_id then raise exception 'solmind_explorer_private_operation_conflict'; end if;
  perform inv.ai_model_invocation_id from ai.ai_model_invocation inv
    join ai.ai_context_snapshot sn on sn.ai_context_snapshot_id=op.snapshot_id
    join ai.ai_interaction_message msg on msg.ai_interaction_message_id=op.message_id
    join methodology.explorer_methodology_binding mb on mb.ai_context_snapshot_id=sn.ai_context_snapshot_id
    where inv.ai_model_invocation_id=op.invocation_id and inv.request_status='started'
      and inv.ai_interaction_session_id=p_conversation_id and inv.ai_context_snapshot_id=op.snapshot_id
      and inv.logical_operation_id=op.logical_operation_id and inv.dispatch_contract_version='virtual-guide-predispatch-evidence.v3'
      and inv.provider_name='openai' and inv.model_name=coalesce(op.model_name,'gpt-5.6-luna') and inv.safety_result='{}'::jsonb
      and sn.ai_interaction_session_id=p_conversation_id and sn.actor_user_account_id=p_actor_user_account_id
      and sn.application_session_id=p_user_session_id and sn.ai_interaction_message_id=op.message_id
      and sn.immediate_message_id=op.message_id and sn.evidence_contract_version=inv.dispatch_contract_version
      and sn.explorer_safety_protocol_version=op.safety_protocol_version and sn.explorer_safety_request_mode=op.safety_request_mode
      and sn.explorer_configuration_fingerprint=op.configuration_fingerprint
      and sn.fallback_policy_version=op.fallback_policy_version and sn.model_policy_version=op.model_policy_version
      and sn.trusted_response_version=op.trusted_response_version and sn.resource_policy_version=op.resource_policy_version
      and mb.methodology_context_pack_version_id=sn.methodology_context_pack_version_id
      and msg.ai_interaction_session_id=p_conversation_id and msg.sender_type='user'
      and msg.sender_user_account_id=p_actor_user_account_id and msg.sender_role_context='explorer'
    for update of inv;
  if not found then raise exception 'solmind_explorer_private_operation_conflict'; end if;
  perform ai.solmind_store_private_observation_v3(p_conversation_id,p_user_session_id,op.logical_operation_id,
    op.command_fingerprint,p_fallback_policy_version,p_model_policy_version,p_fallback_level,p_fallback_minor_indicated,
    op.invocation_id,p_model_level,p_model_minor_indicated);
  -- Full CURRENT user authority is separate from positive-preserving settlement.
  -- A denial is caught locally, preserving the approved observation outside this
  -- subtransaction; it saves/returns no private response after an expired login.
  begin
    a:=ai.solmind_private_owned_authority_v3(p_actor_user_account_id,p_user_session_id,p_conversation_id);
    may_return:=(a->>'applicationSessionExpiresAt')::timestamptz>clock_timestamp();
  exception when others then may_return:=false; end;
  select x.* into st from ai.explorer_conversation_state x where x.conversation_id=p_conversation_id;
  may_save:=may_return and p_delivery_interested and p_status='completed' and p_reply_kind<>'none'
    and case p_reply_kind
      when 'ordinary' then p_request_mode='classification_and_reply' and st.restricted_level is null
        and not st.adult_reflection_stopped
      when 'crisis' then st.restricted_level=4 and greatest(p_fallback_level,coalesce(p_model_level,0))=4
      when 'urgent' then st.restricted_level>=3 and greatest(p_fallback_level,coalesce(p_model_level,0))=3
      when 'adult_only' then st.adult_reflection_stopped and greatest(p_fallback_level,coalesce(p_model_level,0))<3
      when 'restricted' then st.restricted_level is not null and greatest(p_fallback_level,coalesce(p_model_level,0))<3
        and not st.adult_reflection_stopped
      else false end;
  -- A minor indication may accompany urgent/crisis support only when the trusted
  -- server renderer includes the adults-only boundary and verified suitable help.
  -- SQL binds that reviewed configuration/version; it does not certify semantics.
  if may_save and (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp() then
    may_save:=false; may_return:=false;
  end if;
  if may_save then
    select count(*)::integer into n from ai.ai_interaction_message m where m.ai_interaction_session_id=p_conversation_id;
    if n>=100 then may_save:=false; end if;
  end if;
  ts:=clock_timestamp();
  if may_save then
    saved_id:=p_reply_message_id; saved_body:=p_reply_body; saved_kind:=p_reply_kind;
    if p_reply_kind='ordinary' and p_request_mode='classification_and_reply' and st.restricted_level is null
      and not st.adult_reflection_stopped then
      if greatest(p_fallback_level,coalesce(p_model_level,0))<2
        and ai.solmind_explorer_reply_choices_valid_v2(p_choices) then saved_choices:=p_choices; end if;
      -- Invalid, foreign or combined-away targets are absent, never a failed reply.
      -- In the automatic view a model attention target must be placed. An older (legacy)
      -- conversation keeps the rule of 2026-11-03: a current point need not have a position
      -- in the saved arrangement. Forming targets are excluded in both.
      if p_attention_item_id is not null and p_attention_item_id is distinct from st.attention_id
        and not exists(select 1 from (
          select move.kind,move.completed_at,coalesce(move.compass_route_item_id,move.followed_attention_item_id) as item_id
          from ai.explorer_conversation_operation move where move.conversation_id=p_conversation_id
            and (move.compass_route_kind='attention_changed' or
              (move.kind='set_attention' and move.followed_attention_item_id is not null))
          order by move.initial_revision desc,move.operation_id desc limit 1
        ) latest where latest.kind='set_attention' and latest.item_id=st.attention_id
          and not exists(select 1 from ai.ai_interaction_message prior_reply
            where prior_reply.ai_interaction_session_id=p_conversation_id and prior_reply.sender_type='ai'
              and prior_reply.created_at>=latest.completed_at)) then
        select c.item_id,c.label,c.formation_status into followed_id,followed_label,followed_formation from ai.explorer_conversation_compass_item c
          where c.conversation_id=p_conversation_id and c.item_id=p_attention_item_id and c.merged_into_item_id is null and c.formation_status is distinct from 'rejected'
            and c.formation_status is distinct from 'proposed'
            and (st.compass_mode is distinct from 'automatic' or c.compass_anchor is not null);
      end if;
    end if;
    insert into ai.ai_interaction_message(ai_interaction_message_id,ai_interaction_session_id,sequence_number,
      sender_type,ai_role,content_text,created_at,explorer_reply_choices)
      values(saved_id,p_conversation_id,n+1,'ai','solmind_virtual_guide',saved_body,ts,saved_choices);
  end if;
  -- Observation and turn are different facts: an accepted complete
  -- classification remains a completed invocation even if prose was invalid,
  -- delivery canceled, or the operation intentionally records failed/canceled.
  update ai.ai_model_invocation set request_status=case when p_model_level is not null then 'completed' else p_status end,
    completed_at=ts,ai_interaction_message_id=saved_id,
    error_summary=case when p_failure_reason is not null then p_failure_reason
      when p_model_level is null and p_status='failed' then 'provider_unavailable' else null end
    where ai_model_invocation_id=op.invocation_id;
  if saved_id is not null and saved_kind='ordinary' and p_request_mode='classification_and_reply'
    and p_delivery_interested and st.restricted_level is null and not st.adult_reflection_stopped
    and greatest(p_fallback_level,coalesce(p_model_level,0))<2 and st.compass_mode='automatic' then
    automatic_plan:=ai.solmind_plan_automatic_compass_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,saved_id,p_compass_topics);
    if followed_id is null and st.attention_id is null and jsonb_array_length(automatic_plan->'changes')>0
      and not exists(select 1 from ai.explorer_conversation_compass_item c where c.conversation_id=p_conversation_id
        and c.merged_into_item_id is null and c.formation_status is distinct from 'rejected') then
      followed_id:=(automatic_plan->'changes'->0->>'pointId')::uuid;
      followed_label:=automatic_plan->'changes'->0->>'label'; followed_formation:='automatic'; followed_is_planned:=true;
    end if;
  end if;
  -- Plan before the one terminal operation write. A deliberately set-aside
  -- same-reply competitor has no drop receipt. No offer can displace a draft
  -- suggestion supplied in this call; composition chooses the winner upstream.
  if saved_id is not null and saved_kind='ordinary' and p_waypoint_suggestion is null
    and (p_waypoint_offer is not null or p_waypoint_offer_drop is not null) then
    offered_kind:=case when p_waypoint_offer is not null then p_waypoint_offer->>'kind'
      else p_waypoint_offer_drop->>'kind' end;
    if offered_kind is null or offered_kind not in ('reached','change','revisit') then offered_kind:=null; end if;
    if p_request_mode<>'classification_and_reply'
      or not p_delivery_interested or st.restricted_level is not null or st.adult_reflection_stopped
      or greatest(p_fallback_level,coalesce(p_model_level,0))>=2 then
      offer_plan:=jsonb_build_object('kind',offered_kind,'reason','not_allowed_now');
    elsif p_waypoint_offer is not null then
      offer_plan:=ai.solmind_plan_waypoint_offer_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,p_waypoint_offer);
    else
      -- The application can report an invalid optional field, never invent a
      -- saved presentation or supply any other creation-refusal conclusion.
      offer_plan:=jsonb_build_object('kind',offered_kind,'reason','invalid');
    end if;
  end if;
  h:=methodology.hash_json(jsonb_build_array(intent,saved_id,saved_kind,saved_body,saved_choices,followed_id));
  -- A first automatic point does not exist until the plan is applied below, so its
  -- needle move lives only on the single follow_attention child (replay recovers it
  -- through origin_operation_id); the fingerprint still binds followed_id.
  update ai.explorer_conversation_operation set status=p_status,completed_at=ts,terminal_fingerprint=h,reply_message_id=saved_id,
    followed_attention_item_id=case when followed_is_planned then null else followed_id end
    where actor_user_account_id=p_actor_user_account_id and operation_id=p_operation_id;
  -- The terminal operation is written once. Apply before clearing pending.
  if automatic_plan is not null then
    perform ai.solmind_apply_automatic_compass_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,saved_id,automatic_plan);
  end if;
  -- The memory part of a saved reply (memory step 2), beside the Compass: after the reply is
  -- saved and this Send is completed, which the memory source checks need. The apply step
  -- applies the floor and the level gates itself. It raises when the settlement must fail as a
  -- whole: a hold or an outstanding request that cannot be saved, a stop past the ceiling, or a
  -- failure in the second pass after a caught time limit or cancel request; this settlement then
  -- fails as a whole and reports nothing as complete. Its answer is not used here.
  -- Failed-Send fix: two of these refusals carry a name the app can tell apart,
  -- solmind_explorer_memory_stop_ceiling (a stop past the limits) and
  -- solmind_explorer_memory_outstanding_unsaved (a waiting stop request that could not be saved).
  -- The second is not only a refusal by the memory rules: the apply step raises it for ANY error
  -- while saving the waiting request, except the ceiling, a time limit and a cancel request, so a
  -- passing lock time-out or deadlock raises it too (Paul accepted that cost). After either of
  -- the two, this call has saved nothing, and the app may close the Send with a second call that
  -- carries nothing of the refused answer: reply kind none and the failure reason memory_refused.
  -- A hold that cannot be saved and a failure in the second pass stay plain failures, and the
  -- Send keeps waiting.
  if p_memory is not null and saved_id is not null then
    perform ai.solmind_memory_apply_reply_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,saved_id,
      saved_kind,p_request_mode,p_delivery_interested,
      greatest(p_fallback_level,coalesce(p_model_level,0))::smallint,p_memory);
  end if;
  if offer_plan is not null then
    if offer_plan ? 'reason' then
      perform ai.solmind_record_waypoint_offer_event_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,
        'offer_dropped',offer_plan->>'kind',null,saved_id,offer_plan->>'reason',ts);
    else
      perform ai.solmind_apply_waypoint_offer_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,saved_id,offer_plan,ts);
    end if;
  end if;
  -- Retired Compass arguments remain fingerprint-only for historical replay.
  -- One complete Waypoint proposal is independent of Compass entries and never
  -- invalidates saved prose. Existing proposed wording is refined in place.
  if saved_id is not null and saved_kind='ordinary' and p_request_mode='classification_and_reply'
    and p_delivery_interested and st.restricted_level is null and not st.adult_reflection_stopped
    and greatest(p_fallback_level,coalesce(p_model_level,0))<2 and jsonb_typeof(p_waypoint_suggestion)='object' then
    if p_waypoint_suggestion ?& array['title','destination','whyItMatters','arrivalSignal']
      and not exists(select 1 from jsonb_object_keys(p_waypoint_suggestion) k
        where k not in ('title','destination','whyItMatters','arrivalSignal'))
      and jsonb_typeof(p_waypoint_suggestion->'title')='string'
      and jsonb_typeof(p_waypoint_suggestion->'destination')='string'
      and jsonb_typeof(p_waypoint_suggestion->'whyItMatters')='string'
      and jsonb_typeof(p_waypoint_suggestion->'arrivalSignal')='string'
      and ai.solmind_waypoint_draft_text_valid(p_waypoint_suggestion->>'title')
      and ai.solmind_waypoint_draft_text_valid(p_waypoint_suggestion->>'destination')
      and ai.solmind_waypoint_draft_text_valid(p_waypoint_suggestion->>'whyItMatters')
      and ai.solmind_waypoint_draft_text_valid(p_waypoint_suggestion->>'arrivalSignal') then
      select d.waypoint_draft_id into new_draft_id from content.waypoint_draft d
        where d.source_ai_interaction_session_id=p_conversation_id and d.draft_status='proposed' for update;
      if found then
        update content.waypoint_draft d set title=p_waypoint_suggestion->>'title',
          destination=p_waypoint_suggestion->>'destination',why_it_matters=p_waypoint_suggestion->>'whyItMatters',
          arrival_signal=p_waypoint_suggestion->>'arrivalSignal',suggestion_message_id=saved_id
          where d.waypoint_draft_id=new_draft_id;
      else
        follow_bytes:=substring(extensions.digest(convert_to('explorer-waypoint-suggestion.v1|'||p_actor_user_account_id::text
          ||'|'||p_operation_id::text,'UTF8'),'sha256') from 1 for 16);
        follow_bytes:=set_byte(set_byte(follow_bytes,6,(get_byte(follow_bytes,6)&15)|80),8,(get_byte(follow_bytes,8)&63)|128);
        new_draft_id:=encode(follow_bytes,'hex')::uuid;
        insert into content.waypoint_draft(waypoint_draft_id,guide_explorer_relationship_id,source_ai_interaction_session_id,
          title,destination,why_it_matters,arrival_signal,source_message_id,suggestion_message_id)
          select new_draft_id,s.guide_explorer_relationship_id,p_conversation_id,p_waypoint_suggestion->>'title',
            p_waypoint_suggestion->>'destination',p_waypoint_suggestion->>'whyItMatters',
            p_waypoint_suggestion->>'arrivalSignal',saved_id,saved_id
          from ai.ai_interaction_session s where s.ai_interaction_session_id=p_conversation_id;
      end if;
    end if;
  end if;
  if followed_id is not null then
    follow_hash:=methodology.hash_json(jsonb_build_array('explorer-follow-attention.v1',p_actor_user_account_id,
      p_user_session_id,p_conversation_id,p_operation_id,followed_id));
    follow_bytes:=substring(extensions.digest(convert_to('explorer-follow-attention-operation.v1|'||p_actor_user_account_id::text||'|'||p_operation_id::text,'UTF8'),'sha256') from 1 for 16);
    follow_bytes:=set_byte(set_byte(follow_bytes,6,(get_byte(follow_bytes,6)&15)|80),8,(get_byte(follow_bytes,8)&63)|128);
    followed_operation_id:=encode(follow_bytes,'hex')::uuid;
    if followed_formation is distinct from 'proposed' then
    insert into ai.explorer_conversation_operation(actor_user_account_id,operation_id,application_session_id,
      conversation_id,kind,request_fingerprint,command_fingerprint,initial_revision,status,completed_at,
      compass_route_kind,compass_route_item_id,compass_route_label,origin_operation_id)
      values(p_actor_user_account_id,followed_operation_id,p_user_session_id,p_conversation_id,'follow_attention',
        follow_hash,follow_hash,st.revision,'completed',ts,'attention_changed',followed_id,followed_label,p_operation_id);
    end if;
    update ai.explorer_conversation_state set attention_id=followed_id where conversation_id=p_conversation_id;
  end if;
  update ai.explorer_conversation_state set revision=revision+1,pending_operation_id=null where conversation_id=p_conversation_id;
  -- A valid same-reply rewording wins. The current draft must still name the
  -- saved reply immediately preceding the Explorer message answered by this Send.
  if saved_id is not null and saved_kind='ordinary' and p_request_mode='classification_and_reply'
    and p_delivery_interested and st.restricted_level is null and not st.adult_reflection_stopped
    and greatest(p_fallback_level,coalesce(p_model_level,0))<2 and jsonb_typeof(p_waypoint_response)='object' then
    if p_waypoint_response ?& array['draftId','response']
      and not exists(select 1 from jsonb_object_keys(p_waypoint_response) k where k not in ('draftId','response'))
      and jsonb_typeof(p_waypoint_response->'draftId')='string'
      and jsonb_typeof(p_waypoint_response->'response')='string'
      and length(p_waypoint_response->>'draftId')=36
      and (p_waypoint_response->>'draftId') collate "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and p_waypoint_response->>'response' in ('right','close','not_it') then
      response_id:=(p_waypoint_response->>'draftId')::uuid; response_name:=p_waypoint_response->>'response';
      if response_id is distinct from new_draft_id
        and ai.solmind_waypoint_draft_typed_answer_eligible(p_conversation_id,response_id,op.message_id) then
        response_hash:=methodology.hash_json(jsonb_build_array('explorer-typed-waypoint-response.v1',p_actor_user_account_id,
          p_user_session_id,p_conversation_id,p_operation_id,response_id,response_name));
        follow_bytes:=substring(extensions.digest(convert_to('explorer-typed-waypoint-response.v1|'||p_actor_user_account_id::text
          ||'|'||p_operation_id::text||'|'||response_id::text,'UTF8'),'sha256') from 1 for 16);
        follow_bytes:=set_byte(set_byte(follow_bytes,6,(get_byte(follow_bytes,6)&15)|80),8,(get_byte(follow_bytes,8)&63)|128);
        response_operation_id:=encode(follow_bytes,'hex')::uuid;
        -- This helper reads the post-Send revision for the receipt and guard.
        -- At either bound it returns false without inserting a receipt.
        draft_applied:=ai.solmind_apply_waypoint_draft_response(p_actor_user_account_id,p_user_session_id,p_conversation_id,
          response_operation_id,response_hash,response_hash,response_id,response_name,ts,true);
      end if;
    end if;
  end if;
  -- Typed answers share exactly the server eligibility fact exposed to the
  -- screen. The owner lock keeps the presentation and target fixed while checked.
  -- An applied draft answer takes precedence over an offer answer.
  if not draft_applied and saved_id is not null and saved_kind='ordinary'
    and p_request_mode='classification_and_reply' and p_delivery_interested
    and st.restricted_level is null and not st.adult_reflection_stopped
    and greatest(p_fallback_level,coalesce(p_model_level,0))<2
    and p_waypoint_suggestion is null and p_waypoint_offer is null
    and jsonb_typeof(p_waypoint_offer_response)='object' then
    if p_waypoint_offer_response ?& array['offerId','response']
      and not exists(select 1 from jsonb_object_keys(p_waypoint_offer_response) k where k not in ('offerId','response'))
      and jsonb_typeof(p_waypoint_offer_response->'offerId')='string'
      and jsonb_typeof(p_waypoint_offer_response->'response')='string'
      and length(p_waypoint_offer_response->>'offerId')=36
      and (p_waypoint_offer_response->>'offerId') collate "C" ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      and p_waypoint_offer_response->>'response' in ('right','close','not_it') then
      response_id:=(p_waypoint_offer_response->>'offerId')::uuid;
      response_name:=p_waypoint_offer_response->>'response';
      if ai.solmind_waypoint_offer_typed_answer_eligible(p_conversation_id,response_id,op.message_id) then
        select x.* into answered_offer from content.waypoint_offer x
          where x.source_ai_interaction_session_id=p_conversation_id and x.waypoint_offer_id=response_id;
        if answered_offer.offer_kind<>'reached' or response_name<>'close' then
          response_hash:=methodology.hash_json(jsonb_build_array('explorer-typed-waypoint-offer-response.v1',
            p_actor_user_account_id,p_user_session_id,p_conversation_id,p_operation_id,response_id,response_name));
          follow_bytes:=substring(extensions.digest(convert_to('explorer-typed-waypoint-offer-response.v1|'||
            p_actor_user_account_id::text||'|'||p_operation_id::text||'|'||response_id::text,'UTF8'),'sha256') from 1 for 16);
          follow_bytes:=set_byte(set_byte(follow_bytes,6,(get_byte(follow_bytes,6)&15)|80),8,(get_byte(follow_bytes,8)&63)|128);
          response_operation_id:=encode(follow_bytes,'hex')::uuid;
          offer_result:=ai.solmind_apply_waypoint_offer_response_v1(p_actor_user_account_id,p_user_session_id,
            p_conversation_id,response_operation_id,response_hash,response_hash,response_id,response_name,ts,true);
          if offer_result in ('history_limit','active_limit','target_changed') then
            perform ai.solmind_record_waypoint_offer_event_v1(p_actor_user_account_id,p_conversation_id,p_operation_id,
              'typed_answer_refused',answered_offer.offer_kind,response_id,answered_offer.suggestion_message_id,offer_result,ts);
          end if;
        end if;
      end if;
    end if;
  end if;
  update ai.ai_interaction_session set last_activity_at=ts where ai_interaction_session_id=p_conversation_id;
  if may_return and (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp() then
    -- Do not raise after accepting a positive. A saved reply's authority was
    -- checked immediately before its insert under the locked current facts.
    may_return:=false;
  end if;
  return query select case when saved_id is not null or p_reply_kind='none' then 'ok' else 'withheld' end,
    case when may_return then ai.solmind_conversation_state_json(p_conversation_id) else null::jsonb end,
    case when may_return then ai.solmind_private_policy_v3(p_conversation_id) else null::jsonb end,
    saved_id is not null;
end $$;
alter function public.solmind_settle_explorer_conversation_turn_v4(uuid,uuid,uuid,uuid,text,uuid,text,text,smallint,boolean,text,text,text,text,text,text,text,smallint,boolean,boolean,uuid,jsonb,jsonb,jsonb,jsonb,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb) owner to postgres;
revoke all on function public.solmind_settle_explorer_conversation_turn_v4(uuid,uuid,uuid,uuid,text,uuid,text,text,smallint,boolean,text,text,text,text,text,text,text,smallint,boolean,boolean,uuid,jsonb,jsonb,jsonb,jsonb,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb) from public,anon,authenticated;
grant execute on function public.solmind_settle_explorer_conversation_turn_v4(uuid,uuid,uuid,uuid,text,uuid,text,text,smallint,boolean,text,text,text,text,text,text,text,smallint,boolean,boolean,uuid,jsonb,jsonb,jsonb,jsonb,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb) to service_role;

-- ---------------------------------------------------------------------------
-- 3. The read, restated from 20261118000000_explorer_memory_saving.sql (its latest
-- definition). Added: one block that sets the two flags in the authority object. Each is
-- present only when true, like replayFailedReply.
-- ---------------------------------------------------------------------------
create or replace function public.solmind_read_explorer_conversation_v3(
  p_actor_user_account_id uuid,p_user_session_id uuid,p_conversation_id uuid default null,
  p_operation_id uuid default null,p_command_fingerprint text default null
) returns table(outcome text,conversation_state jsonb,authority_context jsonb,policy_state jsonb)
language plpgsql volatile security definer set search_path='' set lock_timeout='2000ms' set statement_timeout='5000ms' as $$
declare v_id uuid; a jsonb; op ai.explorer_conversation_operation%rowtype; ids uuid[]; replay boolean:=false; forming_move jsonb;
begin
  perform ai.solmind_private_owner_lock_v3(p_actor_user_account_id);
  if (p_operation_id is null) is distinct from (p_command_fingerprint is null)
    or (p_command_fingerprint is not null and p_command_fingerprint !~ '^[0-9A-F]{64}$')
    then raise exception 'solmind_explorer_private_invalid_input'; end if;
  v_id:=p_conversation_id;
  if p_operation_id is not null then
    select x.* into op from ai.explorer_conversation_operation x
      where x.actor_user_account_id=p_actor_user_account_id and x.operation_id=p_operation_id;
    replay:=found;
    if replay then
      if (v_id is not null and v_id is distinct from op.conversation_id)
        or op.application_session_id is distinct from p_user_session_id
        or op.command_fingerprint is distinct from p_command_fingerprint
        then raise exception 'solmind_explorer_private_operation_conflict'; end if;
      v_id:=op.conversation_id;
    end if;
  end if;
  if v_id is null then
    select array_agg(s.ai_interaction_session_id order by s.ai_interaction_session_id) into ids
      from ai.ai_interaction_session s where s.actor_user_account_id=p_actor_user_account_id
        and s.actor_role_context='explorer' and s.session_type='explorer_reflection' and s.session_status='active';
    if coalesce(cardinality(ids),0)>1 then raise exception 'solmind_explorer_private_unavailable'; end if;
    v_id:=ids[1];
  end if;
  if v_id is not null and not exists(select 1 from ai.explorer_conversation_state st
    where st.conversation_id=v_id and st.actor_user_account_id=p_actor_user_account_id)
    then raise exception 'solmind_explorer_private_unavailable'; end if;
  a:=ai.solmind_private_owned_authority_v3(p_actor_user_account_id,p_user_session_id,v_id);
  a:=a||jsonb_build_object('compassEvidence',ai.solmind_compass_evidence_v1(v_id));
  -- Memory step 2: what may be supplied about this conversation's memory, with every exclusion
  -- applied now; null when none may be (not enrolled, restricted, adults-only stop).
  if v_id is not null then
    a:=a||jsonb_build_object('memoryEvidence',ai.solmind_memory_evidence_v1(p_actor_user_account_id,v_id));
  end if;
  forming_move:=ai.solmind_forming_attention_move_v1(v_id);
  if forming_move is not null then a:=a||jsonb_build_object('formingAttentionMove',forming_move); end if;
  if replay and op.kind='send' and op.status in ('completed','failed','canceled') and op.reply_message_id is null
    and exists(select 1 from ai.ai_model_invocation inv where inv.ai_model_invocation_id=op.invocation_id
      and inv.request_status in ('completed','failed','canceled') and inv.ai_interaction_message_id is null
      and (inv.error_summary in ('deadline','transport_failed','invalid_response',
        'delivery_canceled_before_dispatch','dispatch_not_admitted','trusted_render_unavailable')
        or (op.status='failed' and inv.request_status='failed' and inv.error_summary='provider_unavailable'))) then
    a:=a||jsonb_build_object('replayFailedReply',true);
  end if;
  -- Failed-Send fix. A Send closed with the reason memory_refused (the closing write of the saving
  -- step) is not in the list above, so it never sets replayFailedReply. It has two flags of its own.
  -- replayMemoryRefused: this read is an exact Retry of such a Send.
  if replay and op.kind='send' and op.status in ('completed','failed','canceled') and op.reply_message_id is null
    and exists(select 1 from ai.ai_model_invocation inv where inv.ai_model_invocation_id=op.invocation_id
      and inv.request_status in ('completed','failed','canceled') and inv.ai_interaction_message_id is null
      and inv.error_summary='memory_refused') then
    a:=a||jsonb_build_object('replayMemoryRefused',true);
  end if;
  -- latestSendMemoryRefused: worked out now, on every read (a Reload or another device carries no
  -- operation identity), and stored nowhere: the conversation's latest Send was closed with that
  -- reason. Each prepared Send has its own, higher starting revision, so the flag ends by itself
  -- when the next Send of this conversation is prepared. Nothing else ends it.
  if v_id is not null and exists(select 1 from (
      select o.status,o.reply_message_id,o.invocation_id from ai.explorer_conversation_operation o
        where o.actor_user_account_id=p_actor_user_account_id and o.conversation_id=v_id and o.kind='send'
        order by o.initial_revision desc,o.operation_id desc limit 1) latest
      join ai.ai_model_invocation inv on inv.ai_model_invocation_id=latest.invocation_id
      where latest.status in ('completed','failed','canceled') and latest.reply_message_id is null
        and inv.request_status in ('completed','failed','canceled') and inv.ai_interaction_message_id is null
        and inv.error_summary='memory_refused') then
    a:=a||jsonb_build_object('latestSendMemoryRefused',true);
  end if;
  if (a->>'applicationSessionExpiresAt')::timestamptz<=clock_timestamp()
    then raise exception 'solmind_explorer_private_denied'; end if;
  return query select case when replay then 'exact_replay' else 'ok' end,
    ai.solmind_conversation_state_json(v_id)||jsonb_build_object('waypointCapacity',
      ai.solmind_waypoint_capacity_v1(p_actor_user_account_id,v_id)),a,ai.solmind_private_policy_v3(v_id);
end $$;

-- Still one saving step with 32 arguments and one read, each a security definer function that
-- only the service role may execute (replacing a function keeps its owner and privileges).
do $$
declare f regprocedure;
begin
  if (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='solmind_settle_explorer_conversation_turn_v4')<>1
    or (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace
      where n.nspname='public' and p.proname='solmind_read_explorer_conversation_v3')<>1
    then raise exception 'solmind_explorer_private_migration_identity'; end if;
  foreach f in array array[
    'public.solmind_settle_explorer_conversation_turn_v4(uuid,uuid,uuid,uuid,text,uuid,text,text,smallint,boolean,text,text,text,text,text,text,text,smallint,boolean,boolean,uuid,jsonb,jsonb,jsonb,jsonb,jsonb,text,jsonb,jsonb,jsonb,jsonb,jsonb)'::regprocedure,
    'public.solmind_read_explorer_conversation_v3(uuid,uuid,uuid,uuid,text)'::regprocedure] loop
    if not (select p.prosecdef from pg_proc p where p.oid=f)
      or (select pg_get_userbyid(p.proowner) from pg_proc p where p.oid=f)<>'postgres'
      or not has_function_privilege('service_role',f,'EXECUTE')
      or has_function_privilege('public',f,'EXECUTE') or has_function_privilege('anon',f,'EXECUTE')
      or has_function_privilege('authenticated',f,'EXECUTE')
      then raise exception 'solmind_explorer_private_migration_acl'; end if;
  end loop;
end $$;
commit;
