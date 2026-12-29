/**
 * Test harness for atlas/no-opacity-zero-img-without-complete-sync (TASK-10300104).
 * Run with: npx vitest run eslint-rules/no-opacity-zero-img-without-complete-sync.test.mjs
 */
import rule from './no-opacity-zero-img-without-complete-sync.js';
import { RuleTester } from 'eslint';

const ruleTester = new RuleTester({
  languageOptions: {
    ecmaVersion: 2021,
    sourceType: 'module',
    parserOptions: { ecmaFeatures: { jsx: true } },
  },
});

ruleTester.run('no-opacity-zero-img-without-complete-sync', rule, {
  valid: [
    // Syncs cached images via img.complete && img.naturalWidth > 0 and guards reset with prevSrcRef
    `
      export function GoodImage({ src }) {
        const [isLoaded, setIsLoaded] = React.useState(false);
        const imgRef = React.useRef(null);
        const prevSrcRef = React.useRef(src);
        React.useLayoutEffect(() => {
          const img = imgRef.current;
          const done = Boolean(img && img.complete && img.naturalWidth > 0);
          if (prevSrcRef.current !== src) {
            prevSrcRef.current = src;
            setIsLoaded(done);
            return;
          }
          if (done) setIsLoaded(true);
        }, [src]);
        return <img ref={imgRef} src={src} className={isLoaded ? 'opacity-100' : 'opacity-0'} onLoad={() => setIsLoaded(true)} />;
      }
    `,
    // Does not hide the image at all
    `
      export function VisibleImage({ src }) {
        return <img src={src} className="opacity-100" />;
      }
    `,
    // Test files are exempt
    {
      filename: 'src/components/Sample.test.tsx',
      code: `
        export function Fixture({ src }) {
          const [loaded, setLoaded] = useState(false);
          useEffect(() => { setLoaded(false); }, [src]);
          return <img src={src} className={loaded ? 'opacity-100' : 'opacity-0'} onLoad={() => setLoaded(true)} />;
        }
      `,
    },
  ],
  invalid: [
    // Missing complete + naturalWidth sync AND unconditional useEffect reset
    {
      code: `
        export function BrokenImage({ src }) {
          const [isLoaded, setIsLoaded] = React.useState(false);
          React.useEffect(() => {
            setIsLoaded(false);
          }, [src]);
          return <img src={src} className={isLoaded ? 'opacity-100' : 'opacity-0'} onLoad={() => setIsLoaded(true)} />;
        }
      `,
      errors: [{ messageId: 'unconditionalEffectReset' }, { messageId: 'missingCompleteSync' }],
    },
    // display: none wrapper gated on OptimizedImage onLoad without complete/naturalWidth check
    {
      code: `
        export function BrokenCover({ src }) {
          const [loaded, setLoaded] = useState(false);
          useEffect(() => { setLoaded(false); }, [src]);
          return (
            <div style={{ display: loaded ? undefined : 'none' }}>
              <OptimizedImage src={src} onLoad={() => setLoaded(true)} />
            </div>
          );
        }
      `,
      errors: [{ messageId: 'unconditionalEffectReset' }, { messageId: 'missingCompleteSync' }],
    },
    // Missing naturalWidth check (complete alone is true for broken images too)
    {
      code: `
        export function HalfFixedImage({ src }) {
          const [isLoaded, setIsLoaded] = React.useState(false);
          const imgRef = React.useRef(null);
          React.useLayoutEffect(() => {
            if (imgRef.current && imgRef.current.complete) setIsLoaded(true);
          }, [src]);
          return <img ref={imgRef} src={src} className={isLoaded ? 'opacity-100' : 'opacity-0'} onLoad={() => setIsLoaded(true)} />;
        }
      `,
      errors: [{ messageId: 'missingCompleteSync' }],
    },
  ],
});
