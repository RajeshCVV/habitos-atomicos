/* ==============================================
   HÁBITOS ATÓMICOS — APP ENGINE v2 (Firebase)
   Datos en la nube con Firebase Firestore
   Auth: Google + Email/Password
   ============================================== */

'use strict';

// =============================================
// 1. ESTADO GLOBAL
// =============================================
const STATE = {
  user: null,
  identity: '',
  habits: [],
  tracker: {},
  scoreboard: {},
  reviews: [],
  streaks: { current: 0, best: 0 },
  ui: {
    currentPage: 'identity',
    calendarDate: new Date(),
    habitFilter: 'all',
    editingHabitId: null,
    habitFreq: 'daily',
    identityCheck: 'si',
    weekRating: 0,
  },
  unsubscribes: [],
};

// =============================================
// 2. AUTENTICACIÓN — funciones globales
//    (llamadas desde el HTML vía onclick)
// =============================================
window.authTabSwitch = function (tab) {
  document.getElementById('form-login').classList.toggle('hidden', tab !== 'login');
  document.getElementById('form-register').classList.toggle('hidden', tab !== 'register');
  document.getElementById('tab-login').classList.toggle('active', tab === 'login');
  document.getElementById('tab-register').classList.toggle('active', tab === 'register');
  document.getElementById('auth-error').classList.add('hidden');
};

