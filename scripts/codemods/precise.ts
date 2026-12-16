/**
 * One-off codemod for the "Precise tool" redesign.
 * Pass 1: colour literals -> design tokens (by role), gradients -> flat token, emoji removed.
 * Pass 2: static parts of JSX style={{...}} -> Tailwind classes using the tokens; dynamic parts stay inline.
 * Usage: npx tsx scripts/codemods/precise.ts <files...>
 */
import ts from "typescript";
import fs from "node:fs";

type Role = "text" | "bg" | "border";
type Family =
  | "white" | "dark" | "mid" | "light" | "lightLine" | "lightStrong"
  | "petrol" | "petrolDeep" | "petrolTint"
  | "done" | "doneTint" | "risk" | "riskTint" | "deadline" | "deadlineTint";

const FAMILY: Record<string, Family> = {};
const add = (f: Family, hexes: string) => hexes.split(" ").forEach((h) => (FAMILY[h] = f));
add("white", "#fff #ffffff");
add("dark", "#0f172a #1e293b #374151 #4a5568 #1e2d4a #0a0f1a #0d1424 #1e3a5f");
add("mid", "#94a3b8 #64748b #6b7280 #8a9bb0");
add("light", "#f8fafc #f1f5f9 #fafafa");
add("lightLine", "#e8ecf0 #e2e8f0");
add("lightStrong", "#cbd5e1 #d1d5db");
add("petrol", "#0284c7 #0ea5e9 #3b82f6 #6366f1 #818cf8 #7c3aed #8b5cf6 #9333ea #6b46c1 #ec4899 #2b6cb0");
add("petrolDeep", "#0369a1 #1d4ed8 #1e40af #5b21b6 #6d28d9");
add("petrolTint", "#f0f9ff #e0f2fe #dbeafe #eff6ff #bae6fd #f5f3ff #ede9fe #ddd6fe #e9d5ff #faf5ff #c7d2fe");
add("done", "#16a34a #22c55e #15803d #14532d #10b981 #059669 #2f855a #276749");
add("doneTint", "#f0fdf4 #dcfce7 #bbf7d0 #86efac");
add("risk", "#ef4444 #dc2626 #991b1b");
add("riskTint", "#fef2f2 #fee2e2 #fecaca #fca5a5 #fff1f2");
add("deadline", "#f97316 #eab308 #854d0e #f59e0b #9a3412 #c2410c #92400e #ea580c #b45309 #ed8936 #dd6b20 #d69e2e #fbbf24 #fcd34d #fde047 #c9a84c");
add("deadlineTint", "#fef9c3 #fff7ed #ffedd5 #fed7aa #fde68a #fffbeb #fefce8 #fef3c7 #e8e0d0");

function tokenFor(f: Family, role: Role): string {
  switch (f) {
    case "white": return role === "text" ? "on-petrol" : role === "bg" ? "surface" : "line";
    case "dark": return role === "border" ? "line-strong" : "ink";
    case "mid": return role === "border" ? "line-strong" : "ink-muted";
    case "light": return role === "text" ? "ink-muted" : role === "bg" ? "surface-sunken" : "line";
    case "lightLine": return role === "text" ? "ink-muted" : "line";
    case "lightStrong": return role === "text" ? "ink-muted" : "line-strong";
    case "petrol": return "petrol";
    case "petrolDeep": return role === "bg" ? "petrol-strong" : role === "text" ? "petrol-strong" : "petrol";
    case "petrolTint": return role === "bg" ? "petrol-tint" : role === "text" ? "petrol" : "line";
    case "done": return "done";
    case "doneTint": return role === "bg" ? "done-tint" : role === "text" ? "done" : "line";
    case "risk": return "risk";
    case "riskTint": return role === "bg" ? "risk-tint" : role === "text" ? "risk" : "line";
    case "deadline": return "deadline";
    case "deadlineTint": return role === "bg" ? "deadline-tint" : role === "text" ? "deadline" : "line";
  }
}

// Light-theme values, for e-mails (no CSS variables in mail clients).
const LIGHT: Record<string, string> = {
  surface: "#ffffff", "surface-sunken": "#f5f7f8", ink: "#111418", "ink-muted": "#5b6670", line: "#e3e8eb",
  "line-strong": "#c9d1d6", petrol: "#0e5e6f", "petrol-strong": "#0a4855", "petrol-tint": "#e3f0f2", "on-petrol": "#ffffff",
  deadline: "#8a5200", "deadline-tint": "#fbf0dc", risk: "#b42318", "risk-tint": "#fdecea", done: "#1e7a46", "done-tint": "#e6f4ec",
};

