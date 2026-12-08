// ignore: unused_import
import 'package:intl/intl.dart' as intl;

import 'app_localizations.dart';

// ignore_for_file: type=lint

/// The translations for English (`en`).
class AppLocalizationsEn extends AppLocalizations {
  AppLocalizationsEn([String locale = 'en']) : super(locale);

  @override
  String get appTitle => 'FamilyVault';

  @override
  String get appSlogan => 'Shared family vault, transparent and trusted.';

  @override
  String get commonBack => 'Back';

  @override
  String get commonRetry => 'Retry';

  @override
  String get commonClose => 'Close';

  @override
  String get commonCopy => 'Copy';

  @override
  String get commonCopied => 'Copied';

  @override
  String get commonOfflineBanner =>
      'No internet connection. Please check your network.';

  @override
  String get splashLoading => 'Checking session...';

  @override
  String get loginWelcome => 'Welcome back';

  @override
  String get loginEmailLabel => 'Email';

  @override
  String get loginEmailHint => 'Example: anhminh@familyvault.local';

  @override
  String get loginPasswordLabel => 'Password';

  @override
  String get loginPasswordHint => 'Enter password';

  @override
  String get loginRecoverLink => 'Forgot password? Recover with backup code';

  @override
  String get loginButton => 'Sign in';

  @override
  String get loginNoAccount => 'Don\'t have an account?';

  @override
  String get loginRegisterLink => 'Register';

  @override
  String get loginHasInvite => 'Have a family invite code?';

  @override
  String get loginJoinLink => 'Join family';

  @override
  String get registerTitle => 'Create account';

  @override
  String get registerSubtitle =>
      'Takes only 1 minute. You can join or create a vault right after.';

  @override
  String get registerFullNameLabel => 'Full name';

  @override
  String get registerFullNameHint => 'Example: Nguyen Van Nam';

  @override
  String get registerEmailLabel => 'Email';

  @override
  String get registerEmailHint => 'Example: nam@example.com';

  @override
  String get registerPhoneOptionalLabel => 'Contact phone (optional)';

  @override
  String get registerPhoneHint => 'Example: 0905 123 456';

  @override
  String get registerPasswordLabel => 'Password';

  @override
  String get registerPasswordHint => 'Enter password';

  @override
  String get registerPasswordHelper => 'At least 8 characters';

  @override
  String get registerLocationLabel => 'Where are you currently living?';

  @override
  String get registerLocationVnTitle => 'Vietnam';

  @override
  String get registerLocationVnDesc => 'Suggested: request & approve';

  @override
  String get registerLocationOverseasTitle => 'Overseas';

  @override
  String get registerLocationOverseasDesc => 'Suggested: contribute & approve';

  @override
  String get registerCustodialNote =>
      'The system automatically creates a Stellar Testnet custodial wallet for you.';

  @override
  String get registerTermsPrefix => 'I agree to the ';

  @override
  String get registerTermsLink => 'Terms';

  @override
  String get registerTermsAnd => ' and ';

  @override
  String get registerPrivacyLink => 'Privacy Policy';

  @override
  String get registerButton => 'Register';

  @override
  String get registerHasAccount => 'Already have an account?';

  @override
  String get registerLoginLink => 'Sign in';

  @override
  String get recoveryCodesDialogTitle =>
      'Save Your Recovery Codes (Shown Once)';

  @override
  String get recoveryCodesDialogBody =>
      'Use one of these 8 single-use codes to reset your password if needed.';

  @override
  String get recoveryCodesSavedButton => 'I have saved these codes';

  @override
  String get recoverTitle => 'Recover Account';

  @override
  String get recoverSubtitle =>
      'Enter your email and a single-use recovery code to set a new password.';

  @override
  String get recoverCodeLabel => 'Single-use Recovery Code';

  @override
  String get recoverCodeHint => 'Example: ABCD-EFGH-JKLM';

  @override
  String get recoverNewPasswordLabel => 'New Password';

  @override
  String get recoverSubmitButton => 'Reset Password';

  @override
  String get recoverSuccessMessage =>
      'Password reset successful. All previous sessions were revoked.';

  @override
  String get validationRequired => 'This field is required.';

  @override
  String get validationFullNameMin =>
      'Full name must be at least 2 characters.';

  @override
  String get validationEmailInvalid => 'Please enter a valid email address.';

  @override
  String get validationPhoneInvalid => 'Invalid phone number (9-15 digits).';

  @override
  String get validationPasswordMin => 'Password must be at least 8 characters.';

