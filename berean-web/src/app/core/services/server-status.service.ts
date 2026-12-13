import { Injectable, inject } from "@angular/core";
import { HttpClient, HttpErrorResponse } from "@angular/common/http";
import { firstValueFrom } from "rxjs";
import { timeout } from "rxjs/operators";
import { environment } from "../../../environments/environment";
import { AgentHubService } from "./agent-hub.service";
import { DependencyStatus, Probe, StatusChecks } from "./server-status";

const TIMEOUT_MS = 8000;

/** Asks the two APIs how they are. */
@Injectable({ providedIn: "root" })
export class ServerStatusService {
  private readonly http = inject(HttpClient);
  private readonly hub = inject(AgentHubService);

  async check(): Promise<StatusChecks> {
    const api = environment.apiBaseUrl;
    const agentApi = environment.agentApiUrl;

    const [resource, agent, bibles, commentaries, dictionaries, dependencies] = await Promise.all([
      this.probe<{ version?: string }>(`${api}/version`),
      this.probe<{ version?: string }>(`${agentApi}/version`),
      this.probe<unknown[]>(`${api}/api/resources/bibles`),
      this.probe<unknown[]>(`${api}/api/resources/commentaries`),
      this.probe<unknown[]>(`${api}/api/resources/dictionaries`),
      this.probe<DependencyStatus>(`${agentApi}/api/status`),
    ]);

    return {
      online: navigator.onLine,
      resource,
      agent,
      library: bibles.ok
        ? {
            bibles: bibles.body?.length ?? 0,
            commentaries: commentaries.body?.length ?? 0,
            dictionaries: dictionaries.body?.length ?? 0,
          }
        : null,
      dependencies: dependencies.ok ? dependencies.body : null,
      chat: this.hub.state$.value,
    };
  }

  private async probe<T>(url: string): Promise<Probe<T>> {
    const started = performance.now();
    const elapsed = () => Math.round(performance.now() - started);
    try {
      // ngsw-bypass: a status check answered from the offline cache would be worse than none.
      const body = await firstValueFrom(
        this.http.get<T>(url, { params: { "ngsw-bypass": "true" } }).pipe(timeout(TIMEOUT_MS)),
      );
      return { ok: true, status: 200, ms: elapsed(), body };
    } catch (err) {
      const status = err instanceof HttpErrorResponse ? err.status : 0;
      return { ok: false, status, ms: elapsed(), body: null };
    }
  }
}
