import './globals.css';
import './extra.css';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/700.css';

export const metadata = {
  title: 'My automation',
  description: 'Gérez votre stock, vos ventes et vos clients depuis votre téléphone.',
  manifest: '/manifest.json',
  appleWebApp: { capable: true, title: 'My automation', statusBarStyle: 'default' },
  icons: { icon: '/logo-192.png', apple: '/logo-192.png' }
};
export const viewport = { themeColor: '#eceef2', width: 'device-width', initialScale: 1, maximumScale: 1 };

export default function RootLayout({ children }) {
  return (
    <html lang="fr">
      <body>
        {children}
        <script dangerouslySetInnerHTML={{ __html: "if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js'))}" }} />
      </body>
    </html>
  );
}
