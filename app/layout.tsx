import type { Metadata } from 'next';
import { JetBrains_Mono, Plus_Jakarta_Sans } from 'next/font/google';
import { AppProviders } from '@/components/providers/AppProviders';
import './globals.css';

const plusJakarta = Plus_Jakarta_Sans({
  variable: '--font-jakarta',
  subsets: ['latin'],
});

const jetBrainsMono = JetBrains_Mono({
  variable: '--font-mono-code',
  subsets: ['latin'],
});

export const metadata: Metadata = {
  title: 'Samik Shopping | Multi-Vendor Marketplace & Hyperlocal Delivery',
  description:
    'Shop groceries, electronics, fashion, cosmetics & verified Nepal stores on Samik Shopping with hyperlocal delivery, eSewa, Khalti, Fonepay & COD.',
};

export default function RootLayout({ children }: LayoutProps<'/'>) {
  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      className={`${plusJakarta.variable} ${jetBrainsMono.variable} h-full antialiased`}
    >
      <body className="min-h-full bg-[var(--surface-canvas)] text-[var(--ink-primary)]">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
