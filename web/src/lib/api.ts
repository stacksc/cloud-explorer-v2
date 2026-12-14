export interface Provider {
  id: string;
  name: string;
  command_count: number;
  group_count: number;
}

export interface CommandSummary {
  id: number;
  provider: string;
  path: string;
  name: string;
  full_command: string;
  is_group: boolean;
  child_count: number;
  description: string;
}

export interface Option {
  name: string;
  aliases: string[];
  type: string | null;
  required: boolean;
  help: string;
}

export interface ControlMapping {
  id: string;
  title: string;
  family: string;
  description: string;
  nist_url: string;
  withdrawn: boolean;
  method: "rule" | "reviewed";
  reason: string;
  rule_ids: string[];
  reviewer: string | null;
  review_note: string | null;
  score: number | null;
  narrative: string | null;
  confidence: number | null;
}

export interface CommandDetail extends CommandSummary {
  breadcrumbs: { name: string; path: string }[];
  options: Option[];
  subcommands: CommandSummary[];
  controls: ControlMapping[];
}

export interface SearchResults {
  query: string;
  total: number;
  facets: Record<string, number>;
  hits: (CommandSummary & { rank: number })[];
}

export interface Control {
  id: string;
  title: string;
  family: string;
  description: string;
  nist_url: string;
  withdrawn: boolean;
  command_count: number;
}

export interface ControlFull extends Control {
  guidance: string;
  incorporated_into: string;
  reviewed_count: number;
  provider_counts: Record<string, number>;
  commands: (CommandSummary & { score: number | null })[];
}

export type Strength = "strong" | "good" | "weak";
export interface AskHit extends CommandSummary {
  similarity: number;
  strength: Strength;
}

export interface AskResponse {
  question: string;
  search_text: string;
  providers: string[];
  best: AskHit[];
  related: AskHit[];
  controls: { id: string; title: string; family: string; nist_url: string; withdrawn: boolean; similarity: number | null }[];
  mode: "task" | "controls" | "control";
  control_commands: ControlFull | null;
  topic: string;
  summary: string;
  interpreted_as: string | null;
  command_controls: {
    command: CommandSummary;
    controls: { id: string; title: string; family: string; nist_url: string; withdrawn: boolean; rank: number; method: "rule" | "reviewed"; reason: string; narrative: string | null }[];
  } | null;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

async function get<T>(url: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(url, { signal });
  if (!res.ok) {
    let msg = res.statusText;
    try {
      msg = (await res.json()).detail ?? msg;
    } catch {
      /* not json */
    }
    throw new ApiError(res.status, msg);
  }
  return res.json();
}

const enc = (path: string) =>
  path
    .split(" ")
    .filter(Boolean)
    .map(encodeURIComponent)
    .join("/");

export const api = {
  providers: () => get<Provider[]>("/api/providers"),
  tree: (provider: string, path: string) =>
    get<CommandSummary[]>(`/api/tree/${provider}?path=${encodeURIComponent(path)}`),
  command: (provider: string, path: string) =>
    get<CommandDetail>(`/api/commands/${provider}${path ? "/" + enc(path) : ""}`),
  controls: () => get<Control[]>("/api/controls"),
  control: (id: string, provider?: string) =>
    get<ControlFull>(`/api/controls/${encodeURIComponent(id)}${provider ? `?provider=${provider}&limit=200` : "?limit=200"}`),
  ask: (q: string, prev?: AskResponse, signal?: AbortSignal) => {
    const p = new URLSearchParams({ q });
    if (prev) {
      // Pass the previous answer so follow-ups like "what about azure?" or "controls for that?" work.
      const cmds = [
        ...(prev.command_controls ? [prev.command_controls.command.full_command] : []),
        ...prev.best.map((b) => b.full_command),
      ];
      p.set("ctx_topic", prev.topic.slice(0, 300));
      p.set("ctx_commands", cmds.join(";").slice(0, 2000));
      p.set("ctx_providers", prev.providers.join(","));
      p.set("ctx_mode", prev.mode);
    }
    return get<AskResponse>(`/api/ask?${p}`, signal);
  },
  search: (
    q: string,
    opts: { provider?: string; limit?: number; offset?: number } = {},
    signal?: AbortSignal,
  ) => {
    const p = new URLSearchParams({ q, limit: String(opts.limit ?? 25), offset: String(opts.offset ?? 0) });
    if (opts.provider) p.set("provider", opts.provider);
    return get<SearchResults>(`/api/search?${p}`, signal);
  },
};

/** App URL for a command, e.g. ("aws", "s3 cp") -> /aws/s3/cp */
export const commandHref = (provider: string, path: string) =>
  `/${provider}${path ? "/" + enc(path) : ""}`;
