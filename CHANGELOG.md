# Changelog

## Unreleased

- Email address validator (`src/email.js`).
- `capitalize` string helper (`src/strings.js`).
- `wordCount` string helper (`src/strings.js`) (SBX-29)
- `clamp` helper (`src/clamp.js`); `clamp` from `src/sum.js` now re-exports it and throws `RangeError` when `min > max` (SBX-30)
