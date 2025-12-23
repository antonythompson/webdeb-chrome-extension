// CSP Monitor - Main World Content Script
// Runs in the page's main execution context to capture CSP violations
// Communicates with content.js via postMessage

(function() {
  'use strict';

  // Handler for CSP violations - runs immediately in main world
  function handleViolation(event) {
    console.log('[CSP Monitor MAIN] Violation detected:', event.blockedURI);

    // Post to the isolated world content script
    window.postMessage({
      type: 'CSP_MONITOR_VIOLATION',
      violation: {
        blockedURI: event.blockedURI,
        effectiveDirective: event.effectiveDirective,
        violatedDirective: event.violatedDirective,
        originalPolicy: event.originalPolicy,
        documentURI: event.documentURI,
        sourceFile: event.sourceFile,
        lineNumber: event.lineNumber,
        columnNumber: event.columnNumber,
        sample: event.sample
      }
    }, '*');
  }

  // Listen with capture phase for earliest possible interception
  document.addEventListener('securitypolicyviolation', handleViolation, true);
  window.addEventListener('securitypolicyviolation', handleViolation, true);

  console.log('[CSP Monitor MAIN] Listening for CSP violations in main world');
})();
