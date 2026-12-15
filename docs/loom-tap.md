# Loom Tap

Tap or Scan. Every Connection.

The digital business profile is free. The optional sticker, business card and counter stand all open the existing published profile. A customer opens the phone’s website notification, with no Loom account or writer app required.

## Prepare an accessory

1. Open **Admin → NFC Studio**, search for a business, and check its public status. The studio checks the published profile JSON at the configured production origin. An unpublished, inactive or unreachable destination is flagged. You can still prepare its URL.
2. Register one inventory entry per physical tag. Select the product and chip, add a label and placement, and optionally record private notes and the unit cost in rupees. The business NFC URL works on its own. The registered URL adds an immutable application tag ID for placement reporting. A replacement gets a new inventory entry and ID.
3. Use an NFC-enabled Android phone with a compatible browser over HTTPS. Keep only the intended tag near the antenna. **Write blank NFC tag** requests an empty writable tag. To reuse a tag, inspect its contents first, then explicitly confirm overwrite. A completed write and a matching read-back are separate operations. **Verify by read-back** checks for exactly one URI record matching the registered URL. Browser and platform errors are shown in the studio. [Chrome Web NFC guide](https://developer.chrome.com/docs/capabilities/nfc)
4. An external writer is also supported. In NFC Tools select **Write → Add a record → URL / URI**, paste the studio URL, write it, then scan it in **Read** and open the profile. Paste the URI actually read into the studio to record a *manual* verification. The reader’s hardware serial number is never needed.
5. Optional permanent locking requires Web NFC read-back verification, an explicit irreversible-action confirmation, and a fresh matching read. A successful lock is recorded before checking the URI again. If the connection is interrupted, read the tag and refresh inventory before attempting another operation. Physical changes can succeed even if inventory saving loses connectivity.
6. Mark the tested accessory distributed. Inactive and replaced inventory records remain available for reporting. Their physical URLs continue to open the business. Fix the profile through the usual draft/publish flow. Reprogramming is unnecessary for ordinary profile edits.
7. For a combined product, first generate a QR proof in **QR Studio**. The PNG and SVG keep the QR URL. Install the NFC tag, scan the QR proof and read the tag. Select the verified inventory entry, enter both observed URLs and confirm both opened the correct profile. A matching pair and a locally decoded QR enable the **TAP OR SCAN / One QR. Every Connection.** print layout. Use the counter sign, visiting card or shop sticker layout for the actual accessory.

### Capacity and installation

NTAG213, NTAG215 and NTAG216 provide 144, 504 and 888 bytes of user memory respectively. NTAG213 is the default. For other writable NDEF tags, enter the usable capacity specified by the supplier. The studio estimates UTF-8 URI bytes without assuming prefix compression, adds the identifier byte, NDEF record header and type, short or extended length, Type 2 TLV and terminator, and reserves eight extra bytes. The physical write remains the final capacity check. A future shorter first-party origin or route would require its own permanent routing and compatibility plan. [NXP NTAG21x data sheet](https://www.nxp.com/docs/en/data-sheet/NTAG213_215_216.pdf)

Keep the QR visible. Test after mounting, particularly on metal. Ordinary tags can be copied or replaced. A read-only tag protects its stored contents against rewriting and provides no proof of identity, purchase or physical access.

## Reporting and privacy

Analytics, business drilldowns, monthly print/PDF reports and CSV exports use Asia/Kolkata calendar days. Select **Reporting month** and a business drilldown for the printable Loom Monthly Insights report. The current month runs through today. Source filters apply to totals, charts, tables and exports.

- Total visits equal QR + NFC + Other. Legacy direct, shared and unspecified visits are grouped under Other. Attribution describes the URL opened. Shared URLs can generate additional visits.
- Each profile navigation produces one visit event. Retries carry the same anonymous event ID. D1 atomically increments an aggregate and records a temporary receipt. New writes prune receipts older than two preceding calendar days. Event IDs identify submissions rather than people.
- The established interaction total includes connection clicks and actions, contact saves, shares, and merchant payment interactions. Engagement is interactions divided by visits and can exceed 100%. Successful Wi-Fi password copies are reported separately to preserve the original interaction definition. A QR reveal or UPI initiation does not establish payment completion, and a Wi-Fi copy does not establish a network connection.
- Historical interactions lack source metadata. They appear under Other. QR and Other ratios are suppressed when historical interactions in the range cannot be assigned, and source-specific ratios are suppressed for unattributed interactions from older clients after rollout. Historical counts and original visit dimensions are preserved.
- Only registered IDs belonging to the visited business receive tag counts. Unknown, malformed or cross-business tags can still contribute ordinary NFC-attributed visits. Inactive tags retain their own attributed counts. Last visit is shown within the selected period. Record a new tag identity when changing physical placement to keep the placement history meaningful.
- Inventory, costs, notes and placement are private D1 records. Only the public UUID, source and optional opaque tag ID appear in the URL. There are no changes to business JSON, merchant payment approvals or Wi-Fi credentials. Inventory operations and telemetry perform no GitHub commits or Pages builds.

## Physical acceptance record

**Pending physical validation.** Browser tests simulate hardware. Complete the following on the intended product before distributing it or calling hardware support production-ready. Record the date, device, OS/browser, chip, product, and pass/fail outcome in an internal acceptance record.

- [ ] On a genuine NTAG213 sticker, use Android Chrome to write a blank tag, read the single URI back and open the correct published business. Repeat on other chip types offered.
- [ ] Test denied permission, disabled NFC, moving the tag away, cancellation, read-only media, insufficient capacity, and existing unrelated content. Confirm no false success and no unconfirmed overwrite.
- [ ] Write with NFC Tools, read independently and record manual verification. On a disposable tag, test the optional irreversible lock, read again and confirm another write fails.
- [ ] Read with a compatible iPhone and an Android customer phone. Scan the printed QR on a phone without NFC. Confirm identical business identity and different source URLs.
- [ ] Mount the tag and QR on the actual accessory. Test several reading positions, physical adhesion, tampering exposure and QR legibility. Complete QR Studio’s pairing check.
- [ ] Check QR/NFC counts, the tag placement and dates in Analytics. Republish a harmless edit on an authorized test profile and repeat both visits using the original tag and print.
