/**
 * Test harness for no-atlas-string-leak eslint rule (RA-006 / TASK-10300052).
 * Run with: npx vitest run eslint-rules/no-atlas-string-leak.test.mjs
 */
import rule from './no-atlas-string-leak.js';
import { RuleTester } from 'eslint';

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2021,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

ruleTester.run('no-atlas-string-leak', rule, {
  valid: [
    // Marketplace domain and intentional Powered by Atlas attribution remain allowed.
    `const url = 'https://atlastays.com/stays';`,
    `export const POWERED_BY_ATLAS_LABEL = 'Powered by Atlas';`,
    `export const POWERED_BY_ATLAS_BASE_URL = 'https://atlaspms.in/';`,
    `const title = 'Book your stay';`,
    `const slug = 'atlas-homes';`,
    `export function Footer() { return <a href="https://atlaspms.in/">Powered by Atlas</a>; }`,
    // Test files are exempt.
    {
      filename: 'src/components/Sample.test.tsx',
      code: `const fixture = 'Thank you for choosing Atlas Homes — Book with Atlas';`,
    },
  ],
  invalid: [
    {
      code: `const msg = 'Thank you for choosing Atlas!';`,
      errors: [{ messageId: 'atlasStringLeak' }],
    },
    {
      code: `const msg = \`Thank you for choosing Atlas, \${name}\`;`,
      errors: [{ messageId: 'atlasStringLeak' }],
    },
    {
      code: `export function Thanks() { return <p>Thank you for choosing Atlas</p>; }`,
      errors: [{ messageId: 'atlasStringLeak' }],
    },
    {
      code: `const brand = 'Welcome to Atlas Homes';`,
      errors: [{ messageId: 'atlasStringLeak' }],
    },
    {
      code: `export function Header() { return <h1>Atlas Homes</h1>; }`,
      errors: [{ messageId: 'atlasStringLeak' }],
    },
    {
      code: `const title = 'Book with Atlas';`,
      errors: [{ messageId: 'atlasStringLeak' }],
    },
    {
      code: `export function Cta() { return <button>Book with Atlas</button>; }`,
      errors: [{ messageId: 'atlasStringLeak' }],
    },
    {
      code: `const legacy = 'Atlas Homestays';`,
      errors: [{ messageId: 'atlasStringLeak' }],
    },
  ],
});
