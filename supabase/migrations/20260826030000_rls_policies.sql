-- Row Level Security
-- PRODUCT_SPEC.md 4.2: 모든 공개 스키마 테이블에 RLS 활성화, 사용자는 자신이 속한
-- 워크스페이스 데이터만 읽고 쓸 수 있어야 한다.
--
-- 참고: business/appointment/activity 등 업무 테이블의 "필드 단위" 권한 차이
-- (예: CALLER는 담당자·상태·메모만 수정 가능, business_no 등 원본정보는 수정 불가)는
-- Postgres RLS의 컬럼 단위 정책만으로 표현하기 어려워 API 레이어(Zod 스키마 + 서버 검증)에서
-- 강제한다. RLS는 "다른 워크스페이스 데이터 접근 차단"이라는 핵심 보안경계를 담당한다.

-- ===================================================================
-- 헬퍼 함수 (SECURITY DEFINER: workspace_members RLS와 순환참조 방지)
-- ===================================================================

create function public.is_workspace_member(p_workspace_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = auth.uid()
  );
$$;

create function public.has_workspace_role(p_workspace_id uuid, p_roles public.user_role[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.workspace_members wm
    where wm.workspace_id = p_workspace_id
      and wm.user_id = auth.uid()
      and wm.role = any(p_roles)
  );
$$;

revoke all on function public.is_workspace_member(uuid) from public;
grant execute on function public.is_workspace_member(uuid) to authenticated;
revoke all on function public.has_workspace_role(uuid, public.user_role[]) from public;
grant execute on function public.has_workspace_role(uuid, public.user_role[]) to authenticated;

-- ===================================================================
-- workspaces
-- ===================================================================

alter table public.workspaces enable row level security;

create policy workspaces_select on public.workspaces
  for select to authenticated
  using (public.is_workspace_member(id));

-- 신규 워크스페이스 생성은 create_workspace_and_join_as_admin() RPC(SECURITY DEFINER)로만
-- 수행한다. 클라이언트의 직접 INSERT는 막는다(정책 없음 = 기본 거부).

create policy workspaces_update on public.workspaces
  for update to authenticated
  using (public.has_workspace_role(id, array['ADMIN']::public.user_role[]))
  with check (public.has_workspace_role(id, array['ADMIN']::public.user_role[]));

-- ===================================================================
-- profiles
-- ===================================================================

alter table public.profiles enable row level security;

-- 같은 워크스페이스 멤버끼리는 담당자 배정 등을 위해 서로의 프로필을 볼 수 있어야 한다.
create policy profiles_select on public.profiles
  for select to authenticated
  using (
    id = auth.uid()
    or exists (
      select 1
      from public.workspace_members mine
      join public.workspace_members theirs on theirs.workspace_id = mine.workspace_id
      where mine.user_id = auth.uid()
        and theirs.user_id = profiles.id
    )
  );

-- 본인 프로필만 직접 수정 가능(표시명·연락처). is_active 등 관리 항목은 서버(service role)에서 처리한다.
create policy profiles_update_self on public.profiles
  for update to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

-- ===================================================================
-- workspace_members
-- ===================================================================

alter table public.workspace_members enable row level security;

create policy workspace_members_select on public.workspace_members
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy workspace_members_insert on public.workspace_members
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

create policy workspace_members_update on public.workspace_members
  for update to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]))
  with check (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

create policy workspace_members_delete on public.workspace_members
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

-- ===================================================================
-- recommendation_rules
-- ===================================================================

alter table public.recommendation_rules enable row level security;

-- workspace_id가 null인 행은 시스템 기본규칙으로 모든 로그인 사용자가 읽을 수 있다.
create policy recommendation_rules_select on public.recommendation_rules
  for select to authenticated
  using (
    workspace_id is null
    or public.is_workspace_member(workspace_id)
  );

create policy recommendation_rules_insert on public.recommendation_rules
  for insert to authenticated
  with check (
    workspace_id is not null
    and public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  );

create policy recommendation_rules_update on public.recommendation_rules
  for update to authenticated
  using (
    workspace_id is not null
    and public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  )
  with check (
    workspace_id is not null
    and public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  );

create policy recommendation_rules_delete on public.recommendation_rules
  for delete to authenticated
  using (
    workspace_id is not null
    and public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  );

-- ===================================================================
-- import_runs (ADMIN만 업로드 실행)
-- ===================================================================

alter table public.import_runs enable row level security;

create policy import_runs_select on public.import_runs
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy import_runs_insert on public.import_runs
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

create policy import_runs_update on public.import_runs
  for update to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]))
  with check (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

-- ===================================================================
-- businesses
-- ===================================================================

alter table public.businesses enable row level security;

create policy businesses_select on public.businesses
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy businesses_insert on public.businesses
  for insert to authenticated
  with check (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

create policy businesses_update on public.businesses
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

create policy businesses_delete on public.businesses
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

-- ===================================================================
-- activities
-- ===================================================================

alter table public.activities enable row level security;

create policy activities_select on public.activities
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy activities_insert on public.activities
  for insert to authenticated
  with check (
    public.is_workspace_member(workspace_id)
    and actor_id = auth.uid()
  );

-- 소프트삭제(is_deleted)와 오탈자 정정은 작성자 본인 또는 ADMIN만 가능하다.
create policy activities_update on public.activities
  for update to authenticated
  using (
    actor_id = auth.uid()
    or public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  )
  with check (
    actor_id = auth.uid()
    or public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[])
  );

-- ===================================================================
-- appointments
-- ===================================================================

alter table public.appointments enable row level security;

create policy appointments_select on public.appointments
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy appointments_insert on public.appointments
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id));

create policy appointments_update on public.appointments
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

create policy appointments_delete on public.appointments
  for delete to authenticated
  using (public.has_workspace_role(workspace_id, array['ADMIN']::public.user_role[]));

-- ===================================================================
-- saved_region_presets
-- ===================================================================

alter table public.saved_region_presets enable row level security;

create policy saved_region_presets_select on public.saved_region_presets
  for select to authenticated
  using (public.is_workspace_member(workspace_id));

create policy saved_region_presets_insert on public.saved_region_presets
  for insert to authenticated
  with check (public.is_workspace_member(workspace_id));

create policy saved_region_presets_update on public.saved_region_presets
  for update to authenticated
  using (public.is_workspace_member(workspace_id))
  with check (public.is_workspace_member(workspace_id));

create policy saved_region_presets_delete on public.saved_region_presets
  for delete to authenticated
  using (public.is_workspace_member(workspace_id));

-- ===================================================================
-- sync_mutations
-- ===================================================================

alter table public.sync_mutations enable row level security;

create policy sync_mutations_select on public.sync_mutations
  for select to authenticated
  using (user_id = auth.uid() and public.is_workspace_member(workspace_id));

create policy sync_mutations_insert on public.sync_mutations
  for insert to authenticated
  with check (user_id = auth.uid() and public.is_workspace_member(workspace_id));
