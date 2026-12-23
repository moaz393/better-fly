// Better Fly outside Claude: sign-in and storage on Firebase.
// It gives app.js the same small interface it used inside Claude (window.claude.use),
// so the app's own code stays the same.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-app.js';
import { getAuth, onAuthStateChanged, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, signOut, setPersistence, browserLocalPersistence }
  from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-auth.js';
import { initializeFirestore, persistentLocalCache, persistentMultipleTabManager, collection, doc, setDoc, deleteDoc, onSnapshot }
  from 'https://www.gstatic.com/firebasejs/13.5.1/firebase-firestore.js';

// Public by design: access is limited by the Firestore security rules, not by hiding this.
const config = {
  apiKey: 'AIzaSyAoYlXidOd5Ry8-u_n-YYF4MJMHVpLc7ro',
  authDomain: 'better-fly-9f4c1.firebaseapp.com',
  projectId: 'better-fly-9f4c1',
  storageBucket: 'better-fly-9f4c1.firebasestorage.app',
  messagingSenderId: '302620062269',
  appId: '1:302620062269:web:e9315b84c4a51f917cf054'
};

const fb = initializeApp(config);
const auth = getAuth(fb);
let store;
try { store = initializeFirestore(fb, { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }); }
catch (e) { store = initializeFirestore(fb, {}); }

const root = document.getElementById('app');
let lang = 'ar';
try { if (localStorage.getItem('bf-lang') === 'en') lang = 'en'; } catch (e) {}
const T = (a, e) => (lang === 'en' ? e : a);

function el(tag, attrs, kids) {
  const n = document.createElement(tag);
  for (const k in attrs || {}) {
    if (k === 'text') n.textContent = attrs[k];
    else if (k.slice(0, 2) === 'on') n.addEventListener(k.slice(2), attrs[k]);
    else if (attrs[k] != null) n.setAttribute(k, attrs[k]);
  }
  (kids || []).forEach((c) => c && n.appendChild(c));
  return n;
}

const MESSAGES = {
  'auth/invalid-credential': ['الإيميل أو الباسورد مش صح.', 'The email or password is not right.'],
  'auth/wrong-password': ['الإيميل أو الباسورد مش صح.', 'The email or password is not right.'],
  'auth/user-not-found': ['مفيش حساب بالإيميل ده. دوس "حساب جديد".', 'No account with this email. Choose "New account".'],
  'auth/email-already-in-use': ['الإيميل ده له حساب بالفعل. دوس "دخول".', 'This email already has an account. Choose "Sign in".'],
  'auth/weak-password': ['الباسورد لازم 6 حروف على الأقل.', 'The password needs at least 6 characters.'],
  'auth/invalid-email': ['اكتب الإيميل صح.', 'Enter a valid email.'],
  'auth/missing-password': ['اكتب الباسورد.', 'Enter the password.'],
  'auth/network-request-failed': ['مفيش اتصال بالإنترنت. جرّب تاني.', 'No internet connection. Try again.'],
  'auth/too-many-requests': ['محاولات كتير. استنى شوية وجرّب تاني.', 'Too many tries. Wait a little and try again.'],
  'auth/operation-not-allowed': ['الدخول بالإيميل والباسورد مش مفعّل في Firebase.', 'Email and password sign-in is not turned on in Firebase.']
};
const say = (e) => { const m = MESSAGES[e && e.code]; return m ? T(m[0], m[1]) : T('حصلت مشكلة. جرّب تاني.', 'Something went wrong. Try again.'); };

