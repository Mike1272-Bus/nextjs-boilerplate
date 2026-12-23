// Icônes My automation, dessinées pour l'app : un trait franc et un aplat doux (bichromie).
// s = trait, f = aplat (même couleur, transparent), d = point plein
const P = {
  vente: { f: 'M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z', s: 'M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8zM9.5 8.5h5M9.5 12h5', d: 'M10.5 15.5h3' },
  reception: { f: 'M3.5 8 12 3.5 20.5 8v8.2L12 20.5l-8.5-4.3z', s: 'M3.5 8 12 3.5 20.5 8v8.2L12 20.5l-8.5-4.3zM3.5 8 12 12.3 20.5 8M12 12.3v8.2M7.8 5.8l8.4 4.3' },
  stock: { f: 'M4 13h4v7H4zM10 6h4v14h-4zM16 10h4v10h-4z', s: 'M4 13h4v7H4zM10 6h4v14h-4zM16 10h4v10h-4zM2.5 20h19' },
  articles: { f: 'M3.5 11.6V4.5a1 1 0 0 1 1-1h7.1l9 9a1.4 1.4 0 0 1 0 2l-7 7a1.4 1.4 0 0 1-2 0z', s: 'M3.5 11.6V4.5a1 1 0 0 1 1-1h7.1l9 9a1.4 1.4 0 0 1 0 2l-7 7a1.4 1.4 0 0 1-2 0z', d: 'M8 8h.01' },
  rapport: { f: 'M5 3.5h10l4 4v13H5z', s: 'M5 3.5h10l4 4v13H5zM15 3.5v4h4M8.5 16.5v-3M12 16.5v-6M15.5 16.5v-4' },
  historique: { f: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z', s: 'M3.6 9A9 9 0 1 1 3 12M3 4.5V9h4.5M12 7.5V12l3 2' },
  clients: { f: 'M9 11.5a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6z', s: 'M9 11.5a3.8 3.8 0 1 0 0-7.6 3.8 3.8 0 0 0 0 7.6zM2.5 20.5c.6-3.4 3.2-5.5 6.5-5.5s5.9 2.1 6.5 5.5M15.5 4.3a3.8 3.8 0 0 1 0 6.9M18 15.4c1.8.8 3 2.6 3.4 5.1' },
  arrivage: { f: 'M3.5 9.5h3l8-5v15l-8-5h-3z', s: 'M3.5 9.5h3l8-5v15l-8-5h-3zM6.5 14.5l1.5 5h2.5l-1-5M18 9a4 4 0 0 1 0 6M20.5 6.5a7.5 7.5 0 0 1 0 11' },
  parametres: { f: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4z', s: 'M12 15.2a3.2 3.2 0 1 0 0-6.4 3.2 3.2 0 0 0 0 6.4zM10.3 3h3.4l.6 2.6 1.9 1.1 2.6-.8 1.7 2.9-2 1.8v2.2l2 1.8-1.7 2.9-2.6-.8-1.9 1.1-.6 2.6h-3.4l-.6-2.6-1.9-1.1-2.6.8-1.7-2.9 2-1.8v-2.2l-2-1.8 1.7-2.9 2.6.8 1.9-1.1z' },
  retour: { s: 'M14.5 18.5 8 12l6.5-6.5' },
  sortir: { f: 'M4 4.5h8v15H4z', s: 'M12 4.5H5a1 1 0 0 0-1 1v13a1 1 0 0 0 1 1h7M16 8l4 4-4 4M20 12H9.5' },
  ok: { s: 'M5 12.5l4.5 4.5L19 7.5' },
  non: { s: 'M12 7.5v6', d: 'M12 17h.01' },
  hausse: { s: 'M7 17 17 7M9 7h8v8' },
  baisse: { s: 'M7 7l10 10M17 9v8H9' },
  plus: { s: 'M12 5v14M5 12h14' },
  recherche: { f: 'M10.8 18.1a7.3 7.3 0 1 0 0-14.6 7.3 7.3 0 0 0 0 14.6z', s: 'M10.8 18.1a7.3 7.3 0 1 0 0-14.6 7.3 7.3 0 0 0 0 14.6zM16.2 16.2l4.3 4.3' },
  accueil: { f: 'M4 10.2 12 3.8l8 6.4V20H4z', s: 'M4 10.2 12 3.8l8 6.4V19a1 1 0 0 1-1 1h-4.5v-5.5h-5V20H5a1 1 0 0 1-1-1z' },
  menu: { f: 'M4 4h6.5v6.5H4z', s: 'M4 4h6.5v6.5H4zM13.5 4H20v6.5h-6.5zM4 13.5h6.5V20H4zM16.8 13.5v6.5M13.5 16.8H20' },
  chevron: { s: 'M9.5 5.5 16 12l-6.5 6.5' },
  panier: { f: 'M6.3 7.5h14.2l-1.8 7.6a1.5 1.5 0 0 1-1.5 1.1H8.4z', s: 'M2.5 4h2.6l3.3 12.2h9a1.5 1.5 0 0 0 1.4-1.1l1.8-7.6H6.3', d: 'M9.5 20.2h.01M17 20.2h.01' },
  crayon: { f: 'M4 20v-3.6L15.2 5.2l3.6 3.6L7.6 20z', s: 'M4 20v-3.6L15.2 5.2l3.6 3.6L7.6 20zM12.8 7.6l3.6 3.6M13 20h7' },
  whatsapp: { f: 'M12 3.5a8.5 8.5 0 0 0-7.3 12.8L3.5 20.5l4.3-1.2A8.5 8.5 0 1 0 12 3.5z', s: 'M12 3.5a8.5 8.5 0 0 0-7.3 12.8L3.5 20.5l4.3-1.2A8.5 8.5 0 1 0 12 3.5zM9 9c0 3 3 6 6 6l1-1.5-2-1-1 .8c-1-.4-1.9-1.3-2.3-2.3l.8-1-1-2z' },
  camion: { f: 'M2.5 6h11v9.5h-11z', s: 'M2.5 6h11v9.5h-11zM13.5 9h4l3 3.5v3h-7M7 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6zM17 19a1.8 1.8 0 1 0 0-3.6 1.8 1.8 0 0 0 0 3.6z' },
  sacs: { f: 'M5 8h14l-1 12.5H6z', s: 'M5 8h14l-1 12.5H6zM9 10.5V6.5a3 3 0 0 1 6 0v4' },
  tel: { f: 'M9 2.5h9v19H9z', s: 'M10 2.5h7a1 1 0 0 1 1 1v17a1 1 0 0 1-1 1h-7a1 1 0 0 1-1-1v-17a1 1 0 0 1 1-1zM2.5 12h8.5M8.5 9.5 11 12l-2.5 2.5', d: 'M13.5 18.5h.01' },
  cloche: { f: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15z', s: 'M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 1.5h-15zM10 20.5a2.2 2.2 0 0 0 4 0' }
};
const icoDemo = () => typeof document !== 'undefined' && document.documentElement.dataset.ico;
export function Icone({ n, t = 22, className, style }) {
  if (n === 'arrivage' && icoDemo()) n = icoDemo();
  const i = P[n] || P.plus;
  return (
    <svg width={t} height={t} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className={className} style={style}>
      {i.f && <path d={i.f} fill="currentColor" stroke="none" opacity=".2" />}
      <path d={i.s} />
      {i.d && <path d={i.d} strokeWidth="2.6" />}
    </svg>
  );
}

// Icônes en relief (Fluent Emoji 3D de Microsoft, licence MIT, voir public/i3d/LICENSE-fluentui-emoji.txt)
const I3D = new Set(['vente', 'panier', 'reception', 'stock', 'arrivage', 'clients', 'rapport', 'cloche', 'accueil', 'articles', 'parametres', 'argent', 'hausse']);
export function Icone3D({ n, t = 30, className }) {
  const k = n === 'panier' ? 'vente' : n;
  if (k === 'arrivage' && icoDemo()) return <img src={`/i3d/arrivage-${icoDemo()}-petit.webp`} width={t} height={t} alt="" aria-hidden="true" className={'i3d' + (className ? ' ' + className : '')} />;
  if (!I3D.has(k)) return <Icone n={n} t={Math.round(t * .75)} className={className} />;
  return <img src={`/i3d/${k}.webp`} width={t} height={t} alt="" aria-hidden="true" className={'i3d' + (className ? ' ' + className : '')} loading="lazy" decoding="async" />;
}
