// Fallback when the service worker is not controlling the page: discard upload, never read it.
export function POST(request) {
  return Response.redirect(new URL('/?shared=0', request.url), 303);
}
