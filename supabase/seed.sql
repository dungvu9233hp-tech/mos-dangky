-- Dữ liệu mẫu cho môi trường phát triển. KHÔNG chạy trên production
-- (trừ phần danh mục môn thi nếu muốn – nhớ sửa lệ phí cho đúng).

update settings set value = '["admin@hust.edu.vn"]' where key = 'bootstrap_super_admins';
update settings set value = '{"name": "CLB Tin học Demo", "email": "clb.demo@hust.edu.vn", "phone": "0900 000 000", "facebook": "https://facebook.com", "address": "Phòng 101, Nhà C1, Đại học Bách khoa Hà Nội"}' where key = 'club';
update settings set value = '{"bank_bin": "970436", "bank_name": "Vietcombank", "account_no": "0000000000", "account_name": "CLB TIN HOC DEMO"}' where key = 'bank';
update settings set value = '{"enabled": true, "text": "Đợt thi tháng 01/2027 đang mở đăng ký. Hạn đóng trước ngày thi 3 ngày."}' where key = 'announcement';

-- Lệ phí dưới đây là SỐ MẪU, không phải lệ phí chính thức của IIG.
insert into subjects (code, name, app, version, level, default_fee, sort_order) values
  ('WORD-365',   'Word 365 Apps',          'word',       '365',  'specialist', 800000, 10),
  ('EXCEL-365',  'Excel 365 Apps',         'excel',      '365',  'specialist', 800000, 20),
  ('PPT-365',    'PowerPoint 365 Apps',    'powerpoint', '365',  'specialist', 800000, 30),
  ('WORD-E-365', 'Word Expert 365 Apps',   'word',       '365',  'expert',     900000, 40),
  ('EXCEL-E-365','Excel Expert 365 Apps',  'excel',      '365',  'expert',     900000, 50),
  ('EXCEL-2019', 'Excel 2019',             'excel',      '2019', 'specialist', 800000, 60),
  ('WORD-2016',  'Word 2016',              'word',       '2016', 'specialist', 700000, 70),
  ('WORD-E-2016','Word Expert 2016',       'word',       '2016', 'expert',     800000, 80);
update subjects set requires_subject_id = (select id from subjects where code = 'WORD-2016') where code = 'WORD-E-2016';

insert into venues (name, building, max_capacity) values
  ('P.301', 'D9', 40),
  ('P.302', 'D9', 40),
  ('Phòng máy 1', 'C7', 60);

-- Ca thi theo giờ Việt Nam, tương đối so với hôm nay
do $$
declare
  d date := (now() at time zone 'Asia/Ho_Chi_Minh')::date;
  v1 uuid := (select id from venues where name = 'P.301');
  v2 uuid := (select id from venues where name = 'P.302');
  v3 uuid := (select id from venues where name = 'Phòng máy 1');
  sid uuid;
  t record;
begin
  for t in
    select * from (values
      (10, time '08:00', v1, 30, 'open',  array['WORD-365','EXCEL-365','PPT-365']),
      (10, time '09:30', v1, 30, 'open',  array['WORD-365','EXCEL-365','PPT-365']),
      (10, time '14:00', v2, 2,  'open',  array['EXCEL-365']),
      (11, time '08:00', v3, 50, 'open',  array['WORD-E-365','EXCEL-E-365','EXCEL-2019']),
      (17, time '08:00', v1, 30, 'open',  array['WORD-2016','WORD-E-2016','EXCEL-365']),
      (24, time '08:00', v1, 30, 'draft', array['EXCEL-365'])
    ) as x(day_offset, start_time, venue, cap, status, codes)
  loop
    insert into sessions (venue_id, starts_at, ends_at, capacity, reg_opens_at, reg_closes_at, status)
    values (t.venue,
            ((d + t.day_offset) + t.start_time) at time zone 'Asia/Ho_Chi_Minh',
            ((d + t.day_offset) + t.start_time + interval '50 minutes') at time zone 'Asia/Ho_Chi_Minh',
            t.cap, now() - interval '1 day',
            ((d + t.day_offset - 3) + time '23:59') at time zone 'Asia/Ho_Chi_Minh',
            t.status)
    returning id into sid;
    insert into session_subjects (session_id, subject_id)
    select sid, id from subjects where code = any (t.codes);
  end loop;
end $$;
