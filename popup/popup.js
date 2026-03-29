// --- State ---
const HOURS_PER_YEAR = 2080;
let settings = {};
let items = [];
let stats = { moneySaved: 0, hoursSaved: 0, impulsesDefended: 0, streakStart: null };
let selectedCooldownHours = 24;
let timerInterval = null;

// --- Init ---
document.addEventListener('DOMContentLoaded', async () => {
  await loadData();
  setupTabs();
  setupCalculator();
  setupCooldownPicker();
  renderCooldowns();
  renderStats();
  startTimerUpdates();
});

async function loadData() {
  const syncData = await chrome.storage.sync.get('settings');
  settings = syncData.settings || {};

  const localData = await chrome.storage.local.get(['items', 'stats']);
  items = localData.items || [];
  stats = localData.stats || { moneySaved: 0, hoursSaved: 0, impulsesDefended: 0, streakStart: null };

  // Display wage
  updateWageDisplay();

  // Set default cooldown from settings
  if (settings.defaultCooldown) {
    selectedCooldownHours = settings.defaultCooldown;
  }
}

function getEffectiveWage() {
  const wage = parseFloat(settings.hourlyWage);
  if (!wage) return 0;
  return settings.postTax ? wage : wage * 0.75; // Estimate 25% tax
}

function updateWageDisplay() {
  const wage = getEffectiveWage();
  const display = document.getElementById('wageDisplay');
  if (wage) {
    const taxNote = settings.postTax ? '' : ' (after tax est.)';
    if (settings.wageType === 'salary' && settings.yearlySalary) {
      display.textContent = `$${Number(settings.yearlySalary).toLocaleString()}/yr → $${wage.toFixed(2)}/hr${taxNote}`;
    } else {
      display.textContent = `$${wage.toFixed(2)}/hr${taxNote}`;
    }
    display.style.color = '';
  } else {
    display.textContent = 'Not set — click Edit';
    display.style.color = '#ff9944';
  }
}

// --- Tabs ---
function setupTabs() {
  document.querySelectorAll('.tab').forEach(tab => {
    tab.addEventListener('click', () => {
      document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
      document.querySelectorAll('.tab-content').forEach(c => c.classList.remove('active'));
      tab.classList.add('active');
      document.getElementById(`tab-${tab.dataset.tab}`).classList.add('active');
    });
  });

  document.getElementById('settingsBtn').addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });
}

// --- Calculator ---
function setupCalculator() {
  const priceInput = document.getElementById('itemPrice');
  priceInput.addEventListener('input', calculateCost);

  // Inline wage edit
  document.getElementById('editWageBtn').addEventListener('click', () => {
    document.getElementById('wageBar').style.display = 'none';
    const wageEdit = document.getElementById('wageEdit');
    wageEdit.style.display = 'block';

    // Set the correct toggle state
    const wageType = settings.wageType || 'hourly';
    document.querySelectorAll('.wage-edit-type').forEach(btn => {
      btn.classList.toggle('active', btn.dataset.type === wageType);
    });
    document.getElementById('inlineWage').style.display = wageType === 'hourly' ? 'block' : 'none';
    document.getElementById('inlineSalary').style.display = wageType === 'salary' ? 'block' : 'none';
    document.getElementById('inlineWage').value = settings.hourlyWage || '';
    document.getElementById('inlineSalary').value = settings.yearlySalary || '';

    const activeInput = wageType === 'salary' ? document.getElementById('inlineSalary') : document.getElementById('inlineWage');
    activeInput.focus();
  });

  // Toggle between hourly/salary in popup editor
  document.querySelectorAll('.wage-edit-type').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.wage-edit-type').forEach(b => b.classList.remove('active'));
      btn.classList.add('active');
      const type = btn.dataset.type;
      document.getElementById('inlineWage').style.display = type === 'hourly' ? 'block' : 'none';
      document.getElementById('inlineSalary').style.display = type === 'salary' ? 'block' : 'none';
    });
  });

  document.getElementById('saveWageBtn').addEventListener('click', async () => {
    const activeType = document.querySelector('.wage-edit-type.active').dataset.type;

    if (activeType === 'salary') {
      const salary = parseFloat(document.getElementById('inlineSalary').value);
      if (salary > 0) {
        settings.wageType = 'salary';
        settings.yearlySalary = salary;
        settings.hourlyWage = salary / HOURS_PER_YEAR;
        await chrome.storage.sync.set({ settings });
        updateWageDisplay();
        calculateCost();
      }
    } else {
      const val = parseFloat(document.getElementById('inlineWage').value);
      if (val > 0) {
        settings.wageType = 'hourly';
        settings.hourlyWage = val;
        await chrome.storage.sync.set({ settings });
        updateWageDisplay();
        calculateCost();
      }
    }

    document.getElementById('wageEdit').style.display = 'none';
    document.getElementById('wageBar').style.display = 'flex';
  });

  // Cool down button
  document.getElementById('cooldownBtn').addEventListener('click', saveItemWithCooldown);

  // Buy anyway
  document.getElementById('buyAnywayBtn').addEventListener('click', () => {
    clearCalculator();
  });
}

