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
  String get commonOfflineBanner =>
      'Đang mất kết nối mạng. Vui lòng kiểm tra Internet.';

  @override
  String get splashLoading => 'Đang kiểm tra phiên đăng nhập...';

  @override
  String get loginWelcome => 'Chào mừng trở lại';

  @override
  String get loginIdentifierLabel => 'Số điện thoại hoặc email';

  @override
  String get loginIdentifierHint => 'Ví dụ: 0905 123 456';

  @override
  String get loginPasswordLabel => 'Mật khẩu';

  @override
  String get loginPasswordHint => 'Nhập mật khẩu';

  @override
  String get loginForgotPassword => 'Quên mật khẩu?';

  @override
  String get loginButton => 'Đăng nhập';

  @override
  String get loginOr => 'hoặc';

  @override
  String get loginOtpButton => 'Nhận mã OTP qua tin nhắn';

  @override
  String get loginNoAccount => 'Chưa có tài khoản?';

  @override
  String get loginRegisterLink => 'Đăng ký';

  @override
  String get loginHasInvite => 'Có mã mời của nhà?';

  @override
  String get loginJoinLink => 'Tham gia nhà';

  @override
  String get loginOtpDemoNotice =>
      'Tính năng OTP đang ở chế độ thử nghiệm (Phase 2 sẽ hoàn thiện màn hình nhập mã).';

  @override
  String get loginInviteNotice =>
      'Màn hình Tham gia nhà bằng mã mời/QR sẽ được triển khai ở Phase 2.';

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
  String get registerPhoneLabel => 'Số điện thoại';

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
  String get registerLocationVnDesc => 'Xin chi và duyệt';

  @override
  String get registerLocationOverseasTitle => 'Nước ngoài';

  @override
  String get registerLocationOverseasDesc => 'Đóng góp và duyệt';

  @override
  String get registerCustodialNote =>
      'Hệ thống tự tạo ví an toàn cho bạn. Bạn không cần làm gì thêm.';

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
  String get validationRequired => 'Vui lòng nhập thông tin này.';

  @override
  String get validationFullNameMin => 'Họ và tên cần ít nhất 2 ký tự.';

  @override
  String get validationIdentifierInvalid =>
      'Vui lòng nhập số điện thoại hoặc email hợp lệ.';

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
  String get placeholderPhaseNotice =>
      'Khung điều hướng Phase 1 — Chức năng nghiệp vụ sẽ được triển khai ở Phase 2–4.';

  @override
  String get profileSignedInAs => 'Đang đăng nhập với tài khoản';

  @override
  String get profileStellarAddress => 'Địa chỉ ví lưu ký (Stellar Testnet)';

  @override
  String get profileLogout => 'Đăng xuất';
}
