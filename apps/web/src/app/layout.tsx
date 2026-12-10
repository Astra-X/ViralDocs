import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AuthProvider } from '@/components/auth-provider';
import './globals.css';

export const metadata: Metadata = {
  title: 'ViralDocs — Evidence-Grounded Document Intelligence',
  description:
    'Multi-tenant AI document intelligence platform with verifiable citations, strict version isolation, and private storage.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#F7F9F7] text-[#172B25] antialiased">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
