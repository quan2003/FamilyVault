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
  String get commonOfflineBanner =>
      'No internet connection. Please check your network.';

  @override
  String get splashLoading => 'Checking session...';

  @override
  String get loginWelcome => 'Welcome back';

  @override
  String get loginIdentifierLabel => 'Phone number or email';

  @override
  String get loginIdentifierHint => 'Example: 0905 123 456';

  @override
  String get loginPasswordLabel => 'Password';

  @override
  String get loginPasswordHint => 'Enter password';

  @override
  String get loginForgotPassword => 'Forgot password?';

  @override
  String get loginButton => 'Sign in';

  @override
  String get loginOr => 'or';

  @override
  String get loginOtpButton => 'Receive OTP via SMS';

  @override
  String get loginNoAccount => 'Don\'t have an account?';

  @override
  String get loginRegisterLink => 'Register';

  @override
  String get loginHasInvite => 'Have a family invite code?';

  @override
  String get loginJoinLink => 'Join family';

  @override
  String get loginOtpDemoNotice =>
      'OTP login screen will be implemented in Phase 2.';

  @override
  String get loginInviteNotice =>
      'Join family via code/QR screen will be implemented in Phase 2.';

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
  String get registerPhoneLabel => 'Phone number';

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
  String get registerLocationVnDesc => 'Request & approve';

  @override
  String get registerLocationOverseasTitle => 'Overseas';

  @override
  String get registerLocationOverseasDesc => 'Contribute & approve';

  @override
  String get registerCustodialNote =>
      'The system automatically creates a secure wallet for you. No extra setup needed.';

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
  String get validationRequired => 'This field is required.';

  @override
  String get validationFullNameMin =>
      'Full name must be at least 2 characters.';

  @override
  String get validationIdentifierInvalid =>
      'Please enter a valid phone number or email.';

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
  String get placeholderPhaseNotice =>
      'Phase 1 Navigation Shell — Business flows will be implemented in Phase 2–4.';

  @override
  String get profileSignedInAs => 'Signed in as';

  @override
  String get profileStellarAddress =>
      'Custodial Wallet Address (Stellar Testnet)';

  @override
  String get profileLogout => 'Sign out';
}
