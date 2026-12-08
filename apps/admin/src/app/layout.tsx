import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'FamilyVault — Cổng Quản trị Hệ thống (SCR-35)',
  description:
    'Web Administration Portal cho hệ sinh thái FamilyVault: Giám sát Audit Log, Đối soát Stellar Testnet, Quản lý Chợ Y tế & Cảnh báo Bảo mật.',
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

