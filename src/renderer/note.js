const noteWrapper = document.getElementById('noteWrapper');
const noteCard = document.getElementById('noteCard');
const noteInput = document.getElementById('noteInput');
const statusToast = document.getElementById('statusToast');
const crumpleBall = document.getElementById('crumpleBall');
const contextMenu = document.getElementById('contextMenu');
const menuSave = document.getElementById('menuSave');
const menuDiscard = document.getElementById('menuDiscard');
const menuManager = document.getElementById('menuManager');
const menuSettings = document.getElementById('menuSettings');

const params = new URLSearchParams(window.location.search);
let currentNoteId = params.get('noteId') || null;
let createdAt = new Date().toISOString();

const STAGE_PADDING_X = 16; // 6px left + 10px right
const STAGE_PADDING_Y = 30; // 22px top (pushpin room) + 8px bottom
const MIN_CARD_WIDTH = 324;
const MAX_CARD_WIDTH = 496;
const MIN_INPUT_HEIGHT = 182;
const MAX_INPUT_HEIGHT = 430;

let isClosing = false;
let isSaving = false;
let toastTimer = null;
let lastSentSize = { width: 0, height: 0 };

const measureCanvas = document.createElement('canvas');
const measureCtx = measureCanvas.getContext('2d');

function measureCardWidth(text) {
  if (!measureCtx) return MIN_CARD_WIDTH;
  const computed = window.getComputedStyle(noteInput);
  measureCtx.font = `${computed.fontSize} ${computed.fontFamily}`;

  const lines = (text || '').split('\n');
  let maxLinePx = 0;
  for (const line of lines) {
    const w = measureCtx.measureText(line).width;
    if (w > maxLinePx) maxLinePx = w;
  }

  // Padding is (16.5% + 24px) left + (2% + 30px) right = 18.5% * cardWidth + 54px, plus 16px buffer
  const desired = Math.ceil((maxLinePx + 70) / 0.815);
  return Math.max(MIN_CARD_WIDTH, Math.min(desired, MAX_CARD_WIDTH));
}

function syncSize() {
  if (isClosing) return;

  const text = noteInput.value;
  const cardWidth = measureCardWidth(text);
  const windowWidth = cardWidth + STAGE_PADDING_X;

  noteInput.style.height = `${MIN_INPUT_HEIGHT}px`;
  const nextInputHeight = Math.max(
    MIN_INPUT_HEIGHT,
    Math.min(noteInput.scrollHeight, MAX_INPUT_HEIGHT)
  );
  noteInput.style.height = `${nextInputHeight}px`;

  const cardHeight = noteCard.offsetHeight;
  const windowHeight = cardHeight + STAGE_PADDING_Y;

  if (
    Math.abs(windowWidth - lastSentSize.width) >= 2 ||
    Math.abs(windowHeight - lastSentSize.height) >= 2
  ) {
    lastSentSize = { width: windowWidth, height: windowHeight };
    window.stickNoteAPI.resizeWindow(lastSentSize);
  }
}

function openContextMenu(clientX, clientY) {
  if (isClosing) return;

  contextMenu.classList.add('is-open');
  contextMenu.setAttribute('aria-hidden', 'false');

  const menuRect = contextMenu.getBoundingClientRect();
  const maxX = window.innerWidth - menuRect.width - 12;
  const maxY = window.innerHeight - menuRect.height - 12;

  const left = Math.max(12, Math.min(clientX, maxX));
  const top = Math.max(12, Math.min(clientY, maxY));

  contextMenu.style.left = `${left}px`;
  contextMenu.style.top = `${top}px`;
}

function closeContextMenu() {
  contextMenu.classList.remove('is-open');
  contextMenu.setAttribute('aria-hidden', 'true');
}

function showStatusToast(text, variant = 'is-save', duration = 1100) {
  if (toastTimer) {
    clearTimeout(toastTimer);
    toastTimer = null;
  }
  statusToast.textContent = text;
  statusToast.className = `status-toast ${variant} is-visible`;

  toastTimer = setTimeout(() => {
    statusToast.classList.remove('is-visible');
    toastTimer = null;
  }, duration);
}

function playSaveFeedback(text) {
  noteWrapper.classList.remove('note-enter', 'note-saved-pulse');
  // Force reflow so repeated Ctrl+S replays the pulse smoothly
  void noteWrapper.offsetWidth;
  noteWrapper.classList.add('note-saved-pulse');
  showStatusToast(text, 'is-save', 1100);
}

function finishDiscardWithAnimation() {
  isClosing = true;
  closeContextMenu();
  noteInput.blur();

  noteWrapper.classList.remove('note-enter', 'note-saved-pulse');
  noteWrapper.classList.add('note-discarding');

  if (crumpleBall) {
    crumpleBall.classList.add('is-tossing');
  }

  let closed = false;
  const closeNow = () => {
    if (closed) return;
    closed = true;
    window.stickNoteAPI.closeWindow();
  };

  const animTarget = crumpleBall || noteWrapper;
  animTarget.addEventListener('animationend', closeNow, { once: true });
  setTimeout(closeNow, 1550);
}

async function handleSave() {
  if (isClosing || isSaving) return;
  closeContextMenu();

  const content = noteInput.value.trim();
  if (!content) {
    showStatusToast('内容为空，未保存', 'is-warn', 1100);
    return;
  }

  isSaving = true;
  try {
    const isUpdate = Boolean(currentNoteId);
    const res = await window.stickNoteAPI.saveNote({
      id: currentNoteId,
      content,
      createdAt,
    });
    if (res && res.ok) {
      if (res.note && res.note.id) {
        currentNoteId = res.note.id;
      }
      playSaveFeedback(isUpdate ? '✓ 已更新保存' : '✓ 已保存');
    } else {
      showStatusToast(res?.error || '保存失败', 'is-warn', 1400);
    }
  } finally {
    isSaving = false;
  }
}

function handleDiscard() {
  if (isClosing) return;
  finishDiscardWithAnimation();
}

async function init() {
  if (currentNoteId && typeof window.stickNoteAPI.getNote === 'function') {
    const existing = await window.stickNoteAPI.getNote(currentNoteId);
    if (existing) {
      noteInput.value = existing.content || '';
      if (existing.createdAt) {
        createdAt = existing.createdAt;
      }
    }
  }

  noteInput.addEventListener('input', syncSize);
  window.addEventListener('resize', () => {
    if (!isClosing) {
      requestAnimationFrame(syncSize);
    }
  });

  noteCard.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    openContextMenu(e.clientX, e.clientY);
  });

  document.addEventListener('mousedown', (e) => {
    if (!contextMenu.contains(e.target)) {
      closeContextMenu();
    }
  });

  document.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        return;
      }

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSave();
      }
    },
    true
  );

  menuSave.addEventListener('click', handleSave);
  menuDiscard.addEventListener('click', handleDiscard);
  menuManager.addEventListener('click', () => {
    closeContextMenu();
    window.stickNoteAPI.openManager();
  });
  menuSettings.addEventListener('click', () => {
    closeContextMenu();
    window.stickNoteAPI.openSettings();
  });

  syncSize();
  setTimeout(() => {
    syncSize();
    noteInput.focus();
  }, 60);
}

init();
