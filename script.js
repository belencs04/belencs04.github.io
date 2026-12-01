/**
 * Belén Cereijo Silva — Personal Portfolio Script
 * Features:
 * - Dynamic i18n Translation Engine (EN default, ES) with safe localStorage persistence
 * - Theme Engine (Light/Dark) respecting prefers-color-scheme + localStorage try/catch
 * - Context-aware CV download targets (EN/ES)
 * - Accessible Tabbed Navigation + deep-link anchor scrolling
 * - Hero rotating typewriter headline (prefers-reduced-motion aware)
 * - Animated counters & Mendrugo progress bars on scroll reveal
 * - Interactive Skill-to-Project highlighting (strictly factual links)
 * - Accessible Recruiter View (30s) modal with focus trap & Esc close
 * - Reading progress bar & subtle scroll reveal animations
 * - Easter egg (5x logo clicks or typing "belen") with custom canvas confetti
 * - Lightbox image viewer
 */

let currentLang = 'en';
let activeSkillFilter = null;
let typewriterTimer = null;
let scrollRevealObserver = null;
let counterObserver = null;
let journeyIndex = 0;
let mlTerminalTyped = false;

function prefersReducedMotion() {
  return Boolean(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}

function safeStorageGet(key) {
  try {
    return localStorage.getItem(key);
  } catch (_) {
    return null;
  }
}

function safeStorageSet(key, val) {
  try {
    localStorage.setItem(key, val);
  } catch (_) {}
}

// Helper to resolve nested keys like "hero.headline" from translations object
function getNestedTranslation(obj, path) {
  return path.split('.').reduce((prev, curr) => (prev ? prev[curr] : null), obj);
}

// ==========================================================================
// Theme (Dark Mode) Engine
// ==========================================================================
function applyTheme(theme) {
  const isDark = theme === 'dark';
  if (isDark) {
    document.documentElement.setAttribute('data-theme', 'dark');
  } else {
    document.documentElement.removeAttribute('data-theme');
  }

  const toggleBtn = document.getElementById('themeToggleBtn');
  if (toggleBtn) {
    toggleBtn.setAttribute('aria-pressed', isDark ? 'true' : 'false');
  }
}

function initThemeToggle() {
  const savedTheme = safeStorageGet('belen_portfolio_theme');
  const osDark = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
  const initialTheme = savedTheme || (osDark ? 'dark' : 'light');
  applyTheme(initialTheme);

  const toggleBtn = document.getElementById('themeToggleBtn');
  if (toggleBtn) {
    toggleBtn.addEventListener('click', () => {
      const currentlyDark = document.documentElement.getAttribute('data-theme') === 'dark';
      const nextTheme = currentlyDark ? 'light' : 'dark';
      applyTheme(nextTheme);
      safeStorageSet('belen_portfolio_theme', nextTheme);
    });
  }

  if (window.matchMedia) {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onSystemChange = (e) => {
      if (!safeStorageGet('belen_portfolio_theme')) {
        applyTheme(e.matches ? 'dark' : 'light');
      }
    };
    if (mq.addEventListener) mq.addEventListener('change', onSystemChange);
  }
}

// ==========================================================================
// Language & Translations
// ==========================================================================
function setLanguage(lang) {
  if (!translations[lang]) return;
  currentLang = lang;
  safeStorageSet('belen_portfolio_lang', lang);

  document.documentElement.lang = lang;

  const btnEn = document.getElementById('langEnBtn');
  const btnEs = document.getElementById('langEsBtn');
  if (btnEn && btnEs) {
    btnEn.classList.toggle('active', lang === 'en');
    btnEs.classList.toggle('active', lang === 'es');
  }

  document.querySelectorAll('[data-i18n]').forEach((el) => {
    const key = el.getAttribute('data-i18n');
    const val = getNestedTranslation(translations[lang], key);
    if (val !== undefined && val !== null) {
      el.innerHTML = val;
    }
  });

  document.querySelectorAll('[data-i18n-attr]').forEach((el) => {
    const attrRule = el.getAttribute('data-i18n-attr');
    const [attrName, key] = attrRule.split(':');
    const val = getNestedTranslation(translations[lang], key);
    if (val !== undefined && val !== null) {
      el.setAttribute(attrName, val);
    }
  });

  renderSkills(lang);
  updateCvLinks(lang);
  refreshCounterFormats(lang);
  startHeroTypewriter();
  renderJourneyStage(journeyIndex, false);
  updateSpectrumView();
  updateAvailabilityCountdown();
  refreshMlTerminalText();
  requestAnimationFrame(updateNavTabIndicator);
}

// Mapping from skill group + index to factual project-tag keys
const SKILL_PROJECT_FILTER_MAP = {
  skillsGroupFinance: { 0: 'financial-modelling', 1: 'business-planning', 2: 'excel' },
  skillsGroup1: { 0: 'python' },
  skillsGroup2: { 0: 'scikit-learn', 1: 'regression-classification', 3: 'multicollinearity' },
  skillsGroup3: { 2: 'fastapi' },
  skillsGroup5: { 0: 'claude', 1: 'gemini', 2: 'antigravity' }
};

function renderSkills(lang) {
  const t = translations[lang].skills;
  const groups = [
    { id: 'skillsGroupFinance', items: t.groupFinanceItems },
    { id: 'skillsGroup1', items: t.group1Items },
    { id: 'skillsGroup2', items: t.group2Items },
    { id: 'skillsGroup3', items: t.group3Items },
    { id: 'skillsGroupTools', items: t.groupToolsItems },
    { id: 'skillsGroup5', items: t.group5Items },
    { id: 'skillsGroup6', items: t.group6Items }
  ];

  groups.forEach((group) => {
    const container = document.getElementById(group.id);
    if (!container || !group.items) return;

    const filterMap = SKILL_PROJECT_FILTER_MAP[group.id] || {};
    container.innerHTML = group.items
      .map((item, idx) => {
        const filterKey = filterMap[idx];
        if (filterKey) {
          const isActive = activeSkillFilter && activeSkillFilter.key === filterKey;
          return `<button type="button" class="skill-chip is-filterable${isActive ? ' is-active' : ''}" data-skill-filter="${filterKey}" data-skill-label="${item}" aria-pressed="${isActive ? 'true' : 'false'}">${item}</button>`;
        }
        return `<span class="skill-chip">${item}</span>`;
      })
      .join('');
  });

  applySkillProjectFilter();
}

function applySkillProjectFilter() {
  const cards = document.querySelectorAll('#projects .project-card');
  const filterBar = document.getElementById('projectsFilterBar');
  const filterStatus = document.getElementById('projectsFilterStatus');

  if (!activeSkillFilter) {
    cards.forEach((card) => {
      card.classList.remove('is-skill-match', 'is-skill-dimmed');
    });
    if (filterBar) filterBar.setAttribute('hidden', '');
    return;
  }

  let matchCount = 0;
  cards.forEach((card) => {
    const cardSkills = (card.getAttribute('data-skills') || '').split(',').map((s) => s.trim());
    const isMatch = cardSkills.includes(activeSkillFilter.key);
    card.classList.toggle('is-skill-match', isMatch);
    card.classList.toggle('is-skill-dimmed', !isMatch);
    if (isMatch) matchCount++;
  });

  if (filterBar && filterStatus) {
    const prefix = translations[currentLang]?.skills?.filterShowing || 'Projects using';
    filterStatus.innerHTML = `${prefix} <strong>${activeSkillFilter.label}</strong> (${matchCount})`;
    filterBar.removeAttribute('hidden');
  }
}

function initSkillFilter() {
  const skillsSection = document.getElementById('skills');
  const clearBtn = document.getElementById('projectsFilterClearBtn');

  if (skillsSection) {
    skillsSection.addEventListener('click', (e) => {
      const btn = e.target.closest('.skill-chip.is-filterable');
      if (!btn) return;

      const key = btn.getAttribute('data-skill-filter');
      const label = btn.getAttribute('data-skill-label') || btn.textContent;

      if (activeSkillFilter && activeSkillFilter.key === key) {
        activeSkillFilter = null;
      } else {
        activeSkillFilter = { key, label };
      }

      renderSkills(currentLang);

      if (activeSkillFilter) {
        const projectsSection = document.getElementById('projects');
        if (projectsSection) {
          const rect = projectsSection.getBoundingClientRect();
          if (rect.top < 0 || rect.top > window.innerHeight * 0.55) {
            projectsSection.scrollIntoView({
              behavior: prefersReducedMotion() ? 'auto' : 'smooth',
              block: 'start'
            });
          }
        }
      }
    });
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      activeSkillFilter = null;
      renderSkills(currentLang);
    });
  }
}

