# Inventory barcode search

## Requested change
Add a barcode scanner button at the right end of the Inventory search field, exactly where the screenshot is circled. Keep existing colours, product cards, stock calculations, editing and imports unchanged.

## Confirmed current behaviour
- `src/routes/inventory.tsx` renders the “Search items” field in the product list. Its filter already searches name, category, SKU and barcode, and resets pagination when typing.
- `src/components/barcode-scanner-modal.tsx` provides an existing camera barcode scanner, including camera switching and supported-device flashlight controls.
- There is no scanner button beside this Inventory search field.

## Implementation
1. Place a compact barcode icon button inside the right end of the search field, with the accessible label “Scan barcode to search”. Keep a minimum 44-pixel touch target and prevent search text overlapping it on phones.
2. Reuse `BarcodeScannerModal` in single-scan mode; do not create a second camera scanner or change its behaviour on POS or other screens.
3. When a barcode is read, trim it, preserve leading zeros, close the scanner, place the code in the search field and return to page one. Search within the current store only. In this scan path, prefer exact barcode matches; do not display unrelated products whose barcode merely contains the code. If several products share the same barcode, display all exact matches without guessing.
4. Display matching product cards, including products with zero stock and their existing “Out of stock” label. If no barcode matches, show a clear “No item found for this barcode” message. Clearing or manually editing the field returns to the existing text-search behaviour.
5. Keep manual typing and USB/Bluetooth scanners that type into the focused search field working. The button adds phone-camera searching; scanning never adds stock, changes a product or creates a sale.
6. Translate new labels/messages into English, Kiswahili and French using the existing translation system.

## Files
- `src/routes/inventory.tsx`: button, scanner state, scan result handling and exact-match search mode.
- `src/lib/i18n-sw.ts` and `src/lib/i18n-fr.ts`: new text translations.
- Reuse `src/components/barcode-scanner-modal.tsx` without modifying its shared behaviour.

## Verification
- Test exact matching, leading-zero barcodes, duplicate barcodes, unknown codes and zero-stock results with a small search-rule test if a helper is extracted.
- Check the running Inventory screen on phone and desktop: button placement, scanner opening/closing, pagination reset, matching results and normal search after clearing.
- Use an isolated simulated barcode camera feed where supported; physical camera focus, flashlight and handheld hardware still require a real-device check.
- Read the latest build checks before marking the change complete.

## Scope boundary
This is an Inventory search addition only. It does not alter POS, GRN, stock accounting, payments, synchronization or business permissions.
