/** Tên tiếng Việt của các thao tác trong nhật ký. */
export const AUDIT_ACTIONS: Record<string, string> = {
  "session.capacity": "Đổi số slot", "session.status": "Đổi trạng thái ca", "session.finalize": "Chốt danh sách",
  "session.unfinalize": "Mở khóa danh sách", "session.create": "Tạo ca thi", "session.update": "Sửa ca thi",
  "payment.approve": "Duyệt thanh toán", "payment.reject": "Từ chối thanh toán", "payment.webhook_confirm": "Ngân hàng xác nhận",
  "payment.refund": "Hoàn phí", "registration.admin_create": "Đăng ký hộ", "registration.move": "Chuyển ca",
  "registration.cancel": "Hủy đăng ký", "registration.check_in": "Check-in", "profile.admin_update": "Sửa hồ sơ",
  "role.set": "Đổi quyền",
  "account.password_reset": "Cấp mật khẩu tạm",
  "account.revoke": "Thu hồi tài khoản", "role.bootstrap": "Cấp quyền ban đầu", "setting.update": "Đổi cấu hình",
  "subject.create": "Thêm môn", "subject.update": "Sửa môn", "venue.create": "Thêm phòng", "venue.update": "Sửa phòng",
};
