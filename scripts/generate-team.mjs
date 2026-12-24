import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import satori from "satori";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const ASSETS_DIR = path.join(ROOT_DIR, "assets");
const CARDS_DIR = path.join(ASSETS_DIR, "cards");
const LOCAL_IMG_DIR = path.join(ASSETS_DIR, "img");
const TEAM_PATH = path.join(ROOT_DIR, "team.json");
const README_PATH = path.join(ROOT_DIR, "README.md");

const SVG_WIDTH = 840;
const HALF_CARD_WIDTH = 414;
const LINK_START_MARKER = "<!-- TEAM-LINKS:START -->";
const LINK_END_MARKER = "<!-- TEAM-LINKS:END -->";

const LIGHT_THEME = {
  canvas: "#ffffff",
  card: "#ffffff",
  cardAlt: "#f6f8fa",
  border: "#d0d7de",
  innerBorder: "#cbd5e1",
  text: "#0f172a",
  muted: "#475569",
  subtle: "#475569",
  accent: "#c81e24",
  crestFill: "#0f172a",
  isoPlate: "#f8fafc",
  isoStroke: "#94a3b8",
  isoSideL: "#e2e8f0",
  isoSideR: "#cbd5e1",
  isoNode: "#ffffff",
  isoTrack: "#cbd5e1",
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
    { name: "Plus Jakarta Sans", weight: 400, file: path.join(pjsDir, "plus-jakarta-sans-latin-400-normal.woff") },
    { name: "Plus Jakarta Sans", weight: 600, file: path.join(pjsDir, "plus-jakarta-sans-latin-600-normal.woff") },
    { name: "Plus Jakarta Sans", weight: 700, file: path.join(pjsDir, "plus-jakarta-sans-latin-700-normal.woff") },
    { name: "Plus Jakarta Sans", weight: 800, file: path.join(pjsDir, "plus-jakarta-sans-latin-800-normal.woff") },
    { name: "JetBrains Mono", weight: 400, file: path.join(jbmDir, "jetbrains-mono-latin-400-normal.woff") },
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

/**
 * Reads an optional local company logo (assets/logo.png|jpg|webp) as Base64 Data URI.
 */
async function loadOptionalLogo() {
  const candidates = [
    { file: "logo.png", mime: "image/png" },
    { file: "logo.jpg", mime: "image/jpeg" },
    { file: "logo.jpeg", mime: "image/jpeg" },
    { file: "logo.webp", mime: "image/webp" },
  ];

  for (const item of candidates) {
    const fullPath = path.join(ASSETS_DIR, item.file);
    try {
      const data = await fs.readFile(fullPath);
      return `data:${item.mime};base64,${data.toString("base64")}`;
    } catch {
      // Optional logo not present; fall back to vector crest.
    }
  }
  return null;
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

function getImageMime(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === ".png") return "image/png";
  if (ext === ".webp") return "image/webp";
  if (ext === ".jpg" || ext === ".jpeg") return "image/jpeg";
  return null;
}

/**
 * Loads a local avatar from member.avatar or matches by name inside assets/img/.
 */
async function loadLocalAvatarDataUri(member) {
  const candidates = [];

  if (member.avatar && typeof member.avatar === "string") {
    const resolved = path.resolve(ROOT_DIR, member.avatar);
    if (resolved.startsWith(ROOT_DIR + path.sep)) {
      candidates.push(resolved);
    }
  } else if (!member.username) {
    const rawName = String(member.name || "").trim().toLowerCase();
    const slug = rawName.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const firstWord = rawName.split(/\s+/)[0]?.replace(/[^a-z0-9]/g, "") || "";
    const stems = [slug, firstWord].filter(Boolean);
    const exts = [".jpg", ".jpeg", ".png", ".webp"];

    for (const stem of stems) {
      for (const ext of exts) {
        candidates.push(path.join(LOCAL_IMG_DIR, `${stem}${ext}`));
      }
    }
  }

  for (const filePath of candidates) {
    const mime = getImageMime(filePath);
    if (!mime) continue;
    try {
      const buffer = await fs.readFile(filePath);
      if (buffer.length > 0) {
        return `data:${mime};base64,${buffer.toString("base64")}`;
      }
    } catch {
      // Candidate file does not exist; try next.
    }
  }
  return null;
}

/**
 * Derives clean 2-character initials, stripping optional placeholder labels.
 */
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
 * Resolves a member avatar Data URI: explicit/matched local asset first, else GitHub avatar.
 * Returns null when neither exists so the initials monogram fallback is rendered.
 */
async function resolveMemberAvatarDataUri(member) {
  const localUri = await loadLocalAvatarDataUri(member);
  if (localUri) {
    return localUri;
  }

  const username = member.username;
  if (!username || typeof username !== "string" || !username.trim()) {
    return null;
  }

  const cleanUser = username.trim().replace(/^@/, "");
  const url = `https://github.com/${encodeURIComponent(cleanUser)}.png?size=240`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 6000);

  try {
    const response = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent": "it-ma-dev-profile-generator",
        Accept: "image/png,image/jpeg,image/webp,image/*;q=0.8",
      },
    });

    if (!response.ok) {
      console.warn(`[avatar] ${cleanUser}: HTTP ${response.status}, using initials fallback.`);
      return null;
    }

    const contentType = response.headers.get("content-type") || "";
    if (!contentType.startsWith("image/")) {
      console.warn(`[avatar] ${cleanUser}: unexpected content-type "${contentType}", using fallback.`);
      return null;
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    if (buffer.length === 0) {
      return null;
    }

    const mime = contentType.split(";")[0].trim();
    return `data:${mime};base64,${buffer.toString("base64")}`;
  } catch (err) {
    console.warn(`[avatar] ${cleanUser}: ${err.name === "AbortError" ? "timeout" : err.message}, using fallback.`);
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Geometric Menara Agung M crest used when no custom logo image exists.
 */
function vectorCrest(theme) {
  return h(
    "svg",
    {
      width: 56,
      height: 56,
      viewBox: "0 0 64 64",
      fill: "none",
    },
    h("rect", {
      x: 2,
      y: 2,
      width: 60,
      height: 60,
      rx: 6,
      stroke: theme.border,
      strokeWidth: 1.5,
    }),
    h("path", {
      d: "M13 47V17H22L32 33L42 17H51V47H43.5V29.5L32 46.5L20.5 29.5V47H13Z",
      fill: theme.crestFill,
    }),
    h("path", {
      d: "M8 38C18 19 44 13 57 22C46 18 22 25 11 43L8 38Z",
      fill: theme.accent,
    })
  );
}

function normalizeStackGroups(coreStack) {
  if (Array.isArray(coreStack)) {
    return coreStack.length > 0 ? [{ label: "Core Stack", items: coreStack }] : [];
  }
  if (coreStack && typeof coreStack === "object") {
    return Object.entries(coreStack)
      .filter(([, items]) => Array.isArray(items) && items.length > 0)
      .map(([label, items]) => ({ label, items }));
  }
  return [];
}

/**
 * Builds the main white Header SVG including division overview and full Core Tech Stack.
 */
async function buildHeroSvg(config, activeCount, logoUri, theme, fonts) {
  const stackGroups = normalizeStackGroups(config.coreStack);
  const topRowHeight = 92;
  const overviewHeight = 76;
  const stackSectionHeight = stackGroups.length > 0 ? 18 + stackGroups.length * 34 : 0;
  const height = topRowHeight + overviewHeight + stackSectionHeight;

  const node = h(
    "div",
    {
      style: {
        width: SVG_WIDTH,
        height,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: theme.card,
        border: `1px solid ${theme.border}`,
        borderTop: `3px solid ${theme.accent}`,
        borderRadius: 6,
        padding: "18px 24px",
        fontFamily: "Plus Jakarta Sans",
      },
    },
    // Top identity bar
    h(
      "div",
      {
        style: {
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
        },
      },
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            gap: 16,
          },
        },
        logoUri
          ? h("img", {
              src: logoUri,
              width: 56,
              height: 56,
              style: {
                width: 56,
                height: 56,
                borderRadius: 6,
                objectFit: "contain",
              },
            })
          : vectorCrest(theme),
        h(
          "div",
          {
            style: {
              display: "flex",
              flexDirection: "column",
              gap: 3,
            },
          },
          h(
            "span",
            {
              style: {
                fontSize: 24,
                fontWeight: 800,
                letterSpacing: "-0.02em",
                color: theme.text,
              },
            },
            "Menara Agung"
          ),
          h(
            "span",
            {
              style: {
                fontSize: 13,
                fontWeight: 600,
                color: theme.muted,
              },
            },
            `${config.division} · ${config.location}`
          )
        )
      ),
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            alignItems: "flex-end",
            gap: 3,
            flexShrink: 0,
          },
        },
        h(
          "span",
          {
            style: {
              fontFamily: "JetBrains Mono",
              fontSize: 11,
              fontWeight: 600,
              color: theme.subtle,
            },
          },
          `${activeCount} active members · internal platforms`
        ),
        h(
          "span",
          {
            style: {
              fontFamily: "JetBrains Mono",
              fontSize: 11,
              fontWeight: 600,
              color: theme.accent,
            },
          },
          "menara-agung.com"
        )
      )
    ),
    // Division overview (kept inside the white container rather than bare dark Markdown text)
    h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          gap: 4,
          borderTop: `1px solid ${theme.border}`,
          paddingTop: 12,
        },
      },
      h(
        "span",
        {
          style: {
            fontSize: 12.5,
            lineHeight: 1.45,
            fontWeight: 400,
            color: theme.text,
          },
        },
        "Menara Agung Software Engineering Division is the internal technology and engineering team of PT Menara Agung, the official Main Dealer of Honda motorcycles for West Sumatra, based in Padang."
      ),
      h(
        "span",
        {
          style: {
            fontSize: 12,
            lineHeight: 1.4,
            fontWeight: 400,
            color: theme.muted,
          },
        },
        "Our division builds and maintains internal business systems and dealer operational tools across the regional network."
      )
    ),
    // Unified Core Tech Stack rows
    stackGroups.length > 0
      ? h(
          "div",
          {
            style: {
              display: "flex",
              flexDirection: "column",
              gap: 8,
              borderTop: `1px solid ${theme.border}`,
              paddingTop: 12,
            },
          },
          ...stackGroups.map((group) =>
            h(
              "div",
              {
                style: {
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 12,
                },
              },
              h(
                "span",
                {
                  style: {
                    fontFamily: "JetBrains Mono",
                    fontSize: 11,
                    fontWeight: 600,
                    color: theme.muted,
                    flexShrink: 0,
                  },
                },
                group.label
              ),
              h(
                "div",
                {
                  style: {
                    display: "flex",
                    flexWrap: "wrap",
                    justifyContent: "flex-end",
                    gap: 6,
                  },
                },
                ...group.items.map((item) =>
                  h(
                    "span",
                    {
                      style: {
                        fontFamily: "JetBrains Mono",
                        fontSize: 11,
                        fontWeight: 600,
                        color: theme.text,
                        backgroundColor: theme.cardAlt,
                        border: `1px solid ${theme.innerBorder}`,
                        borderRadius: 4,
                        padding: "3px 9px",
                      },
                    },
                    item
                  )
                )
              )
            )
          )
        )
      : null
  );

  return satori(node, { width: SVG_WIDTH, height, fonts });
}

