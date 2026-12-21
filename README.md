# factory-sandbox

Throwaway target repo for factory e2e runs.

## API Reference

<<<<<<< HEAD
### `src/email.js`

#### `isValidEmail(address)`

Returns `true` for a string with exactly one `@`, a non-empty local part, and a domain with a dot and non-empty labels on both sides. Returns `false` for anything else (non-strings, empty strings, whitespace, missing or repeated `@`, domains without a dot or starting/ending with a dot).

```js
isValidEmail("a@b.co"); // true
```
=======
- `sum(a, b)`: adds two numbers.
- `clamp(value, min, max)`: limits a value to the range `[min, max]`.
- `slugify(text)`: turns text into a lowercase URL slug with `-` separators.
- `truncate(text, max)`: shortens text to at most `max` characters and ends it with `…`.
>>>>>>> origin/main
