export const resetModes = {
  REPORTS: {
    title: "Xóa dữ liệu báo cáo",
    phrase: "XOA BAO CAO",
    description:
      "Xóa số liệu, nhận xét, thông tin người nhập đã lưu và toàn bộ lịch sử gửi của tất cả kỳ. Giữ đơn vị, tài khoản, kỳ báo cáo và hạn nộp.",
  },
  PERIODS: {
    title: "Xóa các kỳ báo cáo",
    phrase: "XOA KY BAO CAO",
    description:
      "Xóa mọi kỳ báo cáo hiện có (kể cả kỳ tuần, quý cũ), phân công và số liệu đã gửi trong các kỳ đó. Tắt tự tạo kỳ để hệ thống không tạo lại; bật lại trong Lịch báo cáo tháng tự động khi cần. Giữ đơn vị, tài khoản và người nhập đã lưu.",
  },
  ALL: {
    title: "Xóa toàn bộ dữ liệu",
    phrase: "XOA TOAN BO",
    description:
      "Xóa mọi đơn vị, tài khoản đơn vị, kỳ báo cáo, phân công, số liệu, thông tin người nhập và nhật ký cũ. Giữ các tài khoản admin, nhật ký reset và lịch mặc định; hệ thống sẽ tự tạo lại kỳ theo lịch.",
  },
} as const;
export type ResetMode = keyof typeof resetModes;
