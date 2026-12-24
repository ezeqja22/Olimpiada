import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";

gsap.registerPlugin(ScrollTrigger);

/** Draws the route as the visitor scrolls. The route is complete in the markup, so nothing is hidden without this. */
export default function drawRoute(root) {
  const line = root.querySelector(".route-progress");
  const context = gsap.context(() => {
    gsap.fromTo(line, { strokeDashoffset: 1 }, {
      strokeDashoffset: 0,
      ease: "none",
      scrollTrigger: { trigger: root, start: "top 65%", end: "bottom 75%", scrub: 0.6 },
    });
  }, root);
  // Lazy photos have fixed proportions, but fonts and saved texts can still change the height.
  const observer = new ResizeObserver(() => ScrollTrigger.refresh());
  observer.observe(root);
  return () => { observer.disconnect(); context.revert(); };
}
