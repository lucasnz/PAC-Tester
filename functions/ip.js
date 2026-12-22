export function onRequestGet({ request }) {
  // Cloudflare supplies the real client IP, so no X-Forwarded-For parsing is needed
  const ip = request.headers.get('CF-Connecting-IP') || '';
  return new Response(ip, {
    headers: {
      'Content-Type': 'text/plain',
      'Cache-Control': 'no-store',
    },
  });
}
