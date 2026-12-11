import type { OfferingHotspotInfo, ProjectedHotspot, WorldController } from '../types';
import {
  HERITAGE_SECTIONS,
  OFFERING_HOTSPOTS,
  SCENE_CONTENT,
  SNPSU_REFERENCE,
  type HeritageTabSection,
} from '../data/chhathContent';
import type { SacredAudioEngine } from '../audio/sacredAudio';

export interface HudOptions {
  root: HTMLElement;
  world: WorldController;
  audio: SacredAudioEngine;
}

export interface HudController {
  markReady(): void;
  openDrawer(tabId?: HeritageTabSection['id']): void;
  closeDrawer(): void;
  dispose(): void;
}

const ICONS = {
  play: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.14v13.72a1 1 0 0 0 1.52.85l11.02-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z"/></svg>`,
  pause: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="4" width="4.5" height="16" rx="1.4"/><rect x="13.5" y="4" width="4.5" height="16" rx="1.4"/></svg>`,
  flame: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12.2 2.4c.5 3.1-1.3 5.1-2.5 6.8-.9 1.2-1.5 2.4-1.5 3.8a3.8 3.8 0 0 0 7.6 0c0-2.6-1.6-4.7-2.6-6.2-.3-.5-.7-2.6-1-4.4zM4.5 16.5c1.7 3.1 4.6 4.7 7.5 4.7s5.8-1.6 7.5-4.7c-2.2 1.1-4.8 1.6-7.5 1.6s-5.3-.5-7.5-1.6z"/></svg>`,
  book: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/></svg>`,
  prev: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>`,
  next: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 18l6-6-6-6"/></svg>`,
  close: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 6L6 18M6 6l12 12"/></svg>`,
  leaf: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/></svg>`,
  external: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>`,
  sparkle: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2l2.2 6.8L21 11l-6.8 2.2L12 20l-2.2-6.8L3 11l6.8-2.2L12 2z"/></svg>`,
};

