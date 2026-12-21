export const clamp = (value, min, max) => {
  if (min > max) throw new RangeError("min must be <= max");
  return value < min ? min : value > max ? max : value;
};
