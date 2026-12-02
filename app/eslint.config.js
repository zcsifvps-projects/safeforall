import globals from "globals";
import pluginJs from "@eslint/js";
import pluginReactHooks from "eslint-plugin-react-hooks";
import pluginUnusedImports from "eslint-plugin-unused-imports";

// ESLint 10, flat config. Components used only inside JSX are not reported as unused:
// capitalised names are skipped by the pattern below.
export default [
  { ignores: ["dist/**", "node_modules/**", "src/components/ui/**", "src/lib/**", "backend-reference/**"] },
  {
    files: ["src/**/*.{js,jsx}"],
    ...pluginJs.configs.recommended,
    languageOptions: {
      globals: { ...globals.browser },
      parserOptions: { ecmaVersion: 2022, sourceType: "module", ecmaFeatures: { jsx: true } },
    },
    plugins: { "react-hooks": pluginReactHooks, "unused-imports": pluginUnusedImports },
    rules: {
      "no-unused-vars": "off",
      "unused-imports/no-unused-vars": ["warn", { vars: "all", varsIgnorePattern: "^[A-Z_]", args: "after-used", argsIgnorePattern: "^_" }],
      "react-hooks/rules-of-hooks": "error",
    },
  },
];
