# JanitorAI Trending Exporter

Version **2.2** is a Tampermonkey userscript for collecting character cards from JanitorAI’s home page and character search. Export the results to Excel, CSV, or JSON.

## Installation

1. Install [Tampermonkey](https://www.tampermonkey.net/) in your browser.
2. Open the [2.2 userscript](./JanitorAI%20-%20Trending%20Exporter%20v2.2.user.js) and copy its contents.
3. Open **Dashboard** from the Tampermonkey extension menu. Open your existing exporter or create a new userscript, then replace the editor contents with the full script and save.\
   3.1. Optional in Opera or Chrome: If your extension ID matches, paste this address into the address bar: chrome-extension://dhdgffkkebhmkfjojejmpbldmpobfkfo/options.html#nav=dashboard
4. Reload JanitorAI. The exporter appears in the lower-right corner on supported pages.

## Usage

- **Collect Current Page** saves the current results. Repeat with other filters or pages to compare them.
- **Export Saved Data** exports the saved results in the selected formats.
- **Auto Collect & Export** collects the selected number of pages, using the active filters and sort order. Enable **Start from page 1** to begin at the first page. When results are already saved, the panel asks before collecting more.
- **Stop & Export** ends automatic collection and exports what has been saved so far.
- **Clear Data** clears the collected results. Results otherwise remain available after reloading or reopening the browser.

On the home page, collection is limited to the character grid. **My Chats** and **Recently Viewed** are skipped.

## Export formats

- **Excel** includes Characters, Tag Statistics, Summary, and a Raw Text sheet for reference. If a character appears more than once, the Duplicates sheet groups the occurrences. Click a blue, underlined rank to jump to the matching row in Characters. **Percent of total saved** in Tag Statistics is based on unique saved characters.
- **CSV** includes character data, a single Tags column, and a single-line Raw Text field at the end.
- **JSON** includes the original page snapshots and search metadata.

Character exports include the author, messages, tokens, public chat count when displayed, tags, and links. Numeric values derived from abbreviated counters are approximate.

The Excel **Characters** sheet splits tags into **Build In Tags**, **Custom Tags**, and **Event Tags**. Recognized event hashtags go in **Event Tags**. Other hashtags appear in **Custom Tags**.

In Excel, **Sorting By** displays **All time**, **Newest**, **Weekly**, **Trending24H**, or **Relevance** for the corresponding search sort. When applicable, the column combines the audience and sort, for example **Following/All time** or **Favourite/Trending24H**.

## Tested environment

- **OS:** Windows 11
- **Browser:** Opera
- **Userscript manager:** Tampermonkey 5.5.1

If you’ve tested the script in another browser, please share your operating system, browser, and Tampermonkey version, along with what worked. That helps us document which setups are confirmed to work.

See the [changelog](./CHANGELOG.md) for version history.
