# JanitorAI Trending Exporter

Version **1.0.0** is a Tampermonkey userscript that collects character cards from the current JanitorAI page and exports them to JSON.

## Installation

1. Install Tampermonkey in Opera.
2. Open [the v1.0.0 userscript](./JanitorAI%20-%20Trending%20Exporter.user.js) and copy its contents.
3. Create a new script in the Tampermonkey dashboard, replace the template with the copied code, and save it.
4. Open JanitorAI or reload an existing JanitorAI tab. The exporter appears in the lower-right corner.

## Usage

- **Collect Current Page** saves the character cards detected on the current page. Repeat on other pages to collect more results.
- **Export JSON** collects the current page and downloads a JSON file with all saved results.
- **Clear Data** clears the locally collected results.
- **− / +** collapses or expands the panel.

The JSON includes collection timestamps, page paths, card positions, character names and links, raw card text, detected tags, and image URLs when available. This version uses manual navigation and exports JSON.
