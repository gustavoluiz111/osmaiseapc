// SplitText com GSAP + efeito de mola no hover (adaptado do componente enviado)

const DEFAULT_FROM = { opacity: 0, y: 40 };
const DEFAULT_TO = { opacity: 1, y: 0 };
const STIFFNESS = 180;
const DAMPING = 19;
const KICK = 0.024;

function splitIntoWordsAndChars(el) {
  const text = el.textContent || "";
  el.textContent = "";

  const pieces = [];
  const words = text.split(/(\s+)/);

  for (const token of words) {
    if (!token) continue;
    if (/^\s+$/.test(token)) {
      el.appendChild(document.createTextNode(" "));
      continue;
    }

    const wordSpan = document.createElement("span");
    wordSpan.className = "split-word";
    wordSpan.style.display = "inline-block";
    wordSpan.style.whiteSpace = "nowrap";

    for (const ch of Array.from(token)) {
      const charSpan = document.createElement("span");
      charSpan.className = "split-char";
      charSpan.style.display = "inline-block";
      charSpan.textContent = ch;
      wordSpan.appendChild(charSpan);
      pieces.push(charSpan);
    }

    el.appendChild(wordSpan);
  }

  return pieces;
}

export async function initSplitText(el, options = {}) {
  if (!el) return;

  const {
    delay = 42,
    duration = 1.1,
    effect = "rise",
    hoverEffect = "lift",
    accentColor = "#ec4899",
    baseColor = "#fde68a"
  } = options;

  if (document.fonts && document.fonts.ready) {
    await document.fonts.ready;
  }

  const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  const pieces = splitIntoWordsAndChars(el);
  if (!pieces.length) return;

  if (reduce) {
    el.style.visibility = "visible";
    return;
  }

  let gsap = null;
  try {
    const mod = await import("https://cdn.jsdelivr.net/npm/gsap@3.12.7/+esm");
    gsap = mod.gsap || mod.default;
  } catch {
    gsap = null;
  }

  const em = parseFloat(getComputedStyle(el).fontSize) || 16;
  el.style.color = baseColor;
  el.style.visibility = "visible";

  let revealed = false;

  if (gsap) {
    const fromVars =
      effect === "pop"
        ? { opacity: 0, scale: 0 }
        : effect === "wave"
          ? { opacity: 0, y: em * 0.45 }
          : { ...DEFAULT_FROM };
    const toVars =
      effect === "pop"
        ? { opacity: 1, scale: 1 }
        : { ...DEFAULT_TO };
    const ease = effect === "pop" ? "back.out(1.6)" : "power3.out";

    const tl = gsap.timeline({
      onComplete: () => {
        revealed = true;
      }
    });

    tl.fromTo(
      pieces,
      { ...fromVars, willChange: "transform, opacity" },
      {
        ...toVars,
        duration,
        ease,
        stagger: delay / 1000
      },
      0
    );

    if (accentColor) {
      tl.fromTo(
        pieces,
        { color: accentColor },
        {
          color: baseColor,
          duration: duration * 0.7,
          ease: "power1.inOut",
          stagger: delay / 1000
        },
        duration * 0.28
      );
    }

    tl.set(pieces, { clearProps: "transform,willChange,color" });
  } else {
    // Fallback leve via Web Animations API caso o CDN do GSAP esteja offline
    pieces.forEach((node, idx) => {
      node.animate(
        [
          { opacity: 0, transform: "translateY(28px)", color: accentColor },
          { opacity: 1, transform: "translateY(0px)", color: baseColor }
        ],
        {
          duration: duration * 850,
          delay: idx * delay,
          easing: "cubic-bezier(0.22, 1, 0.36, 1)",
          fill: "both"
        }
      );
    });
    setTimeout(() => {
      revealed = true;
    }, pieces.length * delay + duration * 850);
  }

  // Hover physics (lift / wave) idêntico ao componente SplitText
  if (hoverEffect === "none") return;

  let raf = 0;
  let last = 0;
  let centers = null;
  const lift = em * 0.22;
  const springs = [];
  const kicks = [];
  const pointer = { x: 0, y: 0, inside: false };

  const measure = () => {
    const box = el.getBoundingClientRect();
    centers = pieces.map((node, i) => {
      const rect = node.getBoundingClientRect();
      return {
        x: rect.left + rect.width / 2 - box.left,
        y: rect.top + rect.height / 2 - box.top - (springs[i]?.y || 0)
      };
    });
  };

  const tick = (now) => {
    raf = 0;
    const dt = Math.min(0.032, Math.max(0.001, (now - last) / 1000));
    last = now;
    const spots = hoverEffect === "lift" && pointer.inside && revealed ? centers : null;
    const radius = em * 1.15;
    let moving = false;

    for (let k = kicks.length - 1; k >= 0; k--) {
      if (now < kicks[k].at) continue;
      const spring = springs[kicks[k].index];
      if (spring) spring.v -= kicks[k].velocity;
      kicks.splice(k, 1);
    }

    pieces.forEach((node, i) => {
      const spring = springs[i] || (springs[i] = { y: 0, v: 0 });
      const spot = spots?.[i];
      let target = 0;
      if (spot) {
        const dx = (spot.x - pointer.x) / radius;
        const dy = (spot.y - pointer.y) / (radius * 1.4);
        target = -lift * Math.exp(-(dx * dx + dy * dy) * 0.5);
      }
      spring.v += (STIFFNESS * (target - spring.y) - DAMPING * spring.v) * dt;
      spring.y += spring.v * dt;
      if (Math.abs(target - spring.y) < 0.02 && Math.abs(spring.v) < 0.05) {
        spring.y = target;
        spring.v = 0;
      } else {
        moving = true;
      }
      node.style.translate = Math.abs(spring.y) > 0.01 ? `0 ${spring.y.toFixed(2)}px` : "";
    });

    if (moving || kicks.length) raf = requestAnimationFrame(tick);
  };

  const wake = () => {
    if (raf) return;
    last = performance.now();
    raf = requestAnimationFrame(tick);
  };

  const locate = (e) => {
    const box = el.getBoundingClientRect();
    pointer.x = e.clientX - box.left;
    pointer.y = e.clientY - box.top;
  };

  el.addEventListener("pointerenter", (e) => {
    locate(e);
    pointer.inside = true;
    if (!revealed) return;
    measure();
    if (hoverEffect === "wave") {
      const now = performance.now();
      const speed = em * 9;
      const velocity = (em * 0.16) / KICK;
      centers.forEach((center, index) => {
        kicks.push({ index, velocity, at: now + (Math.abs(center.x - pointer.x) / speed) * 1000 });
      });
    }
    wake();
  });

  el.addEventListener("pointermove", (e) => {
    locate(e);
    pointer.inside = true;
    if (!revealed || hoverEffect !== "lift") return;
    if (!centers) measure();
    wake();
  });

  el.addEventListener("pointerleave", () => {
    pointer.inside = false;
    wake();
  });
}
