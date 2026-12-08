import 'dart:async';

import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';
import 'package:flutter_localizations/flutter_localizations.dart';
import 'package:intl/intl.dart' as intl;

import 'app_localizations_en.dart';
import 'app_localizations_vi.dart';

// ignore_for_file: type=lint

/// Callers can lookup localized strings with an instance of AppLocalizations
/// returned by `AppLocalizations.of(context)`.
///
/// Applications need to include `AppLocalizations.delegate()` in their app's
/// `localizationDelegates` list, and the locales they support in the app's
/// `supportedLocales` list. For example:
///
/// ```dart
/// import 'l10n/app_localizations.dart';
///
/// return MaterialApp(
///   localizationsDelegates: AppLocalizations.localizationsDelegates,
///   supportedLocales: AppLocalizations.supportedLocales,
///   home: MyApplicationHome(),
/// );
/// ```
///
/// ## Update pubspec.yaml
///
/// Please make sure to update your pubspec.yaml to include the following
/// packages:
///
/// ```yaml
/// dependencies:
///   # Internationalization support.
///   flutter_localizations:
///     sdk: flutter
///   intl: any # Use the pinned version from flutter_localizations
///
///   # Rest of dependencies
/// ```
///
/// ## iOS Applications
///
/// iOS applications define key application metadata, including supported
/// locales, in an Info.plist file that is built into the application bundle.
/// To configure the locales supported by your app, you’ll need to edit this
/// file.
///
/// First, open your project’s ios/Runner.xcworkspace Xcode workspace file.
/// Then, in the Project Navigator, open the Info.plist file under the Runner
/// project’s Runner folder.
///
/// Next, select the Information Property List item, select Add Item from the
/// Editor menu, then select Localizations from the pop-up menu.
///
/// Select and expand the newly-created Localizations item then, for each
/// locale your application supports, add a new item and select the locale
/// you wish to add from the pop-up menu in the Value field. This list should
/// be consistent with the languages listed in the AppLocalizations.supportedLocales
/// property.
abstract class AppLocalizations {
  AppLocalizations(String locale)
    : localeName = intl.Intl.canonicalizedLocale(locale.toString());

  final String localeName;

  static AppLocalizations? of(BuildContext context) {
    return Localizations.of<AppLocalizations>(context, AppLocalizations);
  }

  static const LocalizationsDelegate<AppLocalizations> delegate =
      _AppLocalizationsDelegate();

  /// A list of this localizations delegate along with the default localizations
  /// delegates.
  ///
  /// Returns a list of localizations delegates containing this delegate along with
  /// GlobalMaterialLocalizations.delegate, GlobalCupertinoLocalizations.delegate,
  /// and GlobalWidgetsLocalizations.delegate.
  ///
  /// Additional delegates can be added by appending to this list in
  /// MaterialApp. This list does not have to be used at all if a custom list
  /// of delegates is preferred or required.
  static const List<LocalizationsDelegate<dynamic>> localizationsDelegates =
      <LocalizationsDelegate<dynamic>>[
        delegate,
        GlobalMaterialLocalizations.delegate,
        GlobalCupertinoLocalizations.delegate,
        GlobalWidgetsLocalizations.delegate,
      ];

  /// A list of this localizations delegate's supported locales.
  static const List<Locale> supportedLocales = <Locale>[
    Locale('en'),
    Locale('vi'),
  ];

  /// No description provided for @appTitle.
  ///
  /// In vi, this message translates to:
  /// **'FamilyVault'**
  String get appTitle;

  /// No description provided for @appSlogan.
  ///
  /// In vi, this message translates to:
  /// **'Quỹ chung của cả nhà, minh bạch và an tâm.'**
  String get appSlogan;

  /// No description provided for @commonBack.
  ///
  /// In vi, this message translates to:
  /// **'Quay lại'**
  String get commonBack;

  /// No description provided for @commonRetry.
  ///
  /// In vi, this message translates to:
  /// **'Thử lại'**
  String get commonRetry;

  /// No description provided for @commonClose.
  ///
  /// In vi, this message translates to:
  /// **'Đóng'**
  String get commonClose;

  /// No description provided for @commonCopy.
  ///
  /// In vi, this message translates to:
  /// **'Sao chép'**
  String get commonCopy;

