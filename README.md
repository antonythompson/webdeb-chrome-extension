# Antz Web Dev Tools

A Chrome extension with web development utilities.

## Features

### CSP Monitor
- Real-time Content Security Policy violation detection
- View current page's CSP headers
- Generate CSP code for multiple server formats:
  - Apache (.htaccess)
  - nginx
  - PHP
  - Node.js/Express
  - HTML meta tag
  - WordPress
  - Laravel
  - Django
- Wildcard domain support (`*.example.com`)
- Multi-line formatted output
- Merge violations with existing CSP
- Multi-tab support

## Installation

1. Clone this repository
2. Open Chrome and go to `chrome://extensions/`
3. Enable "Developer mode" (top right)
4. Click "Load unpacked"
5. Select the extension folder

## Usage

1. Click the extension icon to open the tools hub
2. Click "CSP Monitor" to open the side panel
3. Browse to any page with CSP - violations will be detected automatically
4. Select which domains to include in your CSP
5. Choose your output format and copy the generated code

## License

[WTFPL](LICENSE) - Do What The Fuck You Want To Public License
