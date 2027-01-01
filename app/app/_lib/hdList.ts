// Written by scripts/models/hd/stamp.py. Do not edit by hand.
/** Model ids (see modelList.ts) that also have a detailed version in /models/hd, with the version of its files. */
const HD: Record<string, string> = {
  c150: "657ffe93",
  c152: "0cb6cb18",
  c172: "0b797002",
  c182: "bca2498f",
  da40: "9e7036a7",
  da42: "de68dd43",
  dv20: "1345541e",
  p06t: "3a8b861f",
  pa28: "63b4ace8",
  pa32: "5ced577f",
  sr22: "7af4d0a5",
};

export const hasHd = (id?: string | null) => !!id && id in HD;
export const hdVersion = (id: string) => HD[id] ?? "0";
