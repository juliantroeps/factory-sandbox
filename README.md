# factory-sandbox

Throwaway target repo for factory e2e runs.

## API Reference

- `sum(a, b)`: adds two numbers.
- `clamp(value, min, max)`: limits a value to the range `[min, max]`.
- `slugify(text)`: turns text into a lowercase URL slug with `-` separators.
- `truncate(text, max)`: shortens text to at most `max` characters and ends it with `…`.
- `isValidEmail(address)` (`src/email.js`): returns `true` for a string with exactly one `@`, a non-empty local part, and a domain with a dot and non-empty labels on both sides; `false` for anything else (non-strings, empty string, whitespace, missing or repeated `@`, domain without a dot or starting/ending with a dot). Example: `isValidEmail("a@b.co") // true`.