function showAuthError(msg) {
  const el = document.getElementById('auth-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}

window.authLogin = async function () {
  const email = document.getElementById('login-email').value.trim();
  const pass = document.getElementById('login-password').value;
  if (!email || !pass) { showAuthError('Completa todos los campos'); return; }
  const btn = document.getElementById('btn-login');
  btn.textContent = 'Ingresando...'; btn.disabled = true;
  try {
    await window.FB_FUNCS.signInWithEmailAndPassword(window.FB_AUTH, email, pass);
  } catch (e) {
    showAuthError(translateAuthError(e.code));
    btn.textContent = 'Ingresar →'; btn.disabled = false;
  }
};

window.authRegister = async function () {
  const name = document.getElementById('reg-name').value.trim();
  const email = document.getElementById('reg-email').value.trim();
  const pass = document.getElementById('reg-password').value;
  if (!name || !email || !pass) { showAuthError('Completa todos los campos'); return; }
  if (pass.length < 6) { showAuthError('La contraseña debe tener al menos 6 caracteres'); return; }
  const btn = document.getElementById('btn-register');
  btn.textContent = 'Creando cuenta...'; btn.disabled = true;
  try {
    const cred = await window.FB_FUNCS.createUserWithEmailAndPassword(window.FB_AUTH, email, pass);
    await window.FB_FUNCS.updateProfile(cred.user, { displayName: name });
  } catch (e) {
    showAuthError(translateAuthError(e.code));
    btn.textContent = 'Crear cuenta →'; btn.disabled = false;
  }
};

window.authGoogle = async function () {
  try {
    await window.FB_FUNCS.signInWithPopup(window.FB_AUTH, window.FB_GOOGLE);
  } catch (e) {
    if (e.code !== 'auth/popup-closed-by-user') {
      showAuthError(translateAuthError(e.code));
    }
  }
};

window.authForgot = async function () {
  const email = document.getElementById('login-email').value.trim();
  if (!email) { showAuthError('Escribe tu correo primero'); return; }
  try {
    await window.FB_FUNCS.sendPasswordResetEmail(window.FB_AUTH, email);
    showAuthError('✅ Correo de recuperación enviado. Revisa tu bandeja.');
  } catch (e) {
    showAuthError(translateAuthError(e.code));
  }
};

window.authLogout = async function () {
  STATE.unsubscribes.forEach(u => u());
  STATE.unsubscribes = [];
  await window.FB_FUNCS.signOut(window.FB_AUTH);
};

function translateAuthError(code) {
  const map = {
    'auth/invalid-credential': 'Correo o contraseña incorrectos.',
    'auth/user-not-found': 'No existe una cuenta con ese correo.',
    'auth/wrong-password': 'Contraseña incorrecta.',
    'auth/email-already-in-use': 'Ese correo ya tiene una cuenta. Inicia sesión.',
    'auth/invalid-email': 'El correo no tiene un formato válido.',
    'auth/too-many-requests': 'Demasiados intentos. Espera un momento e intenta de nuevo.',
    'auth/network-request-failed': 'Error de red. Verifica tu conexión.',
  };
  return map[code] || `Error: ${code}`;
}

// =============================================
// 3. FIREBASE FIRESTORE — Guardar y leer datos
// =============================================
let saveTimeout = null;

function showSaveIndicator() {
  const el = document.getElementById('saveIndicator');
  if (!el) return;
  el.classList.remove('hidden');
  clearTimeout(el._timer);
  el._timer = setTimeout(() => el.classList.add('hidden'), 2000);
}

async function saveToFirestore(section, data) {
  if (!STATE.user) return;
  showSaveIndicator();
  const { doc, setDoc } = window.FB_FUNCS;
  const db = window.FB_DB;
  try {
    await setDoc(doc(db, 'users', STATE.user.uid, 'data', section), data, { merge: true });
  } catch (e) {
    console.error('Error guardando en Firestore:', e);
  }
}

function debouncedSave(section, data) {
  clearTimeout(saveTimeout);
  saveTimeout = setTimeout(() => saveToFirestore(section, data), 800);
}

function subscribeToUserData(uid) {
  const { doc, onSnapshot } = window.FB_FUNCS;
  const db = window.FB_DB;
  const sections = ['identity', 'habits', 'tracker', 'scoreboard', 'reviews', 'streaks'];

  sections.forEach(section => {
    const unsub = onSnapshot(doc(db, 'users', uid, 'data', section), snap => {
      if (!snap.exists()) return;
      const data = snap.data();
      switch (section) {
        case 'identity':
          STATE.identity = data.value || '';
          if (STATE.ui.currentPage === 'identity') renderIdentity();
          break;
        case 'habits':
          STATE.habits = data.list || [];
          if (STATE.ui.currentPage === 'habits') renderHabits();
          if (STATE.ui.currentPage === 'tracker') renderTodayHabits();
          if (STATE.ui.currentPage === 'progress') renderProgress();
          break;
        case 'tracker':
          STATE.tracker = data.days || {};
          if (STATE.ui.currentPage === 'tracker') renderTracker();
          break;
        case 'scoreboard':
          STATE.scoreboard = data.days || {};
          if (STATE.ui.currentPage === 'scoreboard') renderScoreboardList();
          break;
        case 'reviews':
          STATE.reviews = data.list || [];
          if (STATE.ui.currentPage === 'review') renderReviewHistory();
          break;
        case 'streaks':
          STATE.streaks = { current: data.current || 0, best: data.best || 0 };
          if (STATE.ui.currentPage === 'tracker') renderTracker();
          break;
      }
    });
    STATE.unsubscribes.push(unsub);
  });
}

function saveHabits() { debouncedSave('habits', { list: STATE.habits }); }
function saveTracker() { debouncedSave('tracker', { days: STATE.tracker }); }
function saveScoreboard() { debouncedSave('scoreboard', { days: STATE.scoreboard }); }
function saveReviews() { debouncedSave('reviews', { list: STATE.reviews }); }
function saveStreaks() { debouncedSave('streaks', STATE.streaks); }

// =============================================
// 4. UTILIDADES
// =============================================
function uid() {
  return Date.now().toString(36) + Math.random().toString(36).slice(2);
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  const [y, m, d] = dateStr.split('-');
  const months = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic'];
  return `${parseInt(d)} de ${months[parseInt(m) - 1]} de ${y}`;
}

function formatDateFull(date) {
  const months = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
  return `${date.getDate()} de ${months[date.getMonth()]} de ${date.getFullYear()}`;
}

function showToast(msg, isError = false) {
  const toast = document.getElementById('toast');
  toast.textContent = msg;
  toast.className = 'toast' + (isError ? ' toast-error' : '');
  toast.classList.remove('hidden');
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => toast.classList.add('hidden'), 3000);
}

function calculateStreaks() {
  const sortedDays = Object.keys(STATE.tracker)
    .filter(k => STATE.tracker[k].done)
    .sort();
  if (sortedDays.length === 0) { STATE.streaks.current = 0; saveStreaks(); return; }
  let current = 0;
  let d = new Date(); d.setHours(0, 0, 0, 0);
  while (true) {
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (STATE.tracker[key]?.done) { current++; d.setDate(d.getDate() - 1); }
    else {
      if (current === 0) {
        d.setDate(d.getDate() - 1);
        const prevKey = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
        if (STATE.tracker[prevKey]?.done) { current++; d.setDate(d.getDate() - 1); continue; }
      }
      break;
    }
  }
  STATE.streaks.current = current;
  let best = 0, run = 0;
  for (let i = 0; i < sortedDays.length; i++) {
    if (i === 0) { run = 1; continue; }
    const diff = (new Date(sortedDays[i]) - new Date(sortedDays[i - 1])) / 86400000;
    if (diff === 1) { run++; } else { run = 1; }
    if (run > best) best = run;
  }
  STATE.streaks.best = Math.max(STATE.streaks.best, best, run);
  saveStreaks();
}

// =============================================
// 5. ROUTER / NAVEGACIÓN
// =============================================
function navigate(page) {
  document.querySelectorAll('.nav-item').forEach(a => a.classList.remove('active'));
  document.querySelector(`[data-page="${page}"]`)?.classList.add('active');
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  document.getElementById(`page-${page}`)?.classList.add('active');
  STATE.ui.currentPage = page;
  switch (page) {
    case 'identity': renderIdentity(); break;
    case 'scoreboard': renderScoreboard(); break;
    case 'habits': renderHabits(); break;
    case 'tracker': renderTracker(); break;
    case 'progress': renderProgress(); break;
    case 'review': renderReview(); break;
  }
  document.getElementById('sidebar').classList.remove('open');
  document.getElementById('overlay').classList.add('hidden');
}

// =============================================
// 6. MÓDULO: IDENTIDAD
// =============================================
function renderIdentity() {
  const display = document.getElementById('identityDisplay');
  const input = document.getElementById('identityInput');
  if (STATE.identity) {
    display.innerHTML = `<strong>${STATE.identity}</strong>`;
    if (input) input.value = STATE.identity;
  } else {
    display.innerHTML = '<em>Escribe tu declaración de identidad →</em>';
  }
}

function saveIdentity() {
  const val = document.getElementById('identityInput').value.trim();
  if (!val) { showToast('⚠️ Escribe tu declaración de identidad', true); return; }
  STATE.identity = val;
  saveToFirestore('identity', { value: val });
  renderIdentity();
  showToast('✅ ¡Identidad guardada en la nube!');
}

// =============================================
// 7. MÓDULO: SCOREBOARD
// =============================================
function renderScoreboard() {
  const dateEl = document.getElementById('scoreDate');
  if (dateEl) dateEl.textContent = formatDate(today());
  renderScoreboardList();
  document.querySelectorAll('.score-btn').forEach(btn => {
    btn.onclick = () => addScoreItem(btn.dataset.type);
  });
}

function renderScoreboardList() {
  const list = document.getElementById('scoreboard-list');
  if (!list) return;
  const todayData = STATE.scoreboard[today()] || [];
  if (todayData.length === 0) {
    list.innerHTML = '<div class="empty-state"><span>📋</span><p>Agrega tus acciones del día para evaluarlas</p></div>';
    const summary = document.getElementById('scoreSummary');
    if (summary) summary.innerHTML = '';
    return;
  }
  const icons = { good: '✅', neutral: '➖', bad: '❌' };
  const badgeClass = { good: 'badge-good', neutral: 'badge-neutral', bad: 'badge-bad' };
  list.innerHTML = todayData.map((item, i) => `
    <div class="score-item">
      <div class="score-item-badge ${badgeClass[item.type]}">${icons[item.type]}</div>
      <span class="score-item-text">${item.text}</span>
      <button class="score-item-del" onclick="deleteScoreItem(${i})">✕</button>
    </div>
  `).join('');
  const counts = { good: 0, neutral: 0, bad: 0 };
  todayData.forEach(i => counts[i.type]++);
  const summary = document.getElementById('scoreSummary');
  if (summary) {
    summary.innerHTML = `
      <span class="summary-pill" style="color:var(--green-300)">✅ ${counts.good} buenos</span>
      <span class="summary-pill" style="color:var(--accent-gold)">➖ ${counts.neutral} neutros</span>
      <span class="summary-pill" style="color:#ff9898">❌ ${counts.bad} malos</span>
    `;
  }
}

function addScoreItem(type) {
  const input = document.getElementById('scoreAction');
  const text = input.value.trim();
  if (!text) { showToast('⚠️ Describe la acción primero', true); return; }
  if (!STATE.scoreboard[today()]) STATE.scoreboard[today()] = [];
  STATE.scoreboard[today()].push({ text, type });
  saveScoreboard();
  input.value = '';
  renderScoreboardList();
  showToast(`${type === 'good' ? '✅ Bueno' : type === 'neutral' ? '➖ Neutro' : '❌ Malo'} registrado`);
}

window.deleteScoreItem = function (index) {
  STATE.scoreboard[today()]?.splice(index, 1);
  saveScoreboard();
  renderScoreboardList();
};

// =============================================
// 8. MÓDULO: HÁBITOS
// =============================================
function renderHabits() {
  const list = document.getElementById('habits-list');
  if (!list) return;
  let habits = STATE.habits;
  if (STATE.ui.habitFilter !== 'all') habits = habits.filter(h => h.type === STATE.ui.habitFilter);
  if (habits.length === 0) {
    list.innerHTML = '<div class="empty-state"><span>🌱</span><p>Aún no tienes hábitos. ¡Agrega el primero!</p></div>';
    return;
  }
  const catEmoji = { salud: '💪', mente: '🧠', productividad: '⚡', relaciones: '❤️', finanzas: '💰', otro: '🌀' };
  list.innerHTML = habits.map(h => `
    <div class="habit-card type-${h.type}">
      <div class="habit-card-top">
        <div><div class="habit-card-title">${catEmoji[h.category] || '🌀'} ${h.name}</div></div>
        <div class="habit-card-meta">
          <span class="habit-tag ${h.type === 'good' ? 'tag-good' : 'tag-break'}">${h.type === 'good' ? '✅ Construir' : '❌ Eliminar'}</span>
          <div class="habit-card-actions">
            <button class="icon-btn" onclick="editHabit('${h.id}')">✏️</button>
            <button class="icon-btn delete" onclick="deleteHabit('${h.id}')">🗑️</button>
          </div>
        </div>
      </div>
      ${(h.cue || h.craving || h.response || h.reward) ? `
      <div class="habit-loop-row">
        <div class="habit-loop-item"><div class="habit-loop-label">👁️ Señal</div><div class="habit-loop-val">${h.cue || '—'}</div></div>
        <div class="habit-loop-item"><div class="habit-loop-label">✨ Anhelo</div><div class="habit-loop-val">${h.craving || '—'}</div></div>
        <div class="habit-loop-item"><div class="habit-loop-label">⚡ Respuesta</div><div class="habit-loop-val">${h.response || '—'}</div></div>
        <div class="habit-loop-item"><div class="habit-loop-label">🎯 Recompensa</div><div class="habit-loop-val">${h.reward || '—'}</div></div>
      </div>`: ''}
      <div class="habit-extras">
        ${h.twoMin ? `<span class="habit-extra-chip">⏱️ 2 min: <strong>${h.twoMin}</strong></span>` : ''}
        ${h.stackAfter ? `<span class="habit-extra-chip">🔗 Después de: <strong>${h.stackAfter}</strong></span>` : ''}
        <span class="habit-extra-chip">📅 ${h.freq === 'daily' ? 'Diario' : h.freq === 'weekdays' ? 'Lunes-Viernes' : h.freq === 'weekends' ? 'Fines de semana' : '3x semana'}</span>
      </div>
    </div>
  `).join('');
}

function openModal(editId = null) {
  STATE.ui.editingHabitId = editId;
  const modal = document.getElementById('habitModal');
  document.getElementById('modalTitle').textContent = editId ? 'Editar Hábito' : 'Nuevo Hábito';
  if (editId) {
    const h = STATE.habits.find(x => x.id === editId);
    if (!h) return;
    ['hName', 'hCue', 'hCraving', 'hResponse', 'hReward', 'hTwoMin', 'hStackAfter', 'hStackDo'].forEach(id => {
      const field = id.replace('h', '').toLowerCase();
      document.getElementById(id).value = h[field] || '';
    });
    document.getElementById('hName').value = h.name || '';
    document.getElementById('hType').value = h.type || 'good';
    document.getElementById('hCategory').value = h.category || 'salud';
    STATE.ui.habitFreq = h.freq || 'daily';
  } else {
    ['hName', 'hCue', 'hCraving', 'hResponse', 'hReward', 'hTwoMin', 'hStackAfter', 'hStackDo'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('hType').value = 'good';
    document.getElementById('hCategory').value = 'salud';
    STATE.ui.habitFreq = 'daily';
  }
  document.querySelectorAll('.freq-btn').forEach(btn => btn.classList.toggle('active', btn.dataset.freq === STATE.ui.habitFreq));
  modal.classList.remove('hidden');
}

function closeModal() {
  document.getElementById('habitModal').classList.add('hidden');
  STATE.ui.editingHabitId = null;
}

function saveHabit() {
  const name = document.getElementById('hName').value.trim();
  if (!name) { showToast('⚠️ El nombre del hábito es obligatorio', true); return; }
  const existing = STATE.ui.editingHabitId ? STATE.habits.find(h => h.id === STATE.ui.editingHabitId) : null;
  const habit = {
    id: STATE.ui.editingHabitId || uid(),
    name,
    type: document.getElementById('hType').value,
    category: document.getElementById('hCategory').value,
    cue: document.getElementById('hCue').value.trim(),
    craving: document.getElementById('hCraving').value.trim(),
    response: document.getElementById('hResponse').value.trim(),
    reward: document.getElementById('hReward').value.trim(),
    twoMin: document.getElementById('hTwoMin').value.trim(),
    stackAfter: document.getElementById('hStackAfter').value.trim(),
    stackDo: document.getElementById('hStackDo').value.trim(),
    freq: STATE.ui.habitFreq,
    createdAt: existing?.createdAt || today(),
    completedDays: existing?.completedDays || [],
  };
  if (STATE.ui.editingHabitId) {
    const idx = STATE.habits.findIndex(h => h.id === STATE.ui.editingHabitId);
    if (idx !== -1) STATE.habits[idx] = habit;
  } else {
    STATE.habits.push(habit);
  }
  saveHabits();
  closeModal();
  renderHabits();
  showToast(STATE.ui.editingHabitId ? '✅ Hábito actualizado' : '🌱 ¡Nuevo hábito creado!');
}

window.deleteHabit = function (id) {
  STATE.habits = STATE.habits.filter(h => h.id !== id);
  saveHabits();
  renderHabits();
  showToast('🗑️ Hábito eliminado');
};
window.editHabit = function (id) { openModal(id); };

// =============================================
// 9. MÓDULO: TRACKER
// =============================================
function renderTracker() {
  calculateStreaks();
  document.getElementById('currentStreak').textContent = STATE.streaks.current;
  document.getElementById('bestStreak').textContent = STATE.streaks.best;
  const totalDone = Object.values(STATE.tracker).filter(v => v.done).length;
  document.getElementById('totalDays').textContent = totalDone;
  const days = Object.keys(STATE.tracker).sort();
  const since = days.length ? Math.ceil((new Date() - new Date(days[0])) / 86400000) + 1 : 1;
  const rate = totalDone ? Math.min(Math.round((totalDone / since) * 100), 100) : 0;
  document.getElementById('completionRate').textContent = `${rate}%`;
  const mobileStreak = document.getElementById('mobileStreak');
  if (mobileStreak) mobileStreak.textContent = `🔥 ${STATE.streaks.current}`;
  renderCalendar();
  renderTodayHabits();
  renderMilestones();
}

function renderCalendar() {
  const cal = document.getElementById('calendar');
  const titleEl = document.getElementById('calendarTitle');
  if (!cal) return;
  const d = STATE.ui.calendarDate;
  const year = d.getFullYear(), month = d.getMonth();
  const months = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
  titleEl.textContent = `${months[month]} ${year}`;
  const firstDay = new Date(year, month, 1).getDay();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const todayStr = today();
  const days = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
  let html = days.map(d => `<div class="cal-day-header">${d}</div>`).join('');
  for (let i = 0; i < firstDay; i++) html += '<div class="cal-day empty"></div>';
  for (let day = 1; day <= daysInMonth; day++) {
    const dStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const isToday = dStr === todayStr;
    const isFuture = dStr > todayStr;
    const td = STATE.tracker[dStr];
    let cls = 'cal-day';
    if (isToday) cls += ' today';
    else if (isFuture) cls += ' future';
    else if (td?.done) cls += ' done';
    else if (td) cls += ' partial';
    html += `<div class="${cls}">${day}</div>`;
  }
  cal.innerHTML = html;
}

function renderTodayHabits() {
  const container = document.getElementById('todayHabits');
  if (!container) return;
  const goodHabits = STATE.habits.filter(h => h.type === 'good');
  if (goodHabits.length === 0) {
    container.innerHTML = '<div class="empty-state"><span>🌱</span><p>Agrega hábitos para poder marcarlos aquí</p></div>';
    return;
  }
  const checked = STATE.tracker[today()]?.checked || [];
  container.innerHTML = goodHabits.map(h => `
    <div class="today-habit-row">
      <button class="today-habit-check ${checked.includes(h.id) ? 'checked' : ''}" onclick="toggleTodayHabit('${h.id}')">
        ${checked.includes(h.id) ? '✓' : ''}
      </button>
      <span class="today-habit-name" style="${checked.includes(h.id) ? 'text-decoration:line-through;opacity:0.5' : ''}">${h.name}</span>
    </div>
  `).join('');
}

window.toggleTodayHabit = function (id) {
  if (!STATE.tracker[today()]) STATE.tracker[today()] = { done: false, checked: [] };
  const checked = STATE.tracker[today()].checked;
  const idx = checked.indexOf(id);
  if (idx === -1) checked.push(id); else checked.splice(idx, 1);
  saveTracker();
  renderTodayHabits();
};

function markTodayDone() {
  if (!STATE.tracker[today()]) STATE.tracker[today()] = { done: false, checked: [] };
  STATE.tracker[today()].done = true;
  calculateStreaks();
  saveTracker();
  renderTracker();
  showToast('🔥 ¡Día marcado! No rompas la cadena.');
}

function renderMilestones() {
  const container = document.getElementById('milestones');
  if (!container) return;
  const milestones = [
    { days: 7, icon: '🌱', label: '1 semana' },
    { days: 21, icon: '💪', label: '3 semanas' },
    { days: 66, icon: '🔥', label: '66 días' },
    { days: 100, icon: '🏆', label: '100 días' },
  ];
  const best = STATE.streaks.best;
  container.innerHTML = milestones.map(m => `
    <div class="milestone-card ${best >= m.days ? 'achieved' : ''}">
      <span class="milestone-icon">${m.icon}</span>
      <div class="milestone-days">${m.days}</div>
      <div class="milestone-label">${best >= m.days ? '¡Logrado! ✅' : m.label}</div>
    </div>
  `).join('');
}

// =============================================
// 10. MÓDULO: PROGRESO
// =============================================
function renderProgress() {
  drawCompoundChart();
  renderVotesRing();
  renderHabitsStats();
  renderPlateauStage();
}

function drawCompoundChart() {
  const canvas = document.getElementById('compoundChart');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');
  const W = canvas.width, H = canvas.height;
  ctx.clearRect(0, 0, W, H);
  const totalDays = Math.max(30, Object.keys(STATE.tracker).length + 10);
  const doneDays = Object.keys(STATE.tracker).filter(k => STATE.tracker[k].done).sort();
  ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const y = H * 0.1 + (H * 0.8) * (i / 4);
    ctx.beginPath(); ctx.moveTo(40, y); ctx.lineTo(W - 20, y); ctx.stroke();
  }
  for (let i = 0; i <= 6; i++) {
    const x = 40 + (W - 60) * (i / 6);
    ctx.beginPath(); ctx.moveTo(x, H * 0.1); ctx.lineTo(x, H * 0.9); ctx.stroke();
  }
  ctx.beginPath();
  for (let d = 0; d <= totalDays; d++) {
    const x = 40 + (W - 60) * (d / totalDays);
    const pct = Math.pow(1.01, d);
    const yVal = H * 0.9 - (H * 0.8) * Math.min((pct - 1) / (Math.pow(1.01, totalDays) - 1), 1);
    if (d === 0) ctx.moveTo(x, yVal); else ctx.lineTo(x, yVal);
  }
  ctx.strokeStyle = 'rgba(116,198,157,0.5)'; ctx.lineWidth = 2; ctx.setLineDash([6, 4]); ctx.stroke(); ctx.setLineDash([]);
  if (doneDays.length > 0) {
    const start = new Date(doneDays[0]);
    ctx.beginPath();
    doneDays.forEach((dk, i) => {
      const dayNum = Math.ceil((new Date(dk) - start) / 86400000);
      const x = 40 + (W - 60) * (dayNum / totalDays);
      const pct = Math.pow(1.01, i);
      const yVal = H * 0.9 - (H * 0.8) * Math.min((pct - 1) / (Math.pow(1.01, totalDays) - 1) * 0.85, 0.9);
      if (i === 0) ctx.moveTo(x, yVal); else ctx.lineTo(x, yVal);
    });
    ctx.strokeStyle = '#40916C'; ctx.lineWidth = 2.5; ctx.stroke();
    const lastDay = doneDays[doneDays.length - 1];
    const dayNum = Math.ceil((new Date(lastDay) - start) / 86400000);
    const x = 40 + (W - 60) * (dayNum / totalDays);
    const pct = Math.pow(1.01, doneDays.length - 1);
    const yVal = H * 0.9 - (H * 0.8) * Math.min((pct - 1) / (Math.pow(1.01, totalDays) - 1) * 0.85, 0.9);
    ctx.beginPath(); ctx.arc(x, yVal, 5, 0, Math.PI * 2); ctx.fillStyle = '#74C69D'; ctx.fill();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.3)'; ctx.font = '11px Inter, sans-serif';
  ctx.textAlign = 'center'; ctx.fillText('Días', W / 2, H - 4);
}

function renderVotesRing() {
  const total = STATE.habits.reduce((acc, h) => acc + (h.completedDays?.length || 0), 0);
  const todayChecked = STATE.tracker[today()]?.checked?.length || 0;
  const votes = total + todayChecked;
  document.getElementById('votesCount').textContent = votes;
  const ring = document.getElementById('voteRing');
  const pct = Math.min(votes / 365, 1);
  ring.style.strokeDashoffset = 326.7 - (326.7 * pct);
  ring.style.stroke = '#40916C';
  const breakdown = document.getElementById('votesBreakdown');
  if (!breakdown) return;
  const allTotal = Math.max(votes, 1);
  if (STATE.habits.length === 0) {
    breakdown.innerHTML = '<p style="font-size:0.85rem;color:var(--text-muted)">Agrega hábitos para ver el desglose</p>';
    return;
  }
  breakdown.innerHTML = STATE.habits.slice(0, 4).map(h => {
    const cnt = h.completedDays?.length || 0;
    const pct = Math.round((cnt / allTotal) * 100);
    return `<div class="vote-breakdown-item">
      <span style="font-size:0.8rem;min-width:120px;color:var(--text-secondary)">${h.name.slice(0, 18)}${h.name.length > 18 ? '...' : ''}</span>
      <div class="vote-bar-wrap"><div class="vote-bar" style="width:${pct}%"></div></div>
      <span style="font-size:0.75rem;color:var(--text-muted);min-width:30px;text-align:right">${cnt}</span>
    </div>`;
  }).join('');
}

function renderHabitsStats() {
  const grid = document.getElementById('habitsStatsGrid');
  if (!grid) return;
  if (STATE.habits.length === 0) { grid.innerHTML = ''; return; }
  grid.innerHTML = STATE.habits.map(h => {
    const done = h.completedDays?.length || 0;
    const since = h.createdAt ? Math.ceil((new Date() - new Date(h.createdAt)) / 86400000) + 1 : 1;
    const pct = Math.min(Math.round((done / Math.max(since, 1)) * 100), 100);
    return `<div class="habit-stat-card glass-card">
      <div class="habit-stat-name">${h.name}</div>
      <div class="habit-stat-bar-wrap"><div class="habit-stat-bar" style="width:${pct}%"></div></div>
      <div class="habit-stat-pct">${done} días completados · ${pct}% constancia</div>
    </div>`;
  }).join('');
}

function renderPlateauStage() {
  const totalDone = Object.values(STATE.tracker).filter(v => v.done).length;
  let stage = 0;
  if (totalDone >= 7) stage = 1; if (totalDone >= 30) stage = 2;
  if (totalDone >= 66) stage = 3; if (totalDone >= 100) stage = 4;
  for (let i = 1; i <= 4; i++) document.getElementById(`stage${i}dot`)?.classList.toggle('active', i <= stage + 1);
  const msgs = [
    'Estás en la fase invisible — el trabajo compuesto está en curso.',
    '¡Una semana completa! Los cimientos de tu nuevo yo están establecidos.',
    'Has cruzado las 4 semanas — tu cerebro ya empieza a automatizar estos hábitos.',
    '¡66 días! El hábito es casi automático. El despegue está cerca.',
    '🚀 ¡100 días! Eres la persona que decidiste ser. Hábitos Atómicos en acción.',
  ];
  const msgEl = document.getElementById('plateauMsg');
  if (msgEl) msgEl.textContent = msgs[Math.min(stage, 4)];
}

// =============================================
// 11. MÓDULO: REFLEXIÓN
// =============================================
function renderReview() {
  const dateEl = document.getElementById('reviewDate');
  if (dateEl) dateEl.textContent = formatDateFull(new Date());
  renderReviewHistory();
}

function saveReview() {
  const wentWell = document.getElementById('rWentWell').value.trim();
  const failed = document.getElementById('rFailed').value.trim();
  const adjust = document.getElementById('rAdjust').value.trim();
  if (!wentWell && !failed && !adjust) { showToast('⚠️ Completa al menos una sección', true); return; }
  const review = {
    id: uid(), date: today(), wentWell, failed, adjust,
    identityCheck: STATE.ui.identityCheck, rating: STATE.ui.weekRating
  };
  STATE.reviews.unshift(review);
  saveReviews();
  ['rWentWell', 'rFailed', 'rAdjust'].forEach(id => document.getElementById(id).value = '');
  document.querySelectorAll('.identity-check-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('[data-val="si"]')?.classList.add('active');
  STATE.ui.identityCheck = 'si';
  document.querySelectorAll('.rating-btn').forEach(b => b.classList.remove('active'));
  STATE.ui.weekRating = 0;
  renderReviewHistory();
  showToast('📝 ¡Reflexión guardada en la nube!');
}

function renderReviewHistory() {
  const container = document.getElementById('reviewHistory');
  if (!container) return;
  if (STATE.reviews.length === 0) {
    container.innerHTML = '<div class="empty-state"><span>📝</span><p>Aún no tienes reflexiones guardadas</p></div>';
    return;
  }
  const identityLabels = { si: '💪 Sí', parcial: '🤔 Parcialmente', no: '❤️ No aún' };
  container.innerHTML = STATE.reviews.map(r => `
    <div class="review-card">
      <div class="review-card-header">
        <span class="review-card-date">📅 ${formatDate(r.date)}</span>
        <div style="display:flex;gap:8px;align-items:center">
          ${r.identityCheck ? `<span style="font-size:0.8rem;color:var(--text-muted)">${identityLabels[r.identityCheck] || ''}</span>` : ''}
          ${r.rating ? `<span class="review-card-rating">⭐ ${r.rating}/10</span>` : ''}
          <button class="icon-btn delete" onclick="deleteReview('${r.id}')">🗑️</button>
        </div>
      </div>
      ${r.wentWell ? `<div class="review-detail"><strong>✅ Lo que salió bien</strong>${r.wentWell}</div>` : ''}
      ${r.failed ? `<div class="review-detail"><strong>⚠️ Dónde fallé</strong>${r.failed}</div>` : ''}
      ${r.adjust ? `<div class="review-detail"><strong>🔧 Ajuste</strong>${r.adjust}</div>` : ''}
    </div>
  `).join('');
}

window.deleteReview = function (id) {
  STATE.reviews = STATE.reviews.filter(r => r.id !== id);
  saveReviews();
  renderReviewHistory();
};

// =============================================
// 12. EVENT LISTENERS
// =============================================
function setupEventListeners() {
  document.querySelectorAll('.nav-item').forEach(a => {
    a.addEventListener('click', e => { e.preventDefault(); navigate(a.dataset.page); });
  });
  document.getElementById('saveIdentity')?.addEventListener('click', saveIdentity);
  document.getElementById('openHabitModal')?.addEventListener('click', () => openModal());
  document.getElementById('closeHabitModal')?.addEventListener('click', closeModal);
  document.getElementById('cancelHabit')?.addEventListener('click', closeModal);
  document.getElementById('saveHabit')?.addEventListener('click', saveHabit);
  document.getElementById('habitModal')?.addEventListener('click', e => { if (e.target.id === 'habitModal') closeModal(); });
  document.querySelectorAll('.filter-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      STATE.ui.habitFilter = btn.dataset.filter;
      renderHabits();
    });
  });
  document.querySelectorAll('.freq-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.freq-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      STATE.ui.habitFreq = btn.dataset.freq;
    });
  });
  document.getElementById('prevMonth')?.addEventListener('click', () => {
    STATE.ui.calendarDate.setMonth(STATE.ui.calendarDate.getMonth() - 1); renderCalendar();
  });
  document.getElementById('nextMonth')?.addEventListener('click', () => {
    STATE.ui.calendarDate.setMonth(STATE.ui.calendarDate.getMonth() + 1); renderCalendar();
  });
  document.getElementById('markTodayDone')?.addEventListener('click', markTodayDone);
  document.getElementById('saveReview')?.addEventListener('click', saveReview);
  document.querySelectorAll('.identity-check-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.identity-check-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      STATE.ui.identityCheck = btn.dataset.val;
    });
  });
  document.querySelectorAll('.rating-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.rating-btn').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      STATE.ui.weekRating = parseInt(btn.dataset.val);
    });
  });
  document.getElementById('menuToggle')?.addEventListener('click', () => {
    document.getElementById('sidebar').classList.toggle('open');
    document.getElementById('overlay').classList.toggle('hidden');
  });
  document.getElementById('overlay')?.addEventListener('click', () => {
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('overlay').classList.add('hidden');
  });
  window.addEventListener('hashchange', () => {
    const hash = location.hash.replace('#', '');
    if (['identity', 'scoreboard', 'habits', 'tracker', 'progress', 'review'].includes(hash)) navigate(hash);
  });
  // Onboarding: relanzar desde sidebar
  document.getElementById('relaunchTour')?.addEventListener('click', () => {
    launchOnboarding(true);
    document.getElementById('sidebar').classList.remove('open');
    document.getElementById('overlay').classList.add('hidden');
  });
}

