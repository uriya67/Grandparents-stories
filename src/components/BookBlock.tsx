import type { StorySession } from '../types';

/** Conversations with something the grandparent said. These are what the book is made of. */
export function toldSessions(sessions: StorySession[]): StorySession[] {
  return sessions
    .filter((s) => s.transcript.some((t) => t.speakerRole === 'grandparent' && t.text.trim()))
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt));
}

const WIDTH = 320;
const SPINE = 14;
const BOARD = 9;
const LEFT = 10;
const MAX_BLOCK = 150;

interface BookBlockProps {
  sessions: StorySession[];
  /** This conversation slides in when the drawing appears. */
  newestId?: string;
  className?: string;
}

/**
 * The family's book lying on a table, seen from its short edge. Every conversation is one folded
 * section, as thick as the talk was long, sewn at the spine. A Hebrew book has its spine on the right.
 */
export function BookBlock({ sessions, newestId, className }: BookBlockProps) {
  const told = toldSessions(sessions);
  const natural = told.map((s) => Math.min(26, Math.max(9, (s.durationSeconds / 60) * 0.9)));
  const total = natural.reduce((a, b) => a + b, 0);
  const scale = total > MAX_BLOCK ? MAX_BLOCK / total : 1;
  const block = 27 + total * scale;
  const height = block + BOARD * 2;
  const foldX = WIDTH - SPINE - 3;

  let y = height - BOARD - 13;
  const sections = told.map((s, i) => {
    const h = natural[i] * scale;
    y -= h;
    return { id: s.id, y, h };
  });

  return (
    <svg
      viewBox={`0 0 ${WIDTH} ${height + 20}`}
      className={className}
      aria-hidden="true"
      focusable="false"
    >
      <clipPath id="between-boards">
        <rect x="0" y={BOARD} width={WIDTH - SPINE} height={block} />
      </clipPath>
      <rect x={LEFT} y={BOARD} width={WIDTH - SPINE - LEFT} height={block}
        fill="var(--leaf)" stroke="var(--leaf-line)" />
      {[5, 9, block - 5, block - 9].map(y => (
        <path key={y} d={`M${LEFT} ${BOARD + y}h290`} stroke="var(--leaf-line)" strokeWidth=".8" />
      ))}
      <g clipPath="url(#between-boards)">
        {sections.map(({ id, y: top, h }) => {
          const r = Math.max(.7, h / 2);
          const leaves = Math.max(1, Math.floor(h / 5));
          return (
            <g key={id} className={id === newestId ? 'sew-in' : undefined}>
              <path
                d={`M${LEFT} ${top + 0.6} H${foldX - r} a${r - 0.6} ${r - 0.6} 0 0 1 0 ${h - 1.2} H${LEFT} Z`}
                fill="var(--leaf)"
              />
              {Array.from({ length: leaves }, (_, i) => {
                const lineY = top + (h * (i + 1)) / (leaves + 1);
                return (
                  <line
                    key={i}
                    x1={LEFT}
                    x2={foldX - r * 0.7}
                    y1={lineY}
                    y2={lineY}
                    stroke="var(--leaf-line)"
                    strokeWidth="0.8"
                  />
                );
              })}
              <circle cx={foldX - 2.5} cy={top + r} r="2.4" fill="var(--thread-press)" />
            </g>
          );
        })}
      </g>
      {/* Boards and spine in one piece of cloth */}
      <path
        d={`M4 0 H${WIDTH - 10} Q${WIDTH} 0 ${WIDTH} 10 V${height - 10} Q${WIDTH} ${height} ${WIDTH - 10} ${height} H4 Q0 ${height} 0 ${height - 4} V${height - BOARD} H${WIDTH - SPINE} V${BOARD} H0 V4 Q0 0 4 0 Z`}
        fill="var(--cloth)"
      />
      <path d={`M52 ${height - BOARD - 13}v40l12 -9 12 9v-40Z`} fill="var(--sun)" />
    </svg>
  );
}
