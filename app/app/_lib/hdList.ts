// Written by scripts/models/hd/stamp.py. Do not edit by hand.
/** Model ids (see modelList.ts) that also have a detailed version in /models/hd, with the version of its files. */
const HD: Record<string, string> = {
  c150: "92ae2255",
  c152: "4fccfd41",
  c172: "9a891f20",
  c182: "882fe623",
  da40: "22261063",
  da42: "0a757ae5",
  dv20: "e31ddb6f",
  p06t: "547416d0",
  pa28: "9dfa48dd",
  pa32: "06843ab2",
  sr22: "c73a175c",
};

export const hasHd = (id?: string | null) => !!id && id in HD;
export const hdVersion = (id: string) => HD[id] ?? "0";
