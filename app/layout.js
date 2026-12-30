import './globals.css';
import './extra.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';

const baseUrl = () => { try { return new URL(String(process.env.APP_URL || '').replace(/\/+$/, '')); } catch { return new URL('https://app.myautomation.com.de'); } };

export const metadata = {
  title: 'Hermes',
  description: 'Gérez votre stock, vos ventes et vos clients depuis votre téléphone.',
  manifest: '/manifest.json',
  appleWebApp: { capable: true, title: 'Hermes', statusBarStyle: 'default' },
  metadataBase: baseUrl(),
  icons: { icon: [{ url: '/favicon.ico', sizes: 'any' }, { url: '/logo-192.png', type: 'image/png', sizes: '192x192' }], apple: '/apple-icon.png' },
  // Aperçu des liens partagés (WhatsApp, etc.) : Hermes avec la mascotte carton livreur
  openGraph: { title: 'Hermes', description: 'Gérez votre stock, vos ventes et vos clients depuis votre téléphone.', siteName: 'Hermes', locale: 'fr_FR', type: 'website',
    images: [{ url: '/partage-hermes.png', width: 1200, height: 630, alt: 'Hermes, la mascotte carton livreur' }] },
  twitter: { card: 'summary_large_image', images: ['/partage-hermes.png'] }
};
export const viewport = { themeColor: '#eceef2', width: 'device-width', initialScale: 1, maximumScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="fr" suppressHydrationWarning>
      <body>
        {/* Écran d'ouverture : la mascotte sur le fond menthe de l'icône, puis elle grandit et laisse voir Hermes.
            Une seule fois par ouverture de l'app (pas à chaque page). */}
        <div id="ouverture" aria-hidden="true"><img src="/logo-512.png" alt="" width="170" height="170" /></div>
        <script dangerouslySetInnerHTML={{ __html: "try{var d=document.documentElement;if(sessionStorage.getItem('ma_ouv')||matchMedia('(prefers-reduced-motion: reduce)').matches)d.classList.add('sans-ouverture');else sessionStorage.setItem('ma_ouv','1')}catch(e){document.documentElement.classList.add('sans-ouverture')}" }} />
        {children}
        <script dangerouslySetInnerHTML={{ __html: "if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js'))}" }} />
      </body>
    </html>
  );
}
