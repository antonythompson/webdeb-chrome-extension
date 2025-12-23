// CSP Monitor - Popup/Side Panel Script

class CSPMonitorPopup {
  constructor() {
    this.tabId = null;
    this.tabUrl = null;
    this.violations = [];
    this.selectedDomains = {}; // { "directive:source": { enabled: true, wildcard: false } }
    this.currentFormat = 'htaccess';
    this.existingCSP = null;
    this.parsedExistingCSP = {};
    this.storageListener = null;
    this.init();
  }

  async init() {
    // Get current tab
    await this.loadCurrentTab();

    if (!this.tabId) return;

    // Load data for this tab
    await this.loadTabData();

    // Set up event listeners
    this.setupEventListeners();

    // Listen for tab switches
    chrome.tabs.onActivated.addListener(async (activeInfo) => {
      console.log('[CSP Monitor UI] Tab activated:', activeInfo.tabId);
      await this.switchToTab(activeInfo.tabId);
    });

    // Listen for tab URL changes
    chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
      if (tabId === this.tabId && changeInfo.url) {
        console.log('[CSP Monitor UI] Tab URL changed:', changeInfo.url);
        this.tabUrl = changeInfo.url;
        await this.loadTabData();
      }
    });

    // Initial render
    this.render();
  }

  async loadCurrentTab() {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    this.tabId = tab?.id;
    this.tabUrl = tab?.url;
    console.log('[CSP Monitor UI] Current tab:', this.tabId, this.tabUrl);
  }

  async switchToTab(tabId) {
    // Get tab info
    try {
      const tab = await chrome.tabs.get(tabId);
      this.tabId = tab.id;
      this.tabUrl = tab.url;
      console.log('[CSP Monitor UI] Switched to tab:', this.tabId, this.tabUrl);
      await this.loadTabData();
    } catch (e) {
      console.log('[CSP Monitor UI] Could not switch to tab:', e);
    }
  }

  async loadTabData() {
    // Reset state
    this.violations = [];
    this.selectedDomains = {};
    this.existingCSP = null;
    this.parsedExistingCSP = {};

    // Update domain display
    this.updateDomainDisplay();

    // Remove old storage listener
    if (this.storageListener) {
      chrome.storage.onChanged.removeListener(this.storageListener);
    }

    // Load data for current tab
    await this.loadViolations();
    console.log('[CSP Monitor UI] Loaded violations:', this.violations.length);

    await this.loadSelectedDomains();
    await this.fetchCurrentCSP();

    // Set up storage listener for this tab
    this.storageListener = (changes, area) => {
      if (area === 'session') {
        const violationsKey = `violations_${this.tabId}`;
        if (changes[violationsKey]) {
          console.log('[CSP Monitor UI] Violations updated:', changes[violationsKey].newValue?.length);
          this.violations = changes[violationsKey].newValue || [];
          this.render();
        }
      }
    };
    chrome.storage.onChanged.addListener(this.storageListener);

    // Render
    this.render();
  }

  updateDomainDisplay() {
    const domainEl = document.getElementById('currentDomain');
    const urlEl = document.getElementById('currentUrl');

    if (this.tabUrl && this.tabUrl.startsWith('http')) {
      try {
        const url = new URL(this.tabUrl);
        domainEl.textContent = url.hostname;
        urlEl.textContent = this.tabUrl;
        urlEl.title = this.tabUrl;
      } catch {
        domainEl.textContent = 'Unknown';
        urlEl.textContent = '';
      }
    } else {
      domainEl.textContent = this.tabUrl ? 'Not a web page' : 'No page loaded';
      urlEl.textContent = this.tabUrl || '';
    }
  }

  async fetchCurrentCSP() {
    if (!this.tabUrl || !this.tabUrl.startsWith('http')) return;

    try {
      const response = await chrome.runtime.sendMessage({
        type: 'FETCH_CSP_HEADER',
        url: this.tabUrl
      });

      if (response?.csp) {
        this.existingCSP = response.csp;
        this.parsedExistingCSP = CSPUtils.parseCSPString(response.csp);
        this.renderCurrentCSP();
      } else {
        this.existingCSP = null;
        this.parsedExistingCSP = {};
        this.renderCurrentCSP();
      }
    } catch (err) {
      console.log('Failed to fetch CSP:', err);
    }
  }

  renderCurrentCSP() {
    const container = document.getElementById('currentCsp');
    const statusEl = document.getElementById('cspStatus');
    const directivesEl = document.getElementById('cspDirectives');

    container.style.display = 'block';

    if (this.existingCSP) {
      statusEl.innerHTML = '<span class="status-badge status-active">CSP Active</span>';

      const directives = Object.entries(this.parsedExistingCSP);
      if (directives.length > 0) {
        directivesEl.innerHTML = directives.map(([directive, sources]) => `
          <div class="directive-preview">
            <span class="directive-name">${directive}</span>
            <span class="directive-sources">${sources.join(' ')}</span>
          </div>
        `).join('');
      } else {
        directivesEl.innerHTML = '';
      }
    } else {
      statusEl.innerHTML = '<span class="status-badge status-none">No CSP Header</span>';
      directivesEl.innerHTML = '';
    }
  }

  async loadViolations() {
    const response = await chrome.runtime.sendMessage({
      type: 'GET_VIOLATIONS',
      tabId: this.tabId
    });
    this.violations = response || [];
  }

  async loadSelectedDomains() {
    const response = await chrome.runtime.sendMessage({
      type: 'GET_SELECTED_DOMAINS',
      tabId: this.tabId
    });
    this.selectedDomains = response || {};
  }

  async saveSelectedDomains() {
    await chrome.runtime.sendMessage({
      type: 'UPDATE_SELECTED_DOMAINS',
      tabId: this.tabId,
      domains: this.selectedDomains
    });
  }

  setupEventListeners() {
    // Clear button
    document.getElementById('clearBtn').addEventListener('click', async () => {
      await chrome.runtime.sendMessage({
        type: 'CLEAR_VIOLATIONS',
        tabId: this.tabId
      });
      this.violations = [];
      this.selectedDomains = {};
      this.render();
    });

    // Refresh CSP button
    document.getElementById('refreshCspBtn').addEventListener('click', async () => {
      await this.fetchCurrentCSP();
      this.updateCodeOutput();
    });

    // Format tabs
    document.querySelectorAll('.tab').forEach(tab => {
      tab.addEventListener('click', (e) => {
        document.querySelectorAll('.tab').forEach(t => t.classList.remove('active'));
        e.target.classList.add('active');
        this.currentFormat = e.target.dataset.format;
        this.updateCodeOutput();
      });
    });

    // Copy button
    document.getElementById('copyBtn').addEventListener('click', async () => {
      const code = document.querySelector('#codeOutput code').textContent;
      await navigator.clipboard.writeText(code);

      const btn = document.getElementById('copyBtn');
      btn.classList.add('copied');
      btn.querySelector('.copy-text').textContent = 'Copied!';

      setTimeout(() => {
        btn.classList.remove('copied');
        btn.querySelector('.copy-text').textContent = 'Copy';
      }, 2000);
    });

    // Options
    ['includeSelf', 'reportOnly', 'mergeExisting', 'multiLine'].forEach(id => {
      document.getElementById(id).addEventListener('change', () => {
        this.updateCodeOutput();
      });
    });
  }

  render() {
    const hasViolations = this.violations.length > 0;
    document.getElementById('noViolations').style.display = hasViolations ? 'none' : 'block';
    document.getElementById('violations').style.display = hasViolations ? 'block' : 'none';

    if (hasViolations) {
      this.renderViolations();
      this.updateCodeOutput();
    }
  }

  renderViolations() {
    const container = document.getElementById('violationsList');
    const grouped = this.groupByDirective();

    container.innerHTML = Object.entries(grouped).map(([directive, items]) => `
      <div class="directive-group">
        <div class="directive-header">
          <span class="directive-name">${directive}</span>
          <span class="directive-count">${items.length}</span>
        </div>
        <div class="violation-items">
          ${items.map(item => this.renderViolationItem(item, directive)).join('')}
        </div>
      </div>
    `).join('');

    // Add checkbox and wildcard listeners
    container.querySelectorAll('.violation-checkbox').forEach(checkbox => {
      checkbox.addEventListener('change', async (e) => {
        const key = e.target.dataset.key;
        if (!this.selectedDomains[key]) {
          this.selectedDomains[key] = { enabled: true, wildcard: false };
        }
        this.selectedDomains[key].enabled = e.target.checked;
        await this.saveSelectedDomains();
        this.updateCodeOutput();
      });
    });

    container.querySelectorAll('.wildcard-checkbox').forEach(checkbox => {
      checkbox.addEventListener('change', async (e) => {
        const key = e.target.dataset.key;
        if (!this.selectedDomains[key]) {
          this.selectedDomains[key] = { enabled: true, wildcard: false };
        }
        this.selectedDomains[key].wildcard = e.target.checked;
        await this.saveSelectedDomains();
        this.updateWildcardPreview(e.target);
        this.updateCodeOutput();
      });
    });
  }

  updateWildcardPreview(checkbox) {
    const sourceEl = checkbox.closest('.violation-item').querySelector('.violation-source');
    const key = checkbox.dataset.key;
    const source = key.split(':').slice(1).join(':');
    const wildcardSource = this.toWildcard(source);

    if (checkbox.checked && wildcardSource !== source) {
      sourceEl.innerHTML = `<span class="original-source">${this.escapeHtml(source)}</span> <span class="arrow">→</span> <span class="wildcard-source">${this.escapeHtml(wildcardSource)}</span>`;
    } else {
      sourceEl.textContent = source;
    }
  }

  toWildcard(source) {
    // Convert https://www.example.com to *.example.com
    // or https://sub.example.com to *.example.com
    if (source.startsWith("'") || source === 'data:' || source === 'blob:') {
      return source; // Can't wildcard special sources
    }

    try {
      const url = new URL(source);
      const parts = url.hostname.split('.');

      // Need at least 2 parts for a wildcard
      if (parts.length >= 2) {
        // Get the registrable domain (last 2 parts, or 3 for co.uk etc)
        const tld = parts.slice(-2).join('.');
        return `*.${tld}`;
      }
      return source;
    } catch {
      return source;
    }
  }

  renderViolationItem(item, directive) {
    const key = `${directive}:${item.source}`;
    const config = this.selectedDomains[key] || { enabled: true, wildcard: false };
    const isUnsafe = item.source?.includes('unsafe');
    const isData = item.source === 'data:' || item.source === 'blob:';
    const canWildcard = !isUnsafe && !isData && item.source && !item.source.startsWith("'");

    let sourceClass = '';
    if (isUnsafe) sourceClass = 'source-unsafe';
    else if (isData) sourceClass = 'source-data';

    const displaySource = config.wildcard && canWildcard
      ? `<span class="original-source">${this.escapeHtml(item.source)}</span> <span class="arrow">→</span> <span class="wildcard-source">${this.escapeHtml(this.toWildcard(item.source))}</span>`
      : this.escapeHtml(item.source || 'unknown');

    return `
      <div class="violation-item">
        <input type="checkbox"
               class="violation-checkbox"
               data-key="${key}"
               ${config.enabled !== false ? 'checked' : ''}>
        <div class="violation-details">
          <div class="violation-source ${sourceClass}">${displaySource}</div>
          <div class="violation-uri" title="${this.escapeHtml(item.blockedURI || '')}">${this.escapeHtml(item.blockedURI || '')}</div>
        </div>
        ${canWildcard ? `
          <label class="wildcard-toggle" title="Use wildcard (*.domain.com)">
            <input type="checkbox"
                   class="wildcard-checkbox"
                   data-key="${key}"
                   ${config.wildcard ? 'checked' : ''}>
            <span class="wildcard-label">*.</span>
          </label>
        ` : ''}
      </div>
    `;
  }

  groupByDirective() {
    const grouped = {};

    for (const violation of this.violations) {
      const directive = violation.effectiveDirective || 'default-src';
      if (!grouped[directive]) {
        grouped[directive] = [];
      }

      // Only add if source is unique within this directive
      const exists = grouped[directive].some(v => v.source === violation.source);
      if (!exists) {
        grouped[directive].push(violation);
      }
    }

    return grouped;
  }

  getSelectedSourcesByDirective() {
    const result = {};

    for (const violation of this.violations) {
      const directive = violation.effectiveDirective || 'default-src';
      const key = `${directive}:${violation.source}`;
      const config = this.selectedDomains[key] || { enabled: true, wildcard: false };

      if (config.enabled !== false && violation.source) {
        if (!result[directive]) {
          result[directive] = new Set();
        }

        const source = config.wildcard ? this.toWildcard(violation.source) : violation.source;
        result[directive].add(source);
      }
    }

    // Convert Sets to Arrays
    for (const directive in result) {
      result[directive] = Array.from(result[directive]);
    }

    return result;
  }

  updateCodeOutput() {
    const includeSelf = document.getElementById('includeSelf').checked;
    const reportOnly = document.getElementById('reportOnly').checked;
    const mergeExisting = document.getElementById('mergeExisting').checked;
    const multiLine = document.getElementById('multiLine').checked;

    let sourcesByDirective = this.getSelectedSourcesByDirective();

    // Merge with existing CSP if enabled
    if (mergeExisting && this.parsedExistingCSP) {
      sourcesByDirective = CSPUtils.mergeCSP(this.parsedExistingCSP, sourcesByDirective);
    }

    const cspString = CSPUtils.buildCSPString(sourcesByDirective, { includeSelf });
    const code = CSPUtils.generateCode(this.currentFormat, cspString, { reportOnly, multiLine });

    document.querySelector('#codeOutput code').textContent = code;
  }

  escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
  }
}

// Initialize when DOM is ready
document.addEventListener('DOMContentLoaded', () => {
  new CSPMonitorPopup();
});
