/** Mã lỗi nghiệp vụ trả về từ hàm SQL (raise exception '<MÃ>') -> câu tiếng Việt. */
export const ERROR_MESSAGES: Record<string, string> = {
  AUTH_REQUIRED: "Bạn cần đăng nhập để tiếp tục.",
  PROFILE_MISSING: "Không tìm thấy hồ sơ. Vui lòng đăng nhập lại.",
  NOT_HUST: "Hệ thống chỉ dành cho sinh viên Đại học Bách khoa Hà Nội. Vui lòng đăng nhập bằng email trường.",
  FORBIDDEN: "Bạn không có quyền thực hiện thao tác này.",
  NOT_FOUND: "Không tìm thấy dữ liệu.",
  USER_NOT_FOUND: "Không tìm thấy tài khoản với email này (người dùng cần đăng nhập ít nhất một lần).",
  INVALID_INPUT: "Dữ liệu không hợp lệ. Vui lòng kiểm tra lại.",
  INVALID_DOB: "Ngày sinh không hợp lệ.",
  ID_NUMBER_TAKEN: "Số CCCD/hộ chiếu này đã được dùng cho tài khoản khác. Liên hệ CLB nếu có nhầm lẫn.",
  PROFILE_LOCKED:
    "Họ tên, ngày sinh và giấy tờ đã bị khóa vì bạn có đăng ký đang chờ duyệt hoặc đã xác nhận. Liên hệ CLB để sửa.",
  PROFILE_INCOMPLETE: "Vui lòng hoàn thiện hồ sơ (họ tên, ngày sinh, giới tính, CCCD, SĐT, MSSV) và đồng ý điều khoản trước khi đăng ký.",
  SESSION_NOT_OPEN: "Ca thi này hiện không nhận đăng ký.",
  SUBJECT_NOT_IN_SESSION: "Môn thi không thuộc ca thi này.",
  DUPLICATE: "Bạn đã có một đăng ký còn hiệu lực cho môn thi này.",
  OVERLAP: "Bạn đã có đăng ký ở một ca thi trùng giờ.",
  FULL: "Ca thi đã hết chỗ.",
  CANNOT_CANCEL: "Chỉ hủy được đăng ký đang giữ chỗ (chưa thanh toán).",
  INVALID_STATE: "Trạng thái đăng ký không cho phép thao tác này.",
  HOLD_EXPIRED: "Đã hết thời gian giữ chỗ. Vui lòng đăng ký lại.",
  WAITLIST_DISABLED: "Ca thi này không mở danh sách chờ.",
  SLOTS_AVAILABLE: "Ca thi vẫn còn chỗ, bạn có thể đăng ký ngay.",
  ALREADY_WAITING: "Bạn đã ở trong danh sách chờ của ca này.",
  REASON_REQUIRED: "Vui lòng nhập lý do.",
  LOCKED: "Ca thi đã chốt danh sách hoặc đã hủy nên không thể thay đổi.",
  STALE: "Số slot vừa được người khác thay đổi. Trang đã tải lại giá trị mới, vui lòng thử lại.",
  BELOW_TAKEN: "Không thể giảm số slot xuống dưới số chỗ đang có người giữ/đã xác nhận.",
  ABOVE_ROOM: "Số slot vượt sức chứa phòng. Cần quản trị cấp cao thực hiện.",
  BULK_INVALID: "Có ca không hợp lệ trong danh sách, chưa áp dụng thay đổi nào.",
  INVALID_TRANSITION: "Không thể chuyển ca thi sang trạng thái này.",
  HAS_PENDING: "Còn đăng ký đang giữ chỗ hoặc chờ duyệt. Hãy xử lý hết trước khi chốt danh sách.",
  SUBJECT_REQUIRED: "Chọn ít nhất một môn thi.",
  SUBJECT_IN_USE: "Không thể bỏ môn đang có thí sinh đăng ký.",
  CODE_TAKEN: "Mã môn đã tồn tại.",
  LAST_SUPER_ADMIN: "Phải còn ít nhất một quản trị cấp cao.",
  FILE_TOO_LARGE: "Tệp quá lớn (tối đa 5 MB).",
  FILE_TYPE: "Chỉ chấp nhận ảnh JPG, PNG, WEBP hoặc PDF.",
  HAS_ACTIVE_REGISTRATIONS: "Tài khoản đang có đăng ký chờ duyệt hoặc đã xác nhận – hãy xử lý (hủy/chuyển) trước khi thu hồi.",
  HAS_PAYMENTS: "Tài khoản đã có giao dịch tiền (đã thanh toán/hoàn phí) – không thu hồi được để giữ lịch sử đối soát.",
  RATE_LIMITED: "Bạn thao tác quá nhanh, vui lòng thử lại sau ít phút.",
};

export interface ActionResult<T = undefined> {
  ok: boolean;
  error?: string;
  code?: string;
  data?: T;
}

/** Chuyển lỗi bất kỳ thành kết quả hiển thị được cho người dùng. */
export function toActionError(e: unknown): ActionResult<never> {
  const err = e as { code?: string; message?: string; detail?: string };
  if (err?.code === "P0001" && err.message) {
    const base = ERROR_MESSAGES[err.message] ?? err.message;
    const extra =
      err.message === "HAS_PENDING" && err.detail
        ? ` (${err.detail} đăng ký)`
        : err.message === "BELOW_TAKEN" && err.detail
          ? ` Hiện có ${err.detail} chỗ đang chiếm.`
          : "";
    return { ok: false, code: err.message, error: base + extra };
  }
  if (err?.code === "42501") return { ok: false, code: "FORBIDDEN", error: ERROR_MESSAGES.FORBIDDEN };
  if (err?.message && err.message in ERROR_MESSAGES) {
    return { ok: false, code: err.message, error: ERROR_MESSAGES[err.message] };
  }
  console.error("[action error]", e);
  return { ok: false, code: "UNKNOWN", error: "Có lỗi xảy ra, vui lòng thử lại." };
}

export class AppError extends Error {
  constructor(public code: string) {
    super(code);
  }
}