// Update CV download targets according to active language
function updateCvLinks(lang) {
  const isEs = lang === 'es';
  const cvPath = isEs ? 'assets/CV_Belen_Cereijo_ES.pdf' : 'assets/CV_Belen_Cereijo_EN.pdf';
  const cvFilename = isEs ? 'CV_Belen_Cereijo_ES.pdf' : 'CV_Belen_Cereijo_EN.pdf';

  ['navCvBtn', 'heroCvBtn', 'recruiterCvBtn'].forEach((id) => {
    const btn = document.getElementById(id);
    if (btn) {
      btn.setAttribute('href', cvPath);
      btn.setAttribute('download', cvFilename);
    }
  });
}

// ==========================================================================
// Hero Rotating Typewriter
// ==========================================================================
function startHeroTypewriter() {
  if (typewriterTimer) {
    clearTimeout(typewriterTimer);
    typewriterTimer = null;
  }

  const wordEl = document.getElementById('heroTypewriter');
  if (!wordEl) return;

  const words = translations[currentLang]?.hero?.rotatingWords || ['Business', 'Data', 'Strategy', 'Finance'];

  if (prefersReducedMotion()) {
    wordEl.textContent = translations[currentLang]?.hero?.headline || words.join(' · ');
    return;
  }

  let wordIdx = 0;
  let charIdx = words[0].length;
  let isDeleting = false;
  wordEl.textContent = words[0];

  function tick() {
    const currentWord = words[wordIdx];
    if (isDeleting) {
      charIdx = Math.max(0, charIdx - 1);
      wordEl.textContent = currentWord.slice(0, charIdx);
      if (charIdx === 0) {
        isDeleting = false;
        wordIdx = (wordIdx + 1) % words.length;
        typewriterTimer = setTimeout(tick, 300);
        return;
      }
      typewriterTimer = setTimeout(tick, 45);
    } else {
      charIdx = Math.min(currentWord.length, charIdx + 1);
      wordEl.textContent = currentWord.slice(0, charIdx);
      if (charIdx === currentWord.length) {
        isDeleting = true;
        typewriterTimer = setTimeout(tick, 1750);
        return;
      }
      typewriterTimer = setTimeout(tick, 85);
    }
  }

  typewriterTimer = setTimeout(() => {
    isDeleting = true;
    tick();
  }, 1900);
}

// ==========================================================================
// Animated Counters & Progress Bars
// ==========================================================================
function formatCounterValue(val, el, lang) {
  const decimals = parseInt(el.getAttribute('data-counter-decimals') || '0', 10);
  const currency = el.getAttribute('data-counter-currency');
  const isPercent = el.getAttribute('data-counter-percent') === 'true';
  const suffix = el.getAttribute('data-counter-suffix') || '';
  const isEs = lang === 'es';

  if (currency === 'eur') {
    const rounded = Math.round(val);
    if (isEs) {
      const formatted = rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, '.');
      return `${formatted} €`;
    }
    const formatted = rounded.toLocaleString('en-US');
    return `€${formatted}`;
  }

  let numStr = decimals > 0 ? val.toFixed(decimals) : Math.round(val).toString();
  if (isEs) {
    numStr = numStr.replace('.', ',');
  }

  if (isPercent) {
    return isEs ? `${numStr} %` : `${numStr}%`;
  }

  return `${numStr}${suffix}`;
}

function animateCounterElement(el) {
  const target = parseFloat(el.getAttribute('data-counter-target') || '0');
  if (el.dataset.animated === 'true') {
    el.textContent = formatCounterValue(target, el, currentLang);
    return;
  }

  if (prefersReducedMotion()) {
    el.dataset.animated = 'true';
    el.textContent = formatCounterValue(target, el, currentLang);
    return;
  }

  el.dataset.animated = 'true';
  const duration = 900;
  const start = performance.now();

  function frame(now) {
    if (el.dataset.forceSettled === 'true') return;
    const elapsed = now - start;
    const progress = Math.min(1, elapsed / duration);
    const eased = 1 - Math.pow(1 - progress, 3);
    const currentVal = target * eased;
    el.textContent = formatCounterValue(currentVal, el, currentLang);
    if (progress < 1) {
      requestAnimationFrame(frame);
    } else {
      el.textContent = formatCounterValue(target, el, currentLang);
    }
  }

  requestAnimationFrame(frame);
}

