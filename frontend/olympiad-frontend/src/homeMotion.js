import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

const DASH = 20, GAP = 13;
// Where in the window the torch travels, from its top.
const EYE = "62%";
const RIDGE_BELOW = "polygon(0% 112%, 18% 101%, 36% 114%, 55% 100%, 74% 113%, 100% 102%, 100% 130%, 0% 130%)";
const RIDGE_ABOVE = "polygon(0% -9%, 18% -20%, 36% -7%, 55% -21%, 74% -8%, 100% -19%, 100% 130%, 0% 130%)";

/** A dash pattern that covers the first `length` units of a path and leaves the rest empty. */
export function dashesUpTo(length) {
  const whole = Math.floor(length / (DASH + GAP));
  const rest = Math.min(length - whole * (DASH + GAP), DASH);
  return `${`${DASH} ${GAP} `.repeat(whole)}${rest.toFixed(1)} 99999`;
}

/** Carries the torch down the trail as the visitor scrolls, drawing the line behind it. */
function followTrail(route, wide, smooth) {
  const svg = route.querySelector(wide ? ".route-line--wide" : ".route-line--narrow");
  const lines = svg.querySelectorAll(".route-drawn path");
  const torch = route.querySelector(".route-torch");
  const { width, height } = svg.viewBox.baseVal;
  // Lengths at evenly spaced heights, so that the torch stays level with the reader's eyes.
  const total = lines[0].getTotalLength(), steps = 400, reached = [];
  for (let i = 0, length = 0; i <= steps; i++) {
    while (length < total && lines[0].getPointAtLength(length).y < (i / steps) * height) length += 3;
    reached.push(Math.min(length, total));
  }
  let left = 0, scaleX = 1, scaleY = 1;
  const position = { at: 0 };
  const draw = () => {
    const step = position.at * steps, i = Math.min(Math.floor(step), steps - 1);
    const length = reached[i] + (reached[i + 1] - reached[i]) * (step - i);
    const point = lines[0].getPointAtLength(length);
    lines.forEach(line => line.setAttribute("stroke-dasharray", dashesUpTo(length)));
    gsap.set(torch, { x: left + point.x * scaleX, y: point.y * scaleY });
  };
  const measure = () => {
    const box = svg.getBoundingClientRect(), frame = route.getBoundingClientRect();
    left = box.left - frame.left;
    scaleX = box.width / width;
    scaleY = box.height / height;
    // The line turns red where the last, sun-coloured stop begins.
    const last = route.querySelector(".route-stop:last-of-type");
    svg.querySelector("clipPath rect").setAttribute("y", last.offsetTop / scaleY - 30);
    draw();
  };
  torch.dataset.lit = "";
  measure();
  gsap.to(position, {
    at: 1, ease: "none", onUpdate: draw,
    scrollTrigger: { trigger: route, start: `top ${EYE}`, end: `bottom ${EYE}`, scrub: smooth ? 0.35 : true, onRefresh: measure },
  });
  return () => {
    delete torch.dataset.lit;
    lines.forEach(line => line.removeAttribute("stroke-dasharray"));
  };
}

/** Ranges fall behind at their own pace as the visitor leaves the summit. */
function leaveSummit(hero) {
  hero.querySelectorAll("[data-depth]").forEach(layer => gsap.to(layer, {
    y: Number(layer.dataset.depth), ease: "none",
    scrollTrigger: { trigger: hero, start: "top top", end: "bottom top", scrub: true },
  }));
}

/** At each stop the ridge rises, the photo comes up from behind its own ridge and the text steps away from the trail. */
function arriveAtStop(stop, index, wide) {
  gsap.fromTo(stop, { "--rise": 0.15 }, {
    "--rise": 1, ease: "none",
    scrollTrigger: { trigger: stop, start: "top bottom", end: "top 45%", scrub: true },
  });
  const frame = stop.querySelector(".route-frame");
  gsap.timeline({ scrollTrigger: { trigger: frame, start: "top 72%", once: true } })
    .fromTo(frame, { clipPath: RIDGE_BELOW }, { clipPath: RIDGE_ABOVE, duration: 1.2, ease: "power2.inOut", clearProps: "clipPath" })
    .from(frame.firstElementChild, { scale: 1.18, duration: 1.7, ease: "power2.out", clearProps: "transform" }, 0)
    .from(stop.querySelectorAll("figcaption"), { opacity: 0, duration: 0.5 }, 0.9);
  const copy = stop.querySelector(".route-copy");
  gsap.from(copy.children, {
    x: wide ? (index % 2 ? 70 : -70) : -28, opacity: 0, duration: 0.8, stagger: 0.09, ease: "power3.out", clearProps: "transform,opacity",
    scrollTrigger: { trigger: copy, start: "top 78%", once: true },
  });
}

/** Everything that moves on the homepage after the opening, which is CSS. Returns the cleanup. */
export default function startClimb(page) {
  const route = page.querySelector(".route");
  const media = gsap.matchMedia();
  media.add({ any: "all", wide: "(min-width: 1000px)", still: "(prefers-reduced-motion: reduce)" }, ({ conditions: { wide, still } }) => {
    if (!still) {
      leaveSummit(page.querySelector(".home-hero"));
      route.querySelectorAll(".route-stop").forEach((stop, index) => arriveAtStop(stop, index, wide));
    }
    // With reduced motion the trail still marks the reader's place, moving only as they scroll.
    return followTrail(route, wide, !still);
  });
  // Lazy photos have fixed proportions, but fonts and saved texts can still change the height.
  let height = route.offsetHeight;
  const observer = new ResizeObserver(() => {
    if (route.offsetHeight === height) return;
    height = route.offsetHeight;
    ScrollTrigger.refresh();
  });
  observer.observe(route);
  return () => { observer.disconnect(); media.revert(); };
}
