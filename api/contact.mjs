const intranetEndpoint = 'https://intranet.janjawish.fr/api/submit';
const turnstileEndpoint = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const hostname = 'hop.janjawish.fr';
const needs = new Set(['Rejoindre HOP', 'Demander un devis', "Découvrir l'application"]);

function reply(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function field(data, key, min, max) {
  const value = typeof data?.[key] === 'string' ? data[key].trim() : '';
  return value.length >= min && value.length <= max ? value : null;
}

export default {
  async fetch(request) {
    const { INTRANET_FORM_KEY, TURNSTILE_SECRET_KEY, TURNSTILE_SITE_KEY } = process.env;
    if (!INTRANET_FORM_KEY || !TURNSTILE_SECRET_KEY || !TURNSTILE_SITE_KEY) {
      return reply({ error: 'Le formulaire est momentanément indisponible.' }, 503);
    }
    if (request.method === 'GET') return reply({ siteKey: TURNSTILE_SITE_KEY });
    if (request.method !== 'POST') {
      return new Response(null, { status: 405, headers: { Allow: 'GET, POST' } });
    }
    if (request.headers.get('origin') !== `https://${hostname}`) {
      return reply({ error: 'Ouvrez le formulaire sur hop.janjawish.fr.' }, 403);
    }

    let data;
    try {
      const body = await request.text();
      if (body.length > 12_000) return reply({ error: 'Message trop volumineux.' }, 413);
      data = JSON.parse(body);
    } catch {
      return reply({ error: 'Demande invalide.' }, 400);
    }
    const name = field(data, 'nom', 2, 100);
    const company = field(data, 'entreprise', 2, 120);
    const email = field(data, 'email', 3, 254);
    const need = field(data, 'besoin', 2, 80);
    const message = field(data, 'message', 10, 3000);
    const size = field(data, 'taille', 1, 50);
    const token = field(data, 'cf-turnstile-response', 1, 2048);
    if (!name || !company || !email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !need || !needs.has(need) || !message || !token || data.website) {
      return reply({ error: 'Vérifiez les champs et la validation anti-robot.' }, 400);
    }

    try {
      const verification = await fetch(turnstileEndpoint, {
        method: 'POST',
        body: new URLSearchParams({ secret: TURNSTILE_SECRET_KEY, response: token }),
        signal: AbortSignal.timeout(6000),
      });
      const challenge = await verification.json();
      if (!verification.ok || !challenge.success || challenge.hostname !== hostname ||
        challenge.action !== 'hop-contact') {
        return reply({ error: 'La vérification anti-robot a échoué. Réessayez.' }, 403);
      }

      const result = await fetch(intranetEndpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'User-Agent': 'hop-site/contact' },
        body: JSON.stringify({
          key: INTRANET_FORM_KEY,
          name,
          email,
          subject: `HOP — ${need}`,
          message: [`Entreprise : ${company}`, size && `Collaborateurs : ${size}`, '', message]
            .filter(value => value !== null).join('\n'),
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (result.ok && (await result.json()).ok === true) return reply({ ok: true });
    } catch {
      // Le visiteur garde ses champs et peut réessayer lorsque le service répond.
    }
    return reply({ error: 'Votre demande n’a pas été envoyée. Réessayez dans quelques minutes.' }, 502);
  },
};
