/**
 * Turns the results of the Status screen's checks into rows and one plain piece of advice. Pure so
 * it can be unit tested; ServerStatusService does the requests.
 */
export type CheckState = "ok" | "warn" | "down";

export interface StatusRow {
  id: string;
  label: string;
  state: CheckState;
  detail: string;
}

/** One request's outcome. `status` is 0 when nothing answered at all. */
export interface Probe<T> {
  ok: boolean;
  status: number;
  ms: number;
  body: T | null;
}

export interface DependencyStatus {
  ollama: { reachable: boolean; embeddingModel: string; modelInstalled: boolean };
  index: { state: "notLoaded" | "loading" | "ready" | "failed"; chunks: number; pendingModules: number };
}

export interface StatusChecks {
  online: boolean;
  resource: Probe<{ version?: string }>;
  agent: Probe<{ version?: string }>;
  /** How many of each the library lists, or null when it couldn't be asked. */
  library: { bibles: number; commentaries: number; dictionaries: number } | null;
  /** Null when the study server is down or is a version without this check. */
  dependencies: DependencyStatus | null;
  chat: "disconnected" | "connecting" | "connected" | "reconnecting";
}

function server(id: string, label: string, probe: Probe<{ version?: string }>): StatusRow {
  if (!probe.ok) {
    const detail = probe.status === 0 ? "No answer" : `Error ${probe.status}`;
    return { id, label, state: "down", detail };
  }
  const version = probe.body?.version ? `Version ${probe.body.version} · ` : "";
  return { id, label, state: "ok", detail: `${version}${probe.ms} ms` };
}

export function statusRows(c: StatusChecks): StatusRow[] {
  const rows: StatusRow[] = [
    {
      id: "device",
      label: "This device",
      state: c.online ? "ok" : "down",
      detail: c.online ? "Connected to a network" : "No network",
    },
    server("resource", "Bible server", c.resource),
  ];

  if (c.library) {
    const { bibles, commentaries, dictionaries } = c.library;
    rows.push({
      id: "library",
      label: "Library",
      state: bibles > 0 ? "ok" : "warn",
      detail: `${bibles} Bibles · ${commentaries} commentaries · ${dictionaries} dictionaries`,
    });
  }

  rows.push(server("agent", "Study server (Ask)", c.agent));

  if (c.agent.ok) {
    rows.push({
      id: "chat",
      label: "Ask connection",
      state: c.chat === "connected" ? "ok" : "warn",
      detail: c.chat === "connected" ? "Connected" : c.chat === "disconnected" ? "Not connected" : "Connecting…",
    });
  }

  const deps = c.dependencies;
  if (deps) {
    const { reachable, modelInstalled, embeddingModel } = deps.ollama;
    rows.push({
      id: "ollama",
      label: "Ollama",
      state: !reachable ? "down" : modelInstalled ? "ok" : "warn",
      detail: !reachable ? "Not running" : modelInstalled ? "Running" : `Model ${embeddingModel} is missing`,
    });

    const { state, chunks, pendingModules } = deps.index;
    const pending = pendingModules > 0 ? ` · ${pendingModules} modules not indexed` : "";
    rows.push({
      id: "index",
      label: "Search index",
      state: state === "failed" ? "down" : state === "loading" || (state === "ready" && chunks === 0) ? "warn" : "ok",
      detail:
        state === "ready"
          ? `${chunks.toLocaleString("en-US")} passages${pending}`
          : state === "notLoaded"
            ? "Loads with your first question"
            : state === "loading"
              ? "Loading…"
              : "Failed to load",
    });
  }

  return rows;
}

/** What to do about the worst thing wrong, or null when nothing needs doing. */
export function statusAdvice(c: StatusChecks, hostname: string): string | null {
  const offlineNote = "Chapters you've already read still open.";
  if (!c.online) return `This device has no network connection. ${offlineNote}`;

  if (!c.resource.ok && !c.agent.ok) {
    const vpn = hostname.endsWith(".ts.net")
      ? " and that Tailscale is connected on this device (another VPN will disconnect it)"
      : " and that this device is on the same network";
    return `Can't reach your computer. Check that it is on${vpn}. ${offlineNote}`;
  }
  if (!c.resource.ok) return `The Bible server isn't answering. Restart it on the computer. ${offlineNote}`;
  if (!c.agent.ok) return "The study server isn't answering, so Ask won't work. Restart it on the computer.";

  if (c.dependencies && !c.dependencies.ollama.reachable) {
    return "Ask can't search your library until Ollama is running on the computer.";
  }
  return null;
}
