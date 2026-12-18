import type { Metadata, Viewport } from 'next';
import { Inter, Sora } from 'next/font/google';
import type { ReactNode } from 'react';
import { Providers } from '@/components/providers';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });
const sora = Sora({ subsets: ['latin'], variable: '--font-sora', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Walletz Leads AI', template: '%s · Walletz Leads AI' },
  description: 'Inteligência comercial, descoberta de empresas e qualificação de leads.',
  icons: { icon: '/favicon.svg' },
};
export const viewport: Viewport = { themeColor: '#070B14', width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${sora.variable}`}>
      <body>
        <a href="#conteudo" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[70] focus:rounded focus:bg-primary focus:px-3 focus:py-2 focus:text-white">Pular para o conteúdo</a>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
