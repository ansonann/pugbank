-- =========================================================================
-- 小巴銀行 PUG BANK · Lover Vinyl Edition (客製化 100 件事 + 自訂曲目 + 約會邀請)
-- 使用方式：整份複製貼到 Supabase -> SQL Editor -> 點擊 Run
-- （若之前已執行過舊版 SQL，這份腳本支援直接安全升級並更新 100 件專屬清單！）
-- =========================================================================

-- 1. 建立／升級資料表
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null unique check (role in ('fox', 'husky')),
  display_name text not null,
  emoji text not null,
  points integer not null default 200 check (points >= 0),
  updated_at timestamptz not null default now()
);

create table if not exists public.bank_state (
  id integer primary key default 1 check (id = 1),
  activated boolean not null default false,
  activated_at timestamptz,
  joint_fund integer not null default 520 check (joint_fund >= 0),
  start_date date not null default '2026-12-18',
  updated_at timestamptz not null default now()
);

create sequence if not exists public.bucket_custom_id_seq start with 101;

create table if not exists public.bucket_items (
  id integer primary key,
  title text not null,
  category text not null,
  difficulty text not null default '中級',
  fox_reward integer not null default 30,
  husky_reward integer not null default 30,
  joint_reward integer not null default 40,
  is_custom boolean not null default false,
  created_by text not null default 'system',
  completed boolean not null default false,
  completed_at timestamptz,
  completed_by text
);

-- 若舊表已存在，補上新欄位（難度、自訂、回憶拍立得照片與心得、共同基金夢想目標）
alter table public.bucket_items add column if not exists difficulty text not null default '中級';
alter table public.bucket_items add column if not exists is_custom boolean not null default false;
alter table public.bucket_items add column if not exists created_by text not null default 'system';
alter table public.bucket_items add column if not exists photo_data text default '';
alter table public.bucket_items add column if not exists memory_note text default '';

alter table public.bank_state add column if not exists dream_title text not null default '✈️ 雙人出國看劇旅行基金';
alter table public.bank_state add column if not exists dream_target integer not null default 2000;

create table if not exists public.date_invitations (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  from_role text not null check (from_role in ('fox', 'husky')),
  to_role text not null check (to_role in ('fox', 'husky')),
  bucket_item_id integer references public.bucket_items(id) on delete set null,
  title text not null,
  proposed_time text default '',
  note text default '',
  status text not null default 'pending' check (status in ('pending', 'accepted', 'reschedule')),
  responded_at timestamptz
);

create table if not exists public.transactions (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  actor_role text not null check (actor_role in ('fox', 'husky', 'system')),
  action_type text not null,
  title text not null,
  amount integer not null,
  target text not null,
  note text default ''
);

create table if not exists public.coupons (
  id uuid primary key default gen_random_uuid(),
  created_at timestamptz not null default now(),
  owner_role text not null check (owner_role in ('fox', 'husky')),
  title text not null,
  description text default '',
  cost integer not null check (cost > 0),
  used boolean not null default false,
  used_at timestamptz
);

insert into public.bank_state (id, activated, joint_fund, start_date)
values (1, false, 520, '2026-12-18')
on conflict (id) do nothing;

-- 2. 啟用列層級安全鎖 (RLS)
alter table public.profiles enable row level security;
alter table public.bank_state enable row level security;
alter table public.bucket_items enable row level security;
alter table public.date_invitations enable row level security;
alter table public.transactions enable row level security;
alter table public.coupons enable row level security;

drop policy if exists "auth_read_profiles" on public.profiles;
create policy "auth_read_profiles" on public.profiles for select to authenticated using (true);

drop policy if exists "auth_read_bank_state" on public.bank_state;
create policy "auth_read_bank_state" on public.bank_state for select to authenticated using (true);

drop policy if exists "auth_read_bucket_items" on public.bucket_items;
create policy "auth_read_bucket_items" on public.bucket_items for select to authenticated using (true);

