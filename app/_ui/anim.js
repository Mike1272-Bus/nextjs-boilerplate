'use client';
import { useEffect, useRef, useState } from 'react';
import { m, AnimatePresence, LazyMotion, domMax, MotionConfig, animate, useReducedMotion, useDragControls } from 'motion/react';
import { Icone } from './icones';

const RESSORT = { type: 'spring', stiffness: 420, damping: 36, mass: .9 };

// Fournisseur : charge seulement les animations utiles (plus léger) et suit le réglage « réduire les animations » du téléphone
export function Animations({ children }) {
  return <LazyMotion features={domMax} strict><MotionConfig reducedMotion="user">{children}</MotionConfig></LazyMotion>;
}

// Changement d'écran : glisse légèrement, sans ralentir
export function Ecran({ id, sens = 1, children }) {
  return (
    <AnimatePresence mode="popLayout" initial={false} custom={sens}>
      <m.div key={id} custom={sens}
        variants={{ in: s => ({ opacity: 0, x: 28 * s }), on: { opacity: 1, x: 0 }, out: s => ({ opacity: 0, x: -20 * s }) }}
        initial="in" animate="on" exit="out" transition={{ duration: .22, ease: [.2, .7, .2, 1] }}>
        {children}
      </m.div>
    </AnimatePresence>
  );
}

// Fenêtre qui monte du bas ; on la ferme en touchant le fond ou en la tirant vers le bas
// Le glissement vers le bas pour fermer part seulement de la poignée du haut :
// sinon, sur téléphone, la feuille ne défile plus et le bas (bouton « Enregistrer ») reste caché.
export function Feuille({ onClose, children }) {
  const poignee = useDragControls();
  return (
    <AnimatePresence>
      {children && (
        <m.div key="fond" className="modal" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: .2 }}>
          <m.div className="sheet" role="dialog" aria-modal="true" onClick={e => e.stopPropagation()}
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={RESSORT}
            drag="y" dragListener={false} dragControls={poignee} dragConstraints={{ top: 0, bottom: 0 }} dragElastic={{ top: 0, bottom: .6 }}
            onDragEnd={(_, i) => { if (i.offset.y > 110 || i.velocity.y > 600) onClose(); }}>
            <div className="poignee" onPointerDown={e => poignee.start(e)} aria-hidden="true" />
            {children}
          </m.div>
        </m.div>
      )}
    </AnimatePresence>
  );
}

// Notification en bas de l'écran
export function Notification({ toast }) {
  return (
    <AnimatePresence>
      {toast && (
        <m.div key={toast.id} className={'toast' + (toast.err ? ' err' : '')} role="status"
          style={{ x: '-50%' }} initial={{ opacity: 0, y: 24, scale: .96 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: 16 }} transition={RESSORT}>
          <span className="pt"><Icone n={toast.err ? 'non' : 'ok'} t={16} /></span><span>{String(toast.msg).replace(/^✅\s*/, '')}</span>
        </m.div>
      )}
    </AnimatePresence>
  );
}

// Chiffre qui monte jusqu'à sa valeur (une seule fois, à l'ouverture)
export function Compteur({ valeur, format }) {
  const ref = useRef(null); const reduit = useReducedMotion(); const deja = useRef(false);
  const [txt] = useState(() => format(0));
  useEffect(() => {
    if (!ref.current) return;
    if (reduit || deja.current) { ref.current.textContent = format(valeur); return; }
    deja.current = true;
    const c = animate(0, valeur, { duration: .9, ease: [.16, 1, .3, 1], onUpdate: v => { if (ref.current) ref.current.textContent = format(v); } });
    return () => c.stop();
  }, [valeur, reduit, format]);
  return <span ref={ref}>{txt}</span>;
}

