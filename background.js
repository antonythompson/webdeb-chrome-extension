// CSP Monitor - Background Service Worker

// Store violations per tab (session storage - cleared on browser close)
const getViolationsKey = (tabId) => `violations_${tabId}`;

// Track URLs to detect actual navigation
const tabUrls = new Map();

// Side panel behavior (popup handles opening)
chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false }).catch(() => {});

console.log('[CSP Monitor BG] Service worker started');

// Listen for messages from content scripts
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('[CSP Monitor BG] Message received:', message.type);

  if (message.type === 'CSP_VIOLATION') {
    console.log('[CSP Monitor BG] Received violation:', message.data.blockedURI, 'tab:', sender.tab?.id);
    handleViolation(message.data, sender.tab?.id);
    sendResponse({ success: true });
    return false; // Sync response
  } else if (message.type === 'GET_VIOLATIONS') {
    console.log('[CSP Monitor BG] GET_VIOLATIONS for tab:', message.tabId);
    getViolations(message.tabId).then(violations => {
      console.log('[CSP Monitor BG] Returning violations:', violations.length);
      sendResponse(violations);
    });
    return true; // Keep channel open for async response
  } else if (message.type === 'CLEAR_VIOLATIONS') {
    clearViolations(message.tabId).then(sendResponse);
    return true;
  } else if (message.type === 'UPDATE_SELECTED_DOMAINS') {
    updateSelectedDomains(message.tabId, message.domains).then(sendResponse);
    return true;
  } else if (message.type === 'GET_SELECTED_DOMAINS') {
    getSelectedDomains(message.tabId).then(sendResponse);
    return true;
  } else if (message.type === 'FETCH_CSP_HEADER') {
    fetchCSPHeader(message.url).then(sendResponse);
    return true;
  }
});

// Fetch CSP header from a URL
async function fetchCSPHeader(url) {
  try {
    const response = await fetch(url, {
      method: 'HEAD',
      credentials: 'omit',
      cache: 'no-cache'
    });

    const csp = response.headers.get('Content-Security-Policy') ||
                response.headers.get('Content-Security-Policy-Report-Only');

    console.log('[CSP Monitor BG] Fetched CSP header:', csp ? 'found' : 'not found');
    return { csp: csp || null };
  } catch (err) {
    console.log('[CSP Monitor BG] Failed to fetch CSP:', err.message);
    return { csp: null, error: err.message };
  }
}

// Handle new CSP violation
async function handleViolation(violation, tabId) {
  if (!tabId) {
    console.log('[CSP Monitor BG] No tabId, ignoring violation');
    return;
  }

  const key = getViolationsKey(tabId);
  const result = await chrome.storage.session.get(key);
  const violations = result[key] || [];

  // Check for duplicate (same blocked URI and directive)
  const isDuplicate = violations.some(v =>
    v.blockedURI === violation.blockedURI &&
    v.effectiveDirective === violation.effectiveDirective
  );

  if (!isDuplicate) {
    violations.push({
      ...violation,
      id: Date.now() + Math.random().toString(36).substr(2, 9),
      timestamp: Date.now()
    });

    await chrome.storage.session.set({ [key]: violations });
    updateBadge(tabId, violations.length);
    console.log('[CSP Monitor BG] Stored violation for tab', tabId, ', total:', violations.length);
  } else {
    console.log('[CSP Monitor BG] Duplicate violation, skipped');
  }
}

// Get violations for a tab
async function getViolations(tabId) {
  const key = getViolationsKey(tabId);
  const result = await chrome.storage.session.get(key);
  return result[key] || [];
}

// Clear violations for a tab
async function clearViolations(tabId) {
  const key = getViolationsKey(tabId);
  await chrome.storage.session.remove(key);
  updateBadge(tabId, 0);
  return { success: true };
}

// Update selected domains for CSP generation
async function updateSelectedDomains(tabId, domains) {
  const key = `selected_domains_${tabId}`;
  await chrome.storage.session.set({ [key]: domains });
  return { success: true };
}

// Get selected domains
async function getSelectedDomains(tabId) {
  const key = `selected_domains_${tabId}`;
  const result = await chrome.storage.session.get(key);
  return result[key] || {};
}

// Update extension badge with violation count
function updateBadge(tabId, count) {
  const text = count > 0 ? count.toString() : '';
  const color = count > 0 ? '#e74c3c' : '#4a5568';

  chrome.action.setBadgeText({ text, tabId });
  chrome.action.setBadgeBackgroundColor({ color, tabId });
}

// Clean up when tab is closed
chrome.tabs.onRemoved.addListener((tabId) => {
  const violationsKey = getViolationsKey(tabId);
  const domainsKey = `selected_domains_${tabId}`;
  chrome.storage.session.remove([violationsKey, domainsKey]);
  tabUrls.delete(tabId);
});

// Reset violations only when navigating to a different URL
chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  if (changeInfo.url) {
    const previousUrl = tabUrls.get(tabId);
    if (previousUrl && previousUrl !== changeInfo.url) {
      console.log('[CSP Monitor BG] URL changed, clearing violations for tab:', tabId);
      clearViolations(tabId);
    }
    tabUrls.set(tabId, changeInfo.url);
  }
});

// Context menu for opening side panel
chrome.runtime.onInstalled.addListener(() => {
  chrome.contextMenus.create({
    id: 'openSidePanel',
    title: 'Open CSP Monitor Panel',
    contexts: ['action']
  });
});

chrome.contextMenus.onClicked.addListener((info, tab) => {
  if (info.menuItemId === 'openSidePanel' && tab?.id) {
    chrome.sidePanel.open({ tabId: tab.id });
  }
});
