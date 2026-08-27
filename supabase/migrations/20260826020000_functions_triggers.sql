-- updated_at 자동 갱신, 신규 auth.users 가입 시 profile 생성,
-- 최초 관리자가 워크스페이스를 만들며 가입하는 흐름을 지원하는 함수/트리거

-- ===================================================================
-- updated_at 자동 갱신
-- ===================================================================

create function public.set_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create trigger workspaces_set_updated_at
  before update on public.workspaces
  for each row execute function public.set_updated_at();

create trigger businesses_set_updated_at
  before update on public.businesses
  for each row execute function public.set_updated_at();

create trigger appointments_set_updated_at
  before update on public.appointments
  for each row execute function public.set_updated_at();

-- businesses.version은 낙관적 동시수정 충돌감지(PRODUCT_SPEC.md 2.2, 15.3)에 쓰이므로
-- 매 UPDATE마다 자동 증가시킨다.
create function public.bump_business_version()
returns trigger
language plpgsql
as $$
begin
  new.version = old.version + 1;
  return new;
end;
$$;

create trigger businesses_bump_version
  before update on public.businesses
  for each row execute function public.bump_business_version();

-- ===================================================================
-- auth.users -> public.profiles 자동 생성
-- ===================================================================

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, display_name, phone)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'display_name', split_part(new.email, '@', 1)),
    new.raw_user_meta_data ->> 'phone'
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- ===================================================================
-- 최초 관리자 워크스페이스 생성
-- ===================================================================

-- 로그인한 사용자가 새 워크스페이스를 만들고 그 자리에서 ADMIN+FIELD로 가입한다.
-- PRODUCT_SPEC.md 4.1: "초기 관리자 계정은 ADMIN + FIELD 권한을 함께 가진다."
-- SECURITY DEFINER로 workspace_members INSERT RLS(ADMIN만 신규멤버 추가 가능)를 우회해
-- 최초 1건의 ADMIN 멤버십을 안전하게 발급한다.
create function public.create_workspace_and_join_as_admin(workspace_name text)
returns public.workspaces
language plpgsql
security definer
set search_path = public
as $$
declare
  new_workspace public.workspaces;
begin
  if auth.uid() is null then
    raise exception 'authentication required';
  end if;

  insert into public.workspaces (name)
  values (workspace_name)
  returning * into new_workspace;

  insert into public.workspace_members (workspace_id, user_id, role)
  values
    (new_workspace.id, auth.uid(), 'ADMIN'),
    (new_workspace.id, auth.uid(), 'FIELD');

  return new_workspace;
end;
$$;

revoke all on function public.create_workspace_and_join_as_admin(text) from public;
grant execute on function public.create_workspace_and_join_as_admin(text) to authenticated;