// =============================================
// 13. INICIALIZACIÓN
// =============================================
function showApp(user) {
  STATE.user = user;
  const splash = document.getElementById('splash');
  const authScr = document.getElementById('auth-screen');
  const app = document.getElementById('app');

  splash.style.display = 'none';
  authScr.classList.add('hidden');
  app.classList.remove('hidden');

  // Sidebar user info
  const initials = (user.displayName || user.email || '?').slice(0, 1).toUpperCase();
  document.getElementById('userAvatar').textContent = initials;
  document.getElementById('userName').textContent = user.displayName || 'Usuario';
  document.getElementById('userEmail').textContent = user.email || '';

  // Firestore real-time sync
  subscribeToUserData(user.uid);
  setupEventListeners();

  const hash = location.hash.replace('#', '');
  navigate(['identity', 'scoreboard', 'habits', 'tracker', 'progress', 'review'].includes(hash) ? hash : 'identity');

  // Launch onboarding para nuevos usuarios
  launchOnboarding(false);
}

function showAuth() {
  document.getElementById('splash').style.display = 'none';
  document.getElementById('auth-screen').classList.remove('hidden');
  document.getElementById('app').classList.add('hidden');
}

function init() {
  // Esperar a que Firebase esté listo
  const start = () => {
    // Splash screen 2.5s
    setTimeout(() => {
      window.FB_FUNCS.onAuthStateChanged(window.FB_AUTH, user => {
        if (user) {
          showApp(user);
        } else {
          showAuth();
        }
      });
    }, 2500);
  };

  if (window.FB_FUNCS) {
    start();
  } else {
    window.addEventListener('firebase-ready', start, { once: true });
  }
}

