import ts from 'typescript';

export interface HardcodedEnglishFinding {
  file: string;
  line: number;
  kind: 'jsx-text' | 'placeholder' | 'attr-literal' | 'prop-literal' | 'setter-literal';
  text: string;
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

  // Single-word English headings/CTAs >= 4 chars inside JSX text (excluding URLs/paths/tokens).
  if (words.length === 1 && words[0].length >= 4 && !/[/:_@.]/.test(text)) {
    return true;
  }

  return false;
}

/** JSX props whose string value is read by a guest (screen readers, tooltips, labels). */
const USER_VISIBLE_JSX_PROPS = new Set(['aria-label', 'title', 'alt', 'label', 'aria-placeholder', 'aria-description']);
/** Object-literal keys whose string value is rendered to the guest. */
const USER_VISIBLE_PROP_KEYS = new Set([
  'label', 'title', 'alt', 'ariaLabel', 'aria-label', 'error', 'otpError', 'message', 'description', 'subtitle', 'helperText',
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
  '- (Change language)', // deliberate English hint beside translated language label
  'F&B (Dining & Room Service)', // tenant demo/fallback menu seed data, not UI chrome
  'Free-range eggs with herb butter, grilled tomatoes, and toasted multigrain sourdough.', // tenant demo/fallback menu seed data, not UI chrome
  'Freshly brewed estate arabica-robusta blend with frothy milk and jaggery.', // tenant demo/fallback menu seed data, not UI chrome
  'Signature Coorg spiced pork curry served with 3 soft steamed rice rotis.', // tenant demo/fallback menu seed data, not UI chrome
  'Experiences & Activities', // tenant demo/fallback menu seed data, not UI chrome
  '90-minute walk through the coffee and black pepper trails with our resident planter.', // tenant demo/fallback menu seed data, not UI chrome
  'Evening bonfire in your private garden with marinated paneer/chicken skewers.', // tenant demo/fallback menu seed data, not UI chrome
  'Transport & Pickups', // tenant demo/fallback menu seed data, not UI chrome
  'Private air-conditioned sedan transfer to/from nearest transit hub.', // tenant demo/fallback menu seed data, not UI chrome
  'Retail & Minibar', // tenant demo/fallback menu seed data, not UI chrome
  '100% pure raw unprocessed forest honey harvested from estate apiaries.', // tenant demo/fallback menu seed data, not UI chrome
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

function isUserVisibleLiteral(raw: string): boolean {
  const text = normalizeText(raw);
  if (!text || NON_USER_FACING_ALLOWLIST.has(text)) return false;
  if (!/\s/.test(text) || !/[A-Za-z]/.test(text)) return false;
  const words = (text.match(ENGLISH_WORD_RE) ?? []).filter(
    (w) => !IGNORED_STANDALONE_TOKENS.has(w.toLowerCase()),
  );
  return words.length >= 2;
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
    ts.ScriptKind.TSX,
  );
  const findings: HardcodedEnglishFinding[] = [];

  const visit = (node: ts.Node) => {
    const pushLiterals = (expr: ts.Expression | undefined, kind: HardcodedEnglishFinding['kind']) => {
      if (!expr) return;
      for (const lit of collectStringLiterals(expr)) {
        const text = literalText(lit);
        if (!isUserVisibleLiteral(text)) continue;
        const { line } = sourceFile.getLineAndCharacterOfPosition(lit.getStart(sourceFile));
        findings.push({ file: fileName, line: line + 1, kind, text: normalizeText(text) });
      }
    };
    if (ts.isJsxAttribute(node) && ts.isIdentifier(node.name) || (ts.isJsxAttribute(node) && ts.isJsxNamespacedName(node.name))) {
      const attrName = node.name.getText(sourceFile);
      if (USER_VISIBLE_JSX_PROPS.has(attrName) && node.initializer) {
        if (ts.isStringLiteral(node.initializer)) pushLiterals(node.initializer, 'attr-literal');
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
      if (isHardcodedEnglishPhrase(normalized)) {
        const { line } = sourceFile.getLineAndCharacterOfPosition(
          node.initializer.getStart(sourceFile),
        );
        findings.push({
          file: fileName,
          line: line + 1,
          kind: 'placeholder',
          text: normalized,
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
