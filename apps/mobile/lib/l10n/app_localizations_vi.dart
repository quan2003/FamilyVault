// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for Vietnamese (`vi`).
class AppLocalizationsVi extends AppLocalizations {
  AppLocalizationsVi([String locale = 'vi']) : super(locale);

  @override
  String get appTitle => 'FamilyVault';

  @override
  String get appSlogan => 'Quỹ chung của cả nhà, minh bạch và an tâm.';

  @override
  String get commonBack => 'Quay lại';

  @override
  String get commonRetry => 'Thử lại';

  @override
  String get commonClose => 'Đóng';

  @override
  String get commonCopy => 'Sao chép';

  @override
  String get commonCopied => 'Đã sao chép';

  @override
  String get commonOfflineBanner =>
      'Đang mất kết nối mạng. Vui lòng kiểm tra Internet.';

  @override
  String get splashLoading => 'Đang kiểm tra phiên đăng nhập...';

  @override
  String get loginWelcome => 'Chào mừng trở lại';

  @override
  String get loginEmailLabel => 'Email';

  @override
  String get loginEmailHint => 'Ví dụ: anhminh@familyvault.local';

  @override
  String get loginPasswordLabel => 'Mật khẩu';

  @override
  String get loginPasswordHint => 'Nhập mật khẩu';

  @override
  String get loginRecoverLink => 'Quên mật khẩu? Khôi phục bằng mã dự phòng';

  @override
  String get loginButton => 'Đăng nhập';

  @override
  String get loginNoAccount => 'Chưa có tài khoản?';

  @override
  String get loginRegisterLink => 'Đăng ký';

  @override
  String get loginHasInvite => 'Có mã mời của nhà?';

  @override
  String get loginJoinLink => 'Tham gia nhà';

  @override
  String get registerTitle => 'Tạo tài khoản';

  @override
  String get registerSubtitle =>
      'Chỉ mất 1 phút. Bạn có thể tham gia hoặc tạo quỹ ngay sau đó.';

  @override
  String get registerFullNameLabel => 'Họ và tên';

  @override
  String get registerFullNameHint => 'Ví dụ: Nguyễn Văn Nam';

  @override
  String get registerEmailLabel => 'Email';

  @override
  String get registerEmailHint => 'Ví dụ: nam@example.com';

  @override
  String get registerPhoneOptionalLabel =>
      'Số điện thoại liên hệ (không bắt buộc)';

  @override
  String get registerPhoneHint => 'Ví dụ: 0905 123 456';

  @override
  String get registerPasswordLabel => 'Mật khẩu';

  @override
  String get registerPasswordHint => 'Nhập mật khẩu';

  @override
  String get registerPasswordHelper => 'Ít nhất 8 ký tự';

  @override
  String get registerLocationLabel => 'Bạn đang ở đâu?';

  @override
  String get registerLocationVnTitle => 'Việt Nam';

  @override
  String get registerLocationVnDesc => 'Gợi ý vai trò xin chi & duyệt';

  @override
  String get registerLocationOverseasTitle => 'Nước ngoài';

  @override
  String get registerLocationOverseasDesc => 'Gợi ý vai trò đóng góp & duyệt';

  @override
  String get registerCustodialNote =>
      'Hệ thống tự tạo ví lưu ký thử nghiệm trên Stellar Testnet cho bạn. Bạn không cần tự giữ khóa.';

  @override
  String get registerTermsPrefix => 'Tôi đồng ý với ';

  @override
  String get registerTermsLink => 'Điều khoản';

  @override
  String get registerTermsAnd => ' và ';

  @override
  String get registerPrivacyLink => 'Chính sách bảo mật';

  @override
  String get registerButton => 'Đăng ký';

  @override
  String get registerHasAccount => 'Đã có tài khoản?';

  @override
  String get registerLoginLink => 'Đăng nhập';

  @override
  String get recoveryCodesDialogTitle => 'Lưu bộ Mã Khôi Phục (Chỉ hiện 1 lần)';

  @override
  String get recoveryCodesDialogBody =>
      'Dùng một trong 8 mã dưới đây để đặt lại mật khẩu nếu bạn quên. Mỗi mã chỉ sử dụng được một lần duy nhất.';

  @override
  String get recoveryCodesSavedButton => 'Tôi đã lưu các mã này';

  @override
  String get recoverTitle => 'Khôi phục tài khoản';

  @override
  String get recoverSubtitle =>
      'Nhập email và một mã khôi phục dùng một lần để đặt mật khẩu mới.';

  @override
  String get recoverCodeLabel => 'Mã khôi phục một lần';

  @override
  String get recoverCodeHint => 'Ví dụ: ABCD-EFGH-JKLM';

  @override
  String get recoverNewPasswordLabel => 'Mật khẩu mới';

  @override
  String get recoverSubmitButton => 'Đặt lại mật khẩu';

  @override
  String get recoverSuccessMessage =>
      'Đặt lại mật khẩu thành công! Tất cả phiên đăng nhập cũ đã bị thu hồi.';

  @override
  String get validationRequired => 'Vui lòng nhập thông tin này.';

  @override
  String get validationFullNameMin => 'Họ và tên cần ít nhất 2 ký tự.';

  @override
  String get validationEmailInvalid => 'Vui lòng nhập email hợp lệ.';

  @override
  String get validationPhoneInvalid =>
      'Số điện thoại không hợp lệ (9–15 chữ số).';

  @override
  String get validationPasswordMin => 'Mật khẩu phải có ít nhất 8 ký tự.';

