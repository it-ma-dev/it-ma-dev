import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import satori from "satori";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const ASSETS_DIR = path.join(ROOT_DIR, "assets");
const LOCAL_IMG_DIR = path.join(ASSETS_DIR, "img");
const TEAM_PATH = path.join(ROOT_DIR, "team.json");
const README_PATH = path.join(ROOT_DIR, "README.md");

const SVG_WIDTH = 840;
const LINK_START_MARKER = "<!-- TEAM-LINKS:START -->";
const LINK_END_MARKER = "<!-- TEAM-LINKS:END -->";

const THEMES = {
  light: {
    canvas: "#f8fafc",
    card: "#ffffff",
    cardAlt: "#f1f5f9",
    border: "#dce2ec",
    innerBorder: "#cbd5e1",
    text: "#0f172a",
    muted: "#475569",
    subtle: "#64748b",
    accent: "#c81e24",
    crestFill: "#0f172a",
    isoPlate: "#f1f5f9",
    isoStroke: "#94a3b8",
    isoSideL: "#e2e8f0",
    isoSideR: "#cbd5e1",
    isoNode: "#ffffff",
    isoTrack: "#cbd5e1",
  },
  dark: {
    canvas: "#0a0c10",
    card: "#12151c",
    cardAlt: "#1b202b",
    border: "#262b36",
    innerBorder: "#30363d",
    text: "#f0f6fc",
    muted: "#94a3b8",
    subtle: "#7d8590",
    accent: "#c81e24",
    crestFill: "#f0f6fc",
    isoPlate: "#1b212c",
    isoStroke: "#3b4354",
    isoSideL: "#131820",
    isoSideR: "#0f131a",
    isoNode: "#232a38",
    isoTrack: "#30363d",
  },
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
  if (value.includes("support") || value === "ops" || value.includes("field ops")) {
    return "support";
  }
  return "engineering";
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
 * Renders the 4 tactical corner bracket accents inside a container.
 */
function cornerBrackets(color, size = 10, thickness = 2) {
  return [
    h("div", {
      style: {
        position: "absolute",
        top: 0,
        left: 0,
        width: size,
        height: size,
        borderTop: `${thickness}px solid ${color}`,
        borderLeft: `${thickness}px solid ${color}`,
      },
    }),
    h("div", {
      style: {
        position: "absolute",
        top: 0,
        right: 0,
        width: size,
        height: size,
        borderTop: `${thickness}px solid ${color}`,
        borderRight: `${thickness}px solid ${color}`,
      },
    }),
    h("div", {
      style: {
        position: "absolute",
        bottom: 0,
        left: 0,
        width: size,
        height: size,
        borderBottom: `${thickness}px solid ${color}`,
        borderLeft: `${thickness}px solid ${color}`,
      },
    }),
    h("div", {
      style: {
        position: "absolute",
        bottom: 0,
        right: 0,
        width: size,
        height: size,
        borderBottom: `${thickness}px solid ${color}`,
        borderRight: `${thickness}px solid ${color}`,
      },
    }),
  ];
}

/**
 * Geometric Menara Agung M crest used when no custom logo image exists.
 */
function vectorCrest(theme) {
  return h(
    "svg",
    {
      width: 64,
      height: 64,
      viewBox: "0 0 64 64",
      fill: "none",
    },
    h("rect", {
      x: 2,
      y: 2,
      width: 60,
      height: 60,
      rx: 6,
      stroke: theme.accent,
      strokeWidth: 1.5,
      strokeOpacity: 0.4,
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

/**
 * Builds the Esports-inspired Team Crest Header SVG via Satori.
 */
async function buildHeroSvg(config, activeCount, logoUri, theme, fonts) {
  const stackItems = config.coreStack || [];
  const rowsEstimate = Math.max(1, Math.ceil(stackItems.join("  ").length / 32));
  const height = 144 + (rowsEstimate > 1 ? (rowsEstimate - 1) * 26 : 0);

  const node = h(
    "div",
    {
      style: {
        width: SVG_WIDTH,
        height,
        display: "flex",
        backgroundColor: theme.canvas,
        padding: 12,
        fontFamily: "Plus Jakarta Sans",
      },
    },
    h(
      "div",
      {
        style: {
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 16,
          backgroundColor: theme.card,
          border: `1px solid ${theme.border}`,
          borderRadius: 4,
          padding: "20px 26px",
        },
      },
      ...cornerBrackets(theme.accent, 11, 2),
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            gap: 18,
            flexShrink: 0,
          },
        },
        logoUri
          ? h("img", {
              src: logoUri,
              width: 64,
              height: 64,
              style: {
                width: 64,
                height: 64,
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
              gap: 4,
            },
          },
          h(
            "span",
            {
              style: {
                fontFamily: "JetBrains Mono",
                fontSize: 11,
                fontWeight: 700,
                letterSpacing: "0.14em",
                color: theme.accent,
              },
            },
            "IT-MA-DEV // OFFICIAL ROSTER"
          ),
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
            "MENARA AGUNG"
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
            `${config.division} // ${config.location}`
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
            justifyContent: "center",
            gap: 10,
            maxWidth: 320,
            flexShrink: 1,
          },
        },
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
          ...stackItems.map((item) =>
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
                  padding: "4px 9px",
                },
              },
              item
            )
          )
        ),
        h(
          "span",
          {
            style: {
              fontFamily: "JetBrains Mono",
              fontSize: 11,
              fontWeight: 600,
              letterSpacing: "0.06em",
              color: theme.subtle,
            },
          },
          `${activeCount} ACTIVE ROSTER · INTERNAL SYSTEMS`
        )
      )
    )
  );

  return satori(node, { width: SVG_WIDTH, height, fonts });
}

