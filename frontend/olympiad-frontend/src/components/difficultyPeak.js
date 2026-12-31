/** Same pine palette as LevelPeak; interpolate all 101 integer difficulty values. */
const COLORS = ["#c9d3bd", "#a9c097", "#7da583", "#4d8567", "#2f735a", "#123c2f"];
const channels = hex => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16));
const hexColor = rgb => "#" + rgb.map(n => Math.round(n).toString(16).padStart(2, "0")).join("");

export function difficultyPeak(score) {
  const difficulty = Math.min(100, Math.max(0, Math.round(score)));
  const fraction = difficulty / 100;
  const position = fraction * (COLORS.length - 1);
  const index = Math.floor(position);
  const a = channels(COLORS[index]);
  const b = channels(COLORS[Math.min(index + 1, COLORS.length - 1)]);
  const color = a.map((v, i) => v + (b[i] - v) * (position - index));
  return {
    score: difficulty,
    // Same footprint and baseline as the existing 120x62 level icon.
    scale: (10 + 49.5 * fraction) / 60,
    fill: hexColor(color),
    shade: hexColor(color.map(v => v * 0.78)),
    snow: Math.max(0, (fraction - 0.5) * 2),
  };
}