  @override
  String get validationTermsRequired =>
      'Bạn cần đồng ý với Điều khoản và Chính sách bảo mật.';

  @override
  String get navHome => 'Trang chủ';

  @override
  String get navApprovals => 'Phê duyệt';

  @override
  String get navHistory => 'Lịch sử';

  @override
  String get navFamily => 'Gia đình';

  @override
  String get phase3NoticeTitle => 'Tính năng thuộc Phase 3';

  @override
  String get phase3SpendNotice =>
      'Luồng gửi yêu cầu chi và phê duyệt đồng thuận 2/3 sẽ được triển khai đầy đủ ở Phase 3.';

  @override
  String get phase3RulesNotice =>
      'Quy tắc của nhà & biểu quyết 100% sẽ được triển khai đầy đủ ở Phase 3.';

  @override
  String get phase5HistoryNotice =>
      'Màn hình Lịch sử chi tiết & Bộ lọc đa chiều sẽ hoàn thiện ở Phase 5.';

  @override
  String get profileSignedInAs => 'Đang đăng nhập với tài khoản';

  @override
  String get profileStellarAddress => 'Địa chỉ ví lưu ký (Stellar Testnet)';

  @override
  String get profileLogout => 'Đăng xuất';

  @override
  String get biometricTitle => 'Mở khóa bằng sinh trắc học';

  @override
  String get biometricSubtitle =>
      'Xác thực vân tay hoặc khuôn mặt để tiếp tục phiên FamilyVault (không thay thế mật khẩu cho giao dịch).';

  @override
  String get biometricUnlockBtn => 'Xác thực sinh trắc học';

  @override
  String get biometricFallbackLogout => 'Đăng xuất & nhập mật khẩu';

  @override
  String get biometricSwitchTitle => 'Mở khóa nhanh bằng sinh trắc học';

  @override
  String get biometricSwitchSubtitle =>
      'Bảo vệ mở app cục bộ trên thiết bị (không thay thế JWT/Re-auth)';

  @override
  String get languageLabel => 'Ngôn ngữ hiển thị';

  @override
  String get languageVi => 'Tiếng Việt';

  @override
  String get languageEn => 'English';

  @override
  String get exportReportTitle => 'Xuất báo cáo tài chính (SCR-34)';

  @override
  String get exportPdfBtn => 'Xuất báo cáo PDF';

  @override
  String get exportXlsxBtn => 'Xuất bảng tính Excel (.xlsx)';

  @override
  String get exportingMsg => 'Đang tạo & tải file báo cáo...';

  @override
  String get offlineBannerMsg =>
      'Đang mất kết nối máy chủ. Các thao tác tài chính tạm khóa đến khi có mạng trở lại.';

  @override
  String get reportsTitle => 'Báo cáo tài chính gia đình';

  @override
  String get auditLogsTitle => 'Nhật ký kiểm toán (Audit Log)';

  @override
  String get leaveVaultTitle => 'Rời quỹ & Bàn giao vai trò';

  @override
  String get profileTitle => 'Hồ sơ cá nhân';

  @override
  String get profileFullNameLabel => 'Họ và tên';

  @override
  String get profilePhoneOptionalLabel => 'Số điện thoại liên hệ (tùy chọn)';

  @override
  String get profileSaveBtn => 'Lưu thay đổi hồ sơ';

  @override
  String get profileSecurityBtn => 'Bảo mật, Phiên & Mã khôi phục';

  @override
  String get elderFontTitle => 'Chế độ chữ lớn cho người lớn tuổi';

  @override
  String get elderFontSubtitle => 'Phóng to chữ 1.2x dễ đọc hơn';

  @override
  String get homeTotalAssetsLabel => 'Tổng tài sản quỹ gia đình';

  @override
  String get homeAvailableLabel => 'Khả dụng';

  @override
  String get homePendingLabel => 'Đang chờ';

  @override
  String get homeContributeBtn => 'Đóng góp';

  @override
  String get homeSpendBtn => 'Gửi yêu cầu chi';

  @override
  String get homeSubFundsTitle => 'Các quỹ của nhà';

  @override
  String get homeQuickHealthcare => 'Chợ Y tế';

  @override
  String get homeQuickReports => 'Báo cáo';

  @override
  String get homeQuickTransfers => 'Điều chuyển';

  @override
  String get homeQuickOrders => 'Đơn y tế';

  @override
  String get marketplaceTitle => 'Chợ Chăm sóc Sức khỏe';

  @override
  String get marketplaceSubtitle =>
      'Thiết bị y tế & chăm sóc người thân (Thanh toán FVND Testnet)';

  @override
  String get marketplaceSearchHint => 'Tìm máy đo huyết áp, sữa dinh dưỡng...';

  @override
  String get marketplaceAddToCart => 'Thêm vào giỏ';

  @override
  String get marketplaceCartTitle => 'Giỏ hàng Y tế';

  @override
  String get marketplaceOrdersTitle => 'Đơn hàng Chăm sóc Sức khỏe';

  @override
  String get marketplaceCheckoutBtn => 'Gửi yêu cầu mua sắm';

  @override
  String get marketplaceEmptyCatalog => 'Không tìm thấy sản phẩm y tế phù hợp.';

  @override
  String get marketplaceEmptyCart => 'Giỏ hàng chăm sóc sức khỏe đang trống.';

  @override
  String get marketplaceEmptyOrders =>
      'Chưa có đơn hàng y tế nào trong quỹ này.';

  @override
  String get reportsMonthlyChartTitle => 'Biểu đồ Thu - Chi theo tháng';
}
