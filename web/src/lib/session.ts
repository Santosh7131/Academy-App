// Who is signed in, and which tuition they are working in: the web app's copy of app/lib/core/session.dart. Kept in this browser
// (localStorage) so a reload stays signed in, and checked with the server (GET /auth/me) when the app opens.
import { useSyncExternalStore } from 'react';
import { api, ApiError, apiHooks, setAuth } from './api';

export type Role = 'teacher' | 'student' | 'developer';

export type User = { id: string; role: Role; username: string; display_name: string; class_level: number | null };

/** A level a tuition named itself ("NEET 2027"), beside Class 1 to 12. */
export type Level = { code: number; label: string };

export type Tuition = {
  id: string;
  name: string;
  role?: 'owner' | 'tutor' | 'student';
  status: 'active' | 'pending' | string;
  class_level: number | null;
  joined_at?: string;
  levels?: Level[];
  join_code?: string | null;
};

export type SignIn = { token: string; user: User; tuitions: Tuition[] };

/** One of a new tuition's first groups: Class 1 to 12 or a level it names, and a standard subject or one it names. */
export type NewGroup = { class_level?: number; level_name?: string; subject_id?: string; subject_name?: string };

export type NewTuition = { id: string; name: string; role: 'owner'; join_code: string; join_code_shown: string };

/** What asking to join says: the tuition, the student's place in it, and the group or course a link was for. */
export type JoinReply = { tuition: { id: string; name: string }; status: string; asked?: { kind: 'group' | 'course'; label: string } };

type State = {
  token: string | null;
  user: User | null;
  tuitions: Tuition[];
  tuitionId: string | null;
  /** The app has checked the saved sign-in with the server (or there was none to check). */
  restored: boolean;
  /** The server no longer serves this version: the page offers to load the newest one. */
  updateRequired: boolean;
  /** A group's, course's or tuition's join code that opened the app, offered on the join page once the student is signed in. */
  pendingJoin: string | null;
  /** How this browser signed in: deleting an account made with Google asks Google again, not for a password. */
  signedInWith: 'google' | 'password' | null;
};

const KEY = 'anytutor.session';
const JOIN_KEY = 'anytutor.join';

const readJoin = () => {
  try {
    return localStorage.getItem(JOIN_KEY);
  } catch {
    return null;
  }
};

function load(): State {
  const empty: State = { token: null, user: null, tuitions: [], tuitionId: null, restored: false, updateRequired: false, pendingJoin: readJoin(), signedInWith: null };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return { ...empty, restored: true };
    const s = JSON.parse(raw);
    if (typeof s?.token !== 'string' || !s.user) return { ...empty, restored: true };
    const via = s.signedInWith === 'google' || s.signedInWith === 'password' ? s.signedInWith : null;
    return { ...empty, token: s.token, user: s.user, tuitions: Array.isArray(s.tuitions) ? s.tuitions : [], tuitionId: s.tuitionId ?? null, signedInWith: via };
  } catch {
    return { ...empty, restored: true };
  }
}

let state: State = load();
const listeners = new Set<() => void>();

function persist() {
  try {
    if (state.token && state.user) {
      localStorage.setItem(KEY, JSON.stringify({ token: state.token, user: state.user, tuitions: state.tuitions, tuitionId: state.tuitionId, signedInWith: state.signedInWith }));
    } else {
      localStorage.removeItem(KEY);
    }
    if (state.pendingJoin) localStorage.setItem(JOIN_KEY, state.pendingJoin);
    else localStorage.removeItem(JOIN_KEY);
  } catch {
    // A browser that keeps nothing: signed in until the page closes.
  }
}

function set(next: Partial<State>) {
  state = { ...state, ...next };
  // The tuition the calls are for is one the person is active in; the first one otherwise.
  const active = state.tuitions.filter((t) => t.status === 'active');
  if (!active.some((t) => t.id === state.tuitionId)) state = { ...state, tuitionId: active[0]?.id ?? null };
  setAuth(state.token, state.tuitionId);
  persist();
  listeners.forEach((l) => l());
}
setAuth(state.token, state.tuitionId);

const signedOut: Partial<State> = { token: null, user: null, tuitions: [], tuitionId: null, restored: true, signedInWith: null };

/** The developer's login is for the admin app: this app leaves no session behind for it. */
async function refuseDeveloper(r: SignIn) {
  if (r.user?.role !== 'developer') return;
  setAuth(r.token, null);
  await api.post('/auth/logout').catch(() => {});
  setAuth(state.token, state.tuitionId);
  throw new ApiError(403, 'admin_app', 'This login is for the AnyTutor Admin app.');
}

function signIn(r: SignIn, via: 'google' | 'password') {
  // Join links are for students: a tutor's sign-in forgets one, as app/lib/router.dart does.
  const forget = r.user?.role === 'teacher' ? { pendingJoin: null } : {};
  set({ token: r.token, user: r.user, tuitions: r.tuitions ?? [], tuitionId: null, restored: true, updateRequired: false, signedInWith: via, ...forget });
}

let refreshing: Promise<void> | null = null;

