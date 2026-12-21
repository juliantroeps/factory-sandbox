export const slugify = (text) => {
  if (typeof text !== "string") throw new TypeError("text must be a string");
  return text
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
};

export const truncate = (text, max) => {
  if (typeof text !== "string") throw new TypeError("text must be a string");
  if (!Number.isInteger(max) || max < 1)
    throw new RangeError("max must be an integer >= 1");
  return text.length <= max ? text : text.slice(0, max - 1) + "…";
};

export const capitalize = (text) => {
  if (typeof text !== "string") throw new TypeError("text must be a string");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

export const wordCount = (text) => {
  if (typeof text !== "string") throw new TypeError("text must be a string");
  const trimmed = text.trim();
  return trimmed === "" ? 0 : trimmed.split(/\s+/).length;
};