/**
 * Builds the 3D Isometric Tactical Delivery Playbook SVG.
 * Uses Satori for crisp font-path labels and injects animated isometric vectors.
 */
async function buildFlowSvg(theme, fonts) {
  const height = 286;

  const node = h(
    "div",
    {
      style: {
        width: SVG_WIDTH,
        height,
        display: "flex",
        backgroundColor: theme.canvas,
        padding: 12,
        fontFamily: "Plus Jakarta Sans",
      },
    },
    h(
      "div",
      {
        style: {
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          backgroundColor: theme.card,
          border: `1px solid ${theme.border}`,
          borderRadius: 4,
          padding: "16px 24px 14px 24px",
        },
      },
      ...cornerBrackets(theme.accent, 9, 2),
      // Top section bar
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
              letterSpacing: "0.08em",
              color: theme.text,
            },
          },
          "01 / TACTICAL DELIVERY PLAYBOOK"
        ),
        h(
          "span",
          {
            style: {
              fontFamily: "JetBrains Mono",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: theme.accent,
            },
          },
          "ANIMATED VECTOR FLOW"
        )
      ),
      // Station labels placed cleanly below the injected 3D isometric graphics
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
          h("span", { style: { fontSize: 12, fontWeight: 700, color: theme.text } }, "01 STRATEGY & SPEC"),
          h("span", { style: { fontSize: 11, fontWeight: 600, color: theme.muted } }, "Management & Alignment")
        ),
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", alignItems: "center", width: 220, gap: 2 } },
          h("span", { style: { fontSize: 12, fontWeight: 700, color: theme.text } }, "02 ENGINEERING SQUAD"),
          h("span", { style: { fontSize: 11, fontWeight: 600, color: theme.muted } }, "Build, API & Code Review")
        ),
        h(
          "div",
          { style: { display: "flex", flexDirection: "column", alignItems: "center", width: 210, gap: 2 } },
          h("span", { style: { fontSize: 12, fontWeight: 700, color: theme.text } }, "03 RELEASE & OPS"),
          h("span", { style: { fontSize: 11, fontWeight: 600, color: theme.muted } }, "IT Support & Reliability")
        )
      ),
      // Bottom feedback loop bar label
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
              fontSize: 10,
              fontWeight: 600,
              letterSpacing: "0.1em",
              color: theme.muted,
              backgroundColor: theme.card,
              border: `1px solid ${theme.innerBorder}`,
              borderRadius: 3,
              padding: "3px 12px",
            },
          },
          "CONTINUOUS DEALER FEEDBACK LOOP"
        )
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
      animation: maFlowPulse 1.3s linear infinite;
    }
    .ma-pulse-loop {
      stroke-dasharray: 5 11;
      animation: maFlowPulse 2.4s linear infinite;
    }
  </style>
  <g id="isometric-flow-scene">
    <!-- Station 1: Strategy & Spec -->
    <g transform="translate(72,62)">
      <polygon points="85,10 165,46 85,82 5,46" fill="${theme.isoPlate}" stroke="${theme.isoStroke}" stroke-width="1.4"/>
      <polygon points="5,46 85,82 85,94 5,58" fill="${theme.isoSideL}" stroke="${theme.innerBorder}" stroke-width="1"/>
      <polygon points="165,46 85,82 85,94 165,58" fill="${theme.isoSideR}" stroke="${theme.isoStroke}" stroke-width="1"/>
      <polygon points="85,22 122,39 85,56 48,39" fill="${theme.accent}" fill-opacity="0.2" stroke="${theme.accent}" stroke-width="1.3"/>
      <circle cx="85" cy="39" r="3.5" fill="${theme.accent}"/>
    </g>

    <!-- Connector 1 -> 2 -->
    <path d="M 244 108 L 322 108" stroke="${theme.isoTrack}" stroke-width="2" fill="none"/>
    <path d="M 244 108 L 322 108" stroke="${theme.accent}" stroke-width="2.5" fill="none" class="ma-pulse"/>
    <polygon points="325,108 317,104 317,112" fill="${theme.accent}"/>

    <!-- Station 2: Engineering Squad (dual layer) -->
    <g transform="translate(325,54)">
      <polygon points="95,12 185,54 95,96 5,54" fill="${theme.isoPlate}" stroke="${theme.isoStroke}" stroke-width="1.4"/>
      <polygon points="5,54 95,96 95,110 5,68" fill="${theme.isoSideL}" stroke="${theme.innerBorder}" stroke-width="1"/>
      <polygon points="185,54 95,96 95,110 185,68" fill="${theme.isoSideR}" stroke="${theme.isoStroke}" stroke-width="1"/>
      <polygon points="95,38 134,56 95,74 56,56" fill="${theme.isoNode}" stroke="${theme.isoStroke}" stroke-width="1.1"/>
      <polygon points="95,21 134,39 95,57 56,39" fill="${theme.isoNode}" stroke="${theme.accent}" stroke-width="1.3"/>
      <circle cx="84" cy="39" r="2.5" fill="${theme.accent}"/>
      <circle cx="106" cy="39" r="2.5" fill="${theme.muted}"/>
    </g>

    <!-- Connector 2 -> 3 -->
    <path d="M 516 108 L 594 108" stroke="${theme.isoTrack}" stroke-width="2" fill="none"/>
    <path d="M 516 108 L 594 108" stroke="${theme.accent}" stroke-width="2.5" fill="none" class="ma-pulse"/>
    <polygon points="597,108 589,104 589,112" fill="${theme.accent}"/>

    <!-- Station 3: Release & Ops -->
    <g transform="translate(598,62)">
      <polygon points="85,10 165,46 85,82 5,46" fill="${theme.isoPlate}" stroke="${theme.isoStroke}" stroke-width="1.4"/>
      <polygon points="5,46 85,82 85,94 5,58" fill="${theme.isoSideL}" stroke="${theme.innerBorder}" stroke-width="1"/>
      <polygon points="165,46 85,82 85,94 165,58" fill="${theme.isoSideR}" stroke="${theme.isoStroke}" stroke-width="1"/>
      <polygon points="64,38 84,48 64,58 44,48" fill="${theme.isoNode}" stroke="${theme.isoStroke}" stroke-width="1.1"/>
      <polygon points="106,38 126,48 106,58 86,48" fill="${theme.isoNode}" stroke="${theme.accent}" stroke-width="1.3"/>
    </g>

    <!-- Continuous feedback return line (split cleanly around badge) -->
    <path d="M 683 226 L 683 248 L 548 248" stroke="${theme.isoTrack}" stroke-width="1.4" fill="none"/>
    <path d="M 683 226 L 683 248 L 548 248" stroke="${theme.accent}" stroke-width="1.8" fill="none" class="ma-pulse-loop"/>
    <path d="M 292 248 L 157 248 L 157 227" stroke="${theme.isoTrack}" stroke-width="1.4" fill="none"/>
    <path d="M 292 248 L 157 248 L 157 227" stroke="${theme.accent}" stroke-width="1.8" fill="none" class="ma-pulse-loop"/>
    <polygon points="157,223 153,230 161,230" fill="${theme.accent}"/>
  </g>
