// ===================== CONFIG =====================
    const SUPABASE_URL = 'https://pjuvojwbjnmbnyqiopim.supabase.co';
    const SUPABASE_ANON_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InBqdXZvandiam5tYm55cWlvcGltIiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODEyOTc0NjEsImV4cCI6MjA5Njg3MzQ2MX0.pOij9Z3FoMfIoYWTI0_SGqoJYh2WaxpmuhAn8JwPZi0';
    const supabaseClient = window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

    const REMEMBER_KEY = 'sj.remember';
    const TAB_KEY = 'sj.tab-active';
    const MOODS = ['Very rough','Rough','Neutral','Good','Excellent'];
    const LS_TRADES = 'sj_trades';
    const LS_ENTRIES = 'sj_entries';
    const LS_PROFILE = 'sj_profile';

    // ===================== STATE =====================
    let state = {
      user: null,
      loading: true,
      emailVerified: false,
      route: window.location.hash.slice(1) || '/auth',
      trades: [],
      entries: [],
      profile: null,
      chatOpen: false,
      remember: true,
    };

    // ===================== UTILS =====================
    const $ = (id) => document.getElementById(id);
    const fmtCurrency = (n) => n.toLocaleString('en-US',{style:'currency',currency:'USD',maximumFractionDigits:2});
    const calcPnL = (t) => {
      const diff = t.direction === 'long' ? t.exitPrice - t.entryPrice : t.entryPrice - t.exitPrice;
      return diff * t.size - (t.fees || 0);
    };
    const todayKey = () => new Date().toISOString().slice(0,10);
    const isEmailVerified = (user) => {
      if (!user) return false;
      if (user.app_metadata?.provider && user.app_metadata.provider !== 'email') return true;
      return Boolean(user.email_confirmed_at || user.confirmed_at);
    };
    const friendlyAuthError = (msg) => {
      const m = msg.toLowerCase();
      if (m.includes('invalid login')) return 'Invalid email or password.';
      if (m.includes('email not confirmed')) return 'Please verify your email first.';
      if (m.includes('user already registered')) return 'An account with this email already exists.';
      if (m.includes('password')) return 'Password is too weak or incorrect.';
      return msg || 'Something went wrong. Please try again.';
    };
    const showToast = (message, type='success') => {
      const t = document.createElement('div');
      t.className = `fixed top-4 right-4 z-50 rounded-lg px-4 py-3 text-sm font-medium shadow-card fade-in ${type === 'error' ? 'bg-destructive text-white' : 'bg-primary text-primary-foreground'}`;
      t.textContent = message;
      document.body.appendChild(t);
      setTimeout(() => t.remove(), 3000);
    };
    const loadLocal = () => {
      try {
        state.trades = JSON.parse(localStorage.getItem(LS_TRADES) || '[]');
        state.entries = JSON.parse(localStorage.getItem(LS_ENTRIES) || '[]');
        state.profile = JSON.parse(localStorage.getItem(LS_PROFILE) || 'null');
      } catch(e) { state.trades=[]; state.entries=[]; state.profile=null; }
    };
    const saveLocal = () => {
      localStorage.setItem(LS_TRADES, JSON.stringify(state.trades));
      localStorage.setItem(LS_ENTRIES, JSON.stringify(state.entries));
      localStorage.setItem(LS_PROFILE, JSON.stringify(state.profile));
    };

    // ===================== AUTH =====================
    const enforceRemember = async () => {
      try {
        const remember = localStorage.getItem(REMEMBER_KEY);
        const tabActive = sessionStorage.getItem(TAB_KEY);
        if (remember === '0' && !tabActive) {
          await supabaseClient.auth.signOut();
          localStorage.removeItem(REMEMBER_KEY);
          return true;
        }
        sessionStorage.setItem(TAB_KEY, '1');
      } catch(e){}
      return false;
    };

    const initAuth = async () => {
      loadLocal();
      const cleared = await enforceRemember();
      const { data } = await supabaseClient.auth.getSession();
      state.user = cleared ? null : data.session?.user || null;
      state.emailVerified = isEmailVerified(state.user);
      state.loading = false;
      if (state.emailVerified) state.route = '/';
      render();
      supabaseClient.auth.onAuthStateChange((_e, s) => {
        state.user = s?.user || null;
        state.emailVerified = isEmailVerified(state.user);
        state.loading = false;
        render();
      });
    };

    const signUp = async (email, password, fullName) => {
      const { error } = await supabaseClient.auth.signUp({
        email, password,
        options: { emailRedirectTo: `${window.location.origin}/#verify-email`, data: { full_name: fullName } }
      });
      if (error) throw error;
      sessionStorage.setItem('sj.pending-email', email);
    };

    const signIn = async (email, password) => {
      const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
      if (error) throw error;
      return data.user;
    };

    const signOut = async () => {
      await supabaseClient.auth.signOut();
      localStorage.removeItem(REMEMBER_KEY);
      sessionStorage.removeItem(TAB_KEY);
      state.user = null;
      state.emailVerified = false;
      state.route = '/auth';
      render();
    };

    const resendVerification = async (email) => {
      const { error } = await supabaseClient.auth.resend({ type: 'signup', email });
      if (error) throw error;
    };

    const resetPassword = async (email) => {
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: `${window.location.origin}/#reset-password` });
      if (error) throw error;
    };

    const updatePassword = async (password) => {
      const { error } = await supabaseClient.auth.updateUser({ password });
      if (error) throw error;
    };

    const googleSignIn = async () => {
      const { error } = await supabaseClient.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
      if (error) throw error;
    };

    // ===================== DATA OPERATIONS =====================
    const addTrade = (t) => { state.trades.unshift({...t, id: crypto.randomUUID()}); saveLocal(); };
    const removeTrade = (id) => { state.trades = state.trades.filter(x => x.id !== id); saveLocal(); };
    const upsertEntry = (entry) => {
      const idx = state.entries.findIndex(e => e.entry_date === entry.entry_date);
      if (idx >= 0) state.entries[idx] = {...state.entries[idx], ...entry};
      else state.entries.unshift({...entry, id: crypto.randomUUID()});
      saveLocal();
    };
    const removeEntry = (id) => { state.entries = state.entries.filter(e => e.id !== id); saveLocal(); };
    const updateProfile = (p) => { state.profile = {...state.profile, ...p}; saveLocal(); };

    // ===================== ROUTER =====================
    window.addEventListener('hashchange', () => {
      state.route = window.location.hash.slice(1) || '/auth';
      render();
    });

    const navigate = (path) => { window.location.hash = path; };

    // ===================== RENDER HELPERS =====================
    const withAppShell = (title, subtitle, content, action='') => `
      <div class="min-h-screen">
        <div class="mx-auto flex w-full max-w-[1500px]">
          <aside class="sticky top-0 hidden h-screen w-60 shrink-0 flex-col border-r border-border/50 bg-card/60 p-4 md:flex">
            <a href="#/" class="mb-6 flex items-center gap-2.5 px-2">
              <div class="flex h-9 w-9 items-center justify-center rounded-lg bg-gradient-primary shadow-glow">
                <i data-lucide="book-open" class="h-5 w-5 text-primary-foreground"></i>
              </div>
              <div>
                <p class="text-sm font-bold leading-none">Squad-Journal</p>
                <p class="mt-1 text-[11px] text-muted-foreground">Trade. Reflect. Improve.</p>
              </div>
            </a>
            <nav class="flex-1 space-y-1">
              ${navLink('#/','Home','home', true)}
              ${navLink('#/journal','Journal','book-open')}
              ${navLink('#/stats','Statistics','bar-chart-3')}
              ${navLink('#/challenges','Challenges','target')}
              ${navLink('#/learn','Learn','graduation-cap')}
              ${navLink('#/community','Community','users')}
              ${navLink('#/profile','Profile','user')}
            </nav>
            <div class="mt-4 rounded-lg border border-border/50 bg-card/60 p-3">
              <div class="flex items-center gap-2.5">
                <div class="h-8 w-8 overflow-hidden rounded-full bg-secondary flex items-center justify-center text-xs font-semibold text-muted-foreground">
                  ${state.profile?.avatar ? `<img src="${state.profile.avatar}" class="h-full w-full object-cover" />` : (state.profile?.display_name || 'T').slice(0,1).toUpperCase()}
                </div>
                <div class="min-w-0 flex-1">
                  <p class="truncate text-xs font-semibold">${state.profile?.display_name || state.user?.email || 'Trader'}</p>
                  <p class="text-[11px] text-muted-foreground">${streak()}-day streak</p>
                </div>
                <button onclick="signOut()" class="h-8 w-8 rounded-md hover:bg-secondary flex items-center justify-center text-muted-foreground" aria-label="Sign out">
                  <i data-lucide="log-out" class="h-4 w-4"></i>
                </button>
              </div>
            </div>
          </aside>
          <div class="min-w-0 flex-1 pb-24 md:pb-10">
            <header class="sticky top-0 z-30 border-b border-border/40 bg-background/85 backdrop-blur-md">
              <div class="flex h-16 items-center justify-between gap-3 px-4 md:px-8">
                <div class="min-w-0">
                  <h1 class="truncate text-lg font-bold leading-tight md:text-xl">${title}</h1>
                  ${subtitle ? `<p class="truncate text-xs text-muted-foreground">${subtitle}</p>` : ''}
                </div>
                <div class="flex shrink-0 items-center gap-2">${action}</div>
              </div>
            </header>
            <main class="space-y-8 px-4 py-6 md:px-8 md:py-8">${content}</main>
          </div>
        </div>
        ${bottomNav()}
        ${liveChat()}
      </div>
    `;

    const navLink = (href, label, icon, end=false) => {
      const active = state.route === href || (!end && state.route.startsWith(href.replace('#','')));
      return `<a href="${href}" class="flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-smooth ${active ? 'bg-primary/15 text-primary' : 'text-muted-foreground hover:bg-secondary hover:text-foreground'}"><i data-lucide="${icon}" class="h-4 w-4"></i>${label}</a>`;
    };

    const bottomNav = () => `
      <nav class="fixed inset-x-0 bottom-0 z-40 border-t border-border/60 bg-background/95 backdrop-blur-md md:hidden" style="padding-bottom:env(safe-area-inset-bottom)">
        <div class="grid grid-cols-5">
          ${mobLink('#/','Home','home')}
          ${mobLink('#/journal','Journal','book-open')}
          ${mobLink('#/learn','Learn','graduation-cap')}
          ${mobLink('#/community','Squad','users')}
          ${mobLink('#/profile','Profile','user')}
        </div>
      </nav>
    `;
    const mobLink = (href, label, icon) => {
      const active = state.route === href || state.route.startsWith(href.replace('#',''));
      return `<a href="${href}" class="flex flex-col items-center gap-1 py-2.5 text-[11px] font-medium transition-smooth ${active ? 'text-primary' : 'text-muted-foreground'}"><span class="flex h-7 w-12 items-center justify-center rounded-full ${active ? 'bg-primary/15' : ''}"><i data-lucide="${icon}" class="h-[18px] w-[18px]"></i></span>${label}</a>`;
    };

    const liveChat = () => `
      <div class="fixed bottom-20 right-4 z-40 md:bottom-6 md:right-6">
        ${state.chatOpen ? `
          <div class="mb-2 w-80 rounded-xl border border-border/60 bg-card shadow-card overflow-hidden fade-in">
            <div class="flex items-center justify-between border-b border-border/50 px-4 py-3">
              <p class="text-sm font-semibold">Squad Support</p>
              <button onclick="toggleChat()" class="text-muted-foreground hover:text-foreground"><i data-lucide="x" class="h-4 w-4"></i></button>
            </div>
            <div id="chat-messages" class="h-72 space-y-3 overflow-y-auto p-4 text-sm">
              <div class="rounded-lg bg-secondary/60 p-2.5 text-foreground">Hi! I'm here to help with Squad-Journal. Ask about logging trades, streaks, or settings.</div>
            </div>
            <form onsubmit="sendChat(event)" class="flex items-center gap-2 border-t border-border/50 p-3">
              <input id="chat-input" type="text" placeholder="Type a message..." class="flex-1 rounded-md border border-border bg-input px-3 py-2 text-sm text-foreground outline-none focus:ring-1 focus:ring-primary" />
              <button type="submit" class="rounded-md bg-primary p-2 text-primary-foreground"><i data-lucide="send" class="h-4 w-4"></i></button>
            </form>
          </div>
        ` : ''}
        <button onclick="toggleChat()" class="flex h-12 w-12 items-center justify-center rounded-full bg-gradient-primary shadow-glow text-primary-foreground transition-smooth hover:scale-105">
          <i data-lucide="message-circle" class="h-6 w-6"></i>
        </button>
      </div>
    `;

    const streak = () => {
      if (!state.entries.length) return 0;
      const days = [...new Set(state.entries.map(e => e.entry_date))].sort().reverse();
      let s = 0; let prev = null;
      for (const d of days) {
        if (!prev) { s = 1; prev = d; continue; }
        const p = new Date(prev); const c = new Date(d);
        const diff = (p - c) / (1000*60*60*24);
        if (diff === 1) { s++; prev = d; }
        else break;
      }
      if (days[0] !== todayKey()) s = 0;
      return s;
    };

    // ===================== VIEWS =====================
    const authView = () => {
      const pending = sessionStorage.getItem('sj.pending-email') || '';
      return `
        <div class="min-h-screen flex items-center justify-center p-4 bg-gradient-hero">
          <div class="w-full max-w-md rounded-2xl border border-border/60 bg-card/90 p-6 shadow-card fade-in">
            <div class="mb-6 flex items-center justify-center gap-3">
              <div class="flex h-10 w-10 items-center justify-center rounded-lg bg-gradient-primary shadow-glow">
                <i data-lucide="book-open" class="h-5 w-5 text-primary-foreground"></i>
              </div>
              <div>
                <p class="text-lg font-bold">Squad-Journal</p>
                <p class="text-xs text-muted-foreground">Trade. Reflect. Improve.</p>
              </div>
            </div>

            <div class="grid grid-cols-2 gap-1 rounded-lg bg-secondary p-1 mb-5">
              <button id="tab-login" onclick="setAuthTab('login')" class="rounded-md py-2 text-sm font-medium ${state.authTab !== 'signup' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'}">Log in</button>
              <button id="tab-signup" onclick="setAuthTab('signup')" class="rounded-md py-2 text-sm font-medium ${state.authTab === 'signup' ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground'}">Sign up</button>
            </div>

            <form id="auth-form" onsubmit="handleAuth(event)" class="space-y-4">
              ${state.authTab === 'signup' ? `
                <div class="space-y-1.5">
                  <label class="text-sm font-medium">Full name</label>
                  <input id="auth-name" type="text" autocomplete="name" placeholder="Enter your full name" required class="w-full rounded-lg border border-border bg-input px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
                </div>
              ` : ''}
              <div class="space-y-1.5">
                <label class="text-sm font-medium">Email</label>
                <input id="auth-email" type="email" inputmode="email" value="${pending}" placeholder="you@example.com" class="w-full rounded-lg border border-border bg-input px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
              </div>
              <div class="space-y-1.5">
                <label class="text-sm font-medium">Password</label>
                <div class="relative">
                  <input id="auth-password" type="password" placeholder="${state.authTab === 'signup' ? 'Create a strong password' : 'Enter your password'}" class="w-full rounded-lg border border-border bg-input px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
                  <button type="button" onclick="togglePassword()" class="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground"><i data-lucide="eye" class="h-4 w-4" id="eye-icon"></i></button>
                </div>
                ${state.authTab === 'signup' ? `<div id="strength-meter" class="mt-2 h-1.5 w-full rounded-full bg-secondary overflow-hidden"><div class="h-full w-0 bg-primary transition-all"></div></div><p id="strength-text" class="mt-1 text-xs text-muted-foreground">Password must be 8+ chars with upper, lower, number, symbol.</p>` : ''}
              </div>
              ${state.authTab === 'signup' ? `
                <div class="space-y-1.5">
                  <label class="text-sm font-medium">Confirm password</label>
                  <input id="auth-confirm" type="password" placeholder="Re-enter your password" class="w-full rounded-lg border border-border bg-input px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
                </div>
              ` : ''}
              <div class="flex items-center justify-between gap-3">
                <label class="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
                  <input id="auth-remember" type="checkbox" checked class="h-4 w-4 rounded border-border bg-input text-primary accent-primary" /> Remember me
                </label>
                <button type="button" onclick="navigate('/forgot-password')" class="text-xs font-medium text-primary hover:underline">Forgot password?</button>
              </div>
              ${state.authTab === 'signup' ? `
                <label class="flex cursor-pointer items-start gap-2 text-xs text-muted-foreground">
                  <input id="auth-terms" type="checkbox" class="mt-0.5 h-4 w-4 rounded border-border bg-input text-primary accent-primary" />
                  <span>I agree to the Terms & Conditions and Privacy Policy. Squad-Journal is an educational journaling tool and does not provide financial advice.</span>
                </label>
              ` : ''}
              <button type="submit" id="auth-submit" class="w-full rounded-lg bg-gradient-primary py-2.5 text-sm font-semibold text-primary-foreground shadow-elegant transition-smooth hover:opacity-90">
                ${state.authTab === 'signup' ? 'Create account' : 'Log in'}
              </button>
            </form>

            <div class="relative my-5">
              <div class="absolute inset-0 flex items-center"><span class="w-full border-t border-border/60"></span></div>
              <div class="relative flex justify-center text-xs uppercase"><span class="bg-card px-2 text-muted-foreground">Or continue with</span></div>
            </div>
            <button onclick="handleGoogle()" class="flex w-full items-center justify-center gap-2 rounded-lg border border-border/60 bg-secondary px-4 py-2.5 text-sm font-medium transition-smooth hover:bg-secondary/80">
              <svg class="h-4 w-4" viewBox="0 0 24 24"><path fill="currentColor" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.79 3.28-8.09z"/><path fill="currentColor" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/><path fill="currentColor" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"/><path fill="currentColor" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/></svg>
              Continue with Google
            </button>
          </div>
        </div>
      `;
    };

    const forgotView = () => `
      <div class="min-h-screen flex items-center justify-center p-4 bg-gradient-hero">
        <div class="w-full max-w-md rounded-2xl border border-border/60 bg-card/90 p-6 shadow-card fade-in">
          <div class="mb-4 text-center">
            <h2 class="text-lg font-bold">Reset password</h2>
            <p class="text-xs text-muted-foreground">We'll send you a reset link.</p>
          </div>
          <form onsubmit="handleForgot(event)" class="space-y-4">
            <input id="forgot-email" type="email" placeholder="you@example.com" class="w-full rounded-lg border border-border bg-input px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
            <button type="submit" class="w-full rounded-lg bg-gradient-primary py-2.5 text-sm font-semibold text-primary-foreground shadow-elegant">Send reset link</button>
          </form>
          <button onclick="state.authTab='login'; navigate('/auth');" class="mt-4 w-full text-center text-xs text-primary hover:underline">Back to log in</button>
        </div>
      </div>
    `;

    const resetView = () => `
      <div class="min-h-screen flex items-center justify-center p-4 bg-gradient-hero">
        <div class="w-full max-w-md rounded-2xl border border-border/60 bg-card/90 p-6 shadow-card fade-in">
          <div class="mb-4 text-center">
            <h2 class="text-lg font-bold">Choose new password</h2>
          </div>
          <form onsubmit="handleReset(event)" class="space-y-4">
            <input id="reset-password" type="password" placeholder="New password" class="w-full rounded-lg border border-border bg-input px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
            <input id="reset-confirm" type="password" placeholder="Confirm new password" class="w-full rounded-lg border border-border bg-input px-3 py-2.5 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
            <button type="submit" class="w-full rounded-lg bg-gradient-primary py-2.5 text-sm font-semibold text-primary-foreground shadow-elegant">Update password</button>
          </form>
        </div>
      </div>
    `;

    const verifyView = () => {
      const pending = sessionStorage.getItem('sj.pending-email') || state.user?.email || '';
      return `
        <div class="min-h-screen flex items-center justify-center p-4 bg-gradient-hero">
          <div class="w-full max-w-md rounded-2xl border border-border/60 bg-card/90 p-6 shadow-card text-center fade-in">
            <div class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary">
              <i data-lucide="mail" class="h-6 w-6"></i>
            </div>
            <h2 class="text-lg font-bold">Verify your email</h2>
            <p class="mt-2 text-sm text-muted-foreground">We sent a confirmation link to <strong class="text-foreground">${pending}</strong>. Click it, then return here and press the button below.</p>
            <div class="mt-6 space-y-3">
              <button onclick="checkVerified()" class="w-full rounded-lg bg-gradient-primary py-2.5 text-sm font-semibold text-primary-foreground shadow-elegant">I've verified my email</button>
              <button onclick="resendEmail()" class="w-full rounded-lg border border-border/60 bg-secondary py-2.5 text-sm font-medium transition-smooth hover:bg-secondary/80">Resend email</button>
            </div>
          </div>
        </div>
      `;
    };

    const homeView = () => {
      const stats = calcStats();
      const journaledToday = state.entries.some(e => e.entry_date === todayKey());
      return withAppShell(
        `Welcome back${state.profile?.display_name ? ', ' + state.profile.display_name.split(' ')[0] : ''}`,
        'Your edge is built one honest entry at a time.',
        `
          ${!journaledToday ? `
            <div class="flex flex-col gap-3 rounded-xl border border-primary/30 bg-primary/5 p-5 sm:flex-row sm:items-center sm:justify-between">
              <div class="flex items-center gap-3">
                <i data-lucide="flame" class="h-6 w-6 text-primary"></i>
                <div>
                  <p class="font-semibold">You haven't journaled today</p>
                  <p class="text-sm text-muted-foreground">${streak() > 0 ? `Keep your ${streak()}-day streak alive - it takes two minutes.` : 'Start your streak - it takes two minutes.'}</p>
                </div>
              </div>
              <button onclick="navigate('/journal/today')" class="rounded-lg border border-primary/40 px-4 py-2 text-sm font-medium transition-smooth hover:bg-primary/10">Start entry <i data-lucide="arrow-right" class="ml-1 inline h-4 w-4"></i></button>
            </div>
          ` : ''}
          <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            ${statCard('Net P&L', fmtCurrency(stats.total), `${stats.count} trades`, 'trending-up', stats.total >= 0 ? 'success' : 'danger')}
            ${statCard('Win rate', `${stats.winRate.toFixed(1)}%`, 'Profitable trades', 'target', 'primary')}
            ${statCard('Journal streak', `${streak()}d`, 'Consecutive days', 'flame', 'primary')}
            ${statCard('Best trade', fmtCurrency(stats.best), 'Single trade peak', 'trophy', 'success')}
          </div>
          <div class="rounded-xl border border-border/50 bg-gradient-card p-5 shadow-card">
            <h3 class="mb-4 text-sm font-semibold">Equity curve</h3>
            ${equityChart()}
          </div>
          <div class="rounded-xl border border-border/50 bg-gradient-card p-5 shadow-card">
            <h3 class="mb-4 text-sm font-semibold">Performance calendar</h3>
            ${pnlCalendar()}
          </div>
          <div class="grid gap-4 md:grid-cols-3">
            ${ctaCard('Review your stats', 'Win rate by symbol, discipline trend and expectancy.', 'Open statistics', 'activity', '#/stats')}
            ${ctaCard('Take a challenge', 'Build discipline with structured, time-boxed challenges.', 'See challenges', 'target', '#/challenges')}
            ${ctaCard('Keep learning', 'Short lessons on risk, structure and psychology.', 'Browse courses', 'book-open', '#/learn')}
          </div>
          <div class="rounded-xl border border-border/50 bg-gradient-card p-4 text-xs text-muted-foreground">
            <strong class="text-foreground">Disclaimer:</strong> Squad-Journal is for educational and journaling purposes only. It is not financial advice. Always do your own research and consult a licensed professional before making investment decisions.
          </div>
        `,
        `<button onclick="navigate('/journal/today')" class="rounded-lg bg-gradient-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-elegant transition-smooth hover:opacity-90"><i data-lucide="notebook-pen" class="mr-1.5 inline h-4 w-4"></i>Journal today</button>`
      );
    };

    const journalView = () => {
      const q = (state.search || '').trim().toUpperCase();
      const filtered = q ? state.trades.filter(t => t.symbol.includes(q) || (t.tags||[]).some(tag => tag.toUpperCase().includes(q)) || (t.notes||'').toUpperCase().includes(q)) : state.trades;
      const dayMap = new Map();
      for (const t of filtered) { const k = t.date.slice(0,10); if (!dayMap.has(k)) dayMap.set(k,[]); dayMap.get(k).push(t); }
      for (const e of state.entries) if (!dayMap.has(e.entry_date)) dayMap.set(e.entry_date, []);
      const days = Array.from(dayMap.entries()).sort((a,b) => a[0] < b[0] ? 1 : -1);
      return withAppShell('Journal', 'Every session, reflected on and recorded.', `
        <div class="relative w-full sm:max-w-sm">
          <i data-lucide="search" class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground"></i>
          <input type="text" placeholder="Search symbol, tag or note..." oninput="state.search=this.value; render('journal');" value="${state.search || ''}" class="w-full rounded-lg border border-border bg-input pl-9 pr-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
        </div>
        ${days.length === 0 ? `<div class="rounded-xl border border-dashed border-border/50 bg-card/40 p-12 text-center text-muted-foreground">${q ? 'Nothing matches your search.' : 'No entries yet. Journal your first session to begin.'}</div>` : days.map(([day, trades]) => {
          const entry = state.entries.find(e => e.entry_date === day);
          return `
            <div class="space-y-3">
              ${entry ? `
                <div class="rounded-xl border border-border/50 bg-gradient-card p-4 shadow-card">
                  <div class="flex flex-wrap items-center gap-2 mb-3">
                    <span class="text-xl">${MOODS[entry.mood-1]}</span>
                    <span class="rounded-md bg-secondary px-2 py-1 text-xs font-medium">Discipline ${entry.discipline}/5</span>
                    <span class="rounded-md ${entry.followed_plan ? 'bg-primary text-primary-foreground' : 'bg-destructive text-white'} px-2 py-1 text-xs font-medium">${entry.followed_plan ? 'Followed plan' : 'Off plan'}</span>
                    ${(entry.tags||[]).map(t => `<span class="rounded-md border border-border px-2 py-1 text-xs">${t}</span>`).join('')}
                    <button onclick="removeEntry('${entry.id}'); render('journal');" class="ml-auto text-muted-foreground hover:text-destructive"><i data-lucide="trash-2" class="h-4 w-4"></i></button>
                  </div>
                  <div class="grid gap-2 text-sm md:grid-cols-2">
                    ${entry.what_went_well ? `<p><span class="text-muted-foreground">Went well:</span> ${entry.what_went_well}</p>` : ''}
                    ${entry.what_to_improve ? `<p><span class="text-muted-foreground">To improve:</span> ${entry.what_to_improve}</p>` : ''}
                    ${entry.lesson_learned ? `<p class="md:col-span-2"><span class="text-muted-foreground">Lesson:</span> ${entry.lesson_learned}</p>` : ''}
                  </div>
                </div>
              ` : ''}
              <div class="rounded-xl border border-border/50 bg-gradient-card p-4 shadow-card">
                <div class="mb-3 flex items-center justify-between">
                  <h3 class="font-semibold">${new Date(day).toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'})}</h3>
                  <button onclick="openTradeDialog('${day}')" class="rounded-lg bg-gradient-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground"><i data-lucide="plus" class="mr-1 inline h-3 w-3"></i>Add trade</button>
                </div>
                ${trades.length === 0 ? `<p class="text-sm text-muted-foreground">No trades logged for this day.</p>` : `<div class="space-y-3">${trades.map(t => tradeCard(t)).join('')}</div>`}
              </div>
            </div>
          `;
        }).join('')}
      `, `<button onclick="navigate('/journal/today')" class="rounded-lg bg-gradient-primary px-4 py-2 text-sm font-semibold text-primary-foreground shadow-elegant"><i data-lucide="notebook-pen" class="mr-1.5 inline h-4 w-4"></i>Today</button>`);
    };

    const journalTodayView = () => withAppShell('Today\'s entry', new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'}), `
      <button onclick="navigate('/journal')" class="mb-2 rounded-lg border border-border/60 px-3 py-1.5 text-sm font-medium"><i data-lucide="arrow-left" class="mr-1 inline h-4 w-4"></i>Back</button>
      ${journalForm()}
    `);

    const statsView = () => {
      const stats = calcStats();
      const wins = state.trades.filter(t => calcPnL(t) > 0);
      const losses = state.trades.filter(t => calcPnL(t) <= 0);
      const avgWin = wins.length ? wins.reduce((a,t) => a + calcPnL(t), 0) / wins.length : 0;
      const avgLoss = losses.length ? losses.reduce((a,t) => a + calcPnL(t), 0) / losses.length : 0;
      const bySymbol = {};
      for (const t of state.trades) { bySymbol[t.symbol] = (bySymbol[t.symbol] || 0) + calcPnL(t); }
      const topSymbols = Object.entries(bySymbol).sort((a,b) => b[1] - a[1]).slice(0,5);
      return withAppShell('Statistics', 'Numbers that reveal your edge.', `
        <div class="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          ${statCard('Total trades', stats.count, 'Logged sessions', 'bar-chart-3', 'primary')}
          ${statCard('Win rate', `${stats.winRate.toFixed(1)}%`, `${wins.length} wins / ${losses.length} losses`, 'target', stats.winRate >= 50 ? 'success' : 'danger')}
          ${statCard('Avg win', fmtCurrency(avgWin), 'Per winning trade', 'trending-up', 'success')}
          ${statCard('Avg loss', fmtCurrency(avgLoss), 'Per losing trade', 'trending-down', 'danger')}
        </div>
        <div class="rounded-xl border border-border/50 bg-gradient-card p-5 shadow-card">
          <h3 class="mb-4 text-sm font-semibold">Net P&L by symbol</h3>
          ${topSymbols.length ? `<div class="space-y-3">${topSymbols.map(([sym, pnl]) => `
            <div class="flex items-center justify-between">
              <span class="font-medium">${sym}</span>
              <span class="text-numeric font-semibold ${pnl >= 0 ? 'text-success' : 'text-destructive'}">${fmtCurrency(pnl)}</span>
            </div>
            <div class="h-2 w-full rounded-full bg-secondary"><div class="h-2 rounded-full ${pnl >= 0 ? 'bg-success' : 'bg-destructive'}" style="width:${Math.min(Math.abs(pnl)/(Math.max(...topSymbols.map(x=>Math.abs(x[1])))||1)*100,100)}%"></div></div>
          `).join('')}</div>` : '<p class="text-sm text-muted-foreground">No trades yet.</p>'}
        </div>
      `);
    };

    const learnView = () => withAppShell('Learn', 'Short lessons to sharpen your trading mind.', `
      <div class="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        ${courseCard('Risk Management', 'Position sizing, stop losses and protecting capital.', 'shield', 'Beginner')}
        ${courseCard('Reading Structure', 'Identify highs, lows, support and resistance.', 'bar-chart-2', 'Beginner')}
        ${courseCard('Trading Psychology', 'Emotions, discipline and building a process.', 'brain', 'Intermediate')}
        ${courseCard('Journaling for Edge', 'How to turn every trade into a lesson.', 'notebook-pen', 'Intermediate')}
        ${courseCard('Advanced Patterns', 'Multi-timeframe confluence and execution.', 'candlestick-chart', 'Advanced')}
        ${courseCard('Backtesting Basics', 'Validate your strategy before risking money.', 'line-chart', 'Advanced')}
      </div>
    `);

    const challengesView = () => withAppShell('Challenges', 'Structured drills to build discipline.', `
      <div class="grid gap-4 md:grid-cols-2">
        ${challengeCard('7-Day Journaling Streak', 'Log a journal entry every day for one week.', 'flame', '10 pts')}
        ${challengeCard('No Revenge Trading', 'Stop after 2 losses in a single session.', 'shield', '25 pts')}
        ${challengeCard('Follow The Plan', 'Every trade must have a pre-defined plan.', 'target', '20 pts')}
        ${challengeCard('Review Month', 'Review every trade from the last 30 days.', 'calendar', '30 pts')}
      </div>
    `);

    const communityView = () => withAppShell('Community', 'Connect with the Squad.', `
      <div class="rounded-xl border border-border/50 bg-gradient-card p-8 text-center shadow-card">
        <div class="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-primary/15 text-primary">
          <i data-lucide="users" class="h-6 w-6"></i>
        </div>
        <h3 class="font-semibold">Community features coming soon</h3>
        <p class="mt-1 text-sm text-muted-foreground">Share setups, ask questions and learn together with other traders in the Squad.</p>
      </div>
    `);

    const profileView = () => withAppShell('Profile', 'Your account and preferences.', `
      <div class="rounded-xl border border-border/50 bg-gradient-card p-5 shadow-card">
        <div class="mb-5 flex items-center gap-4">
          <div class="h-16 w-16 overflow-hidden rounded-full bg-secondary flex items-center justify-center text-xl font-bold text-muted-foreground">
            ${state.profile?.avatar ? `<img src="${state.profile.avatar}" class="h-full w-full object-cover" />` : (state.profile?.display_name || state.user?.email || 'T').slice(0,1).toUpperCase()}
          </div>
          <div>
            <p class="font-semibold">${state.profile?.display_name || 'Trader'}</p>
            <p class="text-sm text-muted-foreground">${state.user?.email || ''}</p>
          </div>
        </div>
        <form onsubmit="saveProfile(event)" class="space-y-4">
          <div class="grid gap-4 md:grid-cols-2">
            <div class="space-y-1.5">
              <label class="text-sm font-medium">Display name</label>
              <input id="profile-name" type="text" value="${state.profile?.display_name || ''}" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
            </div>
            <div class="space-y-1.5">
              <label class="text-sm font-medium">Experience level</label>
              <select id="profile-exp" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary">
                <option ${state.profile?.experience === 'Beginner' ? 'selected' : ''}>Beginner</option>
                <option ${state.profile?.experience === 'Intermediate' ? 'selected' : ''}>Intermediate</option>
                <option ${state.profile?.experience === 'Advanced' ? 'selected' : ''}>Advanced</option>
                <option ${state.profile?.experience === 'Professional' ? 'selected' : ''}>Professional</option>
              </select>
            </div>
          </div>
          <div class="space-y-1.5">
            <label class="text-sm font-medium">Bio</label>
            <textarea id="profile-bio" rows="3" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary">${state.profile?.bio || ''}</textarea>
          </div>
          <div class="space-y-1.5">
            <label class="text-sm font-medium">Avatar URL</label>
            <input id="profile-avatar" type="url" value="${state.profile?.avatar || ''}" placeholder="https://example.com/avatar.jpg" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
          </div>
          <button type="submit" class="rounded-lg bg-gradient-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground shadow-elegant">Save profile</button>
        </form>
        <div class="mt-6 border-t border-border/50 pt-6">
          <button onclick="signOut()" class="flex items-center gap-2 rounded-lg border border-destructive/50 px-4 py-2 text-sm font-medium text-destructive transition-smooth hover:bg-destructive/10"><i data-lucide="log-out" class="h-4 w-4"></i>Sign out</button>
        </div>
      </div>
    `);

    const notFoundView = () => `<div class="min-h-screen flex items-center justify-center"><div class="text-center"><h1 class="text-4xl font-bold">404</h1><p class="text-muted-foreground">Page not found.</p><a href="#/" class="mt-4 inline-block text-primary hover:underline">Go home</a></div></div>`;

    // ===================== COMPONENTS =====================
    const statCard = (label, value, hint, icon, tone) => {
      const toneClass = tone === 'success' ? 'text-success' : tone === 'danger' ? 'text-destructive' : 'text-primary';
      return `
        <div class="rounded-xl border border-border/50 bg-gradient-card p-5 shadow-card transition-smooth hover:border-primary/30">
          <div class="mb-3 flex items-center justify-between">
            <span class="text-sm text-muted-foreground">${label}</span>
            <i data-lucide="${icon}" class="h-4 w-4 ${toneClass}"></i>
          </div>
          <p class="text-2xl font-bold ${toneClass} text-numeric">${value}</p>
          <p class="mt-1 text-xs text-muted-foreground">${hint}</p>
        </div>
      `;
    };
    const ctaCard = (title, desc, cta, icon, href) => `
      <div class="rounded-xl border border-border/50 bg-gradient-card p-5 shadow-card space-y-2">
        <i data-lucide="${icon}" class="h-5 w-5 text-primary"></i>
        <p class="font-semibold">${title}</p>
        <p class="text-sm text-muted-foreground">${desc}</p>
        <a href="${href}" class="inline-block rounded-lg border border-border/60 px-3 py-1.5 text-sm font-medium transition-smooth hover:bg-secondary">${cta}</a>
      </div>
    `;
    const courseCard = (title, desc, icon, level) => `
      <div class="rounded-xl border border-border/50 bg-gradient-card p-5 shadow-card space-y-2 transition-smooth hover:border-primary/30">
        <i data-lucide="${icon}" class="h-5 w-5 text-primary"></i>
        <p class="font-semibold">${title}</p>
        <p class="text-sm text-muted-foreground">${desc}</p>
        <span class="rounded-md bg-secondary px-2 py-1 text-xs font-medium">${level}</span>
      </div>
    `;
    const challengeCard = (title, desc, icon, pts) => `
      <div class="rounded-xl border border-border/50 bg-gradient-card p-5 shadow-card space-y-2">
        <div class="flex items-center justify-between">
          <i data-lucide="${icon}" class="h-5 w-5 text-primary"></i>
          <span class="rounded-md bg-primary/15 px-2 py-1 text-xs font-semibold text-primary">${pts}</span>
        </div>
        <p class="font-semibold">${title}</p>
        <p class="text-sm text-muted-foreground">${desc}</p>
      </div>
    `;
    const tradeCard = (t) => {
      const pnl = calcPnL(t);
      return `
        <div class="rounded-lg border border-border/50 bg-card p-3 transition-smooth hover:border-primary/30">
          <div class="flex items-start justify-between gap-3">
            <div>
              <div class="flex items-center gap-2">
                <span class="font-bold">${t.symbol}</span>
                <span class="rounded px-1.5 py-0.5 text-xs font-medium ${t.direction === 'long' ? 'bg-success/20 text-success' : 'bg-destructive/20 text-destructive'}">${t.direction}</span>
              </div>
              <p class="mt-1 text-xs text-muted-foreground">Entry ${t.entryPrice} &rarr; Exit ${t.exitPrice} &middot; Size ${t.size}</p>
              ${t.notes ? `<p class="mt-1 text-xs text-muted-foreground">${t.notes}</p>` : ''}
              ${t.chartImage ? `<img src="${t.chartImage}" class="mt-2 max-h-40 rounded-md border border-border/50 object-contain" />` : ''}
            </div>
            <div class="text-right">
              <p class="text-sm font-bold ${pnl >= 0 ? 'text-success' : 'text-destructive'}">${pnl >= 0 ? '+' : ''}${fmtCurrency(pnl)}</p>
              <button onclick="removeTrade('${t.id}'); render('journal');" class="mt-1 text-muted-foreground hover:text-destructive"><i data-lucide="trash-2" class="h-4 w-4"></i></button>
            </div>
          </div>
        </div>
      `;
    };
    const equityChart = () => {
      if (!state.trades.length) return '<p class="text-sm text-muted-foreground">No trades yet.</p>';
      const sorted = [...state.trades].sort((a,b) => new Date(a.date) - new Date(b.date));
      const points = sorted.reduce((acc,t) => { const last = acc.length ? acc[acc.length-1] : 0; acc.push(last + calcPnL(t)); return acc; }, []);
      const max = Math.max(...points, 1); const min = Math.min(...points, 0);
      const range = max - min || 1;
      const w = 100 / (points.length - 1 || 1);
      const dots = points.map((p,i) => `${i*w},${100 - ((p - min) / range) * 100}`).join(' ');
      return `
        <div class="h-48 w-full">
          <svg viewBox="0 0 100 100" preserveAspectRatio="none" class="h-full w-full overflow-visible">
            <defs><linearGradient id="eqGrad" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stop-color="rgba(16,185,129,0.3)"/><stop offset="100%" stop-color="rgba(16,185,129,0)"/></linearGradient></defs>
            <polyline points="${dots}" fill="none" stroke="#10b981" stroke-width="0.5" vector-effect="non-scaling-stroke" />
            <polygon points="0,100 ${dots} 100,100" fill="url(#eqGrad)" />
          </svg>
        </div>
      `;
    };
    const pnlCalendar = () => {
      const now = new Date();
      const year = now.getFullYear(), month = now.getMonth();
      const firstDay = new Date(year, month, 1).getDay();
      const daysInMonth = new Date(year, month+1, 0).getDate();
      const byDay = {};
      for (const t of state.trades) { const d = new Date(t.date); if (d.getFullYear() === year && d.getMonth() === month) { const k = d.getDate(); byDay[k] = (byDay[k] || 0) + calcPnL(t); } }
      const cells = [];
      for (let i=0;i<firstDay;i++) cells.push('<div></div>');
      for (let d=1; d<=daysInMonth; d++) {
        const pnl = byDay[d] || 0;
        const cls = pnl > 0 ? 'bg-success/20 text-success border-success/30' : pnl < 0 ? 'bg-destructive/20 text-destructive border-destructive/30' : 'bg-card border-border/30 text-muted-foreground';
        cells.push(`<div class="flex aspect-square flex-col items-center justify-center rounded-lg border ${cls} text-xs font-medium"><span>${d}</span>${pnl !== 0 ? `<span class="text-[10px]">${fmtCurrency(pnl)}</span>` : ''}</div>`);
      }
      return `
        <div>
          <div class="mb-2 text-sm font-medium">${now.toLocaleDateString('en-US',{month:'long',year:'numeric'})}</div>
          <div class="grid grid-cols-7 gap-1 text-center text-xs text-muted-foreground mb-1"><span>Su</span><span>Mo</span><span>Tu</span><span>We</span><span>Th</span><span>Fr</span><span>Sa</span></div>
          <div class="grid grid-cols-7 gap-1">${cells.join('')}</div>
        </div>
      `;
    };
    const journalForm = () => {
      const existing = state.entries.find(e => e.entry_date === todayKey());
      return `
        <div class="rounded-xl border border-border/50 bg-gradient-card p-5 shadow-card space-y-6">
          <div class="flex items-center gap-2 text-sm text-muted-foreground"><i data-lucide="sparkles" class="h-4 w-4 text-primary"></i>Takes about two minutes. Short answers beat perfect ones.</div>
          <div class="space-y-2">
            <label class="text-sm font-medium">How did the session feel?</label>
            <div class="flex gap-2" id="mood-selector">
              ${MOODS.map((m,i) => `<button type="button" onclick="selectMood(${i+1})" class="flex h-12 flex-1 items-center justify-center rounded-lg border text-xl transition-smooth ${state.mood === i+1 ? 'border-primary bg-primary/15' : 'border-border/60 hover:border-border'}" data-mood="${i+1}">${m}</button>`).join('')}
            </div>
          </div>
          <div class="space-y-2">
            <label class="text-sm font-medium">Discipline score</label>
            <div class="flex gap-2" id="disc-selector">
              ${[1,2,3,4,5].map(n => `<button type="button" onclick="selectDisc(${n})" class="h-11 flex-1 rounded-lg border text-sm font-semibold text-numeric transition-smooth ${state.discipline === n ? 'border-primary bg-primary/15 text-primary' : 'border-border/60 text-muted-foreground'}" data-disc="${n}">${n}</button>`).join('')}
            </div>
          </div>
          <div class="flex items-center justify-between rounded-lg border border-border/60 px-3 py-2.5">
            <div><p class="text-sm font-medium">I followed my plan</p><p class="text-xs text-muted-foreground">Score the process, not the result.</p></div>
            <button type="button" onclick="state.followedPlan = !state.followedPlan; renderJournalFormState();" class="relative inline-flex h-6 w-11 items-center rounded-full ${state.followedPlan !== false ? 'bg-primary' : 'bg-secondary'}"><span class="inline-block h-4 w-4 transform rounded-full bg-white transition ${state.followedPlan !== false ? 'translate-x-6' : 'translate-x-1'}"></span></button>
          </div>
          <div class="grid gap-4 md:grid-cols-2">
            <div class="space-y-1.5"><label class="text-sm font-medium">What went well?</label><textarea id="j-well" rows="3" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary">${existing?.what_went_well || ''}</textarea></div>
            <div class="space-y-1.5"><label class="text-sm font-medium">What to improve?</label><textarea id="j-improve" rows="3" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary">${existing?.what_to_improve || ''}</textarea></div>
          </div>
          <div class="grid gap-4 md:grid-cols-2">
            <div class="space-y-1.5"><label class="text-sm font-medium">One lesson</label><input id="j-lesson" type="text" value="${existing?.lesson_learned || ''}" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" /></div>
            <div class="space-y-1.5"><label class="text-sm font-medium">Market conditions</label><input id="j-conditions" type="text" value="${existing?.market_conditions || ''}" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" /></div>
          </div>
          <div class="space-y-1.5">
            <label class="text-sm font-medium">Tags</label>
            <input id="j-tags" type="text" value="${(existing?.tags || []).join(', ')}" placeholder="breakout, patience, fomo" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" />
            <p class="text-xs text-muted-foreground">Comma separated, up to 8.</p>
          </div>
          <button onclick="saveJournal()" class="w-full rounded-lg bg-gradient-primary py-2.5 text-sm font-semibold text-primary-foreground shadow-elegant transition-smooth hover:opacity-90"><i data-lucide="save" class="mr-2 inline h-4 w-4"></i>${existing ? 'Update entry' : 'Save entry'}</button>
        </div>
      `;
    };

    // ===================== DIALOGS =====================
    const tradeDialog = () => `
      <div id="trade-dialog" class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 ${state.tradeDialogOpen ? '' : 'hidden'}">
        <div class="w-full max-w-lg rounded-xl border border-border/60 bg-card p-5 shadow-card fade-in max-h-[90vh] overflow-y-auto">
          <div class="mb-4 flex items-center justify-between">
            <h3 class="font-semibold">Log a new trade</h3>
            <button onclick="closeTradeDialog()" class="text-muted-foreground hover:text-foreground"><i data-lucide="x" class="h-5 w-5"></i></button>
          </div>
          <form onsubmit="saveTrade(event)" class="space-y-4">
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1.5"><label class="text-sm font-medium">Symbol</label><input id="t-symbol" type="text" placeholder="AAPL" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm uppercase outline-none focus:border-primary focus:ring-1 focus:ring-primary" /></div>
              <div class="space-y-1.5"><label class="text-sm font-medium">Direction</label>
                <div class="grid grid-cols-2 gap-1.5 rounded-md bg-secondary p-1">
                  <button type="button" onclick="state.tDirection='long'; renderTradeDialogDirection();" id="dir-long" class="rounded px-3 py-1.5 text-sm font-medium capitalize transition-smooth ${state.tDirection === 'long' ? 'bg-success text-primary-foreground' : 'text-muted-foreground'}">long</button>
                  <button type="button" onclick="state.tDirection='short'; renderTradeDialogDirection();" id="dir-short" class="rounded px-3 py-1.5 text-sm font-medium capitalize transition-smooth ${state.tDirection === 'short' ? 'bg-destructive text-white' : 'text-muted-foreground'}">short</button>
                </div>
              </div>
            </div>
            <div class="grid grid-cols-3 gap-3">
              <div class="space-y-1.5"><label class="text-sm font-medium">Entry</label><input id="t-entry" type="number" step="any" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" /></div>
              <div class="space-y-1.5"><label class="text-sm font-medium">Exit</label><input id="t-exit" type="number" step="any" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" /></div>
              <div class="space-y-1.5"><label class="text-sm font-medium">Size</label><input id="t-size" type="number" step="any" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" /></div>
            </div>
            <div class="grid grid-cols-2 gap-3">
              <div class="space-y-1.5"><label class="text-sm font-medium">Date</label><input id="t-date" type="date" value="${state.tDate || todayKey()}" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" /></div>
              <div class="space-y-1.5"><label class="text-sm font-medium">Tags</label><input id="t-tags" type="text" placeholder="breakout, swing" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary" /></div>
            </div>
            <div class="space-y-1.5">
              <label class="text-sm font-medium">Chart screenshot</label>
              <div id="t-chart-preview" class="${state.tChart ? '' : 'hidden'}">
                <div class="relative overflow-hidden rounded-md border border-border/60">
                  <img id="t-chart-img" src="${state.tChart || ''}" class="max-h-64 w-full object-contain bg-secondary/40" />
                  <button type="button" onclick="state.tChart=null; renderTradeDialogChart();" class="absolute right-2 top-2 h-7 w-7 rounded-md bg-background/80 hover:bg-background"><i data-lucide="x" class="h-4 w-4"></i></button>
                </div>
              </div>
              <button type="button" onclick="$('t-file').click()" id="t-chart-btn" class="${state.tChart ? 'hidden' : ''} flex w-full flex-col items-center justify-center gap-2 rounded-md border border-dashed border-border/70 bg-secondary/40 px-4 py-6 text-sm text-muted-foreground transition-smooth hover:border-primary/60 hover:text-foreground"><i data-lucide="image-plus" class="h-5 w-5"></i><span>Click to upload a chart image (PNG/JPG, up to 4MB)</span></button>
              <input id="t-file" type="file" accept="image/*" class="hidden" onchange="handleTradeImage(this)" />
            </div>
            <div class="space-y-1.5"><label class="text-sm font-medium">Notes</label><textarea id="t-notes" rows="3" placeholder="What was the setup? What did you learn?" class="w-full rounded-lg border border-border bg-input px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary"></textarea></div>
            <div class="flex justify-end gap-2">
              <button type="button" onclick="closeTradeDialog()" class="rounded-lg px-4 py-2 text-sm font-medium text-muted-foreground hover:bg-secondary">Cancel</button>
              <button type="submit" class="rounded-lg bg-gradient-primary px-5 py-2 text-sm font-semibold text-primary-foreground shadow-elegant">Save trade</button>
            </div>
          </form>
        </div>
      </div>
    `;

    const calcStats = () => {
      if (!state.trades.length) return {total:0, winRate:0, count:0, best:0};
      const pnls = state.trades.map(calcPnL);
      const wins = pnls.filter(p => p > 0);
      return { total: pnls.reduce((a,b)=>a+b,0), winRate: (wins.length/pnls.length)*100, count: pnls.length, best: Math.max(...pnls) };
    };

    // ===================== EVENT HANDLERS =====================
    const setAuthTab = (tab) => { state.authTab = tab; render(); };
    const togglePassword = () => {
      const el = $('auth-password');
      const icon = $('eye-icon');
      el.type = el.type === 'password' ? 'text' : 'password';
      icon.setAttribute('data-lucide', el.type === 'password' ? 'eye' : 'eye-off');
      lucide.createIcons();
    };
    const handleAuth = async (e) => {
      e.preventDefault();
      const btn = $('auth-submit');
      btn.disabled = true; btn.textContent = 'Please wait...';
      try {
        const email = $('auth-email').value.trim();
        const password = $('auth-password').value;
        const remember = $('auth-remember').checked;
        localStorage.setItem(REMEMBER_KEY, remember ? '1' : '0');
        sessionStorage.setItem(TAB_KEY, '1');
        if (state.authTab === 'signup') {
          const name = $('auth-name').value.trim();
          if (!name) { showToast('Please enter your full name.','error'); return; }
          if (password !== $('auth-confirm').value) { showToast('Passwords do not match.','error'); return; }
          if (!$('auth-terms').checked) { showToast('Please accept the terms.','error'); return; }
          if (!isStrongPassword(password)) { showToast('Password is too weak.','error'); return; }
          await signUp(email, password, name);
          showToast('Account created. Check your inbox to verify.');
          navigate('/verify-email');
        } else {
          const user = await signIn(email, password);
          if (!isEmailVerified(user)) { navigate('/verify-email'); return; }
          showToast('Welcome back to Squad-Journal!');
          navigate('/');
        }
      } catch(err) {
        showToast(friendlyAuthError(err.message), 'error');
      } finally { btn.disabled = false; btn.textContent = state.authTab === 'signup' ? 'Create account' : 'Log in'; }
    };
    const isStrongPassword = (pw) => pw.length >= 8 && /[A-Z]/.test(pw) && /[a-z]/.test(pw) && /[0-9]/.test(pw) && /[^A-Za-z0-9]/.test(pw);
    const handleGoogle = async () => { try { await googleSignIn(); } catch(err) { showToast('Google sign-in is unavailable right now.','error'); } };
    const handleForgot = async (e) => {
      e.preventDefault();
      try { await resetPassword($('forgot-email').value.trim()); showToast('Reset link sent. Check your inbox.'); state.authTab='login'; render(); } catch(err) { showToast(friendlyAuthError(err.message),'error'); }
    };
    const handleReset = async (e) => {
      e.preventDefault();
      const pw = $('reset-password').value;
      if (pw !== $('reset-confirm').value) { showToast('Passwords do not match.','error'); return; }
      if (!isStrongPassword(pw)) { showToast('Password too weak.','error'); return; }
      try { await updatePassword(pw); showToast('Password updated. Please sign in.'); navigate('/auth'); } catch(err) { showToast(friendlyAuthError(err.message),'error'); }
    };
    const checkVerified = async () => {
      const { data } = await supabaseClient.auth.getUser();
      if (isEmailVerified(data.user)) { showToast('Email verified!'); navigate('/'); }
      else { showToast('Not verified yet. Please check your inbox and click the link.','error'); }
    };
    const resendEmail = async () => {
      const pending = sessionStorage.getItem('sj.pending-email') || state.user?.email;
      if (!pending) { showToast('No email to resend to.','error'); return; }
      try { await resendVerification(pending); showToast('Verification email resent.'); } catch(err) { showToast(friendlyAuthError(err.message),'error'); }
    };
    const selectMood = (m) => { state.mood = m; renderJournalFormState(); };
    const selectDisc = (d) => { state.discipline = d; renderJournalFormState(); };
    const renderJournalFormState = () => {
      document.querySelectorAll('#mood-selector button').forEach(b => { b.className = b.className.replace('border-primary bg-primary/15', 'border-border/60').replace('border-border/60', b.dataset.mood == state.mood ? 'border-primary bg-primary/15' : 'border-border/60'); });
      document.querySelectorAll('#disc-selector button').forEach(b => { const active = b.dataset.disc == state.discipline; b.className = `h-11 flex-1 rounded-lg border text-sm font-semibold text-numeric transition-smooth ${active ? 'border-primary bg-primary/15 text-primary' : 'border-border/60 text-muted-foreground'}`; });
    };
    const saveJournal = () => {
      const tags = ($('j-tags').value || '').split(',').map(t => t.trim()).filter(Boolean).slice(0,8);
      upsertEntry({
        entry_date: todayKey(),
        mood: state.mood || 3,
        discipline: state.discipline || 3,
        followed_plan: state.followedPlan !== false,
        market_conditions: $('j-conditions').value.trim() || null,
        what_went_well: $('j-well').value.trim() || null,
        what_to_improve: $('j-improve').value.trim() || null,
        lesson_learned: $('j-lesson').value.trim() || null,
        tags,
      });
      showToast('Journal saved - nice work.');
      navigate('/journal');
    };
    const openTradeDialog = (day) => { state.tDate = day; state.tDirection = 'long'; state.tChart = null; state.tradeDialogOpen = true; render(); };
    const closeTradeDialog = () => { state.tradeDialogOpen = false; render(); };
    const renderTradeDialogDirection = () => {
      $('dir-long').className = `rounded px-3 py-1.5 text-sm font-medium capitalize transition-smooth ${state.tDirection === 'long' ? 'bg-success text-primary-foreground' : 'text-muted-foreground'}`;
      $('dir-short').className = `rounded px-3 py-1.5 text-sm font-medium capitalize transition-smooth ${state.tDirection === 'short' ? 'bg-destructive text-white' : 'text-muted-foreground'}`;
    };
    const renderTradeDialogChart = () => {
      $('t-chart-preview').classList.toggle('hidden', !state.tChart);
      $('t-chart-btn').classList.toggle('hidden', !!state.tChart);
      if (state.tChart) $('t-chart-img').src = state.tChart;
    };
    const handleTradeImage = (input) => {
      const file = input.files[0];
      if (!file) return;
      if (!file.type.startsWith('image/')) { showToast('Invalid file.','error'); return; }
      if (file.size > 4*1024*1024) { showToast('Image too large.','error'); return; }
      const reader = new FileReader();
      reader.onload = () => { state.tChart = reader.result; renderTradeDialogChart(); };
      reader.readAsDataURL(file);
    };
    const saveTrade = (e) => {
      e.preventDefault();
      const symbol = $('t-symbol').value.trim();
      const entry = parseFloat($('t-entry').value);
      const exit = parseFloat($('t-exit').value);
      const size = parseFloat($('t-size').value);
      const date = $('t-date').value;
      if (!symbol || !entry || !exit || !size) { showToast('Fill in symbol, prices and size.','error'); return; }
      addTrade({
        symbol: symbol.toUpperCase(),
        direction: state.tDirection,
        entryPrice: entry,
        exitPrice: exit,
        size,
        date: new Date(date).toISOString(),
        notes: $('t-notes').value.trim() || undefined,
        tags: ($('t-tags').value || '').split(',').map(t => t.trim().toLowerCase()).filter(Boolean),
        chartImage: state.tChart,
      });
      showToast(`Trade ${symbol.toUpperCase()} ${state.tDirection} logged.`);
      closeTradeDialog();
    };
    const saveProfile = (e) => {
      e.preventDefault();
      updateProfile({
        display_name: $('profile-name').value.trim(),
        experience: $('profile-exp').value,
        bio: $('profile-bio').value.trim(),
        avatar: $('profile-avatar').value.trim() || null,
      });
      showToast('Profile saved.');
    };
    const toggleChat = () => { state.chatOpen = !state.chatOpen; render(); };
    const sendChat = (e) => {
      e.preventDefault();
      const input = $('chat-input');
      const msg = input.value.trim();
      if (!msg) return;
      const container = $('chat-messages');
      container.innerHTML += `<div class="rounded-lg bg-primary/15 p-2.5 text-foreground self-end ml-8">${msg}</div>`;
      input.value = '';
      setTimeout(() => {
        container.innerHTML += `<div class="rounded-lg bg-secondary/60 p-2.5 text-foreground">Thanks for reaching out. A team member will follow up shortly. In the meantime, keep journaling!</div>`;
        container.scrollTop = container.scrollHeight;
      }, 600);
      container.scrollTop = container.scrollHeight;
    };

    // ===================== MAIN RENDER =====================
    const render = (route = null) => {
      if (route) state.route = route;
      const app = $('app');
      if (!app) return;
      if (state.loading) { app.innerHTML = '<div class="flex min-h-screen items-center justify-center"><div class="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent"></div></div>'; return; }

      if (!state.user) {
        if (state.route === '/verify-email') { app.innerHTML = verifyView(); }
        else if (state.route === '/forgot-password') { app.innerHTML = forgotView(); state.authTab = 'forgot'; }
        else if (state.route === '/reset-password') { app.innerHTML = resetView(); }
        else { state.authTab = state.authTab === 'signup' ? 'signup' : 'login'; app.innerHTML = authView(); }
      } else if (!state.emailVerified) {
        app.innerHTML = verifyView();
      } else {
        if (state.route === '/auth' || state.route === '/verify-email' || state.route === '/forgot-password' || state.route === '/reset-password') state.route = '/';
        const views = {
          '/': homeView,
          '/journal': journalView,
          '/journal/today': journalTodayView,
          '/stats': statsView,
          '/learn': learnView,
          '/challenges': challengesView,
          '/community': communityView,
          '/profile': profileView,
        };
        app.innerHTML = (views[state.route] || notFoundView)();
      }
      app.innerHTML += tradeDialog();
      lucide.createIcons();
      if (state.route === '/journal/today') { const existing = state.entries.find(e => e.entry_date === todayKey()); state.mood = existing?.mood || 3; state.discipline = existing?.discipline || 3; state.followedPlan = existing?.followed_plan !== false; renderJournalFormState(); }
      if (state.tradeDialogOpen) renderTradeDialogDirection();
    };

    // Initialize
    state.authTab = 'login';
    state.mood = 3;
    state.discipline = 3;
    state.followedPlan = true;
    state.tDirection = 'long';
    initAuth();