function animateProgressFill(fillEl) {
  const targetWidth = fillEl.getAttribute('data-progress') || '0';
  fillEl.style.width = `${targetWidth}%`;
  fillEl.dataset.animated = 'true';
}

function refreshCounterFormats(lang) {
  document.querySelectorAll('.counter-value').forEach((el) => {
    if (el.dataset.animated === 'true') {
      const target = parseFloat(el.getAttribute('data-counter-target') || '0');
      el.textContent = formatCounterValue(target, el, lang);
    }
  });
}

function triggerCountersInPanel(panel) {
  if (!panel) return;
  panel.querySelectorAll('.counter-value').forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight + 60 && rect.bottom > -40) {
      animateCounterElement(el);
    }
  });
  panel.querySelectorAll('.metric-progress-fill').forEach((fill) => {
    const rect = fill.getBoundingClientRect();
    if (rect.top < window.innerHeight + 60 && rect.bottom > -40) {
      animateProgressFill(fill);
    }
  });
}

function initCountersAndBars() {
  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    document.querySelectorAll('.counter-value').forEach((el) => {
      el.dataset.animated = 'true';
      const target = parseFloat(el.getAttribute('data-counter-target') || '0');
      el.textContent = formatCounterValue(target, el, currentLang);
    });
    document.querySelectorAll('.metric-progress-fill').forEach(animateProgressFill);
    return;
  }

  counterObserver = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;
        const target = entry.target;
        if (target.classList.contains('counter-value')) {
          animateCounterElement(target);
        } else if (target.classList.contains('metric-progress-fill')) {
          animateProgressFill(target);
        }
        obs.unobserve(target);
      });
    },
    { threshold: 0.15 }
  );

  document.querySelectorAll('.counter-value, .metric-progress-fill').forEach((el) => {
    counterObserver.observe(el);
  });
}

// ==========================================================================
// Reading Progress Bar & Scroll Reveal
// ==========================================================================
function updateReadingProgress() {
  const bar = document.getElementById('readingProgressBar');
  if (!bar) return;

  const doc = document.documentElement;
  const scrollTop = window.scrollY || doc.scrollTop || 0;
  const scrollHeight = doc.scrollHeight - window.innerHeight;
  const pct = scrollHeight > 10 ? Math.min(100, Math.max(0, (scrollTop / scrollHeight) * 100)) : 0;
  bar.style.width = `${pct.toFixed(1)}%`;
}

function initReadingProgress() {
  let ticking = false;
  const onScroll = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(() => {
        updateReadingProgress();
        ticking = false;
      });
    }
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', onScroll, { passive: true });
  updateReadingProgress();
}

function revealVisibleInPanel(panel) {
  if (!panel) return;
  const elements = panel.querySelectorAll('.fade-in-element');
  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    elements.forEach((el) => el.classList.add('is-visible'));
    return;
  }
  elements.forEach((el) => {
    const rect = el.getBoundingClientRect();
    if (rect.top < window.innerHeight * 0.96) {
      el.classList.add('is-visible');
      if (scrollRevealObserver) scrollRevealObserver.unobserve(el);
    }
  });
}

function initScrollAnimations() {
  const elements = document.querySelectorAll('.fade-in-element');
  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    elements.forEach((el) => el.classList.add('is-visible'));
    return;
  }

  scrollRevealObserver = new IntersectionObserver(
    (entries, obs) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          obs.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.06, rootMargin: '0px 0px -24px 0px' }
  );

  elements.forEach((el) => scrollRevealObserver.observe(el));
}

// ==========================================================================
// Tab Navigation & Deep-Link Scrolling
// ==========================================================================
const TAB_DEFINITIONS = ['about', 'experience', 'education', 'projects', 'beyond', 'contact'];

const SECTION_TO_TAB_MAP = {
  // About tab
  'hero': { tab: 'about', section: 'hero' },
  'about': { tab: 'about', section: 'about' },
  'values': { tab: 'about', section: 'values' },

  // Experience tab
  'experience': { tab: 'experience', section: 'experience' },
  'recommendation': { tab: 'experience', section: 'recommendation' },

  // Education tab
  'education': { tab: 'education', section: 'education' },

  // Projects & Skills tab
  'projects': { tab: 'projects', section: 'projects' },
  'skills': { tab: 'projects', section: 'skills' },

  // Beyond tab
  'beyond': { tab: 'beyond', section: 'beyond' },
  'beyond-initiative': { tab: 'beyond', section: 'beyond-initiative' },
  'beyond-ai': { tab: 'beyond', section: 'beyond-ai' },
  'beyond-antigravity': { tab: 'beyond', section: 'beyond-antigravity', highlight: true },
  'beyond-other': { tab: 'beyond', section: 'beyond-other' },
  'beyond-social': { tab: 'beyond', section: 'beyond-social' },
  'volunteering': { tab: 'beyond', section: 'volunteering' },
  'social-commitment': { tab: 'beyond', section: 'beyond-social' },
  'outside-work': { tab: 'beyond', section: 'outside-work' },

  // Contact tab
  'contact': { tab: 'contact', section: 'contact' }
};

