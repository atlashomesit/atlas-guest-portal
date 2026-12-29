/**
 * Test harness for atlas/no-blank-window-document-write (TASK-10300107).
 * Run with: npx vitest run eslint-rules/no-blank-window-document-write.test.mjs
 */
import rule from './no-blank-window-document-write.js';
import { RuleTester } from 'eslint';

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2021,
    sourceType: 'module',
  },
});

ruleTester.run('no-blank-window-document-write', rule, {
  valid: [
    `const win = window.open(blobUrl, '_blank');`,
    `window.open('https://wa.me/919999999999', '_blank', 'noopener,noreferrer');`,
    `iframe.srcdoc = html;`,
    `stream.write('ok');`,
    {
      filename: 'src/components/booking/StayGuidePrint.test.ts',
      code: `window.open('', '_blank'); document.write('<p>test</p>');`,
    },
  ],
  invalid: [
    {
      code: `window.open('', '_blank', 'noopener,noreferrer');`,
      errors: [{ messageId: 'noBlankWindowOpen' }],
    },
    {
      code: `window.open("", "_blank");`,
      errors: [{ messageId: 'noBlankWindowOpen' }],
    },
    {
      code: `window.open(\`\`, '_blank');`,
      errors: [{ messageId: 'noBlankWindowOpen' }],
    },
    {
      code: `window.open('about:blank', '_blank');`,
      errors: [{ messageId: 'noBlankWindowOpen' }],
    },
    {
      code: `document.write('<h1>Receipt</h1>');`,
      errors: [{ messageId: 'noDocumentWrite' }],
    },
    {
      code: `frameWin.document.write(html);`,
      errors: [{ messageId: 'noDocumentWrite' }],
    },
    {
      code: `frameWin?.document.write(html);`,
      errors: [{ messageId: 'noDocumentWrite' }],
    },
    {
      code: `win.document.writeln(html);`,
      errors: [{ messageId: 'noDocumentWrite' }],
    },
  ],
});
