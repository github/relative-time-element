import {fixupPluginRules} from '@eslint/compat'
import {defineConfig, globalIgnores} from 'eslint/config'
import customElements from 'eslint-plugin-custom-elements'
import github from 'eslint-plugin-github'
import globals from 'globals'

const {browser, recommended, typescript} = github.getFlatConfigs()

export default defineConfig(
  globalIgnores(['dist/', '**/.*', 'eslint.config.js']),
  {
    files: ['**/*.{js,ts}'],
    extends: [browser, recommended, typescript],
    languageOptions: {ecmaVersion: 2021},
    plugins: {'custom-elements': fixupPluginRules(customElements)},
    rules: {
      ...customElements.configs.recommended.rules,
      'custom-elements/tag-name-matches-class': ['error', {suffix: 'Element'}],
      'custom-elements/define-tag-after-class-definition': 'off',
      'custom-elements/no-method-prefixed-with-on': 'off',
      'custom-elements/expose-class-on-global': 'off',
      'import/extensions': ['error', 'always'],
      'import/no-unresolved': 'off',
    },
  },
  {
    files: ['src/*-define.ts'],
    rules: {'@typescript-eslint/no-namespace': 'off'},
  },
  {
    files: ['test/**/*.js'],
    languageOptions: {globals: globals.mocha},
    rules: {
      'github/unescaped-html-literal': 'off',
      'github/no-inner-html': 'off',
      'i18n-text/no-en': 'off',
    },
  },
)
