import 'package:flutter/material.dart';

import '../theme/fv_colors.dart';
import '../theme/fv_spacing.dart';
import '../theme/fv_typography.dart';
import 'fv_money_text.dart';

class SubFundVisualStyle {
  const SubFundVisualStyle({
    required this.icon,
    required this.accent,
    required this.softBg,
  });

  final IconData icon;
  final Color accent;
  final Color softBg;

  static SubFundVisualStyle forCategory(String category) {
    switch (category) {
      case 'LIVING':
        return const SubFundVisualStyle(
          icon: Icons.home_outlined,
          accent: FvColors.livingAccent,
          softBg: FvColors.livingSoft,
        );
      case 'EDUCATION':
        return const SubFundVisualStyle(
          icon: Icons.menu_book_outlined,
          accent: FvColors.educationAccent,
          softBg: FvColors.educationSoft,
        );
      case 'HEALTHCARE':
        return const SubFundVisualStyle(
          icon: Icons.favorite_border,
          accent: FvColors.healthcareAccent,
          softBg: FvColors.healthcareSoft,
        );
      case 'EMERGENCY':
        return const SubFundVisualStyle(
          icon: Icons.warning_amber_rounded,
          accent: FvColors.emergencyAccent,
          softBg: FvColors.emergencySoft,
        );
      case 'SAVINGS':
      default:
        return const SubFundVisualStyle(
          icon: Icons.monetization_on_outlined,
          accent: FvColors.savingsAccent,
          softBg: FvColors.savingsSoft,
        );
    }
  }
}

class FvSubFundCard extends StatelessWidget {
  const FvSubFundCard({
    super.key,
    required this.category,
    required this.name,
    required this.balanceVnd,
    required this.shareOfTotalPct,
    this.subtitle,
    this.isObscured = false,
    this.onTap,
  });

  final String category;
  final String name;
  final int balanceVnd;
  final int shareOfTotalPct;
  final String? subtitle;
  final bool isObscured;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final style = SubFundVisualStyle.forCategory(category);
    final isEmergency = category == 'EMERGENCY';
    final progress = (shareOfTotalPct.clamp(0, 100)) / 100.0;

    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
      child: Container(
        padding: const EdgeInsets.all(14),
        decoration: BoxDecoration(
          color: isEmergency ? FvColors.calloutSoft : FvColors.surfaceCard,
          borderRadius: BorderRadius.circular(FvSpacing.radiusCard),
          border: Border.all(
            color: isEmergency ? FvColors.accentPeach : FvColors.borderDefault,
            width: isEmergency ? 1.4 : 1.0,
          ),
          boxShadow: const [
            BoxShadow(
              color: Color(0x0A25201C),
              blurRadius: 10,
              offset: Offset(0, 3),
            ),
          ],
        ),
        child: Row(
          children: [
            Container(
              width: 44,
              height: 44,
              decoration: BoxDecoration(
                color: style.softBg,
                shape: BoxShape.circle,
              ),
              child: Icon(style.icon, color: style.accent, size: 22),
            ),
            const SizedBox(width: 12),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Row(
                    children: [
                      Expanded(
                        child: Text(
                          name,
                          style: FvTypography.cardTitle,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      const SizedBox(width: 8),
                      FvMoneyText(
                        amountVnd: balanceVnd,
                        isObscured: isObscured,
                        style: const TextStyle(
                          fontSize: 17,
                          fontWeight: FontWeight.w700,
                          color: FvColors.textPrimary,
                        ),
                      ),
                    ],
                  ),
                  const SizedBox(height: 8),
                  ClipRRect(
                    borderRadius: BorderRadius.circular(999),
                    child: LinearProgressIndicator(
                      value: progress,
                      minHeight: 6,
                      backgroundColor: FvColors.surfaceMuted,
                      color: style.accent,
                    ),
                  ),
                  const SizedBox(height: 6),
                  Text(
                    subtitle ?? '$shareOfTotalPct% tổng quỹ',
                    style: FvTypography.bodySecondary.copyWith(fontSize: 13),
                    overflow: TextOverflow.ellipsis,
                  ),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}