function switchTab(tabId, targetSectionId = null, shouldScroll = true, highlightTarget = false) {
  if (!TAB_DEFINITIONS.includes(tabId)) {
    tabId = 'about';
  }

  document.querySelectorAll('video').forEach((v) => {
    try {
      if (!v.paused) v.pause();
    } catch (_) {}
  });

  let activePanel = null;
  TAB_DEFINITIONS.forEach((t) => {
    const panel = document.getElementById(`tabpanel-${t}`);
    const tabLink = document.getElementById(`tab-${t}`);
    const isActive = t === tabId;

    if (panel) {
      if (isActive) {
        panel.removeAttribute('hidden');
        panel.classList.remove('is-active');
        void panel.offsetWidth; // Reflow to restart subtle tab enter transition
        panel.classList.add('is-active');
        activePanel = panel;
      } else {
        panel.setAttribute('hidden', '');
        panel.classList.remove('is-active');
      }
    }

    if (tabLink) {
      tabLink.classList.toggle('active', isActive);
      tabLink.setAttribute('aria-selected', isActive ? 'true' : 'false');
      tabLink.setAttribute('tabindex', isActive ? '0' : '-1');
    }
  });

  updateNavTabIndicator();

  const menu = document.getElementById('navMenu');
  const mobileBtn = document.getElementById('mobileMenuBtn');
  if (menu && menu.classList.contains('is-open')) {
    menu.classList.remove('is-open');
    if (mobileBtn) mobileBtn.setAttribute('aria-expanded', 'false');
  }

  if (activePanel) {
    requestAnimationFrame(() => {
      revealVisibleInPanel(activePanel);
      triggerCountersInPanel(activePanel);
      updateReadingProgress();
      updateNavTabIndicator();
      if (tabId === 'projects') triggerMlTerminalIfVisible();
      if (tabId === 'experience') triggerRecommendationHighlightIfVisible();
    });
  } else {
    requestAnimationFrame(updateNavTabIndicator);
  }

  const scrollBehavior = prefersReducedMotion() ? 'auto' : 'smooth';

  if (shouldScroll) {
    if (targetSectionId && targetSectionId !== tabId && targetSectionId !== 'hero') {
      requestAnimationFrame(() => {
        setTimeout(() => {
          const targetEl = document.getElementById(targetSectionId);
          if (targetEl) {
            const headerOffset = 90;
            const targetTop = Math.max(0, targetEl.getBoundingClientRect().top + window.scrollY - headerOffset);
            window.scrollTo({ top: targetTop, behavior: scrollBehavior });
            // Reveal target section and nearby elements immediately on jump
            const block = targetEl.closest('.fade-in-element') || targetEl;
            block.classList.add('is-visible');
            if (activePanel) {
              activePanel.querySelectorAll('.fade-in-element').forEach((el) => {
                if (el.getBoundingClientRect().top < window.innerHeight + 200) {
                  el.classList.add('is-visible');
                }
              });
            }
            if (highlightTarget && !prefersReducedMotion()) {
              targetEl.classList.remove('card-anchor-highlight');
              void targetEl.offsetWidth;
              targetEl.classList.add('card-anchor-highlight');
            }
          }
        }, 60);
      });
    } else {
      window.scrollTo({ top: 0, behavior: scrollBehavior });
    }
  }
}

function handleHash(hashString, shouldScroll = true) {
  const cleanHash = (hashString || '').replace(/^#/, '').trim().toLowerCase();

  if (!cleanHash) {
    switchTab('about', null, false, false);
    return;
  }

  if (SECTION_TO_TAB_MAP[cleanHash]) {
    const { tab, section, highlight } = SECTION_TO_TAB_MAP[cleanHash];
    switchTab(tab, section, shouldScroll, Boolean(highlight));
  } else if (TAB_DEFINITIONS.includes(cleanHash)) {
    switchTab(cleanHash, null, shouldScroll, false);
  } else {
    switchTab('about', null, false, false);
  }
}

function initTabNavigation() {
  const tablist = document.getElementById('navMenu');
  if (!tablist) return;

  const tabs = Array.from(tablist.querySelectorAll('[role="tab"]'));

  tabs.forEach((tab) => {
    tab.addEventListener('click', (e) => {
      const href = tab.getAttribute('href');
      if (href && href.startsWith('#')) {
        e.preventDefault();
        const tabName = tab.getAttribute('data-tab') || href.substring(1);
        if (window.location.hash !== `#${tabName}`) {
          window.location.hash = `#${tabName}`;
        } else {
          handleHash(tabName, true);
        }
      }
    });
  });

  tablist.addEventListener('keydown', (e) => {
    const currentTab = document.activeElement;
    const currentIndex = tabs.indexOf(currentTab);
    if (currentIndex === -1) return;

    let targetIndex = null;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') {
      e.preventDefault();
      targetIndex = (currentIndex + 1) % tabs.length;
    } else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') {
      e.preventDefault();
      targetIndex = (currentIndex - 1 + tabs.length) % tabs.length;
    } else if (e.key === 'Home') {
      e.preventDefault();
      targetIndex = 0;
    } else if (e.key === 'End') {
      e.preventDefault();
      targetIndex = tabs.length - 1;
    }

    if (targetIndex !== null) {
      const targetTab = tabs[targetIndex];
      targetTab.focus();
      const tabName = targetTab.getAttribute('data-tab');
      if (tabName) {
        window.location.hash = `#${tabName}`;
      }
    }
  });

  window.addEventListener('hashchange', () => {
    handleHash(window.location.hash, true);
  });
}

function initInternalLinks() {
  document.addEventListener('click', (e) => {
    const anchor = e.target.closest('a[href^="#"]');
    if (!anchor) return;
    if (anchor.getAttribute('role') === 'tab') return;

    const href = anchor.getAttribute('href');
    if (!href || href === '#' || href === '#!') return;

    const targetId = href.substring(1).toLowerCase();

    if (SECTION_TO_TAB_MAP[targetId] || TAB_DEFINITIONS.includes(targetId)) {
      e.preventDefault();
      if (window.location.hash !== href) {
        window.location.hash = href;
      } else {
        handleHash(targetId, true);
      }
    }
  });
}

function initMobileMenu() {
  const btn = document.getElementById('mobileMenuBtn');
  const menu = document.getElementById('navMenu');
  if (!btn || !menu) return;

  btn.addEventListener('click', () => {
    const isOpen = menu.classList.toggle('is-open');
    btn.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
  });
}

// ==========================================================================
// Recruiter View (30s) Modal with Focus Trap & Esc Support
// ==========================================================================
function initRecruiterModal() {
  const modal = document.getElementById('recruiterModal');
  const openBtn = document.getElementById('recruiterViewBtn');
  const closeBtn = document.getElementById('recruiterCloseBtn');
  const backdrop = document.getElementById('recruiterBackdrop');
  if (!modal || !openBtn) return;

  let previousFocus = null;

  function getFocusable() {
    return Array.from(
      modal.querySelectorAll('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])')
    ).filter((el) => el.offsetParent !== null);
  }

  function openModal() {
    previousFocus = (document.activeElement && document.activeElement !== document.body)
      ? document.activeElement
      : openBtn;
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus();
    } else {
      openBtn.focus();
    }
  }

  openBtn.addEventListener('click', openModal);
  if (closeBtn) closeBtn.addEventListener('click', closeModal);
  if (backdrop) backdrop.addEventListener('click', closeModal);

  document.addEventListener('keydown', (e) => {
    if (!modal.classList.contains('active')) return;

    if (e.key === 'Escape') {
      e.preventDefault();
      closeModal();
      return;
    }

    if (e.key === 'Tab') {
      const focusable = getFocusable();
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];

      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }
  });
}

