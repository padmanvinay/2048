"use client";

import { useEffect, useMemo, useRef, useState } from "react";
// eslint-disable-next-line no-unused-vars
import { motion, AnimatePresence } from "framer-motion";

const GRID_SIZE = 4;
const BOARD_SIZE = 360; // px (square)
const GAP = 12; // px between cells
const PADDING = 12; // board inner padding
const TILE_SIZE = Math.floor(
  (BOARD_SIZE - PADDING * 2 - GAP * (GRID_SIZE - 1)) / GRID_SIZE
);

// Utility to deep clone grid
const clone = (g) =>
  g.map((row) => row.map((cell) => (cell ? { ...cell } : null)));

const newTile = (row, col) => ({
  id: crypto.randomUUID(),
  value: Math.random() < 0.9 ? 2 : 4,
  row,
  col,
  isNew: true,
});

function emptyCells(grid) {
  const out = [];
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (!grid[r][c]) out.push([r, c]);
    }
  }
  return out;
}

function addRandomTile(grid) {
  const cells = emptyCells(grid);
  if (cells.length === 0) return grid;
  const [r, c] = cells[Math.floor(Math.random() * cells.length)];
  const g = clone(grid);
  g[r][c] = newTile(r, c);
  return g;
}

function freshGrid() {
  let g = Array.from({ length: GRID_SIZE }, () => Array(GRID_SIZE).fill(null));
  g = addRandomTile(g);
  g = addRandomTile(g);
  return g;
}

// Rotate grid 0/90/180/270 to reuse left-merge logic
function rotateGrid(grid, times) {
  let g = clone(grid);
  for (let t = 0; t < times; t++) {
    const n = GRID_SIZE;
    const next = Array.from({ length: n }, () => Array(n).fill(null));
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        next[c][n - 1 - r] = g[r][c]
          ? { ...g[r][c], row: c, col: n - 1 - r }
          : null;
      }
    }
    g = next;
  }
  return g;
}

function slideAndMergeRowLeft(row) {
  // Remove nulls
  const tiles = row.filter(Boolean).map((t) => ({ ...t }));
  const result = [];
  let scoreGain = 0;
  for (let i = 0; i < tiles.length; i++) {
    const cur = tiles[i];
    const next = tiles[i + 1];
    if (next && cur.value === next.value) {
      const merged = { ...cur, id: crypto.randomUUID(), value: cur.value * 2 };
      merged.merged = true;
      scoreGain += merged.value;
      result.push(merged);
      i++; // skip the next (consumed)
    } else {
      result.push(cur);
    }
  }
  // Pad to length 4 with nulls
  while (result.length < GRID_SIZE) result.push(null);
  return { row: result, scoreGain };
}

function gridsEqual(a, b) {
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const A = a[r][c];
      const B = b[r][c];
      if (!A && !B) continue;
      if (!A || !B) return false;
      if (A.value !== B.value) return false;
    }
  }
  return true;
}

function canMove(grid) {
  if (emptyCells(grid).length > 0) return true;
  // check merges
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      const v = grid[r][c]?.value;
      if (
        (r + 1 < GRID_SIZE && grid[r + 1][c]?.value === v) ||
        (c + 1 < GRID_SIZE && grid[r][c + 1]?.value === v)
      )
        return true;
    }
  }
  return false;
}

function any2048(grid) {
  for (let r = 0; r < GRID_SIZE; r++) {
    for (let c = 0; c < GRID_SIZE; c++) {
      if (grid[r][c]?.value === 2048) return true;
    }
  }
  return false;
}

const keyToDir = (key) => {
  switch (key) {
    case "ArrowLeft":
    case "a":
    case "A":
      return "left";
    case "ArrowRight":
    case "d":
    case "D":
      return "right";
    case "ArrowUp":
    case "w":
    case "W":
      return "up";
    case "ArrowDown":
    case "s":
    case "S":
      return "down";
    default:
      return null;
  }
};

