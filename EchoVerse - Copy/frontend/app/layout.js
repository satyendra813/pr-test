import 'bootstrap/dist/css/bootstrap.min.css';
import './globals.css';
import { Outfit, Merriweather } from 'next/font/google';
import Header from '@/components/layout/Header';
import Footer from '@/components/layout/Footer';
import { AuthProvider } from '@/context/AuthContext';
import ThemeProvider from '@/context/ThemeProvider';
import BootstrapClient from '@/components/BootstrapClient';

const outfit = Outfit({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-outfit',
});

const merriweather = Merriweather({
  weight: ['300', '400', '700', '900'],
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-merriweather',
});

export const metadata = {
  title: 'EchoVerse - Where Every Story Leaves an Echo',
  description: 'Share your stories and see them come alive with AI-generated imagery and text-to-speech narration.',
  icons: {
    icon: '/favicon.svg',
    shortcut: '/favicon.svg',
    apple: '/favicon.svg',
  },
  manifest: '/manifest.json',
  themeColor: '#6a11cb',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en" className={`${outfit.variable} ${merriweather.variable}`}>
      <body>
        <ThemeProvider>
          <AuthProvider>
            <div className="d-flex flex-column min-vh-100">
              <Header />
              <main className="flex-grow-1">
                {children}
              </main>
              <Footer />
            </div>
            <BootstrapClient />
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}