  /// No description provided for @commonCopied.
  ///
  /// In vi, this message translates to:
  /// **'Đã sao chép'**
  String get commonCopied;

  /// No description provided for @commonOfflineBanner.
  ///
  /// In vi, this message translates to:
  /// **'Đang mất kết nối mạng. Vui lòng kiểm tra Internet.'**
  String get commonOfflineBanner;

  /// No description provided for @splashLoading.
  ///
  /// In vi, this message translates to:
  /// **'Đang kiểm tra phiên đăng nhập...'**
  String get splashLoading;

  /// No description provided for @loginWelcome.
  ///
  /// In vi, this message translates to:
  /// **'Chào mừng trở lại'**
  String get loginWelcome;

  /// No description provided for @loginEmailLabel.
  ///
  /// In vi, this message translates to:
  /// **'Email'**
  String get loginEmailLabel;

  /// No description provided for @loginEmailHint.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ: anhminh@familyvault.local'**
  String get loginEmailHint;

  /// No description provided for @loginPasswordLabel.
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu'**
  String get loginPasswordLabel;

  /// No description provided for @loginPasswordHint.
  ///
  /// In vi, this message translates to:
  /// **'Nhập mật khẩu'**
  String get loginPasswordHint;

  /// No description provided for @loginRecoverLink.
  ///
  /// In vi, this message translates to:
  /// **'Quên mật khẩu? Khôi phục bằng mã dự phòng'**
  String get loginRecoverLink;

  /// No description provided for @loginButton.
  ///
  /// In vi, this message translates to:
  /// **'Đăng nhập'**
  String get loginButton;

  /// No description provided for @loginNoAccount.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có tài khoản?'**
  String get loginNoAccount;

  /// No description provided for @loginRegisterLink.
  ///
  /// In vi, this message translates to:
  /// **'Đăng ký'**
  String get loginRegisterLink;

  /// No description provided for @loginHasInvite.
  ///
  /// In vi, this message translates to:
  /// **'Có mã mời của nhà?'**
  String get loginHasInvite;

  /// No description provided for @loginJoinLink.
  ///
  /// In vi, this message translates to:
  /// **'Tham gia nhà'**
  String get loginJoinLink;

  /// No description provided for @registerTitle.
  ///
  /// In vi, this message translates to:
  /// **'Tạo tài khoản'**
  String get registerTitle;

  /// No description provided for @registerSubtitle.
  ///
  /// In vi, this message translates to:
  /// **'Chỉ mất 1 phút. Bạn có thể tham gia hoặc tạo quỹ ngay sau đó.'**
  String get registerSubtitle;

  /// No description provided for @registerFullNameLabel.
  ///
  /// In vi, this message translates to:
  /// **'Họ và tên'**
  String get registerFullNameLabel;

  /// No description provided for @registerFullNameHint.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ: Nguyễn Văn Nam'**
  String get registerFullNameHint;

  /// No description provided for @registerEmailLabel.
  ///
  /// In vi, this message translates to:
  /// **'Email'**
  String get registerEmailLabel;

  /// No description provided for @registerEmailHint.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ: nam@example.com'**
  String get registerEmailHint;

  /// No description provided for @registerPhoneOptionalLabel.
  ///
  /// In vi, this message translates to:
  /// **'Số điện thoại liên hệ (không bắt buộc)'**
  String get registerPhoneOptionalLabel;

  /// No description provided for @registerPhoneHint.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ: 0905 123 456'**
  String get registerPhoneHint;

  /// No description provided for @registerPasswordLabel.
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu'**
  String get registerPasswordLabel;

  /// No description provided for @registerPasswordHint.
  ///
  /// In vi, this message translates to:
  /// **'Nhập mật khẩu'**
  String get registerPasswordHint;

  /// No description provided for @registerPasswordHelper.
  ///
  /// In vi, this message translates to:
  /// **'Ít nhất 8 ký tự'**
  String get registerPasswordHelper;

  /// No description provided for @registerLocationLabel.
  ///
  /// In vi, this message translates to:
  /// **'Bạn đang ở đâu?'**
  String get registerLocationLabel;

  /// No description provided for @registerLocationVnTitle.
  ///
  /// In vi, this message translates to:
  /// **'Việt Nam'**
  String get registerLocationVnTitle;

