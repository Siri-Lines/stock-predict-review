import nextCoreWebVitals from 'eslint-config-next/core-web-vitals';

/**
 * eslint-config-next 16 exports a native flat-config array (it already includes
 * `next/typescript`), so no FlatCompat layer is needed — which is also why this
 * project can stay on ESLint 9 rather than being forced onto 10's stricter
 * config handling.
 */
const config = [
  {
    ignores: [
      '.next/**',
      'node_modules/**',
      'coverage/**',
      'playwright-report/**',
      'test-results/**',
      'next-env.d.ts',
      /**
       * Tool state, not source: local logs, screenshots, and any build directory
       * parked here while a rebuild is in flight. Linting it reports hundreds of
       * errors in generated bundles that nobody wrote.
       */
      '.workbuddy/**',
    ],
  },
  ...nextCoreWebVitals,
];

export default config;