`;

  // Inject isometric scene right after the top container rects so label badges render cleanly above the loop line
  return baseSvg.replace("</svg>", `${isometricOverlay}</svg>`);
}

/**
 * Renders an avatar box (Base64 photo if available, crisp initials monogram otherwise).
 */
function avatarBox(member, avatarUri, theme, size = 46) {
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
 * Renders a full-width stage card (used for Head Coach / Management & Technical Ops).
 */
function fullWidthCard(member, indexLabel, avatarUri, theme) {
  const handleText = member.username ? `@${member.username.replace(/^@/, "")}` : null;
  const subParts = [member.role, member.focus].filter(Boolean);
  if (!handleText) {
    subParts.push("Non-GitHub");
  }

  return h(
    "div",
    {
      style: {
        position: "relative",
        width: "100%",
        height: 76,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        backgroundColor: theme.card,
        border: `1px solid ${theme.border}`,
        borderRadius: 4,
        padding: "12px 16px",
      },
    },
    h("div", {
      style: {
        position: "absolute",
        top: 0,
        left: 0,
        width: 8,
        height: 8,
        borderTop: `2px solid ${theme.accent}`,
        borderLeft: `2px solid ${theme.accent}`,
      },
    }),
    h(
      "div",
      {
        style: {
          display: "flex",
          alignItems: "center",
          gap: 14,
        },
      },
      avatarBox(member, avatarUri, theme, 48),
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
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              gap: 8,
            },
          },
          h(
            "span",
            {
              style: {
                fontFamily: "JetBrains Mono",
                fontSize: 12,
                fontWeight: 700,
                color: theme.accent,
              },
            },
            indexLabel
          ),
          h(
            "span",
            {
              style: {
                fontSize: 14,
                fontWeight: 700,
                color: theme.text,
              },
            },
            member.name
          ),
          handleText
            ? h(
                "span",
                {
                  style: {
                    fontFamily: "JetBrains Mono",
                    fontSize: 11,
                    fontWeight: 600,
                    color: theme.muted,
                  },
                },
                handleText
              )
            : null
        ),
        h(
          "span",
          {
            style: {
              fontSize: 12,
              fontWeight: 400,
              color: theme.muted,
            },
          },
          subParts.join(" · ")
        )
      )
    ),
    h(
      "div",
      {
        style: {
          display: "flex",
          fontFamily: "JetBrains Mono",
          fontSize: 10,
          fontWeight: 700,
          letterSpacing: "0.06em",
          color: theme.muted,
          border: `1px solid ${theme.innerBorder}`,
          borderRadius: 3,
          padding: "4px 8px",
        },
      },
      member.tag || member.role.toUpperCase()
    )
  );
}

/**
 * Renders a half-width player card inside the 2-column Active Engineering Roster.
 */
function gridPlayerCard(member, indexLabel, avatarUri, theme, cardWidth) {
  const handleText = member.username ? `@${member.username.replace(/^@/, "")}` : "internal";
  const roleTag = (member.tag || member.role || "ENGINEER").toUpperCase();

  return h(
    "div",
    {
      style: {
        position: "relative",
        width: cardWidth,
        height: 96,
        display: "flex",
        alignItems: "center",
        gap: 12,
        backgroundColor: theme.card,
        border: `1px solid ${theme.border}`,
        borderRadius: 4,
        padding: "12px 14px",
      },
    },
    h("div", {
      style: {
        position: "absolute",
        top: 0,
        left: 0,
        width: 8,
        height: 8,
        borderTop: `2px solid ${theme.accent}`,
        borderLeft: `2px solid ${theme.accent}`,
      },
    }),
    avatarBox(member, avatarUri, theme, 48),
    h(
      "div",
      {
        style: {
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minWidth: 0,
          gap: 3,
        },
      },
      h(
        "div",
        {
          style: {
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 6,
          },
        },
        h(
          "div",
          {
            style: {
              display: "flex",
              alignItems: "center",
              gap: 6,
            },
          },
          h(
            "span",
            {
              style: {
                fontFamily: "JetBrains Mono",
                fontSize: 11,
                fontWeight: 700,
                color: theme.accent,
              },
            },
            indexLabel
          ),
          h(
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
        ),
        h(
          "span",
          {
            style: {
              fontFamily: "JetBrains Mono",
              fontSize: 10,
              fontWeight: 600,
              color: theme.muted,
              border: `1px solid ${theme.innerBorder}`,
              borderRadius: 3,
              padding: "2px 6px",
              flexShrink: 0,
            },
          },
          roleTag
        )
      ),
      h(
        "span",
        {
          style: {
            fontSize: 13,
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
            fontSize: 10.5,
            lineHeight: 1.35,
            fontWeight: 400,
            color: theme.muted,
          },
        },
        [member.role, member.focus].filter(Boolean).join(" · ")
      )
    )
  );
}

/**
 * Closing summary cell rendered when the 2-column engineering roster has an odd count.
 */
function squadSummaryCard(engCount, stackCount, theme, cardWidth) {
  return h(
    "div",
    {
      style: {
        width: cardWidth,
        height: 96,
        display: "flex",
        alignItems: "center",
        justifyContent: "space-between",
        backgroundColor: theme.card,
        border: `1px solid ${theme.border}`,
        borderRadius: 4,
        padding: "12px 16px",
      },
    },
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
            fontFamily: "JetBrains Mono",
            fontSize: 11,
            fontWeight: 700,
            color: theme.accent,
          },
        },
        "SQUAD SUMMARY"
      ),
      h(
        "span",
        {
          style: {
            fontSize: 12,
            fontWeight: 700,
            color: theme.text,
          },
        },
        `${engCount} Active Engineers · ${stackCount} Core Stacks`
      ),
      h(
        "span",
        {
          style: {
            fontSize: 11,
            color: theme.muted,
          },
        },
        "Auto-synced from team.json"
      )
    ),
    h(
      "span",
      {
        style: {
          fontFamily: "JetBrains Mono",
          fontSize: 10,
          fontWeight: 700,
          color: theme.muted,
          border: `1px solid ${theme.innerBorder}`,
          borderRadius: 3,
          padding: "4px 8px",
        },
      },
      "AUTO SYNC"
    )
  );
}

/**
 * Builds the dynamic-height Starting Roster SVG via Satori.
 */
async function buildTeamSvg(config, orderedGroups, avatarMap, theme, fonts) {
  const { management, engineering, support, totalActive } = orderedGroups;
  const outerPad = 12;
  const innerPadX = 24;
  const innerPadY = 20;
  const headerBarHeight = 32;
  const stageLabelHeight = 18;
  const fullCardHeight = 76;
  const gridCardHeight = 96;
  const cardGap = 12;
  const stageGap = 18;
  const cardWidth = Math.floor((SVG_WIDTH - outerPad * 2 - innerPadX * 2 - cardGap) / 2);

  let dynamicContentHeight = headerBarHeight;
  let runningNum = 1;
  const nextNumber = () => `#${String(runningNum++).padStart(2, "0")}`;

  const sections = [];

  if (management.length > 0) {
    dynamicContentHeight += stageGap + stageLabelHeight + 8 + management.length * fullCardHeight + (management.length - 1) * cardGap;
    sections.push(
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: 8, marginTop: stageGap } },
        h(
          "span",
          {
            style: {
              fontFamily: "JetBrains Mono",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: theme.subtle,
            },
          },
          `HEAD COACH & MANAGEMENT (${String(management.length).padStart(2, "0")})`
        ),
        ...management.map((m) => fullWidthCard(m, nextNumber(), avatarMap.get(m), theme))
      )
    );
  }

  if (engineering.length > 0) {
    const cards = engineering.map((m) => gridPlayerCard(m, nextNumber(), avatarMap.get(m), theme, cardWidth));
    if (cards.length % 2 === 1) {
      cards.push(squadSummaryCard(engineering.length, (config.coreStack || []).length, theme, cardWidth));
    }

    const rows = [];
    for (let i = 0; i < cards.length; i += 2) {
      rows.push(
        h(
          "div",
          { style: { display: "flex", gap: cardGap } },
          cards[i],
          cards[i + 1]
        )
      );
    }

    dynamicContentHeight += stageGap + stageLabelHeight + 8 + rows.length * gridCardHeight + (rows.length - 1) * cardGap;
    sections.push(
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: 8, marginTop: stageGap } },
        h(
          "span",
          {
            style: {
              fontFamily: "JetBrains Mono",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: theme.subtle,
            },
          },
          `ACTIVE ENGINEERING ROSTER (${String(engineering.length).padStart(2, "0")})`
        ),
        ...rows
      )
    );
  }

  if (support.length > 0) {
    dynamicContentHeight += stageGap + stageLabelHeight + 8 + support.length * fullCardHeight + (support.length - 1) * cardGap;
    sections.push(
      h(
        "div",
        { style: { display: "flex", flexDirection: "column", gap: 8, marginTop: stageGap } },
        h(
          "span",
          {
            style: {
              fontFamily: "JetBrains Mono",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: theme.subtle,
            },
          },
          `TECHNICAL OPS & SUPPORT (${String(support.length).padStart(2, "0")})`
        ),
        ...support.map((m) => fullWidthCard(m, nextNumber(), avatarMap.get(m), theme))
      )
    );
  }

  if (totalActive === 0) {
    dynamicContentHeight += stageGap + 76;
    sections.push(
      h(
        "div",
        {
          style: {
            marginTop: stageGap,
            height: 76,
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            border: `1px solid ${theme.border}`,
            borderRadius: 4,
            fontSize: 13,
            color: theme.muted,
          },
        },
        "No active roster members configured in team.json."
      )
    );
  }

  const totalHeight = outerPad * 2 + innerPadY * 2 + dynamicContentHeight;

  const node = h(
    "div",
    {
      style: {
        width: SVG_WIDTH,
        height: totalHeight,
        display: "flex",
        backgroundColor: theme.canvas,
        padding: outerPad,
        fontFamily: "Plus Jakarta Sans",
      },
    },
    h(
      "div",
      {
        style: {
          position: "relative",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          backgroundColor: theme.card,
          border: `1px solid ${theme.border}`,
          borderRadius: 4,
          padding: `${innerPadY}px ${innerPadX}px`,
        },
      },
      ...cornerBrackets(theme.accent, 9, 2),
      h(
        "div",
        {
          style: {
            height: headerBarHeight,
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
              letterSpacing: "0.08em",
              color: theme.text,
            },
          },
          `02 / STARTING ROSTER (${totalActive} MEMBERS)`
        ),
        h(
          "span",
          {
            style: {
              fontFamily: "JetBrains Mono",
              fontSize: 11,
              fontWeight: 700,
              letterSpacing: "0.08em",
              color: theme.accent,
            },
          },
          "SYNCED FROM TEAM.JSON"
        )
      ),
      ...sections
    )
  );

  return satori(node, { width: SVG_WIDTH, height: totalHeight, fonts });
}

