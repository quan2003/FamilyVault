import 'package:flutter/material.dart';

import 'fv_colors.dart';
import 'fv_spacing.dart';
import 'fv_typography.dart';

abstract final class FvTheme {
  static ThemeData buildLightTheme() {
    final base = ThemeData(
      useMaterial3: true,
      brightness: Brightness.light,
      scaffoldBackgroundColor: FvColors.bgCanvas,
      colorScheme: const ColorScheme.light(
        primary: FvColors.primary,
        onPrimary: FvColors.textOnPrimary,
        secondary: FvColors.accentPeach,
        onSecondary: FvColors.textPrimary,
        surface: FvColors.surfaceCard,
        onSurface: FvColors.textPrimary,
        error: FvColors.danger,
        onError: FvColors.textOnPrimary,
        outline: FvColors.borderDefault,
      ),
    );

    return base.copyWith(
      appBarTheme: const AppBarTheme(
        backgroundColor: FvColors.bgCanvas,
        foregroundColor: FvColors.textPrimary,
        elevation: 0,
        scrolledUnderElevation: 0,
      ),
      cardTheme: CardThemeData(
        color: FvColors.surfaceCard,
        elevation: 0,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
          side: const BorderSide(color: FvColors.borderDefault, width: 1),
        ),
      ),
      dividerTheme: const DividerThemeData(
        color: FvColors.borderDefault,
        thickness: 1,
        space: 1,
      ),
      textTheme: base.textTheme.copyWith(
        headlineMedium: FvTypography.h1PageTitle,
        titleLarge: FvTypography.h2SectionTitle,
        titleMedium: FvTypography.cardTitle,
        bodyLarge: FvTypography.bodyPrimary,
        bodyMedium: FvTypography.bodySecondary,
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(FvSpacing.radiusInput),
        ),
      ),
    );
  }
}
