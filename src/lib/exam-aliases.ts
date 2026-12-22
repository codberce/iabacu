import aliases from "../data/bac-aliases.json";

export const examAliases: Readonly<Record<string, string>> = Object.fromEntries(
  aliases.map(({ fromId, canonicalId }) => [fromId, canonicalId]),
);