  /// No description provided for @registerLocationVnDesc.
  ///
  /// In vi, this message translates to:
  /// **'Gợi ý vai trò xin chi & duyệt'**
  String get registerLocationVnDesc;

  /// No description provided for @registerLocationOverseasTitle.
  ///
  /// In vi, this message translates to:
  /// **'Nước ngoài'**
  String get registerLocationOverseasTitle;

  /// No description provided for @registerLocationOverseasDesc.
  ///
  /// In vi, this message translates to:
  /// **'Gợi ý vai trò đóng góp & duyệt'**
  String get registerLocationOverseasDesc;

  /// No description provided for @registerCustodialNote.
  ///
  /// In vi, this message translates to:
  /// **'Hệ thống tự tạo ví lưu ký thử nghiệm trên Stellar Testnet cho bạn. Bạn không cần tự giữ khóa.'**
  String get registerCustodialNote;

  /// No description provided for @registerTermsPrefix.
  ///
  /// In vi, this message translates to:
  /// **'Tôi đồng ý với '**
  String get registerTermsPrefix;

  /// No description provided for @registerTermsLink.
  ///
  /// In vi, this message translates to:
  /// **'Điều khoản'**
  String get registerTermsLink;

  /// No description provided for @registerTermsAnd.
  ///
  /// In vi, this message translates to:
  /// **' và '**
  String get registerTermsAnd;

  /// No description provided for @registerPrivacyLink.
  ///
  /// In vi, this message translates to:
  /// **'Chính sách bảo mật'**
  String get registerPrivacyLink;

  /// No description provided for @registerButton.
  ///
  /// In vi, this message translates to:
  /// **'Đăng ký'**
  String get registerButton;

  /// No description provided for @registerHasAccount.
  ///
  /// In vi, this message translates to:
  /// **'Đã có tài khoản?'**
  String get registerHasAccount;

  /// No description provided for @registerLoginLink.
  ///
  /// In vi, this message translates to:
  /// **'Đăng nhập'**
  String get registerLoginLink;

  /// No description provided for @recoveryCodesDialogTitle.
  ///
  /// In vi, this message translates to:
  /// **'Lưu bộ Mã Khôi Phục (Chỉ hiện 1 lần)'**
  String get recoveryCodesDialogTitle;

  /// No description provided for @recoveryCodesDialogBody.
  ///
  /// In vi, this message translates to:
  /// **'Dùng một trong 8 mã dưới đây để đặt lại mật khẩu nếu bạn quên. Mỗi mã chỉ sử dụng được một lần duy nhất.'**
  String get recoveryCodesDialogBody;

  /// No description provided for @recoveryCodesSavedButton.
  ///
  /// In vi, this message translates to:
  /// **'Tôi đã lưu các mã này'**
  String get recoveryCodesSavedButton;

  /// No description provided for @recoverTitle.
  ///
  /// In vi, this message translates to:
  /// **'Khôi phục tài khoản'**
  String get recoverTitle;

  /// No description provided for @recoverSubtitle.
  ///
  /// In vi, this message translates to:
  /// **'Nhập email và một mã khôi phục dùng một lần để đặt mật khẩu mới.'**
  String get recoverSubtitle;

  /// No description provided for @recoverCodeLabel.
  ///
  /// In vi, this message translates to:
  /// **'Mã khôi phục một lần'**
  String get recoverCodeLabel;

  /// No description provided for @recoverCodeHint.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ: ABCD-EFGH-JKLM'**
  String get recoverCodeHint;

  /// No description provided for @recoverNewPasswordLabel.
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu mới'**
  String get recoverNewPasswordLabel;

  /// No description provided for @recoverSubmitButton.
  ///
  /// In vi, this message translates to:
  /// **'Đặt lại mật khẩu'**
  String get recoverSubmitButton;

  /// No description provided for @recoverSuccessMessage.
  ///
  /// In vi, this message translates to:
  /// **'Đặt lại mật khẩu thành công! Tất cả phiên đăng nhập cũ đã bị thu hồi.'**
  String get recoverSuccessMessage;

  /// No description provided for @validationRequired.
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng nhập thông tin này.'**
  String get validationRequired;

