import 'package:flutter/material.dart';

import '../theme/fv_colors.dart';
import '../theme/fv_spacing.dart';
import '../theme/fv_typography.dart';
import 'fv_buttons.dart';

class FvStateView extends StatelessWidget {
  const FvStateView.loading({super.key, this.message = 'Đang tải dữ liệu...'})
    : _kind = _StateKind.loading,
      title = null,
      onRetry = null,
      retryLabel = 'Thử lại';

  const FvStateView.empty({
    super.key,
    required this.title,
    required this.message,
  }) : _kind = _StateKind.empty,
       onRetry = null,
       retryLabel = 'Thử lại';

  const FvStateView.error({
    super.key,
    this.title = 'Không thể tải dữ liệu',
    required this.message,
    this.onRetry,
    this.retryLabel = 'Thử lại',
  }) : _kind = _StateKind.error;

  final _StateKind _kind;
  final String? title;
  final String message;
  final VoidCallback? onRetry;
  final String retryLabel;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.all(FvSpacing.xxl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            if (_kind == _StateKind.loading)
              const CircularProgressIndicator(color: FvColors.primary)
            else
              Container(
                width: 64,
                height: 64,
                decoration: BoxDecoration(
                  color: _kind == _StateKind.error
                      ? FvColors.dangerSoft
                      : FvColors.primarySoft,
                  shape: BoxShape.circle,
                ),
                child: Icon(
                  _kind == _StateKind.error
                      ? Icons.error_outline
                      : Icons.inbox_outlined,
                  size: 32,
                  color: _kind == _StateKind.error
                      ? FvColors.danger
                      : FvColors.primary,
                ),
              ),
            const SizedBox(height: FvSpacing.lg),
            if (title != null) ...[
              Text(
                title!,
                style: FvTypography.h2SectionTitle,
                textAlign: TextAlign.center,
              ),
              const SizedBox(height: FvSpacing.sm),
            ],
            Text(
              message,
              style: FvTypography.bodySecondary,
              textAlign: TextAlign.center,
            ),
            if (onRetry != null) ...[
              const SizedBox(height: FvSpacing.xl),
              SizedBox(
                width: 180,
                child: FvPrimaryButton(label: retryLabel, onPressed: onRetry),
              ),
            ],
          ],
        ),
      ),
    );
  }
}

enum _StateKind { loading, empty, error }
