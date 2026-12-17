-- Sửa lỗi "Có lỗi xảy ra" khi giữ chỗ trên Supabase: gen_random_bytes (pgcrypto)
-- nằm ở schema extensions nên hàm tạo mã đăng ký không tìm thấy.
create or replace function public.gen_reg_code() returns text
language plpgsql volatile set search_path = public as $$
declare
  v_alphabet constant text := '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';  -- 32 ký tự, bỏ 0/O/1/I
  v_code text;
  v_bytes bytea;
  i int;
begin
  loop
    v_code := '';
    -- 6 byte đầu của UUID v4 là ngẫu nhiên; gen_random_uuid() có sẵn trong Postgres,
    -- không phụ thuộc pgcrypto (Supabase đặt pgcrypto ở schema extensions).
    v_bytes := substring(uuid_send(gen_random_uuid()) from 1 for 6);
    for i in 0..5 loop
      v_code := v_code || substr(v_alphabet, (get_byte(v_bytes, i) % 32) + 1, 1);
    end loop;
    exit when not exists (select 1 from registrations where code = v_code);
  end loop;
  return v_code;
end $$;
