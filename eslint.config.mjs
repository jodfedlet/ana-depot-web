import js from "@eslint/js";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: [".next/**", ".open-next/**", "e2e/.state/**", "dist/**", ".wrangler/**", "coverage/**", "playwright-report/**", "test-results/**", "node_modules/**", "artifacts/**", ".e2e-state/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", caughtErrorsIgnorePattern: "^_" }],
      "no-empty": ["error", { allowEmptyCatch: true }],
      // Money is formatted by Intl with a narrow no-break space: tests match it literally inside strings and regular expressions.
      "no-irregular-whitespace": ["error", { skipStrings: true, skipRegExps: true, skipTemplates: true }],
    },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    languageOptions: { globals: { ...globals.browser } },
    plugins: { "react-hooks": reactHooks, "jsx-a11y": jsxA11y },
    rules: {
      ...reactHooks.configs.recommended.rules,
      ...jsxA11y.flatConfigs.recommended.rules,
      // jsx-a11y exceptions, each an intentional pattern verified by the axe suites (npm run e2e:a11y):
      //  - scrollable tables are focusable regions (tabIndex=0) so keyboard users can scroll them: axe's scrollable-region-focusable REQUIRES this;
      //  - dialogs and the search drawer focus their first field on open (the dialog pattern), never on page load;
      //  - search suggestions are options of an aria-activedescendant combobox: the input handles the keyboard, the click is the pointer path;
      //  - the native <dialog> backdrop click closes it (Escape is native);
      //  - Link forwards its children through props.
      "jsx-a11y/no-noninteractive-tabindex": "off",
      "jsx-a11y/no-autofocus": "off",
      "jsx-a11y/click-events-have-key-events": "off",
      "jsx-a11y/no-noninteractive-element-interactions": "off",
      "jsx-a11y/anchor-has-content": "off",
      "jsx-a11y/label-has-associated-control": ["error", { assert: "either", depth: 4 }],
      "no-restricted-imports": ["error", { patterns: [{ group: ["next", "next/*", "@opennextjs/*"], message: "Next.js was removed (static Vite SPA)." }] }],
    },
  },
  // The registry's shadcn files are kept byte-for-byte (src/components/auth-block/ui; CardTitle receives its text through props).
  { files: ["src/components/auth-block/ui/**"], rules: { "jsx-a11y/heading-has-content": "off" } },
  // Classic scripts: the service worker (policy.js is also evaluated by its unit test) and the static offline page.
  { files: ["src/pwa/**/*.js"], languageOptions: { sourceType: "script", globals: { ...globals.serviceworker, module: "readonly" } }, rules: { "no-redeclare": "off" } },
  { files: ["public/**/*.js"], languageOptions: { sourceType: "script", globals: { ...globals.browser } } },
  { files: ["scripts/**/*.{js,mjs}", "testing/**/*.mjs", "vite/**/*.ts", "*.config.{ts,mjs}", "vitest.setup.ts"], languageOptions: { globals: { ...globals.node } } },
  // Browser suites: Node scripts whose page.evaluate() callbacks run in the page (document, window, caches, axe).
  // k6 scripts run inside k6, which provides these globals (testing/performance)
  { files: ["testing/performance/*.js"], languageOptions: { globals: { __ENV: "readonly", __VU: "readonly", __ITER: "readonly" } } },
  { files: ["e2e/**/*.{js,mjs,ts}", "scripts/generate-pwa-icons.mjs"], languageOptions: { globals: { ...globals.node, ...globals.browser, caches: "readonly", axe: "readonly" } } },
);
