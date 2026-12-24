type Tree = [x: number, y: number, height: number];

const TREES: Tree[] = [
  [24, 528, 236],
  [64, 552, 250],
  [138, 520, 220],
  [186, 512, 200],
  [262, 516, 230],
  [338, 510, 236],
  [376, 512, 214],
  [462, 500, 200],
  [566, 492, 196],
  [610, 540, 220],
  [664, 500, 180],
  [700, 498, 200],
  [742, 486, 210],
  [806, 545, 180],
  [866, 494, 170],
  [906, 480, 176],
  [948, 498, 200],
  [1018, 494, 190],
  [1062, 500, 170],
  [1172, 498, 214],
  [1252, 520, 206],
  [1296, 512, 190],
  [1344, 520, 260],
  [1430, 512, 200],
  [1536, 520, 268],
  [1582, 540, 230],
];

/** Świerk z trzech pięter; prawa połowa w cieniu, na każdym piętrze śnieg. */
function Spruce({ tree: [x, y, height] }: { tree: Tree }) {
  const tiers = [
    { top: 0.4, bottom: 0.94, half: 0.18 },
    { top: 0.2, bottom: 0.68, half: 0.145 },
    { top: 0, bottom: 0.42, half: 0.105 },
  ];

  return (
    <g transform={`translate(${x} ${y - height}) scale(${height})`}>
      <path className="ui-backdrop-trunk" d="M-.03.9h.06V1h-.06z" />
      {tiers.map(({ top, bottom, half }) => {
        const snowLine = top + (bottom - top) * 0.55;
        const snowHalf = half * 0.55;
        return (
          <g key={top}>
            <path className="ui-backdrop-spruce" d={`M0 ${top}L${half} ${bottom}H${-half}z`} />
            <path className="ui-backdrop-spruce-shade" d={`M0 ${top}L${half} ${bottom}H0z`} />
            <path
              className="ui-backdrop-snow"
              d={`M0 ${top}L${snowHalf} ${snowLine}L${snowHalf * 0.45} ${snowLine - 0.05}L0 ${snowLine + 0.03}L${-snowHalf * 0.5} ${snowLine - 0.04}L${-snowHalf} ${snowLine}z`}
            />
          </g>
        );
      })}
    </g>
  );
}

type CabinShape = {
  /** Środek szczytowej ściany na poziomie ziemi. */
  x: number;
  y: number;
  /** Szerokość tej ściany. */
  size: number;
  trim: 'blue' | 'red' | 'green';
  /** Jak daleko w lewo widać połać dachu; bez tego chata stoi wprost. */
  roof?: number;
};

const FAR_CABINS: CabinShape[] = [
  { x: 440, y: 580, size: 122, trim: 'green', roof: 118 },
  { x: 1154, y: 566, size: 114, trim: 'red', roof: 134 },
  { x: 1552, y: 584, size: 130, trim: 'blue', roof: 70 },
];
const NEAR_CABINS: CabinShape[] = [
  { x: 226, y: 676, size: 236, trim: 'blue' },
  { x: 1378, y: 652, size: 224, trim: 'red' },
];

const WINDOWS = [
  { x: -0.25, y: -0.35, scale: 0.85 },
  { x: 0.25, y: -0.35, scale: 0.85 },
  { x: 0, y: -0.82, scale: 0.6 },
];

