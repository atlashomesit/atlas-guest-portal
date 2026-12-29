/**
 * ESLint rule: atlas/no-opacity-zero-img-without-complete-sync
 *
 * TASK-10300104 (P0): Prevents storefront images from disappearing permanently after page reload
 * when a browser resolves a cached image before React runs mount effects.
 *
 * Flags any React component that hides an image via `opacity-0` or `display: 'none'` and relies on
 * an image `onLoad` handler to reveal it:
 *   1. Without syncing already-cached images via BOTH `.complete` and `.naturalWidth` (in a
 *      `useLayoutEffect` or callback ref), OR
 *   2. While resetting load state unconditionally inside `useEffect` (which fires AFTER a cached
 *      image's `onLoad` on mount and wipes `isLoaded` back to `false` forever).
 */

function isImageElementName(nameNode) {
  if (!nameNode) return false;
  if (nameNode.type === 'JSXIdentifier') {
    return nameNode.name === 'img' || nameNode.name === 'OptimizedImage';
  }
  return false;
}

function getCalleeName(callee) {
  if (!callee) return '';
  if (callee.type === 'Identifier') return callee.name;
  if (callee.type === 'MemberExpression' && !callee.computed && callee.property.type === 'Identifier') {
    return callee.property.name;
  }
  return '';
}

function containsOpacityZeroText(text) {
  return typeof text === 'string' && /\bopacity-0\b/.test(text);
}

function walkAst(node, visit, visited = new Set()) {
  if (!node || typeof node !== 'object' || visited.has(node)) return;
  visited.add(node);
  visit(node);
  for (const key of Object.keys(node)) {
    if (key === 'parent') continue;
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) {
        if (item && typeof item.type === 'string') walkAst(item, visit, visited);
      }
    } else if (child && typeof child.type === 'string') {
      walkAst(child, visit, visited);
    }
  }
}

function analyzeComponentBody(bodyNode) {
  const imageOnLoadNodes = [];
  let hasOpacityZeroToggle = false;
  let hasDisplayNoneToggle = false;
  let readsComplete = false;
  let readsNaturalWidth = false;
  const unconditionalUseEffectResets = [];

  walkAst(bodyNode, (node) => {
    if (node.type === 'JSXOpeningElement' && isImageElementName(node.name)) {
      const hasOnLoad = node.attributes.some(
        (attr) => attr.type === 'JSXAttribute' && attr.name?.type === 'JSXIdentifier' && attr.name.name === 'onLoad',
      );
      if (hasOnLoad) {
        imageOnLoadNodes.push(node);
      }
    }

    if (node.type === 'Literal' && containsOpacityZeroText(node.value)) {
      hasOpacityZeroToggle = true;
    }
    if (node.type === 'TemplateElement' && containsOpacityZeroText(node.value?.raw)) {
      hasOpacityZeroToggle = true;
    }

    if (
      node.type === 'Property' &&
      !node.computed &&
      ((node.key.type === 'Identifier' && node.key.name === 'display') ||
        (node.key.type === 'Literal' && node.key.value === 'display'))
    ) {
      let hasNoneLiteral = false;
      walkAst(node.value, (inner) => {
        if (inner.type === 'Literal' && inner.value === 'none') {
          hasNoneLiteral = true;
        }
      });
      if (hasNoneLiteral) {
        hasDisplayNoneToggle = true;
      }
    }

    if (node.type === 'MemberExpression' && !node.computed && node.property.type === 'Identifier') {
      if (node.property.name === 'complete') readsComplete = true;
      if (node.property.name === 'naturalWidth') readsNaturalWidth = true;
    }

    if (node.type === 'CallExpression' && getCalleeName(node.callee) === 'useEffect') {
      const callback = node.arguments[0];
      if (callback && (callback.type === 'ArrowFunctionExpression' || callback.type === 'FunctionExpression')) {
        let resetsLoadedFalse = false;
        let hasRefGuard = false;
        let checksCompleteInside = false;

        walkAst(callback.body, (inner) => {
          if (
            inner.type === 'CallExpression' &&
            inner.callee.type === 'Identifier' &&
            /^set(?:Is)?Loaded$/i.test(inner.callee.name) &&
            inner.arguments.length === 1 &&
            inner.arguments[0].type === 'Literal' &&
            inner.arguments[0].value === false
          ) {
            resetsLoadedFalse = true;
          }
          if (
            inner.type === 'MemberExpression' &&
            !inner.computed &&
            inner.property.type === 'Identifier' &&
            inner.property.name === 'current'
          ) {
            hasRefGuard = true;
          }
          if (
            inner.type === 'MemberExpression' &&
            !inner.computed &&
            inner.property.type === 'Identifier' &&
            inner.property.name === 'complete'
          ) {
            checksCompleteInside = true;
          }
        });

        if (resetsLoadedFalse && !hasRefGuard && !checksCompleteInside) {
          unconditionalUseEffectResets.push(node);
        }
      }
    }
  });

  return {
    imageOnLoadNodes,
    hasOpacityZeroToggle,
    hasDisplayNoneToggle,
    readsComplete,
    readsNaturalWidth,
    unconditionalUseEffectResets,
  };
}

/** @type {import('eslint').Rule.RuleModule} */
export default {
  meta: {
    type: 'problem',
    docs: {
      description:
        'Disallow hiding images via opacity-0 or display:none toggled by onLoad without syncing img.complete && img.naturalWidth > 0 or with unconditional mount useEffect resets',
    },
    schema: [],
    messages: {
      missingCompleteSync:
        'TASK-10300104: Image visibility is gated on onLoad with opacity-0 or display:none without syncing cached images via img.complete && img.naturalWidth > 0. Check both in useLayoutEffect / callback ref so cached images never stay invisible on reload.',
      unconditionalEffectReset:
        'TASK-10300104: Resetting image loaded state to false unconditionally inside useEffect wipes cached onLoad results on initial mount. Track the previous src key in a ref (never reset on mount) and sync img.complete && img.naturalWidth > 0 in useLayoutEffect.',
    },
  },
  create(context) {
    const filename = context.getFilename?.() ?? context.filename ?? '';
    if (/\.(test|spec)\.[tj]sx?$/.test(filename)) return {};

    const reported = new Set();

    function checkFunction(fnNode) {
      if (!fnNode.body) return;
      const result = analyzeComponentBody(fnNode.body);
      if (result.imageOnLoadNodes.length === 0) return;
      if (!result.hasOpacityZeroToggle && !result.hasDisplayNoneToggle) return;

      if (!result.readsComplete || !result.readsNaturalWidth) {
        const target = result.imageOnLoadNodes[0];
        if (!reported.has(target)) {
          reported.add(target);
          context.report({ node: target, messageId: 'missingCompleteSync' });
        }
      }

      for (const effectNode of result.unconditionalUseEffectResets) {
        if (!reported.has(effectNode)) {
          reported.add(effectNode);
          context.report({ node: effectNode, messageId: 'unconditionalEffectReset' });
        }
      }
    }

    return {
      FunctionDeclaration: checkFunction,
      FunctionExpression: checkFunction,
      ArrowFunctionExpression: checkFunction,
    };
  },
};
