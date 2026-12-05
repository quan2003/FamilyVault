import 'package:flutter/material.dart';

import '../theme/fv_colors.dart';
import '../theme/fv_spacing.dart';
import '../theme/fv_typography.dart';

class FvStatusBadge extends StatelessWidget {
  const FvStatusBadge({
    super.key,
    required this.label,
    required this.foreground,
    required this.background,
    this.icon,
  });

  factory FvStatusBadge.confirmed(String label) => FvStatusBadge(
    label: label,
    foreground: FvColors.success,
    background: FvColors.successSoft,
    icon: Icons.check_circle_outline,
  );

  factory FvStatusBadge.pending(String label) => FvStatusBadge(
    label: label,
    foreground: FvColors.warning,
    background: FvColors.warningSoft,
    icon: Icons.schedule,
  );

  factory FvStatusBadge.danger(String label) => FvStatusBadge(
    label: label,
    foreground: FvColors.danger,
    background: FvColors.dangerSoft,
    icon: Icons.error_outline,
  );

  factory FvStatusBadge.neutral(String label) => FvStatusBadge(
    label: label,
    foreground: FvColors.neutral,
    background: FvColors.neutralSoft,
  );

  final String label;
  final Color foreground;
  final Color background;
  final IconData? icon;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 5),
      decoration: BoxDecoration(
        color: background,
        borderRadius: BorderRadius.circular(FvSpacing.radiusPill),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          if (icon != null) ...[
            Icon(icon, size: 14, color: foreground),
            const SizedBox(width: 4),
          ],
          Flexible(
            child: Text(
              label,
              style: FvTypography.badgeLabel.copyWith(color: foreground),
              overflow: TextOverflow.ellipsis,
            ),
          ),
        ],
      ),
    );
  }
}
