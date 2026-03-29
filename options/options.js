const DEFAULT_SITES = [
  'amazon.com', 'amazon.co.uk', 'ebay.com', 'walmart.com',
  'target.com', 'bestbuy.com', 'etsy.com', 'aliexpress.com',
  'shopify.com', 'wish.com', 'newegg.com', 'wayfair.com'
];

const HOURS_PER_YEAR = 2080; // 40 hrs/week × 52 weeks

const DEFAULT_SETTINGS = {
  wageType: 'hourly', // 'hourly' or 'salary'
  hourlyWage: '',
  yearlySalary: '',
  postTax: false,
  defaultCooldown: 24,
  customCooldownHours: '',
  autoDetect: true,
  cartIntercept: true,
  notifications: true,
  shoppingSites: DEFAULT_SITES
};

let currentSites = [];

// Load settings on page open
document.addEventListener('DOMContentLoaded', loadSettings);

async function loadSettings() {
  const data = await chrome.storage.sync.get('settings');
  const s = { ...DEFAULT_SETTINGS, ...data.settings };

  // Wage type toggle
  setWageType(s.wageType || 'hourly');
  document.getElementById('hourlyWage').value = s.hourlyWage;
  document.getElementById('yearlySalary').value = s.yearlySalary;
  document.getElementById('postTax').checked = s.postTax;
  document.getElementById('autoDetect').checked = s.autoDetect;
  document.getElementById('cartIntercept').checked = s.cartIntercept;
  document.getElementById('notifications').checked = s.notifications;

  if (![1, 4, 12, 24, 48, 72, 168].includes(s.defaultCooldown)) {
    document.getElementById('defaultCooldown').value = 'custom';
    document.getElementById('customCooldownGroup').style.display = 'block';
    document.getElementById('customCooldownHours').value = s.defaultCooldown;
  } else {
    document.getElementById('defaultCooldown').value = s.defaultCooldown;
  }

  currentSites = s.shoppingSites || DEFAULT_SITES;
  renderSiteList();
  updateCalculatedWage();
}

// --- Wage type toggle ---
function setWageType(type) {
  document.querySelectorAll('.wage-type-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.type === type);
  });
  document.getElementById('hourlyWageGroup').style.display = type === 'hourly' ? 'block' : 'none';
  document.getElementById('salaryGroup').style.display = type === 'salary' ? 'block' : 'none';
  document.getElementById('calculatedWageDisplay').style.display = type === 'salary' ? 'block' : 'none';
}

document.querySelectorAll('.wage-type-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    setWageType(btn.dataset.type);
    updateCalculatedWage();
  });
});

document.getElementById('yearlySalary').addEventListener('input', updateCalculatedWage);

function updateCalculatedWage() {
  const salary = parseFloat(document.getElementById('yearlySalary').value);
  const display = document.getElementById('calculatedHourly');
  if (salary > 0) {
    const hourly = salary / HOURS_PER_YEAR;
    display.textContent = `$${hourly.toFixed(2)}/hr`;
  } else {
    display.textContent = '$0.00/hr';
  }
}

function getActiveWageType() {
  const active = document.querySelector('.wage-type-btn.active');
  return active ? active.dataset.type : 'hourly';
}

function renderSiteList() {
  const container = document.getElementById('siteList');
  container.innerHTML = '';
  currentSites.forEach((site, i) => {
    const tag = document.createElement('span');
    tag.className = 'site-tag';
    tag.innerHTML = `${site} <button class="remove-site" data-index="${i}">&times;</button>`;
    container.appendChild(tag);
  });

  container.querySelectorAll('.remove-site').forEach(btn => {
    btn.addEventListener('click', () => {
      currentSites.splice(parseInt(btn.dataset.index), 1);
      renderSiteList();
    });
  });
}

// Custom cooldown toggle
document.getElementById('defaultCooldown').addEventListener('change', (e) => {
  const group = document.getElementById('customCooldownGroup');
  group.style.display = e.target.value === 'custom' ? 'block' : 'none';
});

// Add site
document.getElementById('addSiteBtn').addEventListener('click', () => {
  const input = document.getElementById('newSite');
  const site = input.value.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  if (site && !currentSites.includes(site)) {
    currentSites.push(site);
    renderSiteList();
    input.value = '';
  }
});

document.getElementById('newSite').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') document.getElementById('addSiteBtn').click();
});

// Save
document.getElementById('saveBtn').addEventListener('click', async () => {
  const cooldownSelect = document.getElementById('defaultCooldown').value;
  let defaultCooldown;
  if (cooldownSelect === 'custom') {
    defaultCooldown = parseInt(document.getElementById('customCooldownHours').value) || 24;
  } else {
    defaultCooldown = parseInt(cooldownSelect);
  }

  const wageType = getActiveWageType();
  const yearlySalary = parseFloat(document.getElementById('yearlySalary').value) || '';
  let hourlyWage;

  if (wageType === 'salary' && yearlySalary) {
    hourlyWage = yearlySalary / HOURS_PER_YEAR;
  } else {
    hourlyWage = parseFloat(document.getElementById('hourlyWage').value) || '';
  }

  const settings = {
    wageType,
    hourlyWage,
    yearlySalary,
    postTax: document.getElementById('postTax').checked,
    defaultCooldown,
    autoDetect: document.getElementById('autoDetect').checked,
    cartIntercept: document.getElementById('cartIntercept').checked,
    notifications: document.getElementById('notifications').checked,
    shoppingSites: currentSites
  };

  await chrome.storage.sync.set({ settings });

  const status = document.getElementById('saveStatus');
  status.textContent = 'Settings saved!';
  setTimeout(() => { status.textContent = ''; }, 2000);
});

// Reset stats
document.getElementById('resetStats').addEventListener('click', async () => {
  if (confirm('Reset all your stats? This cannot be undone.')) {
    await chrome.storage.local.set({
      stats: { moneySaved: 0, hoursSaved: 0, impulsesDefended: 0, streakStart: null }
    });
    const status = document.getElementById('saveStatus');
    status.textContent = 'Stats reset!';
    setTimeout(() => { status.textContent = ''; }, 2000);
  }
});

// Clear items
document.getElementById('clearItems').addEventListener('click', async () => {
  if (confirm('Delete all saved cooldown items? This cannot be undone.')) {
    await chrome.storage.local.set({ items: [] });
    const status = document.getElementById('saveStatus');
    status.textContent = 'All items cleared!';
    setTimeout(() => { status.textContent = ''; }, 2000);
  }
});

// Export data
document.getElementById('exportData').addEventListener('click', async () => {
  const data = await chrome.storage.local.get(null);
  const syncData = await chrome.storage.sync.get(null);
  const exportObj = { local: data, sync: syncData, exportedAt: new Date().toISOString() };
  const blob = new Blob([JSON.stringify(exportObj, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `impulse-defender-backup-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(url);
});