  /// No description provided for @validationFullNameMin.
  ///
  /// In vi, this message translates to:
  /// **'Họ và tên cần ít nhất 2 ký tự.'**
  String get validationFullNameMin;

  /// No description provided for @validationEmailInvalid.
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng nhập email hợp lệ.'**
  String get validationEmailInvalid;

  /// No description provided for @validationPhoneInvalid.
  ///
  /// In vi, this message translates to:
  /// **'Số điện thoại không hợp lệ (9–15 chữ số).'**
  String get validationPhoneInvalid;

  /// No description provided for @validationPasswordMin.
  ///
  /// In vi, this message translates to:
  /// **'Mật khẩu phải có ít nhất 8 ký tự.'**
  String get validationPasswordMin;

  /// No description provided for @validationTermsRequired.
  ///
  /// In vi, this message translates to:
  /// **'Bạn cần đồng ý với Điều khoản và Chính sách bảo mật.'**
  String get validationTermsRequired;

  /// No description provided for @navHome.
  ///
  /// In vi, this message translates to:
  /// **'Trang chủ'**
  String get navHome;

  /// No description provided for @navApprovals.
  ///
  /// In vi, this message translates to:
  /// **'Phê duyệt'**
  String get navApprovals;

  /// No description provided for @navHistory.
  ///
  /// In vi, this message translates to:
  /// **'Lịch sử'**
  String get navHistory;

  /// No description provided for @navFamily.
  ///
  /// In vi, this message translates to:
  /// **'Gia đình'**
  String get navFamily;

  /// No description provided for @phase3NoticeTitle.
  ///
  /// In vi, this message translates to:
  /// **'Tính năng thuộc Phase 3'**
  String get phase3NoticeTitle;

  /// No description provided for @phase3SpendNotice.
  ///
  /// In vi, this message translates to:
  /// **'Luồng gửi yêu cầu chi và phê duyệt đồng thuận 2/3 sẽ được triển khai đầy đủ ở Phase 3.'**
  String get phase3SpendNotice;

  /// No description provided for @phase3RulesNotice.
  ///
  /// In vi, this message translates to:
  /// **'Quy tắc của nhà & biểu quyết 100% sẽ được triển khai đầy đủ ở Phase 3.'**
  String get phase3RulesNotice;

  /// No description provided for @phase5HistoryNotice.
  ///
  /// In vi, this message translates to:
  /// **'Màn hình Lịch sử chi tiết & Bộ lọc đa chiều sẽ hoàn thiện ở Phase 5.'**
  String get phase5HistoryNotice;

  /// No description provided for @profileSignedInAs.
  ///
  /// In vi, this message translates to:
  /// **'Đang đăng nhập với tài khoản'**
  String get profileSignedInAs;

  /// No description provided for @profileStellarAddress.
  ///
  /// In vi, this message translates to:
  /// **'Địa chỉ ví lưu ký (Stellar Testnet)'**
  String get profileStellarAddress;

  /// No description provided for @profileLogout.
  ///
  /// In vi, this message translates to:
  /// **'Đăng xuất'**
  String get profileLogout;

  /// No description provided for @biometricTitle.
  ///
  /// In vi, this message translates to:
  /// **'Mở khóa bằng sinh trắc học'**
  String get biometricTitle;

  /// No description provided for @biometricSubtitle.
  ///
  /// In vi, this message translates to:
  /// **'Xác thực vân tay hoặc khuôn mặt để tiếp tục phiên FamilyVault (không thay thế mật khẩu cho giao dịch).'**
  String get biometricSubtitle;

  /// No description provided for @biometricUnlockBtn.
  ///
  /// In vi, this message translates to:
  /// **'Xác thực sinh trắc học'**
  String get biometricUnlockBtn;

  /// No description provided for @biometricFallbackLogout.
  ///
  /// In vi, this message translates to:
  /// **'Đăng xuất & nhập mật khẩu'**
  String get biometricFallbackLogout;

  /// No description provided for @biometricSwitchTitle.
  ///
  /// In vi, this message translates to:
  /// **'Mở khóa nhanh bằng sinh trắc học'**
  String get biometricSwitchTitle;

  /// No description provided for @biometricSwitchSubtitle.
  ///
  /// In vi, this message translates to:
  /// **'Bảo vệ mở app cục bộ trên thiết bị (không thay thế JWT/Re-auth)'**
  String get biometricSwitchSubtitle;

