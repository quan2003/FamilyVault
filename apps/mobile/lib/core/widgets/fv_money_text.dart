import 'package:flutter/material.dart';
import 'package:intl/intl.dart';

/// Formats integer VND amounts (e.g., 38450000 -> "38.450.000 đ") using tabular figures.
class FvMoneyText extends StatelessWidget {
  const FvMoneyText({
    super.key,
    required this.amountVnd,
    this.style,
    this.isObscured = false,
  });

  final int amountVnd;
  final TextStyle? style;
  final bool isObscured;

  static String formatVnd(int amountVnd) {
    final formatter = NumberFormat('#,##0', 'vi_VN');
    return '${formatter.format(amountVnd)} đ';
  }

  @override
  Widget build(BuildContext context) {
    return Text(
      isObscured ? '•••••••• đ' : formatVnd(amountVnd),
      style: (style ?? const TextStyle()).copyWith(
        fontFeatures: const [FontFeature.tabularFigures()],
      ),
    );
  }
}

