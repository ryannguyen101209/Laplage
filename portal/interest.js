/* LA PLAGE · Drop 002 interest page (/interest). "Yes" collects an email for the mailing list
   (collection "subscribers", source "hoodie-interest"), so it shows up in the admin panel's mailing list.
   "No" is counted anonymously (collection "interest", no email). */
const $ = (s) => document.querySelector(s);
const T = (s) => (window.LaPlageT ? window.LaPlageT(s) : s);
const root = $('[data-interest]');
if (root) {
  const choices = root.querySelectorAll('[data-choice]');
  const form = $('[data-int-form]'), status = $('[data-int-status]'), done = $('[data-int-done]'), btn = form.querySelector('.int__go');
  const input = $('#int-email');
  const fail = (msg, el) => { status.classList.add('is-error'); status.textContent = T(msg); if (el) el.focus(); };

  const finish = (yes) => {
    $('[data-int-choices]').hidden = true; form.hidden = true;
    $('[data-int-done-title]').textContent = T(yes ? 'You are in.' : 'Thank you.');
    $('[data-int-done-text]').textContent = T(yes ? 'We will email you the moment it drops. Every email has an unsubscribe link.' : 'Thanks for letting us know.');
    $('[data-int-cash]').hidden = !yes;
    done.hidden = false;
  };

  choices.forEach((b) => b.addEventListener('click', () => {
    const yes = b.dataset.choice === 'yes';
    choices.forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    status.textContent = ''; status.classList.remove('is-error');
    if (yes) { form.hidden = false; input.focus({ preventScroll: true }); } else { form.hidden = true; finish(false); import('./mailing.js').then((m) => m.recordNo()).catch(() => {}); }
  }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const ok = input.value.trim() && input.checkValidity();
    input.setAttribute('aria-invalid', String(!ok));
    if (!ok) { fail('Please enter a valid email address.', input); return; }
    if (!form.elements.consent.checked) { fail('Please tick the box so we know you want our emails.', form.elements.consent); return; }
    if (form.elements.company.value) { finish(true); return; }   // a bot filled the hidden field
    btn.disabled = true; status.classList.remove('is-error'); status.textContent = T('One moment…');
    try {
      const { subscribe } = await import('./mailing.js');
      await subscribe(input.value, 'hoodie-interest');
      finish(true);
    } catch (err) {
      fail('We could not save your sign-up. Please check your connection and try again.');
      btn.disabled = false;
    }
  });
  input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); status.classList.remove('is-error'); status.textContent = ''; });
}
