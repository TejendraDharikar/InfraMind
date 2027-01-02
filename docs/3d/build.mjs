// Draws the README's 3D pictures and the 3D model. Run: node docs/3d/build.mjs
import { writeFileSync } from "node:fs";

const COS = 0.866;
const SIN = 0.5;
const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif";
const INK = "#f1f5f9";
const SOFT = "#a8b6cb";

// Colours of the top, left and right side of a solid.
const paint = {
  slate: ["#475569", "#334155", "#1e293b"],
  blue: ["#60a5fa", "#2563eb", "#1e40af"],
  cyan: ["#67e8f9", "#0891b2", "#155e75"],
  violet: ["#a78bfa", "#7c3aed", "#4c1d95"],
  green: ["#4ade80", "#16a34a", "#166534"],
  red: ["#f87171", "#dc2626", "#991b1b"],
  floor: ["#2a3d61", "#1f2f4d", "#18253f"],
};

const n = (v) => +v.toFixed(1);
/** A point in space (x to the lower right, y to the lower left, z up) on the picture. */
const at = (x, y, z) => [n((x - y) * COS), n((x + y) * SIN - z)];
const poly = (points, fill, extra = "") =>
  `<polygon points="${points.map((p) => at(...p).join(",")).join(" ")}" fill="${fill}" ${extra}/>`;
const group = (x, y, body, extra = "") =>
  `<g transform="translate(${x} ${y})" ${extra}>${body}</g>`;

const box = (x, y, z, w, d, h, [top, left, right]) =>
  poly([[x, y + d, z], [x + w, y + d, z], [x + w, y + d, z + h], [x, y + d, z + h]], left) +
  poly([[x + w, y, z], [x + w, y + d, z], [x + w, y + d, z + h], [x + w, y, z + h]], right) +
  poly([[x, y, z + h], [x + w, y, z + h], [x + w, y + d, z + h], [x, y + d, z + h]], top);

/** Draws flat artwork on the left side of a solid, from its upper left corner. */
const onLeft = (x, y, z, art) => {
  const [X, Y] = at(x, y, z);
  return `<g transform="matrix(${COS} ${SIN} 0 1 ${X} ${Y})">${art}</g>`;
};

const cylinder = (r, h, [top, left, right], id) => {
  const rx = n(r * 1.2247);
  const ry = n(r * 0.7071);
  return (
    `<linearGradient id="${id}"><stop stop-color="${left}"/><stop offset="1" stop-color="${right}"/></linearGradient>` +
    `<path d="M${-rx} ${-h}V0A${rx} ${ry} 0 0 0 ${rx} 0V${-h}Z" fill="url(#${id})"/>` +
    [1, 2].map((i) => `<path d="M${-rx} ${n((-h * i) / 3)}A${rx} ${ry} 0 0 0 ${rx} ${n((-h * i) / 3)}" fill="none" stroke="${top}" stroke-opacity=".55" stroke-width="2"/>`).join("") +
    `<ellipse cy="${-h}" rx="${rx}" ry="${ry}" fill="${top}"/>`
  );
};

const text = (x, y, value, { size = 22, fill = INK, weight = 400, anchor = "middle" } = {}) =>
  `<text x="${x}" y="${y}" font-size="${size}" fill="${fill}" font-weight="${weight}" text-anchor="${anchor}">${value}</text>`;
const label = (x, y, title, line, anchor = "middle") =>
  text(x, y, title, { size: 25, weight: 700, anchor }) +
  text(x, y + 29, line, { size: 21, fill: SOFT, anchor });

