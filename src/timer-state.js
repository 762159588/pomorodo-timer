/**
 * Pomodoro Timer State Machine
 * Pure JS module — no DOM or Electron dependencies.
 * Uses timestamp-based ticking for precision and sleep/wake immunity.
 */

const PHASES = {
  IDLE: 'idle',
  WORKING: 'working',
  SHORT_BREAK: 'shortBreak',
  LONG_BREAK: 'longBreak',
  PAUSED: 'paused',
  PAUSED_BREAK: 'pausedBreak',
};

const DEFAULT_SETTINGS = {
  workDuration: 25,       // minutes
  shortBreakDuration: 5,  // minutes
  longBreakDuration: 15,  // minutes
  longBreakInterval: 4,   // every N work sessions
};

export function createTimerState(settings = {}) {
  const state = {
    phase: PHASES.IDLE,
    remainingSeconds: 0,
    completedSessions: 0,
    settings: { ...DEFAULT_SETTINGS, ...settings },

    // Internal tracking for timestamp-based timing
    _startTimestamp: null,
    _startRemaining: 0,
    _previousPhase: null,
    _totalSeconds: 0,

    // Callbacks
    _onPhaseChange: null,
    _onTick: null,
  };

  function _notifyPhaseChange(oldPhase, newPhase) {
    if (state._onPhaseChange) {
      state._onPhaseChange(oldPhase, newPhase);
    }
  }

  function _notifyTick() {
    if (state._onTick) {
      state._onTick();
    }
  }

  function _setPhase(newPhase, totalMinutes) {
    const oldPhase = state.phase;
    state.phase = newPhase;
    state._totalSeconds = totalMinutes * 60;
    state.remainingSeconds = state._totalSeconds;
    _notifyPhaseChange(oldPhase, newPhase);
  }

  function _transitionFromWorking() {
    state.completedSessions++;
    if (state.completedSessions % state.settings.longBreakInterval === 0) {
      _setPhase(PHASES.LONG_BREAK, state.settings.longBreakDuration);
    } else {
      _setPhase(PHASES.SHORT_BREAK, state.settings.shortBreakDuration);
    }
    // Reset start tracking for the new phase
    state._startTimestamp = Date.now();
    state._startRemaining = state.remainingSeconds;
  }

  function _transitionFromBreak() {
    _setPhase(PHASES.IDLE, state.settings.workDuration);
  }

  return {
    // ---- Accessors ----

    getPhase() { return state.phase; },
    getRemainingSeconds() { return state.remainingSeconds; },
    getCompletedSessions() { return state.completedSessions; },
    getSettings() { return { ...state.settings }; },
    getTotalSeconds() { return state._totalSeconds; },

    isRunning() {
      return state.phase === PHASES.WORKING ||
             state.phase === PHASES.SHORT_BREAK ||
             state.phase === PHASES.LONG_BREAK;
    },

    isPaused() {
      return state.phase === PHASES.PAUSED ||
             state.phase === PHASES.PAUSED_BREAK;
    },

    isIdle() {
      return state.phase === PHASES.IDLE;
    },

    isWorking() {
      return state.phase === PHASES.WORKING;
    },

    isBreak() {
      return state.phase === PHASES.SHORT_BREAK ||
             state.phase === PHASES.LONG_BREAK;
    },

    getFormattedTime() {
      const mins = Math.floor(state.remainingSeconds / 60);
      const secs = state.remainingSeconds % 60;
      return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
    },

    getProgress() {
      if (state._totalSeconds <= 0) return 0;
      return (state._totalSeconds - state.remainingSeconds) / state._totalSeconds;
    },

    getPhaseLabel() {
      switch (state.phase) {
        case PHASES.WORKING: return '专注';
        case PHASES.SHORT_BREAK: return '短休息';
        case PHASES.LONG_BREAK: return '长休息';
        case PHASES.PAUSED: return '已暂停';
        case PHASES.PAUSED_BREAK: return '休息暂停';
        case PHASES.IDLE: return '准备就绪';
        default: return '';
      }
    },

    // ---- Callback setters ----

    onPhaseChange(callback) {
      state._onPhaseChange = callback;
    },

    onTick(callback) {
      state._onTick = callback;
    },

    // ---- Actions ----

    start() {
      switch (state.phase) {
        case PHASES.IDLE:
          _setPhase(PHASES.WORKING, state.settings.workDuration);
          state._startTimestamp = Date.now();
          state._startRemaining = state.remainingSeconds;
          break;

        case PHASES.PAUSED:
          state.phase = state._previousPhase || PHASES.WORKING;
          // Adjust start timestamp so elapsed time before pause is preserved
          state._startTimestamp = Date.now();
          state._startRemaining = state.remainingSeconds;
          state._previousPhase = null;
          _notifyPhaseChange(PHASES.PAUSED, state.phase);
          break;

        case PHASES.PAUSED_BREAK:
          state.phase = state._previousPhase || PHASES.SHORT_BREAK;
          state._startTimestamp = Date.now();
          state._startRemaining = state.remainingSeconds;
          state._previousPhase = null;
          _notifyPhaseChange(PHASES.PAUSED_BREAK, state.phase);
          break;

        default:
          // Already running — no-op
          break;
      }
    },

    pause() {
      if (!this.isRunning()) return;
      state._previousPhase = state.phase;
      // Freeze remaining at current value
      state.remainingSeconds = Math.max(
        0,
        state._startRemaining - Math.floor((Date.now() - state._startTimestamp) / 1000)
      );
      state.phase = (state._previousPhase === PHASES.SHORT_BREAK ||
                     state._previousPhase === PHASES.LONG_BREAK)
        ? PHASES.PAUSED_BREAK
        : PHASES.PAUSED;
      _notifyPhaseChange(state._previousPhase, state.phase);
    },

    reset() {
      const oldPhase = state.phase;
      state.phase = PHASES.IDLE;
      state.remainingSeconds = 0;
      state._totalSeconds = 0;
      state._startTimestamp = null;
      state._startRemaining = 0;
      state._previousPhase = null;
      _notifyPhaseChange(oldPhase, PHASES.IDLE);
    },

    tick() {
      if (!this.isRunning()) return { changed: false, completed: false };

      const elapsed = Math.floor((Date.now() - state._startTimestamp) / 1000);
      const newRemaining = Math.max(0, state._startRemaining - elapsed);

      const changed = newRemaining !== state.remainingSeconds;
      state.remainingSeconds = newRemaining;

      if (changed) {
        _notifyTick();
      }

      if (state.remainingSeconds <= 0) {
        if (state.phase === PHASES.WORKING) {
          _transitionFromWorking();
        } else if (state.phase === PHASES.SHORT_BREAK || state.phase === PHASES.LONG_BREAK) {
          _transitionFromBreak();
        }
        return { changed: true, completed: true, completedPhase: state._previousPhase || state.phase };
      }

      return { changed, completed: false };
    },

    updateSettings(newSettings) {
      // Only allow settings changes when idle
      if (state.phase !== PHASES.IDLE) return false;
      state.settings = { ...state.settings, ...newSettings };
      return true;
    },

    setCompletedSessions(count) {
      state.completedSessions = Math.max(0, Math.floor(count));
    },

    // ---- Constants ----
    PHASES,
  };
}
