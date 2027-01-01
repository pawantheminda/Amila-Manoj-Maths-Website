// All the pictures of the site: a maths tool for each grade, and the pi sign and the cube. Change a drawing here and it changes on every page. They have no faces, except around the phone at the top of the home page.
// Each one is drawn in a box of 120 by 120. public/offline.html and public/images hold copies of the pi sign, because a phone keeps them by themselves.
const Tools = (() => {
  const DRAWINGS = {
    // Grade 6: pencil
    6: { colour: "#0B8372", art: `
      <g transform="rotate(18 60 60)">
      <path d="M43 80L60 110L77 80Z" fill="#fff3df"/>
      <path d="M54.500 100L60 110L65.500 100Z" fill="#1f1a4d"/>
      <rect x="43" y="10" width="34" height="18" rx="6" fill="#ffc2cc"/>
      <rect x="43" y="24" width="34" height="57" fill="#a9e8d8"/>
      <path d="M43 33H77"/></g>` },
    // Grade 7: ruler
    7: { colour: "#7A50DB", art: `
      <g transform="rotate(-18 60 60)">
      <rect x="6" y="37" width="108" height="46" rx="7" fill="#d9caff"/>
      <path d="M16.0 37.0L16.0 44.0" stroke-width="2.4"/>
      <path d="M27.0 37.0L27.0 49.0" stroke-width="2.4"/>
      <path d="M38.0 37.0L38.0 44.0" stroke-width="2.4"/>
      <path d="M49.0 37.0L49.0 49.0" stroke-width="2.4"/>
      <path d="M60.0 37.0L60.0 44.0" stroke-width="2.4"/>
      <path d="M71.0 37.0L71.0 49.0" stroke-width="2.4"/>
      <path d="M82.0 37.0L82.0 44.0" stroke-width="2.4"/>
      <path d="M93.0 37.0L93.0 49.0" stroke-width="2.4"/>
      <path d="M104.0 37.0L104.0 44.0" stroke-width="2.4"/></g>` },
    // Grade 8: set square
    8: { colour: "#2F57EF", art: `
      <path d="M20 14V106H112Z" fill="#c2d1ff"/>
      <path d="M20.0 42.0L26.0 42.0" stroke-width="2.4"/>
      <path d="M20.0 52.0L30.0 52.0" stroke-width="2.4"/>
      <path d="M20.0 62.0L26.0 62.0" stroke-width="2.4"/>
      <path d="M20.0 72.0L30.0 72.0" stroke-width="2.4"/>
      <path d="M20.0 82.0L26.0 82.0" stroke-width="2.4"/>
      <path d="M20.0 92.0L30.0 92.0" stroke-width="2.4"/>` },
    // Grade 9: protractor
    9: { colour: "#BF540B", art: `
      <path d="M10 86A50 50 0 0 1 110 86V96H10Z" fill="#ffd3a6"/>
      <path d="M108.3 73.1L101.5 74.9" stroke-width="2.4"/>
      <path d="M103.3 61.0L97.2 64.5" stroke-width="2.4"/>
      <path d="M95.4 50.6L87.6 58.4" stroke-width="2.4"/>
      <path d="M85.0 42.7L81.5 48.8" stroke-width="2.4"/>
      <path d="M72.9 37.7L71.1 44.5" stroke-width="2.4"/>
      <path d="M60.0 36.0L60.0 47.0" stroke-width="2.4"/>
      <path d="M47.1 37.7L48.9 44.5" stroke-width="2.4"/>
      <path d="M35.0 42.7L38.5 48.8" stroke-width="2.4"/>
      <path d="M24.6 50.6L32.4 58.4" stroke-width="2.4"/>
      <path d="M16.7 61.0L22.8 64.5" stroke-width="2.4"/>
      <path d="M11.7 73.1L18.5 74.9" stroke-width="2.4"/>
      <path d="M28 86A32 32 0 0 1 92 86Z" fill="#fff3df"/>` },
    // Grade 10: compass
    10: { colour: "#CF3F58", art: `
      <path d="M35 78Q60 92 85 78" fill="none"/>
      <path d="M46 46L27 98L24 111L35 102L57 52Z" fill="#ffc2cc"/>
      <path d="M74 46L93 98L96 111L85 102L63 52Z" fill="#ffc2cc"/>
      <rect x="54" y="4" width="12" height="16" rx="4" fill="#fff"/>
      <circle cx="60" cy="38" r="23" fill="#ffc2cc"/>` },
    // Grade 11: calculator
    11: { colour: "#A8348D", art: `
      <rect x="26" y="8" width="67" height="104" rx="11" fill="#f6c3ea"/>
      <rect x="34" y="17" width="51" height="37" rx="6" fill="#fff3fb"/>
      <rect x="36" y="62" width="13" height="10" rx="3" fill="#fff" stroke-width="2.4"/>
      <rect x="53" y="62" width="13" height="10" rx="3" fill="#fff" stroke-width="2.4"/>
      <rect x="70" y="62" width="13" height="10" rx="3" fill="#fff" stroke-width="2.4"/>
      <rect x="36" y="77" width="13" height="10" rx="3" fill="#fff" stroke-width="2.4"/>
      <rect x="53" y="77" width="13" height="10" rx="3" fill="#fff" stroke-width="2.4"/>
      <rect x="70" y="77" width="13" height="10" rx="3" fill="#fff" stroke-width="2.4"/>
      <rect x="36" y="92" width="13" height="10" rx="3" fill="#fff" stroke-width="2.4"/>
      <rect x="53" y="92" width="13" height="10" rx="3" fill="#fff" stroke-width="2.4"/>
      <rect x="70" y="92" width="13" height="10" rx="3" fill="#fff" stroke-width="2.4"/>` },
    pi: { colour: "#4338CA", art: `
      <path d="M12 50Q14 16 40 16H108V50H92V80Q92 90 102 87L106 102Q70 114 70 82V50H54Q54 84 42 106L22 99Q34 76 34 50Q28 50 26 56Z" fill="#c9c2ff"/>` },
    cube: { colour: "#4338CA", art: `
      <path d="M12 38L36 12H108L84 38Z" fill="#fff3df"/>
      <path d="M84 38L108 12V82L84 108Z" fill="#ffd3a6"/>
      <rect x="12" y="38" width="72" height="70" fill="#ffe7b8"/>` }
  };
  // Only for the tools around the phone at the top of the home page: two eyes and a smile. The class "eye" lets the eyes follow the mouse.
  const face = (x, y, size, open) => `<g transform="translate(${x} ${y}) scale(${size})"><circle cx="-9" cy="0" r="6.5" fill="#fff" stroke="none"/><circle class="eye" cx="-8" cy="1" r="3.4" fill="#1f1a4d" stroke="none"/><circle cx="9" cy="0" r="6.5" fill="#fff" stroke="none"/><circle class="eye" cx="10" cy="1" r="3.4" fill="#1f1a4d" stroke="none"/>${open ? '<path d="M-7 9H7A7 7 0 0 1 -7 9Z" fill="#1f1a4d" stroke-width="1"/>' : '<path d="M-7 9Q0 16 7 9" fill="none" stroke-width="2.6"/>'}</g>`;
  const FACES = {
    6: `<g transform="rotate(18 60 60)">${face(60, 51, 0.88)}</g>`,
    7: `<g transform="rotate(-18 60 60)">${face(60, 60, 0.9)}</g>`,
    8: face(54, 78, 0.95, true),
    9: face(60, 69, 0.85),
    10: face(60, 35, 0.95, true),
    11: face(59.5, 31, 0.85)
  };
  // A grade number, "pi" or "cube". Anything else is the pi sign.
  const find = (name) => DRAWINGS[name] || DRAWINGS.pi;
  const inside = (name, more = "") => `<g stroke="#1f1a4d" stroke-width="3.2" stroke-linejoin="round" stroke-linecap="round">${find(name).art.replace(/\n\s*/g, "")}${more}</g>`;
  const smiling = (name) => inside(name, FACES[name]);
  const svg = (name, cls = "face") => `<svg xmlns="http://www.w3.org/2000/svg" class="${cls}" aria-hidden="true" viewBox="0 0 120 120">${inside(name)}</svg>`;
  const colour = (name) => find(name).colour;
  // Puts the picture in every place of the page that asks for one with data-tool
  const fill = () => { for (const place of document.querySelectorAll("[data-tool]")) place.insertAdjacentHTML("afterbegin", place.closest(".friends") ? smiling(place.dataset.tool) : svg(place.dataset.tool)); };
  if (typeof document !== "undefined") fill();
  return { svg, inside, smiling, colour };
})();
