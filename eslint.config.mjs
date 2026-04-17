import eslint from "@eslint/js";
import tseslint from "typescript-eslint";
import eslintConfigPrettier from "eslint-config-prettier";

export default tseslint.config(
  // Base recommended rules
  eslint.configs.recommended,
  ...tseslint.configs.recommended,

  // Prettier compat — disables formatting rules that conflict
  eslintConfigPrettier,

  // Global ignores
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/.next/**",
      "**/out/**",
      "**/.turbo/**",
      "**/coverage/**",
      "**/next-env.d.ts",
    ],
  },

  // TypeScript overrides
  {
    files: ["**/*.ts", "**/*.tsx"],
    rules: {
      // Strict: no any
      "@typescript-eslint/no-explicit-any": "error",

      // Allow unused vars prefixed with _
      "@typescript-eslint/no-unused-vars": [
        "error",
        {
          argsIgnorePattern: "^_",
          varsIgnorePattern: "^_",
          caughtErrorsIgnorePattern: "^_",
        },
      ],

      // Allow empty catch blocks (used throughout for ignoring errors)
      "no-empty": ["error", { allowEmptyCatch: true }],

      // Prefer const
      "prefer-const": "error",

      // No var
      "no-var": "error",
    },
  },

  // Dashboard (React) specific rules
  {
    files: ["dashboard/**/*.tsx", "dashboard/**/*.ts"],
    rules: {
      // Next.js pages use default exports
      "import/no-default-export": "off",
    },
  },

  // SQL files, configs, etc.
  {
    files: ["**/*.js", "**/*.mjs"],
    rules: {
      "@typescript-eslint/no-require-imports": "off",
    },
  },
);
