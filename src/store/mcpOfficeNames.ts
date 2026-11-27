import type { AgentClientActivity } from "../account/native";

export type McpOfficeNumbers = ReadonlyMap<string, { group: string; number: number }>;

export function shortOfficeName(name: string) {
  const trimmed = name.trim();
  const firstWord = trimmed.split(/[\s_-]+/)[0];
  switch (firstWord.toLowerCase()) {
    case "codex": return "Codex";
    case "claude": return "Claude";
    case "cursor": return "Cursor";
    case "mcp":
    case "client":
      return "";
    default: return firstWord;
  }
}

export function assignMcpOfficeNumbers(previous: McpOfficeNumbers, clients: readonly AgentClientActivity[]): McpOfficeNumbers {
  const groups = new Map<string, string[]>();
  for (const client of clients) {
    const group = shortOfficeName(client.name ?? "").toLowerCase();
    const members = groups.get(group);
    if (members) members.push(client.id);
    else groups.set(group, [client.id]);
  }

  const numbers = new Map<string, { group: string; number: number }>();
  for (const [group, members] of groups) {
    const taken = new Set<number>();
    for (const id of members) {
      const entry = previous.get(id);
      if (entry?.group === group) {
        numbers.set(id, entry);
        taken.add(entry.number);
      }
    }
    if (group && members.length === 1) continue;
    let candidate = 1;
    for (const id of members) {
      if (numbers.has(id)) continue;
      while (taken.has(candidate)) candidate++;
      numbers.set(id, { group, number: candidate++ });
    }
  }
  return numbers;
}