drop policy if exists "auth_read_date_invitations" on public.date_invitations;
create policy "auth_read_date_invitations" on public.date_invitations for select to authenticated using (true);

drop policy if exists "auth_read_transactions" on public.transactions;
create policy "auth_read_transactions" on public.transactions for select to authenticated using (true);

drop policy if exists "auth_read_coupons" on public.coupons;
create policy "auth_read_coupons" on public.coupons for select to authenticated using (true);

-- 3. 綁定兩人帳號的輔助函數
create or replace function public.bind_couple_accounts(
  p_fox_email text,
  p_husky_email text
)
returns text
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  v_fox_id uuid;
  v_husky_id uuid;
begin
  select id into v_fox_id from auth.users where lower(email) = lower(p_fox_email) limit 1;
  select id into v_husky_id from auth.users where lower(email) = lower(p_husky_email) limit 1;

  if v_fox_id is null then
    raise exception '找不到小狐狸帳號: %，請先在 Authentication -> Users 建立', p_fox_email;
  end if;
  if v_husky_id is null then
    raise exception '找不到大狗帳號: %，請先在 Authentication -> Users 建立', p_husky_email;
  end if;

  insert into public.profiles (id, role, display_name, emoji, points)
  values (v_fox_id, 'fox', '小狐狸', '🦊', 200)
  on conflict (role) do update set id = excluded.id;

  insert into public.profiles (id, role, display_name, emoji, points)
  values (v_husky_id, 'husky', '大狗', '🐺', 200)
  on conflict (role) do update set id = excluded.id;

  return '成功綁定小狐狸與大狗帳號！';
end;
$$;

-- 4. 核心身份鎖定 RPC 函數

create or replace function public.activate_card()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role text;
  v_already boolean;
begin
  select role into v_role from public.profiles where id = auth.uid();
  if v_role is null then raise exception '未綁定的帳號'; end if;

  select activated into v_already from public.bank_state where id = 1;
  if v_already then return jsonb_build_object('status', 'already_activated'); end if;

  if v_role <> 'husky' then
    raise exception '只有持卡人 TZU CHUN（大狗）可以正式開卡喔！';
  end if;

  update public.bank_state set activated = true, activated_at = now(), updated_at = now() where id = 1;

  insert into public.transactions (actor_role, action_type, title, amount, target, note)
  values ('husky', 'activate', '正式簽署開卡 · Lover Vinyl Edition', 520, 'joint', '2026/12/18 小巴銀行正式啟用');

  return jsonb_build_object('status', 'activated');
end;
$$;

