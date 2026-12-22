export async function onRequestGet({ request }) {
  const name = new URL(request.url).searchParams.get('name') || '';
  let answers = [];
  try {
    const r = await fetch(
      `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=A`,
      { headers: { accept: 'application/dns-json' } }
    );
    const j = await r.json();
    // type 1 = A record; drops CNAMEs in the chain, matching the old AF_INET filter
    answers = (j.Answer || [])
      .filter(a => a.type === 1)
      .map(a => ({ name, data: a.data }));
  } catch {}
  const body = { Question: [{ name }] };
  if (answers.length) body.Answer = answers;
  return new Response(JSON.stringify(body), {
    headers: { 'Content-Type': 'application/json; charset=UTF-8' },
  });
}
