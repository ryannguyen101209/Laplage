/* LA PLAGE · Drop 002 interest page (/interest). Every Yes or No is counted anonymously the moment it is tapped
   (collection "interest"). After a Yes, an email is optional (collection "subscribers"). Its source is
   "hoodie-interest-tap" when the tap was already counted, so the admin panel does not count it twice,
   and "hoodie-interest" when it was not, so that Yes is still counted. */
const $ = (s) => document.querySelector(s);
const T = (s) => (window.LaPlageT ? window.LaPlageT(s) : s);
const root = $('[data-interest]');
if (root) {
  const choices = root.querySelectorAll('[data-choice]');
  const form = $('[data-int-form]'), status = $('[data-int-status]'), done = $('[data-int-done]'), btn = form.querySelector('.int__go');
  const input = $('#int-email');
  const fail = (msg, el) => { status.classList.add('is-error'); status.textContent = T(msg); if (el) el.focus(); };

  let counted = Promise.resolve(false);   // true once the anonymous answer is saved
  const record = (answer) => import('./mailing.js').then((m) => m.recordAnswer(answer)).then(() => true, () => false);

  const finish = (yes, withEmail) => {
    $('[data-int-choices]').hidden = true; form.hidden = true;
    $('[data-int-done-text]').textContent = T(!yes ? 'Thanks for letting us know.' : withEmail ? 'We will email you the moment it drops. Every email has an unsubscribe link.' : 'Your yes is counted.');
    $('[data-int-cash]').hidden = !yes;
    $('[data-int-done-title]').textContent = T(yes && withEmail ? 'You are in.' : 'Thank you.');
    done.hidden = false;
  };

  choices.forEach((b) => b.addEventListener('click', () => {
    const yes = b.dataset.choice === 'yes';
    choices.forEach((c) => c.setAttribute('aria-pressed', String(c === b)));
    status.textContent = ''; status.classList.remove('is-error');
    counted = record(b.dataset.choice);
    // after a Yes the buttons go away, so one visit is one answer
    if (yes) { $('[data-int-choices]').hidden = true; form.hidden = false; input.focus({ preventScroll: true }); } else { finish(false); }
  }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (!input.value.trim()) {   // no email: the Yes still counts
      btn.disabled = true; status.classList.remove('is-error'); status.textContent = T('One moment…');
      if (!(await counted)) counted = record('yes');
      if (await counted) { finish(true, false); return; }
      fail('We could not save your answer. Please check your connection and try again.');
      btn.disabled = false; return;
    }
    const ok = input.checkValidity();
    input.setAttribute('aria-invalid', String(!ok));
    if (!ok) { fail('Please enter a valid email address.', input); return; }
    if (!form.elements.consent.checked) { fail('Please tick the box so we know you want our emails.', form.elements.consent); return; }
    if (form.elements.company.value) { finish(true, true); return; }   // a bot filled the hidden field
    btn.disabled = true; status.classList.remove('is-error'); status.textContent = T('One moment…');
    try {
      const { subscribe } = await import('./mailing.js');
      await subscribe(input.value, (await counted) ? 'hoodie-interest-tap' : 'hoodie-interest');
      finish(true, true);
    } catch (err) {
      fail('We could not save your sign-up. Please check your connection and try again.');
      btn.disabled = false;
    }
  });
  input.addEventListener('input', () => { input.removeAttribute('aria-invalid'); status.classList.remove('is-error'); status.textContent = ''; });
}