// ==========================================================================
// Easter Egg (Type "belen" or 5 clicks on Logo) -> Canvas Confetti + Toast
// ==========================================================================
function launchConfetti() {
  if (prefersReducedMotion()) return;
  const canvas = document.getElementById('easterConfettiCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const dpr = window.devicePixelRatio || 1;
  const width = window.innerWidth;
  const height = window.innerHeight;
  canvas.width = width * dpr;
  canvas.height = height * dpr;
  ctx.scale(dpr, dpr);

  const colors = ['#F8D7E3', '#D7EAF8', '#E3F8D7', '#E8DFF5', '#3B82F6', '#EC4899', '#10B981'];
  const particles = Array.from({ length: 75 }, () => ({
    x: Math.random() * width,
    y: -15 - Math.random() * 140,
    w: 6 + Math.random() * 6,
    h: 4 + Math.random() * 5,
    vx: (Math.random() - 0.5) * 3.5,
    vy: 2.5 + Math.random() * 4.2,
    rot: Math.random() * Math.PI * 2,
    vRot: (Math.random() - 0.5) * 0.16,
    color: colors[Math.floor(Math.random() * colors.length)],
    alpha: 1
  }));

  const duration = 2600;
  const start = performance.now();

  function draw(now) {
    const elapsed = now - start;
    ctx.clearRect(0, 0, width, height);

    particles.forEach((p) => {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.06;
      p.rot += p.vRot;
      if (elapsed > duration - 700) {
        p.alpha = Math.max(0, 1 - (elapsed - (duration - 700)) / 700);
      }

      ctx.save();
      ctx.globalAlpha = p.alpha;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    });

    if (elapsed < duration) {
      requestAnimationFrame(draw);
    } else {
      ctx.clearRect(0, 0, width, height);
    }
  }

  requestAnimationFrame(draw);
}

function initEasterEgg() {
  const toast = document.getElementById('easterToast');
  const closeBtn = document.getElementById('easterToastClose');
  const brandLink = document.getElementById('navBrand');
  if (!toast) return;

  let hideTimer = null;

  function triggerEasterEgg() {
    launchConfetti();
    toast.removeAttribute('hidden');
    if (hideTimer) clearTimeout(hideTimer);
    hideTimer = setTimeout(() => {
      toast.setAttribute('hidden', '');
    }, 8500);
  }

  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      toast.setAttribute('hidden', '');
      if (hideTimer) clearTimeout(hideTimer);
    });
  }

  // Trigger 1: 5 quick clicks on the logo
  if (brandLink) {
    let clickCount = 0;
    let lastClickTime = 0;
    brandLink.addEventListener('click', () => {
      const now = Date.now();
      if (now - lastClickTime > 2500) {
        clickCount = 0;
      }
      lastClickTime = now;
      clickCount++;
      if (clickCount >= 5) {
        clickCount = 0;
        triggerEasterEgg();
      }
    });
  }

  // Trigger 2: Typing "belen" anywhere outside inputs/widgets
  let keyBuffer = '';
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || e.key.length !== 1) return;

    const path = typeof e.composedPath === 'function' ? e.composedPath() : [e.target];
    const isTypingField = path.some((el) => {
      if (!el || !el.tagName) return false;
      const tag = el.tagName.toUpperCase();
      return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
    });
    if (isTypingField) return;

    const ch = e.key.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    keyBuffer = (keyBuffer + ch).slice(-10);
    if (keyBuffer.endsWith('belen')) {
      keyBuffer = '';
      triggerEasterEgg();
    }
  });
}

// ==========================================================================
// Image Lightbox Viewer
// ==========================================================================
function initLightbox() {
  const modal = document.getElementById('imageLightbox');
  if (!modal) return;
  const imgEl = document.getElementById('lightboxImg');
  const capEl = document.getElementById('lightboxCaption');
  const closeBtn = document.getElementById('lightboxCloseBtn');
  const backdrop = document.getElementById('lightboxBackdrop');

  function openLightbox(src, alt, caption) {
    if (!imgEl) return;
    imgEl.src = src;
    imgEl.alt = alt || '';
    if (capEl) capEl.textContent = caption || alt || '';
    modal.classList.add('active');
    modal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    closeBtn?.focus();
  }

  function closeLightbox() {
    modal.classList.remove('active');
    modal.setAttribute('aria-hidden', 'true');
    document.body.style.overflow = '';
    if (imgEl) imgEl.src = '';
  }

  document.querySelectorAll('.photo-clickable').forEach((wrapper) => {
    wrapper.addEventListener('click', (e) => {
      if (e.target.tagName === 'A' || e.target.closest('a')) return;
      const img = wrapper.querySelector('img');
      if (!img) return;
      const caption = wrapper.querySelector('.card-photo-caption span')?.textContent || img.alt;
      const fullSrc = wrapper.dataset.fullSrc || img.src;
      openLightbox(fullSrc, img.alt, caption);
    });

    wrapper.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        const img = wrapper.querySelector('img');
        if (!img) return;
        const caption = wrapper.querySelector('.card-photo-caption span')?.textContent || img.alt;
        const fullSrc = wrapper.dataset.fullSrc || img.src;
        openLightbox(fullSrc, img.alt, caption);
      }
    });
  });

  closeBtn?.addEventListener('click', closeLightbox);
  backdrop?.addEventListener('click', closeLightbox);
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && modal.classList.contains('active')) {
      closeLightbox();
    }
  });
}

// ==========================================================================
// Sliding Nav Tab Indicator
// ==========================================================================
function updateNavTabIndicator() {
  const nav = document.getElementById('navMenu');
  const indicator = document.getElementById('navTabIndicator');
  if (!nav || !indicator) return;

  if (window.innerWidth <= 1100) {
    indicator.style.opacity = '0';
    return;
  }

  const activeTab = nav.querySelector('.nav-link.active');
  if (!activeTab) {
    indicator.style.opacity = '0';
    return;
  }

  indicator.style.opacity = '1';
  indicator.style.width = `${activeTab.offsetWidth}px`;
  indicator.style.transform = `translateX(${activeTab.offsetLeft}px)`;
}