create or replace function public.transfer_points(
  p_target text,
  p_amount integer,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_my_role text;
  v_partner_role text;
  v_my_points integer;
begin
  if p_amount is null or p_amount <= 0 or p_amount > 10000 then
    raise exception '轉帳金額必須介於 1 到 10000 之間';
  end if;
  if p_target not in ('partner', 'joint') then
    raise exception '無效的轉帳對象';
  end if;

  select role, points into v_my_role, v_my_points from public.profiles where id = auth.uid() for update;
  if v_my_role is null then raise exception '未綁定的帳號'; end if;
  if v_my_points < p_amount then raise exception '你的積分餘額不足喔（目前餘額 %）', v_my_points; end if;

  v_partner_role := case when v_my_role = 'fox' then 'husky' else 'fox' end;

  update public.profiles set points = points - p_amount, updated_at = now() where role = v_my_role;

  if p_target = 'partner' then
    update public.profiles set points = points + p_amount, updated_at = now() where role = v_partner_role;
    insert into public.transactions (actor_role, action_type, title, amount, target, note)
    values (v_my_role, 'transfer', '愛心轉帳給對方', p_amount, v_partner_role, coalesce(p_note, ''));
  else
    update public.bank_state set joint_fund = joint_fund + p_amount, updated_at = now() where id = 1;
    insert into public.transactions (actor_role, action_type, title, amount, target, note)
    values (v_my_role, 'deposit_joint', '存入雙人共同基金', p_amount, 'joint', coalesce(p_note, ''));
  end if;

  return jsonb_build_object('status', 'ok');
end;
$$;

create or replace function public.award_partner_task(
  p_title text,
  p_amount integer,
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_my_role text;
  v_partner_role text;
begin
  if p_amount is null or p_amount <= 0 or p_amount > 500 then
    raise exception '單次頒發積分需介於 1 到 500 之間';
  end if;

  select role into v_my_role from public.profiles where id = auth.uid();
  if v_my_role is null then raise exception '未綁定的帳號'; end if;

  v_partner_role := case when v_my_role = 'fox' then 'husky' else 'fox' end;

  update public.profiles set points = points + p_amount, updated_at = now() where role = v_partner_role;

  insert into public.transactions (actor_role, action_type, title, amount, target, note)
  values (v_my_role, 'award_task', coalesce(nullif(trim(p_title), ''), '暖心表現獎勵'), p_amount, v_partner_role, coalesce(p_note, ''));

  return jsonb_build_object('status', 'ok', 'awarded_to', v_partner_role);
end;
$$;

create or replace function public.redeem_coupon(
  p_title text,
  p_description text,
  p_cost integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_my_role text;
  v_my_points integer;
begin
  if p_cost is null or p_cost <= 0 then raise exception '無效的兌換金額'; end if;

  select role, points into v_my_role, v_my_points from public.profiles where id = auth.uid() for update;
  if v_my_role is null then raise exception '未綁定的帳號'; end if;
  if v_my_points < p_cost then raise exception '積分不足，還差 % 分才能兌換喔！', (p_cost - v_my_points); end if;

  update public.profiles set points = points - p_cost, updated_at = now() where role = v_my_role;

  insert into public.coupons (owner_role, title, description, cost)
  values (v_my_role, p_title, coalesce(p_description, ''), p_cost);

  insert into public.transactions (actor_role, action_type, title, amount, target, note)
  values (v_my_role, 'redeem_coupon', '兌換特權券：' || p_title, -p_cost, v_my_role, '');

  return jsonb_build_object('status', 'ok');
end;
$$;

create or replace function public.use_coupon(p_coupon_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_my_role text;
  v_coupon record;
begin
  select role into v_my_role from public.profiles where id = auth.uid();
  if v_my_role is null then raise exception '未綁定的帳號'; end if;

  select * into v_coupon from public.coupons where id = p_coupon_id for update;
  if not found then raise exception '找不到這張券'; end if;
  if v_coupon.used then raise exception '這張券已經核銷過囉'; end if;

  update public.coupons set used = true, used_at = now() where id = p_coupon_id;

  insert into public.transactions (actor_role, action_type, title, amount, target, note)
  values (v_my_role, 'use_coupon', '已核銷：' || v_coupon.title, 0, v_coupon.owner_role, '');

  return jsonb_build_object('status', 'ok');
end;
$$;

drop function if exists public.complete_bucket_item(integer);
create or replace function public.complete_bucket_item(
  p_item_id integer,
  p_memory_note text default '',
  p_photo_data text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_my_role text;
  v_item record;
begin
  select role into v_my_role from public.profiles where id = auth.uid();
  if v_my_role is null then raise exception '未綁定的帳號'; end if;

  select * into v_item from public.bucket_items where id = p_item_id for update;
  if not found then raise exception '找不到這個曲目項目'; end if;
  if v_item.completed then return jsonb_build_object('status', 'already_completed'); end if;

  update public.bucket_items
  set completed = true,
      completed_at = now(),
      completed_by = v_my_role,
      memory_note = coalesce(p_memory_note, ''),
      photo_data = coalesce(p_photo_data, '')
  where id = p_item_id;

  update public.profiles set points = points + v_item.fox_reward, updated_at = now() where role = 'fox';
  update public.profiles set points = points + v_item.husky_reward, updated_at = now() where role = 'husky';
  update public.bank_state set joint_fund = joint_fund + v_item.joint_reward, updated_at = now() where id = 1;

  insert into public.transactions (actor_role, action_type, title, amount, target, note)
  values (v_my_role, 'bucket_complete', '解鎖 Track #' || lpad(v_item.id::text, 3, '0') || ' ' || v_item.title, v_item.joint_reward, 'joint', '難易度：' || v_item.difficulty || ' · 雙方各 +' || v_item.fox_reward);

  return jsonb_build_object('status', 'ok');
end;
$$;

-- 補傳／編輯曲目回憶拍立得照片與心得
create or replace function public.update_bucket_memory(
  p_item_id integer,
  p_memory_note text default '',
  p_photo_data text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_my_role text;
begin
  select role into v_my_role from public.profiles where id = auth.uid();
  if v_my_role is null then raise exception '未綁定的帳號'; end if;

  update public.bucket_items
  set memory_note = coalesce(p_memory_note, memory_note),
      photo_data = coalesce(p_photo_data, photo_data)
  where id = p_item_id;

  return jsonb_build_object('status', 'ok');
end;
$$;

-- 更新雙人共同基金夢想目標
create or replace function public.update_dream_goal(
  p_title text,
  p_target integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_my_role text;
begin
  select role into v_my_role from public.profiles where id = auth.uid();
  if v_my_role is null then raise exception '未綁定的帳號'; end if;
  if trim(coalesce(p_title, '')) = '' then raise exception '請輸入夢想目標名稱'; end if;
  if p_target is null or p_target < 100 or p_target > 100000 then raise exception '目標分數請設在 100～100000 之間'; end if;

  update public.bank_state
  set dream_title = trim(p_title),
      dream_target = p_target,
      updated_at = now()
  where id = 1;

  return jsonb_build_object('status', 'ok');
end;
$$;

-- 4-7. 新增自訂曲目（可自訂分類、難易度與積分）
create or replace function public.add_custom_bucket_item(
  p_title text,
  p_category text,
  p_difficulty text,
  p_personal_reward integer,
  p_joint_reward integer
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_my_role text;
  v_new_id integer;
begin
  select role into v_my_role from public.profiles where id = auth.uid();
  if v_my_role is null then raise exception '未綁定的帳號'; end if;
  if trim(coalesce(p_title, '')) = '' then raise exception '請輸入想一起做的事情'; end if;
  if p_personal_reward < 5 or p_personal_reward > 500 then raise exception '個人獎勵積分請設定在 5～500 之間'; end if;
  if p_joint_reward < 0 or p_joint_reward > 1000 then raise exception '共同基金獎勵請設定在 0～1000 之間'; end if;

  v_new_id := greatest(nextval('public.bucket_custom_id_seq'), (select coalesce(max(id), 100) + 1 from public.bucket_items));

  insert into public.bucket_items (id, title, category, difficulty, fox_reward, husky_reward, joint_reward, is_custom, created_by)
  values (
    v_new_id,
    trim(p_title),
    coalesce(nullif(trim(p_category), ''), '自訂曲目'),
    coalesce(nullif(trim(p_difficulty), ''), '中級'),
    p_personal_reward,
    p_personal_reward,
    p_joint_reward,
    true,
    v_my_role
  );

  return jsonb_build_object('status', 'ok', 'id', v_new_id);
end;
$$;

-- 4-8. 提出約會邀請（發給對方）
create or replace function public.create_invitation(
  p_title text,
  p_bucket_item_id integer default null,
  p_proposed_time text default '',
  p_note text default ''
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_my_role text;
  v_partner_role text;
begin
  select role into v_my_role from public.profiles where id = auth.uid();
  if v_my_role is null then raise exception '未綁定的帳號'; end if;
  if trim(coalesce(p_title, '')) = '' then raise exception '請輸入邀請內容'; end if;

  v_partner_role := case when v_my_role = 'fox' then 'husky' else 'fox' end;

  insert into public.date_invitations (from_role, to_role, bucket_item_id, title, proposed_time, note, status)
  values (v_my_role, v_partner_role, p_bucket_item_id, trim(p_title), coalesce(p_proposed_time, ''), coalesce(p_note, ''), 'pending');

  return jsonb_build_object('status', 'ok');
end;
$$;

-- 4-9. 回覆約會邀請（只有收到邀請的對方可以回覆）
create or replace function public.respond_invitation(
  p_invitation_id uuid,
  p_status text
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_my_role text;
  v_inv record;
begin
  if p_status not in ('accepted', 'reschedule') then raise exception '無效的回覆狀態'; end if;
  select role into v_my_role from public.profiles where id = auth.uid();
  if v_my_role is null then raise exception '未綁定的帳號'; end if;

  select * into v_inv from public.date_invitations where id = p_invitation_id for update;
  if not found then raise exception '找不到這則邀請'; end if;
  if v_inv.to_role <> v_my_role then raise exception '只有收到邀請的那一方可以回覆喔！'; end if;

  update public.date_invitations
  set status = p_status, responded_at = now()
  where id = p_invitation_id;

  if p_status = 'accepted' then
    insert into public.transactions (actor_role, action_type, title, amount, target, note)
    values (v_my_role, 'invite_accepted', '接受約會邀請：' || v_inv.title, 0, v_inv.from_role, coalesce(v_inv.proposed_time, ''));
  end if;

  return jsonb_build_object('status', 'ok');
end;
$$;

-- 授權登入使用者呼叫所有 RPC
grant execute on function public.activate_card() to authenticated;
grant execute on function public.transfer_points(text, integer, text) to authenticated;
grant execute on function public.award_partner_task(text, integer, text) to authenticated;
grant execute on function public.redeem_coupon(text, text, integer) to authenticated;
grant execute on function public.use_coupon(uuid) to authenticated;
grant execute on function public.complete_bucket_item(integer, text, text) to authenticated;
grant execute on function public.update_bucket_memory(integer, text, text) to authenticated;
grant execute on function public.update_dream_goal(text, integer) to authenticated;
grant execute on function public.add_custom_bucket_item(text, text, text, integer, integer) to authenticated;
grant execute on function public.create_invitation(text, integer, text, text) to authenticated;
grant execute on function public.respond_invitation(uuid, text) to authenticated;

-- 5. 開啟即時同步 (Supabase Realtime)
do $$ begin alter publication supabase_realtime add table public.profiles; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.bank_state; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.bucket_items; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.date_invitations; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.transactions; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.coupons; exception when duplicate_object then null; end $$;

-- 6. 寫入（或覆蓋更新）專屬 100 首戀愛曲目（含難易度分級積分）
insert into public.bucket_items (id, title, category, difficulty, fox_reward, husky_reward, joint_reward, is_custom, created_by) values
(1, '一起聽完一整張《Lover》黑膠', '音樂劇＆黑膠', '簡單', 15, 15, 20, false, 'system'),
(2, '一起去看音樂劇', '音樂劇＆黑膠', '中級', 30, 30, 40, false, 'system'),
(3, '去探班大狗的音樂劇工作', '音樂劇＆黑膠', '中級', 30, 30, 40, false, 'system'),
(4, '一起逛黑膠唱片行', '音樂劇＆黑膠', '中級', 30, 30, 40, false, 'system'),
(5, '一起去 KTV', '音樂劇＆黑膠', '中級', 30, 30, 40, false, 'system'),
(6, '一起錄一首合唱的歌', '音樂劇＆黑膠', '進階', 50, 50, 80, false, 'system'),
(7, '幫我們錄的歌拍一支小 MV', '音樂劇＆黑膠', '進階', 50, 50, 80, false, 'system'),
(8, '一起去看演唱會', '音樂劇＆黑膠', '進階', 50, 50, 80, false, 'system'),
(9, '一起去聽 Live House', '音樂劇＆黑膠', '中級', 30, 30, 40, false, 'system'),
(10, '建立兩個人的共同歌單', '音樂劇＆黑膠', '簡單', 15, 15, 20, false, 'system'),
(11, '戴同一副耳機散步聽歌', '音樂劇＆黑膠', '簡單', 15, 15, 20, false, 'system'),
(12, '去黑膠酒吧微醺聽歌', '音樂劇＆黑膠', '中級', 30, 30, 40, false, 'system'),
(13, '下雨天窩在房間聽黑膠', '音樂劇＆黑膠', '簡單', 15, 15, 20, false, 'system'),
(14, '互相幫對方挑一張黑膠', '音樂劇＆黑膠', '中級', 30, 30, 40, false, 'system'),
(15, '一起去聽露天音樂祭', '音樂劇＆黑膠', '進階', 50, 50, 80, false, 'system'),
(16, '一起重溫《三個不結婚的女人》', '音樂劇＆黑膠', '簡單', 15, 15, 20, false, 'system'),
(17, '收集兩人的看劇與演出票根', '音樂劇＆黑膠', '中級', 30, 30, 40, false, 'system'),
(18, '去韓國大學路看音樂劇', '音樂劇＆黑膠', '史詩', 100, 100, 180, false, 'system'),
(19, '去倫敦西區看音樂劇', '音樂劇＆黑膠', '史詩', 100, 100, 180, false, 'system'),
(20, '去紐約百老匯看音樂劇', '音樂劇＆黑膠', '史詩', 100, 100, 180, false, 'system'),
(21, '一起去咖啡廳工作', '拍片＆咖啡廳', '簡單', 15, 15, 20, false, 'system'),
(22, '一起去咖啡廳探店拍照', '拍片＆咖啡廳', '簡單', 15, 15, 20, false, 'system'),
(23, '一起拍片記錄生活', '拍片＆咖啡廳', '中級', 30, 30, 40, false, 'system'),
(24, '拍一支兩人的情侶 Vlog', '拍片＆咖啡廳', '中級', 30, 30, 40, false, 'system'),
(25, '幫對方拍一組街頭寫真', '拍片＆咖啡廳', '中級', 30, 30, 40, false, 'system'),
(26, '大狗客串小狐狸的拍片計畫', '拍片＆咖啡廳', '中級', 30, 30, 40, false, 'system'),
(27, '一起拍人生四格拍貼機', '拍片＆咖啡廳', '簡單', 15, 15, 20, false, 'system'),
(28, '用底片相機拍完一整捲日常', '拍片＆咖啡廳', '進階', 50, 50, 80, false, 'system'),
(29, '去深夜咖啡廳聊天工作', '拍片＆咖啡廳', '中級', 30, 30, 40, false, 'system'),
(30, '一起去逛獨立書店', '拍片＆咖啡廳', '簡單', 15, 15, 20, false, 'system'),
(31, '一起看展覽或美術館', '拍片＆咖啡廳', '中級', 30, 30, 40, false, 'system'),
(32, '週末睡到自然醒吃早午餐', '拍片＆咖啡廳', '簡單', 15, 15, 20, false, 'system'),
(33, '去老宅甜點店吃布丁', '拍片＆咖啡廳', '簡單', 15, 15, 20, false, 'system'),
(34, '在家一起手沖咖啡', '拍片＆咖啡廳', '簡單', 15, 15, 20, false, 'system'),
(35, '一起做一次甜點', '拍片＆咖啡廳', '中級', 30, 30, 40, false, 'system'),
(36, '一起逛 IKEA 幻想未來的家', '拍片＆咖啡廳', '簡單', 15, 15, 20, false, 'system'),
(37, '拍一支兩人的默契 Q&A 影片', '拍片＆咖啡廳', '中級', 30, 30, 40, false, 'system'),
(38, '幫對方拍出滿意的新頭貼', '拍片＆咖啡廳', '簡單', 15, 15, 20, false, 'system'),
(39, '整理相簿做一本小回憶冊', '拍片＆咖啡廳', '進階', 50, 50, 80, false, 'system'),
(40, '剪一支屬於我們的年度回顧片', '拍片＆咖啡廳', '史詩', 100, 100, 180, false, 'system'),
(41, '一起搭高鐵回高雄', '旅行＆高雄', '中級', 30, 30, 40, false, 'system'),
(42, '帶對方逛彼此高雄長大的地方', '旅行＆高雄', '進階', 50, 50, 80, false, 'system'),
(43, '在西子灣或旗津看夕陽', '旅行＆高雄', '進階', 50, 50, 80, false, 'system'),
(44, '一起逛高雄駁二特區', '旅行＆高雄', '中級', 30, 30, 40, false, 'system'),
(45, '一起逛高雄瑞豐夜市', '旅行＆高雄', '中級', 30, 30, 40, false, 'system'),
(46, '一起去北海岸看海', '旅行＆高雄', '中級', 30, 30, 40, false, 'system'),
(47, '一起去宜蘭或花蓮兩天一夜', '旅行＆高雄', '進階', 50, 50, 80, false, 'system'),
(48, '一起去台南吃爆美食', '旅行＆高雄', '進階', 50, 50, 80, false, 'system'),
(49, '一起去泡溫泉', '旅行＆高雄', '進階', 50, 50, 80, false, 'system'),
(50, '一起去看台北夜景', '旅行＆高雄', '簡單', 15, 15, 20, false, 'system'),
(51, '一起去台灣離島旅行', '旅行＆高雄', '史詩', 100, 100, 180, false, 'system'),
(52, '來一場說走就走的輕旅行', '旅行＆高雄', '進階', 50, 50, 80, false, 'system'),
(53, '一起去露營看星星', '旅行＆高雄', '進階', 50, 50, 80, false, 'system'),
(54, '第一次兩個人一起出國', '旅行＆高雄', '史詩', 100, 100, 180, false, 'system'),
(55, '一起去日本旅行', '旅行＆高雄', '史詩', 100, 100, 180, false, 'system'),
(56, '一起去泰國度假', '旅行＆高雄', '史詩', 100, 100, 180, false, 'system'),
(57, '一起去歐洲旅行', '旅行＆高雄', '史詩', 100, 100, 180, false, 'system'),
(58, '一起去國外逛彩虹街區', '旅行＆高雄', '史詩', 100, 100, 180, false, 'system'),
(59, '在飯店叫 Room Service 當廢人', '旅行＆高雄', '中級', 30, 30, 40, false, 'system'),
(60, '一起看一場日出', '旅行＆高雄', '進階', 50, 50, 80, false, 'system'),
(61, '在外面大方牽手親親抱抱', '親密＆微醺', '簡單', 15, 15, 20, false, 'system'),
(62, '散步到一半突然偷親對方', '親密＆微醺', '簡單', 15, 15, 20, false, 'system'),
(63, '一起去按摩放鬆', '親密＆微醺', '中級', 30, 30, 40, false, 'system'),
(64, '在家幫對方精油按摩', '親密＆微醺', '中級', 30, 30, 40, false, 'system'),
(65, '一起約色色', '親密＆微醺', '進階', 50, 50, 80, false, 'system'),
(66, '聊聊彼此的開放式關係默契', '親密＆微醺', '中級', 30, 30, 40, false, 'system'),
(67, '約完色色回家抱緊緊溫存', '親密＆微醺', '進階', 50, 50, 80, false, 'system'),
(68, '一起逛成人選物店挑玩具', '親密＆微醺', '中級', 30, 30, 40, false, 'system'),
(69, '訂一間有大浴缸的飯店微醺過夜', '親密＆微醺', '進階', 50, 50, 80, false, 'system'),
(70, '在房間點香氛蠟燭聽歌貼貼', '親密＆微醺', '簡單', 15, 15, 20, false, 'system'),
(71, '互相幫對方吹頭髮', '親密＆微醺', '簡單', 15, 15, 20, false, 'system'),
(72, '見面第一秒先深擁 30 秒', '親密＆微醺', '簡單', 15, 15, 20, false, 'system'),
(73, '微醺的晚上玩真心話大冒險', '親密＆微醺', '簡單', 15, 15, 20, false, 'system'),
(74, '一起挑情侶香水或擴香', '親密＆微醺', '中級', 30, 30, 40, false, 'system'),
(75, '互相幫對方挑睡衣或內衣褲', '親密＆微醺', '中級', 30, 30, 40, false, 'system'),
(76, '週末賴床在被窩裡抱到中午', '親密＆微醺', '簡單', 15, 15, 20, false, 'system'),
(77, '一起去同志酒吧或派對跳舞', '親密＆微醺', '中級', 30, 30, 40, false, 'system'),
(78, '一起走台北同志大遊行', '親密＆微醺', '進階', 50, 50, 80, false, 'system'),
(79, '拍一張兩人專屬的私密帥照', '親密＆微醺', '中級', 30, 30, 40, false, 'system'),
(80, '訂一個想色色的專屬暗號', '親密＆微醺', '簡單', 15, 15, 20, false, 'system'),
(81, '一起去健身房重訓', '運動＆日常', '中級', 30, 30, 40, false, 'system'),
(82, '一起去爬山走步道', '運動＆日常', '中級', 30, 30, 40, false, 'system'),
(83, '登頂後在山頂親親合照', '運動＆日常', '中級', 30, 30, 40, false, 'system'),
(84, '在新北河濱騎腳踏車吹風', '運動＆日常', '簡單', 15, 15, 20, false, 'system'),
(85, '一起去游泳或玩水', '運動＆日常', '中級', 30, 30, 40, false, 'system'),
(86, '一起逛超市回家煮晚餐', '運動＆日常', '中級', 30, 30, 40, false, 'system'),
(87, '在 9/7 重訪第一次見面的地方', '運動＆日常', '進階', 50, 50, 80, false, 'system'),
(88, '一起慶祝 12/18 交往週年', '運動＆日常', '史詩', 100, 100, 180, false, 'system'),
(89, '一起慶祝小狐狸 04/07 生日', '運動＆日常', '進階', 50, 50, 80, false, 'system'),
(90, '一起慶祝大狗 10/06 生日', '運動＆日常', '進階', 50, 50, 80, false, 'system'),
(91, '深夜散步去吃宵夜', '運動＆日常', '簡單', 15, 15, 20, false, 'system'),
(92, '下雨天共撐一把傘', '運動＆日常', '簡單', 15, 15, 20, false, 'system'),
(93, '互相照顧生病或很累的彼此', '運動＆日常', '中級', 30, 30, 40, false, 'system'),
(94, '一起吃爆燒肉或火鍋', '運動＆日常', '中級', 30, 30, 40, false, 'system'),
(95, '認識對方的好朋友一起聚餐', '運動＆日常', '進階', 50, 50, 80, false, 'system'),
(96, '一起跨年看煙火', '運動＆日常', '進階', 50, 50, 80, false, 'system'),
(97, '吵架不隔夜、當天抱抱和好', '運動＆日常', '進階', 50, 50, 80, false, 'system'),
(98, '買一對低調好看的情侶飾品', '運動＆日常', '進階', 50, 50, 80, false, 'system'),
(99, '用共同基金實現一趟大旅行', '運動＆日常', '史詩', 100, 100, 180, false, 'system'),
(100, '一直像 2026/09/07 那天一樣心動', '運動＆日常', '史詩', 100, 100, 180, false, 'system')
on conflict (id) do update set
  title = excluded.title,
  category = excluded.category,
  difficulty = excluded.difficulty,
  fox_reward = excluded.fox_reward,
  husky_reward = excluded.husky_reward,
  joint_reward = excluded.joint_reward;
