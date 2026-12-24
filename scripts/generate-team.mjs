import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import satori from "satori";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const ASSETS_DIR = path.join(ROOT_DIR, "assets");
const AVATARS_DIR = path.join(ASSETS_DIR, "avatars");
const LOCAL_IMG_DIR = path.join(ASSETS_DIR, "img");
const CARDS_DIR = path.join(ASSETS_DIR, "cards");
const TEAM_PATH = path.join(ROOT_DIR, "team.json");
const README_PATH = path.join(ROOT_DIR, "README.md");

const FLOW_WIDTH = 840;
const LINK_START_MARKER = "<!-- TEAM-LINKS:START -->";
const LINK_END_MARKER = "<!-- TEAM-LINKS:END -->";

const VECTOR_PALETTE = {
  chipBg: "#161b22",
  chipBorder: "#475569",
  chipText: "#f8fafc",
  chipSub: "#cbd5e1",
  accent: "#c81e24",
  isoPlate: "#1e293b",
  isoStroke: "#64748b",
  isoSideL: "#0f172a",
  isoSideR: "#334155",
  isoNode: "#263244",
  isoTrack: "#64748b",
};

/**
 * Virtual DOM helper for Satori without requiring JSX transpilation.
 */
function h(type, props = {}, ...children) {
  const flatChildren = children
    .flat(Infinity)
    .filter((child) => child !== null && child !== undefined && child !== false);

  return {
    type,
    props: {
      ...props,
      children:
        flatChildren.length === 0
          ? undefined
          : flatChildren.length === 1
            ? flatChildren[0]
            : flatChildren,
    },
  };
}

/**
 * Loads local @fontsource .woff buffers required by Satori.
 */
async function loadFonts() {
  const pjsDir = path.join(ROOT_DIR, "node_modules/@fontsource/plus-jakarta-sans/files");
  const jbmDir = path.join(ROOT_DIR, "node_modules/@fontsource/jetbrains-mono/files");

  const specs = [
    { name: "Plus Jakarta Sans", weight: 600, file: path.join(pjsDir, "plus-jakarta-sans-latin-600-normal.woff") },
    { name: "Plus Jakarta Sans", weight: 700, file: path.join(pjsDir, "plus-jakarta-sans-latin-700-normal.woff") },
    { name: "JetBrains Mono", weight: 600, file: path.join(jbmDir, "jetbrains-mono-latin-600-normal.woff") },
    { name: "JetBrains Mono", weight: 700, file: path.join(jbmDir, "jetbrains-mono-latin-700-normal.woff") },
  ];

  return Promise.all(
    specs.map(async (spec) => ({
      name: spec.name,
      weight: spec.weight,
      style: "normal",
      data: await fs.readFile(spec.file),
    }))
  );
}

function normalizeStage(stage) {
  const value = String(stage || "").trim().toLowerCase();
  if (value.includes("manage") || value === "lead" || value === "coach") {
    return "management";
  }
  if (
    value.includes("support") ||
    value.includes("helpdesk") ||
    value.includes("helpdeks") ||
    value === "ops" ||
    value.includes("field ops")
  ) {
    return "support";
  }
  return "engineering";
}

function toSafeSlug(text) {
  return String(text || "member")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "") || "member";
}

