# Changelog

## 2.2
- Aligned built-in tag recognition with JanitorAI’s Tags FAQ and preserved existing toolbar labels.
- Split tags in the Excel Characters worksheet into Build In Tags, Custom Tags, and Event Tags.
- Recognized Music Mania and event hashtags, including #musicmania2, #christmas, #christmas2024, and #halloween2024.
- Adjusted Characters column widths and centered Event Tags values.

## 2.1
- Restricted home-page collection to the character grid, excluding My Chats and Recently Viewed.
- Read the selected sort option when JanitorAI omits it from the URL and included Following and Favourite in exported sort labels.
- Clarified Excel sort labels and widened the sorting column in Characters and Duplicates.
- Matched the reference Excel layout, including Duplicates columns, Summary labels, and the Raw Text worksheet name.
- Styled rank links in Duplicates so they are easy to spot.
- Removed the Avatar URL column from Excel and CSV.
- Adjusted Tag Statistics column widths and renamed the percentage column to Percent of total saved.

## 2.0
- Added Excel and CSV alongside JSON, with selectable formats and saved preferences.
- Added automatic multi-page collection, optional start from page 1, and Stop & Export.
- Separated manual collection and saved-data export from automatic collection.
- Recorded active search filters, character metrics, and duplicate occurrences.
- Refined the Excel layout and excluded the Janitor+ promotion from home-page collection.

## 1.9.3
- Matched the reference CSV by quoting fields only when required.

## 1.9.2
- Matched the CSV column layout to the Characters worksheet.
- Moved Raw Text to the last CSV column and flattened its line breaks.

## 1.9.1
- Excluded the Janitor+ subscription promotion from home-page character collection.

## 1.9.0
- Separated exporting saved data from automatic collection.
- Added confirmation before automatically collecting more pages when results are already saved.

## 1.8.1
- Added the script name and duplicate count to the Excel Summary.
- Renamed Build Version to Script Version.

## 1.8.0
- Updated the Excel layout from the reference workbook and moved raw card text to its own worksheet.
- Grouped built-in tags before custom tags and formatted percentages to two decimal places.
- Merged export details into Summary and displayed the timestamp in local time.

## 1.7.0
- Added a Duplicates worksheet for repeated characters, with grouped occurrences, active filters, and links to their original ranks.

## 1.6.3
- Recovered character titles and counters when formatted descriptions contained their own headings.

## 1.6.2
- Read token counts when a decorative badge follows the counter.

## 1.6.1
- Aligned content ratings with JanitorAI’s Limited and Limitless labels.

## 1.6.0
- Added author, message count, token count, and public chat count to the exports.
- Preserved displayed counter values alongside numeric values.

## 1.5.2
- Kept search-toolbar tags out of character rows on single-result pages.
- Recognized built-in tags shown in the search toolbar, including Game.

## 1.5.1
- Added readable active search filters to Excel, CSV, and JSON exports.

## 1.5.0
- Recorded the source page, sort order, and tag filters in Excel, CSV, and JSON exports.

## 1.4.2
- Added a remembered **Start from page 1** option for automatic collection.

## 1.4.1
- Made character ranks continuous across exported pages in Excel and CSV.

## 1.4.0
- Added automatic collection with 1, 3, 5, 10, and custom page counts.
- Added collection progress and **Stop & Export**.
- Saved the page count between sessions.

## 1.3.0
- Renamed **Export selected** to **Collect & Export** and made it the primary action.
- Explicitly saved export format selection and the panel’s collapsed state in Tampermonkey.
- Made the panel scrollable in short windows.

## 1.2.4
- Disabled the widget, collection, and export in [Creators](https://janitorai.com/search?sort=trending&type=creators) search results.

## 1.2.3
- Added support for single-tag search pages such as [Female](https://janitorai.com/search/female?sort=trending).

## 1.2.2
- Filtered descriptions and decorations out of tags in new and previously collected data.

## 1.2.1
- Collected tags from off-screen cards.
- Moved Limited and Limitless into a separate classification column.
- Formatted percentages in the **Tag Statistics** worksheet.

## 1.2.0
- Added Excel, CSV, and JSON export with support for selecting multiple formats.

## 1.1.0
- Restricted the widget, collection, and export to the home and search pages.
- Updated widget visibility during navigation without a page reload.

## 1.0.0
- Released the first widget with manual card collection and JSON export.
