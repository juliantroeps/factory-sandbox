import { expect, test } from "vitest";
import { slugify } from "../src/tickets";

test("slugify turns spaces into hyphens", () => {
  expect(slugify("Fix the login page")).toBe("fix-the-login-page");
});

test.each([
  ["  Hello,   World!", "hello-world"],
  ["  Fix   the login page  ", "fix-the-login-page"],
  ["Don't panic", "don-t-panic"],
  ["?!", ""],
  ["", ""],
  ["   ", ""],
])("slugify leaves single hyphens between words only: %j", (title, slug) => {
  expect(slugify(title)).toBe(slug);
});

test("slugify removes accents and keeps digits", () => {
  expect(slugify("Café menu 2")).toBe("cafe-menu-2");
});

test("slugify leaves out non-Latin letters", () => {
  expect(slugify("日本語")).toBe("");
});

test.each(["Ship it 👍", "👍 Ship it", "Ship 👍 it", "Ship👍it"])(
  "slugify leaves out emojis and separates words at them: %j",
  (title) => {
    expect(slugify(title)).toBe("ship-it");
  },
);

test.each(["Ship \u2139\uFE0F it", "Ship\u2122\uFE0Fit", "Ship \u24C2\uFE0F it"])(
  "slugify leaves out emojis that normalize to letters: %j",
  (title) => {
    expect(slugify(title)).toBe("ship-it");
  },
);

test.each(["👍", "\u2139\uFE0F"])(
  "slugify returns nothing for a title of emojis only: %j",
  (title) => {
    expect(slugify(title)).toBe("");
  },
);

test.each([
  ["skin tone", "Ship \u{1F44D}\u{1F3FD} it", "ship-it"],
  ["joined", "Ship \u{1F469}\u200D\u{1F4BB} it", "ship-it"],
  ["variation selector", "Ship \u2764\uFE0F it", "ship-it"],
  ["keycap", "Step 1\uFE0F\u20E3", "step-1"],
])("slugify handles an emoji of several code points: %s", (_, title, slug) => {
  expect(slugify(title)).toBe(slug);
});