/**
 * Builds the 3D Isometric Team Delivery Flow SVG (single focal motion element).
 */
async function buildFlowSvg(theme, fonts) {
  const height = 266;

  const node = h(
    "div",
    {
      style: {
        width: SVG_WIDTH,
        height,
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        backgroundColor: theme.card,
        border: `1px solid ${theme.border}`,
        borderRadius: 6,
        padding: "16px 24px 14px 24px",
        fontFamily: "Plus Jakarta Sans",
      },
    },
    h(
      "div",
      {
        style: {
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          borderBottom: `1px solid ${theme.border}`,
          paddingBottom: 10,
        },
      },
      h(
        "span",
        {
          style: {
            fontSize: 13,
            fontWeight: 700,
            color: theme.text,
          },
        },
        "Team Delivery Flow"
      ),
      h(
        "span",
        {
          style: {
            fontFamily: "JetBrains Mono",
            fontSize: 11,
            fontWeight: 600,
            color: theme.subtle,
          },
        },
        "3 functional units"
      )
    ),
    h(
      "div",
      {
        style: {
          display: "flex",
          alignItems: "flex-end",
          justifyContent: "space-between",
          paddingTop: 118,
          paddingLeft: 18,
          paddingRight: 18,
        },
      },
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", alignItems: "center", width: 210, gap: 2 } },
        h("span", { style: { fontSize: 12, fontWeight: 700, color: theme.text } }, "01 Management & Spec"),
        h("span", { style: { fontSize: 11, fontWeight: 600, color: theme.muted } }, "Strategy & Alignment")
      ),
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", alignItems: "center", width: 220, gap: 2 } },
        h("span", { style: { fontSize: 12, fontWeight: 700, color: theme.text } }, "02 Software Engineering"),
        h("span", { style: { fontSize: 11, fontWeight: 600, color: theme.muted } }, "Build, API & Code Review")
      ),
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", alignItems: "center", width: 210, gap: 2 } },
        h("span", { style: { fontSize: 12, fontWeight: 700, color: theme.text } }, "03 IT Support & Helpdesk"),
        h("span", { style: { fontSize: 11, fontWeight: 600, color: theme.muted } }, "Infrastructure & Reliability")
      )
    ),
    h(
      "div",
      {
        style: {
          display: "flex",
          justifyContent: "center",
          paddingTop: 4,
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
            color: theme.muted,
            backgroundColor: theme.card,
            border: `1px solid ${theme.innerBorder}`,
            borderRadius: 4,
            padding: "3px 12px",
          },
        },
        "Dealer Feedback Loop"
      )
    )
  );

  const baseSvg = await satori(node, { width: SVG_WIDTH, height, fonts });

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
    <g transform="translate(72,54)">
      <polygon points="85,10 165,46 85,82 5,46" fill="${theme.isoPlate}" stroke="${theme.isoStroke}" stroke-width="1.4"/>
      <polygon points="5,46 85,82 85,94 5,58" fill="${theme.isoSideL}" stroke="${theme.innerBorder}" stroke-width="1"/>
      <polygon points="165,46 85,82 85,94 165,58" fill="${theme.isoSideR}" stroke="${theme.isoStroke}" stroke-width="1"/>
      <polygon points="85,22 122,39 85,56 48,39" fill="${theme.accent}" fill-opacity="0.18" stroke="${theme.accent}" stroke-width="1.3"/>
      <circle cx="85" cy="39" r="3.5" fill="${theme.accent}"/>
    </g>

    <path d="M 244 100 L 322 100" stroke="${theme.isoTrack}" stroke-width="2" fill="none"/>
    <path d="M 244 100 L 322 100" stroke="${theme.accent}" stroke-width="2.2" fill="none" class="ma-pulse"/>
    <polygon points="325,100 317,96 317,104" fill="${theme.accent}"/>

    <g transform="translate(325,46)">
      <polygon points="95,12 185,54 95,96 5,54" fill="${theme.isoPlate}" stroke="${theme.isoStroke}" stroke-width="1.4"/>
      <polygon points="5,54 95,96 95,110 5,68" fill="${theme.isoSideL}" stroke="${theme.innerBorder}" stroke-width="1"/>
      <polygon points="185,54 95,96 95,110 185,68" fill="${theme.isoSideR}" stroke="${theme.isoStroke}" stroke-width="1"/>
      <polygon points="95,38 134,56 95,74 56,56" fill="${theme.isoNode}" stroke="${theme.isoStroke}" stroke-width="1.1"/>
      <polygon points="95,21 134,39 95,57 56,39" fill="${theme.isoNode}" stroke="${theme.accent}" stroke-width="1.3"/>
      <circle cx="84" cy="39" r="2.5" fill="${theme.accent}"/>
      <circle cx="106" cy="39" r="2.5" fill="${theme.muted}"/>
    </g>

    <path d="M 516 100 L 594 100" stroke="${theme.isoTrack}" stroke-width="2" fill="none"/>
    <path d="M 516 100 L 594 100" stroke="${theme.accent}" stroke-width="2.2" fill="none" class="ma-pulse"/>
    <polygon points="597,100 589,96 589,104" fill="${theme.accent}"/>

    <g transform="translate(598,54)">
      <polygon points="85,10 165,46 85,82 5,46" fill="${theme.isoPlate}" stroke="${theme.isoStroke}" stroke-width="1.4"/>
      <polygon points="5,46 85,82 85,94 5,58" fill="${theme.isoSideL}" stroke="${theme.innerBorder}" stroke-width="1"/>
      <polygon points="165,46 85,82 85,94 165,58" fill="${theme.isoSideR}" stroke="${theme.isoStroke}" stroke-width="1"/>
      <polygon points="64,38 84,48 64,58 44,48" fill="${theme.isoNode}" stroke="${theme.isoStroke}" stroke-width="1.1"/>
      <polygon points="106,38 126,48 106,58 86,48" fill="${theme.isoNode}" stroke="${theme.accent}" stroke-width="1.3"/>
    </g>

    <path d="M 683 216 L 683 238 L 512 238" stroke="${theme.isoTrack}" stroke-width="1.4" fill="none"/>
    <path d="M 683 216 L 683 238 L 512 238" stroke="${theme.accent}" stroke-width="1.8" fill="none" class="ma-pulse-loop"/>
    <path d="M 328 238 L 157 238 L 157 219" stroke="${theme.isoTrack}" stroke-width="1.4" fill="none"/>
    <path d="M 328 238 L 157 238 L 157 219" stroke="${theme.accent}" stroke-width="1.8" fill="none" class="ma-pulse-loop"/>
    <polygon points="157,214 153,221 161,221" fill="${theme.accent}"/>
  </g>