// Barres des 7 jours en blocs empilés ; la bulle noire donne le montant du jour
export function Barres({ serie, aujourdhui, format }) {
  const max = Math.max(1, ...serie.map(x => x.total));
  const J = ['di', 'lu', 'ma', 'me', 'je', 've', 'sa'];
  const N = 8;
  return (
    <div className="barres" aria-label="Ventes des 7 derniers jours">
      {serie.map((x, i) => {
        const auj = x.date === aujourdhui, n = x.total > 0 ? Math.max(1, Math.round(x.total / max * N)) : 0;
        return (
          <div key={x.date} className={'col' + (auj ? ' auj' : '')}>
            {auj && format && <span className="bulle">{format(x.total)}</span>}
            <div className="pile">
              {n === 0 ? <span className="bloc vide" /> : [...Array(n)].map((_, k) =>
                <m.span key={k} className="bloc" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .1 + i * .05 + k * .03, duration: .3 }} />)}
            </div>
            <small>{auj ? 'auj.' : J[new Date(x.date + 'T12:00:00Z').getUTCDay()]}</small>
          </div>);
      })}
    </div>
  );
}

// Courbe de la semaine : aire lissée, grille légère, le jour d'aujourd'hui repéré par une bulle
export function AireSemaine({ serie, aujourdhui, format }) {
  const W = 320, H = 150, P = 10, max = Math.max(1, ...serie.map(x => x.total));
  const J = ['di', 'lu', 'ma', 'me', 'je', 've', 'sa'];
  const pts = serie.map((x, i) => [P + i * (W - 2 * P) / (serie.length - 1), H - 22 - (x.total / max) * (H - 56)]);
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [x0, y0] = pts[Math.max(0, i - 1)], [x1, y1] = pts[i], [x2, y2] = pts[i + 1], [x3, y3] = pts[Math.min(pts.length - 1, i + 2)];
    const bas = H - 22, c1 = Math.min(bas, y1 + (y2 - y0) / 6), c2 = Math.min(bas, y2 - (y3 - y1) / 6);
    d += ` C${(x1 + (x2 - x0) / 6).toFixed(1)} ${c1.toFixed(1)} ${(x2 - (x3 - x1) / 6).toFixed(1)} ${c2.toFixed(1)} ${x2.toFixed(1)} ${y2.toFixed(1)}`;
  }
  const ia = serie.findIndex(x => x.date === aujourdhui), [ax, ay] = pts[ia >= 0 ? ia : pts.length - 1];
  const bulle = format ? format(serie[ia >= 0 ? ia : serie.length - 1].total) : '';
  const bw = Math.max(64, bulle.length * 6.6 + 18), bx = Math.min(W - bw - 2, Math.max(2, ax - bw / 2));
  return (
    <svg className="aire" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Ventes des 7 derniers jours">
      <defs><linearGradient id="ga" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--bleu)" stopOpacity=".32" /><stop offset="1" stopColor="var(--bleu)" stopOpacity="0" /></linearGradient></defs>
      {[0, 1, 2, 3].map(k => <line key={k} x1="0" x2={W} y1={34 + k * (H - 56) / 3} y2={34 + k * (H - 56) / 3} className="grille" />)}
      <m.path d={`${d} L${pts[pts.length - 1][0]} ${H - 22} L${pts[0][0]} ${H - 22} Z`} fill="url(#ga)" initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: .6 }} />
      <m.path d={d} className="ligne" initial={{ pathLength: 0 }} animate={{ pathLength: 1 }} transition={{ duration: .9, ease: [.16, 1, .3, 1] }} />
      <line x1={ax} x2={ax} y1={28} y2={H - 22} className="guide" />
      {pts.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === ia ? 6 : 3.2} className={i === ia ? 'pt-auj' : 'pt'} />)}
      <g transform={`translate(${bx},2)`}><rect width={bw} height="22" rx="11" className="bulle" /><text x={bw / 2} y="15" textAnchor="middle" className="bulle-t">{bulle}</text></g>
      {serie.map((x, i) => <text key={x.date} x={pts[i][0]} y={H - 4} textAnchor="middle" className={'jour' + (i === ia ? ' auj' : '')}>{i === ia ? 'auj.' : J[new Date(x.date + 'T12:00:00Z').getUTCDay()]}</text>)}
    </svg>
  );
}

export { m, AnimatePresence };