  /// No description provided for @languageLabel.
  ///
  /// In vi, this message translates to:
  /// **'Ngôn ngữ hiển thị'**
  String get languageLabel;

  /// No description provided for @languageVi.
  ///
  /// In vi, this message translates to:
  /// **'Tiếng Việt'**
  String get languageVi;

  /// No description provided for @languageEn.
  ///
  /// In vi, this message translates to:
  /// **'English'**
  String get languageEn;

  /// No description provided for @exportReportTitle.
  ///
  /// In vi, this message translates to:
  /// **'Xuất báo cáo tài chính (SCR-34)'**
  String get exportReportTitle;

  /// No description provided for @exportPdfBtn.
  ///
  /// In vi, this message translates to:
  /// **'Xuất báo cáo PDF'**
  String get exportPdfBtn;

  /// No description provided for @exportXlsxBtn.
  ///
  /// In vi, this message translates to:
  /// **'Xuất bảng tính Excel (.xlsx)'**
  String get exportXlsxBtn;

  /// No description provided for @exportingMsg.
  ///
  /// In vi, this message translates to:
  /// **'Đang tạo & tải file báo cáo...'**
  String get exportingMsg;

  /// No description provided for @offlineBannerMsg.
  ///
  /// In vi, this message translates to:
  /// **'Đang mất kết nối máy chủ. Các thao tác tài chính tạm khóa đến khi có mạng trở lại.'**
  String get offlineBannerMsg;

  /// No description provided for @reportsTitle.
  ///
  /// In vi, this message translates to:
  /// **'Báo cáo tài chính gia đình'**
  String get reportsTitle;

  /// No description provided for @auditLogsTitle.
  ///
  /// In vi, this message translates to:
  /// **'Nhật ký kiểm toán (Audit Log)'**
  String get auditLogsTitle;

  /// No description provided for @leaveVaultTitle.
  ///
  /// In vi, this message translates to:
  /// **'Rời quỹ & Bàn giao vai trò'**
  String get leaveVaultTitle;

  /// No description provided for @profileTitle.
  ///
  /// In vi, this message translates to:
  /// **'Hồ sơ cá nhân'**
  String get profileTitle;

  /// No description provided for @profileFullNameLabel.
  ///
  /// In vi, this message translates to:
  /// **'Họ và tên'**
  String get profileFullNameLabel;

  /// No description provided for @profilePhoneOptionalLabel.
  ///
  /// In vi, this message translates to:
  /// **'Số điện thoại liên hệ (tùy chọn)'**
  String get profilePhoneOptionalLabel;

  /// No description provided for @profileSaveBtn.
  ///
  /// In vi, this message translates to:
  /// **'Lưu thay đổi hồ sơ'**
  String get profileSaveBtn;

  /// No description provided for @profileSecurityBtn.
  ///
  /// In vi, this message translates to:
  /// **'Bảo mật, Phiên & Mã khôi phục'**
  String get profileSecurityBtn;

  /// No description provided for @elderFontTitle.
  ///
  /// In vi, this message translates to:
  /// **'Chế độ chữ lớn cho người lớn tuổi'**
  String get elderFontTitle;

  /// No description provided for @elderFontSubtitle.
  ///
  /// In vi, this message translates to:
  /// **'Phóng to chữ 1.2x dễ đọc hơn'**
  String get elderFontSubtitle;

  /// No description provided for @homeTotalAssetsLabel.
  ///
  /// In vi, this message translates to:
  /// **'Tổng tài sản quỹ gia đình'**
  String get homeTotalAssetsLabel;

  /// No description provided for @homeAvailableLabel.
  ///
  /// In vi, this message translates to:
  /// **'Khả dụng'**
  String get homeAvailableLabel;

  /// No description provided for @homePendingLabel.
  ///
  /// In vi, this message translates to:
  /// **'Đang chờ'**
  String get homePendingLabel;

  /// No description provided for @homeContributeBtn.
  ///
  /// In vi, this message translates to:
  /// **'Đóng góp'**
  String get homeContributeBtn;

  /// No description provided for @homeSpendBtn.
  ///
  /// In vi, this message translates to:
  /// **'Gửi yêu cầu chi'**
  String get homeSpendBtn;

