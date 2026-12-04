import 'package:flutter/material.dart';

import '../theme/fv_colors.dart';

/// Brand emblem matching the Figma Login screen: rounded slate-blue square
/// containing a white house outline with a heart inside.
class FvLogoBadge extends StatelessWidget {
  const FvLogoBadge({super.key, this.size = 72});

  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: FvColors.primary,
        borderRadius: BorderRadius.circular(size * 0.25),
        boxShadow: const [
          BoxShadow(
            color: Color(0x1A2F6690),
            blurRadius: 14,
            offset: Offset(0, 6),
          ),
        ],
      ),
      child: CustomPaint(painter: _HouseHeartPainter()),
    );
  }
}

class _HouseHeartPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final stroke = Paint()
      ..color = Colors.white
      ..style = PaintingStyle.stroke
      ..strokeWidth = size.width * 0.042
      ..strokeCap = StrokeCap.round
      ..strokeJoin = StrokeJoin.round;

    final w = size.width;
    final h = size.height;

    // House outline
    final house = Path()
      ..moveTo(w * 0.5, h * 0.26)
      ..lineTo(w * 0.75, h * 0.46)
      ..lineTo(w * 0.75, h * 0.72)
      ..quadraticBezierTo(w * 0.75, h * 0.75, w * 0.71, h * 0.75)
      ..lineTo(w * 0.29, h * 0.75)
      ..quadraticBezierTo(w * 0.25, h * 0.75, w * 0.25, h * 0.72)
      ..lineTo(w * 0.25, h * 0.46)
      ..close();
    canvas.drawPath(house, stroke);

    // Heart inside the house
    final heart = Path()
      ..moveTo(w * 0.5, h * 0.65)
      ..cubicTo(w * 0.36, h * 0.56, w * 0.38, h * 0.45, w * 0.455, h * 0.46)
      ..cubicTo(w * 0.485, h * 0.465, w * 0.5, h * 0.495, w * 0.5, h * 0.51)
      ..cubicTo(w * 0.5, h * 0.495, w * 0.515, h * 0.465, w * 0.545, h * 0.46)
      ..cubicTo(w * 0.62, h * 0.45, w * 0.64, h * 0.56, w * 0.5, h * 0.65)
      ..close();
    canvas.drawPath(heart, stroke..strokeWidth = size.width * 0.034);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}