export default function React2048() {
  const [grid, setGrid] = useState(freshGrid);
  const [score, setScore] = useState(0);
  const [best, setBest] = useState(() =>
    Number(localStorage.getItem("best-2048") || 0)
  );
  const [won, setWon] = useState(false);
  const [lost, setLost] = useState(false);
  const prevRef = useRef({ grid: null, score: 0 });
  const touchStart = useRef(null);
  const canUndo = !!prevRef.current.grid;

  const tiles = useMemo(() => {
    const arr = [];
    for (let r = 0; r < GRID_SIZE; r++) {
      for (let c = 0; c < GRID_SIZE; c++) {
        const t = grid[r][c];
        if (t) arr.push(t);
      }
    }
    return arr;
  }, [grid]);

  useEffect(() => {
    const onKey = (e) => {
      const dir = keyToDir(e.key);
      if (dir) {
        e.preventDefault();
        move(dir);
      }
    };
    window.addEventListener("keydown", onKey, { passive: false });
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [grid, score]);

  useEffect(() => {
    setBest((b) => {
      if (score > b) {
        localStorage.setItem("best-2048", String(score));
        return score;
      }
      return b;
    });
  }, [score]);

  function reset() {
    setGrid(freshGrid());
    setScore(0);
    setWon(false);
    setLost(false);
    prevRef.current = { grid: null, score: 0 };
  }

  function undo() {
    const prev = prevRef.current;
    if (prev.grid) {
      setGrid(prev.grid);
      setScore(prev.score);
      setWon(false);
      setLost(false);
      prevRef.current = { grid: null, score: 0 };
    }
  }

  function move(direction) {
    if (won || lost) return;
    let turns = 0;
    if (direction === "up") turns = 3;
    if (direction === "right") turns = 2;
    if (direction === "down") turns = 1;

    const rotated = rotateGrid(grid, turns);

    let scoreGainTotal = 0;
    const after = rotated.map((row, r) => {
      const { row: newRow, scoreGain } = slideAndMergeRowLeft(row);
      scoreGainTotal += scoreGain;
      // Reassign coords
      return newRow.map((cell, c) =>
        cell ? { ...cell, row: r, col: c } : null
      );
    });

    const unrotated = rotateGrid(after, (4 - turns) % 4);

    if (gridsEqual(grid, unrotated)) return; // no-op

    // Save for undo
    prevRef.current = { grid: clone(grid), score };

    let g = unrotated.map((row, r) =>
      row.map((cell, c) =>
        cell ? { ...cell, row: r, col: c, isNew: false } : null
      )
    );

    g = addRandomTile(g);

    setGrid(g);
    setScore((s) => s + scoreGainTotal);

    const didWin = any2048(g);
    if (didWin) setWon(true);
    if (!canMove(g)) setLost(true);
  }

  function onTouchStart(e) {
    const t = e.touches[0];
    touchStart.current = { x: t.clientX, y: t.clientY };
  }
  function onTouchEnd(e) {
    const s = touchStart.current;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    const absX = Math.abs(dx);
    const absY = Math.abs(dy);
    if (Math.max(absX, absY) < 24) return; // ignore tiny swipes
    if (absX > absY) {
      move(dx > 0 ? "right" : "left");
    } else {
      move(dy > 0 ? "down" : "up");
    }
    touchStart.current = null;
  }

  const wrapperRef = useRef(null);

  return (
    <div className="min-h-screen w-full flex items-center justify-center bg-neutral-950 p-6 text-neutral-200 select-none font-sans">
      <div className="w-full max-w-xl flex flex-col gap-4">
        {/* Header */}
        <div className="flex items-end justify-between">
          <div>
            <h1 className="text-4xl font-extrabold tracking-tight text-balance">
              2048
            </h1>
            <p className="text-sm text-neutral-200/70">
              Swipe or use arrow keys
            </p>
          </div>
          <div className="flex items-center gap-3">
            <ScoreCard label="Score" value={score} />
            <ScoreCard label="Best" value={best} />
          </div>
        </div>

        {/* Actions */}
        <div className="flex gap-3">
          <button
            onClick={reset}
            className="px-4 py-2 rounded-2xl bg-amber-500 text-neutral-950 font-semibold shadow transition hover:opacity-90 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50"
          >
            New Game
          </button>
          <button
            onClick={undo}
            disabled={!canUndo}
            className="px-4 py-2 rounded-2xl bg-neutral-900 ring-1 ring-neutral-200/10 transition hover:bg-neutral-900/90 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50"
          >
            Undo
          </button>
        </div>

        {/* Board */}
        <div
          ref={wrapperRef}
          role="application"
          aria-label="2048 game board"
          className="relative rounded-3xl bg-neutral-900 ring-1 ring-neutral-200/10 mx-auto"
          style={{ width: BOARD_SIZE, height: BOARD_SIZE, padding: PADDING }}
          onTouchStart={onTouchStart}
          onTouchEnd={onTouchEnd}
        >
          {/* Static grid background */}
          <div
            className="absolute inset-0"
            style={{ padding: PADDING }}
            aria-hidden="true"
          >
            <div
              className="h-full w-full grid"
              style={{
                gridTemplateColumns: `repeat(${GRID_SIZE}, minmax(0, 1fr))`,
                gap: GAP,
              }}
            >
              {Array.from({ length: GRID_SIZE * GRID_SIZE }).map((_, i) => (
                <div
                  key={i}
                  className="rounded-2xl bg-neutral-900/60 ring-1 ring-inset ring-neutral-200/5"
                  style={{ width: "100%", height: "100%" }}
                />
              ))}
            </div>
          </div>

          {/* Tiles (absolute, animated) */}
          <div className="absolute inset-0" style={{ padding: PADDING }}>
            <AnimatePresence>
              {tiles.map((tile) => {
                const x = tile.col * (TILE_SIZE + GAP);
                const y = tile.row * (TILE_SIZE + GAP);
                return (
                  <motion.div
                    key={tile.id}
                    initial={{ scale: tile.isNew ? 0 : 1 }}
                    animate={{ x, y, scale: 1 }}
                    exit={{ scale: 0 }}
                    transition={{ type: "spring", stiffness: 300, damping: 25 }}
                    className={
                      "absolute rounded-2xl font-extrabold flex items-center justify-center shadow-lg " +
                      tileBg(tile.value)
                    }
                    style={{ width: TILE_SIZE, height: TILE_SIZE }}
                  >
                    <span
                      className={
                        "drop-shadow text-center " + tileText(tile.value)
                      }
                    >
                      {tile.value}
                    </span>
                  </motion.div>
                );
              })}
            </AnimatePresence>
          </div>

          {/* Overlays */}
          <AnimatePresence>
            {won && (
              <Overlay
                key="won"
                onRestart={reset}
                title="You win!"
                subtitle="Try for 4096?"
              />
            )}
            {lost && (
              <Overlay
                key="lost"
                onRestart={reset}
                title="Game over"
                subtitle="Give it another go"
              />
            )}
          </AnimatePresence>
        </div>

        {/* How to play */}
        <div className="text-neutral-200/70 text-sm leading-relaxed">
          <p>
            <strong className="text-neutral-200">How to play:</strong> Use your
            arrow keys (or WASD) to move the tiles. When two tiles with the same
            number touch, they merge into one.
          </p>
        </div>
      </div>
    </div>
  );
}

function Overlay({ title, subtitle, onRestart }) {
  return (
    <motion.div
      className="absolute inset-0 bg-neutral-950/60 backdrop-blur-sm rounded-3xl flex items-center justify-center"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="overlay-title"
      aria-describedby="overlay-subtitle"
    >
      <motion.div
        className="bg-neutral-900 rounded-3xl p-6 w-72 text-center space-y-3 ring-1 ring-neutral-200/10"
        initial={{ scale: 0.9 }}
        animate={{ scale: 1 }}
        exit={{ scale: 0.9 }}
      >
        <h3 id="overlay-title" className="text-2xl font-bold text-neutral-200">
          {title}
        </h3>
        <p id="overlay-subtitle" className="text-neutral-200/70">
          {subtitle}
        </p>
        <button
          onClick={onRestart}
          className="mt-2 px-4 py-2 rounded-2xl bg-amber-500 text-neutral-950 font-semibold shadow transition hover:opacity-90 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-500/50"
        >
          Restart
        </button>
      </motion.div>
    </motion.div>
  );
}

function ScoreCard({ label, value }) {
  return (
    <div
      className="px-4 py-2 rounded-2xl bg-neutral-900 ring-1 ring-neutral-200/10 text-right"
      role="status"
      aria-live="polite"
    >
      <div className="text-xs uppercase tracking-wider text-neutral-200/70">
        {label}
      </div>
      <div className="text-xl font-bold text-neutral-200">{value}</div>
    </div>
  );
}

function tileBg(value) {
  // Compact palette: neutrals + primary amber
  if (value <= 8) return "bg-neutral-900/80 text-neutral-200";
  if (value <= 64) return "bg-amber-500 text-neutral-950";
  return "bg-amber-500 text-neutral-950 ring-2 ring-amber-500/60";
}

function tileText(value) {
  if (value < 128) return "text-3xl";
  if (value < 1024) return "text-2xl";
  return "text-xl";
}
