import 'package:flutter/material.dart';
import 'package:flutter/services.dart';

import '../theme/fv_colors.dart';
import '../theme/fv_spacing.dart';
import '../theme/fv_typography.dart';

class FvTextField extends StatelessWidget {
  const FvTextField({
    super.key,
    required this.label,
    required this.controller,
    this.hintText,
    this.helperText,
    this.errorText,
    this.obscureText = false,
    this.keyboardType,
    this.textInputAction,
    this.inputFormatters,
    this.isValid = false,
    this.suffixIcon,
    this.validator,
    this.onChanged,
  });

  final String label;
  final TextEditingController controller;
  final String? hintText;
  final String? helperText;
  final String? errorText;
  final bool obscureText;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final List<TextInputFormatter>? inputFormatters;
  final bool isValid;
  final Widget? suffixIcon;
  final String? Function(String?)? validator;
  final ValueChanged<String>? onChanged;

  @override
  Widget build(BuildContext context) {
    final borderColor = errorText != null
        ? FvColors.danger
        : isValid
        ? FvColors.success
        : FvColors.borderDefault;

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: FvTypography.fieldLabel),
        const SizedBox(height: FvSpacing.sm),
        TextFormField(
          controller: controller,
          obscureText: obscureText,
          keyboardType: keyboardType,
          textInputAction: textInputAction,
          inputFormatters: inputFormatters,
          validator: validator,
          onChanged: onChanged,
          style: const TextStyle(
            fontSize: 16,
            fontWeight: FontWeight.w500,
            color: FvColors.textPrimary,
          ),
          decoration: InputDecoration(
            hintText: hintText,
            hintStyle: const TextStyle(
              fontSize: 15,
              fontWeight: FontWeight.w400,
              color: FvColors.textSecondary,
            ),
            filled: true,
            fillColor: FvColors.surfaceCard,
            contentPadding: const EdgeInsets.symmetric(
              horizontal: 16,
              vertical: 15,
            ),
            suffixIcon:
                suffixIcon ??
                (isValid
                    ? const Icon(
                        Icons.check_circle,
                        color: FvColors.success,
                        size: 22,
                      )
                    : null),
            border: OutlineInputBorder(
              borderRadius: BorderRadius.circular(FvSpacing.radiusInput),
              borderSide: BorderSide(color: borderColor, width: 1.2),
            ),
            enabledBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(FvSpacing.radiusInput),
              borderSide: BorderSide(
                color: borderColor,
                width: isValid ? 1.5 : 1.0,
              ),
            ),
            focusedBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(FvSpacing.radiusInput),
              borderSide: BorderSide(
                color: isValid ? FvColors.success : FvColors.primary,
                width: 1.6,
              ),
            ),
            errorBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(FvSpacing.radiusInput),
              borderSide: const BorderSide(color: FvColors.danger, width: 1.4),
            ),
            focusedErrorBorder: OutlineInputBorder(
              borderRadius: BorderRadius.circular(FvSpacing.radiusInput),
              borderSide: const BorderSide(color: FvColors.danger, width: 1.6),
            ),
          ),
        ),
        if (helperText != null) ...[
          const SizedBox(height: 6),
          Text(helperText!, style: FvTypography.bodySecondary),
        ],
      ],
    );
  }
}