function roleFromKey(key: string | undefined): Role {
  if (!key) return "text";
  if (/border|outline/i.test(key)) return "border";
  if (/bg|background|track|tint|soft|light/i.test(key)) return "bg";
  return "text";
}

const EMOJI = /(?:[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{23E9}-\u{23FA}\u{2139}\u{2728}\u{2705}\u{2B50}\u{2605}\u{2606}][\u{FE0F}\u{200D}]*)+\s?/gu;
// Symbols that are not decoration: keep arrows, check/cross handled in JSX separately.
const KEEP = new Set(["→", "←", "↻", "✓", "✗", "✕"]);

function stripEmoji(s: string): string {
  return s.replace(EMOJI, (m) => (KEEP.has(m.trim()) ? m : ""));
}

function recolour(text: string, role: Role, email: boolean): string {
  let out = text;
  const isBorderString = /\b(solid|dashed|dotted)\b/.test(out);
  const r: Role = isBorderString ? "border" : role;
  // gradients -> one flat colour
  out = out.replace(/linear-gradient\([^)]*\)/g, (g) => {
    const hexes = g.match(/#[0-9a-fA-F]{3,6}\b/g) ?? [];
    const fam = FAMILY[(hexes[0] ?? "").toLowerCase()];
    const tok = fam && /Tint|light/.test(fam) ? "surface-sunken" : "petrol";
    return email ? LIGHT[tok] : `var(--${tok})`;
  });
  out = out.replace(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g, (h) => {
    const fam = FAMILY[h.toLowerCase()];
    if (!fam) return h;
    const tok = tokenFor(fam, r);
    return email ? LIGHT[tok] : `var(--${tok})`;
  });
  out = out.replace(/rgba\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*,\s*([\d.]+)\s*\)/g, (m, a, b, c) => {
    const key = `${a},${b},${c}`;
    const map: Record<string, string> = { "2,132,199": "petrol-tint", "239,68,68": "risk-tint", "22,163,74": "done-tint", "124,58,237": "petrol-tint" };
    const tok = map[key];
    if (!tok) return m;
    return email ? LIGHT[tok] : `var(--${tok})`;
  });
  if (/DM Sans/.test(out)) {
    if (email) out = out.replace(/DM Sans/g, "Inter Tight");
    else {
      const q = out[0];
      // whole literal is a font stack: inherit the app font instead
      if (/^["'`][^"'`]*DM Sans[^"'`]*["'`]$/.test(out) || /^["'`]\\?["']?DM Sans/.test(out)) out = `${q}inherit${q}`;
      else out = out.replace(/\\?["']?DM Sans\\?["']?,?\s*/g, "");
    }
  }
  return out;
}

function keyOf(node: ts.Node): string | undefined {
  let n: ts.Node | undefined = node.parent;
  for (let i = 0; n && i < 8; i++, n = n.parent) {
    if (ts.isPropertyAssignment(n)) return n.name.getText().replace(/['"]/g, "");
    if (ts.isJsxAttribute(n)) return n.name.getText();
    if (ts.isVariableDeclaration(n)) return n.name.getText();
    if (ts.isBinaryExpression(n) && n.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      return n.left.getText().split(".").pop();
    }
  }
  return undefined;
}

type Edit = { start: number; end: number; text: string };
function applyEdits(src: string, edits: Edit[]): string {
  edits.sort((a, b) => b.start - a.start);
  let out = src;
  let lastStart = Infinity;
  for (const e of edits) {
    if (e.end > lastStart) continue; // overlapping, skip inner
    out = out.slice(0, e.start) + e.text + out.slice(e.end);
    lastStart = e.start;
  }
  return out;
}

function pass1(file: string, src: string): string {
  const email = /email-templates|api\/digest|api\/send-email/.test(file);
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const edits: Edit[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) ||
        ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      const raw = node.getText();
      let next = recolour(raw, roleFromKey(keyOf(node)), email);
      next = stripEmoji(next);
      if (next !== raw) edits.push({ start: node.getStart(), end: node.getEnd(), text: next });
    } else if (ts.isJsxText(node)) {
      const raw = node.getText();
      const next = stripEmoji(raw);
      if (next !== raw) edits.push({ start: node.getStart(), end: node.getEnd(), text: next });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return applyEdits(src, edits);
}

// ---------- pass 2: style -> className ----------
const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => "-" + m.toLowerCase()).replace(/^(webkit|moz|ms)-/, "-$1-");
const PX_PROPS = new Set(["width","height","minWidth","maxWidth","minHeight","maxHeight","padding","paddingTop","paddingBottom","paddingLeft","paddingRight","margin","marginTop","marginBottom","marginLeft","marginRight","gap","rowGap","columnGap","fontSize","top","left","right","bottom","borderRadius","lineHeightPx","letterSpacing","borderWidth","flexBasis","inset"]);
const arb = (v: string) => v.trim().replace(/\s+/g, "_");
const tokenClass = (prefix: string, v: string): string => {
  const m = v.match(/^var\(--([a-z-]+)\)$/);
  if (m) return `${prefix}-${m[1]}`;
  if (v === "transparent") return `${prefix}-transparent`;
  if (v === "inherit") return `${prefix}-inherit`;
  if (v === "currentColor") return `${prefix}-current`;
  return `${prefix}-[${arb(v)}]`;
};

function boxSides(prefix: string, v: string): string[] | null {
  const parts = v.trim().split(/\s+/);
  const c = (p: string) => (p === "0" || p === "0px" ? "0" : p === "auto" ? "auto" : `[${p}]`);
  if (parts.length === 1) return [`${prefix}-${c(parts[0])}`];
  if (parts.length === 2) return [`${prefix}y-${c(parts[0])}`, `${prefix}x-${c(parts[1])}`];
  if (parts.length === 3) return [`${prefix}t-${c(parts[0])}`, `${prefix}x-${c(parts[1])}`, `${prefix}b-${c(parts[2])}`];
  if (parts.length === 4) return [`${prefix}t-${c(parts[0])}`, `${prefix}r-${c(parts[1])}`, `${prefix}b-${c(parts[2])}`, `${prefix}l-${c(parts[3])}`];
  return null;
}

function radius(v: string): string {
  if (v === "50%" || v === "9999px" || v === "999px" || v === "100px") return "rounded-full";
  const n = parseFloat(v);
  if (!n) return "rounded-none";
  if (n <= 4) return "rounded-sm";
  if (n <= 6) return "rounded-md";
  if (n >= 20 && n % 1 === 0 && v.endsWith("px") && n >= 99) return "rounded-full";
  return "rounded-lg";
}

function border(side: string, v: string): string[] | null {
  const pre = side ? `border-${side}` : "border";
  if (v === "none" || v === "0" || v === "0px") return [`${pre}-0`];
  const m = v.match(/^([\d.]+)px\s+(solid|dashed|dotted)\s+(.+)$/);
  if (!m) return null;
  const w = parseFloat(m[1]);
  // left-border accent cards are not part of the design
  if (side === "l" && w >= 2) return [];
  const width = w === 1 ? pre : w === 2 ? `${pre}-2` : `${pre}-[${m[1]}px]`;
  const out = [width];
  if (m[2] !== "solid") out.push(`border-${m[2]}`);
  out.push(tokenClass("border", m[3].trim()));
  return out;
}

const SIMPLE: Record<string, Record<string, string>> = {
  display: { flex: "flex", grid: "grid", block: "block", "inline-flex": "inline-flex", "inline-block": "inline-block", inline: "inline", none: "hidden", "inline-grid": "inline-grid", table: "table" },
  flexDirection: { column: "flex-col", row: "flex-row", "column-reverse": "flex-col-reverse", "row-reverse": "flex-row-reverse" },
  alignItems: { center: "items-center", "flex-start": "items-start", "flex-end": "items-end", baseline: "items-baseline", stretch: "items-stretch", start: "items-start", end: "items-end" },
  alignSelf: { center: "self-center", "flex-start": "self-start", "flex-end": "self-end", stretch: "self-stretch", start: "self-start" },
  justifyContent: { center: "justify-center", "space-between": "justify-between", "flex-end": "justify-end", "flex-start": "justify-start", "space-around": "justify-around", end: "justify-end", start: "justify-start" },
  flexWrap: { wrap: "flex-wrap", nowrap: "flex-nowrap" },
  textAlign: { left: "text-left", center: "text-center", right: "text-right" },
  textTransform: { uppercase: "uppercase", lowercase: "lowercase", capitalize: "capitalize", none: "normal-case" },
  whiteSpace: { nowrap: "whitespace-nowrap", "pre-wrap": "whitespace-pre-wrap", pre: "whitespace-pre", "pre-line": "whitespace-pre-line", normal: "whitespace-normal" },
  overflow: { hidden: "overflow-hidden", auto: "overflow-auto", scroll: "overflow-scroll", visible: "overflow-visible" },
  overflowY: { auto: "overflow-y-auto", hidden: "overflow-y-hidden", scroll: "overflow-y-scroll" },
  overflowX: { auto: "overflow-x-auto", hidden: "overflow-x-hidden", scroll: "overflow-x-scroll" },
  textOverflow: { ellipsis: "text-ellipsis" },
  cursor: { pointer: "cursor-pointer", default: "cursor-default", "not-allowed": "cursor-not-allowed", grab: "cursor-grab", text: "cursor-text" },
  position: { absolute: "absolute", relative: "relative", fixed: "fixed", sticky: "sticky" },
  fontStyle: { italic: "italic", normal: "not-italic" },
  textDecoration: { none: "no-underline", underline: "underline", "line-through": "line-through" },
  outline: { none: "outline-none" },
  resize: { none: "resize-none", vertical: "resize-y" },
  boxSizing: { "border-box": "box-border" },
  pointerEvents: { none: "pointer-events-none" },
  userSelect: { none: "select-none" },
  wordBreak: { "break-word": "break-words", "break-all": "break-all" },
  overflowWrap: { anywhere: "[overflow-wrap:anywhere]", "break-word": "break-words" },
  objectFit: { cover: "object-cover", contain: "object-contain" },
  verticalAlign: { middle: "align-middle", top: "align-top" },
  listStyle: { none: "list-none" },
};
const PREFIX: Record<string, string> = {
  width: "w", height: "h", minWidth: "min-w", maxWidth: "max-w", minHeight: "min-h", maxHeight: "max-h",
  gap: "gap", rowGap: "gap-y", columnGap: "gap-x", top: "top", left: "left", right: "right", bottom: "bottom", inset: "inset",
  paddingTop: "pt", paddingBottom: "pb", paddingLeft: "pl", paddingRight: "pr",
  marginTop: "mt", marginBottom: "mb", marginLeft: "ml", marginRight: "mr",
  lineHeight: "leading", letterSpacing: "tracking", zIndex: "z", opacity: "opacity", flexBasis: "basis",
  gridTemplateColumns: "grid-cols", gridTemplateRows: "grid-rows", flexShrink: "shrink", flexGrow: "grow",
};

function toClasses(prop: string, raw: string | number): string[] | null {
  let v = typeof raw === "number" ? (PX_PROPS.has(prop) && raw !== 0 ? `${raw}px` : String(raw)) : raw.trim();
  if (prop === "boxShadow" || prop === "textShadow" || prop === "backdropFilter" || prop === "WebkitBackdropFilter") return [];
  if (prop === "fontFamily") return /mono|courier|menlo|consolas/i.test(v) ? ["font-mono"] : [];
  if (prop === "transition") return v === "none" ? [] : ["transition-colors"];
  if (/["'_]/.test(v) && prop !== "fontFamily") return null;
  if (SIMPLE[prop]) return SIMPLE[prop][v] ? [SIMPLE[prop][v]] : [`[${kebab(prop)}:${arb(v)}]`];
  if (prop === "padding") return boxSides("p", v);
  if (prop === "margin") return boxSides("m", v);
  if (prop === "color") return [tokenClass("text", v)];
  if (prop === "background" || prop === "backgroundColor") {
    if (v === "none") return ["bg-transparent"];
    if (/url\(/.test(v)) return null;
    return [tokenClass("bg", v)];
  }
  if (prop === "borderColor") return [tokenClass("border", v)];
  if (prop === "border") return border("", v);
  if (prop === "borderTop") return border("t", v);
  if (prop === "borderBottom") return border("b", v);
  if (prop === "borderLeft") return border("l", v);
  if (prop === "borderRight") return border("r", v);
  if (prop === "borderRadius") return [radius(v)];
  if (prop === "fontWeight") {
    const w: Record<string, string> = { "300": "font-normal", "400": "font-normal", normal: "font-normal", "500": "font-medium", "600": "font-semibold", "700": "font-bold", "800": "font-bold", "900": "font-bold", bold: "font-semibold" };
    return [w[v] ?? `font-[${v}]`];
  }
  if (prop === "fontSize") return [`text-[${v}]`];
  if (prop === "flex") {
    if (v === "1" || v === "1 1 0%" || v === "1 1 0") return ["flex-1"];
    if (v === "none" || v === "0 0 auto") return ["flex-none"];
    if (v === "auto") return ["flex-auto"];
    return [`flex-[${arb(v)}]`];
  }
  if (PREFIX[prop]) {
    const p = PREFIX[prop];
    if (v === "100%" && /^(w|h|max-w|min-h|max-h|min-w)$/.test(p)) return [`${p}-full`];
    if (v === "0" || v === "0px") return [`${p}-0`];
    if (v === "auto" && /^(m[tblr]?|w|h)$/.test(p)) return [`${p}-auto`];
    if (p === "shrink" || p === "grow") return [v === "0" ? `${p}-0` : p];
    return [`${p}-[${arb(v)}]`];
  }
  return [`[${kebab(prop)}:${arb(v)}]`];
}

function literalValue(e: ts.Expression): string | number | undefined {
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
  if (ts.isNumericLiteral(e)) return Number(e.text);
  if (ts.isPrefixUnaryExpression(e) && e.operator === ts.SyntaxKind.MinusToken && ts.isNumericLiteral(e.operand)) return -Number(e.operand.text);
  return undefined;
}

function pass2(file: string, src: string): string {
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const edits: Edit[] = [];
  const visit = (node: ts.Node) => {
    if (ts.isJsxAttributes(node) && /^[a-z]/.test((node.parent as ts.JsxOpeningLikeElement).tagName.getText())) {
      const style = node.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === "style");
      const init = style?.initializer;
      if (style && init && ts.isJsxExpression(init) && init.expression && ts.isObjectLiteralExpression(init.expression)) {
        const obj = init.expression;
        const classes: string[] = [];
        const keep: string[] = [];
        for (const p of obj.properties) {
          if (ts.isPropertyAssignment(p) && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name))) {
            const name = ts.isIdentifier(p.name) ? p.name.text : p.name.text;
            const val = literalValue(p.initializer);
            if (val !== undefined) {
              const c = toClasses(name, val);
              if (c) { classes.push(...c); continue; }
            } else if (name === "boxShadow" || name === "textShadow") {
              continue; // drop dynamic shadows too
            }
          }
          keep.push(p.getText());
        }
        if (classes.length) {
          const cls = Array.from(new Set(classes)).join(" ");
          // style attribute
          if (keep.length) {
            edits.push({ start: obj.getStart(), end: obj.getEnd(), text: `{ ${keep.join(", ")} }` });
          } else {
            edits.push({ start: style.getStart(), end: style.getEnd(), text: "" });
          }
          const cn = node.properties.find((p): p is ts.JsxAttribute => ts.isJsxAttribute(p) && p.name.getText() === "className");
          if (!cn) {
            edits.push({ start: style.getStart(), end: style.getStart(), text: `className="${cls}"${keep.length ? " " : ""}` });
          } else if (cn.initializer && ts.isStringLiteral(cn.initializer)) {
            edits.push({ start: cn.initializer.getStart(), end: cn.initializer.getEnd(), text: `"${cn.initializer.text} ${cls}"` });
          } else if (cn.initializer && ts.isJsxExpression(cn.initializer) && cn.initializer.expression) {
            edits.push({ start: cn.initializer.getStart(), end: cn.initializer.getEnd(), text: `{\`\${${cn.initializer.expression.getText()}} ${cls}\`}` });
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  // merge edits that touch the same style attr start (insert + delete): applyEdits handles order by start; make insert sort after delete
  return applyEditsStable(src, edits);
}

function applyEditsStable(src: string, edits: Edit[]): string {
  // apply from end; for equal start, apply the deletion first then insertion (insertion has start==end)
  edits.sort((a, b) => b.start - a.start || (b.end - b.start) - (a.end - a.start));
  let out = src;
  for (const e of edits) out = out.slice(0, e.start) + e.text + out.slice(e.end);
  return out;
}

for (const file of process.argv.slice(2)) {
  const src = fs.readFileSync(file, "utf8");
  let out = pass1(file, src);
  if (file.endsWith(".tsx")) out = pass2(file, out);
  if (out !== src) {
    fs.writeFileSync(file, out);
    console.log("rewrote", file);
  }
}
