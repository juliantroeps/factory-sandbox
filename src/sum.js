export const sum = (a, b) => a + b;

export const divide = (a, b) => {
  if (b === 0) throw new RangeError("Division by zero");
  return a / b;
};
