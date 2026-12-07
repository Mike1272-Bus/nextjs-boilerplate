// Illustrations My automation, dessinées pour l'app : trait noir à main levée, aplats bleus.
// Classes : .lt (trait), .lt-f (blanc + trait), .lt-b (bleu + trait), .lt-n (noir), .lt-c (bleu clair), .lt-bb (bleu), .lt-w (blanc)
const S = { 'aria-hidden': true, focusable: 'false' };

// Écran de connexion : la vendeuse au comptoir, téléphone en main
export function Boutique({ className }) {
  return (
    <svg viewBox="0 0 260 176" className={className} {...S}>
      <circle className="lt-c" cx="150" cy="78" r="66" />
      {/* étagère */}
      <rect className="lt-f" x="18" y="26" width="86" height="88" rx="6" />
      <path className="lt" d="M18 55h86M18 84h86" />
      <path className="lt-f" d="M28 55V43l3-4v-5h4v5l3 4v12zM46 55V40h10v15zM64 55V45l4-5 4 5v10zM82 55V42h12v13z" />
      <path className="lt-b" d="M28 84V72h10v12zM44 84V69l3-4v-4h4v4l3 4v15zM62 84V73h14v11zM82 84V70l3-3h6l3 3v14z" />
      <path className="lt" d="M30 108h18M58 108h12" />
      {/* vendeuse */}
      <path className="lt-f" d="M120 124c0-26 13-42 31-42s31 16 31 42" />
      <circle className="lt-n" cx="136" cy="103" r="2.6" /><circle className="lt-n" cx="152" cy="112" r="2.6" /><circle className="lt-n" cx="166" cy="99" r="2.6" /><circle className="lt-n" cx="140" cy="118" r="2.6" /><circle className="lt-n" cx="171" cy="116" r="2.6" />
      <path className="lt" d="M131 96c4 6 10 9 18 9M151 84v-6" />
      <circle className="lt-f" cx="151" cy="60" r="17" />
      <path className="lt-n" d="M133 55c0-22 36-24 37 0-8-8-29-8-37 0z" />
      <circle className="lt-n" cx="169" cy="39" r="6.5" />
      <path className="lt" d="M145 61.5h.01M157 61.5h.01M146 68c3 2.5 7 2.5 10 0" />
      <circle className="lt-f" cx="134" cy="66" r="2.4" />
      {/* bras et téléphone */}
      <path className="lt-f" d="M175 96c8-6 15-14 20-23l8 5c-5 11-13 20-23 27z" />
      <g transform="rotate(14 214 58)">
        <rect className="lt-f" x="197" y="26" width="34" height="60" rx="8" />
        <rect className="lt-n" x="201" y="33" width="26" height="44" rx="4" />
        <circle className="lt-bb" cx="214" cy="47" r="7" />
        <path d="M210.5 47l2.5 2.5 4.5-5" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        <path d="M206 62h16M209 68h10" fill="none" stroke="#fff" strokeWidth="2" strokeLinecap="round" opacity=".7" />
      </g>
      <circle className="lt-f" cx="199" cy="75" r="7" />
      {/* comptoir */}
      <rect className="lt-f" x="8" y="122" width="244" height="44" rx="8" />
      <path className="lt" d="M8 136h244M70 136v30M190 136v30" />
      <rect className="lt-f" x="34" y="100" width="34" height="22" rx="3" />
      <path className="lt" d="M34 108h34M51 100v8" />
      <path className="lt-b" d="M206 122l4-18h22l4 18z" />
      <path className="lt" d="M214 104c0-7 14-7 14 0" />
      {/* pièce et éclat */}
      <circle className="lt-f" cx="238" cy="20" r="11" />
      <circle className="lt" cx="238" cy="20" r="5.5" />
      <path className="lt" d="M118 14v10M113 19h10M28 140h.01" />
    </svg>
  );
}