document.addEventListener('DOMContentLoaded', init);

// =============================================
// 14. ONBOARDING WIZARD
// =============================================
const TOTAL_SLIDES = 6;
let obCurrentSlide = 0;

// Llave localStorage para usuarios sin cuenta nueva
const OB_KEY = 'hab_onboarded';

function launchOnboarding(force = false) {
  // Si ya lo vio y no forzamos, no mostramos
  if (!force && localStorage.getItem(OB_KEY) === '1') return;

  const overlay = document.getElementById('onboarding');
  if (!overlay) return;
  obCurrentSlide = 0;
  overlay.classList.remove('hidden');
  renderOnboardingSlide();
}

function renderOnboardingSlide() {
  const slides = document.querySelectorAll('.onboarding-slide');
  slides.forEach((s, i) => s.classList.toggle('visible', i === obCurrentSlide));

  // Dots
  const dotsEl = document.getElementById('onboardingDots');
  if (dotsEl) {
    dotsEl.innerHTML = Array.from({ length: TOTAL_SLIDES }, (_, i) => {
      let cls = 'ob-dot';
      if (i === obCurrentSlide) cls += ' active';
      else if (i < obCurrentSlide) cls += ' done';
      return `<div class="${cls}" onclick="goToSlide(${i})"></div>`;
    }).join('');
  }

  // Botones nav
  const prevBtn = document.getElementById('obPrev');
  const nextBtn = document.getElementById('obNext');
  if (prevBtn) prevBtn.classList.toggle('hidden', obCurrentSlide === 0);
  if (nextBtn) {
    const isLast = obCurrentSlide === TOTAL_SLIDES - 1;
    nextBtn.textContent = isLast ? '🚀 ¡Empezar ahora!' : 'Siguiente →';
    nextBtn.classList.toggle('finish', isLast);
    nextBtn.onclick = isLast ? finishOnboarding : nextSlide;
  }
}

