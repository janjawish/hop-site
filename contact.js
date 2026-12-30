const contactForm = document.querySelector('#hop-contact');
const submitButton = contactForm.querySelector('button[type="submit"]');
const statusMessage = contactForm.querySelector('[role="status"]');
let challenge;

contactForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submitButton.disabled) return;
  submitButton.disabled = true;
  statusMessage.textContent = 'Envoi en cours…';
  try {
    const response = await fetch('/api/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(Object.fromEntries(new FormData(contactForm))),
    });
    const data = await response.json();
    if (!response.ok || data.ok !== true) throw new Error(data.error);
    contactForm.reset();
    statusMessage.textContent = 'Merci, votre demande a été envoyée.';
  } catch (error) {
    statusMessage.textContent = error.message || 'L’envoi a échoué. Réessayez dans quelques minutes.';
  } finally {
    if (challenge !== undefined) window.turnstile.reset(challenge);
  }
});

async function startContact() {
  try {
    const response = await fetch('/api/contact', { cache: 'no-store' });
    const config = await response.json();
    if (!response.ok || !config.siteKey) throw new Error('Formulaire indisponible');
    const script = document.createElement('script');
    script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
    await new Promise((resolve, reject) => {
      script.onload = resolve;
      script.onerror = reject;
      document.head.append(script);
    });
    statusMessage.textContent = '';
    challenge = window.turnstile.render(contactForm.querySelector('[data-turnstile]'), {
      sitekey: config.siteKey,
      action: 'hop-contact',
      callback: () => { submitButton.disabled = false; },
      'expired-callback': () => { submitButton.disabled = true; },
      'error-callback': () => {
        submitButton.disabled = true;
        statusMessage.textContent = 'La vérification anti-robot est indisponible.';
      },
    });
  } catch {
    statusMessage.textContent = 'Le formulaire est momentanément indisponible.';
  }
}

startContact();