function escapeHtml(text) {
  return String(text || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function getInitials(rawName) {
  const cleaned = String(rawName || "")
    .replace(/^\[?placeholder:\s*/i, "")
    .replace(/[\[\]]/g, "")
    .trim();

  const words = cleaned.split(/\s+/).filter(Boolean);
  if (words.length === 0) return "MA";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[words.length - 1][0]}`.toUpperCase();
}

/**
 * Finds a local avatar path inside assets/img/ (relative to repo root for Markdown img src).
 */
async function findLocalAvatarPath(member) {
  const candidates = [];

  if (member.avatar && typeof member.avatar === "string") {
    const cleanRel = member.avatar.replace(/\\/g, "/").replace(/^\.\//, "");
    const resolved = path.resolve(ROOT_DIR, cleanRel);
    if (resolved.startsWith(ROOT_DIR + path.sep)) {
      candidates.push({ rel: `./${cleanRel}`, abs: resolved });
    }
  } else if (!member.username) {
    const rawName = String(member.name || "").trim().toLowerCase();
    const slug = rawName.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const firstWord = rawName.split(/\s+/)[0]?.replace(/[^a-z0-9]/g, "") || "";
    const stems = [slug, firstWord].filter(Boolean);
    const exts = [".jpg", ".jpeg", ".png", ".webp"];

    for (const stem of stems) {
      for (const ext of exts) {
        candidates.push({
          rel: `./assets/img/${stem}${ext}`,
          abs: path.join(LOCAL_IMG_DIR, `${stem}${ext}`),
        });
      }
    }
  }

  for (const item of candidates) {
    try {
      const stat = await fs.stat(item.abs);
      if (stat.isFile() && stat.size > 0) {
        return item.rel;
      }
    } catch {
      // Not found; try next candidate.
    }
  }
  return null;
}

/**
 * Builds the transparent-background Menara Agung "M" crest SVG readable on both light and dark canvases.
 */
function buildCrestSvg() {
  return `<svg width="64" height="64" viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
  <rect x="2" y="2" width="60" height="60" rx="10" fill="#161b22" stroke="#475569" stroke-width="1.5"/>
  <path d="M14 47V17H22.5L32 33L41.5 17H50V47H42.5V29.5L32 46L21.5 29.5V47H14Z" fill="#f8fafc"/>
  <path d="M8 38C18 19 44 13 56 22C45 18 22 25 11 43L8 38Z" fill="#c81e24"/>
</svg>`;
}

/**
 * Builds a compact 48x48 transparent-canvas initials avatar SVG for non-GitHub members without photos.
 */
async function buildInitialsAvatarSvg(member, fonts) {
  const node = h(
    "div",
    {
      style: {
        width: 48,
        height: 48,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        backgroundColor: VECTOR_PALETTE.chipBg,
        border: `1.5px solid ${VECTOR_PALETTE.chipBorder}`,
        borderRadius: 8,
        fontFamily: "JetBrains Mono",
        fontSize: 15,
        fontWeight: 700,
        color: VECTOR_PALETTE.chipText,
      },
    },
    getInitials(member.name)
  );

  return satori(node, { width: 48, height: 48, fonts });
}

/**
 * Builds the transparent-background 3D Isometric Team Delivery Flow SVG.
 * Uses high-contrast dark-slate chips for labels so it works identically on GitHub Light and Dark modes.
 */
async function buildFlowSvg(fonts) {
  const height = 236;

  const chip = (title, sub, width) =>
    h(
      "div",
      {
        style: {
          width,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          gap: 2,
          backgroundColor: VECTOR_PALETTE.chipBg,
          border: `1px solid ${VECTOR_PALETTE.chipBorder}`,
          borderRadius: 6,
          padding: "7px 12px",
        },
      },
      h(
        "span",
        {
          style: {
            fontSize: 12,
            fontWeight: 700,
            color: VECTOR_PALETTE.chipText,
          },
        },
        title
      ),
      h(
        "span",
        {
          style: {
            fontSize: 11,
            fontWeight: 600,
            color: VECTOR_PALETTE.chipSub,
          },
        },
        sub
      )
    );

  const node = h(
    "div",
    {
      style: {
        width: FLOW_WIDTH,
        height,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: "transparent",
        padding: "12px 18px 8px 18px",
        fontFamily: "Plus Jakarta Sans",
      },
    },
    h(
      "div",
      {
        style: {
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          paddingTop: 118,
          paddingLeft: 12,
          paddingRight: 12,
        },
      },
      chip("01 Management & Spec", "Strategy & Alignment", 216),
      chip("02 Software Engineering", "Build, API & Code Review", 224),
      chip("03 IT Support & Helpdesk", "Infrastructure & Reliability", 216)
    ),
    h(
      "div",
      {
        style: {
          display: "flex",
          justifyContent: "center",
          paddingTop: 6,
        },
      },
      h(
        "div",
        {
          style: {
            display: "flex",
            fontFamily: "JetBrains Mono",
            fontSize: 11,
            fontWeight: 600,
            color: VECTOR_PALETTE.chipText,
            backgroundColor: VECTOR_PALETTE.chipBg,
            border: `1px solid ${VECTOR_PALETTE.chipBorder}`,
            borderRadius: 4,
            padding: "3px 14px",
          },
        },
        "Dealer Feedback Loop"
      )
    )
  );

  const baseSvg = await satori(node, { width: FLOW_WIDTH, height, fonts });

  const isometricOverlay = `
  <style>
    @keyframes maFlowPulse {
      0% { stroke-dashoffset: 48; }
      100% { stroke-dashoffset: 0; }
    }
    .ma-pulse {
      stroke-dasharray: 7 9;
      animation: maFlowPulse 1.8s linear infinite;
    }
    .ma-pulse-loop {
      stroke-dasharray: 5 11;
      animation: maFlowPulse 3s linear infinite;
    }
    @media (prefers-reduced-motion: reduce) {
      .ma-pulse, .ma-pulse-loop {
        animation: none;
        stroke-dasharray: none;
      }
    }
  </style>
  <g id="isometric-flow-scene">
    <g transform="translate(56,16)">
      <polygon points="85,10 165,46 85,82 5,46" fill="${VECTOR_PALETTE.isoPlate}" stroke="${VECTOR_PALETTE.isoStroke}" stroke-width="1.4"/>
      <polygon points="5,46 85,82 85,94 5,58" fill="${VECTOR_PALETTE.isoSideL}" stroke="${VECTOR_PALETTE.isoStroke}" stroke-width="1"/>
      <polygon points="165,46 85,82 85,94 165,58" fill="${VECTOR_PALETTE.isoSideR}" stroke="${VECTOR_PALETTE.isoStroke}" stroke-width="1"/>
      <polygon points="85,22 122,39 85,56 48,39" fill="${VECTOR_PALETTE.accent}" fill-opacity="0.25" stroke="${VECTOR_PALETTE.accent}" stroke-width="1.4"/>
      <circle cx="85" cy="39" r="3.5" fill="${VECTOR_PALETTE.accent}"/>
    </g>

    <path d="M 228 62 L 320 62" stroke="${VECTOR_PALETTE.isoTrack}" stroke-width="2" fill="none"/>
    <path d="M 228 62 L 320 62" stroke="${VECTOR_PALETTE.accent}" stroke-width="2.2" fill="none" class="ma-pulse"/>
    <polygon points="323,62 315,58 315,66" fill="${VECTOR_PALETTE.accent}"/>

    <g transform="translate(325,8)">
      <polygon points="95,12 185,54 95,96 5,54" fill="${VECTOR_PALETTE.isoPlate}" stroke="${VECTOR_PALETTE.isoStroke}" stroke-width="1.4"/>
      <polygon points="5,54 95,96 95,110 5,68" fill="${VECTOR_PALETTE.isoSideL}" stroke="${VECTOR_PALETTE.isoStroke}" stroke-width="1"/>
      <polygon points="185,54 95,96 95,110 185,68" fill="${VECTOR_PALETTE.isoSideR}" stroke="${VECTOR_PALETTE.isoStroke}" stroke-width="1"/>
      <polygon points="95,38 134,56 95,74 56,56" fill="${VECTOR_PALETTE.isoNode}" stroke="${VECTOR_PALETTE.isoStroke}" stroke-width="1.1"/>
      <polygon points="95,21 134,39 95,57 56,39" fill="${VECTOR_PALETTE.isoNode}" stroke="${VECTOR_PALETTE.accent}" stroke-width="1.4"/>
      <circle cx="84" cy="39" r="2.5" fill="${VECTOR_PALETTE.accent}"/>
      <circle cx="106" cy="39" r="2.5" fill="${VECTOR_PALETTE.chipSub}"/>
    </g>

    <path d="M 516 62 L 608 62" stroke="${VECTOR_PALETTE.isoTrack}" stroke-width="2" fill="none"/>
    <path d="M 516 62 L 608 62" stroke="${VECTOR_PALETTE.accent}" stroke-width="2.2" fill="none" class="ma-pulse"/>
    <polygon points="611,62 603,58 603,66" fill="${VECTOR_PALETTE.accent}"/>

    <g transform="translate(614,16)">
      <polygon points="85,10 165,46 85,82 5,46" fill="${VECTOR_PALETTE.isoPlate}" stroke="${VECTOR_PALETTE.isoStroke}" stroke-width="1.4"/>
      <polygon points="5,46 85,82 85,94 5,58" fill="${VECTOR_PALETTE.isoSideL}" stroke="${VECTOR_PALETTE.isoStroke}" stroke-width="1"/>
      <polygon points="165,46 85,82 85,94 165,58" fill="${VECTOR_PALETTE.isoSideR}" stroke="${VECTOR_PALETTE.isoStroke}" stroke-width="1"/>
      <polygon points="64,38 84,48 64,58 44,48" fill="${VECTOR_PALETTE.isoNode}" stroke="${VECTOR_PALETTE.isoStroke}" stroke-width="1.1"/>
      <polygon points="106,38 126,48 106,58 86,48" fill="${VECTOR_PALETTE.isoNode}" stroke="${VECTOR_PALETTE.accent}" stroke-width="1.4"/>
    </g>

    <path d="M 699 182 L 699 216 L 512 216" stroke="${VECTOR_PALETTE.isoTrack}" stroke-width="1.5" fill="none"/>
    <path d="M 699 182 L 699 216 L 512 216" stroke="${VECTOR_PALETTE.accent}" stroke-width="1.8" fill="none" class="ma-pulse-loop"/>
    <path d="M 328 216 L 141 216 L 141 186" stroke="${VECTOR_PALETTE.isoTrack}" stroke-width="1.5" fill="none"/>
    <path d="M 328 216 L 141 216 L 141 186" stroke="${VECTOR_PALETTE.accent}" stroke-width="1.8" fill="none" class="ma-pulse-loop"/>
    <polygon points="141,180 137,187 145,187" fill="${VECTOR_PALETTE.accent}"/>
  </g>
`;

  return baseSvg.replace("</svg>", `${isometricOverlay}</svg>`);
}

/**
 * Renders one <td> cell inside the native GitHub 2-column HTML table.
 */
function renderMemberCellHtml(entry, widthAttr = "420") {
  const { member, avatarSrc } = entry;
  const nameEsc = escapeHtml(member.name);
  const tagEsc = escapeHtml(member.tag || member.role || "Engineer");
  const detailText = [member.role, member.focus].filter(Boolean).join(" · ");
  const detailEsc = escapeHtml(detailText);

  if (member.username) {
    const cleanUser = member.username.trim().replace(/^@/, "");
    const profileUrl = `https://github.com/${encodeURIComponent(cleanUser)}`;
    return [
      `    <td width="${widthAttr}" valign="middle">`,
      `      <a href="${profileUrl}"><img align="left" src="${avatarSrc}" width="48" height="48" alt="${nameEsc}" /></a>`,
      `      <b><a href="${profileUrl}">${nameEsc}</a></b><br />`,
      `      <code>@${escapeHtml(cleanUser)}</code> · <code>${tagEsc}</code><br />`,
      `      <sub>${detailEsc}</sub>`,
      `    </td>`,
    ].join("\n");
  }

  return [
    `    <td width="${widthAttr}" valign="middle">`,
    `      <img align="left" src="${avatarSrc}" width="48" height="48" alt="${nameEsc}" />`,
    `      <b>${nameEsc}</b><br />`,
    `      <code>Internal</code> · <code>${tagEsc}</code><br />`,
    `      <sub>${detailEsc}</sub>`,
    `    </td>`,
  ].join("\n");
}

/**
 * Builds native Markdown + 2-column HTML tables from team.json.
 */
function buildReadmeTeamBlock(entries) {
  const groups = [
    { key: "management", title: "Management" },
    { key: "engineering", title: "Software Engineering" },
    { key: "support", title: "IT Support & Helpdesk" },
  ];

  const blocks = [];
  for (const group of groups) {
    const items = entries.filter((e) => e.stage === group.key);
    if (items.length === 0) continue;

    blocks.push(`### ${group.title} (${items.length})`);
    blocks.push("");
    blocks.push(`<table>`);

    if (items.length === 1) {
      blocks.push(`  <tr>`);
      blocks.push(renderMemberCellHtml(items[0], "840"));
      blocks.push(`  </tr>`);
    } else {
      for (let i = 0; i < items.length; i += 2) {
        blocks.push(`  <tr>`);
        blocks.push(renderMemberCellHtml(items[i], "420"));
        if (items[i + 1]) {
          blocks.push(renderMemberCellHtml(items[i + 1], "420"));
        } else {
          blocks.push(`    <td width="420" valign="middle"><sub><b>${items.length} Active Members</b><br />Synced from <code>team.json</code></sub></td>`);
        }
        blocks.push(`  </tr>`);
      }
    }

    blocks.push(`</table>`);
    blocks.push("");
  }

  if (blocks.length === 0) {
    blocks.push("_No active members configured in `team.json`._");
  }

  return `${LINK_START_MARKER}\n${blocks.join("\n").trimEnd()}\n${LINK_END_MARKER}`;
}

/**
 * Updates README.md between TEAM-LINKS markers while preserving surrounding content.
 */
async function syncReadme(entries) {
  let readme;
  try {
    readme = await fs.readFile(README_PATH, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") {
      console.warn("[readme] README.md not found, skipping auto-sync.");
      return;
    }
    throw err;
  }

  const startIdx = readme.indexOf(LINK_START_MARKER);
  const endIdx = readme.indexOf(LINK_END_MARKER);

  if (startIdx === -1 || endIdx === -1 || endIdx < startIdx) {
    throw new Error(`Missing or malformed markers (${LINK_START_MARKER} ... ${LINK_END_MARKER}) in README.md`);
  }

  const replacement = buildReadmeTeamBlock(entries);
  const updated =
    readme.slice(0, startIdx) +
    replacement +
    readme.slice(endIdx + LINK_END_MARKER.length);

  if (updated !== readme) {
    await fs.writeFile(README_PATH, updated, "utf8");
    console.log("[readme] Updated native team tables in README.md.");
  } else {
    console.log("[readme] README.md team tables already up to date.");
  }
}

async function main() {
  await fs.mkdir(ASSETS_DIR, { recursive: true });
  await fs.rm(CARDS_DIR, { recursive: true, force: true });
  await fs.rm(AVATARS_DIR, { recursive: true, force: true });
  await fs.mkdir(AVATARS_DIR, { recursive: true });

  await Promise.all(
    [
      "hero.svg",
      "team-header.svg",
      "footer.svg",
      "hero-light.svg",
      "hero-dark.svg",
      "flow-light.svg",
      "flow-dark.svg",
      "team-light.svg",
      "team-dark.svg",
    ].map((f) => fs.rm(path.join(ASSETS_DIR, f), { force: true }))
  );

  const rawTeam = await fs.readFile(TEAM_PATH, "utf8");
  const config = JSON.parse(rawTeam);
  const activeMembers = (config.members || []).filter((m) => m.active === true);

  const management = activeMembers.filter((m) => normalizeStage(m.stage) === "management");
  const support = activeMembers.filter((m) => normalizeStage(m.stage) === "support");
  const engineering = activeMembers.filter((m) => normalizeStage(m.stage) === "engineering");
  const orderedMembers = [...management, ...engineering, ...support];

  const fonts = await loadFonts();
  const [flowSvg, crestSvg] = await Promise.all([buildFlowSvg(fonts), Promise.resolve(buildCrestSvg())]);

  await Promise.all([
    fs.writeFile(path.join(ASSETS_DIR, "flow.svg"), flowSvg, "utf8"),
    fs.writeFile(path.join(ASSETS_DIR, "crest.svg"), crestSvg, "utf8"),
  ]);

  let generatedInitialsCount = 0;
  const entries = await Promise.all(
    orderedMembers.map(async (member, idx) => {
      const stage = normalizeStage(member.stage);
      const localRel = await findLocalAvatarPath(member);
      let avatarSrc = localRel;

      if (!avatarSrc && member.username) {
        const cleanUser = member.username.trim().replace(/^@/, "");
        avatarSrc = `https://github.com/${encodeURIComponent(cleanUser)}.png?size=120`;
      }

      if (!avatarSrc) {
        const numStr = String(idx + 1).padStart(2, "0");
        const slug = toSafeSlug(member.name);
        const fileName = `${numStr}-${slug}.svg`;
        const svg = await buildInitialsAvatarSvg(member, fonts);
        await fs.writeFile(path.join(AVATARS_DIR, fileName), svg, "utf8");
        avatarSrc = `./assets/avatars/${fileName}`;
        generatedInitialsCount += 1;
      }

      return { member, stage, avatarSrc };
    })
  );

  await syncReadme(entries);

  console.log(
    `[done] Generated crest.svg, transparent flow.svg, and ${generatedInitialsCount} fallback avatar SVGs for ${orderedMembers.length} active members.`
  );
}

main().catch((err) => {
  console.error("[error]", err);
  process.exit(1);
});