window.goToSlide = function (i) {
  obCurrentSlide = i;
  renderOnboardingSlide();
};

function nextSlide() {
  if (obCurrentSlide < TOTAL_SLIDES - 1) {
    obCurrentSlide++;
    renderOnboardingSlide();
  }
}

function prevSlide() {
  if (obCurrentSlide > 0) {
    obCurrentSlide--;
    renderOnboardingSlide();
  }
}

function finishOnboarding() {
  localStorage.setItem(OB_KEY, '1');
  // Guardar en Firestore si está logueado
  if (STATE.user) {
    saveToFirestore('meta', { onboarded: true, onboardedAt: new Date().toISOString() });
  }
  document.getElementById('onboarding')?.classList.add('hidden');
}

// Exponer al HTML
window.closeTip = function (tipId) {
  const el = document.getElementById(tipId);
  if (el) {
    el.style.animation = 'none';
    el.style.opacity = '0';
    el.style.transform = 'translateY(-10px)';
    el.style.transition = 'opacity 0.25s ease, transform 0.25s ease';
    setTimeout(() => el.style.display = 'none', 250);
    // Recordar que cerró ese tip
    try { localStorage.setItem(`tip_closed_${tipId}`, '1'); } catch (e) { }
  }
};

// Ocultar tips que ya fueron cerrados
function restoreClosedTips() {
  ['tip-identity', 'tip-scoreboard', 'tip-habits', 'tip-tracker', 'tip-progress', 'tip-review'].forEach(id => {
    if (localStorage.getItem(`tip_closed_${id}`) === '1') {
      const el = document.getElementById(id);
      if (el) el.style.display = 'none';
    }
  });
}

// Wire prev button
document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('obPrev')?.addEventListener('click', prevSlide);
  document.getElementById('skipOnboarding')?.addEventListener('click', finishOnboarding);
  restoreClosedTips();
});
