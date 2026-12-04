import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Hasp — Lock your spot. Get it back when you show up.',
  description: 'Refundable commitment deposits for events on Fiber Network.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">{children}</body>
    </html>
  );
}
