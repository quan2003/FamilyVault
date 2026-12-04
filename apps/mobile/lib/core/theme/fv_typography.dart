import 'package:flutter/material.dart';

import 'fv_colors.dart';

abstract final class FvTypography {
  static const TextStyle displayAmount = TextStyle(
    fontSize: 32,
    fontWeight: FontWeight.w700,
    color: FvColors.textOnPrimary,
    fontFeatures: [FontFeature.tabularFigures()],
    height: 1.2,
  );

  static const TextStyle h1PageTitle = TextStyle(
    fontSize: 24,
    fontWeight: FontWeight.w700,
    color: FvColors.textPrimary,
    height: 1.3,
  );

  static const TextStyle h2SectionTitle = TextStyle(
    fontSize: 18,
    fontWeight: FontWeight.w600,
    color: FvColors.textPrimary,
    height: 1.35,
  );

  static const TextStyle cardTitle = TextStyle(
    fontSize: 16,
    fontWeight: FontWeight.w600,
    color: FvColors.textPrimary,
    height: 1.35,
  );

  static const TextStyle bodyPrimary = TextStyle(
    fontSize: 15,
    fontWeight: FontWeight.w400,
    color: FvColors.textPrimary,
    height: 1.45,
  );

  static const TextStyle bodySecondary = TextStyle(
    fontSize: 14,
    fontWeight: FontWeight.w400,
    color: FvColors.textSecondary,
    height: 1.4,
  );

  static const TextStyle badgeLabel = TextStyle(
    fontSize: 12,
    fontWeight: FontWeight.w600,
    height: 1.2,
  );

  static const TextStyle fieldLabel = TextStyle(
    fontSize: 15,
    fontWeight: FontWeight.w600,
    color: FvColors.textPrimary,
    height: 1.35,
  );
}
