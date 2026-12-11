// The admin page's entry (admin.html, served at /admin). The theme switch first,
// so <hw-theme-toggle> is defined before the header is drawn.
import './lib/hw-theme.js';
import './styles.css';
import './admin.css';
import { makeAdminApi } from './lib/admin-api';
import { currentToken, mountSignIn, onAuth } from './lib/auth';
import { hasSupabase } from './lib/supabase';
import { mountAdmin, type AdminPerson } from './views/admin';

const main = document.getElementById('main');
const signin = document.getElementById('signin');
if (!main || !signin) throw new Error('admin.html needs <main id="main"> and <div id="signin">');

const live = hasSupabase();
if (live) mountSignIn(signin);

/** The person, once per sign-in: onAuth also fires on token refreshes, which must not restart the list. */
function onPerson(cb: (p: AdminPerson | null) => void): () => void {
  let last: string | null | undefined;
  return onAuth((user) => {
    const id = user?.id ?? null;
    if (id === last) return;
    last = id;
    cb(user ? { email: user.email ?? '' } : null);
  });
}

mountAdmin(main, {
  api: makeAdminApi(),
  onSession: live ? onPerson : null,
  token: () => currentToken(),
  origin: location.origin,
});
