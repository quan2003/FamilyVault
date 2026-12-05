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
    required this.email,
    required this.locationRegion,
    this.phoneNumber,
    this.elderLargeFont = false,
    this.stellarPublicKey,
    this.walletMode,
    this.activeRecoveryCodesCount = 0,
  });

  final String id;
  final String fullName;
  final String email;
  final String? phoneNumber;
  final LocationRegion locationRegion;
  final bool elderLargeFont;
  final String? stellarPublicKey;
  final String? walletMode;
  final int activeRecoveryCodesCount;

  factory AuthUser.fromJson(Map<String, dynamic> json) {
    return AuthUser(
      id: json['id'] as String,
      fullName: json['fullName'] as String,
      email: (json['email'] as String?) ?? '',
      phoneNumber: json['phoneNumber'] as String?,
      locationRegion: LocationRegion.fromApi(json['locationRegion'] as String?),
      elderLargeFont: (json['elderLargeFont'] as bool?) ?? false,
      stellarPublicKey: json['stellarPublicKey'] as String?,
      walletMode: json['walletMode'] as String?,
      activeRecoveryCodesCount: (json['activeRecoveryCodesCount'] as int?) ?? 0,
    );
  }
}

class AuthSessionResult {
  const AuthSessionResult({
    required this.user,
    required this.accessToken,
    required this.refreshToken,
    this.recoveryCodes = const [],
  });

  final AuthUser user;
  final String accessToken;
  final String refreshToken;
  final List<String> recoveryCodes;

  factory AuthSessionResult.fromJson(Map<String, dynamic> json) {
    final rawCodes = json['recoveryCodes'] as List<dynamic>?;
    return AuthSessionResult(
      user: AuthUser.fromJson(json['user'] as Map<String, dynamic>),
      accessToken: json['accessToken'] as String,
      refreshToken: json['refreshToken'] as String,
      recoveryCodes: rawCodes?.map((e) => e.toString()).toList() ?? const [],
    );
  }
}

class ActiveSessionItem {
  const ActiveSessionItem({
    required this.id,
    this.deviceInfo,
    this.ipAddress,
    this.lastUsedAt,
    required this.createdAt,
    required this.expiresAt,
  });

  final String id;
  final String? deviceInfo;
  final String? ipAddress;
  final DateTime? lastUsedAt;
  final DateTime createdAt;
  final DateTime expiresAt;

  factory ActiveSessionItem.fromJson(Map<String, dynamic> json) {
    return ActiveSessionItem(
      id: json['id'] as String,
      deviceInfo: json['deviceInfo'] as String?,
      ipAddress: json['ipAddress'] as String?,
      lastUsedAt: json['lastUsedAt'] != null
          ? DateTime.tryParse(json['lastUsedAt'] as String)
          : null,
      createdAt: DateTime.parse(json['createdAt'] as String),
      expiresAt: DateTime.parse(json['expiresAt'] as String),
    );
  }
}
