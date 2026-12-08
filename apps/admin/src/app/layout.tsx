import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FamilyVault — Trung tâm Vận hành & Chăm sóc Gia đình',
  description:
    'Cổng quản trị danh mục chăm sóc sức khỏe, giám sát hoạt động quỹ gia đình và bảo vệ an toàn hệ thống.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="vi">
      <body className="min-h-screen bg-fvBg text-fvText antialiased">{children}</body>
    </html>
  );
}
