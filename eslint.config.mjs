import globals from 'globals';

export default [
  {
    files: ['worker/src/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.worker, ...globals.browser, ...globals.node }
    },
    rules: { 'no-undef': 'error', 'no-unused-vars': ['warn', { args: 'none' }] }
  },
  {
    files: ['public/**/*.js'],
    languageOptions: {
      ecmaVersion: 2023,
      sourceType: 'module',
      globals: { ...globals.browser, VelaCloneProgress: 'readonly' }
    },
    rules: { 'no-undef': 'error', 'no-unused-vars': ['warn', { args: 'none' }] }
  }
];
