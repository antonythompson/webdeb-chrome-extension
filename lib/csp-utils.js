// CSP Monitor - CSP Utilities

const CSPUtils = {
  // Standard CSP directive order
  directiveOrder: [
    'default-src',
    'script-src',
    'style-src',
    'img-src',
    'font-src',
    'connect-src',
    'media-src',
    'object-src',
    'frame-src',
    'child-src',
    'worker-src',
    'manifest-src',
    'base-uri',
    'form-action'
  ],

  /**
   * Build a CSP string from sources grouped by directive
   */
  buildCSPString(sourcesByDirective, options = {}) {
    const { includeSelf = true } = options;
    const directives = [];

    for (const directive of this.directiveOrder) {
      const sources = sourcesByDirective[directive];
      if (sources && sources.length > 0) {
        // Filter out 'self' if we're going to add it, to avoid duplicates
        const filteredSources = sources.filter(s => s !== "'self'");
        const allSources = includeSelf ? ["'self'", ...filteredSources] : filteredSources;
        if (allSources.length > 0) {
          directives.push(`${directive} ${allSources.join(' ')}`);
        }
      }
    }

    // Add any directives not in our standard order
    for (const directive in sourcesByDirective) {
      if (!this.directiveOrder.includes(directive)) {
        const sources = sourcesByDirective[directive];
        if (sources && sources.length > 0) {
          const filteredSources = sources.filter(s => s !== "'self'");
          const allSources = includeSelf ? ["'self'", ...filteredSources] : filteredSources;
          if (allSources.length > 0) {
            directives.push(`${directive} ${allSources.join(' ')}`);
          }
        }
      }
    }

    // If no specific directives, provide a default
    if (directives.length === 0) {
      return includeSelf ? "default-src 'self'" : "default-src 'none'";
    }

    return directives.join('; ');
  },

  /**
   * Generate code for the specified format
   */
  generateCode(format, cspString, options = {}) {
    const { reportOnly = false, multiLine = false } = options;
    const headerName = reportOnly
      ? 'Content-Security-Policy-Report-Only'
      : 'Content-Security-Policy';

    const generators = {
      htaccess: () => this.generateHtaccess(headerName, cspString, multiLine),
      nginx: () => this.generateNginx(headerName, cspString, multiLine),
      php: () => this.generatePHP(headerName, cspString, multiLine),
      nodejs: () => this.generateNodeJS(headerName, cspString, multiLine),
      html: () => this.generateHTML(cspString, reportOnly, multiLine),
      wordpress: () => this.generateWordPress(headerName, cspString, multiLine),
      laravel: () => this.generateLaravel(headerName, cspString, multiLine),
      django: () => this.generateDjango(headerName, cspString, multiLine)
    };

    const generator = generators[format];
    return generator ? generator() : '// Unknown format';
  },

  /**
   * Apache .htaccess
   */
  generateHtaccess(headerName, cspString, multiLine = false) {
    if (multiLine) {
      const directives = cspString.split('; ');
      const formattedDirectives = directives.map((d, i) => {
        const isLast = i === directives.length - 1;
        return `        ${d}${isLast ? '' : '; \\'}`;
      }).join('\n');

      return `# Add this to your .htaccess file
<IfModule mod_headers.c>
    Header set ${headerName} " \\
${formattedDirectives}"
</IfModule>`;
    }

    return `# Add this to your .htaccess file
<IfModule mod_headers.c>
    Header set ${headerName} "${cspString}"
</IfModule>`;
  },

  /**
   * nginx configuration
   */
  generateNginx(headerName, cspString, multiLine = false) {
    if (multiLine) {
      const directives = cspString.split('; ');
      const formattedDirectives = directives.map((d, i) => {
        const isLast = i === directives.length - 1;
        return `        ${d}${isLast ? '' : ';'}`;
      }).join('\n');

      return `# Add this to your nginx server block
add_header ${headerName} "
${formattedDirectives}
    " always;`;
    }

    return `# Add this to your nginx server block
add_header ${headerName} "${cspString}" always;`;
  },

  /**
   * PHP header
   */
  generatePHP(headerName, cspString, multiLine = false) {
    if (multiLine) {
      const directives = cspString.split('; ');
      const formattedDirectives = directives.map((d, i) => {
        const escaped = d.replace(/"/g, '\\"');
        const isLast = i === directives.length - 1;
        return `    "${escaped}${isLast ? '' : '; ' }"`;
      }).join(' .\n');

      return `<?php
// Add this at the top of your PHP file (before any output)
header(
    "${headerName}: " .
${formattedDirectives}
);`;
    }

    const escaped = cspString.replace(/"/g, '\\"');
    return `<?php
// Add this at the top of your PHP file (before any output)
header("${headerName}: ${escaped}");`;
  },

  /**
   * Node.js/Express middleware
   */
  generateNodeJS(headerName, cspString, multiLine = false) {
    if (multiLine) {
      const directives = cspString.split('; ');
      const formattedDirectives = directives.map((d, i) => {
        const escaped = d.replace(/"/g, '\\"');
        const isLast = i === directives.length - 1;
        return `      "${escaped}${isLast ? '' : '; ' }"`;
      }).join(' +\n');

      return `// Express middleware
app.use((req, res, next) => {
  res.setHeader(
    '${headerName}',
${formattedDirectives}
  );
  next();
});

// Or use helmet package:
// npm install helmet
const helmet = require('helmet');
app.use(helmet.contentSecurityPolicy({
  directives: {
    ${this.generateHelmetDirectives(cspString)}
  }
}));`;
    }

    const escaped = cspString.replace(/"/g, '\\"');
    return `// Express middleware
app.use((req, res, next) => {
  res.setHeader(
    '${headerName}',
    "${escaped}"
  );
  next();
});

// Or use helmet package:
// npm install helmet
const helmet = require('helmet');
app.use(helmet.contentSecurityPolicy({
  directives: {
    ${this.generateHelmetDirectives(cspString)}
  }
}));`;
  },

  /**
   * Generate Helmet.js directives object
   */
  generateHelmetDirectives(cspString) {
    const directives = cspString.split(';').map(d => d.trim()).filter(Boolean);
    const lines = [];

    for (const directive of directives) {
      const parts = directive.split(' ');
      const name = parts[0];
      const sources = parts.slice(1);

      // Convert directive name to camelCase
      const camelName = name.replace(/-([a-z])/g, (g) => g[1].toUpperCase());

      // Format sources
      const formattedSources = sources.map(s => {
        if (s.startsWith("'") && s.endsWith("'")) {
          return `"${s}"`;
        }
        return `"${s}"`;
      });

      lines.push(`${camelName}: [${formattedSources.join(', ')}]`);
    }

    return lines.join(',\n    ');
  },

  /**
   * HTML meta tag
   */
  generateHTML(cspString, reportOnly, multiLine = false) {
    const warning = reportOnly
      ? `<!-- Note: Report-Only mode is NOT supported via meta tag -->
<!-- You must use HTTP headers for Content-Security-Policy-Report-Only -->
`
      : `<!-- Add this inside <head> -->
`;

    if (multiLine) {
      const directives = cspString.split('; ');
      const formattedDirectives = directives.map((d, i) => {
        const isLast = i === directives.length - 1;
        return `        ${d}${isLast ? '' : ';'}`;
      }).join('\n');

      return `${warning}<meta http-equiv="Content-Security-Policy" content="
${formattedDirectives}
    ">`;
    }

    return `${warning}<meta http-equiv="Content-Security-Policy" content="${cspString}">`;
  },

  /**
   * WordPress functions.php
   */
  generateWordPress(headerName, cspString, multiLine = false) {
    if (multiLine) {
      const directives = cspString.split('; ');
      const formattedDirectives = directives.map((d, i) => {
        const escaped = d.replace(/"/g, '\\"');
        const isLast = i === directives.length - 1;
        return `        "${escaped}${isLast ? '' : '; ' }"`;
      }).join(' .\n');

      return `<?php
// Add this to your theme's functions.php or a custom plugin

add_action('send_headers', function() {
    header(
        "${headerName}: " .
${formattedDirectives}
    );
});`;
    }

    const escaped = cspString.replace(/"/g, '\\"');
    return `<?php
// Add this to your theme's functions.php or a custom plugin

add_action('send_headers', function() {
    header("${headerName}: ${escaped}");
});`;
  },

  /**
   * Laravel middleware
   */
  generateLaravel(headerName, cspString, multiLine = false) {
    if (multiLine) {
      const directives = cspString.split('; ');
      const formattedDirectives = directives.map((d, i) => {
        const escaped = d.replace(/"/g, '\\"');
        const isLast = i === directives.length - 1;
        return `                "${escaped}${isLast ? '' : '; ' }"`;
      }).join(' .\n');

      return `<?php
// Create: app/Http/Middleware/ContentSecurityPolicy.php

namespace App\\Http\\Middleware;

use Closure;
use Illuminate\\Http\\Request;

class ContentSecurityPolicy
{
    public function handle(Request $request, Closure $next)
    {
        $response = $next($request);

        $response->headers->set(
            '${headerName}',
${formattedDirectives}
        );

        return $response;
    }
}

// Then register in bootstrap/app.php or app/Http/Kernel.php`;
    }

    const escaped = cspString.replace(/"/g, '\\"');
    return `<?php
// Create: app/Http/Middleware/ContentSecurityPolicy.php

namespace App\\Http\\Middleware;

use Closure;
use Illuminate\\Http\\Request;

class ContentSecurityPolicy
{
    public function handle(Request $request, Closure $next)
    {
        $response = $next($request);

        $response->headers->set(
            '${headerName}',
            "${escaped}"
        );

        return $response;
    }
}

// Then register in bootstrap/app.php or app/Http/Kernel.php`;
  },

  /**
   * Django middleware
   */
  generateDjango(headerName, cspString, multiLine = false) {
    if (multiLine) {
      const directives = cspString.split('; ');
      const formattedDirectives = directives.map((d, i) => {
        const escaped = d.replace(/"/g, '\\"');
        const isLast = i === directives.length - 1;
        return `            "${escaped}${isLast ? '' : '; ' }"`;
      }).join('\n');

      return `# Create: middleware/csp.py

class ContentSecurityPolicyMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        response['${headerName}'] = (
${formattedDirectives}
        )
        return response


# Add to settings.py MIDDLEWARE:
# MIDDLEWARE = [
#     'middleware.csp.ContentSecurityPolicyMiddleware',
#     ...
# ]`;
    }

    const escaped = cspString.replace(/"/g, '\\"');
    return `# Create: middleware/csp.py

class ContentSecurityPolicyMiddleware:
    def __init__(self, get_response):
        self.get_response = get_response

    def __call__(self, request):
        response = self.get_response(request)
        response['${headerName}'] = "${escaped}"
        return response


# Add to settings.py MIDDLEWARE:
# MIDDLEWARE = [
#     'middleware.csp.ContentSecurityPolicyMiddleware',
#     ...
# ]`;
  },

  /**
   * Parse a CSP string into an object of directives
   */
  parseCSPString(cspString) {
    const result = {};
    if (!cspString) return result;

    const directives = cspString.split(';').map(d => d.trim()).filter(Boolean);

    for (const directive of directives) {
      const parts = directive.split(/\s+/);
      const name = parts[0];
      const sources = parts.slice(1);

      if (name && sources.length > 0) {
        result[name] = sources;
      }
    }

    return result;
  },

  /**
   * Merge existing CSP with new sources
   */
  mergeCSP(existingCSP, newSources) {
    const result = {};

    // Start with existing CSP
    for (const directive in existingCSP) {
      result[directive] = [...existingCSP[directive]];
    }

    // Add new sources
    for (const directive in newSources) {
      if (!result[directive]) {
        result[directive] = [];
      }

      for (const source of newSources[directive]) {
        // Avoid duplicates
        if (!result[directive].includes(source)) {
          result[directive].push(source);
        }
      }
    }

    return result;
  }
};

// Make available globally
if (typeof window !== 'undefined') {
  window.CSPUtils = CSPUtils;
}
