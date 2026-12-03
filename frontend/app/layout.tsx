import type { Metadata } from 'next';
import { Bricolage_Grotesque, Figtree, Fredoka, Inter, Instrument_Sans, Nunito, Young_Serif } from 'next/font/google';
import './globals.css';
import { AuthProvider } from '@/lib/contexts/AuthContext';
import { AuthLoadingGate } from '@/components/AuthLoadingGate';
import { ToastProvider } from '@/components/Toast';
import { DEFAULT_SKIN, prePaintScript } from '@/lib/skins';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter' });

// Fonts for the optional skins. preload: false so Classic users never download them:
// the browser only fetches a font once the active skin actually uses it.
// (next/font needs each call's options written out literally, hence the repetition.)
const bricolage = Bricolage_Grotesque({ subsets: ['latin'], display: 'swap', preload: false, variable: '--font-bricolage' });
const figtree = Figtree({ subsets: ['latin'], display: 'swap', preload: false, variable: '--font-figtree' });
const fredoka = Fredoka({ subsets: ['latin'], display: 'swap', preload: false, variable: '--font-fredoka' });
const nunito = Nunito({ subsets: ['latin'], display: 'swap', preload: false, variable: '--font-nunito' });
const youngSerif = Young_Serif({ subsets: ['latin'], weight: '400', display: 'swap', preload: false, variable: '--font-young-serif' });
const instrumentSans = Instrument_Sans({ subsets: ['latin'], display: 'swap', preload: false, variable: '--font-instrument-sans' });

const fontVariables = [inter, bricolage, figtree, fredoka, nunito, youngSerif, instrumentSans]
  .map((font) => font.variable)
  .join(' ');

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
    <html lang="en" data-skin={DEFAULT_SKIN} className={fontVariables} suppressHydrationWarning>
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
