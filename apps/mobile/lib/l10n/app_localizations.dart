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

  /// No description provided for @loginIdentifierLabel.
  ///
  /// In vi, this message translates to:
  /// **'Số điện thoại hoặc email'**
  String get loginIdentifierLabel;

  /// No description provided for @loginIdentifierHint.
  ///
  /// In vi, this message translates to:
  /// **'Ví dụ: 0905 123 456'**
  String get loginIdentifierHint;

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

  /// No description provided for @loginForgotPassword.
  ///
  /// In vi, this message translates to:
  /// **'Quên mật khẩu?'**
  String get loginForgotPassword;

  /// No description provided for @loginButton.
  ///
  /// In vi, this message translates to:
  /// **'Đăng nhập'**
  String get loginButton;

  /// No description provided for @loginOr.
  ///
  /// In vi, this message translates to:
  /// **'hoặc'**
  String get loginOr;

  /// No description provided for @loginOtpButton.
  ///
  /// In vi, this message translates to:
  /// **'Nhận mã OTP qua tin nhắn'**
  String get loginOtpButton;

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

  /// No description provided for @loginOtpDemoNotice.
  ///
  /// In vi, this message translates to:
  /// **'Tính năng OTP đang ở chế độ thử nghiệm (Phase 2 sẽ hoàn thiện màn hình nhập mã).'**
  String get loginOtpDemoNotice;

  /// No description provided for @loginInviteNotice.
  ///
  /// In vi, this message translates to:
  /// **'Màn hình Tham gia nhà bằng mã mời/QR sẽ được triển khai ở Phase 2.'**
  String get loginInviteNotice;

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

  /// No description provided for @registerPhoneLabel.
  ///
  /// In vi, this message translates to:
  /// **'Số điện thoại'**
  String get registerPhoneLabel;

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
  /// **'Xin chi và duyệt'**
  String get registerLocationVnDesc;

  /// No description provided for @registerLocationOverseasTitle.
  ///
  /// In vi, this message translates to:
  /// **'Nước ngoài'**
  String get registerLocationOverseasTitle;

  /// No description provided for @registerLocationOverseasDesc.
  ///
  /// In vi, this message translates to:
  /// **'Đóng góp và duyệt'**
  String get registerLocationOverseasDesc;

  /// No description provided for @registerCustodialNote.
  ///
  /// In vi, this message translates to:
  /// **'Hệ thống tự tạo ví an toàn cho bạn. Bạn không cần làm gì thêm.'**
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

  /// No description provided for @validationIdentifierInvalid.
  ///
  /// In vi, this message translates to:
  /// **'Vui lòng nhập số điện thoại hoặc email hợp lệ.'**
  String get validationIdentifierInvalid;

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

  /// No description provided for @placeholderPhaseNotice.
  ///
  /// In vi, this message translates to:
  /// **'Khung điều hướng Phase 1 — Chức năng nghiệp vụ sẽ được triển khai ở Phase 2–4.'**
  String get placeholderPhaseNotice;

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
