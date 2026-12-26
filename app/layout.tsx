import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { Navbar } from '@/components/Navbar';
import { Footer } from '@/components/Footer';

const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
  weight: ['400', '500', '600', '700', '800'],
});

export const metadata: Metadata = {
  metadataBase: new URL('https://ahcs.in'),
  title: {
    default: 'AHCS — Advanced Health Care System | Private Health ID & Care Coordination',
    template: '%s | AHCS',
  },
  description:
    'A private health ID and care coordination platform that brings your health information, care and services together for a simpler, more connected healthcare journey. Not a government agency or insurance scheme.',
  keywords: [
    'AHCS',
    'Health Card',
    'Private Healthcare Identity',
    'Care Coordination',
    'Emergency Health Access',
    'Client ID',
    'Health Record Management',
  ],
  authors: [{ name: 'AHCS Team' }],
  creator: 'AHCS',
  publisher: 'AHCS',
  alternates: {
    canonical: 'https://ahcs.in',
  },
  openGraph: {
    type: 'website',
    locale: 'en_IN',
    url: 'https://ahcs.in',
    title: 'AHCS — Private Health ID & Care Coordination Platform',
    description:
      'Independent private healthcare identity, smart health card, consent-based sharing and coordinated care platform.',
    siteName: 'AHCS',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'AHCS — Private Health ID & Care Coordination Platform',
    description:
      'Independent private healthcare identity, smart health card, consent-based sharing and coordinated care platform.',
  },
  robots: {
    index: true,
    follow: true,
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="flex flex-col min-h-screen bg-[#F5F8FC] text-[#172B4D] font-sans antialiased">
        <Navbar />
        <main className="flex-1">{children}</main>
        <Footer />
      </body>
    </html>
  );
}