function loginView(state) {
  state = state || { email: '', busy: false, err: '', info: '' };
  root.setAttribute('dir', lang === 'en' ? 'ltr' : 'rtl');
  root.textContent = '';
  const email = el('input', { id: 'l-email', type: 'email', inputmode: 'email', autocomplete: 'username', dir: 'ltr', value: state.email });
  const pass = el('input', { id: 'l-pass', type: 'password', autocomplete: 'current-password', dir: 'ltr' });
  const run = (make) => {
    if (state.busy) return;
    const s = { email: email.value.trim(), busy: true, err: '', info: '' };
    const p = pass.value;
    if (!s.email || !p) {
      s.busy = false;
      s.err = make ? T('اكتب إيميلك وباسورد جديد في الخانتين فوق، وبعدين دوس "حساب جديد".', 'Type your email and a new password in the two boxes above, then choose "New account".')
        : T('اكتب الإيميل والباسورد الأول.', 'Enter your email and password first.');
      loginView(s); const f = document.getElementById(s.email ? 'l-pass' : 'l-email'); if (f) f.focus(); return;
    }
    loginView(s);
    setPersistence(auth, browserLocalPersistence).catch(() => {})
      .then(() => (make ? createUserWithEmailAndPassword(auth, s.email, p) : signInWithEmailAndPassword(auth, s.email, p)))
      .catch((e) => loginView({ email: s.email, busy: false, err: say(e), info: '' }));
  };
  const reset = () => {
    const s = { email: email.value.trim(), busy: false, err: '', info: '' };
    if (!s.email) { s.err = T('اكتب إيميلك الأول.', 'Enter your email first.'); loginView(s); return; }
    sendPasswordResetEmail(auth, s.email)
      .then(() => { s.info = T('بعتنالك رسالة تغيير الباسورد على إيميلك.', 'A password reset message was sent to your email.'); loginView(s); })
      .catch((e) => { s.err = say(e); loginView(s); });
  };
  pass.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); run(false); } });
  root.appendChild(el('div', { class: 'login' }, [
    el('img', { src: 'logo.png', alt: '', width: '96', height: '96' }),
    el('h1', { text: 'Better Fly' }),
    el('span', { class: 'note', text: T('ادخل بحسابك عشان حاجاتك تتحفظ وتظهر على كل أجهزتك.', 'Sign in so your items are saved and show on all your devices.') }),
    el('div', { class: 'field' }, [el('label', { for: 'l-email', text: T('الإيميل', 'Email') }), email]),
    el('div', { class: 'field' }, [el('label', { for: 'l-pass', text: T('الباسورد', 'Password') }), pass]),
    state.err ? el('span', { class: 'err', role: 'alert', text: state.err }) : null,
    state.info ? el('span', { class: 'note', role: 'status', text: state.info }) : null,
    el('button', { type: 'button', class: 'pill white', text: state.busy ? T('لحظة…', 'One moment…') : T('دخول', 'Sign in'), onclick: () => run(false) }),
    el('button', { type: 'button', class: 'pill ghost flat', text: T('حساب جديد', 'New account'), onclick: () => run(true) }),
    el('button', { type: 'button', class: 'linky', text: T('نسيت الباسورد', 'Forgot the password'), onclick: reset }),
    el('button', { type: 'button', class: 'linky', text: lang === 'en' ? 'العربية' : 'English', onclick: () => { lang = lang === 'en' ? 'ar' : 'en'; try { localStorage.setItem('bf-lang', lang); } catch (e) {} loginView({ email: email.value, busy: false, err: '', info: '' }); } })
  ]));
}

function shim(user) {
  const database = {
    collection() {
      const ref = collection(store, 'users', user.uid, 'items');
      const clean = (b) => JSON.parse(JSON.stringify(b));
      return {
        doc: (id) => ({ set: (body) => setDoc(doc(ref, id), clean(body)), delete: () => deleteDoc(doc(ref, id)) }),
        onSnapshot: (next, fail) => onSnapshot(ref, { includeMetadataChanges: true }, (snap) => next({
          docs: snap.docs.map((d) => ({ id: d.id, data: () => d.data() })), empty: snap.empty, metadata: { fromCache: snap.metadata.fromCache }
        }), fail)
      };
    }
  };
  const parts = { db: database, user: { id: () => Promise.resolve(user.uid) } };
  window.claude = { use: (name) => Promise.resolve(parts[name] || null) };
  window.BF = { standalone: true, email: user.email || '', signOut: () => signOut(auth).then(() => location.reload()) };
}

let started = false;
onAuthStateChanged(auth, (user) => {
  if (!user) { if (started) { location.reload(); return; } loginView(); return; }
  if (started) return;
  started = true;
  shim(user);
  root.textContent = '';
  const s = document.createElement('script');
  s.src = 'app.js';
  document.body.appendChild(s);
});