export const session = {
  get: () => state,
  subscribe(l: () => void) {
    listeners.add(l);
    return () => {
      listeners.delete(l);
    };
  },

  async login(username: string, secret: string) {
    const r = await api.post<SignIn>('/auth/login', { username: username.trim().toLowerCase(), secret });
    await refuseDeveloper(r);
    signIn(r, 'password');
  },

  /**
   * Signs in with the ID token Google gave for a Google account (POST /auth/google). A Google account with no login yet makes one
   * when [role] says which kind; without a role the server answers 404 no_account, and the page asks. True when a login was made.
   */
  async signInWithGoogle(idToken: string, role: 'teacher' | 'student' | null = null) {
    const r = await api.post<SignIn & { created?: boolean }>('/auth/google', { id_token: idToken, ...(role ? { role } : {}) });
    await refuseDeveloper(r);
    signIn(r, 'google');
    return r.created === true;
  },

  /** A tutor or a student makes their own login. A tutor sets up the tuition next; a student asks to join one. */
  async signUp(role: 'teacher' | 'student', f: { name: string; username: string; password: string }) {
    const r = await api.post<SignIn>(role === 'teacher' ? '/auth/signup-tutor' : '/auth/signup-student', {
      display_name: f.name.trim(),
      username: f.username.trim().toLowerCase(),
      password: f.password,
    });
    signIn(r, 'password');
  },

  /**
   * Creates the signed-in tutor's tuition. The session is not read again here: the setup page shows the new join code first and
   * calls refresh() when the tutor moves on, so the app does not send them Home before they have seen it.
   */
  async createTuition(name: string, groups: NewGroup[]) {
    const r = await api.post<{ tuition: NewTuition }>('/auth/tuitions', { name: name.trim(), groups });
    return r.tuition;
  },

  /** A student asks to join with a tuition's code or a group's or course's link. A tutor lets them in. */
  async join(code: string) {
    const r = await api.post<JoinReply>('/student/join', { code: code.trim() });
    await session.refresh();
    return r;
  },

  /** Ends the session here and on the server. The server call is best effort: being signed out here is what matters. */
  async signOut() {
    if (state.token) api.post('/auth/logout').catch(() => {});
    set({ ...signedOut, pendingJoin: null });
  },

  /** Changes the person's own password; the server signs out their other devices. */
  changePassword(current: string, next: string) {
    return api.post('/auth/password', { current, next });
  },

  /**
   * Deletes the person's own account for good: with their password, or with a fresh Google ID token for a login made with Google.
   * The app then shows the login page.
   */
  async deleteAccount(proof: { secret: string } | { id_token: string }) {
    await api.post('/auth/delete-account', proof);
    set({ ...signedOut, pendingJoin: null });
  },

  /** Forgets the sign-in without asking the server (it already said the session is over). */
  drop() {
    set(signedOut);
  },

  /** Checks the saved sign-in and reads the person's tuitions again. One check at a time: callers share the one in flight. */
  refresh(): Promise<void> {
    if (refreshing) return refreshing;
    const token = state.token;
    refreshing = (async () => {
      if (!token) return set({ restored: true });
      try {
        const me = await api.get<{ user: User; tuitions: Tuition[] }>('/auth/me');
        if (state.token !== token) return; // Signed out or in as someone else meanwhile.
        if (me.user.role === 'developer') return set(signedOut);
        set({ user: me.user, tuitions: me.tuitions ?? [], restored: true });
      } catch (e) {
        if (state.token !== token) return;
        // Any 401 means the saved sign-in is no good; anything else (offline) keeps it and lets the pages say so.
        if (e instanceof ApiError && e.status === 401) set(signedOut);
        else set({ restored: true });
      }
    })().finally(() => {
      refreshing = null;
    });
    return refreshing;
  },

  chooseTuition(id: string) {
    if (state.tuitions.some((t) => t.id === id && t.status === 'active')) set({ tuitionId: id });
  },

  /** Keeps a join link's code until the student has asked to join with it (or said not now). */
  holdJoin(code: string | null) {
    set({ pendingJoin: code && /^[A-Za-z0-9-]{3,64}$/.test(code) ? code : null });
  },
};

apiHooks.signedOut = () => session.drop();
apiHooks.tuitionGone = () => {
  void session.refresh();
};
apiHooks.updateRequired = () => set({ updateRequired: true });

export function useSession() {
  const s = useSyncExternalStore(session.subscribe, session.get);
  const active = s.tuitions.filter((t) => t.status === 'active');
  const tuition = active.find((t) => t.id === s.tuitionId) ?? active[0] ?? null;
  return {
    ...s,
    signedIn: !!s.token && !!s.user,
    isTeacher: s.user?.role === 'teacher',
    tuition,
    activeTuitions: active,
    pendingTuitions: s.tuitions.filter((t) => t.status === 'pending'),
    /** A tutor with no tuition sets one up; a student with none asks to join one. */
    needsTuition: !!s.user && active.length === 0,
    /** The student's class in this tuition (a student only in courses has none). */
    classLevel: tuition?.class_level ?? null,
    levels: tuition?.levels ?? [],
  };
}

/** Where a signed-in person's pages start. */
export const homeOf = (role: Role | undefined) => (role === 'teacher' ? '/t' : '/s');

const within = (path: string | undefined, home: string) => !!path && (path === home || path.startsWith(`${home}/`) || path.startsWith(`${home}?`));

/**
 * Where a signed-in person goes from the login, a sign-up or the app's first page, as app/lib/router.dart sends them: a student
 * who opened a join link to Join a tuition, where it waits with Ask to join; anyone else back to [from] when it is one of their
 * own pages, or Home.
 */
export function landingOf(role: Role | undefined, pendingJoin: string | null, from?: string): string {
  if (role === 'student' && pendingJoin) return '/s/join';
  const home = homeOf(role);
  return within(from, home) ? from! : home;
}