function calculateCost() {
  const price = parseFloat(document.getElementById('itemPrice').value);
  const wage = getEffectiveWage();
  const resultDiv = document.getElementById('result');
  const pickerDiv = document.getElementById('cooldownPicker');
  const actionsDiv = document.getElementById('actions');

  if (!price || price <= 0 || !wage) {
    resultDiv.style.display = 'none';
    pickerDiv.style.display = 'none';
    actionsDiv.style.display = 'none';
    return;
  }

  const totalHours = price / wage;
  const hours = Math.floor(totalHours);
  const minutes = Math.round((totalHours - hours) * 60);

  // Format display
  let timeStr;
  if (hours === 0) {
    timeStr = `${minutes}m`;
  } else if (minutes === 0) {
    timeStr = `${hours}h`;
  } else {
    timeStr = `${hours}h ${minutes}m`;
  }

  document.getElementById('resultHours').textContent = timeStr;

  // Visual clocks
  const visual = document.getElementById('resultVisual');
  visual.innerHTML = '';
  const clockCount = Math.min(Math.ceil(totalHours), 40);
  for (let i = 0; i < clockCount; i++) {
    const clock = document.createElement('span');
    clock.className = 'clock-icon';
    clock.textContent = '⏰';
    clock.style.animationDelay = `${i * 0.05}s`;
    visual.appendChild(clock);
  }

  // Motivational message
  const msg = document.getElementById('resultMessage');
  if (totalHours >= 40) {
    msg.textContent = "That's a full work week of your life.";
  } else if (totalHours >= 8) {
    msg.textContent = "That's a full work day. Is it worth it?";
  } else if (totalHours >= 4) {
    msg.textContent = "Half a work day. Sleep on it.";
  } else if (totalHours >= 1) {
    msg.textContent = "More than an hour of your life.";
  } else {
    msg.textContent = "Small but they add up fast.";
  }

  resultDiv.style.display = 'block';
  pickerDiv.style.display = 'block';
  actionsDiv.style.display = 'flex';
}

// --- Cooldown Picker ---
function setupCooldownPicker() {
  document.querySelectorAll('.cooldown-opt').forEach(btn => {
    btn.addEventListener('click', () => {
      document.querySelectorAll('.cooldown-opt').forEach(b => b.classList.remove('selected'));
      btn.classList.add('selected');

      const hours = btn.dataset.hours;
      const customInput = document.getElementById('customInput');

      if (hours === 'custom') {
        customInput.style.display = 'block';
        document.getElementById('customHours').focus();
      } else {
        customInput.style.display = 'none';
        selectedCooldownHours = parseInt(hours);
      }
    });
  });

  document.getElementById('customHours').addEventListener('input', (e) => {
    const val = parseInt(e.target.value);
    if (val > 0) selectedCooldownHours = val;
  });

  // Highlight the default from settings
  const defaultBtn = document.querySelector(`.cooldown-opt[data-hours="${settings.defaultCooldown || 24}"]`);
  if (defaultBtn) {
    document.querySelectorAll('.cooldown-opt').forEach(b => b.classList.remove('selected'));
    defaultBtn.classList.add('selected');
  }
}

// --- Save Item ---
async function saveItemWithCooldown() {
  const name = document.getElementById('itemName').value.trim() || 'Unnamed item';
  const price = parseFloat(document.getElementById('itemPrice').value);
  const url = document.getElementById('itemUrl').value.trim();
  const wage = getEffectiveWage();

  if (!price || !wage) return;

  const item = {
    id: Date.now().toString(),
    name,
    price,
    url,
    hoursCost: price / wage,
    cooldownHours: selectedCooldownHours,
    lockedUntil: Date.now() + (selectedCooldownHours * 60 * 60 * 1000),
    createdAt: Date.now()
  };

  items.unshift(item);
  await chrome.storage.local.set({ items });

  // Create alarm
  chrome.runtime.sendMessage({
    type: 'CREATE_ALARM',
    itemId: item.id,
    delayMs: selectedCooldownHours * 60 * 60 * 1000
  });

  clearCalculator();
  renderCooldowns();
  updateBadge();

  // Switch to cooldowns tab
  document.querySelectorAll('.tab')[1].click();
}

function clearCalculator() {
  document.getElementById('itemName').value = '';
  document.getElementById('itemPrice').value = '';
  document.getElementById('itemUrl').value = '';
  document.getElementById('result').style.display = 'none';
  document.getElementById('cooldownPicker').style.display = 'none';
  document.getElementById('actions').style.display = 'none';
}