// Nouvelle vente : le ticket qui sort
export function Caisse({ className }) {
  return (
    <svg viewBox="0 0 130 104" className={className} {...S}>
      <circle className="lt-c" cx="74" cy="56" r="44" />
      <path className="lt-f" d="M46 8h40v46l-5-3-5 3-5-3-5 3-5-3-5 3-5-3-5 3z" />
      <path className="lt" d="M54 20h24M54 29h16M54 38h20" />
      <rect className="lt-f" x="22" y="50" width="88" height="44" rx="10" />
      <rect className="lt-n" x="32" y="60" width="30" height="12" rx="3" />
      <path className="lt" d="M74 62h4M84 62h4M94 62h4M74 72h4M84 72h4M94 72h4M32 84h66" />
      <circle className="lt-b" cx="112" cy="22" r="9" />
      <path d="M108 22l3 3 5-6" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

// Vide : cartons empilés
export function Cartons({ className }) {
  return (
    <svg viewBox="0 0 200 130" className={className} {...S}>
      <ellipse className="lt-c" cx="100" cy="118" rx="80" ry="8" />
      <path className="lt-f" d="M40 62h56v54H40z" />
      <path className="lt" d="M40 62l8-14h56l-8 14M96 62v54M104 48v52l-8 16" />
      <path className="lt-b" d="M62 62h12v16l-6-4-6 4z" />
      <path className="lt-f" d="M108 74h52v42h-52z" />
      <path className="lt" d="M108 74l6-12h52l-6 12M166 62v42l-6 12" />
      <path className="lt" d="M120 98h16M120 105h10" />
      <path className="lt-f" d="M66 22h38v26H66z" />
      <path className="lt-b" d="M80 22h10v12l-5-3-5 3z" />
      <path className="lt" d="M150 30l4-8 4 8 8 4-8 4-4 8-4-8-8-4z" />
      <path className="lt" d="M30 40h.01M176 54h.01" />
    </svg>
  );
}

// Nouvel arrivage : le porte-voix et les messages qui partent
export function Annonce({ className }) {
  return (
    <svg viewBox="0 0 200 130" className={className} {...S}>
      <circle className="lt-c" cx="96" cy="70" r="54" />
      <path className="lt-f" d="M38 56h18l44-26v76L56 80H38z" />
      <path className="lt-b" d="M38 56h18v24H38z" />
      <path className="lt" d="M56 56v24" />
      <path className="lt-f" d="M50 80l8 28h14l-6-26" />
      <path className="lt" d="M112 52c8 8 8 24 0 32M124 42c14 14 14 38 0 52" />
      <rect className="lt-n" x="140" y="18" width="50" height="28" rx="10" />
      <path d="M150 28h30M150 36h18" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
      <path className="lt-n" d="M150 44l-6 10 14-8z" />
      <rect className="lt-b" x="148" y="86" width="42" height="24" rx="9" />
      <path d="M158 95h22M158 102h12" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

// Vide : la clientèle
export function Personnes({ className }) {
  return (
    <svg viewBox="0 0 200 130" className={className} {...S}>
      <ellipse className="lt-c" cx="100" cy="118" rx="78" ry="8" />
      <path className="lt-b" d="M44 118c0-24 12-38 28-38s28 14 28 38z" />
      <circle className="lt-f" cx="72" cy="58" r="16" />
      <path className="lt-n" d="M56 54c2-16 30-18 32 0-8-6-24-6-32 0z" />
      <path className="lt-f" d="M100 118c0-24 12-38 28-38s28 14 28 38z" />
      <circle className="lt-n" cx="116" cy="100" r="2.4" /><circle className="lt-n" cx="134" cy="94" r="2.4" /><circle className="lt-n" cx="140" cy="108" r="2.4" />
      <circle className="lt-f" cx="128" cy="58" r="16" />
      <path className="lt-n" d="M112 56c-2-20 34-22 32-2-6-10-26-8-32 2z" />
      <circle className="lt-n" cx="144" cy="38" r="6" />
      <path className="lt" d="M66 60h.01M78 60h.01M122 60h.01M134 60h.01M67 66c3 2 7 2 10 0M123 66c3 2 7 2 10 0" />
      <rect className="lt-n" x="150" y="14" width="34" height="22" rx="8" />
      <path d="M158 25h18" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  );
}

// Abonnement en pause : rideau baissé
export function Pause({ className }) {
  return (
    <svg viewBox="0 0 200 130" className={className} {...S}>
      <ellipse className="lt-c" cx="100" cy="120" rx="80" ry="7" />
      <path className="lt-n" d="M34 28h132l8 20H26z" />
      <rect className="lt-f" x="38" y="48" width="124" height="70" rx="4" />
      <path className="lt" d="M46 60h108M46 72h108M46 84h108M46 96h108M46 108h108" />
      <rect className="lt-b" x="78" y="66" width="44" height="30" rx="6" />
      <path d="M94 75v12M106 75v12" stroke="#fff" strokeWidth="3" strokeLinecap="round" />
      <path className="lt" d="M172 16a10 10 0 1 0 10 14 8 8 0 0 1-10-14z" />
    </svg>
  );
}
