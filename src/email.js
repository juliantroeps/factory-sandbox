export const isValidEmail = (address) => {
  if (typeof address !== "string" || address === "") return false;
  if (/\s/.test(address)) return false;
  const parts = address.split("@");
  if (parts.length !== 2 || parts[0] === "") return false;
  const labels = parts[1].split(".");
  return labels.length >= 2 && labels.every((label) => label !== "");
};
