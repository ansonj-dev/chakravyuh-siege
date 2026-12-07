import { defineConfig } from 'eslint/config';
import globals from 'globals';
import js from '@eslint/js';
import tseslint from 'typescript-eslint';

const area = (dir, project, g) => ({
  extends: [js.configs.recommended, ...tseslint.configs.recommended],
  files: [`src/${dir}/**/*.ts`],
  languageOptions: {
    ecmaVersion: 2023,
    globals: g,
    parserOptions: { project: [project], tsconfigRootDir: import.meta.dirname },
  },
});

export default defineConfig([
  { ignores: ['dist/**', 'node_modules/**'] },
  area('server', './tools/tsconfig.server.json', globals.node),
  area('shared', './tools/tsconfig.shared.json', globals.browser),
  area('client', './tools/tsconfig.client.json', globals.browser),
]);