const picture = (file, width, height, title, body) =>
  writeFileSync(
    new URL(file, import.meta.url),
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" font-family="${FONT}" role="img" aria-label="${title}">
<title>${title}</title>
<style>
.flow{fill:none;stroke-linecap:round;stroke-width:8;stroke-dasharray:0 26;animation:flow 1.1s linear infinite}
.track{fill:none;stroke:#2b3d5e;stroke-width:12;stroke-linecap:round;stroke-linejoin:round}
.blink{animation:blink 1.6s ease-in-out infinite}
.float{animation:float 4s ease-in-out infinite}
@keyframes flow{to{stroke-dashoffset:-26}}
@keyframes blink{50%{opacity:.25}}
@keyframes float{50%{transform:translateY(-8px)}}
@media (prefers-reduced-motion:reduce){.flow,.blink,.float{animation:none}}
</style>
<defs>
<linearGradient id="sky" x1="0" y1="0" x2="1" y2="1"><stop stop-color="#0b1222"/><stop offset="1" stop-color="#13213b"/></linearGradient>
<linearGradient id="brand"><stop stop-color="#3b82f6"/><stop offset="1" stop-color="#06b6d4"/></linearGradient>
</defs>
<rect width="${width}" height="${height}" rx="24" fill="url(#sky)"/>
${body}
</svg>
`,
  );

// ---- 1. The whole system ----

const rack = (led) =>
  box(-32, -32, 0, 64, 64, 128, paint.slate) +
  onLeft(-32, 32, 128, [0, 1, 2, 3].map((i) =>
    `<rect x="7" y="${10 + i * 29}" width="50" height="21" rx="3" fill="#0f172a"/>` +
    `<rect x="13" y="${18 + i * 29}" width="24" height="4" rx="2" fill="#475569"/>` +
    `<circle cx="49" cy="${20.5 + i * 29}" r="4.5" fill="${i === 1 ? led : "#4ade80"}" ${i === 1 ? 'class="blink"' : ""}/>`).join(""));

const screen =
  box(-95, -8, 0, 190, 16, 12, paint.slate) +
  box(-95, -5, 12, 190, 10, 128, paint.slate) +
  onLeft(-95, 5, 140,
    '<rect x="6" y="6" width="178" height="116" rx="4" fill="#0f172a"/>' +
    [0, 1, 2].map((i) => `<rect x="${15 + i * 56}" y="15" width="48" height="25" rx="4" fill="#1e293b"/><rect x="${21 + i * 56}" y="25" width="${[16, 22, 12][i]}" height="6" rx="3" fill="${["#4ade80", "#60a5fa", "#f87171"][i]}"/>`).join("") +
    '<path d="M15 104L40 92L62 97L86 74L110 82L132 56L152 64L174 50V113H15Z" fill="#3b82f6" fill-opacity=".25"/>' +
    '<path d="M15 104L40 92L62 97L86 74L110 82L132 56L152 64L174 50" fill="none" stroke="url(#brand)" stroke-width="4" stroke-linejoin="round"/>');

const message =
  box(-72, -8, 30, 144, 16, 74, paint.violet) +
  poly([[-44, 8, 30], [-14, 8, 30], [-44, 8, 6]], paint.violet[1]) +
  onLeft(-72, 8, 104,
    '<circle cx="21" cy="24" r="9" fill="#f87171"/><rect x="38" y="17" width="88" height="7" rx="3.5" fill="#fff"/>' +
    '<rect x="38" y="32" width="64" height="6" rx="3" fill="#ddd6fe"/><rect x="38" y="46" width="76" height="6" rx="3" fill="#ddd6fe"/>');

const backend =
  box(-120, -120, 0, 240, 240, 18, paint.floor) +
  box(-92, -92, 18, 80, 80, 92, paint.blue) +
  box(14, -92, 18, 78, 80, 58, paint.cyan) +
  box(-92, 14, 18, 80, 78, 58, paint.cyan) +
  box(14, 14, 18, 78, 78, 34, paint.blue);

const pulse = (x, y, scale) =>
  `<path transform="translate(${x} ${y}) scale(${scale})" d="M0 17h11l6-17 10 30 6-13h11" fill="none" stroke="url(#brand)" stroke-width="6" stroke-linecap="round" stroke-linejoin="round"/>`;

const flow = (d, colour) => `<path class="track" d="${d}"/><path class="flow" d="${d}" stroke="${colour}"/>`;

picture("system.svg", 1200, 850,
  "Your servers send readings to the backend, which stores them in the database, updates the live dashboard and sends messages to Slack or Discord",
  pulse(50, 50, 1.25) +
  text(118, 86, "Inframind", { size: 46, weight: 800, anchor: "start" }) +
  text(50, 132, "Know your server is in trouble before your customers do", { size: 24, fill: SOFT, anchor: "start" }) +
  flow("M215 510L380 605L505 533", "#4ade80") +
  flow("M690 445L800 381L905 442", "#60a5fa") +
  flow("M690 540L795 601L905 664", "#a78bfa") +
  flow("M590 600L590 695", "#67e8f9") +
  group(120, 455, rack("#4ade80")) + group(205, 504, rack("#f87171")) +
  label(170, 632, "1. Your servers", "An agent reports every minute") +
  group(590, 495, backend) +
  label(590, 232, "2. Backend", "Checks every reading") +
  group(590, 760, cylinder(46, 62, paint.cyan, "db")) +
  label(680, 734, "3. Database", "30 days of history", "start") +
  group(985, 418, screen) +
  label(985, 172, "4. Live dashboard", "On computer and phone") +
  `<g class="float">${group(985, 698, message)}</g>` +
  label(985, 786, "5. Slack or Discord", "A message when it matters"));

// ---- 2. From a reading to a message ----

const readings = [35, 42, 38, 91, 37, 42, 47, 88, 93, 95, 92, 90, 60, 48, 42, 40, 38, 36, 37, 35];
const LIMIT = 85;
const baseY = 455;
const step = 54;
const barX = (i) => 92 + i * step;
const height = (v) => v * 2.5;
const callout = (i, y, colour, lines) =>
  `<path d="M${barX(i)} ${y + 46}V${n(baseY - height(readings[i]) - 22)}" stroke="${colour}" stroke-width="3" stroke-dasharray="2 7" stroke-linecap="round"/>` +
  text(barX(i), y, lines[0], { size: 24, weight: 700, fill: colour }) +
  text(barX(i), y + 29, lines[1], { size: 21, fill: SOFT });

picture("alert.svg", 1200, 560,
  "Example of CPU use over 20 minutes: a one-minute spike is ignored, a minute above the limit sends a message, and five normal minutes close the alert",
  text(50, 62, "One reading a minute: when does Inframind message you?", { size: 30, weight: 700, anchor: "start" }) +
  readings.map((v, i) => group(barX(i), baseY, box(-15, -15, 0, 30, 30, height(v),
    i === 17 ? paint.green : v < LIMIT ? paint.blue : i === 3 ? paint.slate : paint.red))).join("") +
  `<path d="M50 ${baseY - height(LIMIT)}H1150" stroke="#fbbf24" stroke-width="3" stroke-dasharray="12 9"/>` +
  text(1150, baseY - height(LIMIT) - 12, "Critical limit: 85% CPU", { size: 21, fill: "#fbbf24", anchor: "end" }) +
  callout(3, 122, "#cbd5e1", ["Short spike", "Ignored"]) +
  callout(8, 122, "#f87171", ["1 minute over the limit", "Alert and message, once"]) +
  callout(17, 300, "#4ade80", ["5 normal minutes", "Alert closes itself"]) +
  text(600, 522, "20 minutes of example CPU readings", { size: 21, fill: SOFT }));

// ---- 3. What it is built from ----

const layers = [
  ["blue", "Dashboard", "Next.js and React, on Vercel"],
  ["violet", "Contract", "One definition of every API route, shared by both sides"],
  ["cyan", "Backend", "Express, Socket.io and Prisma, on Render"],
  ["green", "Database", "Postgres, on Neon"],
];
picture("layers.svg", 1200, 690,
  "Four layers: the dashboard, the shared contract, the backend and the database",
  text(50, 62, "What it is built from", { size: 30, weight: 700, anchor: "start" }) +
  layers.map(([colour, name, line], i) => [colour, name, line, 222 + i * 112]).reverse()
    .map(([colour, name, line, y]) =>
      group(300, y, box(-100, -100, 0, 200, 200, 24, paint[colour])) +
      `<path d="M482 ${y - 8}H580" stroke="${paint[colour][0]}" stroke-width="3" stroke-linecap="round"/><circle cx="580" cy="${y - 8}" r="6" fill="${paint[colour][0]}"/>` +
      label(605, y - 11, name, line, "start")).join(""));

// ---- 4. Roles ----

const roles = [
  ["cyan", "Viewer", "Sees servers, metrics", "and alerts"],
  ["blue", "Member", "Also manages servers,", "limits and alerts"],
  ["violet", "Admin", "Also manages people", "and webhooks"],
  ["green", "Super admin", "Also manages admins and", "can delete the organisation"],
];
picture("roles.svg", 1200, 560, "Four roles as steps, each with more rights: viewer, member, admin and super admin",
  text(50, 62, "Who can do what", { size: 30, weight: 700, anchor: "start" }) +
  text(50, 97, "Each step adds to the one before", { size: 22, fill: SOFT, anchor: "start" }) +
  roles.map(([colour, name, first, second], i) => {
    const x = 160 + i * 293;
    return group(x, 395, box(-58, -58, 0, 116, 116, 40 + i * 62, paint[colour])) +
      label(x, 482, name, first) + text(x, 537, second, { size: 21, fill: SOFT });
  }).join(""));

// ---- The model GitHub lets you turn ----

// Taller than in the pictures, because GitHub first shows it from high up.
const TALL = 1.5;
const triangles = [];
const quad = (a, b, c, d) => triangles.push([a, b, c], [a, c, d]);
const solid = (x, y, z, w, d, h) => {
  const p = (i, j, k) => [x + i * w, y + j * d, (z + k * h) * TALL];
  quad(p(0, 0, 0), p(0, 1, 0), p(1, 1, 0), p(1, 0, 0));
  quad(p(0, 0, 1), p(1, 0, 1), p(1, 1, 1), p(0, 1, 1));
  quad(p(0, 0, 0), p(1, 0, 0), p(1, 0, 1), p(0, 0, 1));
  quad(p(1, 0, 0), p(1, 1, 0), p(1, 1, 1), p(1, 0, 1));
  quad(p(1, 1, 0), p(0, 1, 0), p(0, 1, 1), p(1, 1, 1));
  quad(p(0, 1, 0), p(0, 0, 0), p(0, 0, 1), p(0, 1, 1));
};
const drum = (x, y, z, r, h) => {
  const ring = (i, k) => [x + r * Math.cos((i * Math.PI) / 24), y + r * Math.sin((i * Math.PI) / 24), (z + k * h) * TALL];
  for (let i = 0; i < 48; i++) {
    quad(ring(i, 0), ring(i + 1, 0), ring(i + 1, 1), ring(i, 1));
    triangles.push([[x, y, (z + h) * TALL], ring(i, 1), ring(i + 1, 1)], [[x, y, z * TALL], ring(i + 1, 0), ring(i, 0)]);
  }
};

// No floor: GitHub shows one colour, and the parts would blend into it.
for (const y of [-90, -25, 40]) {
  solid(-170, y, 0, 44, 44, 92); // servers, with their drive slots
  for (const z of [10, 30, 50, 70]) solid(-126, y + 5, z, 3, 34, 13);
  solid(-123, y + 19, 0, 48, 6, 4); // and a cable to the backend
}
solid(-75, -75, 0, 150, 150, 10); // the backend
solid(-60, -60, 10, 52, 52, 60);
solid(10, -60, 10, 50, 52, 38);
solid(-60, 10, 10, 52, 50, 38);
solid(10, 10, 10, 50, 50, 24);
solid(-3, 75, 0, 6, 14, 4); // the database
for (const z of [0, 15, 30]) drum(0, 108, z, 21, 12), z < 30 && drum(0, 108, z + 12, 18, 3);
solid(75, -52, 0, 65, 6, 4); // the dashboard
solid(140, -110, 0, 16, 120, 6);
solid(145, -110, 6, 6, 120, 76);
[16, 30, 24, 44, 38, 56].forEach((h, i) => solid(142, -102 + i * 18, 14, 3, 12, h));
solid(75, 62, 0, 65, 6, 4); // the message
solid(145, 30, 22, 8, 84, 46);
solid(145, 62, 0, 8, 12, 22);
for (const [z, w] of [[54, 62], [44, 46], [34, 54]]) solid(142, 40, z, 3, w, 5);

const stl = Buffer.alloc(84 + triangles.length * 50);
stl.write("Inframind: servers, backend, database, dashboard, message");
stl.writeUInt32LE(triangles.length, 80);
triangles.forEach(([a, b, c], i) => {
  const u = b.map((v, k) => v - a[k]);
  const v = c.map((w, k) => w - a[k]);
  const cross = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const length = Math.hypot(...cross) || 1;
  [...cross.map((w) => w / length), ...a, ...b, ...c].forEach((w, k) => stl.writeFloatLE(w, 84 + i * 50 + k * 4));
});
writeFileSync(new URL("inframind.stl", import.meta.url), stl);
