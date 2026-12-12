import 'package:flutter/services.dart';
import 'package:intl/intl.dart';

/// Formats integer amounts cleanly with Vietnamese dot separators (e.g. `400000` -> `400.000`)
/// while preserving cursor position during typing/deleting.
class ThousandsSeparatorInputFormatter extends TextInputFormatter {
  ThousandsSeparatorInputFormatter();

  static final NumberFormat _fmt = NumberFormat('#,##0', 'vi_VN');

  static String formatDigits(String digits) {
    final clean = digits.replaceAll(RegExp(r'[^0-9]'), '');
    if (clean.isEmpty) return '';
    final parsed = BigInt.tryParse(clean);
    if (parsed == null) return clean;
    if (parsed <= BigInt.from(9007199254740991)) {
      return _fmt.format(parsed.toInt());
    }
    return clean.replaceAllMapped(
      RegExp(r'(\d{1,3})(?=(\d{3})+(?!\d))'),
      (m) => '${m[1]}.',
    );
  }

  static int parseInt(String text) {
    final clean = text.replaceAll(RegExp(r'[^0-9]'), '');
    if (clean.isEmpty) return 0;
    return int.tryParse(clean) ?? 0;
  }

  static String rawDigits(String text) {
    return text.replaceAll(RegExp(r'[^0-9]'), '');
  }

  @override
  TextEditingValue formatEditUpdate(
    TextEditingValue oldValue,
    TextEditingValue newValue,
  ) {
    final digits = newValue.text.replaceAll(RegExp(r'[^0-9]'), '');
    if (digits.isEmpty) {
      return const TextEditingValue(
        text: '',
        selection: TextSelection.collapsed(offset: 0),
      );
    }

    final formatted = formatDigits(digits);

    // Count digits before the cursor in newValue to keep caret intuitive.
    final selEnd = newValue.selection.end.clamp(0, newValue.text.length);
    final digitsBeforeCursor = newValue.text
        .substring(0, selEnd)
        .replaceAll(RegExp(r'[^0-9]'), '')
        .length;

    int cursorOffset = formatted.length;
    if (digitsBeforeCursor <= 0) {
      cursorOffset = 0;
    } else {
      int seen = 0;
      for (int i = 0; i < formatted.length; i++) {
        if (RegExp(r'[0-9]').hasMatch(formatted[i])) {
          seen++;
          if (seen == digitsBeforeCursor) {
            cursorOffset = i + 1;
            break;
          }
        }
      }
    }

    return TextEditingValue(
      text: formatted,
      selection: TextSelection.collapsed(offset: cursorOffset),
    );
  }
}

