#!/usr/bin/env node
// Process P1 — Diff-only Design-Token, Mobile Font-Size & Motion-Reduce Guard
//
// Inspects git-diff added lines in `src/**/*.{ts,tsx,css}` (excluding test files) and flags:
//   1. `extreme-z-index`: hardcoded extreme z-index (`z-[9999]`, `zIndex: 99999`, `z-index: 9999`, >= 9000)
//      without an inline or immediately preceding `/* token-exception: ... */` comment.
//   2. `mobile-input-font-size`: mobile `<input>` / `<select>` / `<textarea>` explicitly setting
//      `fontSize < 16` (inline style, CSS, or bare `text-xs`/`text-sm` without `text-base`) without
//      `/* token-exception: ... */`.
//   3. `raw-animate-pulse`: raw `animate-pulse` added without `motion-reduce:animate-none`
//      (unless marked with `/* token-exception: ... */`).
//
// Usage:
//   node scripts/check-ux-tokens-diff.mjs [--base <ref>] [--staged]

import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const TARGET_FILE_RE = /^src\/.+\.(?:ts|tsx|css)$/;
const TEST_FILE_RE = /(?:^|\/)__tests__\/|\.(?:test|spec)\.(?:ts|tsx|js|jsx|mjs|cjs)$/;
const EXCEPTION_RE = /\/\*\s*token-exception\s*:\s*[^*]+\*\//i;

