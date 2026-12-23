type Tree = [x: number, y: number, height: number];

const FAR_TREES: Tree[] = [
  [60, 640, 90],
  [120, 628, 120],
  [178, 622, 84],
  [250, 612, 110],
  [312, 604, 76],
  [905, 590, 92],
  [962, 594, 124],
  [1020, 600, 88],
  [1092, 606, 130],
  [1150, 614, 96],
  [1216, 616, 120],
  [1290, 626, 100],
  [1352, 636, 134],
  [1416, 640, 104],
  [1480, 652, 126],
  [1550, 660, 100],
];
const NEAR_TREES: Tree[] = [
  [30, 790, 230],
  [130, 806, 170],
  [232, 800, 120],
  [1390, 790, 150],
  [1478, 800, 240],
  [1572, 806, 190],
];

/** Świerk z trzech pięter; prawa połowa w cieniu, na każdym piętrze śnieg. */
function Spruce({ tree: [x, y, height] }: { tree: Tree }) {
  const tiers = [
    { top: 0.4, bottom: 0.94, half: 0.27 },
    { top: 0.2, bottom: 0.68, half: 0.21 },
    { top: 0, bottom: 0.42, half: 0.15 },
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

/** Zimowy pejzaż wypełniający rodzica (`position: relative`), dla ekranów bez sceny 3D. */
export function WinterBackdrop() {
  return (
    <div className="ui-backdrop">
      <svg aria-hidden="true" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
        <path
          className="ui-backdrop-ridge"
          d="M0 560 180 470 330 540 520 420 700 530 860 450 1040 540 1230 430 1420 530 1600 460V900H0z"
        />
        <path
          className="ui-backdrop-ridge-lit"
          d="M180 470 330 540 230 560zM520 420 700 530 560 560zM860 450 1040 540 900 560zM1230 430 1420 530 1280 560z"
        />
        <path
          className="ui-backdrop-hill-far"
          d="M0 640C300 560 520 640 800 600S1300 590 1600 670V900H0z"
        />
        {FAR_TREES.map((tree) => (
          <Spruce key={tree[0]} tree={tree} />
        ))}
        <path
          className="ui-backdrop-hill-mid"
          d="M0 720C260 660 520 740 860 700S1360 690 1600 740V900H0z"
        />
        {NEAR_TREES.map((tree) => (
          <Spruce key={tree[0]} tree={tree} />
        ))}
        <path
          className="ui-backdrop-snow"
          d="M0 800C240 760 520 830 820 800S1340 770 1600 810V900H0z"
        />
      </svg>
      <span className="ui-backdrop-flakes" />
      <span className="ui-backdrop-flakes" />
    </div>
  );
}
