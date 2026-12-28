'use client';
import { useEffect, useState } from 'react';
// Vrai sur un écran d'ordinateur (1024 px de large ou plus) : menu à gauche, tableaux larges
export const BUREAU = '(min-width: 1024px)';
export function useBureau() {
  const [b, setB] = useState(false);
  useEffect(() => {
    const m = window.matchMedia(BUREAU); const f = () => setB(m.matches); f();
    m.addEventListener ? m.addEventListener('change', f) : m.addListener(f);
    return () => (m.removeEventListener ? m.removeEventListener('change', f) : m.removeListener(f));
  }, []);
  return b;
}
