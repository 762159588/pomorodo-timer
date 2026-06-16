/**
 * Renderer process — DOM manipulation, IPC calls, UI orchestration.
 * Imports timer state machine and audio modules.
 */

import { createTimerState } from '../src/timer-state.js';
import { playCompletionSound, playStartSound } from '../src/audio.js';

// ---- DOM References ----
const el = {
  timerDisplay: document.getElementById('timer-display'),
  phaseIndicator: document.getElementById('phase-indicator'),
  progressRing: document.getElementById('progress-ring'),
  sessionCount: document.getElementById('session-count'),
  btnStart: document.getElementById('btn-start'),
  btnReset: document.getElementById('btn-reset'),
  btnAlwaysOnTop: document.getElementById('btn-always-on-top'),
  btnMinimizeTray: document.getElementById('btn-minimize-tray'),
  settingsToggle: document.getElementById('settings-toggle'),
  settingsPanel: document.getElementById('settings-panel'),
  settingWork: document.getElementById('setting-work'),
  settingShortBreak: document.getElementById('setting-short-break'),
  settingLongBreak: document.getElementById('setting-long-break'),
  settingInterval: document.getElementById('setting-interval'),
};

// ---- State Initialization ----
const savedSettings = loadSettings();
const timer = createTimerState(savedSettings);
const CIRCUMFERENCE = 2 * Math.PI * 90; // ≈ 565.49

// Restore saved session count
const savedSessions = localStorage.getItem('pomodoro-completed-sessions');
if (savedSessions) {
  timer.setCompletedSessions(parseInt(savedSessions, 10));
}

// ---- Persistence Helpers ----
function loadSettings() {
  try {
    const raw = localStorage.getItem('pomodoro-settings');
    if (raw) return JSON.parse(raw);
  } catch (e) { /* ignore */ }
  return {};
}

function saveSettings() {
  const settings = timer.getSettings();
  localStorage.setItem('pomodoro-settings', JSON.stringify(settings));
}

function saveSessionCount() {
  localStorage.setItem('pomodoro-completed-sessions', timer.getCompletedSessions());
}

// ---- UI Update Functions ----
function updatePhaseIndicator() {
  const phase = timer.getPhase();
  el.phaseIndicator.textContent = timer.getPhaseLabel();
  // Clear all phase classes
  el.phaseIndicator.className = 'phase-indicator';
  el.timerDisplay.className = 'timer-display';
  el.progressRing.className = 'progress-ring-fill';

  if (phase === 'working') {
    el.phaseIndicator.classList.add('working');
    el.timerDisplay.classList.add('working');
    el.progressRing.classList.add('working');
  } else if (phase === 'shortBreak') {
    el.phaseIndicator.classList.add('shortBreak');
    el.timerDisplay.classList.add('shortBreak');
    el.progressRing.classList.add('shortBreak');
  } else if (phase === 'longBreak') {
    el.phaseIndicator.classList.add('longBreak');
    el.timerDisplay.classList.add('longBreak');
    el.progressRing.classList.add('longBreak');
  } else if (phase === 'paused' || phase === 'pausedBreak') {
    el.phaseIndicator.classList.add('paused');
  }
}

function updateTimerDisplay() {
  el.timerDisplay.textContent = timer.getFormattedTime();

  // Update progress ring
  const progress = timer.getProgress();
  const offset = CIRCUMFERENCE * (1 - progress);
  el.progressRing.style.strokeDashoffset = offset;
}

function updateSessionCounter() {
  el.sessionCount.textContent = timer.getCompletedSessions();
}

function updateStartButton() {
  if (timer.isRunning()) {
    el.btnStart.textContent = '暂停';
    el.btnStart.classList.add('pause');
  } else if (timer.isPaused()) {
    el.btnStart.textContent = '继续';
    el.btnStart.classList.remove('pause');
  } else {
    el.btnStart.textContent = '开始专注';
    el.btnStart.classList.remove('pause');
  }
}

function updateSettingsUI() {
  const s = timer.getSettings();
  el.settingWork.value = s.workDuration;
  el.settingShortBreak.value = s.shortBreakDuration;
  el.settingLongBreak.value = s.longBreakDuration;
  el.settingInterval.value = s.longBreakInterval;
}

function refreshUI() {
  updateTimerDisplay();
  updatePhaseIndicator();
  updateSessionCounter();
  updateStartButton();
}

