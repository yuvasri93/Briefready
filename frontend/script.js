/* ==========================================================================
   BRIEFREADY — From Chaos to Clarity
   Core Application Logic & Same-Origin API Client · Vanilla JS
   Team Yukthi_Minds · CodeOfDuty Hackathon Round 2
   ========================================================================== */

(function () {
  'use strict';

  const STORAGE_KEYS = {
    auth: 'briefready_auth_v1',
    history: 'briefready_history_v1',
    currentId: 'briefready_current_id_v1',
    theme: 'briefready_theme'
  };

  let firstPostCompleted = false;

  /* ------------------------------------------------------------------------
     Theme Controller (Light / Dark, Persistent + No-Flash Sync)
     ------------------------------------------------------------------------ */
  function readSavedTheme() {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEYS.theme);
      return saved === 'dark' || saved === 'light' ? saved : null;
    } catch (_err) {
      return null;
    }
  }

  function getPreferredTheme() {
    const saved = readSavedTheme();
    if (saved) return saved;
    return window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches
      ? 'dark'
      : 'light';
  }

  function applyTheme(theme, persist) {
    const next = theme === 'dark' ? 'dark' : 'light';
    document.documentElement.setAttribute('data-theme', next);

    if (persist) {
      try {
        window.localStorage.setItem(STORAGE_KEYS.theme, next);
      } catch (_err) {
        // Ignore storage errors gracefully
      }
    }

    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', next === 'dark' ? '#131218' : '#FFFBFC');
    }

    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      const isDark = next === 'dark';
      const label = isDark ? 'Switch to light theme' : 'Switch to dark theme';
      btn.setAttribute('aria-pressed', String(isDark));
      btn.setAttribute('aria-label', label);
      btn.title = label;
    });
  }

  function toggleTheme() {
    const current = document.documentElement.getAttribute('data-theme') || getPreferredTheme();
    const next = current === 'dark' ? 'light' : 'dark';
    applyTheme(next, true);
    return next;
  }

  function initThemeToggle() {
    const initial = document.documentElement.getAttribute('data-theme') || getPreferredTheme();
    applyTheme(initial, false);

    document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
      btn.addEventListener('click', () => toggleTheme());
    });

    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handleSystemChange = (e) => {
        if (!readSavedTheme()) {
          applyTheme(e.matches ? 'dark' : 'light', false);
        }
      };
      if (typeof mq.addEventListener === 'function') {
        mq.addEventListener('change', handleSystemChange);
      } else if (typeof mq.addListener === 'function') {
        mq.addListener(handleSystemChange);
      }
    }
  }

  const EXAMPLE_MESSAGE = 'Build a modern website quickly. Make it simple.';
  const MIN_MESSAGE_LENGTH = 10;
  const MAX_MESSAGE_LENGTH = 6000;

  /* ------------------------------------------------------------------------
     Utility Helpers
     ------------------------------------------------------------------------ */
  function uid(prefix) {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function safeParse(json, fallback) {
    try {
      const parsed = JSON.parse(json);
      return parsed === null || parsed === undefined ? fallback : parsed;
    } catch (_err) {
      return fallback;
    }
  }

  function readStorage(key, fallback) {
    try {
      const raw = window.localStorage.getItem(key);
      return raw ? safeParse(raw, fallback) : fallback;
    } catch (_err) {
      return fallback;
    }
  }

  function writeStorage(key, value) {
    try {
      window.localStorage.setItem(key, JSON.stringify(value));
    } catch (_err) {
      // Ignore storage quota errors gracefully
    }
  }

  function formatDate(iso) {
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return 'Just now';
      return d.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric',
        year: 'numeric'
      });
    } catch (_err) {
      return 'Recent';
    }
  }

  function formatShortDate(iso) {
    try {
      const d = new Date(iso);
      if (Number.isNaN(d.getTime())) return 'Today';
      return d.toLocaleDateString(undefined, {
        month: 'short',
        day: 'numeric'
      });
    } catch (_err) {
      return 'Today';
    }
  }

  function el(tag, attrs, children) {
    const node = document.createElement(tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        if (v === null || v === undefined || v === false) return;
        if (k === 'className') node.className = v;
        else if (k === 'text') node.textContent = v;
        else if (k === 'dataset' && typeof v === 'object') {
          Object.entries(v).forEach(([dk, dv]) => {
            node.dataset[dk] = dv;
          });
        } else if (k.startsWith('on') && typeof v === 'function') {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else {
          node.setAttribute(k, v === true ? '' : String(v));
        }
      });
    }
    if (children) {
      const list = Array.isArray(children) ? children : [children];
      list.forEach((child) => {
        if (!child && child !== 0) return;
        node.appendChild(
          typeof child === 'string' ? document.createTextNode(child) : child
        );
      });
    }
    return node;
  }

  /* ------------------------------------------------------------------------
     Toast Notifications
     ------------------------------------------------------------------------ */
  function getToastContainer() {
    let container = document.getElementById('toast-container');
    if (!container) {
      container = el('div', {
        id: 'toast-container',
        className: 'toast-container',
        role: 'status',
        'aria-live': 'polite',
        'aria-atomic': 'true'
      });
      document.body.appendChild(container);
    }
    return container;
  }

  function showToast(message, variant) {
    const container = getToastContainer();
    const toast = el('div', {
      className: `toast${variant ? ` toast-${variant}` : ''}`,
      text: message
    });
    container.appendChild(toast);

    window.setTimeout(() => {
      toast.classList.add('toast-out');
      window.setTimeout(() => toast.remove(), 220);
    }, 3000);
  }

  /* ------------------------------------------------------------------------
     Clipboard Copy with Legacy Fallback
     ------------------------------------------------------------------------ */
  async function copyText(text, successMessage) {
    const value = String(text || '').trim();
    if (!value) {
      showToast('Nothing to copy yet.', 'error');
      return false;
    }

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
      } else {
        throw new Error('Clipboard API unavailable');
      }
      showToast(successMessage || 'Copied to clipboard.', 'success');
      return true;
    } catch (_err) {
      try {
        const helper = el('textarea', {
          'aria-hidden': 'true',
          style: 'position:fixed;left:-9999px;top:-9999px;'
        });
        helper.value = value;
        document.body.appendChild(helper);
        helper.select();
        document.execCommand('copy');
        helper.remove();
        showToast(successMessage || 'Copied to clipboard.', 'success');
        return true;
      } catch (_fallbackErr) {
        showToast('Could not copy automatically. Please copy manually.', 'error');
        return false;
      }
    }
  }

  /* ------------------------------------------------------------------------
     Friendly Alert Banner Renderer
     ------------------------------------------------------------------------ */
  function renderAlert(container, opts) {
    if (!container) return;
    container.innerHTML = '';
    if (!opts) return;

    const actionsWrap =
      opts.actions && opts.actions.length
        ? el(
            'div',
            { className: 'alert-actions' },
            opts.actions.map((act) =>
              el('button', {
                type: 'button',
                className: `btn btn-sm ${act.className || 'btn-secondary'}`,
                text: act.label,
                onClick: act.onClick
              })
            )
          )
        : null;

    const titleChildren = [];
    if (opts.title) {
      titleChildren.push(document.createTextNode(opts.title));
      if (opts.statusCode) {
        titleChildren.push(
          el('span', { className: 'alert-status-code', text: `HTTP ${opts.statusCode}` })
        );
      }
    }

    const alertNode = el(
      'div',
      {
        className: `alert alert-${opts.type || 'error'}`,
        role: opts.type === 'error' ? 'alert' : 'status'
      },
      [
        opts.spinner
          ? el('div', { className: 'alert-spinner-wrap', 'aria-hidden': 'true' }, [
              el('span', { className: 'spinner spinner-dark' })
            ])
          : null,
        el('div', { className: 'alert-content' }, [
          opts.title ? el('div', { className: 'alert-title' }, titleChildren) : null,
          el('p', { text: opts.message || '' }),
          actionsWrap
        ]),
        opts.dismissible !== false
          ? el('button', {
              type: 'button',
              className: 'btn btn-ghost btn-sm',
              'aria-label': 'Dismiss message',
              text: 'Dismiss',
              onClick: () => {
                container.innerHTML = '';
              }
            })
          : null
      ]
    );

    container.appendChild(alertNode);
  }

  /* Cold-start & elapsed loading banner for POST API calls */
  function startApiLoadingBanner(container, actionTitle) {
    if (!container) return () => {};
    const startedAt = Date.now();
    const isColdLikely = !firstPostCompleted;
    let elapsedNode = null;
    let msgNode = null;

    function buildBanner(showWakeHint) {
      container.innerHTML = '';
      elapsedNode = el('span', { className: 'alert-elapsed', text: '0s' });
      msgNode = el('p', {
        text: showWakeHint
          ? 'First request after idle: Render free-tier wake-up can take up to ~50 seconds. Please keep this tab open.'
          : 'Waiting for the backend response…'
      });

      const node = el(
        'div',
        {
          className: 'alert alert-loading',
          role: 'status',
          'aria-live': 'polite'
        },
        [
          el('div', { className: 'alert-spinner-wrap', 'aria-hidden': 'true' }, [
            el('span', { className: 'spinner spinner-dark' })
          ]),
          el('div', { className: 'alert-content' }, [
            el('div', { className: 'alert-title' }, [
              document.createTextNode(actionTitle),
              elapsedNode
            ]),
            msgNode
          ])
        ]
      );
      container.appendChild(node);
    }

    buildBanner(isColdLikely);

    const intervalId = window.setInterval(() => {
      const secs = Math.floor((Date.now() - startedAt) / 1000);
      if (elapsedNode) elapsedNode.textContent = `${secs}s`;
      if (msgNode && !isColdLikely && secs >= 4) {
        msgNode.textContent =
          'Taking longer than usual — if this Render free-tier service was idle, wake-up can take up to ~50 seconds.';
      }
    }, 1000);

    return function stopLoadingBanner() {
      window.clearInterval(intervalId);
    };
  }

  function formatApiError(err, endpointLabel) {
    const status = err && err.status;
    const rawMsg = (err && err.message) || 'An unexpected error occurred.';

    if (status === 400) {
      return {
        statusCode: 400,
        title: `Invalid request (${endpointLabel})`,
        message: `${rawMsg} Review your input fields and try again.`
      };
    }
    if (status === 404) {
      return {
        statusCode: 404,
        title: `Endpoint not found (${endpointLabel})`,
        message: `${rawMsg} Verify the backend service is deployed on this origin and retry.`
      };
    }
    if (status === 405) {
      return {
        statusCode: 405,
        title: `Method not allowed (${endpointLabel})`,
        message: `${rawMsg} The server rejected this HTTP method; check the deployed backend version or proxy config.`
      };
    }
    if (status >= 500) {
      return {
        statusCode: status,
        title: `Server error (${endpointLabel})`,
        message: `${rawMsg} The Render instance may be restarting or still waking up — wait a few seconds and retry.`
      };
    }
    return {
      statusCode: null,
      title: `Could not reach ${endpointLabel}`,
      message: `${rawMsg} If the Render free-tier server is idle, wake-up can take up to ~50 seconds.`
    };
  }

  /* ------------------------------------------------------------------------
     Same-Origin API Client
     ------------------------------------------------------------------------ */
  async function apiRequest(path, options) {
    const controller = new AbortController();
    const timeoutMs = (options && options.timeoutMs) || 12000;
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const fetchOpts = {
        method: (options && options.method) || 'GET',
        headers: {
          Accept: 'application/json',
          ...(options && options.body ? { 'Content-Type': 'application/json' } : {})
        },
        signal: controller.signal
      };
      if (options && options.body) {
        fetchOpts.body = JSON.stringify(options.body);
      }

      const response = await window.fetch(path, fetchOpts);
      const rawText = await response.text();
      let data = null;
      if (rawText) {
        data = safeParse(rawText, null);
      }

      if (!response.ok) {
        const serverMsg =
          (data && (data.message || data.detail || data.error)) ||
          `Server responded with HTTP ${response.status}.`;
        const err = new Error(serverMsg);
        err.status = response.status;
        err.errorLabel = data && data.error ? String(data.error) : '';
        err.data = data;
        throw err;
      }

      if (fetchOpts.method === 'POST') {
        firstPostCompleted = true;
      }

      return data !== null ? data : { raw: rawText };
    } catch (err) {
      if (err.name === 'AbortError') {
        const timeoutErr = new Error(
          'The request timed out after waiting for the backend server (Render free-tier wake-up can take up to ~50s).'
        );
        timeoutErr.isNetwork = true;
        throw timeoutErr;
      }
      if (err instanceof TypeError) {
        const netErr = new Error(
          'Unable to reach the server API. Make sure the backend is running on this origin.'
        );
        netErr.isNetwork = true;
        throw netErr;
      }
      throw err;
    } finally {
      window.clearTimeout(timer);
    }
  }

  const API = {
    health: () => apiRequest('/api/health', { method: 'GET', timeoutMs: 8000 }),
    analyze: (message, title) =>
      apiRequest('/api/analyze', {
        method: 'POST',
        timeoutMs: 60000,
        body: { message, text: message, title: title || '' }
      }),
    generateQuestions: (analysis) =>
      apiRequest('/api/generate-questions', {
        method: 'POST',
        timeoutMs: 60000,
        body: {
          message: analysis.originalMessage,
          title: analysis.title,
          requirements: analysis.items,
          confirmed: analysis.items.filter((i) => i.category === 'confirmed'),
          unclear: analysis.items.filter((i) => i.category === 'unclear'),
          missing: analysis.items.filter((i) => i.category === 'missing')
        }
      }),
    saveBrief: (analysis) =>
      apiRequest('/api/save-brief', {
        method: 'POST',
        timeoutMs: 60000,
        body: {
          id: analysis.id,
          title: analysis.title,
          originalMessage: analysis.originalMessage,
          summary: analysis.summary,
          status: analysis.status,
          deliverables: analysis.deliverables,
          requirements: analysis.items,
          confirmed: analysis.items.filter((i) => i.category === 'confirmed'),
          unclear: analysis.items.filter((i) => i.category === 'unclear'),
          missing: analysis.items.filter((i) => i.category === 'missing'),
          checklist: analysis.checklist,
          questions: analysis.questions
        }
      })
  };

  /* ------------------------------------------------------------------------
     Seeded Demo History & Local Preview Builder
     ------------------------------------------------------------------------ */
  function buildSampleRecords() {
    return [
      {
        id: 'br_sample_website',
        title: 'Modern Company Website Refresh',
        summary:
          'Client requested a clean, fast-turnaround website, but visual style, launch timeline, scope, and budget still require confirmation.',
        originalMessage: EXAMPLE_MESSAGE,
        status: 'pending',
        isOfflineDemo: true,
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 5).toISOString(),
        updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(),
        deliverables: [
          'Responsive marketing website layout',
          'Simplified navigation & content hierarchy',
          'Approved visual direction & component kit',
          'Mobile-ready deployment checklist'
        ],
        items: [
          {
            id: 'it_s1',
            category: 'confirmed',
            title: 'Deliverable is a website',
            note: 'The core artifact to design and build is clearly identified as a website.',
            quote: 'Build a modern website'
          },
          {
            id: 'it_s2',
            category: 'unclear',
            title: 'Subjective visual style ("modern")',
            note: '"Modern" can mean editorial minimalism, bold SaaS, or interactive storytelling. Request 2–3 reference sites.',
            quote: 'modern website'
          },
          {
            id: 'it_s3',
            category: 'unclear',
            title: 'Undefined timeline ("quickly")',
            note: '"Quickly" has no target launch date, milestone review window, or handoff constraint.',
            quote: 'quickly'
          },
          {
            id: 'it_s4',
            category: 'unclear',
            title: 'Ambiguous UX scope ("simple")',
            note: 'Clarify whether "simple" refers to fewer pages, minimal copy, low maintenance, or stripped-down features.',
            quote: 'Make it simple.'
          },
          {
            id: 'it_s5',
            category: 'missing',
            title: 'Page count & core features',
            note: 'No mention of required pages (Home, About, Contact, Blog, Pricing) or integrations like forms/CMS.',
            quote: ''
          },
          {
            id: 'it_s6',
            category: 'missing',
            title: 'Target audience & primary goal',
            note: 'Unclear who visits the site and what action counts as success (leads, sign-ups, info).',
            quote: ''
          },
          {
            id: 'it_s7',
            category: 'missing',
            title: 'Budget range & ownership',
            note: 'No budget band or decision-maker sign-off process is stated.',
            quote: ''
          }
        ],
        checklist: [
          { id: 'ck_s1', text: 'Confirm target launch date and milestone check-ins', done: false },
          { id: 'ck_s2', text: 'Collect 2–3 reference websites for "modern" aesthetic', done: true },
          { id: 'ck_s3', text: 'Finalize sitemap and required page list', done: false },
          { id: 'ck_s4', text: 'Confirm copywriting and brand asset ownership', done: false },
          { id: 'ck_s5', text: 'Approve budget range and post-launch support scope', done: false }
        ],
        questions: [
          {
            id: 'q_s1',
            priority: 'high',
            category: 'unclear',
            text: 'What exact launch date do you have in mind when you say "quickly"?',
            reason: 'Turns a vague urgency cue into a realistic sprint plan.'
          },
          {
            id: 'q_s2',
            priority: 'high',
            category: 'missing',
            text: 'Which pages and features are essential for version 1 (e.g. Home, Services, Contact form, CMS)?',
            reason: 'Prevents mid-project scope creep.'
          },
          {
            id: 'q_s3',
            priority: 'high',
            category: 'missing',
            text: 'Who is your primary audience and what single action should visitors take on the site?',
            reason: 'Guides layout hierarchy and conversion flow.'
          },
          {
            id: 'q_s4',
            priority: 'medium',
            category: 'unclear',
            text: 'Could you share 2–3 websites that feel "modern and simple" to your team?',
            reason: 'Aligns visual expectations before wireframing begins.'
          },
          {
            id: 'q_s5',
            priority: 'low',
            category: 'missing',
            text: 'Do you already have final brand guidelines, logo files, and page copy ready?',
            reason: 'Identifies asset dependencies early.'
          }
        ]
      },
      {
        id: 'br_sample_booking',
        title: 'Studio Class Booking Flow',
        summary:
          'Clear booking channel and mobile priority; payment gateway, cancellation policy, and reminder notifications need sign-off.',
        originalMessage:
          'We need a mobile-friendly booking page for our yoga studio where members can reserve morning and evening classes. Make checkout painless and keep it on-brand.',
        status: 'completed',
        isOfflineDemo: true,
        createdAt: new Date(Date.now() - 1000 * 60 * 60 * 28).toISOString(),
        updatedAt: new Date(Date.now() - 1000 * 60 * 60 * 22).toISOString(),
        deliverables: [
          'Mobile-first class schedule UI',
          'One-screen reservation confirmation flow',
          'Brand-aligned component styling'
        ],
        items: [
          {
            id: 'it_b1',
            category: 'confirmed',
            title: 'Mobile-friendly booking page',
            note: 'Primary experience must work seamlessly on phones.',
            quote: 'mobile-friendly booking page'
          },
          {
            id: 'it_b2',
            category: 'confirmed',
            title: 'Morning & evening class slots',
            note: 'Schedule must support distinct time-of-day sessions.',
            quote: 'morning and evening classes'
          },
          {
            id: 'it_b3',
            category: 'unclear',
            title: 'Undefined checkout UX ("painless")',
            note: 'Confirm whether guests can book without an account and which payment methods are required.',
            quote: 'Make checkout painless'
          },
          {
            id: 'it_b4',
            category: 'missing',
            title: 'Cancellation & waitlist rules',
            note: 'No mention of refund cutoffs or automatic waitlist promotion.',
            quote: ''
          }
        ],
        checklist: [
          { id: 'ck_b1', text: 'Confirm payment provider credentials', done: true },
          { id: 'ck_b2', text: 'Approve cancellation cutoff window', done: true },
          { id: 'ck_b3', text: 'Review class schedule CSV import format', done: true }
        ],
        questions: [
          {
            id: 'q_b1',
            priority: 'high',
            category: 'missing',
            text: 'What is your cancellation and refund cutoff window for reserved classes?',
            reason: 'Directly affects checkout copy and backend logic.'
          },
          {
            id: 'q_b2',
            priority: 'medium',
            category: 'unclear',
            text: 'Which payment methods should be supported at launch (UPI, cards, class packs)?',
            reason: 'Defines checkout integration effort.'
          }
        ]
      }
    ];
  }

  /* Local preview parser — ONLY invoked when user explicitly clicks Offline Preview after an API error */
  function buildOfflinePreviewAnalysis(message, customTitle) {
    const clean = message.trim();
    const items = [];
    const lower = clean.toLowerCase();

    const confirmedPatterns = [
      { re: /\b(build|create|design|develop|make)\s+(a|an|the)?\s*([^.,;\n]{3,38})/i, label: 'Core deliverable specified' },
      { re: /\b(mobile[- ]friendly|responsive|ios|android|web app|dashboard|landing page|website|store|portal)\b/i, label: 'Platform / format requested' },
      { re: /\b(email|login|checkout|booking|search|analytics|contact form|report|pdf)\b/i, label: 'Concrete capability mentioned' }
    ];

    confirmedPatterns.forEach((p) => {
      const m = clean.match(p.re);
      if (m) {
        const quote = m[0].trim();
        if (!items.some((it) => it.quote.toLowerCase() === quote.toLowerCase())) {
          items.push({
            id: uid('it'),
            category: 'confirmed',
            title: p.label,
            note: 'Directly referenced in the client message and ready to anchor initial scope.',
            quote
          });
        }
      }
    });

    const vagueWords = [
      { re: /\bmodern\b/i, title: 'Subjective style ("modern")', note: 'Define visual mood with 2–3 reference sites or brand guidelines.' },
      { re: /\bquickly|asap|soon|fast|urgent\b/i, title: 'Undefined timeline cue', note: 'Replace relative urgency with a concrete target launch date.' },
      { re: /\bsimple|clean|minimal|easy|painless\b/i, title: 'Ambiguous UX / simplicity target', note: 'Clarify which pages, steps, or features are intentionally excluded.' },
      { re: /\baffordable|cheap|reasonable\b/i, title: 'Unbounded budget expectation', note: 'Agree on a numeric budget band before kickoff.' },
      { re: /\blike\s+\w+|similar to\s+\w+/i, title: 'Open-ended comparison reference', note: 'Pin down which specific attributes to match or avoid.' }
    ];

    vagueWords.forEach((v) => {
      const m = clean.match(v.re);
      if (m) {
        items.push({
          id: uid('it'),
          category: 'unclear',
          title: v.title,
          note: v.note,
          quote: m[0].trim()
        });
      }
    });

    if (!/\b\d+\s*(day|week|month|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)|\bby\s+\w+/i.test(lower)) {
      items.push({
        id: uid('it'),
        category: 'missing',
        title: 'Target deadline & milestones',
        note: 'No concrete delivery date or review checkpoint is provided.',
        quote: ''
      });
    }
    if (!/\bbudget|\$|₹|rs\.?|inr|usd|price|cost/i.test(lower)) {
      items.push({
        id: uid('it'),
        category: 'missing',
        title: 'Budget range & approval owner',
        note: 'Include expected budget range and who signs off on deliverables.',
        quote: ''
      });
    }
    if (!/\baudience|users?|customers?|members?|students?|clients?/i.test(lower)) {
      items.push({
        id: uid('it'),
        category: 'missing',
        title: 'Target audience & success metric',
        note: 'Clarify who will use this and how success will be measured.',
        quote: ''
      });
    }
    if (!/\bpages?|screens?|sections?|home|about|contact|pricing|cms|blog/i.test(lower)) {
      items.push({
        id: uid('it'),
        category: 'missing',
        title: 'Deliverable scope & page list',
        note: 'List the exact screens, sections, or features expected in v1.',
        quote: ''
      });
    }

    if (items.filter((i) => i.category === 'confirmed').length === 0) {
      items.unshift({
        id: uid('it'),
        category: 'confirmed',
        title: 'Initial project request received',
        note: 'Client has initiated a request; core requirements still need structured scoping.',
        quote: clean.split(/[.!?\n]/)[0].trim().slice(0, 60)
      });
    }

    const title =
      (customTitle && customTitle.trim()) ||
      (lower.includes('website') ? 'Modern Website Project Brief' : 'Client Requirements Brief');

    const unclearItems = items.filter((i) => i.category === 'unclear');
    const missingItems = items.filter((i) => i.category === 'missing');

    const questions = [
      ...missingItems.slice(0, 3).map((m) => ({
        id: uid('q'),
        priority: 'high',
        category: 'missing',
        text: `Can you share specifics on "${m.title.toLowerCase()}" before we lock scope?`,
        reason: m.note
      })),
      ...unclearItems.slice(0, 2).map((u) => ({
        id: uid('q'),
        priority: 'medium',
        category: 'unclear',
        text: `When you wrote "${u.quote}", what exact outcome or benchmark did you have in mind?`,
        reason: u.note
      }))
    ];

    return {
      id: uid('br'),
      title,
      summary: `Offline preview parsed ${items.length} signals (${items.filter((i) => i.category === 'confirmed').length} confirmed, ${unclearItems.length} unclear, ${missingItems.length} missing). Connect the backend API for full analysis.`,
      originalMessage: clean,
      status: missingItems.length + unclearItems.length > 0 ? 'pending' : 'completed',
      isOfflineDemo: true,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      deliverables: [
        'Confirmed scope & requirements document',
        'Visual & structural direction approval',
        'Responsive prototype & launch checklist'
      ],
      items,
      checklist: [
        { id: uid('ck'), text: 'Resolve high-priority missing requirements with client', done: false },
        { id: uid('ck'), text: 'Clarify subjective adjectives using visual references', done: false },
        { id: uid('ck'), text: 'Lock delivery timeline and milestone sign-off dates', done: false }
      ],
      questions
    };
  }

  /* Normalize flexible backend JSON responses into our canonical model */
  function normalizeCategory(raw) {
    const val = String(raw || '').toLowerCase();
    if (val.includes('confirm') || val.includes('clear') || val.includes('defined')) return 'confirmed';
    if (val.includes('miss') || val.includes('gap') || val.includes('absent')) return 'missing';
    return 'unclear';
  }

  function normalizeItem(raw, forcedCategory) {
    if (typeof raw === 'string') {
      return {
        id: uid('it'),
        category: forcedCategory || 'unclear',
        title: raw,
        note: '',
        quote: ''
      };
    }
    return {
      id: raw.id || uid('it'),
      category: forcedCategory || normalizeCategory(raw.category || raw.status || raw.type),
      title: raw.title || raw.requirement || raw.label || raw.summary || 'Requirement item',
      note: raw.note || raw.explanation || raw.description || raw.reason || raw.clarification || '',
      quote: raw.quote || raw.exact_quote || raw.source_phrase || raw.sourceQuote || raw.phrase || ''
    };
  }

  function normalizeQuestion(raw, idx) {
    if (typeof raw === 'string') {
      return {
        id: uid('q'),
        priority: idx < 2 ? 'high' : idx < 4 ? 'medium' : 'low',
        category: 'unclear',
        text: raw,
        reason: ''
      };
    }
    const prio = String(raw.priority || (idx < 2 ? 'high' : idx < 4 ? 'medium' : 'low')).toLowerCase();
    return {
      id: raw.id || uid('q'),
      priority: ['high', 'medium', 'low'].includes(prio) ? prio : 'medium',
      category: normalizeCategory(raw.category || 'unclear'),
      text: raw.text || raw.question || raw.prompt || '',
      reason: raw.reason || raw.why || raw.note || ''
    };
  }

  function normalizeAnalysisResponse(apiData, originalMessage, customTitle) {
    const data = apiData && apiData.data ? apiData.data : apiData || {};
    let items = [];

    if (Array.isArray(data.requirements)) {
      items = data.requirements.map((r) => normalizeItem(r));
    } else if (Array.isArray(data.items)) {
      items = data.items.map((r) => normalizeItem(r));
    } else {
      if (Array.isArray(data.confirmed)) {
        items.push(...data.confirmed.map((r) => normalizeItem(r, 'confirmed')));
      }
      if (Array.isArray(data.unclear)) {
        items.push(...data.unclear.map((r) => normalizeItem(r, 'unclear')));
      }
      if (Array.isArray(data.missing)) {
        items.push(...data.missing.map((r) => normalizeItem(r, 'missing')));
      }
    }

    const questions = Array.isArray(data.questions)
      ? data.questions.map(normalizeQuestion).filter((q) => q.text)
      : Array.isArray(data.client_questions)
      ? data.client_questions.map(normalizeQuestion).filter((q) => q.text)
      : [];

    const deliverables = Array.isArray(data.deliverables) && data.deliverables.length
      ? data.deliverables.map((d) => (typeof d === 'string' ? d : d.title || String(d)))
      : ['Structured project scope', 'Approved requirements checklist', 'Client sign-off brief'];

    const checklist = Array.isArray(data.checklist) && data.checklist.length
      ? data.checklist.map((c) =>
          typeof c === 'string'
            ? { id: uid('ck'), text: c, done: false }
            : { id: c.id || uid('ck'), text: c.text || c.label || c.title || '', done: Boolean(c.done || c.completed) }
        )
      : [
          { id: uid('ck'), text: 'Share clarifying questions with the client', done: false },
          { id: uid('ck'), text: 'Confirm final deliverables and launch date', done: false },
          { id: uid('ck'), text: 'Approve budget and sign-off contact', done: false }
        ];

    const unclearOrMissing = items.filter((i) => i.category !== 'confirmed').length;

    return {
      id: data.id || uid('br'),
      title:
        (customTitle && customTitle.trim()) ||
        data.title ||
        data.project_title ||
        'Analyzed Client Brief',
      summary:
        data.summary ||
        `Extracted ${items.length} requirement signals from the client message.`,
      originalMessage,
      status: data.status || (unclearOrMissing > 0 ? 'pending' : 'completed'),
      isOfflineDemo: false,
      createdAt: data.createdAt || new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      deliverables,
      items,
      checklist,
      questions
    };
  }

  /* ------------------------------------------------------------------------
     State Store (History + Current Analysis + Auth)
     ------------------------------------------------------------------------ */
  function getAuth() {
    return readStorage(STORAGE_KEYS.auth, null);
  }

  function setAuth(authObj) {
    writeStorage(STORAGE_KEYS.auth, authObj);
  }

  function clearAuth() {
    try {
      window.localStorage.removeItem(STORAGE_KEYS.auth);
    } catch (_err) {
      // ignore
    }
  }

  function getHistory() {
    let list = readStorage(STORAGE_KEYS.history, null);
    if (!Array.isArray(list)) {
      list = buildSampleRecords();
      writeStorage(STORAGE_KEYS.history, list);
    }
    return list;
  }

  function saveHistory(list) {
    writeStorage(STORAGE_KEYS.history, list);
  }

  function upsertAnalysis(record) {
    const list = getHistory();
    record.updatedAt = new Date().toISOString();
    const idx = list.findIndex((item) => item.id === record.id);
    if (idx >= 0) {
      list[idx] = record;
    } else {
      list.unshift(record);
    }
    saveHistory(list);
    writeStorage(STORAGE_KEYS.currentId, record.id);
    return record;
  }

  function deleteAnalysis(id) {
    const list = getHistory().filter((item) => item.id !== id);
    saveHistory(list);
    if (readStorage(STORAGE_KEYS.currentId, null) === id) {
      writeStorage(STORAGE_KEYS.currentId, list[0] ? list[0].id : null);
    }
    return list;
  }

  function getCurrentAnalysis() {
    const list = getHistory();
    const params = new URLSearchParams(window.location.search);
    const paramId = params.get('id');
    const targetId = paramId || readStorage(STORAGE_KEYS.currentId, null);

    let found = targetId ? list.find((item) => item.id === targetId) : null;
    if (!found && list.length > 0) {
      found = list[0];
    }
    if (found) {
      writeStorage(STORAGE_KEYS.currentId, found.id);
    }
    return found || null;
  }

  function countCategories(record) {
    const items = (record && record.items) || [];
    return {
      confirmed: items.filter((i) => i.category === 'confirmed').length,
      unclear: items.filter((i) => i.category === 'unclear').length,
      missing: items.filter((i) => i.category === 'missing').length,
      total: items.length
    };
  }

  /* ------------------------------------------------------------------------
     Shared Navigation, Mobile Drawer, Auth Links & API Health Check
     ------------------------------------------------------------------------ */
  function initSharedChrome() {
    initThemeToggle();

    // Mobile menu toggle
    const toggleBtn = document.querySelector('[data-nav-toggle]');
    const mobileMenu = document.querySelector('[data-mobile-menu]');
    if (toggleBtn && mobileMenu) {
      toggleBtn.addEventListener('click', () => {
        const isOpen = mobileMenu.classList.toggle('open');
        toggleBtn.setAttribute('aria-expanded', String(isOpen));
      });
      mobileMenu.addEventListener('click', (e) => {
        if (e.target.closest('a')) {
          mobileMenu.classList.remove('open');
          toggleBtn.setAttribute('aria-expanded', 'false');
        }
      });
    }

    // Hydrate auth indicator & logout buttons
    const auth = getAuth();
    document.querySelectorAll('[data-auth-name]').forEach((node) => {
      node.textContent = auth && auth.loggedIn ? auth.name || auth.email : 'Demo Guest';
    });

    document.querySelectorAll('[data-auth-when="in"]').forEach((node) => {
      node.style.display = auth && auth.loggedIn ? '' : 'none';
    });

    document.querySelectorAll('[data-auth-when="out"]').forEach((node) => {
      node.style.display = auth && auth.loggedIn ? 'none' : '';
    });

    document.querySelectorAll('[data-logout-btn]').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        e.preventDefault();
        clearAuth();
        showToast('Signed out of Demo session.', 'success');
        if (document.body.dataset.page === 'login') {
          window.location.reload();
        } else {
          window.setTimeout(() => {
            window.location.href = 'login.html';
          }, 350);
        }
      });
    });

    // API health badge
    const healthNodes = document.querySelectorAll('[data-api-health]');
    if (healthNodes.length) {
      API.health()
        .then(() => {
          healthNodes.forEach((node) => {
            node.classList.remove('is-offline');
            node.classList.add('is-online');
            const label = node.querySelector('[data-health-label]');
            if (label) label.textContent = 'API Online';
            node.title = 'Connected to same-origin /api/health';
          });
        })
        .catch(() => {
          healthNodes.forEach((node) => {
            node.classList.remove('is-online');
            node.classList.add('is-offline');
            const label = node.querySelector('[data-health-label]');
            if (label) label.textContent = 'API Offline';
            node.title = 'Could not reach /api/health. Offline preview remains available.';
          });
        });
    }
  }

  /* ------------------------------------------------------------------------
     Page Initializer: Login (`login.html`)
     ------------------------------------------------------------------------ */
  function initLoginPage() {
    const form = document.getElementById('auth-form');
    if (!form) return;

    const tabs = document.querySelectorAll('[data-auth-mode]');
    const nameGroup = document.getElementById('name-field-group');
    const confirmGroup = document.getElementById('confirm-field-group');
    const nameInput = document.getElementById('auth-name');
    const emailInput = document.getElementById('auth-email');
    const passwordInput = document.getElementById('auth-password');
    const confirmInput = document.getElementById('auth-confirm');
    const submitBtn = document.getElementById('auth-submit-btn');
    const alertBox = document.getElementById('auth-alert');
    const fillDemoBtn = document.getElementById('fill-demo-btn');
    const signedInBanner = document.getElementById('signed-in-banner');

    let mode = 'signin';

    const existing = getAuth();
    if (existing && existing.loggedIn && signedInBanner) {
      signedInBanner.hidden = false;
      const emailOut = document.getElementById('current-session-email');
      if (emailOut) emailOut.textContent = existing.email;
    }

    function setMode(nextMode) {
      mode = nextMode;
      tabs.forEach((tab) => {
        const active = tab.dataset.authMode === nextMode;
        tab.classList.toggle('active', active);
        tab.setAttribute('aria-selected', String(active));
      });
      const isSignup = nextMode === 'signup';
      if (nameGroup) nameGroup.hidden = !isSignup;
      if (confirmGroup) confirmGroup.hidden = !isSignup;
      if (submitBtn) {
        submitBtn.textContent = isSignup ? 'Create Demo Account' : 'Sign In (Demo)';
      }
      clearErrors();
      renderAlert(alertBox, null);
    }

    function clearErrors() {
      ['err-name', 'err-email', 'err-password', 'err-confirm'].forEach((id) => {
        const node = document.getElementById(id);
        if (node) node.textContent = '';
      });
      [nameInput, emailInput, passwordInput, confirmInput].forEach((inp) => {
        if (inp) inp.classList.remove('is-invalid');
      });
    }

    tabs.forEach((tab) => {
      tab.addEventListener('click', () => setMode(tab.dataset.authMode));
    });

    // Show / Hide password toggles
    document.querySelectorAll('[data-toggle-password]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.dataset.togglePassword;
        const target = document.getElementById(targetId);
        if (!target) return;
        const show = target.type === 'password';
        target.type = show ? 'text' : 'password';
        btn.textContent = show ? 'Hide' : 'Show';
        btn.setAttribute('aria-pressed', String(show));
        btn.setAttribute('aria-label', show ? 'Hide password' : 'Show password');
      });
    });

    // One-click demo credential autofill
    if (fillDemoBtn) {
      fillDemoBtn.addEventListener('click', () => {
        setMode('signin');
        emailInput.value = 'demo@briefready.app';
        passwordInput.value = 'briefready2026';
        clearErrors();
        showToast('Demo credentials filled.', 'success');
      });
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      clearErrors();
      renderAlert(alertBox, null);

      const email = emailInput.value.trim();
      const password = passwordInput.value;
      const name = nameInput ? nameInput.value.trim() : '';
      const confirm = confirmInput ? confirmInput.value : '';
      let valid = true;

      if (mode === 'signup' && name.length < 2) {
        document.getElementById('err-name').textContent = 'Please enter your name (at least 2 characters).';
        nameInput.classList.add('is-invalid');
        valid = false;
      }

      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        document.getElementById('err-email').textContent = 'Please enter a valid email address.';
        emailInput.classList.add('is-invalid');
        valid = false;
      }

      if (!password || password.length < 6) {
        document.getElementById('err-password').textContent = 'Password must be at least 6 characters.';
        passwordInput.classList.add('is-invalid');
        valid = false;
      }

      if (mode === 'signup' && confirm !== password) {
        document.getElementById('err-confirm').textContent = 'Passwords do not match. Please re-enter.';
        confirmInput.classList.add('is-invalid');
        valid = false;
      }

      if (!valid) {
        renderAlert(alertBox, {
          type: 'error',
          title: 'Please check your details',
          message: 'Fix the highlighted fields above to continue into the demo workspace.',
          dismissible: false
        });
        return;
      }

      const displayName =
        mode === 'signup'
          ? name
          : email.split('@')[0].replace(/[._-]+/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

      setAuth({
        loggedIn: true,
        name: displayName,
        email,
        isDemo: true,
        signedInAt: new Date().toISOString()
      });

      showToast(
        mode === 'signup' ? 'Demo account created! Opening dashboard…' : 'Signed in! Opening dashboard…',
        'success'
      );
      window.setTimeout(() => {
        window.location.href = 'dashboard.html';
      }, 450);
    });

    setMode('signin');
  }

  /* ------------------------------------------------------------------------
     Page Initializer: Dashboard (`dashboard.html`)
     ------------------------------------------------------------------------ */
  function initDashboardPage() {
    const listContainer = document.getElementById('recent-analyses-list');
    if (!listContainer) return;

    const welcomeEl = document.getElementById('dashboard-welcome');
    const auth = getAuth();
    if (welcomeEl && auth && auth.loggedIn) {
      welcomeEl.textContent = `Welcome back, ${auth.name || 'Reviewer'}`;
    }

    const totalEl = document.getElementById('kpi-total');
    const completedEl = document.getElementById('kpi-completed');
    const pendingEl = document.getElementById('kpi-pending');
    const filterButtons = document.querySelectorAll('[data-dash-filter]');
    let currentFilter = 'all';

    function render() {
      const history = getHistory();
      const completedCount = history.filter((r) => r.status === 'completed').length;
      const pendingCount = history.filter((r) => r.status !== 'completed').length;

      if (totalEl) totalEl.textContent = String(history.length);
      if (completedEl) completedEl.textContent = String(completedCount);
      if (pendingEl) pendingEl.textContent = String(pendingCount);

      const filtered = history.filter((r) => {
        if (currentFilter === 'completed') return r.status === 'completed';
        if (currentFilter === 'pending') return r.status !== 'completed';
        return true;
      });

      listContainer.innerHTML = '';

      if (filtered.length === 0) {
        listContainer.appendChild(
          el('div', { className: 'empty-state' }, [
            el('h3', {
              text:
                history.length === 0
                  ? 'No reviews yet'
                  : 'No reviews match this filter'
            }),
            el('p', {
              text:
                history.length === 0
                  ? 'Paste your first client message to turn ambiguous chat threads into a structured brief.'
                  : 'Switch filters above or start a brand-new analysis.'
            }),
            el('a', {
              href: 'analyzer.html',
              className: 'btn btn-primary',
              text: 'New Analysis'
            })
          ])
        );
        return;
      }

      filtered.forEach((record) => {
        const counts = countCategories(record);
        const statusBadge =
          record.status === 'completed'
            ? el('span', { className: 'badge badge-confirmed', text: 'Completed' })
            : el('span', { className: 'badge badge-unclear', text: 'Pending Clarifications' });

        const row = el('article', { className: 'analysis-row' }, [
          el('div', {}, [
            el('div', { className: 'analysis-row-top' }, [
              el('h3', { className: 'analysis-row-title', text: record.title }),
              statusBadge,
              record.isOfflineDemo
                ? el('span', { className: 'badge badge-demo badge-no-dot', text: 'Sample / Offline' })
                : null
            ]),
            el('p', { className: 'analysis-row-excerpt', text: record.originalMessage }),
            el('div', { className: 'analysis-row-meta' }, [
              el('span', { text: `Updated ${formatShortDate(record.updatedAt || record.createdAt)}` }),
              el('span', { className: 'analysis-mini-counts' }, [
                el('span', { className: 'mini-c', text: `${counts.confirmed} Confirmed` }),
                el('span', { text: '·' }),
                el('span', { className: 'mini-u', text: `${counts.unclear} Unclear` }),
                el('span', { text: '·' }),
                el('span', { className: 'mini-m', text: `${counts.missing} Missing` })
              ])
            ])
          ]),
          el('div', { className: 'analysis-row-actions' }, [
            el('a', {
              href: `results.html?id=${encodeURIComponent(record.id)}`,
              className: 'btn btn-secondary btn-sm',
              text: 'Open Results'
            }),
            el('a', {
              href: `brief.html?id=${encodeURIComponent(record.id)}`,
              className: 'btn btn-soft btn-sm',
              text: 'Final Brief'
            }),
            el('button', {
              type: 'button',
              className: 'btn btn-danger-ghost btn-sm',
              'aria-label': `Delete ${record.title}`,
              text: 'Delete',
              onClick: () => {
                deleteAnalysis(record.id);
                render();
                showToast('Analysis removed from workspace.');
              }
            })
          ])
        ]);

        listContainer.appendChild(row);
      });
    }

    filterButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        currentFilter = btn.dataset.dashFilter;
        filterButtons.forEach((b) => b.classList.toggle('active', b === btn));
        render();
      });
    });

    render();
  }

  /* ------------------------------------------------------------------------
     Page Initializer: Analyzer (`analyzer.html`)
     ------------------------------------------------------------------------ */
  function initAnalyzerPage() {
    const textarea = document.getElementById('client-message');
    if (!textarea) return;

    const titleInput = document.getElementById('project-title');
    const charCounter = document.getElementById('char-counter');
    const wordCounter = document.getElementById('word-counter');
    const fieldError = document.getElementById('message-error');
    const alertBox = document.getElementById('analyzer-alert');
    const loadExampleBtn = document.getElementById('load-example-btn');
    const clearBtn = document.getElementById('clear-btn');
    const form = document.getElementById('analyzer-form');
    const analyzeBtn = document.getElementById('analyze-btn');

    function updateCounters() {
      const val = textarea.value;
      const len = val.length;
      const words = val.trim() ? val.trim().split(/\s+/).length : 0;

      if (charCounter) {
        charCounter.textContent = `${len.toLocaleString()} / ${MAX_MESSAGE_LENGTH.toLocaleString()} chars`;
        charCounter.classList.toggle('is-warn', len > MAX_MESSAGE_LENGTH * 0.85 && len <= MAX_MESSAGE_LENGTH);
        charCounter.classList.toggle('is-over', len > MAX_MESSAGE_LENGTH);
      }
      if (wordCounter) {
        wordCounter.textContent = `${words} ${words === 1 ? 'word' : 'words'}`;
      }
      if (len >= MIN_MESSAGE_LENGTH && len <= MAX_MESSAGE_LENGTH) {
        textarea.classList.remove('is-invalid');
        textarea.removeAttribute('aria-invalid');
        if (fieldError) fieldError.textContent = '';
      }
    }

    function setLoading(isLoading) {
      analyzeBtn.disabled = isLoading;
      if (isLoading) {
        analyzeBtn.innerHTML = '';
        analyzeBtn.appendChild(el('span', { className: 'spinner', 'aria-hidden': 'true' }));
        analyzeBtn.appendChild(document.createTextNode('Analyzing…'));
      } else {
        analyzeBtn.textContent = 'Analyze Message';
      }
    }

    async function runAnalysis() {
      const message = textarea.value.trim();
      const customTitle = titleInput ? titleInput.value.trim() : '';

      renderAlert(alertBox, null);
      textarea.classList.remove('is-invalid');
      textarea.removeAttribute('aria-invalid');
      if (fieldError) fieldError.textContent = '';

      if (!message) {
        textarea.classList.add('is-invalid');
        textarea.setAttribute('aria-invalid', 'true');
        if (fieldError) fieldError.textContent = 'Please paste or type a client message before analyzing.';
        textarea.focus();
        return;
      }

      if (message.length < MIN_MESSAGE_LENGTH) {
        const needed = MIN_MESSAGE_LENGTH - message.length;
        textarea.classList.add('is-invalid');
        textarea.setAttribute('aria-invalid', 'true');
        if (fieldError) {
          fieldError.textContent = `Add ${needed} more ${needed === 1 ? 'character' : 'characters'} (minimum ${MIN_MESSAGE_LENGTH}) so BRIEFREADY can detect requirements.`;
        }
        textarea.focus();
        return;
      }

      if (message.length > MAX_MESSAGE_LENGTH) {
        const over = message.length - MAX_MESSAGE_LENGTH;
        textarea.classList.add('is-invalid');
        textarea.setAttribute('aria-invalid', 'true');
        if (fieldError) {
          fieldError.textContent = `Remove ${over.toLocaleString()} ${over === 1 ? 'character' : 'characters'} to stay within the ${MAX_MESSAGE_LENGTH.toLocaleString()} character limit.`;
        }
        textarea.focus();
        return;
      }

      setLoading(true);
      const stopBanner = startApiLoadingBanner(alertBox, 'Analyzing client message…');
      try {
        const apiResult = await API.analyze(message, customTitle);
        stopBanner();
        const normalized = normalizeAnalysisResponse(apiResult, message, customTitle);
        upsertAnalysis(normalized);
        showToast('Analysis complete! Opening results…', 'success');
        window.setTimeout(() => {
          window.location.href = `results.html?id=${encodeURIComponent(normalized.id)}`;
        }, 320);
      } catch (err) {
        stopBanner();
        const details = formatApiError(err, '/api/analyze');
        renderAlert(alertBox, {
          type: 'error',
          title: details.title,
          statusCode: details.statusCode,
          message: `${details.message} You can retry the API call or preview this message locally in offline demo mode.`,
          actions: [
            {
              label: 'Retry API',
              className: 'btn-primary',
              onClick: () => runAnalysis()
            },
            {
              label: 'Open Offline Preview',
              className: 'btn-secondary',
              onClick: () => {
                const preview = buildOfflinePreviewAnalysis(message, customTitle);
                upsertAnalysis(preview);
                showToast('Opened offline demo preview.', 'success');
                window.location.href = `results.html?id=${encodeURIComponent(preview.id)}`;
              }
            }
          ]
        });
      } finally {
        stopBanner();
        setLoading(false);
      }
    }

    textarea.addEventListener('input', updateCounters);

    if (loadExampleBtn) {
      loadExampleBtn.addEventListener('click', () => {
        textarea.value = EXAMPLE_MESSAGE;
        if (titleInput && !titleInput.value.trim()) {
          titleInput.value = 'Modern Website Project';
        }
        updateCounters();
        renderAlert(alertBox, null);
        textarea.focus();
        showToast('Example client message loaded.', 'success');
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        textarea.value = '';
        if (titleInput) titleInput.value = '';
        textarea.classList.remove('is-invalid');
        if (fieldError) fieldError.textContent = '';
        renderAlert(alertBox, null);
        updateCounters();
        textarea.focus();
      });
    }

    form.addEventListener('submit', (e) => {
      e.preventDefault();
      runAnalysis();
    });

    updateCounters();
  }

  /* ------------------------------------------------------------------------
     Source Phrase Highlighter (Safe Non-Overlapping Span Builder)
     ------------------------------------------------------------------------ */
  function buildHighlightedMessageFragment(message, items, onSelectItem) {
    const frag = document.createDocumentFragment();
    const text = String(message || '');
    const lowerText = text.toLowerCase();

    const rawMatches = [];
    items.forEach((item) => {
      const q = String(item.quote || '').trim();
      if (!q || q.length < 2) return;
      const start = lowerText.indexOf(q.toLowerCase());
      if (start === -1) return;
      rawMatches.push({
        start,
        end: start + q.length,
        category: item.category,
        itemId: item.id,
        title: item.title
      });
    });

    // Sort by start index, longest first on ties
    rawMatches.sort((a, b) => a.start - b.start || b.end - a.end);

    // Drop overlapping matches to keep DOM clean & readable
    const accepted = [];
    let cursor = 0;
    rawMatches.forEach((m) => {
      if (m.start >= cursor) {
        accepted.push(m);
        cursor = m.end;
      }
    });

    let pos = 0;
    accepted.forEach((m) => {
      if (m.start > pos) {
        frag.appendChild(document.createTextNode(text.slice(pos, m.start)));
      }
      const btn = el('button', {
        type: 'button',
        className: `source-hl source-hl-${m.category}`,
        title: `${m.category.toUpperCase()}: ${m.title}`,
        dataset: { hlItemId: m.itemId },
        text: text.slice(m.start, m.end),
        onClick: () => onSelectItem(m.itemId)
      });
      frag.appendChild(btn);
      pos = m.end;
    });

    if (pos < text.length) {
      frag.appendChild(document.createTextNode(text.slice(pos)));
    }

    return frag;
  }

  /* ------------------------------------------------------------------------
     Page Initializer: Results (`results.html`)
     ------------------------------------------------------------------------ */
  function initResultsPage() {
    const itemsContainer = document.getElementById('structured-items');
    if (!itemsContainer) return;

    const record = getCurrentAnalysis();
    const emptyWrap = document.getElementById('results-empty');
    const mainWrap = document.getElementById('results-workspace');

    if (!record) {
      if (emptyWrap) emptyWrap.hidden = false;
      if (mainWrap) mainWrap.hidden = true;
      return;
    }

    const titleEl = document.getElementById('results-title');
    const subtitleEl = document.getElementById('results-subtitle');
    const sourceTextEl = document.getElementById('source-message-display');
    const missingStrip = document.getElementById('missing-strip');
    const missingTags = document.getElementById('missing-tags');
    const alertBox = document.getElementById('results-alert');
    const saveStateEl = document.getElementById('results-save-state');
    const briefLinks = document.querySelectorAll('[data-brief-link]');
    const filterButtons = document.querySelectorAll('[data-res-filter]');
    const addForm = document.getElementById('add-req-form');
    const copyAllBtn = document.getElementById('copy-all-results-btn');
    const saveBtn = document.getElementById('save-brief-btn');
    const genQBtn = document.getElementById('generate-questions-btn');
    const copySourceBtn = document.getElementById('copy-source-btn');

    let activeFilter = 'all';
    let activeItemId = null;

    briefLinks.forEach((a) => {
      a.href = `brief.html?id=${encodeURIComponent(record.id)}`;
    });

    function persistLocal(label) {
      const counts = countCategories(record);
      record.status = counts.unclear + counts.missing > 0 ? 'pending' : 'completed';
      upsertAnalysis(record);
      if (saveStateEl) saveStateEl.textContent = label || 'Saved locally';
    }

    function focusItem(itemId) {
      activeItemId = itemId;
      // Ensure card is visible even if filtered out
      if (activeFilter !== 'all') {
        const targetItem = record.items.find((i) => i.id === itemId);
        if (targetItem && targetItem.category !== activeFilter) {
          activeFilter = 'all';
          filterButtons.forEach((b) => b.classList.toggle('active', b.dataset.resFilter === 'all'));
          renderItems();
        }
      }
      document.querySelectorAll('[data-hl-item-id]').forEach((h) => {
        h.classList.toggle('is-active', h.dataset.hlItemId === itemId);
      });
      document.querySelectorAll('[data-req-card-id]').forEach((c) => {
        const match = c.dataset.reqCardId === itemId;
        c.classList.toggle('is-highlighted', match);
        if (match) {
          c.scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
      });
    }

    function renderSummary() {
      const counts = countCategories(record);
      document.getElementById('sum-total').textContent = String(counts.total);
      document.getElementById('sum-confirmed').textContent = String(counts.confirmed);
      document.getElementById('sum-unclear').textContent = String(counts.unclear);
      document.getElementById('sum-missing').textContent = String(counts.missing);

      if (titleEl) titleEl.textContent = record.title;
      if (subtitleEl) {
        subtitleEl.textContent = record.isOfflineDemo
          ? 'Showing saved local / offline preview. Edit any item inline before exporting the Final Brief.'
          : 'Structured analysis synced from your backend API. Click any highlighted phrase to inspect or edit.';
      }
    }

    function renderSourcePane() {
      if (!sourceTextEl) return;
      sourceTextEl.innerHTML = '';
      sourceTextEl.appendChild(
        buildHighlightedMessageFragment(record.originalMessage, record.items, focusItem)
      );

      const missingNoQuote = record.items.filter((i) => {
        if (i.category !== 'missing') return false;
        const q = String(i.quote || '').trim();
        return !q || !record.originalMessage.toLowerCase().includes(q.toLowerCase());
      });

      if (missingStrip && missingTags) {
        missingStrip.hidden = missingNoQuote.length === 0;
        missingTags.innerHTML = '';
        missingNoQuote.forEach((m) => {
          missingTags.appendChild(
            el('button', {
              type: 'button',
              className: 'missing-tag',
              text: `+ ${m.title}`,
              onClick: () => focusItem(m.id)
            })
          );
        });
      }
    }

    function renderItems() {
      itemsContainer.innerHTML = '';
      const visible = record.items.filter((i) =>
        activeFilter === 'all' ? true : i.category === activeFilter
      );

      if (visible.length === 0) {
        itemsContainer.appendChild(
          el('div', { className: 'empty-state' }, [
            el('h3', { text: 'No items in this category' }),
            el('p', { text: 'Choose another filter above or add a new requirement item below.' })
          ])
        );
        return;
      }

      visible.forEach((item) => {
        const catSelect = el(
          'select',
          {
            className: `req-cat-select cat-${item.category}`,
            'aria-label': `Change category for ${item.title}`,
            onChange: (e) => {
              item.category = e.target.value;
              persistLocal('Updated locally');
              renderAll();
              showToast(`Moved to ${item.category.toUpperCase()}.`);
            }
          },
          [
            el('option', { value: 'confirmed', selected: item.category === 'confirmed', text: 'Confirmed' }),
            el('option', { value: 'unclear', selected: item.category === 'unclear', text: 'Unclear' }),
            el('option', { value: 'missing', selected: item.category === 'missing', text: 'Missing' })
          ]
        );

        const titleInput = el('input', {
          type: 'text',
          className: 'inline-edit-input req-title-input',
          value: item.title,
          'aria-label': 'Requirement title',
          onInput: (e) => {
            item.title = e.target.value;
            persistLocal('Saved locally');
          }
        });

        const noteInput = el('textarea', {
          className: 'inline-edit-input req-note-input',
          rows: '2',
          placeholder: 'Add clarification notes or context…',
          'aria-label': 'Requirement note',
          onInput: (e) => {
            item.note = e.target.value;
            persistLocal('Saved locally');
          }
        });
        noteInput.value = item.note || '';

        const quoteBlock = el('div', { className: 'quote-box' }, [
          el('div', {}, [
            el('span', { className: 'quote-label', text: item.quote ? 'Exact Source Quote' : 'Source Quote' }),
            el('span', {
              text: item.quote ? `"${item.quote}"` : 'Not mentioned in original client message.'
            })
          ]),
          item.quote
            ? el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-icon',
                text: 'Copy',
                'aria-label': `Copy quote: ${item.quote}`,
                onClick: () => copyText(item.quote, 'Quote copied.')
              })
            : null
        ]);

        const card = el(
          'article',
          {
            className: `req-card cat-${item.category}${activeItemId === item.id ? ' is-highlighted' : ''}`,
            dataset: { reqCardId: item.id }
          },
          [
            el('div', { className: 'req-card-head' }, [
              el('div', { className: 'req-card-meta' }, [
                el('span', {
                  className: `badge badge-${item.category}`,
                  text: item.category
                }),
                catSelect
              ]),
              el('div', { className: 'req-card-actions' }, [
                el('button', {
                  type: 'button',
                  className: 'btn btn-ghost btn-icon',
                  text: 'Copy Item',
                  onClick: () => {
                    const snippet = `[${item.category.toUpperCase()}] ${item.title}\n${item.note || ''}${
                      item.quote ? `\nSource quote: "${item.quote}"` : ''
                    }`;
                    copyText(snippet, 'Item copied.');
                  }
                }),
                el('button', {
                  type: 'button',
                  className: 'btn btn-danger-ghost btn-icon',
                  'aria-label': `Delete ${item.title}`,
                  text: 'Remove',
                  onClick: () => {
                    record.items = record.items.filter((i) => i.id !== item.id);
                    persistLocal('Saved locally');
                    renderAll();
                    showToast('Item removed.');
                  }
                })
              ])
            ]),
            titleInput,
            noteInput,
            quoteBlock
          ]
        );

        itemsContainer.appendChild(card);
      });
    }

    function renderAll() {
      renderSummary();
      renderSourcePane();
      renderItems();
    }

    filterButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        activeFilter = btn.dataset.resFilter;
        filterButtons.forEach((b) => b.classList.toggle('active', b === btn));
        renderItems();
      });
    });

    if (addForm) {
      const addReqInput = document.getElementById('add-req-title');
      const addReqError = document.getElementById('add-req-error');
      if (addReqInput) {
        addReqInput.addEventListener('input', () => {
          if (addReqInput.value.trim()) {
            addReqInput.classList.remove('is-invalid');
            addReqInput.removeAttribute('aria-invalid');
            if (addReqError) addReqError.textContent = '';
          }
        });
      }
      addForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const cat = document.getElementById('add-req-cat').value;
        const textInp = addReqInput;
        const val = textInp.value.trim();
        if (!val) {
          textInp.classList.add('is-invalid');
          textInp.setAttribute('aria-invalid', 'true');
          if (addReqError) addReqError.textContent = 'Enter a requirement title or gap before adding.';
          textInp.focus();
          return;
        }
        record.items.push({
          id: uid('it'),
          category: cat,
          title: val,
          note: 'Added manually during review.',
          quote: ''
        });
        textInp.value = '';
        textInp.classList.remove('is-invalid');
        textInp.removeAttribute('aria-invalid');
        if (addReqError) addReqError.textContent = '';
        persistLocal('Saved locally');
        renderAll();
        showToast('Requirement item added.', 'success');
      });
    }

    if (copySourceBtn) {
      copySourceBtn.addEventListener('click', () =>
        copyText(record.originalMessage, 'Original message copied.')
      );
    }

    if (copyAllBtn) {
      copyAllBtn.addEventListener('click', () => {
        const lines = [
          `BRIEFREADY Analysis — ${record.title}`,
          '====================================',
          '',
          `Original Message: "${record.originalMessage}"`,
          ''
        ];
        ['confirmed', 'unclear', 'missing'].forEach((cat) => {
          lines.push(`${cat.toUpperCase()}:`);
          const group = record.items.filter((i) => i.category === cat);
          if (!group.length) lines.push('  - None');
          group.forEach((i) => {
            lines.push(`  - ${i.title}${i.note ? ` — ${i.note}` : ''}${i.quote ? ` (Quote: "${i.quote}")` : ''}`);
          });
          lines.push('');
        });
        copyText(lines.join('\n'), 'Full structured analysis copied.');
      });
    }

    if (genQBtn) {
      const origGenLabel = genQBtn.textContent;
      async function runGenerateQuestions() {
        genQBtn.disabled = true;
        genQBtn.innerHTML = '';
        genQBtn.appendChild(el('span', { className: 'spinner spinner-dark', 'aria-hidden': 'true' }));
        genQBtn.appendChild(document.createTextNode('Generating…'));
        const stopBanner = startApiLoadingBanner(alertBox, 'Generating prioritized client questions…');
        try {
          const data = await API.generateQuestions(record);
          stopBanner();
          const qs = Array.isArray(data.questions)
            ? data.questions
            : Array.isArray(data.client_questions)
            ? data.client_questions
            : [];
          if (qs.length) {
            record.questions = qs.map(normalizeQuestion).filter((q) => q.text);
            persistLocal('Questions updated');
            renderAlert(alertBox, {
              type: 'success',
              title: 'Questions updated',
              message: `Generated ${record.questions.length} prioritized follow-up questions. Open Final Brief to review or copy them.`
            });
            showToast(`Generated ${record.questions.length} prioritized questions.`, 'success');
          } else {
            renderAlert(alertBox, {
              type: 'warning',
              title: 'No questions returned',
              message: 'The API responded cleanly but returned no new questions. Add unclear or missing items and retry.',
              actions: [
                { label: 'Retry', className: 'btn-secondary', onClick: () => runGenerateQuestions() }
              ]
            });
            showToast('No new questions returned by API.', 'error');
          }
        } catch (err) {
          stopBanner();
          const details = formatApiError(err, '/api/generate-questions');
          renderAlert(alertBox, {
            type: 'error',
            title: details.title,
            statusCode: details.statusCode,
            message: details.message,
            actions: [
              { label: 'Retry', className: 'btn-primary', onClick: () => runGenerateQuestions() }
            ]
          });
        } finally {
          stopBanner();
          genQBtn.disabled = false;
          genQBtn.textContent = origGenLabel;
        }
      }
      genQBtn.addEventListener('click', runGenerateQuestions);
    }

    if (saveBtn) {
      const origSaveLabel = saveBtn.textContent;
      async function runSaveBrief() {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '';
        saveBtn.appendChild(el('span', { className: 'spinner spinner-dark', 'aria-hidden': 'true' }));
        saveBtn.appendChild(document.createTextNode('Saving…'));
        const stopBanner = startApiLoadingBanner(alertBox, 'Saving brief to server…');
        try {
          await API.saveBrief(record);
          stopBanner();
          persistLocal('Synced with server');
          renderAlert(alertBox, {
            type: 'success',
            title: 'Brief synced',
            message: 'Your edits were saved to the backend session and stored locally in this browser.'
          });
          showToast('Brief saved to server.', 'success');
        } catch (err) {
          stopBanner();
          const details = formatApiError(err, '/api/save-brief');
          renderAlert(alertBox, {
            type: 'warning',
            title: `Saved locally · ${details.title}`,
            statusCode: details.statusCode,
            message: `${details.message} Your edits remain safe in local storage.`,
            actions: [
              { label: 'Retry Save', className: 'btn-primary', onClick: () => runSaveBrief() }
            ]
          });
        } finally {
          stopBanner();
          saveBtn.disabled = false;
          saveBtn.textContent = origSaveLabel;
        }
      }
      saveBtn.addEventListener('click', runSaveBrief);
    }

    renderAll();
  }

  /* ------------------------------------------------------------------------
     Page Initializer: Final Brief (`brief.html`)
     ------------------------------------------------------------------------ */
  function initBriefPage() {
    const folio = document.getElementById('brief-folio');
    if (!folio) return;

    const record = getCurrentAnalysis();
    const emptyWrap = document.getElementById('brief-empty');
    if (!record) {
      if (emptyWrap) emptyWrap.hidden = false;
      folio.hidden = true;
      const toolbar = document.getElementById('brief-toolbar');
      if (toolbar) toolbar.hidden = true;
      return;
    }

    const alertBox = document.getElementById('brief-alert');
    const titleInput = document.getElementById('brief-title-input');
    const summaryInput = document.getElementById('brief-summary-input');
    const metaDate = document.getElementById('brief-meta-date');
    const metaId = document.getElementById('brief-meta-id');
    const metaStatus = document.getElementById('brief-meta-status');
    const metaScore = document.getElementById('brief-meta-score');
    const delivContainer = document.getElementById('brief-deliverables');
    const addDelivForm = document.getElementById('add-deliverable-form');
    const reqColumns = document.getElementById('brief-req-columns');
    const checklistContainer = document.getElementById('brief-checklist');
    const checklistProgress = document.getElementById('checklist-progress');
    const addCheckForm = document.getElementById('add-checklist-form');
    const questionsContainer = document.getElementById('brief-questions');
    const addQuestionForm = document.getElementById('add-question-form');
    const copyBriefBtn = document.getElementById('copy-brief-btn');
    const copyQuestionsBtn = document.getElementById('copy-questions-btn');
    const printBtn = document.getElementById('print-brief-btn');
    const saveBtn = document.getElementById('brief-save-btn');
    const regenQBtn = document.getElementById('brief-regen-q-btn');
    const backResultsLink = document.getElementById('back-to-results-link');

    if (backResultsLink) {
      backResultsLink.href = `results.html?id=${encodeURIComponent(record.id)}`;
    }

    function persist() {
      upsertAnalysis(record);
    }

    function renderMeta() {
      const counts = countCategories(record);
      const clarityPct = counts.total
        ? Math.round((counts.confirmed / counts.total) * 100)
        : 0;

      if (titleInput && titleInput.value !== record.title) titleInput.value = record.title;
      if (summaryInput && summaryInput.value !== (record.summary || '')) {
        summaryInput.value = record.summary || '';
      }
      if (metaDate) metaDate.textContent = formatDate(record.updatedAt || record.createdAt);
      if (metaId) metaId.textContent = record.id.slice(0, 14).toUpperCase();
      if (metaStatus) {
        metaStatus.textContent =
          record.status === 'completed' ? 'Ready for Kickoff' : 'Needs Clarification';
      }
      if (metaScore) metaScore.textContent = `${clarityPct}% Clear`;
    }

    function renderDeliverables() {
      delivContainer.innerHTML = '';
      if (!Array.isArray(record.deliverables)) record.deliverables = [];
      record.deliverables.forEach((item, idx) => {
        const inp = el('input', {
          type: 'text',
          className: 'inline-edit-input deliverable-text',
          value: item,
          'aria-label': `Deliverable ${idx + 1}`,
          onInput: (e) => {
            record.deliverables[idx] = e.target.value;
            persist();
          }
        });
        delivContainer.appendChild(
          el('div', { className: 'deliverable-item' }, [
            el('span', { className: 'deliverable-bullet', 'aria-hidden': 'true' }),
            inp,
            el('button', {
              type: 'button',
              className: 'btn btn-ghost btn-icon no-print',
              'aria-label': `Remove deliverable ${item}`,
              text: '×',
              onClick: () => {
                record.deliverables.splice(idx, 1);
                persist();
                renderDeliverables();
              }
            })
          ])
        );
      });
    }

    function renderReqColumns() {
      reqColumns.innerHTML = '';
      const defs = [
        { key: 'confirmed', label: 'Confirmed', badgeClass: 'badge-confirmed' },
        { key: 'unclear', label: 'Unclear', badgeClass: 'badge-unclear' },
        { key: 'missing', label: 'Missing', badgeClass: 'badge-missing' }
      ];

      defs.forEach((def) => {
        const group = record.items.filter((i) => i.category === def.key);
        const listEl = el('div', { className: 'req-col-list' });
        if (!group.length) {
          listEl.appendChild(
            el('p', { className: 'muted', style: 'font-size:0.86rem;', text: 'None listed.' })
          );
        } else {
          group.forEach((it) => {
            listEl.appendChild(
              el('div', { className: 'req-col-item' }, [
                el('strong', { text: it.title }),
                it.note ? el('p', { text: it.note }) : null,
                it.quote ? el('span', { className: 'req-col-quote', text: `"${it.quote}"` }) : null
              ])
            );
          });
        }

        reqColumns.appendChild(
          el('div', { className: 'req-col' }, [
            el('div', { className: 'req-col-head' }, [
              el('span', { className: `badge ${def.badgeClass}`, text: def.label }),
              el('strong', { className: 'font-mono', style: 'font-size:0.82rem;', text: String(group.length) })
            ]),
            listEl
          ])
        );
      });
    }

    function renderChecklist() {
      checklistContainer.innerHTML = '';
      if (!Array.isArray(record.checklist)) record.checklist = [];
      const doneCount = record.checklist.filter((c) => c.done).length;
      if (checklistProgress) {
        checklistProgress.textContent = `${doneCount} / ${record.checklist.length} completed`;
      }

      record.checklist.forEach((item, idx) => {
        const checkbox = el('input', {
          type: 'checkbox',
          checked: item.done,
          'aria-label': `Mark "${item.text}" as complete`,
          onChange: (e) => {
            item.done = e.target.checked;
            persist();
            renderChecklist();
          }
        });
        const textInp = el('input', {
          type: 'text',
          className: 'checklist-item-text',
          value: item.text,
          'aria-label': 'Checklist item text',
          onInput: (e) => {
            item.text = e.target.value;
            persist();
          }
        });

        checklistContainer.appendChild(
          el('li', { className: `checklist-item${item.done ? ' is-done' : ''}` }, [
            checkbox,
            textInp,
            el('button', {
              type: 'button',
              className: 'btn btn-danger-ghost btn-icon no-print',
              'aria-label': `Delete checklist item ${item.text}`,
              text: '×',
              onClick: () => {
                record.checklist.splice(idx, 1);
                persist();
                renderChecklist();
              }
            })
          ])
        );
      });
    }

    function renderQuestions() {
      questionsContainer.innerHTML = '';
      if (!Array.isArray(record.questions)) record.questions = [];
      if (record.questions.length === 0) {
        questionsContainer.appendChild(
          el('p', {
            className: 'muted',
            text: 'No client questions yet. Add one below or click "Generate Questions" to call the API.'
          })
        );
        return;
      }

      const priorityRank = { high: 0, medium: 1, low: 2 };
      const sorted = [...record.questions].sort(
        (a, b) => (priorityRank[a.priority] ?? 3) - (priorityRank[b.priority] ?? 3)
      );

      sorted.forEach((q) => {
        questionsContainer.appendChild(
          el('div', { className: 'question-card' }, [
            el('span', {
              className: `badge badge-no-dot badge-priority-${q.priority}`,
              text: q.priority
            }),
            el('div', {}, [
              el('p', { className: 'question-text', text: q.text }),
              q.reason ? el('p', { className: 'question-reason', text: q.reason }) : null
            ]),
            el('div', { className: 'no-print', style: 'display:flex;gap:4px;' }, [
              el('button', {
                type: 'button',
                className: 'btn btn-ghost btn-icon',
                text: 'Copy',
                onClick: () => copyText(q.text, 'Question copied.')
              }),
              el('button', {
                type: 'button',
                className: 'btn btn-danger-ghost btn-icon',
                'aria-label': 'Delete question',
                text: '×',
                onClick: () => {
                  record.questions = record.questions.filter((item) => item.id !== q.id);
                  persist();
                  renderQuestions();
                }
              })
            ])
          ])
        );
      });
    }

    function formatBriefAsText() {
      const counts = countCategories(record);
      const out = [
        `BRIEFREADY — ${record.title}`,
        '============================================',
        `Date: ${formatDate(record.updatedAt || record.createdAt)} | Clarity: ${counts.total ? Math.round((counts.confirmed / counts.total) * 100) : 0}%`,
        '',
        'SUMMARY:',
        record.summary || '',
        '',
        'DELIVERABLES:',
        ...(record.deliverables || []).map((d) => `  • ${d}`),
        ''
      ];

      ['confirmed', 'unclear', 'missing'].forEach((cat) => {
        out.push(`${cat.toUpperCase()} REQUIREMENTS:`);
        const grp = record.items.filter((i) => i.category === cat);
        if (!grp.length) out.push('  • None');
        grp.forEach((i) => {
          out.push(`  • ${i.title}${i.note ? ` — ${i.note}` : ''}${i.quote ? ` ["${i.quote}"]` : ''}`);
        });
        out.push('');
      });

      out.push('CHECKLIST:');
      (record.checklist || []).forEach((c) => {
        out.push(`  [${c.done ? 'x' : ' '}] ${c.text}`);
      });
      out.push('');

      out.push('PRIORITISED CLIENT QUESTIONS:');
      (record.questions || []).forEach((q, idx) => {
        out.push(`  ${idx + 1}. [${q.priority.toUpperCase()}] ${q.text}`);
      });

      return out.join('\n');
    }

    function autoResize(node) {
      if (!node) return;
      node.style.height = 'auto';
      node.style.height = `${node.scrollHeight}px`;
    }

    if (titleInput) {
      titleInput.addEventListener('input', (e) => {
        record.title = e.target.value;
        autoResize(titleInput);
        persist();
      });
    }

    if (summaryInput) {
      summaryInput.addEventListener('input', (e) => {
        record.summary = e.target.value;
        autoResize(summaryInput);
        persist();
      });
    }

    window.addEventListener('resize', () => {
      autoResize(titleInput);
      autoResize(summaryInput);
    });

    function wireInlineAddValidation(inputId, errorId, message) {
      const inp = document.getElementById(inputId);
      const errNode = document.getElementById(errorId);
      if (inp) {
        inp.addEventListener('input', () => {
          if (inp.value.trim()) {
            inp.classList.remove('is-invalid');
            inp.removeAttribute('aria-invalid');
            if (errNode) errNode.textContent = '';
          }
        });
      }
      return function requireValue() {
        const val = inp ? inp.value.trim() : '';
        if (!val) {
          if (inp) {
            inp.classList.add('is-invalid');
            inp.setAttribute('aria-invalid', 'true');
            inp.focus();
          }
          if (errNode) errNode.textContent = message;
          return null;
        }
        if (inp) {
          inp.classList.remove('is-invalid');
          inp.removeAttribute('aria-invalid');
        }
        if (errNode) errNode.textContent = '';
        return { inp, val };
      };
    }

    if (addDelivForm) {
      const requireDeliv = wireInlineAddValidation(
        'add-deliverable-input',
        'add-deliverable-error',
        'Enter a deliverable description before adding.'
      );
      addDelivForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const res = requireDeliv();
        if (!res) return;
        record.deliverables.push(res.val);
        res.inp.value = '';
        persist();
        renderDeliverables();
        showToast('Deliverable added.', 'success');
      });
    }

    if (addCheckForm) {
      const requireCheck = wireInlineAddValidation(
        'add-checklist-input',
        'add-checklist-error',
        'Enter a checklist action item before adding.'
      );
      addCheckForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const res = requireCheck();
        if (!res) return;
        record.checklist.push({ id: uid('ck'), text: res.val, done: false });
        res.inp.value = '';
        persist();
        renderChecklist();
        showToast('Checklist item added.', 'success');
      });
    }

    if (addQuestionForm) {
      const requireQuestion = wireInlineAddValidation(
        'add-question-input',
        'add-question-error',
        'Enter a client question before adding.'
      );
      addQuestionForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const prio = document.getElementById('add-question-priority').value;
        const res = requireQuestion();
        if (!res) return;
        record.questions.push({
          id: uid('q'),
          priority: prio,
          category: 'unclear',
          text: res.val,
          reason: 'Added manually during brief preparation.'
        });
        res.inp.value = '';
        persist();
        renderQuestions();
        showToast('Client question added.', 'success');
      });
    }

    if (copyBriefBtn) {
      copyBriefBtn.addEventListener('click', () =>
        copyText(formatBriefAsText(), 'Complete brief copied to clipboard!')
      );
    }

    if (copyQuestionsBtn) {
      copyQuestionsBtn.addEventListener('click', () => {
        const text = (record.questions || [])
          .map((q, i) => `${i + 1}. [${q.priority.toUpperCase()}] ${q.text}`)
          .join('\n');
        copyText(text, 'Client questions copied.');
      });
    }

    if (printBtn) {
      printBtn.addEventListener('click', () => window.print());
    }

    if (saveBtn) {
      const origSave = saveBtn.textContent;
      async function runBriefSave() {
        saveBtn.disabled = true;
        saveBtn.innerHTML = '';
        saveBtn.appendChild(el('span', { className: 'spinner spinner-dark', 'aria-hidden': 'true' }));
        saveBtn.appendChild(document.createTextNode('Saving…'));
        const stopBanner = startApiLoadingBanner(alertBox, 'Saving final brief to server…');
        try {
          await API.saveBrief(record);
          stopBanner();
          persist();
          renderAlert(alertBox, {
            type: 'success',
            title: 'Brief saved',
            message: 'Your final brief was synced with the backend session and saved locally.'
          });
          showToast('Brief saved to server.', 'success');
        } catch (err) {
          stopBanner();
          const details = formatApiError(err, '/api/save-brief');
          renderAlert(alertBox, {
            type: 'warning',
            title: `Saved locally · ${details.title}`,
            statusCode: details.statusCode,
            message: `${details.message} Your edits remain safely stored in this browser.`,
            actions: [
              { label: 'Retry Save', className: 'btn-primary', onClick: () => runBriefSave() }
            ]
          });
        } finally {
          stopBanner();
          saveBtn.disabled = false;
          saveBtn.textContent = origSave;
        }
      }
      saveBtn.addEventListener('click', runBriefSave);
    }

    if (regenQBtn) {
      const origGen = regenQBtn.textContent;
      async function runBriefRegenQuestions() {
        regenQBtn.disabled = true;
        regenQBtn.innerHTML = '';
        regenQBtn.appendChild(el('span', { className: 'spinner spinner-dark', 'aria-hidden': 'true' }));
        regenQBtn.appendChild(document.createTextNode('Generating…'));
        const stopBanner = startApiLoadingBanner(alertBox, 'Generating prioritized client questions…');
        try {
          const data = await API.generateQuestions(record);
          stopBanner();
          const qs = Array.isArray(data.questions)
            ? data.questions
            : Array.isArray(data.client_questions)
            ? data.client_questions
            : [];
          if (qs.length) {
            record.questions = qs.map(normalizeQuestion).filter((q) => q.text);
            persist();
            renderQuestions();
            renderAlert(alertBox, {
              type: 'success',
              title: 'Questions updated',
              message: `Regenerated ${record.questions.length} prioritized questions for your client.`
            });
            showToast('Client questions regenerated!', 'success');
          } else {
            renderAlert(alertBox, {
              type: 'warning',
              title: 'No questions returned',
              message: 'The API responded cleanly but returned no questions. Try adding unclear/missing items first.',
              actions: [
                { label: 'Retry', className: 'btn-secondary', onClick: () => runBriefRegenQuestions() }
              ]
            });
            showToast('API returned no questions.', 'error');
          }
        } catch (err) {
          stopBanner();
          const details = formatApiError(err, '/api/generate-questions');
          renderAlert(alertBox, {
            type: 'error',
            title: details.title,
            statusCode: details.statusCode,
            message: details.message,
            actions: [
              { label: 'Retry', className: 'btn-primary', onClick: () => runBriefRegenQuestions() }
            ]
          });
        } finally {
          stopBanner();
          regenQBtn.disabled = false;
          regenQBtn.textContent = origGen;
        }
      }
      regenQBtn.addEventListener('click', runBriefRegenQuestions);
    }

    renderMeta();
    autoResize(titleInput);
    autoResize(summaryInput);
    if (document.fonts && document.fonts.ready) {
      document.fonts.ready.then(() => {
        autoResize(titleInput);
        autoResize(summaryInput);
      });
    }
    renderDeliverables();
    renderReqColumns();
    renderChecklist();
    renderQuestions();
  }

  /* ------------------------------------------------------------------------
     Boot on DOM Ready
     ------------------------------------------------------------------------ */
  document.addEventListener('DOMContentLoaded', () => {
    initSharedChrome();
    const page = document.body.dataset.page;
    if (page === 'login') initLoginPage();
    else if (page === 'dashboard') initDashboardPage();
    else if (page === 'analyzer') initAnalyzerPage();
    else if (page === 'results') initResultsPage();
    else if (page === 'brief') initBriefPage();
  });

  window.BriefReady = {
    API,
    EXAMPLE_MESSAGE,
    showToast,
    copyText,
    getAuth,
    getHistory,
    getCurrentAnalysis,
    getTheme: () => document.documentElement.getAttribute('data-theme') || getPreferredTheme(),
    setTheme: (theme) => applyTheme(theme, true),
    toggleTheme
  };
})();
