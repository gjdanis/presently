import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/lib/contexts/AuthContext';
import { AuthLoadingGate } from '@/components/AuthLoadingGate';
import { ToastProvider } from '@/components/Toast';
import { DEFAULT_SKIN, prePaintScript } from '@/lib/skins';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

export const metadata: Metadata = {
  title: 'Presently - Share Your Wishlist',
  description: 'A multi-group wishlist application for families and friends to share gift ideas and secretly claim items for purchase.',
};

// Force dynamic rendering to prevent build-time errors with Cognito
export const dynamic = 'force-dynamic';

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    // data-skin and the dark class are adjusted by prePaintScript before first paint,
    // so the server-rendered values may differ from the client's: hence suppressHydrationWarning.
    <html lang="en" data-skin={DEFAULT_SKIN} className={inter.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: prePaintScript }} />
      </head>
      <body>
        <AuthProvider>
          <ToastProvider>
            <AuthLoadingGate>
              {children}
            </AuthLoadingGate>
          </ToastProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