/** Chata szczytem do widza, w jednostkach szerokości ściany. */
function Cabin({ cabin: { x, y, size, trim, roof = 0 } }: { cabin: CabinShape }) {
  const back = roof / size;
  return (
    <g transform={`translate(${x} ${y}) scale(${size} ${size * 0.9})`} data-trim={trim}>
      <g className="ui-backdrop-smoke" transform={`translate(${-0.2 - back * 0.55} -1.15)`}>
        {SMOKE.map(([cx, cy, r]) => (
          <circle key={cy} cx={cx} cy={cy} r={r} />
        ))}
      </g>
      <path className="ui-backdrop-brick" d={`M${-0.28 - back * 0.55} -.8v-.33h.17v.33z`} />
      {back > 0 && (
        <>
          <path className="ui-backdrop-log-shade" d={`M-.5 0V-.55H${-0.5 - back * 0.8}V-.08z`} />
          <path
            className="ui-backdrop-snow"
            d={`M0 -1.12-.62 -.5H${-0.62 - back * 0.85}L${-back} -1.12z`}
          />
        </>
      )}
      <path className="ui-backdrop-log" d="M-.5 0V-.58H.5V0z" />
      <path
        className="ui-backdrop-log-shade"
        d="M-.5-.1h1v.03h-1zM-.5-.2h1v.03h-1zM-.5-.3h1v.03h-1zM-.5-.4h1v.03h-1z"
      />
      <path className="ui-backdrop-log-shade" d="M-.5-.58 0-1.04.5-.58z" />
      <path className="ui-backdrop-trim" d="M-.52-.6H.52v.05H-.52z" />
      {WINDOWS.map((window) => (
        <g key={window.x} transform={`translate(${window.x} ${window.y}) scale(${window.scale})`}>
          <path className="ui-backdrop-trim" d="M-.19-.1h.38v.2h-.38zM-.15-.12 0-.2l.15.08z" />
          <path className="ui-backdrop-snow" d="M-.11-.12h.22v.25h-.22z" />
          <path className="ui-backdrop-glow" d="M-.08-.09h.16v.18h-.16z" />
          <path
            className="ui-backdrop-snow"
            d="M-.008-.09h.016v.18h-.016zM-.08-.04h.16v.015h-.16z"
          />
        </g>
      ))}
      <path className="ui-backdrop-trim" d="M0-1.13.64-.5.6-.45 0-1.04-.6-.45-.64-.5z" />
      <path className="ui-backdrop-snow" d="M0-1.2.68-.55.64-.49 0-1.12-.64-.49-.68-.55z" />
      <path className="ui-backdrop-snow" d="M-.62.05C-.5-.08-.3-.06-.1-.05S.4-.08.62.05z" />
    </g>
  );
}

/** Kłęby dymu od wylotu komina w górę: środek i promień. */
const SMOKE = [
  [0, -0.03, 0.035],
  [-0.02, -0.11, 0.06],
  [-0.01, -0.22, 0.08],
  [0.03, -0.35, 0.1],
  [0.08, -0.49, 0.11],
  [0.15, -0.61, 0.11],
  [0.27, -0.72, 0.075],
  [0.36, -0.79, 0.04],
] as const;

const PICKETS = Array.from({ length: 13 }, (_, i) => i * 21);

/** Płot ze śniegiem na sztachetach, od punktu (x, y) w prawo. */
function Fence({ x, y }: { x: number; y: number }) {
  return (
    <g transform={`translate(${x} ${y})`}>
      <path className="ui-backdrop-trunk" d="M0-46H266v6H0zM0-22H266v6H0z" />
      {PICKETS.map((offset) => (
        <g key={offset} transform={`translate(${offset} 0)`}>
          <path className="ui-backdrop-log-shade" d="M0 0v-58l6-8 6 8V0z" />
          <path className="ui-backdrop-snow" d="M-2-58 6-72l8 14z" />
        </g>
      ))}
    </g>
  );
}

/**
 * Osada na skraju puszczy wypełniająca rodzica (`position: relative`), dla ekranów bez sceny 3D.
 * Kadr jest ten sam co w game/settlement, bo scena na żywo zastępuje ten obraz.
 */
export function WinterBackdrop() {
  return (
    <div className="ui-backdrop">
      <svg aria-hidden="true" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
        <path
          className="ui-backdrop-ridge"
          d="M0 228 80 248 138 177 425 242 530 290 620 206 735 278 875 228 965 290 1170 268 1400 300 1600 200V900H0z"
        />
        <path
          className="ui-backdrop-ridge-lit"
          d="M138 177 262 206 200 330 330 420H0zM620 206 735 278 640 330zM875 228 965 290 900 350zM1600 200V400L1470 330z"
        />
        <path
          className="ui-backdrop-hill-far"
          d="M0 440C300 380 520 440 800 410S1300 390 1600 430V900H0z"
        />
        {TREES.map((tree) => (
          <Spruce key={tree[0]} tree={tree} />
        ))}
        <path
          className="ui-backdrop-hill-mid"
          d="M0 560C200 530 420 550 640 536S1200 530 1600 556V900H0z"
        />
        {FAR_CABINS.map((cabin) => (
          <Cabin key={cabin.x} cabin={cabin} />
        ))}
        {NEAR_CABINS.map((cabin) => (
          <Cabin key={cabin.x} cabin={cabin} />
        ))}
        <Fence x={0} y={748} />
        <Fence x={1276} y={722} />
        <path
          className="ui-backdrop-foreground"
          d="M0 752C240 736 520 790 820 770S1340 712 1600 726V900H0z"
        />
      </svg>
      <span className="ui-backdrop-flakes" />
      <span className="ui-backdrop-flakes" />
    </div>
  );
}
