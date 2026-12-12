import type {Metadata, Viewport} from 'next';
import Connectivity from './connectivity';
import './jobmatch-fonts.css';
import './globals.css';
import './jobmatch.css';

export const metadata: Metadata = {
  title: 'JobMatch — резюме под вашу вакансию',
  description: 'Выберите файл резюме и добавьте ссылку на вакансию. Подготовьте адаптированное резюме и сопроводительное письмо для ручного отклика на hh.ru.',
  manifest: '/manifest.webmanifest',
  applicationName: 'JobMatch',
  appleWebApp: {capable: true, title: 'JobMatch', statusBarStyle: 'default'},
  icons: {icon: '/icon-192.png', apple: '/apple-touch-icon.png'},
  other: {'apple-mobile-web-app-capable': 'yes'},
};

export const viewport: Viewport = {themeColor: '#08090b', interactiveWidget: 'resizes-content'};

export default function Layout({children}: {children: React.ReactNode}) {
  return <html lang="ru"><head>{['unbounded-700', 'manrope-400'].flatMap(font => ['latin', 'cyrillic'].map(subset => <link key={font + subset} rel="preload" as="font" type="font/woff2" href={`/fonts/${font}-${subset}.woff2`} crossOrigin="anonymous"/>))}</head><body><a className="skip-link" href="#main-content">Перейти к содержимому</a><Connectivity/>{children}</body></html>;
}
