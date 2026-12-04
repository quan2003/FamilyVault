import 'package:flutter/material.dart';

import '../theme/fv_colors.dart';
import '../theme/fv_spacing.dart';
import '../theme/fv_typography.dart';

class FvCalloutBox extends StatelessWidget {
  const FvCalloutBox({
    super.key,
    required this.message,
    this.icon = Icons.verified_user_outlined,
    this.backgroundColor = FvColors.calloutSoft,
    this.borderColor = FvColors.accentPeach,
    this.iconColor = FvColors.textPrimary,
  });

  final String message;
  final IconData icon;
  final Color backgroundColor;
  final Color borderColor;
  final Color iconColor;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: double.infinity,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 12),
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(FvSpacing.radiusInput),
        border: Border.all(color: borderColor, width: 1),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 20, color: iconColor),
          const SizedBox(width: 10),
          Expanded(
            child: Text(
              message,
              style: FvTypography.bodySecondary.copyWith(
                color: FvColors.textPrimary,
                height: 1.4,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
