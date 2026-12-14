import ts from 'typescript';

export interface HardcodedEnglishFinding {
  file: string;
  line: number;
  kind: 'jsx-text' | 'placeholder' | 'attr-literal' | 'prop-literal' | 'setter-literal';
  text: string;
  /** Character offset of the flagged node (JsxText / string literal / template) in the source. */
  start?: number;
}

const ENGLISH_WORD_RE = /[A-Za-z]{2,}/g;
const IGNORED_STANDALONE_TOKENS = new Set([
  'inr',
  'usd',
  'eur',
  'gbp',
  'upi',
  'gst',
  'otp',
  'wifi',
  'pdf',
  'qr',
  'pm',
  'am',
  'ist',
  'utc',
  'sms',
  'id',
  'atlastays',
  'atlas',
  'razorpay',
  'whatsapp',
  'google',
  'visa',
  'rupay',
]);

function normalizeText(raw: string): string {
  return raw
    .replace(/&[a-z]+;|&#\d+;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isHardcodedEnglishPhrase(raw: string): boolean {
  const text = normalizeText(raw);
  if (!text) return false;

  const words = (text.match(ENGLISH_WORD_RE) ?? []).filter(
    (word) => !IGNORED_STANDALONE_TOKENS.has(word.toLowerCase()),
  );

  // Two or more English words in rendered JSX text or a placeholder strongly
  // indicates an unextracted user-facing phrase rather than a brand/code token.
  if (words.length >= 2) return true;

  // Single-word English headings/CTAs >= 4 chars (or >= 3 chars when Capitalised, e.g. "Due", "Map", "Who") inside JSX text.
  if (
    words.length === 1 &&
    (words[0].length >= 4 || (/^[A-Z][a-z]{2}$/.test(words[0]) && !BRAND_TOKENS.has(words[0].toLowerCase()))) &&
    !/[/:_@.]/.test(text)
  ) {
    return true;
  }

  return false;
}

/** JSX props whose string value is read by a guest (screen readers, tooltips, labels). */
const USER_VISIBLE_JSX_PROPS = new Set(['aria-label', 'title', 'alt', 'label', 'aria-placeholder', 'aria-description', 'aria-roledescription', 'aria-valuetext', 'placeholder']);
/** Object-literal keys whose string value is rendered to the guest. */
const USER_VISIBLE_PROP_KEYS = new Set([
  'label', 'title', 'alt', 'ariaLabel', 'aria-label', 'error', 'otpError', 'message', 'description', 'subtitle', 'helperText',
  'placeholder', 'tooltip', 'heading', 'hint', 'caption', 'errorMessage', 'successMessage', 'buttonLabel', 'ctaLabel', 'emptyText',
]);
/** Calls that surface their first string argument to the guest. */
const USER_VISIBLE_CALL_RE = /^(set\w*Error|set\w*Message|set\w*Notice|toast|showToast|notify)$/;
const USER_VISIBLE_TOAST_METHODS = new Set(['error', 'success', 'info', 'warning', 'message']);
/** Module/const identifiers that hold guest-visible copy. */
const USER_VISIBLE_CONST_RE = /(MESSAGE|ERROR|LABEL|TITLE|COPY)$/;

/**
 * Explicit allowlist of strings that look like English but are NOT user-facing
 * copy (analytics event names, CSS classes, keys, URLs). Every entry needs a
 * comment saying why. Matched against the normalized literal.
 */
const NON_USER_FACING_ALLOWLIST: ReadonlySet<string> = new Set<string>([
  // Tailwind CSS utility class string in ErrorBanner.tsx variant map (not user-visible copy)
  "bg-[color:color-mix(in_srgb,var(--support-error)_10%,var(--bg-surface))] border-border-strong text-text-primary",
  '- (Change language)', // deliberate English hint beside translated language label
  'Guest feedback', // canonical English identity constant (GUEST_FEEDBACK_LABEL); components render t('sweep.guestFeedback')
  'The Razorpay payment window did not open or closed without telling the page', // diagnostic payload sent to server, never shown to guest
]);

function collectStringLiterals(expr: ts.Expression, out: ts.Node[] = []): ts.Node[] {
  if (ts.isStringLiteral(expr) || ts.isNoSubstitutionTemplateLiteral(expr)) out.push(expr);
  else if (ts.isTemplateExpression(expr)) out.push(expr);
  else if (ts.isParenthesizedExpression(expr)) collectStringLiterals(expr.expression, out);
  else if (ts.isAsExpression(expr)) collectStringLiterals(expr.expression, out);
  else if (ts.isConditionalExpression(expr)) {
    collectStringLiterals(expr.whenTrue, out);
    collectStringLiterals(expr.whenFalse, out);
  } else if (ts.isBinaryExpression(expr)) {
    const k = expr.operatorToken.kind;
    if (
      k === ts.SyntaxKind.BarBarToken ||
      k === ts.SyntaxKind.QuestionQuestionToken ||
      k === ts.SyntaxKind.PlusToken
    ) {
      collectStringLiterals(expr.left, out);
      collectStringLiterals(expr.right, out);
    }
  }
  return out;
}

function literalText(node: ts.Node): string {
  if (ts.isTemplateExpression(node)) {
    return [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(' ');
  }
  return (node as ts.StringLiteral).text;
}

/** Brand / product / acronym tokens that are never translated (lower-case). */
const BRAND_TOKENS = new Set([
  'atlas', 'atlastays', 'whatsapp', 'upi', 'otp', 'qr', 'razorpay', 'google', 'gpay', 'phonepe', 'paytm',
  'instagram', 'facebook', 'airbnb', 'agoda', 'visa', 'mastercard', 'rupay', 'amex', 'gst', 'pdf', 'sms',
  'id', 'inr', 'usd', 'eur', 'gbp', 'pm', 'am', 'ist', 'utc',
  // AI voice persona proper names and the English endonym (language names are shown in their own language by design)
  'saanvi', 'arjun', 'meera', 'rohan', 'english',
]);

/**
 * A literal is user-visible English when it has 2+ real English words (brand tokens
 * excluded), OR is a single Capitalised word (3+ letters, e.g. "Tonight"), OR is an
 * "e.g." example. Single lower-case / camelCase / snake / kebab / UPPER tokens are
 * treated as enum-like identifiers (CSS classes, keys, event names) and skipped.
 */
function isUserVisibleLiteral(raw: string): boolean {
  const text = normalizeText(raw);
  if (!text || NON_USER_FACING_ALLOWLIST.has(text)) return false;
  if (!/[A-Za-z]/.test(text)) return false;
  if (/^(https?:|\/|#|\.|data:|mailto:|tel:)/i.test(text)) return false;
  if (/^e\.g\./i.test(text)) return true;
  const words = (text.match(ENGLISH_WORD_RE) ?? []).filter((w) => !BRAND_TOKENS.has(w.toLowerCase()));
  if (/\s/.test(text)) return words.length >= 2;
  const bare = text.replace(/[.!?:]$/, '');
  return /^[A-Z][a-z]{2,}$/.test(bare) && !BRAND_TOKENS.has(bare.toLowerCase());
}
/**
 * Inspects a TSX module via the TypeScript compiler AST and reports hardcoded
 * English phrases in `JsxText` nodes and static `placeholder="..."` attributes.
 */
export function findHardcodedJsxEnglish(
  sourceText: string,
  fileName: string,
): HardcodedEnglishFinding[] {
  const sourceFile = ts.createSourceFile(
    fileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith('.ts') ? ts.ScriptKind.TS : ts.ScriptKind.TSX,
  );
  const findings: HardcodedEnglishFinding[] = [];

  const visit = (node: ts.Node) => {
    const pushLiterals = (expr: ts.Expression | undefined, kind: HardcodedEnglishFinding['kind']) => {
      if (!expr) return;
      for (const lit of collectStringLiterals(expr)) {
        const text = literalText(lit);
        if (!isUserVisibleLiteral(text)) continue;
        const { line } = sourceFile.getLineAndCharacterOfPosition(lit.getStart(sourceFile));
        findings.push({ file: fileName, line: line + 1, kind, text: normalizeText(text), start: lit.getStart(sourceFile) });
      }
    };
    if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) || (ts.isJsxAttribute(node) && ts.isJsxNamespacedName(node.name))) {
      const attrName = node.name.getText(sourceFile);
      if (USER_VISIBLE_JSX_PROPS.has(attrName) && node.initializer) {
        if (ts.isStringLiteral(node.initializer)) {
          if (attrName !== 'placeholder') pushLiterals(node.initializer, 'attr-literal'); // placeholder literals reported below as 'placeholder'
        }
        else if (ts.isJsxExpression(node.initializer)) pushLiterals(node.initializer.expression, 'attr-literal');
      }
    } else if (ts.isPropertyAssignment(node)) {
      const key = ts.isIdentifier(node.name) || ts.isStringLiteral(node.name) ? node.name.text : '';
      if (USER_VISIBLE_PROP_KEYS.has(key)) pushLiterals(node.initializer, 'prop-literal');
    } else if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && USER_VISIBLE_CONST_RE.test(node.name.text)) {
      pushLiterals(node.initializer, 'prop-literal');
    } else if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const callee = node.expression;
      const isSetter = ts.isIdentifier(callee) && USER_VISIBLE_CALL_RE.test(callee.text);
      const isToastMethod =
        ts.isPropertyAccessExpression(callee) &&
        ts.isIdentifier(callee.expression) &&
        callee.expression.text === 'toast' &&
        USER_VISIBLE_TOAST_METHODS.has(callee.name.text);
      if (isSetter || isToastMethod) pushLiterals(node.arguments[0], 'setter-literal');
    }
    if (ts.isJsxText(node) && !node.containsOnlyTriviaWhiteSpaces) {
      const normalized = normalizeText(node.getText(sourceFile));
      if (isHardcodedEnglishPhrase(normalized)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(node.getStart(sourceFile));
        findings.push({
          file: fileName,
          line: line + 1,
          kind: 'jsx-text',
          text: normalized,
          start: node.getStart(sourceFile),
        });
      }
    } else if (
      ts.isJsxAttribute(node) &&
      ts.isIdentifier(node.name) &&
      node.name.text === 'placeholder' &&
      node.initializer &&
      ts.isStringLiteral(node.initializer)
    ) {
      const normalized = normalizeText(node.initializer.text);
      if (isHardcodedEnglishPhrase(normalized) || isUserVisibleLiteral(normalized)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(
          node.initializer.getStart(sourceFile),
        );
        findings.push({
          file: fileName,
          line: line + 1,
          kind: 'placeholder',
          text: normalized,
          start: node.initializer.getStart(sourceFile),
        });
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return findings;
}

/**
 * Extracts all static string keys passed to `t('...')` or `translate('...')`
 * in a TS/TSX file so tests can assert zero missing/typo'd translation keys.
 */
export function extractTranslationKeyUsages(
  sourceText: string,
  fileName: string,
): Array<{ file: string; line: number; key: string }> {
  const sourceFile = ts.createSourceFile(
    fileName,
    sourceText,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const usages: Array<{ file: string; line: number; key: string }> = [];

  const visit = (node: ts.Node) => {
    if (ts.isCallExpression(node) && node.arguments.length >= 1) {
      const callee = node.expression;
      const isTranslationCall =
        (ts.isIdentifier(callee) && (callee.text === 't' || callee.text === 'translate')) ||
        (ts.isPropertyAccessExpression(callee) &&
          (callee.name.text === 't' || callee.name.text === 'translate'));

      if (isTranslationCall) {
        const firstArg = node.arguments[0];
        if (ts.isStringLiteral(firstArg) || ts.isNoSubstitutionTemplateLiteral(firstArg)) {
          const { line } = sourceFile.getLineAndCharacterOfPosition(firstArg.getStart(sourceFile));
          usages.push({
            file: fileName,
            line: line + 1,
            key: firstArg.text,
          });
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sourceFile);
  return usages;
}