/**
 * Generates the auto-synced collapsible GitHub profile directory block for README.md.
 */
function buildReadmeLinksBlock(orderedMembers) {
  const githubCount = orderedMembers.filter((m) => Boolean(m.username)).length;
  const rows = orderedMembers.map((member, index) => {
    const num = `#${String(index + 1).padStart(2, "0")}`;
    const githubCell = member.username
      ? `[@${member.username.replace(/^@/, "")}](https://github.com/${encodeURIComponent(member.username.replace(/^@/, ""))})`
      : "Internal (Non-GitHub)";
    const normalized = normalizeStage(member.stage);
    const stageLabel =
      normalized === "management"
        ? "Management"
        : normalized === "support"
          ? "IT Support"
          : "Engineering";

    return `| \`${num}\` | ${member.name} | ${githubCell} | ${stageLabel} | ${member.role} | ${member.focus || "-"} |`;
  });

  const tableLines = [
    `<details>`,
    `<summary><b>Roster Directory & GitHub Profiles (${orderedMembers.length} active, ${githubCount} GitHub accounts)</b></summary>`,
    ``,
    `| # | Name | GitHub | Unit | Role | Focus |`,
    `| :--- | :--- | :--- | :--- | :--- | :--- |`,
    ...rows,
    ``,
    `</details>`,
  ];

  return `${LINK_START_MARKER}\n${tableLines.join("\n")}\n${LINK_END_MARKER}`;
}

