# factory-sandbox

Throwaway target repo for factory e2e runs.

## API Reference

- `sum(a, b)`: adds two numbers.
- `clamp(value, min, max)`: limits a value to the range `[min, max]`. Throws `RangeError` when `min > max`.
- `slugify(text)`: turns text into a lowercase URL slug with `-` separators.
- `truncate(text, max)`: shortens text to at most `max` characters and ends it with `…`.
- `isValidEmail(address)`: checks that a string looks like an email address (`local@domain.tld`).