  /// No description provided for @homeSubFundsTitle.
  ///
  /// In vi, this message translates to:
  /// **'Các quỹ của nhà'**
  String get homeSubFundsTitle;

  /// No description provided for @homeQuickHealthcare.
  ///
  /// In vi, this message translates to:
  /// **'Chợ Y tế'**
  String get homeQuickHealthcare;

  /// No description provided for @homeQuickReports.
  ///
  /// In vi, this message translates to:
  /// **'Báo cáo'**
  String get homeQuickReports;

  /// No description provided for @homeQuickTransfers.
  ///
  /// In vi, this message translates to:
  /// **'Điều chuyển'**
  String get homeQuickTransfers;

  /// No description provided for @homeQuickOrders.
  ///
  /// In vi, this message translates to:
  /// **'Đơn y tế'**
  String get homeQuickOrders;

  /// No description provided for @marketplaceTitle.
  ///
  /// In vi, this message translates to:
  /// **'Chợ Chăm sóc Sức khỏe'**
  String get marketplaceTitle;

  /// No description provided for @marketplaceSubtitle.
  ///
  /// In vi, this message translates to:
  /// **'Thiết bị y tế & chăm sóc người thân (Thanh toán FVND Testnet)'**
  String get marketplaceSubtitle;

  /// No description provided for @marketplaceSearchHint.
  ///
  /// In vi, this message translates to:
  /// **'Tìm máy đo huyết áp, sữa dinh dưỡng...'**
  String get marketplaceSearchHint;

  /// No description provided for @marketplaceAddToCart.
  ///
  /// In vi, this message translates to:
  /// **'Thêm vào giỏ'**
  String get marketplaceAddToCart;

  /// No description provided for @marketplaceCartTitle.
  ///
  /// In vi, this message translates to:
  /// **'Giỏ hàng Y tế'**
  String get marketplaceCartTitle;

  /// No description provided for @marketplaceOrdersTitle.
  ///
  /// In vi, this message translates to:
  /// **'Đơn hàng Chăm sóc Sức khỏe'**
  String get marketplaceOrdersTitle;

  /// No description provided for @marketplaceCheckoutBtn.
  ///
  /// In vi, this message translates to:
  /// **'Gửi yêu cầu mua sắm'**
  String get marketplaceCheckoutBtn;

  /// No description provided for @marketplaceEmptyCatalog.
  ///
  /// In vi, this message translates to:
  /// **'Không tìm thấy sản phẩm y tế phù hợp.'**
  String get marketplaceEmptyCatalog;

  /// No description provided for @marketplaceEmptyCart.
  ///
  /// In vi, this message translates to:
  /// **'Giỏ hàng chăm sóc sức khỏe đang trống.'**
  String get marketplaceEmptyCart;

  /// No description provided for @marketplaceEmptyOrders.
  ///
  /// In vi, this message translates to:
  /// **'Chưa có đơn hàng y tế nào trong quỹ này.'**
  String get marketplaceEmptyOrders;

  /// No description provided for @reportsMonthlyChartTitle.
  ///
  /// In vi, this message translates to:
  /// **'Biểu đồ Thu - Chi theo tháng'**
  String get reportsMonthlyChartTitle;
}

class _AppLocalizationsDelegate
    extends LocalizationsDelegate<AppLocalizations> {
  const _AppLocalizationsDelegate();

  @override
  Future<AppLocalizations> load(Locale locale) {
    return SynchronousFuture<AppLocalizations>(lookupAppLocalizations(locale));
  }

  @override
  bool isSupported(Locale locale) =>
      <String>['en', 'vi'].contains(locale.languageCode);

  @override
  bool shouldReload(_AppLocalizationsDelegate old) => false;
}

AppLocalizations lookupAppLocalizations(Locale locale) {
  // Lookup logic when only language code is specified.
  switch (locale.languageCode) {
    case 'en':
      return AppLocalizationsEn();
    case 'vi':
      return AppLocalizationsVi();
  }

  throw FlutterError(
    'AppLocalizations.delegate failed to load unsupported locale "$locale". This is likely '
    'an issue with the localizations generation tool. Please file an issue '
    'on GitHub with a reproducible sample app and the gen-l10n configuration '
    'that was used.',
  );
}