/**
 * Updates README.md between TEAM-LINKS markers while preserving surrounding content.
 */
async function syncReadme(orderedMembers) {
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

  const replacement = buildReadmeLinksBlock(orderedMembers);
  const updated =
    readme.slice(0, startIdx) +
    replacement +
    readme.slice(endIdx + LINK_END_MARKER.length);

  if (updated !== readme) {
    await fs.writeFile(README_PATH, updated, "utf8");
    console.log("[readme] Updated roster links block in README.md.");
  } else {
    console.log("[readme] README.md roster links already up to date.");
  }
}

async function main() {
  await fs.mkdir(ASSETS_DIR, { recursive: true });

  const rawTeam = await fs.readFile(TEAM_PATH, "utf8");
  const config = JSON.parse(rawTeam);
  const activeMembers = (config.members || []).filter((m) => m.active === true);

  const management = activeMembers.filter((m) => normalizeStage(m.stage) === "management");
  const support = activeMembers.filter((m) => normalizeStage(m.stage) === "support");
  const engineering = activeMembers.filter((m) => normalizeStage(m.stage) === "engineering");
  const orderedMembers = [...management, ...engineering, ...support];

  const [fonts, logoUri] = await Promise.all([loadFonts(), loadOptionalLogo()]);

  // Resolve local or GitHub avatars concurrently for active members
  const avatarEntries = await Promise.all(
    orderedMembers.map(async (member) => [member, await resolveMemberAvatarDataUri(member)])
  );
  const avatarMap = new Map(avatarEntries);

  const [heroLight, heroDark, flowLight, flowDark, teamLight, teamDark] = await Promise.all([
    buildHeroSvg(config, activeMembers.length, logoUri, THEMES.light, fonts),
    buildHeroSvg(config, activeMembers.length, logoUri, THEMES.dark, fonts),
    buildFlowSvg(THEMES.light, fonts),
    buildFlowSvg(THEMES.dark, fonts),
    buildTeamSvg(config, { management, engineering, support, totalActive: activeMembers.length }, avatarMap, THEMES.light, fonts),
    buildTeamSvg(config, { management, engineering, support, totalActive: activeMembers.length }, avatarMap, THEMES.dark, fonts),
  ]);

  await Promise.all([
    fs.writeFile(path.join(ASSETS_DIR, "hero-light.svg"), heroLight, "utf8"),
    fs.writeFile(path.join(ASSETS_DIR, "hero-dark.svg"), heroDark, "utf8"),
    fs.writeFile(path.join(ASSETS_DIR, "flow-light.svg"), flowLight, "utf8"),
    fs.writeFile(path.join(ASSETS_DIR, "flow-dark.svg"), flowDark, "utf8"),
    fs.writeFile(path.join(ASSETS_DIR, "team-light.svg"), teamLight, "utf8"),
    fs.writeFile(path.join(ASSETS_DIR, "team-dark.svg"), teamDark, "utf8"),
  ]);

  await syncReadme(orderedMembers);

  console.log(
    `[done] Generated 6 SVGs for ${activeMembers.length} active members (${management.length} management, ${engineering.length} engineering, ${support.length} support).`
  );
}

main().catch((err) => {
  console.error("[error]", err);
  process.exit(1);
});