// --- Render Cooldowns ---
function renderCooldowns() {
  const container = document.getElementById('cooldownList');
  const lockedCount = items.filter(i => i.lockedUntil > Date.now()).length;

  // Update badge
  const badge = document.getElementById('cooldownBadge');
  if (items.length > 0) {
    badge.style.display = 'inline';
    badge.textContent = items.length;
  } else {
    badge.style.display = 'none';
  }

  if (items.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <p>No items cooling down</p>
        <p class="hint">Save an item from the calculator to start a cooldown.</p>
      </div>`;
    return;
  }

  container.innerHTML = items.map(item => {
    const isLocked = item.lockedUntil > Date.now();
    const remaining = item.lockedUntil - Date.now();
    const timerText = isLocked ? formatCountdown(remaining) : 'Unlocked!';

    return `
      <div class="cooldown-item ${isLocked ? 'locked' : 'unlocked'}" data-id="${item.id}">
        <div class="cooldown-item-header">
          <div class="cooldown-item-name">${escapeHtml(item.name)}</div>
          <div class="cooldown-item-lock">${isLocked ? '🔒' : '🔓'}</div>
        </div>
        <div class="cooldown-item-details">
          <div>$${item.price.toFixed(2)} · <span>${formatHours(item.hoursCost)}</span></div>
        </div>
        <div class="cooldown-timer ${isLocked ? '' : 'expired'}">${timerText}</div>
        <div class="cooldown-item-actions">
          ${isLocked ? '' : `
            <button class="btn-didnt-buy" onclick="didntBuy('${item.id}')">Didn't Buy</button>
            ${item.url ? `<button class="btn-visit" onclick="visitItem('${item.id}')">Visit Link</button>` : ''}
            <button class="btn-bought" onclick="boughtItem('${item.id}')">Bought It</button>
          `}
          ${isLocked ? `<button class="btn-bought" onclick="removeItem('${item.id}')">Remove</button>` : ''}
        </div>
      </div>`;
  }).join('');
}

function formatCountdown(ms) {
  if (ms <= 0) return 'Unlocked!';
  const h = Math.floor(ms / 3600000);
  const m = Math.floor((ms % 3600000) / 60000);
  const s = Math.floor((ms % 60000) / 1000);
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function formatHours(h) {
  const hours = Math.floor(h);
  const minutes = Math.round((h - hours) * 60);
  if (hours === 0) return `${minutes}m of your life`;
  if (minutes === 0) return `${hours}h of your life`;
  return `${hours}h ${minutes}m of your life`;
}

// --- Item Actions ---
window.didntBuy = async function(id) {
  const item = items.find(i => i.id === id);
  if (item) {
    stats.moneySaved += item.price;
    stats.hoursSaved += item.hoursCost;
    stats.impulsesDefended += 1;
    if (!stats.streakStart) stats.streakStart = Date.now();
    await chrome.storage.local.set({ stats });
    renderStats();
  }
  await removeItemFromList(id);
};

window.boughtItem = async function(id) {
  stats.streakStart = null;
  await chrome.storage.local.set({ stats });
  renderStats();
  await removeItemFromList(id);
};

window.visitItem = function(id) {
  const item = items.find(i => i.id === id);
  if (item && item.url) {
    chrome.tabs.create({ url: item.url });
  }
};

window.removeItem = async function(id) {
  await removeItemFromList(id);
};

async function removeItemFromList(id) {
  items = items.filter(i => i.id !== id);
  await chrome.storage.local.set({ items });
  renderCooldowns();
  updateBadge();
}

function updateBadge() {
  const count = items.filter(i => i.lockedUntil > Date.now()).length;
  chrome.runtime.sendMessage({ type: 'UPDATE_BADGE', count });
}

// --- Stats ---
function renderStats() {
  document.getElementById('statMoney').textContent = `$${stats.moneySaved.toFixed(0)}`;
  document.getElementById('statHours').textContent = `${stats.hoursSaved.toFixed(1)}h`;
  document.getElementById('statDefended').textContent = stats.impulsesDefended;

  if (stats.streakStart) {
    const days = Math.floor((Date.now() - stats.streakStart) / 86400000);
    document.getElementById('statStreak').textContent = `${days} day${days !== 1 ? 's' : ''}`;
  } else {
    document.getElementById('statStreak').textContent = '0 days';
  }
}

// --- Timer Updates ---
function startTimerUpdates() {
  timerInterval = setInterval(() => {
    renderCooldowns();
  }, 1000);
}

// --- Helpers ---
function escapeHtml(str) {
  const div = document.createElement('div');
  div.textContent = str;
  return div.innerHTML;
}
