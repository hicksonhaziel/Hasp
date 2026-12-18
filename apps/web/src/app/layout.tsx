import type { Metadata } from 'next';
import '@fontsource/alata/400.css';
import '@fontsource/instrument-sans/400.css';
import '@fontsource/instrument-sans/500.css';
import '@fontsource/instrument-sans/600.css';
import '@fontsource/instrument-sans/700.css';
import '@fontsource/red-hat-mono/400.css';
import '@fontsource/red-hat-mono/500.css';
import '@fontsource/red-hat-mono/600.css';
import '@fontsource/red-hat-mono/700.css';
import { AppShell } from '@/components/AppShell';
import { MotionProvider } from '@/components/MotionProvider';
import { SiteAnalytics } from '@/components/SiteAnalytics';
import { ThemeProvider } from '@/components/ThemeProvider';
import './globals.css';

export const metadata: Metadata = {
  metadataBase: new URL("https://www.hasp.lol"),
  title: 'Hasp',
  description:
    'Refundable commitment deposits for events and programmes, built on Nervos Fiber Network hold invoices.',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-48x48.png', sizes: '48x48', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
  openGraph: {
    title: 'Hasp',
    description:
      'Confirm your workshop seat, check in or pass it on to someone waiting.',
    images: [{ url: '/brand/hasp-og-1200x630.png', width: 1200, height: 630 }],
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{__html:"try{if(localStorage.getItem('hasp-theme')==='dark'){const root=document.documentElement;root.dataset.theme='dark';root.classList.add('dark')}}catch{}"}}/>
      </head>
      <body className="min-h-screen font-sans antialiased">
        <ThemeProvider>
          <MotionProvider>
            <AppShell>{children}</AppShell>
          </MotionProvider>
        </ThemeProvider>
        <SiteAnalytics />
      </body>
    </html>
  );
}
