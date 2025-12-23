// CSP Monitor - Content Script
// Listens for CSP violations and reports them to the background service worker

(function() {
  'use strict';

  // Extract domain/origin from a URI
  function extractSource(blockedURI) {
    if (!blockedURI) return null;

    // Handle special CSP sources
    if (blockedURI === 'inline') return "'unsafe-inline'";
    if (blockedURI === 'eval') return "'unsafe-eval'";
    if (blockedURI === 'wasm-eval') return "'wasm-unsafe-eval'";
    if (blockedURI.startsWith('data:')) return 'data:';
    if (blockedURI.startsWith('blob:')) return 'blob:';

    try {
      const url = new URL(blockedURI);
      // Return origin (protocol + host)
      return url.origin;
    } catch {
      // If URL parsing fails, return the original
      return blockedURI;
    }
  }

  // Map effective directive to standard CSP directive name
  function normalizeDirective(directive) {
    if (!directive) return 'default-src';

    // Remove any "src" suffix variations and normalize
    const directiveMap = {
      'script-src-elem': 'script-src',
      'script-src-attr': 'script-src',
      'style-src-elem': 'style-src',
      'style-src-attr': 'style-src'
    };

    return directiveMap[directive] || directive;
  }

  // Handler for CSP violations
  function handleViolation(event) {
    console.log('[CSP Monitor] Violation detected:', event.blockedURI, event.effectiveDirective);

    const violation = {
      blockedURI: event.blockedURI,
      effectiveDirective: normalizeDirective(event.effectiveDirective),
      violatedDirective: event.violatedDirective,
      originalPolicy: event.originalPolicy,
      documentURI: event.documentURI,
      sourceFile: event.sourceFile,
      lineNumber: event.lineNumber,
      columnNumber: event.columnNumber,
      sample: event.sample,
      // Extracted source for CSP generation
      source: extractSource(event.blockedURI)
    };

    // Send to background script (with retry for sleeping service worker)
    const sendViolation = async (retries = 2) => {
      try {
        const response = await chrome.runtime.sendMessage({
          type: 'CSP_VIOLATION',
          data: violation
        });
        console.log('[CSP Monitor] Message sent, response:', response);
      } catch (err) {
        console.log('[CSP Monitor] Send failed:', err.message, 'retries left:', retries);
        if (retries > 0) {
          setTimeout(() => sendViolation(retries - 1), 100);
        }
      }
    };
    sendViolation();
  }

  // Listen on document with capture phase (catches event earliest)
  document.addEventListener('securitypolicyviolation', handleViolation, true);

  // Also listen on window for redundancy
  window.addEventListener('securitypolicyviolation', handleViolation, true);

  // Inject a script into the page context to catch violations there too
  // This is needed because content scripts run in an isolated world
  function injectPageScript() {
    const script = document.createElement('script');
    script.textContent = `
      (function() {
        document.addEventListener('securitypolicyviolation', function(e) {
          window.postMessage({
            type: 'CSP_VIOLATION_FROM_PAGE',
            violation: {
              blockedURI: e.blockedURI,
              effectiveDirective: e.effectiveDirective,
              violatedDirective: e.violatedDirective,
              originalPolicy: e.originalPolicy,
              documentURI: e.documentURI,
              sourceFile: e.sourceFile,
              lineNumber: e.lineNumber,
              columnNumber: e.columnNumber,
              sample: e.sample
            }
          }, '*');
        }, true);
      })();
    `;
    (document.head || document.documentElement).appendChild(script);
    script.remove();
  }

  // Try to inject immediately
  try {
    injectPageScript();
  } catch (e) {
    // If it fails (CSP might block inline scripts), wait for DOM
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => {
        try { injectPageScript(); } catch (e) { /* CSP blocked it */ }
      });
    }
  }

  // Track sent violations to avoid duplicates
  const sentViolations = new Set();

  function getViolationKey(blockedURI, directive) {
    return `${directive}:${blockedURI}`;
  }

  // Listen for messages from the main world script and injected page script
  window.addEventListener('message', (event) => {
    if (event.source !== window) return;

    if (event.data?.type === 'CSP_MONITOR_VIOLATION' || event.data?.type === 'CSP_VIOLATION_FROM_PAGE') {
      const v = event.data.violation;
      const key = getViolationKey(v.blockedURI, v.effectiveDirective);

      // Skip if already sent
      if (sentViolations.has(key)) return;
      sentViolations.add(key);

      handleViolation({
        blockedURI: v.blockedURI,
        effectiveDirective: v.effectiveDirective,
        violatedDirective: v.violatedDirective,
        originalPolicy: v.originalPolicy,
        documentURI: v.documentURI,
        sourceFile: v.sourceFile,
        lineNumber: v.lineNumber,
        columnNumber: v.columnNumber,
        sample: v.sample
      });
    }
  });

  console.log('[CSP Monitor] Content script loaded, listening for CSP violations');
})();
