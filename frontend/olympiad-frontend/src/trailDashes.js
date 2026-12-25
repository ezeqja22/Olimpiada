const DASH = 20, GAP = 13;

/** A dash pattern that covers the first `length` units of a path and leaves the rest empty. */
export function dashesUpTo(length) {
  const whole = Math.floor(length / (DASH + GAP));
  const rest = Math.min(length - whole * (DASH + GAP), DASH);
  return `${`${DASH} ${GAP} `.repeat(whole)}${rest.toFixed(1)} 99999`;
}