// ==========================================================================
// Hero Live Data Network Canvas (Desktop interactive, static/off mobile & RM)
// ==========================================================================
function initHeroNetworkCanvas() {
  const canvas = document.getElementById('heroNetworkCanvas');
  const hero = document.getElementById('hero');
  if (!canvas || !hero) return;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const isDesktop = () => window.innerWidth > 768 && window.matchMedia('(hover: hover)').matches;
  let width = 0;
  let height = 0;
  let nodes = [];
  const mouse = { x: -9999, y: -9999, active: false };
  let animFrameId = null;

  function resizeCanvas() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    width = hero.clientWidth;
    height = hero.clientHeight;
    canvas.width = width * dpr;
    canvas.height = height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const count = isDesktop() ? 28 : 16;
    nodes = Array.from({ length: count }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      vx: (Math.random() - 0.5) * 0.28,
      vy: (Math.random() - 0.5) * 0.28,
      r: 1.8 + Math.random() * 1.6
    }));
  }

  function drawFrame(animate) {
    if (!width || !height) return;
    ctx.clearRect(0, 0, width, height);

    const isDark = document.documentElement.getAttribute('data-theme') === 'dark';
    const nodeColor = isDark ? 'rgba(96, 165, 250, 0.34)' : 'rgba(59, 130, 246, 0.24)';
    const lineRgb = isDark ? '147, 197, 253' : '59, 130, 246';
    const maxDist = 145;

    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (animate) {
        if (mouse.active) {
          const dxM = mouse.x - n.x;
          const dyM = mouse.y - n.y;
          const distM = Math.hypot(dxM, dyM);
          if (distM > 1 && distM < 150) {
            n.x += (dxM / distM) * 0.28;
            n.y += (dyM / distM) * 0.28;
          }
        }
        n.x += n.vx;
        n.y += n.vy;
        if (n.x < 0 || n.x > width) n.vx *= -1;
        if (n.y < 0 || n.y > height) n.vy *= -1;
      }

      for (let j = i + 1; j < nodes.length; j++) {
        const m = nodes[j];
        const dist = Math.hypot(n.x - m.x, n.y - m.y);
        if (dist < maxDist) {
          const alpha = (1 - dist / maxDist) * (isDark ? 0.18 : 0.14);
          ctx.strokeStyle = `rgba(${lineRgb}, ${alpha.toFixed(3)})`;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(n.x, n.y);
          ctx.lineTo(m.x, m.y);
          ctx.stroke();
        }
      }

      ctx.fillStyle = nodeColor;
      ctx.beginPath();
      ctx.arc(n.x, n.y, n.r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function loop() {
    const aboutPanel = document.getElementById('tabpanel-about');
    const isAboutVisible = aboutPanel && !aboutPanel.hasAttribute('hidden');
    if (isAboutVisible && isDesktop() && !prefersReducedMotion()) {
      drawFrame(true);
    }
    animFrameId = requestAnimationFrame(loop);
  }

  resizeCanvas();
  drawFrame(false);

  window.addEventListener('resize', () => {
    resizeCanvas();
    drawFrame(false);
  });

  if (window.matchMedia('(hover: hover)').matches) {
    hero.addEventListener('mousemove', (e) => {
      const rect = hero.getBoundingClientRect();
      mouse.x = e.clientX - rect.left;
      mouse.y = e.clientY - rect.top;
      mouse.active = true;
    });
    hero.addEventListener('mouseleave', () => {
      mouse.active = false;
    });
  }

  if (isDesktop() && !prefersReducedMotion() && !animFrameId) {
    animFrameId = requestAnimationFrame(loop);
  }
}

// ==========================================================================
// Hero Video 3D Tilt & Big Play Button
// ==========================================================================
function initHeroVideoCard() {
  const card = document.getElementById('heroVideoCard');
  const video = document.getElementById('video-about');
  const playBtn = document.getElementById('heroVideoPlayBtn');

  if (playBtn && video) {
    playBtn.addEventListener('click', () => {
      try {
        video.play();
      } catch (_) {}
      playBtn.classList.add('is-hidden');
    });

    video.addEventListener('play', () => {
      playBtn.classList.add('is-hidden');
    });
  }

  if (card && window.matchMedia('(hover: hover) and (pointer: fine)').matches) {
    card.addEventListener('mousemove', (e) => {
      if (prefersReducedMotion()) return;
      const rect = card.getBoundingClientRect();
      const x = (e.clientX - rect.left) / rect.width;
      const y = (e.clientY - rect.top) / rect.height;
      const rotY = (x - 0.5) * 7;
      const rotX = (0.5 - y) * 6;
      card.style.setProperty('--tilt-x', `${(x * 100).toFixed(1)}%`);
      card.style.setProperty('--tilt-y', `${(y * 100).toFixed(1)}%`);
      card.style.transform = `perspective(900px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) translateY(-2px)`;
    });

    card.addEventListener('mouseleave', () => {
      card.style.transform = '';
    });
  }
}

// ==========================================================================
// Flip Stat Cards (Tap mobile / Keyboard / Hover desktop)
// ==========================================================================
function initFlipCards() {
  document.querySelectorAll('.stat-flip-card').forEach((card) => {
    card.addEventListener('click', (e) => {
      if (e.target.closest('a')) return;
      const nextState = !card.classList.contains('is-flipped');
      card.classList.toggle('is-flipped', nextState);
      card.setAttribute('aria-pressed', nextState ? 'true' : 'false');
    });

    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        if (e.target.closest('a')) return;
        e.preventDefault();
        const nextState = !card.classList.contains('is-flipped');
        card.classList.toggle('is-flipped', nextState);
        card.setAttribute('aria-pressed', nextState ? 'true' : 'false');
      }
    });
  });
}

// ==========================================================================
// Business <-> Data Spectrum Slider
// ==========================================================================
function updateSpectrumView() {
  const slider = document.getElementById('spectrumSlider');
  const badge = document.getElementById('spectrumSweetBadge');
  const bizCol = document.getElementById('spectrumBusinessCol');
  const dataCol = document.getElementById('spectrumDataCol');
  if (!slider || !badge || !bizCol || !dataCol) return;

  const val = parseInt(slider.value, 10);
  const t = translations[currentLang]?.about || {};

  if (val < 35) {
    badge.textContent = t.spectrumBizFocus || 'Strategy & Finance focus';
    badge.classList.remove('is-sweetspot');
    bizCol.classList.add('is-active');
    bizCol.classList.remove('is-dimmed');
    dataCol.classList.remove('is-active');
    dataCol.classList.add('is-dimmed');
  } else if (val > 65) {
    badge.textContent = t.spectrumDataFocus || 'Data, ML & Cloud focus';
    badge.classList.remove('is-sweetspot');
    dataCol.classList.add('is-active');
    dataCol.classList.remove('is-dimmed');
    bizCol.classList.remove('is-active');
    bizCol.classList.add('is-dimmed');
  } else {
    badge.textContent = t.spectrumSweetSpot || 'The sweet spot: where I work best';
    badge.classList.add('is-sweetspot');
    bizCol.classList.add('is-active');
    bizCol.classList.remove('is-dimmed');
    dataCol.classList.add('is-active');
    dataCol.classList.remove('is-dimmed');
  }
}

