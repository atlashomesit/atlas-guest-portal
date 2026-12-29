/**
 * ESLint rule: atlas/no-blank-window-document-write
 *
 * TASK-10300107: Bans `window.open("", ...)` / `window.open("about:blank", ...)` and any
 * `document.write(...)` / `*.document.write(...)` / `document.writeln(...)` call in guest portal
 * source code. Opening a blank tab with `noopener,noreferrer` detaches the window handle on iOS
 * Safari / modern browsers and leaves guests staring at an empty `about:blank` page. Use a
 * same-origin `Blob` URL (`URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }))`)
 * or a hidden `iframe.srcdoc` print frame instead.
 */

function unwrapChain(node) {
  return node && node.type === 'ChainExpression' ? node.expression : node;
}

function getStaticStringValue(node) {
  if (!node) return null;
  if (node.type === 'Literal' && typeof node.value === 'string') {
    return node.value;
  }
  if (node.type === 'TemplateLiteral' && node.expressions.length === 0 && node.quasis.length === 1) {
    return node.quasis[0].value.cooked ?? node.quasis[0].value.raw;
  }
  return null;
}

function isWindowOpenCall(callee) {
  const unwrapped = unwrapChain(callee);
  if (!unwrapped) return false;
  if (unwrapped.type === 'MemberExpression' && !unwrapped.computed && unwrapped.property.type === 'Identifier') {
    if (unwrapped.property.name !== 'open') return false;
    const obj = unwrapChain(unwrapped.object);
    return (
      obj &&
      obj.type === 'Identifier' &&
      (obj.name === 'window' || obj.name === 'globalThis' || obj.name === 'self')
    );
  }
  return false;
}

function isDocumentWriteCall(callee) {
  const unwrapped = unwrapChain(callee);
  if (!unwrapped || unwrapped.type !== 'MemberExpression' || unwrapped.computed) return false;
  if (unwrapped.property.type !== 'Identifier') return false;
  if (unwrapped.property.name !== 'write' && unwrapped.property.name !== 'writeln') return false;

  const obj = unwrapChain(unwrapped.object);
  if (!obj) return false;
  // Direct `document.write(...)`
  if (obj.type === 'Identifier' && obj.name === 'document') return true;
  // Any `*.document.write(...)` (e.g. `win.document.write(...)`, `frameWin?.document.write(...)`)
  if (
    obj.type === 'MemberExpression' &&
    !obj.computed &&
    obj.property.type === 'Identifier' &&
    obj.property.name === 'document'
  ) {
    return true;
  }
  return false;
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow blank window.open("", ...) popups and document.write() / *.document.write() calls; use Blob URLs or iframe.srcdoc instead',
    },
    schema: [],
    messages: {
      noDocumentWrite:
        'TASK-10300107: Avoid document.write()/writeln() (breaks with detached/sandboxed windows on iOS Safari). Render printable HTML via a text/html Blob URL or iframe.srcdoc instead.',
      noBlankWindowOpen:
        'TASK-10300107: Avoid opening a blank window via window.open("{{url}}", ...), which produces an empty about:blank tab on iOS Safari. Open a same-origin Blob URL or print via iframe.srcdoc instead.',
    },
  },
  create(context) {
    const filename = context.getFilename?.() ?? context.filename ?? '';
    if (/\.(test|spec)\.[tj]sx?$/.test(filename)) return {};

    return {
      CallExpression(node) {
        if (isDocumentWriteCall(node.callee)) {
          context.report({
            node,
            messageId: 'noDocumentWrite',
          });
          return;
        }

        if (isWindowOpenCall(node.callee)) {
          const firstArg = node.arguments[0];
          const urlValue = getStaticStringValue(firstArg);
          if (urlValue !== null) {
            const normalized = urlValue.trim().toLowerCase();
            if (normalized === '' || normalized === 'about:blank') {
              context.report({
                node,
                messageId: 'noBlankWindowOpen',
                data: { url: urlValue },
              });
            }
          }
        }
      },
    };
  },
};
