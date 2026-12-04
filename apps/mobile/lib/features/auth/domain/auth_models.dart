enum LocationRegion {
  vn('VN'),
  overseas('OVERSEAS');

  const LocationRegion(this.apiValue);
  final String apiValue;

  static LocationRegion fromApi(String? value) {
    return value == 'OVERSEAS' ? LocationRegion.overseas : LocationRegion.vn;
  }
}

class AuthUser {
  const AuthUser({
    required this.id,
    required this.fullName,
    required this.locationRegion,
    this.phoneNumber,
    this.email,
    this.elderLargeFont = false,
    this.stellarPublicKey,
    this.walletMode,
  });

  final String id;
  final String fullName;
  final String? phoneNumber;
  final String? email;
  final LocationRegion locationRegion;
  final bool elderLargeFont;
  final String? stellarPublicKey;
  final String? walletMode;

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    return AuthUser(
      id: json['id'] as String,
      fullName: json['fullName'] as String,
      phoneNumber: json['phoneNumber'] as String?,
      email: json['email'] as String?,
      locationRegion: LocationRegion.fromApi(json['locationRegion'] as String?),
      elderLargeFont: (json['elderLargeFont'] as bool?) ?? false,
      stellarPublicKey: json['stellarPublicKey'] as String?,
      walletMode: json['walletMode'] as String?,
    );
  }
}

class AuthSessionResult {
  const AuthSessionResult({
    required this.user,
    required this.accessToken,
    required this.refreshToken,
  });

  final AuthUser user;
  final String accessToken;
  final String refreshToken;

  factory AuthSessionResult.fromJson(Map<String, dynamic> json) {
    return AuthSessionResult(
      user: AuthUser.fromJson(json['user'] as Map<String, dynamic>),
      accessToken: json['accessToken'] as String,
      refreshToken: json['refreshToken'] as String,
    );
  }
}

