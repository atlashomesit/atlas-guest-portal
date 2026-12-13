import ts from 'typescript';

export interface HardcodedEnglishFinding {
  file: string;
  line: number;
  kind: 'jsx-text' | 'placeholder';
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
