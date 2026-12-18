(function () {
  'use strict';

  const PROGRESS_KEY = 'rideflow_portal_progress_v2';
  const THEME_KEY = 'rideflow_portal_theme_v2';
  let memoryProgress = {};

  const rootEl = document.documentElement;
  const sections = Array.from(document.querySelectorAll('.module-section'));
  const navItems = Array.from(document.querySelectorAll('.nav-item'));
  const sidebar = document.getElementById('sidebar');
  const backdrop = document.getElementById('sidebarBackdrop');
  const menuBtn = document.getElementById('menuBtn');
  const prevBtn = document.getElementById('prevLessonBtn');
  const nextBtn = document.getElementById('nextLessonBtn');
  const themeBtn = document.getElementById('themeToggleBtn');
  const resetBtn = document.getElementById('resetProgressBtn');

  const moduleOrder = sections.map((sec) => ({
    id: sec.id,
    title: sec.getAttribute('data-title') || sec.id,
    element: sec,
  }));

  function safeStorageGet(key) {
    try {
      return window.localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  function safeStorageSet(key, val) {
    try {
      window.localStorage.setItem(key, val);
    } catch {
      // Graceful fallback on restricted file:// contexts
    }
  }

  function readProgress() {
    const raw = safeStorageGet(PROGRESS_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          memoryProgress = parsed;
          return parsed;
        }
      } catch {
        // Ignore corrupt JSON
      }
    }
    return memoryProgress;
  }

  function writeProgress(state) {
    memoryProgress = state;
    safeStorageSet(PROGRESS_KEY, JSON.stringify(state));
  }

  // Theme Toggle (Dark default / Light option)
  function applyTheme(theme) {
    if (theme === 'light') {
      rootEl.setAttribute('data-theme', 'light');
      if (themeBtn) themeBtn.textContent = 'Dark Mode';
    } else {
      rootEl.removeAttribute('data-theme');
      if (themeBtn) themeBtn.textContent = 'Light Mode';
    }
  }

  applyTheme(safeStorageGet(THEME_KEY) || 'dark');
  if (themeBtn) {
    themeBtn.addEventListener('click', () => {
      const next = rootEl.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
      applyTheme(next);
      safeStorageSet(THEME_KEY, next);
    });
  }

  // Mobile Drawer
  function closeDrawer() {
    sidebar.classList.remove('open');
    backdrop.classList.remove('open');
    if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
  }

  function toggleDrawer() {
    const open = sidebar.classList.toggle('open');
    backdrop.classList.toggle('open', open);
    if (menuBtn) menuBtn.setAttribute('aria-expanded', String(open));
  }

  if (menuBtn) menuBtn.addEventListener('click', toggleDrawer);
  if (backdrop) backdrop.addEventListener('click', closeDrawer);

  // Module Navigation & Prev/Next
  function activateModule(moduleId, updateHash = true) {
    const idx = moduleOrder.findIndex((m) => m.id === moduleId);
    const targetIdx = idx >= 0 ? idx : 0;
    const current = moduleOrder[targetIdx];

    sections.forEach((sec) => sec.classList.toggle('active', sec.id === current.id));
    navItems.forEach((btn) =>
      btn.classList.toggle('active', btn.getAttribute('data-module') === current.id)
    );

    if (prevBtn) {
      if (targetIdx > 0) {
        const prev = moduleOrder[targetIdx - 1];
        prevBtn.textContent = `← ${prev.title}`;
        prevBtn.dataset.target = prev.id;
        prevBtn.classList.remove('hidden');
      } else {
        prevBtn.classList.add('hidden');
      }
    }

    if (nextBtn) {
      if (targetIdx < moduleOrder.length - 1) {
        const next = moduleOrder[targetIdx + 1];
        nextBtn.textContent = `${next.title} →`;
        nextBtn.dataset.target = next.id;
        nextBtn.classList.remove('hidden');
      } else {
        nextBtn.classList.add('hidden');
      }
    }

    if (updateHash && window.location.hash !== `#${current.id}`) {
      try {
        window.history.replaceState(null, '', `#${current.id}`);
      } catch {
        window.location.hash = current.id;
      }
    }

    window.scrollTo({ top: 0, behavior: 'smooth' });
    closeDrawer();
  }

  navItems.forEach((btn) => {
    btn.addEventListener('click', () => activateModule(btn.getAttribute('data-module')));
  });

  if (prevBtn) {
    prevBtn.addEventListener('click', () => {
      if (prevBtn.dataset.target) activateModule(prevBtn.dataset.target);
    });
  }

  if (nextBtn) {
    nextBtn.addEventListener('click', () => {
      if (nextBtn.dataset.target) activateModule(nextBtn.dataset.target);
    });
  }

  window.addEventListener('hashchange', () => {
    const id = window.location.hash.replace(/^#/, '');
    if (id) activateModule(id, false);
  });

  // Global Search
  const searchInput = document.getElementById('searchInput');
  const searchDropdown = document.getElementById('searchDropdown');

  const searchIndex = moduleOrder.map((m) => ({
    id: m.id,
    title: m.title,
    text: (m.element.textContent || '').replace(/\s+/g, ' ').trim(),
  }));

  function closeSearch() {
    if (searchDropdown) searchDropdown.classList.remove('open');
  }

  function makeSnippet(text, q) {
    const pos = text.toLowerCase().indexOf(q.toLowerCase());
    if (pos < 0) return text.slice(0, 100) + '...';
    const start = Math.max(0, pos - 35);
    const end = Math.min(text.length, pos + q.length + 65);
    return (start > 0 ? '...' : '') + text.slice(start, end) + (end < text.length ? '...' : '');
  }

  function runSearch(rawQuery) {
    const q = rawQuery.trim();
    if (!q || !searchDropdown) {
      if (searchDropdown) searchDropdown.innerHTML = '';
      closeSearch();
      return;
    }

    const qLow = q.toLowerCase();
    const hits = searchIndex
      .filter((m) => m.title.toLowerCase().includes(qLow) || m.text.toLowerCase().includes(qLow))
      .slice(0, 10);

    searchDropdown.innerHTML = '';
    if (hits.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'search-item';
      empty.innerHTML = '<span class="search-item-snippet">No matching module or topic found.</span>';
      searchDropdown.appendChild(empty);
      searchDropdown.classList.add('open');
      return;
    }

    hits.forEach((hit) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'search-item';
      btn.setAttribute('role', 'option');

      const t = document.createElement('span');
      t.className = 'search-item-title';
      t.textContent = hit.title;

      const s = document.createElement('span');
      s.className = 'search-item-snippet';
      s.textContent = makeSnippet(hit.text, q);

      btn.appendChild(t);
      btn.appendChild(s);
      btn.addEventListener('click', () => {
        activateModule(hit.id);
        closeSearch();
      });
      searchDropdown.appendChild(btn);
    });

    searchDropdown.classList.add('open');
  }

  if (searchInput) {
    searchInput.addEventListener('input', (e) => runSearch(e.target.value));
    searchInput.addEventListener('focus', (e) => {
      if (e.target.value.trim()) runSearch(e.target.value);
    });
  }

  document.addEventListener('click', (e) => {
    if (!e.target.closest('.search-wrap')) closeSearch();
  });

  document.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (searchInput) {
        searchInput.focus();
        searchInput.select();
      }
    } else if (e.key === 'Escape') {
      closeSearch();
      closeDrawer();
    }
  });

  // Interactive Folder Explorer (Module 2)
  const FOLDER_DETAILS = {
    root: {
      title: 'E:\\RIDEFLOW\\ (Project Root)',
      body: 'The top-level workspace folder holding both the frontend (Client/), backend (Server/), documentation (docs/), and Git rules (.gitignore). Always open this root folder in VS Code.',
      tip: 'Contains no package.json at the root; Client and Server have their own separate package.json files.',
    },
    gitignore: {
      title: '.gitignore (Git Secret & Cache Shield)',
      body: 'Lists files Git must NEVER save or upload to GitHub: node_modules/, dist/, .env, .env.*, and log files—while keeping !.env.example tracked as a safe template.',
      tip: 'Protects your MongoDB password and JWT_SECRET from accidental GitHub exposure.',
    },
    docs: {
      title: 'docs/ (Architecture & Learning Portal)',
      body: 'Holds docs/ARCHITECTURE.md (the Phase 3 system & database blueprint) and docs/rideflow-learning-portal/ (this offline textbook).',
      tip: 'Documentation files live separately from Client and Server runtime code.',
    },
    client: {
      title: 'Client/ (React + Vite Frontend)',
      body: 'Everything that runs inside the user’s Chrome browser: React pages, role dashboards, routing guards, plain CSS, and API service helpers.',
      tip: 'Started with "npm run dev" inside E:\\RIDEFLOW\\Client on http://localhost:5173.',
    },
    'client-pkg': {
      title: 'Client/package.json & Client/node_modules/',
      body: 'package.json lists frontend packages (react, react-dom, react-router-dom, vite, eslint) and scripts ("dev", "build", "lint"). node_modules/ stores the downloaded code for those packages.',
      tip: 'Never edit files inside node_modules/ and never commit node_modules/ to Git.',
    },
    'client-env': {
      title: 'Client/.env & Client/.env.example',
      body: 'Stores VITE_API_URL=http://localhost:5000/api so React knows where your Express backend runs. Because Vite exposes VITE_* variables to the browser, NEVER put secrets in Client/.env.',
      tip: '.env.example is the safe template; .env is your local config.',
    },
    'client-html': {
      title: 'Client/index.html',
      body: 'The single HTML entry file for the entire React app. It has <div id="root"></div> and loads /src/main.jsx.',
      tip: 'React dynamically swaps pages inside #root without full page reloads.',
    },
    'client-main': {
      title: 'Client/src/main.jsx',
      body: 'Boots React into #root inside index.html, imports index.css, and wraps <App /> in <BrowserRouter> so URLs like /login and /rider work.',
      tip: 'File extension .jsx allows writing React UI tags inside JavaScript.',
    },
    'client-app': {
      title: 'Client/src/App.jsx',
      body: 'Defines all application routes (/, /login, /register, /rider, /driver/apply, /driver, /admin, /operator) wrapped in <AuthProvider> and role guards.',
      tip: 'Notice it uses <ProtectedRoute> and <RoleRoute> to protect dashboards.',
    },
    'client-css': {
      title: 'Client/src/index.css & Client/src/App.css',
      body: 'Plain CSS stylesheets defining colors, dark/light variables, forms, cards, and status badges without external frameworks like Tailwind.',
      tip: 'Shared variables like --accent and --border live in index.css.',
    },
    server: {
      title: 'Server/ (Node.js + Express Backend)',
      body: 'Your private backend API server running on Node.js. Connects to MongoDB Atlas, verifies JWT & CSRF cookies, calculates ride fares, and enforces role permissions.',
      tip: 'Started with "npm run dev" inside E:\\RIDEFLOW\\Server on http://localhost:5000.',
    },
    'server-pkg': {
      title: 'Server/package.json & Server/node_modules/',
      body: 'Lists backend dependencies (express, mongoose, bcryptjs, jsonwebtoken, cookie-parser, zod, cors, dotenv, nodemon) and defines "dev": "nodemon server.js" and "start": "node server.js".',
      tip: 'Uses CommonJS ("type": "commonjs"), so backend files use require() and module.exports.',
    },
    'server-env': {
      title: 'Server/.env & Server/.env.example',
      body: 'Server/.env holds your private PORT, MONGO_URI, CLIENT_URL, and JWT_SECRET. Server/.env.example is a placeholder-only reference template.',
      tip: 'Never share Server/.env or commit real credentials into .env.example.',
    },
    'server-js': {
      title: 'Server/server.js',
      body: 'Backend entry point: loads dotenv, configures CORS and cookieParser, mounts /api/health, /api/auth, /api/rides, /api/driver, /api/admin, connects MongoDB first, and listens on PORT 5000.',
      tip: 'If MongoDB fails to connect, server.js aborts startup safely instead of running broken.',
    },
    'server-mvc': {
      title: 'Server/config, models, routes, controllers, services, middleware/',
      body: 'Clean separation of duties: routes/ match URLs → middleware/ check auth/CSRF/roles/Zod → controllers/ handle HTTP → services/ run business logic & transactions → models/ talk to MongoDB.',
      tip: 'This layered structure keeps security and database logic organized as RideFlow grows.',
    },
  };

  const treeButtons = Array.from(document.querySelectorAll('#folderTree .tree-btn'));
  const detailTitle = document.getElementById('detailTitle');
  const detailBody = document.getElementById('detailBody');
  const detailTip = document.getElementById('detailTip');

  treeButtons.forEach((btn) => {
    btn.addEventListener('click', () => {
      const key = btn.getAttribute('data-node');
      const info = FOLDER_DETAILS[key];
      if (!info) return;

      treeButtons.forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      if (detailTitle) detailTitle.textContent = info.title;
      if (detailBody) detailBody.textContent = info.body;
      if (detailTip) detailTip.textContent = info.tip;
    });
  });

  // Copy-to-Clipboard with file:// fallback
  function copyText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      return navigator.clipboard.writeText(text).catch(() => legacyCopy(text));
    }
    return legacyCopy(text);
  }

  function legacyCopy(text) {
    return new Promise((resolve, reject) => {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        const ok = document.execCommand('copy');
        document.body.removeChild(ta);
        if (ok) resolve();
        else reject(new Error('Copy failed'));
      } catch (err) {
        document.body.removeChild(ta);
        reject(err);
      }
    });
  }

  document.querySelectorAll('.copy-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const box = btn.closest('.code-block');
      const codeEl = box ? box.querySelector('pre code, pre') : null;
      if (!codeEl) return;

      copyText(codeEl.textContent || '')
        .then(() => {
          btn.textContent = 'Copied!';
          btn.classList.add('copied');
          setTimeout(() => {
            btn.textContent = 'Copy';
            btn.classList.remove('copied');
          }, 1500);
        })
        .catch(() => {
          btn.textContent = 'Select & Ctrl+C';
          setTimeout(() => {
            btn.textContent = 'Copy';
          }, 1500);
        });
    });
  });

  // Troubleshooting Live Search (Module 11)
  const troubleInput = document.getElementById('troubleSearch');
  const troubleCards = Array.from(document.querySelectorAll('#troubleItems .trouble-card'));
  if (troubleInput) {
    troubleInput.addEventListener('input', () => {
      const q = troubleInput.value.trim().toLowerCase();
      troubleCards.forEach((card) => {
        const hay = ((card.getAttribute('data-k') || '') + ' ' + (card.textContent || '')).toLowerCase();
        const show = !q || hay.includes(q);
        card.classList.toggle('hidden', !show);
        if (q && show) card.open = true;
      });
    });
  }

  // Per-Module & Overall Progress Tracking
  const allCheckboxes = Array.from(document.querySelectorAll('input[type="checkbox"][data-task]'));
  const overallPill = document.getElementById('overallProgressPill');
  const sidebarPct = document.getElementById('sidebarProgressPct');
  const sidebarBar = document.getElementById('sidebarProgressBar');

  function refreshProgressUI() {
    const byModule = new Map();
    moduleOrder.forEach((m) => byModule.set(m.id, { total: 0, done: 0 }));

    let totalTasks = 0;
    let totalDone = 0;

    allCheckboxes.forEach((cb) => {
      const modId = cb.getAttribute('data-mod');
      const row = cb.closest('.task-item');
      if (row) row.classList.toggle('done', cb.checked);

      totalTasks += 1;
      if (cb.checked) totalDone += 1;

      if (byModule.has(modId)) {
        const stat = byModule.get(modId);
        stat.total += 1;
        if (cb.checked) stat.done += 1;
      }
    });

    const overallPct = totalTasks > 0 ? Math.round((totalDone / totalTasks) * 100) : 0;
    if (overallPill) overallPill.textContent = `Progress: ${overallPct}%`;
    if (sidebarPct) sidebarPct.textContent = `${overallPct}%`;
    if (sidebarBar) sidebarBar.style.width = `${overallPct}%`;

    byModule.forEach((stat, modId) => {
      const modPct = stat.total > 0 ? Math.round((stat.done / stat.total) * 100) : 0;
      const bar = document.querySelector(`[data-module-bar="${modId}"]`);
      const text = document.querySelector(`[data-module-text="${modId}"]`);
      const badge = document.querySelector(`[data-module-badge="${modId}"]`);
      const dot = document.querySelector(`[data-dot="${modId}"]`);

      if (bar) bar.style.width = `${modPct}%`;
      if (text) text.textContent = `${stat.done} / ${stat.total} completed`;

      let stateClass = 'badge-todo';
      let stateLabel = 'Not Started';
      let dotClass = '';

      if (stat.done > 0 && stat.done === stat.total) {
        stateClass = 'badge-done';
        stateLabel = 'Completed';
        dotClass = 'completed';
      } else if (stat.done > 0) {
        stateClass = 'badge-progress';
        stateLabel = 'In Progress';
        dotClass = 'in-progress';
      }

      if (badge) {
        badge.className = `badge ${stateClass}`;
        badge.textContent = stateLabel;
      }
      if (dot) {
        dot.className = `nav-status-dot ${dotClass}`.trim();
      }
    });
  }

  const saved = readProgress();
  allCheckboxes.forEach((cb) => {
    const taskId = cb.getAttribute('data-task');
    cb.checked = Boolean(saved[taskId]);
    cb.addEventListener('change', () => {
      const next = { ...readProgress(), [taskId]: cb.checked };
      writeProgress(next);
      refreshProgressUI();
    });
  });
  refreshProgressUI();

  if (resetBtn) {
    resetBtn.addEventListener('click', () => {
      const confirmed = window.confirm(
        'Reset all module checklist progress back to 0%? This cannot be undone.'
      );
      if (!confirmed) return;

      allCheckboxes.forEach((cb) => {
        cb.checked = false;
      });
      writeProgress({});
      refreshProgressUI();
    });
  }

  // Start on URL hash or Module 0
  const initialModule = window.location.hash.replace(/^#/, '');
  activateModule(initialModule || 'module-0', false);
})();
