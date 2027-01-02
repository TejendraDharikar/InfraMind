import type { CSSProperties, ReactNode } from "react";
import Tilt from "../components/Tilt";
import css from "./scene.module.css";

interface BlockProps {
  /** Corner on the 20 x 20 floor, and height above it. */
  at: [x: number, y: number, z?: number];
  size: [width: number, depth: number, height: number];
  colour: string;
  className?: string;
  /** Drawn on the side facing the lower left. */
  children?: ReactNode;
}

function Block({ at: [x, y, z = 0.6], size: [w, d, h], colour, className = "", children }: BlockProps) {
  return (
    <div
      className={`${css.block} ${colour} ${className}`}
      style={{ "--x": x, "--y": y, "--z": z, "--w": w, "--d": d, "--h": h } as CSSProperties}
    >
      <div className={css.side} />
      <div className={css.front}>{children}</div>
      <div className={css.top} />
    </div>
  );
}

interface TrackProps {
  at: [x: number, y: number];
  length: number;
  turn?: number;
  light?: string;
  wait?: number;
}

const Track = ({ at: [x, y], length, turn = 0, light, wait = 0 }: TrackProps) => (
  <div
    className={css.track}
    style={
      {
        "--x": x,
        "--y": y,
        "--length": length,
        "--turn": `${turn}deg`,
        "--wait": `${-wait}s`,
        ...(light && { "--light": light }),
      } as CSSProperties
    }
  />
);

const drives = (
  <div className={css.drives}>
    <i className={css.drive} />
    <i className={css.drive} />
    <i className={css.drive} />
    <i className={css.drive} />
  </div>
);

/**
 * Servers sending readings to Inframind. Every few seconds one gets into
 * trouble, a message appears, and it recovers. Decoration: the text beside it
 * says the same.
 */
export default function Scene() {
  return (
    <div aria-hidden="true" className={css.frame}>
      <Tilt degrees={14}>
        <div className={css.stage}>
          <div className={css.glow} />
          <div className={css.world}>
            <Block at={[0, 0, 0]} size={[20, 20, 0.6]} colour={css.floor} />

            <Track at={[4.5, 3.2]} length={6.2} />
            <Track at={[10.3, 3.2]} length={4.4} turn={90} wait={0.9} />
            <Track at={[4.5, 9.6]} length={3} wait={0.5} />
            <Track at={[4.5, 16]} length={6.2} wait={1.2} />
            <Track at={[10.3, 16]} length={3.4} turn={-90} wait={0.2} />
            <Track at={[13, 7.4]} length={4.5} turn={-90} light="#60a5fa" wait={0.6} />
            <Track at={[13.5, 10]} length={2.4} light="#67e8f9" wait={1.4} />

            <Block at={[1.2, 1.7]} size={[3.4, 3.4, 6.5]} colour={css.slate}>
              {drives}
            </Block>
            <Block at={[1.2, 8.1]} size={[3.4, 3.4, 6.5]} colour={css.slate}>
              {drives}
              <div className={css.hot} />
            </Block>
            <Block at={[1.2, 14.5]} size={[3.4, 3.4, 6.5]} colour={css.slate}>
              {drives}
            </Block>

            <Block at={[7.2, 7]} size={[6.4, 6.2, 0.7]} colour={css.slate} />
            <Block at={[7.7, 7.5, 1.3]} size={[2.5, 2.4, 3.6]} colour={css.blue} className={css.beat} />
            <Block at={[10.7, 7.5, 1.3]} size={[2.4, 2.4, 2.4]} colour={css.cyan} className={css.beat} />
            <Block at={[7.7, 10.3, 1.3]} size={[2.5, 2.4, 2.2]} colour={css.cyan} className={css.beat} />
            <Block at={[10.7, 10.3, 1.3]} size={[2.4, 2.4, 1.4]} colour={css.blue} className={css.beat} />

            <Block at={[15.8, 8.4]} size={[3.2, 3.6, 1]} colour={css.cyan} />
            <Block at={[15.8, 8.4, 1.9]} size={[3.2, 3.6, 1]} colour={css.cyan} />
            <Block at={[15.8, 8.4, 3.2]} size={[3.2, 3.6, 1]} colour={css.cyan} />

            <Block at={[9.6, 1.5]} size={[9, 0.7, 6.6]} colour={css.slate}>
              <div className={css.screen}>
                <svg viewBox="0 0 120 84" preserveAspectRatio="none">
                  <rect x="6" y="7" width="32" height="18" rx="3" fill="#1e293b" />
                  <rect x="44" y="7" width="32" height="18" rx="3" fill="#1e293b" />
                  <rect x="82" y="7" width="32" height="18" rx="3" fill="#1e293b" />
                  <rect x="11" y="14" width="14" height="5" rx="2" fill="#4ade80" />
                  <rect x="49" y="14" width="18" height="5" rx="2" fill="#60a5fa" />
                  <rect x="87" y="14" width="10" height="5" rx="2" fill="#f87171" />
                  <path d="M6 74L24 64L38 68L54 50L70 56L86 36L100 44L114 33V78H6Z" fill="#2563eb" fillOpacity=".3" />
                  <path
                    className={css.line}
                    pathLength={1}
                    d="M6 74L24 64L38 68L54 50L70 56L86 36L100 44L114 33"
                    fill="none"
                    stroke="#22d3ee"
                    strokeWidth="2.5"
                  />
                </svg>
              </div>
            </Block>
          </div>

          <div className={`${css.message} ${css.alert}`}>
            <span>
              <b>web-02: CPU at 94%</b>
              <small>Message sent to Slack</small>
            </span>
          </div>
          <div className={`${css.message} ${css.recovered}`}>
            <span>
              <b>web-02 is back to normal</b>
              <small>It lasted 6 minutes</small>
            </span>
          </div>
        </div>
      </Tilt>
    </div>
  );
}
