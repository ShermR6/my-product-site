/** Model ids (see modelList.ts) that also have a detailed version in /models/hd. */
const HD = new Set(["c172"]);

export const hasHd = (id?: string | null) => !!id && HD.has(id);