function initSpectrumSlider() {
  const slider = document.getElementById('spectrumSlider');
  const leftBtn = document.getElementById('spectrumLeftBtn');
  const rightBtn = document.getElementById('spectrumRightBtn');
  if (!slider) return;

  slider.addEventListener('input', updateSpectrumView);
  leftBtn?.addEventListener('click', () => {
    slider.value = '15';
    updateSpectrumView();
  });
  rightBtn?.addEventListener('click', () => {
    slider.value = '85';
    updateSpectrumView();
  });

  updateSpectrumView();
}

// ==========================================================================
// Interactive "My Journey" (Carousel + Europe SVG Map + Character SVG)
// ==========================================================================
function renderJourneyStage(index, animate = true) {
  const stages = translations[currentLang]?.journey?.stages;
  if (!stages || !stages.length) return;

  journeyIndex = ((index % stages.length) + stages.length) % stages.length;
  const stage = stages[journeyIndex];

  const periodEl = document.getElementById('journeyPeriod');
  const counterEl = document.getElementById('journeyCounter');
  const titleEl = document.getElementById('journeyStageTitle');
  const placeEl = document.getElementById('journeyStagePlace');
  const descEl = document.getElementById('journeyStageDesc');
  const linkEl = document.getElementById('journeySeeMore');
  const slideBody = document.getElementById('journeySlideBody');
  const charStage = document.getElementById('journeyCharStage');
  const charCap = document.getElementById('journeyCharCaption');

  const applyContent = () => {
    if (periodEl) periodEl.textContent = stage.period;
    if (counterEl) counterEl.textContent = `${journeyIndex + 1} / ${stages.length}`;
    if (titleEl) titleEl.textContent = stage.title;
    if (placeEl) placeEl.textContent = stage.place;
    if (descEl) descEl.textContent = stage.desc;
    if (charCap) charCap.textContent = stage.charLabel;
    if (linkEl) linkEl.setAttribute('href', stage.href);
  };

  if (animate && slideBody && !prefersReducedMotion()) {
    slideBody.classList.add('is-switching');
    setTimeout(() => {
      applyContent();
      slideBody.classList.remove('is-switching');
    }, 150);
  } else {
    applyContent();
  }

  // Dots
  document.querySelectorAll('#journeyDots .journey-dot').forEach((dot, idx) => {
    dot.classList.toggle('is-active', idx === journeyIndex);
  });

  // Character height & accessory
  if (charStage) charStage.setAttribute('data-stage', String(journeyIndex));
  const accMap = {
    backpack: 'accBackpack',
    folder: 'accFolder',
    suitcase: 'accSuitcase',
    laptop: 'accLaptop',
    mic: 'accMic',
    chart: 'accChart',
    briefcase: 'accBriefcase'
  };
  Object.values(accMap).forEach((id) => {
    document.getElementById(id)?.classList.remove('is-visible');
  });
  if (accMap[stage.acc]) {
    document.getElementById(accMap[stage.acc])?.classList.add('is-visible');
  }

  // SVG Europe Map cities & dashed route lines
  const madridEl = document.getElementById('mapCityMadrid');
  const kremsEl = document.getElementById('mapCityKrems');
  const londonEl = document.getElementById('mapCityLondon');
  [madridEl, kremsEl, londonEl].forEach((el) => {
    el?.classList.remove('is-active', 'is-future-active');
  });

  if (stage.city === 'future-both') {
    madridEl?.classList.add('is-active', 'is-future-active');
    londonEl?.classList.add('is-active', 'is-future-active');
  } else {
    const cityMap = { madrid: madridEl, krems: kremsEl, london: londonEl };
    cityMap[stage.city]?.classList.add('is-active');
  }

  const routeMap = {
    'madrid-krems': 'routeMadridKrems',
    'krems-madrid': 'routeKremsMadrid',
    'madrid-london': 'routeMadridLondon'
  };
  Object.values(routeMap).forEach((id) => {
    document.getElementById(id)?.classList.remove('is-visible');
  });
  if (routeMap[stage.route]) {
    document.getElementById(routeMap[stage.route])?.classList.add('is-visible');
  }
}

function initJourney() {
  const shell = document.getElementById('journeyShell');
  const prevBtn = document.getElementById('journeyPrevBtn');
  const nextBtn = document.getElementById('journeyNextBtn');
  const dotsWrap = document.getElementById('journeyDots');
  if (!shell) return;

  prevBtn?.addEventListener('click', () => renderJourneyStage(journeyIndex - 1, true));
  nextBtn?.addEventListener('click', () => renderJourneyStage(journeyIndex + 1, true));

  dotsWrap?.addEventListener('click', (e) => {
    const dot = e.target.closest('.journey-dot');
    if (!dot) return;
    const step = parseInt(dot.getAttribute('data-step') || '0', 10);
    renderJourneyStage(step, true);
  });

  shell.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      renderJourneyStage(journeyIndex + 1, true);
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      renderJourneyStage(journeyIndex - 1, true);
    }
  });

  // Mobile Swipe Gesture
  let touchStartX = null;
  let touchStartY = null;
  shell.addEventListener('touchstart', (e) => {
    if (e.touches.length !== 1) return;
    touchStartX = e.touches[0].clientX;
    touchStartY = e.touches[0].clientY;
  }, { passive: true });

  shell.addEventListener('touchend', (e) => {
    if (touchStartX === null || e.changedTouches.length !== 1) return;
    const dx = e.changedTouches[0].clientX - touchStartX;
    const dy = e.changedTouches[0].clientY - touchStartY;
    touchStartX = null;
    touchStartY = null;
    if (Math.abs(dx) > 40 && Math.abs(dx) > Math.abs(dy) * 1.2) {
      if (dx < 0) renderJourneyStage(journeyIndex + 1, true);
      else renderJourneyStage(journeyIndex - 1, true);
    }
  }, { passive: true });

  renderJourneyStage(0, false);
}