  @override
  String get validationTermsRequired =>
      'You must accept the Terms and Privacy Policy.';

  @override
  String get navHome => 'Home';

  @override
  String get navApprovals => 'Approvals';

  @override
  String get navHistory => 'History';

  @override
  String get navFamily => 'Family';

  @override
  String get phase3NoticeTitle => 'Phase 3 Feature';

  @override
  String get phase3SpendNotice =>
      'Spend requests and 2/3 consensus approvals will be implemented in Phase 3.';

  @override
  String get phase3RulesNotice =>
      'Family spending rules & 100% voting will be implemented in Phase 3.';

  @override
  String get phase5HistoryNotice =>
      'Full history filters & analytics will be completed in Phase 5.';

  @override
  String get profileSignedInAs => 'Signed in as';

  @override
  String get profileStellarAddress =>
      'Custodial Wallet Address (Stellar Testnet)';

  @override
  String get profileLogout => 'Sign out';

  @override
  String get biometricTitle => 'Biometric Unlock';

  @override
  String get biometricSubtitle =>
      'Verify fingerprint or Face ID to resume your session (never replaces password re-auth for transactions).';

  @override
  String get biometricUnlockBtn => 'Unlock with Biometrics';

  @override
  String get biometricFallbackLogout => 'Sign out & use password';

  @override
  String get biometricSwitchTitle => 'Quick Biometric App Lock';

  @override
  String get biometricSwitchSubtitle =>
      'Local device unlock only (never bypasses JWT/RBAC)';

  @override
  String get languageLabel => 'Display Language';

  @override
  String get languageVi => 'Tiếng Việt';

  @override
  String get languageEn => 'English';

  @override
  String get exportReportTitle => 'Export Financial Report (SCR-34)';

  @override
  String get exportPdfBtn => 'Export PDF Report';

  @override
  String get exportXlsxBtn => 'Export Excel Workbook (.xlsx)';

  @override
  String get exportingMsg => 'Generating & downloading report...';

  @override
  String get offlineBannerMsg =>
      'Connection unavailable. Financial actions are paused until reconnected.';

  @override
  String get reportsTitle => 'Family Financial Report';

  @override
  String get auditLogsTitle => 'Audit Log';

  @override
  String get leaveVaultTitle => 'Leave Vault & Handover';

  @override
  String get profileTitle => 'Personal Profile';

  @override
  String get profileFullNameLabel => 'Full Name';

  @override
  String get profilePhoneOptionalLabel => 'Contact Phone (Optional)';

  @override
  String get profileSaveBtn => 'Save Profile Changes';

  @override
  String get profileSecurityBtn => 'Security, Sessions & Recovery Codes';

  @override
  String get elderFontTitle => 'Elder-Friendly Large Font';

  @override
  String get elderFontSubtitle => 'Enlarge text 1.2x for comfortable reading';

  @override
  String get homeTotalAssetsLabel => 'Total Family Vault Assets';

  @override
  String get homeAvailableLabel => 'Available';

  @override
  String get homePendingLabel => 'Pending';

  @override
  String get homeContributeBtn => 'Contribute';

  @override
  String get homeSpendBtn => 'Request Spend';

  @override
  String get homeSubFundsTitle => 'Family Sub-Funds';

  @override
  String get homeQuickHealthcare => 'Healthcare';

  @override
  String get homeQuickReports => 'Reports';

  @override
  String get homeQuickTransfers => 'Transfer';

  @override
  String get homeQuickOrders => 'Orders';

  @override
  String get marketplaceTitle => 'Healthcare Marketplace';

  @override
  String get marketplaceSubtitle =>
      'Elder care devices & services (FVND Testnet settlement)';

  @override
  String get marketplaceSearchHint =>
      'Search blood pressure monitor, nutrition...';

  @override
  String get marketplaceAddToCart => 'Add to Cart';

  @override
  String get marketplaceCartTitle => 'Healthcare Cart';

  @override
  String get marketplaceOrdersTitle => 'Healthcare Orders';

  @override
  String get marketplaceCheckoutBtn => 'Submit Purchase Request';

  @override
  String get marketplaceEmptyCatalog =>
      'No healthcare products match your filter.';

  @override
  String get marketplaceEmptyCart => 'Your healthcare cart is empty.';

  @override
  String get marketplaceEmptyOrders =>
      'No healthcare orders placed in this vault yet.';

  @override
  String get reportsMonthlyChartTitle => 'Monthly Cashflow Chart';
}
