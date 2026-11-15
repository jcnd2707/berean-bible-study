import { HttpInterceptorFn } from "@angular/common/http";
import { environment } from "../../../environments/environment";

/**
 * Keeps search requests out of the service worker's cache (MOBILE_READING_FIRST_PLAN.md Phase 6).
 *
 * ngsw-config.json caches module lists with a prefix pattern (`/api/bible/*`) because ngsw's URL
 * globs are not anchored at the end, and that pattern would also swallow `/api/bible/KJV/search`,
 * filling the small module-list cache with one-off results and evicting what matters. Angular's
 * service worker ignores any request carrying an `ngsw-bypass` query parameter, so mark them.
 * (A query parameter rather than a header: no CORS preflight on the plain-HTTP, cross-origin setup.)
 */
const SEARCH_PATH = /\/api\/(?:bible|books)\/[^/?]+\/search(?:\?|$)/;

export const swBypassInterceptor: HttpInterceptorFn = (req, next) => {
  if (req.method !== "GET" || !req.url.startsWith(environment.apiBaseUrl)) return next(req);
  if (!SEARCH_PATH.test(req.urlWithParams.slice(environment.apiBaseUrl.length))) return next(req);
  return next(req.clone({ params: req.params.set("ngsw-bypass", "true") }));
};