// ==========================================================================
// Desktop Spotlight Hover Effect
// ==========================================================================
function initSpotlightCards() {
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return;

  document.querySelectorAll('.spotlight-card').forEach((card) => {
    card.addEventListener('mousemove', (e) => {
      if (prefersReducedMotion()) return;
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--spot-x', `${e.clientX - rect.left}px`);
      card.style.setProperty('--spot-y', `${e.clientY - rect.top}px`);
    });
  });
}

// ==========================================================================
// ML Terminal Type-on-Scroll (Predicting Student GPA)
// ==========================================================================
function refreshMlTerminalText() {
  const l1 = document.getElementById('termLine1');
  const l2 = document.getElementById('termLine2');
  const p2 = translations[currentLang]?.projects?.p2;
  if (!l1 || !l2 || !p2) return;
  if (mlTerminalTyped || prefersReducedMotion()) {
    l1.textContent = p2.termLine1;
    l2.textContent = p2.termLine2;
  }
}

function animateMlTerminal() {
  if (mlTerminalTyped) return;
  const l1 = document.getElementById('termLine1');
  const l2 = document.getElementById('termLine2');
  const p2 = translations[currentLang]?.projects?.p2;
  if (!l1 || !l2 || !p2) return;

  mlTerminalTyped = true;
  if (prefersReducedMotion()) {
    l1.textContent = p2.termLine1;
    l2.textContent = p2.termLine2;
    return;
  }

  const text1 = p2.termLine1;
  const text2 = p2.termLine2;
  l1.textContent = '';
  l2.textContent = '';

  let i = 0;
  function typeFirst() {
    if (i <= text1.length) {
      l1.textContent = text1.slice(0, i++);
      setTimeout(typeFirst, 26);
    } else {
      let j = 0;
      function typeSecond() {
        if (j <= text2.length) {
          l2.textContent = text2.slice(0, j++);
          setTimeout(typeSecond, 24);
        }
      }
      setTimeout(typeSecond, 140);
    }
  }
  typeFirst();
}

function triggerMlTerminalIfVisible() {
  const term = document.getElementById('mlTerminal');
  if (!term || mlTerminalTyped) return;
  const rect = term.getBoundingClientRect();
  if (rect.top < window.innerHeight + 40 && rect.bottom > 0) {
    animateMlTerminal();
  }
}

function initMlTerminal() {
  const term = document.getElementById('mlTerminal');
  if (!term) return;
  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    animateMlTerminal();
    return;
  }
  const obs = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        animateMlTerminal();
        observer.unobserve(term);
      }
    });
  }, { threshold: 0.25 });
  obs.observe(term);
}

// ==========================================================================
// Recommendation Quote Highlights on Scroll
// ==========================================================================
function triggerRecommendationHighlightIfVisible() {
  const card = document.getElementById('recommendationCard');
  if (!card) return;
  const rect = card.getBoundingClientRect();
  if (rect.top < window.innerHeight * 0.92 && rect.bottom > 0) {
    card.classList.add('is-quote-highlighted');
  }
}

function initRecommendationHighlights() {
  const card = document.getElementById('recommendationCard');
  if (!card) return;
  if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
    card.classList.add('is-quote-highlighted');
    return;
  }
  const obs = new IntersectionObserver((entries, observer) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        card.classList.add('is-quote-highlighted');
        observer.unobserve(card);
      }
    });
  }, { threshold: 0.2 });
  obs.observe(card);
}

// ==========================================================================
// Contact Enhancements: Self-Calculating Countdown + Copy Email
// ==========================================================================
function updateAvailabilityCountdown() {
  const textEl = document.getElementById('availabilityCountdownText');
  if (!textEl) return;

  const now = new Date();
  const monthsRemaining = (2027 - now.getFullYear()) * 12 + (5 - now.getMonth());
  const c = translations[currentLang]?.contact || {};

  if (monthsRemaining <= 0) {
    textEl.textContent = c.countdownNow || 'Available now · June 2027';
  } else if (monthsRemaining === 1) {
    textEl.textContent = `1 ${c.countdownSingle || "month until I'm available · June 2027"}`;
  } else {
    const prefix = currentLang === 'es' ? `Faltan ${monthsRemaining} ` : `${monthsRemaining} `;
    textEl.textContent = `${prefix}${c.countdownPlural || "months until I'm available · June 2027"}`;
  }
}

function initContactEnhancements() {
  updateAvailabilityCountdown();

  const copyBtn = document.getElementById('copyEmailBtn');
  if (!copyBtn) return;

  let resetTimer = null;
  copyBtn.addEventListener('click', async () => {
    const email = 'bcereijosilva@gmail.com';
    let copied = false;
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(email);
        copied = true;
      }
    } catch (_) {}

    if (!copied) {
      try {
        const ta = document.createElement('textarea');
        ta.value = email;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        document.body.removeChild(ta);
        copied = true;
      } catch (_) {}
    }

    if (copied) {
      const c = translations[currentLang]?.contact || {};
      copyBtn.textContent = c.copiedEmail || 'Copied ✓';
      copyBtn.classList.add('is-copied');
      if (resetTimer) clearTimeout(resetTimer);
      resetTimer = setTimeout(() => {
        copyBtn.textContent = translations[currentLang]?.contact?.copyEmail || 'Copy email';
        copyBtn.classList.remove('is-copied');
      }, 2200);
    }
  });
}

// ==========================================================================
// Initialize on DOM Load
// ==========================================================================
document.addEventListener('DOMContentLoaded', () => {
  initThemeToggle();

  const savedLang = safeStorageGet('belen_portfolio_lang') || 'en';
  setLanguage(savedLang);

  initMobileMenu();
  initTabNavigation();
  initInternalLinks();
  initScrollAnimations();
  initCountersAndBars();
  initReadingProgress();
  initSkillFilter();
  initRecruiterModal();
  initEasterEgg();
  initLightbox();

  initHeroNetworkCanvas();
  initHeroVideoCard();
  initFlipCards();
  initSpectrumSlider();
  initJourney();
  initSpotlightCards();
  initMlTerminal();
  initRecommendationHighlights();
  initContactEnhancements();

  window.addEventListener('resize', updateNavTabIndicator, { passive: true });
  handleHash(window.location.hash, false);
  requestAnimationFrame(updateNavTabIndicator);
});