const DIYA_MESSAGES = [
  'Your earthen diya drifts gently toward Surya Dev',
  'A prayer of light joins the sacred Ganga current',
  'Deepdaan offered — warmth ripples across the waters',
  'Another flame blooms along the river of devotion',
];

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function createHud({ root, world, audio }: HudOptions): HudController {
  let currentSceneIndex = -1;
  let currentProgress = 0;
  let selectedOfferingId: string | null = null;
  let hoveredOfferingId: string | null = null;
  let drawerOpen = false;
  let activeDrawerTab: HeritageTabSection['id'] = 'significance';
  let swapTimer: number | null = null;
  let toastTimer: number | null = null;
  let diyaToastCycle = 0;

  const offeringMap = new Map<string, OfferingHotspotInfo>(
    OFFERING_HOTSPOTS.map((item) => [item.id, item])
  );

  root.innerHTML = `
    <div class="hud-vignette" aria-hidden="true"></div>

    <!-- Opening Preloader Curtain -->
    <div class="preloader" id="preloader" role="status" aria-live="polite">
      <div class="preloader-crest" aria-hidden="true">
        <svg class="preloader-ring" viewBox="0 0 100 100" fill="none">
          <circle cx="50" cy="50" r="44" stroke="rgba(244,184,96,0.28)" stroke-width="1" stroke-dasharray="3 5"/>
          <circle cx="50" cy="50" r="34" stroke="rgba(255,224,154,0.5)" stroke-width="1" stroke-dasharray="14 8"/>
          <circle cx="50" cy="6" r="2.8" fill="#ffe29e"/>
        </svg>
        <div class="preloader-core"></div>
      </div>
      <div class="preloader-hindi">सूर्य अर्घ्य</div>
      <div class="preloader-sub">Awakening the Sacred River...</div>
    </div>

    <!-- Minimal Top Bar -->
    <header class="hud-topbar">
      <button class="brand-crest" id="btn-home" type="button" title="Return to Prologue">
        <span class="brand-orb" aria-hidden="true"></span>
        <span class="brand-text">
          <span class="brand-hindi">सूर्य अर्घ्य</span>
          <span class="brand-sub">Chhath Puja · 3D Journey</span>
        </span>
      </button>

      <div class="hud-actions">
        <button class="pill-btn" id="btn-autofloat" type="button" aria-pressed="false" title="Toggle Auto-Float Cinema Mode">
          <span class="autofloat-icon">${ICONS.play}</span>
          <span class="btn-label-hide-sm">Auto-Float</span>
        </button>

        <button class="pill-btn" id="btn-sound" type="button" aria-pressed="false" title="Toggle Sacred Tanpura & River Soundscape">
          <span class="sound-bars" aria-hidden="true"><span></span><span></span><span></span></span>
          <span class="btn-label-hide-md" id="sound-label">Sound Off</span>
        </button>

        <button class="diya-cta" id="btn-diya" type="button" title="Float a glowing earthen diya onto the sacred river">
          ${ICONS.flame}
          <span>Float a Diya</span>
          <span class="diya-count" id="diya-count">0</span>
        </button>

        <button class="pill-btn" id="btn-heritage" type="button" aria-expanded="false" aria-controls="heritage-drawer">
          ${ICONS.book}
          <span class="btn-label-hide-sm">Heritage &amp; Science</span>
        </button>
      </div>
    </header>

    <!-- Ephemeral Deepdaan Toast -->
    <div class="diya-toast" id="diya-toast" role="status" aria-live="polite">
      <span class="diya-toast-dot" aria-hidden="true"></span>
      <span id="diya-toast-text"></span>
    </div>

    <!-- Scene 3 Projected 3D Hotspot Pins -->
    <div class="hotspots-layer" id="hotspots-layer" aria-label="Interactive sacred offerings">
      ${OFFERING_HOTSPOTS.map(
        (item) => `
          <button
            type="button"
            class="hotspot-pin"
            data-pin-id="${item.id}"
            aria-label="Inspect ${escapeHtml(item.name)}"
          >
            <span class="hotspot-beacon" aria-hidden="true"></span>
            <span>${escapeHtml(item.name.split(' ')[0])}</span>
          </button>
        `
      ).join('')}
    </div>

    <!-- Floating Scene Narrative Card -->
    <article class="narrative-card align-left" id="narrative-card" aria-live="polite">
      <div class="narrative-inner" id="narrative-inner">
        <div class="narrative-meta">
          <span class="narrative-badge" id="scene-badge"></span>
          <span class="narrative-time" id="scene-time"></span>
        </div>
        <div class="narrative-hindi" id="scene-hindi"></div>
        <h1 class="narrative-title" id="scene-title"></h1>
        <p class="narrative-summary" id="scene-summary"></p>
        <div class="narrative-hint" id="scene-hint">
          ${ICONS.sparkle}
          <span id="scene-hint-text"></span>
        </div>
        <div class="narrative-chips" id="scene-chips"></div>
      </div>
      <div class="narrative-footer">
        <button class="nav-step-btn" id="btn-prev" type="button" aria-label="Previous sacred scene">
          ${ICONS.prev}
          <span>Prev</span>
        </button>
        <span class="narrative-counter" id="scene-counter">01 / 07</span>
        <button class="nav-step-btn" id="btn-next" type="button" aria-label="Next sacred scene">
          <span>Next</span>
          ${ICONS.next}
        </button>
      </div>
    </article>

    <!-- Scene 3 Offering Quick-Select Bar -->
    <div class="offerings-tray" id="offerings-tray" role="toolbar" aria-label="Inspect the six sacred offerings">
      ${OFFERING_HOTSPOTS.map((item) => {
        const shortChip =
          item.id === 'soop'
            ? 'Soop & Daura'
            : item.id === 'thekua'
              ? 'Thekua'
              : item.id === 'ganna'
                ? 'Ganna'
                : item.id === 'coconut'
                  ? 'Coconut'
                  : item.id === 'sindoor'
                    ? 'Sindoor'
                    : 'Diya';
        return `<button type="button" class="offering-chip-btn" data-offering-id="${item.id}">${shortChip}</button>`;
      }).join('')}
    </div>

    <!-- Scene 3 Offering Detail Inspector -->
    <aside class="offering-inspector" id="offering-inspector" aria-live="polite">
      <div class="inspector-header">
        <div>
          <div class="inspector-hindi" id="inspector-hindi"></div>
          <h2 class="inspector-title" id="inspector-title"></h2>
        </div>
        <button type="button" class="inspector-close" id="btn-close-inspector" aria-label="Close offering details">
          ${ICONS.close}
        </button>
      </div>
      <div class="inspector-tagline" id="inspector-tagline"></div>
      <p class="inspector-desc" id="inspector-desc"></p>
      <div class="inspector-eco">
        ${ICONS.leaf}
        <span id="inspector-eco"></span>
      </div>
    </aside>

    <!-- Right-Side Connected Solar Timeline Rail -->
    <nav class="solar-rail" aria-label="Chhath Puja 7-scene journey timeline">
      <div class="solar-rail-inner" id="solar-rail-inner">
        <div class="solar-track" aria-hidden="true">
          <div class="solar-beam" id="solar-beam"></div>
        </div>
        ${SCENE_CONTENT.map(
          (scene) => `
            <button
              type="button"
              class="solar-node"
              data-scene-index="${scene.index}"
              aria-label="${escapeHtml(`${scene.badge}: ${scene.title}`)}"
            >
              <span class="solar-dot"></span>
              <span class="solar-tooltip">
                <span class="solar-tooltip-day">${escapeHtml(scene.badge)}</span>
                <span class="solar-tooltip-title">${escapeHtml(scene.shortLabel)}</span>
              </span>
            </button>
          `
        ).join('')}
      </div>
    </nav>

    <!-- Bottom-Center Scroll Cue -->
    <div class="scroll-cue" id="scroll-cue" aria-hidden="true">
      <span class="scroll-cue-text">Scroll or drag to float through the 4 sacred days</span>
      <span class="scroll-cue-line"></span>
    </div>

    <!-- Heritage & Science Knowledge Drawer -->
    <div class="drawer-backdrop" id="drawer-backdrop" data-scrollable="true" aria-hidden="true"></div>
    <aside
      class="heritage-drawer"
      id="heritage-drawer"
      data-scrollable="true"
      role="dialog"
      aria-modal="true"
      aria-labelledby="drawer-title"
      aria-hidden="true"
    >
      <div class="drawer-header">
        <div class="drawer-header-top">
          <div>
            <div class="drawer-hindi">छठ महापर्व · ज्ञान एवं विज्ञान</div>
            <h2 class="drawer-title" id="drawer-title">Heritage &amp; Science</h2>
          </div>
          <button type="button" class="drawer-close" id="btn-drawer-close" aria-label="Close Heritage & Science drawer">
            ${ICONS.close}
          </button>
        </div>
        <div class="drawer-tabs" role="tablist" aria-label="Heritage topics">
          ${HERITAGE_SECTIONS.map(
            (tab) => `
              <button
                type="button"
                role="tab"
                class="drawer-tab${tab.id === activeDrawerTab ? ' is-active' : ''}"
                data-tab-id="${tab.id}"
                aria-selected="${tab.id === activeDrawerTab ? 'true' : 'false'}"
              >
                ${escapeHtml(tab.label)}
              </button>
            `
          ).join('')}
        </div>
      </div>
      <div class="drawer-body" id="drawer-body" data-scrollable="true"></div>
    </aside>
  `;

  // Element references
  const preloader = root.querySelector<HTMLElement>('#preloader')!;
  const btnHome = root.querySelector<HTMLButtonElement>('#btn-home')!;
  const btnAutoFloat = root.querySelector<HTMLButtonElement>('#btn-autofloat')!;
  const autoFloatIcon = btnAutoFloat.querySelector<HTMLElement>('.autofloat-icon')!;
  const btnSound = root.querySelector<HTMLButtonElement>('#btn-sound')!;
  const soundLabel = root.querySelector<HTMLElement>('#sound-label')!;
  const btnDiya = root.querySelector<HTMLButtonElement>('#btn-diya')!;
  const diyaCountEl = root.querySelector<HTMLElement>('#diya-count')!;
  const btnHeritage = root.querySelector<HTMLButtonElement>('#btn-heritage')!;
  const diyaToast = root.querySelector<HTMLElement>('#diya-toast')!;
  const diyaToastText = root.querySelector<HTMLElement>('#diya-toast-text')!;

  const narrativeCard = root.querySelector<HTMLElement>('#narrative-card')!;
  const sceneBadge = root.querySelector<HTMLElement>('#scene-badge')!;
  const sceneTime = root.querySelector<HTMLElement>('#scene-time')!;
  const sceneHindi = root.querySelector<HTMLElement>('#scene-hindi')!;
  const sceneTitle = root.querySelector<HTMLElement>('#scene-title')!;
  const sceneSummary = root.querySelector<HTMLElement>('#scene-summary')!;
  const sceneHint = root.querySelector<HTMLElement>('#scene-hint')!;
  const sceneHintText = root.querySelector<HTMLElement>('#scene-hint-text')!;
  const sceneChips = root.querySelector<HTMLElement>('#scene-chips')!;
  const sceneCounter = root.querySelector<HTMLElement>('#scene-counter')!;
  const btnPrev = root.querySelector<HTMLButtonElement>('#btn-prev')!;
  const btnNext = root.querySelector<HTMLButtonElement>('#btn-next')!;

  const solarBeam = root.querySelector<HTMLElement>('#solar-beam')!;
  const solarNodes = Array.from(root.querySelectorAll<HTMLButtonElement>('.solar-node'));
  const scrollCue = root.querySelector<HTMLElement>('#scroll-cue')!;

  const offeringsTray = root.querySelector<HTMLElement>('#offerings-tray')!;
  const offeringChips = Array.from(root.querySelectorAll<HTMLButtonElement>('.offering-chip-btn'));
  const pinElements = new Map<string, HTMLButtonElement>();
  root.querySelectorAll<HTMLButtonElement>('.hotspot-pin').forEach((el) => {
    const id = el.dataset.pinId;
    if (id) pinElements.set(id, el);
  });

  const offeringInspector = root.querySelector<HTMLElement>('#offering-inspector')!;
  const inspectorHindi = root.querySelector<HTMLElement>('#inspector-hindi')!;
  const inspectorTitle = root.querySelector<HTMLElement>('#inspector-title')!;
  const inspectorTagline = root.querySelector<HTMLElement>('#inspector-tagline')!;
  const inspectorDesc = root.querySelector<HTMLElement>('#inspector-desc')!;
  const inspectorEco = root.querySelector<HTMLElement>('#inspector-eco')!;
  const btnCloseInspector = root.querySelector<HTMLButtonElement>('#btn-close-inspector')!;

  const drawerBackdrop = root.querySelector<HTMLElement>('#drawer-backdrop')!;
  const heritageDrawer = root.querySelector<HTMLElement>('#heritage-drawer')!;
  const btnDrawerClose = root.querySelector<HTMLButtonElement>('#btn-drawer-close')!;
  const drawerTabs = Array.from(root.querySelectorAll<HTMLButtonElement>('.drawer-tab'));
  const drawerBody = root.querySelector<HTMLElement>('#drawer-body')!;

  function renderDrawerTab(tabId: HeritageTabSection['id']): void {
    activeDrawerTab = tabId;
    const section = HERITAGE_SECTIONS.find((s) => s.id === tabId) ?? HERITAGE_SECTIONS[0];

    drawerTabs.forEach((btn) => {
      const active = btn.dataset.tabId === tabId;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-selected', String(active));
    });

    const snpsuBlock =
      tabId === 'significance'
        ? `
          <a
            class="snpsu-citation"
            href="${SNPSU_REFERENCE.url}"
            target="_blank"
            rel="noopener noreferrer"
          >
            <div class="snpsu-label">${ICONS.sparkle} Curated Cultural Reference · ${escapeHtml(SNPSU_REFERENCE.publisher)}</div>
            <div class="snpsu-title">${escapeHtml(SNPSU_REFERENCE.title)}</div>
            <p class="snpsu-desc">${escapeHtml(SNPSU_REFERENCE.summary)}</p>
            <span class="snpsu-link-row">
              Read full article on snpsu.edu.in ${ICONS.external}
            </span>
          </a>
        `
        : '';

    drawerBody.innerHTML = `
      <div class="drawer-section-hindi">${escapeHtml(section.hindiTitle)}</div>
      <h3 class="drawer-section-heading">${escapeHtml(section.heading)}</h3>
      <p class="drawer-section-intro">${escapeHtml(section.intro)}</p>
      <div class="drawer-cards">
        ${section.items
          .map(
            (item) => `
              <div class="heritage-card">
                <div class="heritage-card-top">
                  <span class="heritage-card-tag">${escapeHtml(item.tag)}</span>
                  ${item.hindi ? `<span class="heritage-card-hindi">${escapeHtml(item.hindi)}</span>` : ''}
                </div>
                <h4 class="heritage-card-title">${escapeHtml(item.title)}</h4>
                <p class="heritage-card-body">${escapeHtml(item.body)}</p>
                ${item.meta ? `<div class="heritage-card-meta">${escapeHtml(item.meta)}</div>` : ''}
              </div>
            `
          )
          .join('')}
      </div>
      ${snpsuBlock}
    `;
    drawerBody.scrollTop = 0;
  }

  function openDrawer(tabId?: HeritageTabSection['id']): void {
    if (tabId) {
      renderDrawerTab(tabId);
    }
    drawerOpen = true;
    drawerBackdrop.classList.add('is-open');
    heritageDrawer.classList.add('is-open');
    heritageDrawer.setAttribute('aria-hidden', 'false');
    btnHeritage.setAttribute('aria-expanded', 'true');
  }

  function closeDrawer(): void {
    drawerOpen = false;
    drawerBackdrop.classList.remove('is-open');
    heritageDrawer.classList.remove('is-open');
    heritageDrawer.setAttribute('aria-hidden', 'true');
    btnHeritage.setAttribute('aria-expanded', 'false');
  }

  function updateAutoFloatUi(): void {
    const active = world.isAutoFloat();
    btnAutoFloat.classList.toggle('is-active', active);
    btnAutoFloat.setAttribute('aria-pressed', String(active));
    autoFloatIcon.innerHTML = active ? ICONS.pause : ICONS.play;
  }

  function updateOfferingUi(): void {
    const isNearOfferings = Math.abs(currentProgress - 0.5) < 0.135;
    offeringsTray.classList.toggle('is-visible', isNearOfferings);

    const activeId = selectedOfferingId ?? hoveredOfferingId;

    offeringChips.forEach((chip) => {
      chip.classList.toggle('is-active', chip.dataset.offeringId === activeId);
    });
    pinElements.forEach((pin, id) => {
      pin.classList.toggle('is-active', id === activeId);
    });

    if (isNearOfferings && activeId && offeringMap.has(activeId)) {
      const info = offeringMap.get(activeId)!;
      inspectorHindi.textContent = info.hindiName;
      inspectorTitle.textContent = info.name;
      inspectorTagline.textContent = info.tagline;
      inspectorDesc.textContent = info.description;
      inspectorEco.textContent = info.ecoNote;
      offeringInspector.classList.add('is-visible');
    } else {
      offeringInspector.classList.remove('is-visible');
    }
  }

  function applySceneContent(index: number, animate: boolean): void {
    const clamped = Math.max(0, Math.min(SCENE_CONTENT.length - 1, index));
    const scene = SCENE_CONTENT[clamped];

    const writeFields = (): void => {
      narrativeCard.style.setProperty('--scene-accent', scene.accentColor);
      narrativeCard.classList.toggle('align-left', scene.align === 'left');
      narrativeCard.classList.toggle('align-right', scene.align === 'right');
      narrativeCard.classList.toggle('scene-offerings', scene.id === 'offerings');

      sceneBadge.textContent = scene.badge;
      sceneTime.textContent = scene.timeOfDay;
      sceneHindi.textContent = scene.hindiSubtitle;
      sceneTitle.textContent = scene.title;
      sceneSummary.textContent = scene.summary;

      if (scene.interactiveHint) {
        sceneHintText.textContent = scene.interactiveHint;
        sceneHint.classList.add('is-visible');
      } else {
        sceneHint.classList.remove('is-visible');
      }

      sceneChips.innerHTML = scene.highlights
        .map((h) => `<span class="narrative-chip">${escapeHtml(h)}</span>`)
        .join('');

      sceneCounter.textContent = `0${clamped + 1} / 0${SCENE_CONTENT.length}`;
      btnPrev.disabled = clamped === 0;
      btnNext.disabled = clamped === SCENE_CONTENT.length - 1;
    };

    if (!animate) {
      writeFields();
      return;
    }

    if (swapTimer !== null) {
      window.clearTimeout(swapTimer);
    }
    narrativeCard.classList.add('is-swapping');
    swapTimer = window.setTimeout(() => {
      writeFields();
      narrativeCard.classList.remove('is-swapping');
      swapTimer = null;
    }, 170);
  }

  function showDiyaToast(): void {
    const msg = DIYA_MESSAGES[diyaToastCycle % DIYA_MESSAGES.length];
    diyaToastCycle += 1;
    diyaToastText.textContent = msg;
    diyaToast.classList.add('is-visible');

    if (toastTimer !== null) {
      window.clearTimeout(toastTimer);
    }
    toastTimer = window.setTimeout(() => {
      diyaToast.classList.remove('is-visible');
      toastTimer = null;
    }, 2600);
  }

  // Wire UI Events
  const onHomeClick = (): void => {
    world.setAutoFloat(false);
    updateAutoFloatUi();
    world.goToScene(0);
  };

  const onAutoFloatClick = (): void => {
    const next = !world.isAutoFloat();
    if (next && currentProgress >= 0.985) {
      world.setTargetProgress(0);
    }
    world.setAutoFloat(next);
    updateAutoFloatUi();
  };

  const onSoundClick = (): void => {
    const enabled = audio.toggle();
    btnSound.classList.toggle('is-active', enabled);
    btnSound.setAttribute('aria-pressed', String(enabled));
    soundLabel.textContent = enabled ? 'Sound On' : 'Sound Off';
  };

  const onDiyaClick = (): void => {
    const total = world.spawnFloatingDiya();
    diyaCountEl.textContent = String(total);
    diyaCountEl.classList.remove('is-bumped');
    // Reflow to re-trigger subtle scale pop
    void diyaCountEl.offsetWidth;
    diyaCountEl.classList.add('is-bumped');
    window.setTimeout(() => diyaCountEl.classList.remove('is-bumped'), 260);
    audio.playDiyaChime();
    showDiyaToast();
  };

  const onHeritageClick = (): void => {
    if (drawerOpen) {
      closeDrawer();
    } else {
      openDrawer();
    }
  };

  const onPrevClick = (): void => {
    world.setAutoFloat(false);
    updateAutoFloatUi();
    world.goToScene(Math.max(0, currentSceneIndex - 1));
  };

  const onNextClick = (): void => {
    world.setAutoFloat(false);
    updateAutoFloatUi();
    world.goToScene(Math.min(SCENE_CONTENT.length - 1, currentSceneIndex + 1));
  };

  const onCloseInspector = (): void => {
    selectedOfferingId = null;
    hoveredOfferingId = null;
    world.setHighlightedOffering(null);
    updateOfferingUi();
  };

  const onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === 'Escape') {
      if (drawerOpen) {
        closeDrawer();
      } else if (selectedOfferingId) {
        onCloseInspector();
      }
    }
  };

  btnHome.addEventListener('click', onHomeClick);
  btnAutoFloat.addEventListener('click', onAutoFloatClick);
  btnSound.addEventListener('click', onSoundClick);
  btnDiya.addEventListener('click', onDiyaClick);
  btnHeritage.addEventListener('click', onHeritageClick);
  btnPrev.addEventListener('click', onPrevClick);
  btnNext.addEventListener('click', onNextClick);
  btnCloseInspector.addEventListener('click', onCloseInspector);
  drawerBackdrop.addEventListener('click', closeDrawer);
  btnDrawerClose.addEventListener('click', closeDrawer);
  window.addEventListener('keydown', onKeyDown);

  solarNodes.forEach((node) => {
    node.addEventListener('click', () => {
      const idx = Number(node.dataset.sceneIndex ?? 0);
      world.setAutoFloat(false);
      updateAutoFloatUi();
      world.goToScene(idx);
    });
  });

  drawerTabs.forEach((tab) => {
    tab.addEventListener('click', () => {
      const id = tab.dataset.tabId as HeritageTabSection['id'] | undefined;
      if (id) renderDrawerTab(id);
    });
  });

  const selectOffering = (id: string): void => {
    selectedOfferingId = selectedOfferingId === id ? null : id;
    world.setHighlightedOffering(selectedOfferingId);
    audio.playChime(selectedOfferingId ? 440 : 329.63, 0.11);
    updateOfferingUi();
  };

  offeringChips.forEach((chip) => {
    const id = chip.dataset.offeringId;
    if (!id) return;
    chip.addEventListener('click', () => selectOffering(id));
    chip.addEventListener('mouseenter', () => {
      hoveredOfferingId = id;
      if (!selectedOfferingId) world.setHighlightedOffering(id);
      updateOfferingUi();
    });
    chip.addEventListener('mouseleave', () => {
      if (hoveredOfferingId === id) hoveredOfferingId = null;
      world.setHighlightedOffering(selectedOfferingId);
      updateOfferingUi();
    });
  });

  pinElements.forEach((pin, id) => {
    pin.addEventListener('click', () => selectOffering(id));
    pin.addEventListener('mouseenter', () => {
      hoveredOfferingId = id;
      if (!selectedOfferingId) world.setHighlightedOffering(id);
      updateOfferingUi();
    });
    pin.addEventListener('mouseleave', () => {
      if (hoveredOfferingId === id) hoveredOfferingId = null;
      world.setHighlightedOffering(selectedOfferingId);
      updateOfferingUi();
    });
  });

  // Subscribe to WorldController callbacks
  world.onProgressChange((progress: number, activeIndex: number) => {
    currentProgress = progress;

    // Update solar timeline beam
    const pct = Math.max(0, Math.min(100, progress * 100));
    solarBeam.style.setProperty('--progress-pct', `${pct.toFixed(2)}%`);

    solarNodes.forEach((node, idx) => {
      const nodeProgress = idx / (SCENE_CONTENT.length - 1);
      node.classList.toggle('is-active', idx === activeIndex);
      node.classList.toggle('is-passed', progress >= nodeProgress - 0.015);
    });

    // Sync Auto-Float button state if engine auto-paused (e.g., on manual scroll or reaching end)
    updateAutoFloatUi();

    // Fade scroll cue once user starts moving or reaches Scene 3
    scrollCue.classList.toggle('is-hidden', progress > 0.03);

    // Clear offering selection if user floats well away from Scene 3
    if (Math.abs(progress - 0.5) >= 0.135 && (selectedOfferingId || hoveredOfferingId)) {
      selectedOfferingId = null;
      hoveredOfferingId = null;
      world.setHighlightedOffering(null);
    }
    updateOfferingUi();

    if (activeIndex !== currentSceneIndex) {
      const wasInitial = currentSceneIndex === -1;
      currentSceneIndex = activeIndex;
      applySceneContent(activeIndex, !wasInitial);
      if (!wasInitial) {
        audio.playTransitionChime(activeIndex);
      }
    }
  });

  world.onOfferingHover((offeringId: string | null) => {
    hoveredOfferingId = offeringId;
    if (!selectedOfferingId) {
      world.setHighlightedOffering(offeringId);
    }
    updateOfferingUi();
  });

  world.onOfferingSelect((offeringId: string | null) => {
    if (!offeringId) {
      selectedOfferingId = null;
    } else {
      selectedOfferingId = selectedOfferingId === offeringId ? null : offeringId;
      audio.playChime(selectedOfferingId ? 440 : 329.63, 0.11);
    }
    world.setHighlightedOffering(selectedOfferingId);
    updateOfferingUi();
  });

  world.onHotspotsProjected((hotspots: ProjectedHotspot[]) => {
    const isNearOfferings = Math.abs(currentProgress - 0.5) < 0.125;
    const seen = new Set<string>();

    for (const h of hotspots) {
      seen.add(h.id);
      const pin = pinElements.get(h.id);
      if (!pin) continue;
      const show = isNearOfferings && h.visible;
      pin.classList.toggle('is-visible', show);
      if (show) {
        pin.style.transform = `translate3d(${h.x.toFixed(1)}px, ${h.y.toFixed(1)}px, 0) translate(-50%, -125%)`;
      }
    }

    pinElements.forEach((pin, id) => {
      if (!seen.has(id)) {
        pin.classList.remove('is-visible');
      }
    });
  });

  // Initial render state
  renderDrawerTab(activeDrawerTab);
  diyaCountEl.textContent = String(world.getFloatingDiyaCount());
  applySceneContent(0, false);
  currentSceneIndex = 0;
  solarNodes[0]?.classList.add('is-active', 'is-passed');

  return {
    markReady() {
      preloader.classList.add('is-hidden');
    },
    openDrawer,
    closeDrawer,
    dispose() {
      if (swapTimer !== null) window.clearTimeout(swapTimer);
      if (toastTimer !== null) window.clearTimeout(toastTimer);
      window.removeEventListener('keydown', onKeyDown);
      root.innerHTML = '';
    },
  };
}
