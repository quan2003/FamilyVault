import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FamilyVault — Cổng Quản trị & Vận hành',
  description:
    'Hệ thống quản lý Chợ Chăm sóc Sức khỏe, theo dõi vận hành quỹ gia đình và giám sát an toàn tài khoản.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
