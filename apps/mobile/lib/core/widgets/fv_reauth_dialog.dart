import 'package:flutter/material.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../features/auth/data/auth_repository.dart';
import '../network/dio_client.dart';
import '../theme/fv_colors.dart';
import '../theme/fv_typography.dart';

/// Prompts the user to re-enter their password (NO SMS OTP) for sensitive financial operations.
Future<String?> showPasswordReauthDialog(
  BuildContext context,
  WidgetRef ref, {
  required String actionDescription,
}) async {
  final controller = TextEditingController();
  bool loading = false;
  String? errorMsg;

  return showDialog<String>(
    context: context,
    barrierDismissible: false,
    builder: (ctx) => StatefulBuilder(
      builder: (ctx, setState) => AlertDialog(
        title: const Text(
          'Xác thực lại mật khẩu',
          style: FvTypography.h2SectionTitle,
        ),
        content: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Text(actionDescription, style: FvTypography.bodySecondary),
            const SizedBox(height: 14),
            TextField(
              controller: controller,
              obscureText: true,
              decoration: InputDecoration(
                labelText: 'Mật khẩu tài khoản',
                border: const OutlineInputBorder(),
                errorText: errorMsg,
              ),
            ),
          ],
        ),
        actions: [
          TextButton(
            onPressed: loading ? null : () => Navigator.pop(ctx, null),
            child: const Text('Hủy'),
          ),
          FilledButton(
            style: FilledButton.styleFrom(backgroundColor: FvColors.primary),
            onPressed: loading
                ? null
                : () async {
                    final pwd = controller.text;
                    if (pwd.isEmpty) {
                      setState(() => errorMsg = 'Vui lòng nhập mật khẩu.');
                      return;
                    }
                    setState(() {
                      loading = true;
                      errorMsg = null;
                    });
                    try {
                      final token = await ref
                          .read(authRepositoryProvider)
                          .reauthenticate(pwd);
                      if (ctx.mounted) Navigator.pop(ctx, token);
                    } on ApiException catch (e) {
                      setState(() {
                        loading = false;
                        errorMsg = e.message;
                      });
                    } catch (_) {
                      setState(() {
                        loading = false;
                        errorMsg = 'Không thể xác thực lại mật khẩu.';
                      });
                    }
                  },
            child: loading
                ? const SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(
                      strokeWidth: 2,
                      color: Colors.white,
                    ),
                  )
                : const Text('Xác nhận'),
          ),
        ],
      ),
    ),
  );
}
