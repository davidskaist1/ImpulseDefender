// --- Impulse Defender Background Service Worker ---

// Listen for messages from popup
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  switch (message.type) {
    case 'CREATE_ALARM':
      createCooldownAlarm(message.itemId, message.delayMs);
      break;
    case 'UPDATE_BADGE':
      updateBadgeCount(message.count);
      break;
  }
});

// Create an alarm for a cooldown item
function createCooldownAlarm(itemId, delayMs) {
  chrome.alarms.create(`cooldown_${itemId}`, {
    delayInMinutes: delayMs / 60000
  });
  refreshBadge();
}

// When an alarm fires (cooldown expired)
chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (!alarm.name.startsWith('cooldown_')) return;

  const itemId = alarm.name.replace('cooldown_', '');
  const data = await chrome.storage.local.get(['items', 'settings']);
  const items = data.items || [];
  const item = items.find(i => i.id === itemId);

  if (!item) return;

  // Check if notifications are enabled
  const syncData = await chrome.storage.sync.get('settings');
  const settings = syncData.settings || {};
  const notificationsEnabled = settings.notifications !== false;

  if (notificationsEnabled) {
    chrome.notifications.create(`unlock_${itemId}`, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title: 'Cooldown Complete!',
      message: `"${item.name}" ($${item.price.toFixed(2)}) is unlocked. Still want it?`,
      buttons: [
        { title: "I don't need it" },
        { title: 'View item' }
      ],
      priority: 2
    });
  }

  refreshBadge();
});

// Handle notification button clicks
chrome.notifications.onButtonClicked.addListener(async (notificationId, buttonIndex) => {
  if (!notificationId.startsWith('unlock_')) return;

  const itemId = notificationId.replace('unlock_', '');

  if (buttonIndex === 0) {
    // "I don't need it" — count as defended
    const data = await chrome.storage.local.get(['items', 'stats']);
    const items = data.items || [];
    const stats = data.stats || { moneySaved: 0, hoursSaved: 0, impulsesDefended: 0, streakStart: null };
    const item = items.find(i => i.id === itemId);

    if (item) {
      stats.moneySaved += item.price;
      stats.hoursSaved += item.hoursCost;
      stats.impulsesDefended += 1;
      if (!stats.streakStart) stats.streakStart = Date.now();

      const newItems = items.filter(i => i.id !== itemId);
      await chrome.storage.local.set({ items: newItems, stats });
    }
  } else if (buttonIndex === 1) {
    // "View item" — open the URL if available
    const data = await chrome.storage.local.get('items');
    const items = data.items || [];
    const item = items.find(i => i.id === itemId);
    if (item && item.url) {
      chrome.tabs.create({ url: item.url });
    }
  }

  chrome.notifications.clear(notificationId);
  refreshBadge();
});

// Notification click (body) opens the popup
chrome.notifications.onClicked.addListener((notificationId) => {
  chrome.notifications.clear(notificationId);
});

// Refresh badge count
async function refreshBadge() {
  const data = await chrome.storage.local.get('items');
  const items = data.items || [];
  const lockedCount = items.filter(i => i.lockedUntil > Date.now()).length;
  updateBadgeCount(lockedCount);
}

function updateBadgeCount(count) {
  if (count > 0) {
    chrome.action.setBadgeText({ text: count.toString() });
    chrome.action.setBadgeBackgroundColor({ color: '#ff4466' });
  } else {
    chrome.action.setBadgeText({ text: '' });
  }
}

// On install, set up initial data
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    // Set default stats
    await chrome.storage.local.set({
      items: [],
      stats: { moneySaved: 0, hoursSaved: 0, impulsesDefended: 0, streakStart: null }
    });

    // Open options page on first install
    chrome.runtime.openOptionsPage();
  }
});

// Periodic badge refresh (every 5 minutes)
chrome.alarms.create('badge_refresh', { periodInMinutes: 5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'badge_refresh') {
    refreshBadge();
  }
});

// Initial badge refresh
refreshBadge();