const EXTREME_Z_TAILWIND_RE = /\bz-\[(\d{4,})\]/g;
const EXTREME_Z_JS_RE = /\bzIndex\s*:\s*['"]?(\d{4,})['"]?/g;
const EXTREME_Z_CSS_RE = /\bz-index\s*:\s*(\d{4,})\b/gi;
const EXTREME_Z_THRESHOLD = 9000;

const ANIMATE_PULSE_RE = /\banimate-pulse\b/;
const MOTION_REDUCE_NONE_RE = /\bmotion-reduce:animate-none\b/;

const FORM_CONTROL_OPEN_RE = /<(input|select|textarea)\b/i;
const IGNORED_INPUT_TYPE_RE = /\btype\s*=\s*["'](?:checkbox|radio|hidden|file|range|submit|button|reset)["']/i;
const INLINE_FONT_SIZE_RE = /\bfontSize\s*:\s*['"]?(\d+(?:\.\d+)?)(?:px)?['"]?/;
const CSS_FONT_SIZE_RE = /\bfont-size\s*:\s*(\d+(?:\.\d+)?)px\b/i;
const CSS_FORM_CONTROL_SELECTOR_RE = /(?:^|[\s,>+~(])(input|select|textarea)(?:$|[\s.:#[,>+~{])/i;
const BARE_SMALL_TEXT_RE = /(?:^|[\s"'`])text-(?:xs|sm)(?=$|[\s"'`])/;
const BASE_OR_LARGER_TEXT_RE = /(?:^|[\s"'`])text-(?:base|lg|xl|2xl|\[1[6-9]px\]|\[[2-9]\dpx\])(?=$|[\s"'`])/;

// Check whether a file path from a git diff header is in scope (`src/**/*.{ts,tsx,css}` and not a test).
export function isTargetFile(filePath) {
  const normalized = String(filePath ?? "").replace(/\\/g, "/").replace(/^b\//, "");
  return TARGET_FILE_RE.test(normalized) && !TEST_FILE_RE.test(normalized);
}

/**
 * Parse a unified git diff string and return all violations found on ADDED lines only.
 * @param {string} diffText
 * @returns {Array<{ file: string; line: number; rule: string; message: string; snippet: string }>}
 */
export function analyzeUnifiedDiff(diffText) {
  if (!diffText || typeof diffText !== "string") return [];

  const violations = [];
  const lines = diffText.split(/\r?\n/);

  let currentFile = null;
  let currentLine = 0;
  let prevAddedLine = "";
  let inJsxFormControl = false;
  let formControlTag = "";
  let formControlStartLine = 0;
  let formControlBuffer = "";
  let formControlHasException = false;

  let cssSelectorContext = "";
  let inCssDesktopOnlyMedia = false;

  const flushFormControl = () => {
    if (!inJsxFormControl) return;
    const buf = formControlBuffer;
    const isIgnoredInput = formControlTag === "input" && IGNORED_INPUT_TYPE_RE.test(buf);
    const hasException = formControlHasException || EXCEPTION_RE.test(buf);

    if (!isIgnoredInput && !hasException) {
      const inlineFontMatch = buf.match(INLINE_FONT_SIZE_RE);
      if (inlineFontMatch && Number(inlineFontMatch[1]) < 16) {
        violations.push({
          file: currentFile,
          line: formControlStartLine,
          rule: "mobile-input-font-size",
          message: `<${formControlTag}> sets fontSize ${inlineFontMatch[1]}px (< 16px triggers iOS Safari auto-zoom). Use >= 16px on mobile or add /* token-exception: <reason> */.`,
          snippet: buf.trim().slice(0, 140),
        });
      } else if (BARE_SMALL_TEXT_RE.test(buf) && !BASE_OR_LARGER_TEXT_RE.test(buf)) {
        violations.push({
          file: currentFile,
          line: formControlStartLine,
          rule: "mobile-input-font-size",
          message: `<${formControlTag}> uses mobile text-xs/text-sm without text-base (>= 16px prevents iOS Safari auto-zoom). Use text-base md:text-sm or add /* token-exception: <reason> */.`,
          snippet: buf.trim().slice(0, 140),
        });
      }
    }

    inJsxFormControl = false;
    formControlTag = "";
    formControlStartLine = 0;
    formControlBuffer = "";
    formControlHasException = false;
  };

  for (const rawLine of lines) {
    if (rawLine.startsWith("diff --git ")) {
      flushFormControl();
      currentFile = null;
      currentLine = 0;
      prevAddedLine = "";
      cssSelectorContext = "";
      inCssDesktopOnlyMedia = false;
      continue;
    }

    if (rawLine.startsWith("+++ ")) {
      flushFormControl();
      const target = rawLine.slice(4).trim();
      currentFile = target === "/dev/null" ? null : target.replace(/^b\//, "");
      if (currentFile && !isTargetFile(currentFile)) {
        currentFile = null;
      }
      prevAddedLine = "";
      cssSelectorContext = "";
      inCssDesktopOnlyMedia = false;
      continue;
    }

    if (!currentFile) continue;

    if (rawLine.startsWith("@@ ")) {
      flushFormControl();
      const hunkMatch = rawLine.match(/\+(\d+)(?:,\d+)?/);
      currentLine = hunkMatch ? Number(hunkMatch[1]) - 1 : 0;
      prevAddedLine = "";
      continue;
    }

    // Deleted lines do not advance new-file line numbers and are ignored.
    if (rawLine.startsWith("-")) continue;

    // Context line (starts with space) advances line number and resets multi-line added buffers cleanly.
    if (rawLine.startsWith(" ")) {
      currentLine += 1;
      const text = rawLine.slice(1);
      if (currentFile.endsWith(".css")) {
        if (/@media\s*\(\s*min-width:\s*(?:76[89]|[89]\d\d|\d{4,})px/i.test(text)) {
          inCssDesktopOnlyMedia = true;
        } else if (text.includes("{")) {
          cssSelectorContext = text.split("{")[0].trim();
        } else if (text.includes("}")) {
          cssSelectorContext = "";
        }
      }
      if (inJsxFormControl) {
        formControlBuffer += " " + text;
        if (text.includes("/>") || /(?<!=)>/.test(text)) {
          flushFormControl();
        }
      }
      prevAddedLine = "";
      continue;
    }

    if (!rawLine.startsWith("+")) continue;

    currentLine += 1;
    const text = rawLine.slice(1);
    const hasLineException = EXCEPTION_RE.test(text) || EXCEPTION_RE.test(prevAddedLine);
    const isCss = currentFile.endsWith(".css");

    // Skip pure comment lines when checking rules (still tracked in prevAddedLine for exceptions).
    const trimmed = text.trim();
    const isPureComment =
      trimmed.startsWith("//") ||
      (trimmed.startsWith("/*") && trimmed.endsWith("*/")) ||
      trimmed.startsWith("*") ||
      trimmed.startsWith("{/*");

    if (!isPureComment) {
      // Rule 1: Extreme hardcoded z-index (>= 9000) without /* token-exception: ... */
      if (!hasLineException) {
        const zMatches = [
          ...text.matchAll(EXTREME_Z_TAILWIND_RE),
          ...text.matchAll(EXTREME_Z_JS_RE),
          ...text.matchAll(EXTREME_Z_CSS_RE),
        ];
        for (const match of zMatches) {
          const zVal = Number(match[1]);
          if (Number.isFinite(zVal) && zVal >= EXTREME_Z_THRESHOLD) {
            violations.push({
              file: currentFile,
              line: currentLine,
              rule: "extreme-z-index",
              message: `Hardcoded extreme z-index (${match[0]}) added without /* token-exception: <reason> */. Use semantic --z-* tokens.`,
              snippet: trimmed.slice(0, 140),
            });
            break;
          }
        }
      }

      // Rule 3: Raw animate-pulse added without motion-reduce:animate-none
      if (!hasLineException && ANIMATE_PULSE_RE.test(text) && !MOTION_REDUCE_NONE_RE.test(text)) {
        violations.push({
          file: currentFile,
          line: currentLine,
          rule: "raw-animate-pulse",
          message:
            "Raw `animate-pulse` added without `motion-reduce:animate-none` (prefer `.atlas-shimmer motion-reduce:animate-none` or add /* token-exception: <reason> */).",
          snippet: trimmed.slice(0, 140),
        });
      }

      // Rule 2: Mobile form control font-size < 16px
      if (isCss) {
        if (/@media\s*\(\s*min-width:\s*(?:76[89]|[89]\d\d|\d{4,})px/i.test(text)) {
          inCssDesktopOnlyMedia = true;
        }
        if (text.includes("{")) {
          cssSelectorContext = text.split("{")[0].trim();
        }
        const cssFontMatch = text.match(CSS_FONT_SIZE_RE);
        if (
          cssFontMatch &&
          Number(cssFontMatch[1]) < 16 &&
          !inCssDesktopOnlyMedia &&
          !hasLineException &&
          CSS_FORM_CONTROL_SELECTOR_RE.test(cssSelectorContext)
        ) {
          violations.push({
            file: currentFile,
            line: currentLine,
            rule: "mobile-input-font-size",
            message: `CSS form control selector (${cssSelectorContext}) sets font-size: ${cssFontMatch[1]}px (< 16px triggers iOS Safari auto-zoom).`,
            snippet: trimmed.slice(0, 140),
          });
        }
        if (text.includes("}")) {
          cssSelectorContext = "";
        }
      } else {
        // TSX / TS: track JSX <input>, <select>, <textarea> opening tags across single or multiple lines
        if (!inJsxFormControl) {
          const openMatch = text.match(FORM_CONTROL_OPEN_RE);
          if (openMatch) {
            inJsxFormControl = true;
            formControlTag = openMatch[1].toLowerCase();
            formControlStartLine = currentLine;
            formControlBuffer = text.slice(openMatch.index ?? 0);
            formControlHasException = hasLineException;
            const afterOpen = formControlBuffer.slice(openMatch[0].length);
            if (afterOpen.includes("/>") || /(?<!=)>/.test(afterOpen)) {
              flushFormControl();
            }
          }
        } else {
          formControlBuffer += " " + text;
          if (hasLineException) formControlHasException = true;
          if (text.includes("/>") || /(?<!=)>/.test(text)) {
            flushFormControl();
          }
        }
      }
    }

    prevAddedLine = text;
  }

  flushFormControl();
  return violations;
}

function runGitDiff(args) {
  try {
    return execFileSync("git", args, { encoding: "utf8", maxBuffer: 25 * 1024 * 1024 });
  } catch {
    return "";
  }
}

function collectRepoDiff(argv) {
  const stagedOnly = argv.includes("--staged");
  const baseIdx = argv.indexOf("--base");
  const explicitBase = baseIdx >= 0 ? argv[baseIdx + 1] : null;

  if (stagedOnly) {
    return runGitDiff(["diff", "--cached", "--unified=3", "--", "src"]);
  }

  if (explicitBase) {
    return runGitDiff(["diff", "--unified=3", `${explicitBase}...HEAD`, "--", "src"]);
  }

  // Default: inspect branch commits since origin/dev PLUS any local staged/unstaged edits in src/.
  const chunks = [];
  const hasOriginDev = runGitDiff(["rev-parse", "--verify", "origin/dev"]).trim().length > 0;
  if (hasOriginDev) {
    chunks.push(runGitDiff(["diff", "--unified=3", "origin/dev...HEAD", "--", "src"]));
  }
  chunks.push(runGitDiff(["diff", "--unified=3", "HEAD", "--", "src"]));
  return chunks.filter(Boolean).join("\n");
}

const isCliEntry =
  process.argv[1] && fileURLToPath(import.meta.url).toLowerCase() === process.argv[1].toLowerCase();

if (isCliEntry) {
  const diffText = collectRepoDiff(process.argv.slice(2));
  const violations = analyzeUnifiedDiff(diffText);

  if (violations.length === 0) {
    console.log("ux:check-tokens PASS — 0 violations across diff-added src/**/*.{ts,tsx,css} lines.");
    process.exit(0);
  }

  console.error(`ux:check-tokens FAIL — ${violations.length} violation(s) found:`);
  for (const v of violations) {
    console.error(`  [${v.rule}] ${v.file}:${v.line}`);
    console.error(`    ${v.message}`);
    console.error(`    > ${v.snippet}`);
  }
  process.exit(1);
}
