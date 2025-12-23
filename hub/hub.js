// Antz Web Dev Tools - Hub Script

document.addEventListener('DOMContentLoaded', async () => {
  // Get current tab
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

  // Update CSP badge with violation count
  if (tab?.id) {
    try {
      const violations = await chrome.runtime.sendMessage({
        type: 'GET_VIOLATIONS',
        tabId: tab.id
      });

      if (violations && violations.length > 0) {
        const badge = document.getElementById('cspBadge');
        badge.textContent = violations.length;
        badge.classList.add('visible');
      }
    } catch (e) {
      // Ignore errors
    }
  }

  // Open CSP Monitor in side panel
  document.getElementById('openCspMonitor').addEventListener('click', async () => {
    if (tab?.id) {
      await chrome.sidePanel.open({ tabId: tab.id });
      window.close(); // Close the popup
    }
  });
});