`;

  return baseSvg.replace("</svg>", `${isometricOverlay}</svg>`);
}

/**
 * Builds a clean white section strip SVG so section headings match the white card containers.
 */
async function buildSectionStripSvg(title, subtitle, theme, fonts, isPrimary = false) {
  const height = isPrimary ? 46 : 38;
  const node = h(
    "div",
    {
      style: {
        width: SVG_WIDTH,
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        backgroundColor: isPrimary ? theme.card : theme.cardAlt,
        border: `1px solid ${theme.border}`,
        borderRadius: 6,
        padding: isPrimary ? "0 20px" : "0 16px",
        fontFamily: "Plus Jakarta Sans",
      },
    },
    h(
      "span",
      {
        style: {
          fontSize: isPrimary ? 14 : 12,
          fontWeight: 700,
          color: theme.text,
        },
      },
      title
    ),
    h(
      "span",
      {
        style: {
          fontFamily: "JetBrains Mono",
          fontSize: 11,
          fontWeight: 600,
          color: theme.muted,
        },
      },
      subtitle
    )
  );

  return satori(node, { width: SVG_WIDTH, height, fonts });
}

/**
 * Builds a white footer note SVG card so the private-repo notice also sits on a white surface.
 */
async function buildFooterSvg(theme, fonts) {
  const height = 52;
  const node = h(
    "div",
    {
      style: {
        width: SVG_WIDTH,
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 16,
        backgroundColor: theme.card,
        border: `1px solid ${theme.border}`,
        borderRadius: 6,
        padding: "0 20px",
        fontFamily: "Plus Jakarta Sans",
      },
    },
    h(
      "div",
      {
        style: {
          display: "flex",
          alignItems: "center",
          gap: 10,
        },
      },
      h(
        "span",
        {
          style: {
            fontFamily: "JetBrains Mono",
            fontSize: 11,
            fontWeight: 700,
            color: theme.text,
            backgroundColor: theme.cardAlt,
            border: `1px solid ${theme.innerBorder}`,
            borderRadius: 4,
            padding: "2px 8px",
          },
        },
        "Note"
      ),
      h(
        "span",
        {
          style: {
            fontSize: 12,
            color: theme.muted,
          },
        },
        "All internal product source code, operational systems, and private repositories belong to PT Menara Agung."
      )
    ),
    h(
      "span",
      {
        style: {
          fontFamily: "JetBrains Mono",
          fontSize: 11,
          fontWeight: 600,
          color: theme.accent,
          flexShrink: 0,
        },
      },
      "menara-agung.com"
    )
  );

  return satori(node, { width: SVG_WIDTH, height, fonts });
}

/**
 * Renders an avatar box (Base64 photo if available, crisp initials monogram otherwise).
 */
function avatarBox(member, avatarUri, theme, size = 48) {
  if (avatarUri) {
    return h("img", {
      src: avatarUri,
      width: size,
      height: size,
      style: {
        width: size,
        height: size,
        borderRadius: 6,
        border: `1px solid ${theme.innerBorder}`,
        objectFit: "cover",
        flexShrink: 0,
      },
    });
  }

  return h(
    "div",
    {
      style: {
        width: size,
        height: size,
        borderRadius: 6,
        backgroundColor: theme.cardAlt,
        border: `1px solid ${theme.innerBorder}`,
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontFamily: "JetBrains Mono",
        fontSize: 14,
        fontWeight: 700,
        color: theme.text,
        flexShrink: 0,
      },
    },
    getInitials(member.name)
  );
}

/**
 * Builds an individual standalone SVG card for one team member.
 */
async function buildMemberCardSvg(member, indexLabel, avatarUri, isFullWidth, theme, fonts) {
  const width = isFullWidth ? SVG_WIDTH : HALF_CARD_WIDTH;
  const height = isFullWidth ? 80 : 92;
  const handleText = member.username ? `@${member.username.replace(/^@/, "")}` : null;
  const roleTag = member.tag || member.role || "Engineer";
  const detailParts = [member.role, member.focus].filter(Boolean);

  if (!handleText && isFullWidth) {
    detailParts.push("Internal");
  }

  const node = h(
    "div",
    {
      style: {
        width,
        height,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        gap: 12,
        backgroundColor: theme.card,
        border: `1px solid ${theme.border}`,
        borderRadius: 6,
        padding: isFullWidth ? "14px 18px" : "12px 14px",
        fontFamily: "Plus Jakarta Sans",
      },
    },
    h(
      "div",
      {
        style: {
          display: "flex",
          alignItems: "center",
          gap: 12,
          flex: 1,
          minWidth: 0,
        },
      },
      avatarBox(member, avatarUri, theme, isFullWidth ? 48 : 46),
      h(
        "div",
        {
          style: {
            display: "flex",
            flexDirection: "column",
            flex: 1,
            minWidth: 0,
            gap: 2,
          },
        },
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              justifyContent: "space-between",
              gap: 8,
            },
          },
          h(
            "div",
            {
              style: {
                display: "flex",
                alignItems: "center",
                gap: 6,
                minWidth: 0,
              },
            },
            h(
              "span",
              {
                style: {
                  fontFamily: "JetBrains Mono",
                  fontSize: 11,
                  fontWeight: 600,
                  color: theme.subtle,
                },
              },
              indexLabel
            ),
            handleText
              ? h(
                  "span",
                  {
                    style: {
                      fontFamily: "JetBrains Mono",
                      fontSize: 11,
                      fontWeight: 700,
                      color: theme.text,
                    },
                  },
                  handleText
                )
              : h(
                  "span",
                  {
                    style: {
                      fontFamily: "JetBrains Mono",
                      fontSize: 11,
                      fontWeight: 600,
                      color: theme.muted,
                    },
                  },
                  "internal"
                )
          ),
          !isFullWidth
            ? h(
                "span",
                {
                  style: {
                    fontFamily: "JetBrains Mono",
                    fontSize: 11,
                    fontWeight: 600,
                    color: theme.muted,
                    backgroundColor: theme.cardAlt,
                    border: `1px solid ${theme.innerBorder}`,
                    borderRadius: 4,
                    padding: "2px 7px",
                    flexShrink: 0,
                  },
                },
                roleTag
              )
            : null
        ),
        h(
          "span",
          {
            style: {
              fontSize: isFullWidth ? 14 : 13,
              fontWeight: 700,
              color: theme.text,
              marginTop: 1,
            },
          },
          member.name
        ),
        h(
          "span",
          {
            style: {
              fontSize: 11,
              lineHeight: 1.3,
              fontWeight: 400,
              color: theme.muted,
            },
          },
          detailParts.join(" · ")
        )
      )
    ),
    isFullWidth
      ? h(
          "span",
          {
            style: {
              fontFamily: "JetBrains Mono",
              fontSize: 11,
              fontWeight: 600,
              color: theme.muted,
              backgroundColor: theme.cardAlt,
              border: `1px solid ${theme.innerBorder}`,
              borderRadius: 4,
              padding: "4px 10px",
              flexShrink: 0,
            },
          },
          roleTag
        )
      : null
  );

  return satori(node, { width, height, fonts });
}

/**
 * Wraps a light-mode card SVG inside a clickable GitHub profile link when username exists.
 */
function renderCardHtml(cardMeta) {
  const widthAttr = cardMeta.isFullWidth ? "100%" : "408";
  const img = `<img src="./assets/cards/${cardMeta.file}" width="${widthAttr}" alt="${cardMeta.member.name}" />`;

  if (cardMeta.member.username) {
    const cleanUser = encodeURIComponent(cardMeta.member.username.trim().replace(/^@/, ""));
    return `<a href="https://github.com/${cleanUser}">${img}</a>`;
  }

  return img;
}

/**
 * Builds the clickable per-member cards markup with white SVG section headers.
 */
function buildReadmeCardsBlock(cardEntries) {
  const groups = [
    { key: "management", headerFile: "header-management.svg", title: "Management" },
    { key: "engineering", headerFile: "header-engineering.svg", title: "Software Engineering" },
    { key: "support", headerFile: "header-support.svg", title: "IT Support & Helpdesk" },
  ];

  const blocks = [];
  for (const group of groups) {
    const items = cardEntries.filter((entry) => entry.stage === group.key);
    if (items.length === 0) continue;

    blocks.push(`<img src="./assets/cards/${group.headerFile}" width="100%" alt="${group.title} (${items.length})" />`);
    blocks.push("");
    if (group.key === "engineering") {
      blocks.push(`<p>\n${items.map(renderCardHtml).join("\n")}\n</p>`);
    } else {
      blocks.push(items.map(renderCardHtml).join("\n\n"));
    }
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
async function syncReadme(cardEntries) {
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

  const replacement = buildReadmeCardsBlock(cardEntries);
  const updated =
    readme.slice(0, startIdx) +
    replacement +
    readme.slice(endIdx + LINK_END_MARKER.length);

  if (updated !== readme) {
    await fs.writeFile(README_PATH, updated, "utf8");
    console.log("[readme] Updated clickable member cards block in README.md.");
  } else {
    console.log("[readme] README.md member cards already up to date.");
  }
}

async function main() {
  await fs.mkdir(ASSETS_DIR, { recursive: true });
  await fs.rm(CARDS_DIR, { recursive: true, force: true });
  await fs.mkdir(CARDS_DIR, { recursive: true });

  await Promise.all(
    ["hero-light.svg", "hero-dark.svg", "flow-light.svg", "flow-dark.svg", "team-light.svg", "team-dark.svg"].map((f) =>
      fs.rm(path.join(ASSETS_DIR, f), { force: true })
    )
  );

  const rawTeam = await fs.readFile(TEAM_PATH, "utf8");
  const config = JSON.parse(rawTeam);
  const activeMembers = (config.members || []).filter((m) => m.active === true);

  const management = activeMembers.filter((m) => normalizeStage(m.stage) === "management");
  const support = activeMembers.filter((m) => normalizeStage(m.stage) === "support");
  const engineering = activeMembers.filter((m) => normalizeStage(m.stage) === "engineering");
  const orderedMembers = [...management, ...engineering, ...support];

  const [fonts, logoUri] = await Promise.all([loadFonts(), loadOptionalLogo()]);

  const avatarEntries = await Promise.all(
    orderedMembers.map(async (member) => [member, await resolveMemberAvatarDataUri(member)])
  );
  const avatarMap = new Map(avatarEntries);

  const [heroSvg, flowSvg, teamHeaderSvg, footerSvg, mgmtStrip, engStrip, supStrip] = await Promise.all([
    buildHeroSvg(config, activeMembers.length, logoUri, LIGHT_THEME, fonts),
    buildFlowSvg(LIGHT_THEME, fonts),
    buildSectionStripSvg("Engineering Team", "Click a card to open GitHub profile", LIGHT_THEME, fonts, true),
    buildFooterSvg(LIGHT_THEME, fonts),
    buildSectionStripSvg(`Management (${management.length})`, "IT Leadership", LIGHT_THEME, fonts, false),
    buildSectionStripSvg(`Software Engineering (${engineering.length})`, "Web, Mobile & DevOps", LIGHT_THEME, fonts, false),
    buildSectionStripSvg(`IT Support & Helpdesk (${support.length})`, "Infrastructure & Operations", LIGHT_THEME, fonts, false),
  ]);

  await Promise.all([
    fs.writeFile(path.join(ASSETS_DIR, "hero.svg"), heroSvg, "utf8"),
    fs.writeFile(path.join(ASSETS_DIR, "flow.svg"), flowSvg, "utf8"),
    fs.writeFile(path.join(ASSETS_DIR, "team-header.svg"), teamHeaderSvg, "utf8"),
    fs.writeFile(path.join(ASSETS_DIR, "footer.svg"), footerSvg, "utf8"),
    fs.writeFile(path.join(CARDS_DIR, "header-management.svg"), mgmtStrip, "utf8"),
    fs.writeFile(path.join(CARDS_DIR, "header-engineering.svg"), engStrip, "utf8"),
    fs.writeFile(path.join(CARDS_DIR, "header-support.svg"), supStrip, "utf8"),
  ]);

  const cardEntries = await Promise.all(
    orderedMembers.map(async (member, idx) => {
      const stage = normalizeStage(member.stage);
      const isFullWidth = stage !== "engineering";
      const numStr = String(idx + 1).padStart(2, "0");
      const slug = toSafeSlug(member.username || member.name);
      const file = `${numStr}-${slug}.svg`;
      const avatarUri = avatarMap.get(member);

      const svg = await buildMemberCardSvg(member, `#${numStr}`, avatarUri, isFullWidth, LIGHT_THEME, fonts);
      await fs.writeFile(path.join(CARDS_DIR, file), svg, "utf8");

      return { member, stage, isFullWidth, file };
    })
  );

  await syncReadme(cardEntries);

  console.log(
    `[done] Generated unified white SVGs (hero, flow, team-header, footer, 3 unit headers, ${cardEntries.length} clickable cards).`
  );
}

main().catch((err) => {
  console.error("[error]", err);
  process.exit(1);
});