// ---- Tray tooltip (throttled to every 10s) ----
let lastTrayUpdate = 0;
function updateTrayTooltip() {
  const now = Date.now();
  if (now - lastTrayUpdate < 10000) return;
  lastTrayUpdate = now;

  const phase = timer.getPhase();
  let text;
  if (phase === 'working') {
    text = `番茄钟 - 专注: ${timer.getFormattedTime()}`;
  } else if (phase === 'shortBreak' || phase === 'longBreak') {
    text = `番茄钟 - 休息: ${timer.getFormattedTime()}`;
  } else if (phase === 'paused' || phase === 'pausedBreak') {
    text = `番茄钟 - 已暂停`;
  } else {
    text = '番茄钟 - 准备就绪';
  }

  if (window.pomodoroAPI) {
    window.pomodoroAPI.updateTrayTooltip(text);
  }
}

// ---- Notification Helpers ----
function notify(title, body) {
  if (window.pomodoroAPI) {
    window.pomodoroAPI.showNotification(title, body);
  }
}

// ---- Tick Loop ----
let tickInterval = null;

function startTicking() {
  if (tickInterval) return;
  tickInterval = setInterval(() => {
    const result = timer.tick();
    if (result.changed) {
      updateTimerDisplay();
      updateTrayTooltip();

      if (result.completed) {
        handlePhaseCompletion();
      }
    }
  }, 200); // Check every 200ms for responsiveness, UI only updates when seconds change
}

function stopTicking() {
  if (tickInterval) {
    clearInterval(tickInterval);
    tickInterval = null;
  }
}

function handlePhaseCompletion() {
  const phase = timer.getPhase();

  if (phase === 'shortBreak' || phase === 'longBreak') {
    // Just transitioned from working to break
    playCompletionSound();
    notify('番茄钟', '🎉 专注完成！休息一下吧。');
  } else if (phase === 'idle') {
    // Just transitioned from break to idle
    playCompletionSound();
    notify('番茄钟', '⏰ 休息结束，准备开始新的番茄吧！');
  }

  saveSessionCount();
  refreshUI();
  updateTrayTooltip();
}

// ---- Button Handlers ----
el.btnStart.addEventListener('click', () => {
  if (timer.isRunning()) {
    // Pause
    timer.pause();
    stopTicking();
  } else {
    // Start or resume
    timer.start();
    startTicking();
    if (timer.isWorking()) {
      playStartSound();
    }
  }
  refreshUI();
  updateTrayTooltip();
});

el.btnReset.addEventListener('click', () => {
  timer.reset();
  stopTicking();
  refreshUI();
  updateTrayTooltip();
});

el.btnAlwaysOnTop.addEventListener('click', async () => {
  if (window.pomodoroAPI) {
    const current = await window.pomodoroAPI.getAlwaysOnTop();
    const newState = !current;
    await window.pomodoroAPI.setAlwaysOnTop(newState);
    if (newState) {
      el.btnAlwaysOnTop.classList.add('active');
    } else {
      el.btnAlwaysOnTop.classList.remove('active');
    }
  }
});

// Initialize always-on-top button state
(async () => {
  if (window.pomodoroAPI) {
    const isOnTop = await window.pomodoroAPI.getAlwaysOnTop();
    if (isOnTop) {
      el.btnAlwaysOnTop.classList.add('active');
    }
  }
})();

el.btnMinimizeTray.addEventListener('click', () => {
  if (window.pomodoroAPI) {
    window.pomodoroAPI.minimizeToTray();
  }
});

// ---- Settings Handlers ----
el.settingsToggle.addEventListener('click', () => {
  const panel = el.settingsPanel;
  if (panel.style.display === 'none') {
    panel.style.display = 'flex';
    el.settingsToggle.textContent = '⚙️ 收起设置';
  } else {
    panel.style.display = 'none';
    el.settingsToggle.textContent = '⚙️ 设置';
  }
});

function applySettingsFromUI() {
  if (!timer.isIdle()) return; // Can only change when idle
  const newSettings = {
    workDuration: parseInt(el.settingWork.value, 10) || 25,
    shortBreakDuration: parseInt(el.settingShortBreak.value, 10) || 5,
    longBreakDuration: parseInt(el.settingLongBreak.value, 10) || 15,
    longBreakInterval: parseInt(el.settingInterval.value, 10) || 4,
  };
  if (timer.updateSettings(newSettings)) {
    saveSettings();
    // Update display to reflect new default time
    el.timerDisplay.textContent = `${String(newSettings.workDuration).padStart(2, '0')}:00`;
  }
}

[el.settingWork, el.settingShortBreak, el.settingLongBreak, el.settingInterval].forEach(input => {
  input.addEventListener('change', applySettingsFromUI);
});

// ---- Initial Render ----
refreshUI();
updateSettingsUI();
el.timerDisplay.textContent = `${String(timer.getSettings().workDuration).padStart(2, '0')}:00`;
