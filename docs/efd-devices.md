# Fiscal machines (EFD) in BytePay

BytePay can send every finished sale to a fiscal machine (EFD) and keep the machine's receipt number
against the sale. The owner adds the machines in **Settings → Fiscal machines**. Any brand can be added:
the screen asks for a name, how the machine connects, and any extra settings the manual asks for.

> **Read this first.** Nothing here has been tried on a real fiscal machine. What is tested is the
> BytePay side and a **simulator** that pretends to be a machine. A real machine needs a **driver**: a
> small file that speaks that brand's language, written from the manufacturer's manual. Many EFDs only
> report to TRA and **cannot print what a computer sends**. Ask the supplier before relying on any of this
> (the questions are below). VFD (the TRA web service) is not part of this; it waits for the TRA API.

BytePay never calls a sale "fiscal" until the machine has given back its receipt number.

## 1. Ask the supplier who installed the machine

1. The exact **brand and model** (sticker on the machine, or the start-up slip) and its serial number.
2. **Does this model accept sales from a computer?** Over LAN, USB or serial? Or does it only report to TRA?
3. Can you have the **manual or SDK** that describes it (the "fiscal printer protocol")?
4. What are its **tax group names or numbers** (for BytePay's codes A to E) and its **payment type names or numbers**?
5. Does it have a **fixed IP address** (LAN) or which COM port (serial)?

If the answer to 2 is no, use **manual mode** (section 4): the cashier prints on the machine as today and types the receipt number into BytePay.

## 2. How it works

```
 till (browser)  ──sale──▶  BytePay server  ◀──asks every few seconds──  bridge program  ──▶  fiscal machine
                            keeps the queue                              (shop computer)       (LAN / USB / serial)
```

- The browser never talks to the machine. The tills only put the finished sale in a queue on the server.
- A small **bridge program** runs on a computer in the shop, next to the machine. It calls **out** to BytePay
  ("is there a receipt for my machine?"), prints it through the driver and reports the receipt number back.
  **Nothing connects into the shop network**, so no port has to be opened on the router.
- Machine settings (address, port, driver, extra settings) are kept on the server only. Values marked
  *hidden* (passwords) are never sent to the Settings screen or to a till; only the bridge receives them.

Safeguards:

| Risk | What happens |
|---|---|
| The same sale printed twice | Each sale is queued once (unique per machine, kind and sale). The bridge also remembers what it printed and never prints a sale again, even if BytePay asks again. |
| Bridge or computer stops in the middle of a print | BytePay is told "unknown". The receipt becomes **Check the machine** and is **never reprinted by itself**. A person looks at the last slip, then types its number or presses Try again. |
| The bridge is off | Sales wait in the queue and print in order when it is back. The till shows "Waiting for the machine". |
| Soft failure (paper out, cable loose) | Tried again after 15 s, 30 s, 60 s, 120 s (5 tries), then **Machine could not print**. |
| The machine returns a number already used for another sale | The receipt becomes **Check the machine**. |
| A wrong pairing key | Refused (401). More than 20 wrong keys a minute from one address are blocked (429). |
| Tax and payment names | The server fills in the machine's own names. A till cannot choose them. |

## 3. Setting up (owner)

1. **Settings → Fiscal machines → Add.** Enter the name, brand, model and serial number. Choose
   **Automatic, through a bridge program**. Type the machine's address and port (or `COM3` for serial),
   the **driver** name, and any **More settings** the manual asks for (tick *Hide this value* for passwords).
   Open **Tax and payment names** and type the machine's names for tax codes A to E and for cash, mobile
   money, wallet and pay later. (A is the standard 18% group. If the shop is **not VAT registered**, put the
   machine's "no VAT" group name against code A.)
2. Press **Save machine**. A **pairing key** is shown **once**. Copy it. If it is lost, press *New pairing key*
   (the old key stops working).
3. On the shop computer (Windows, Linux or Mac, with **Node 18 or newer**):
   - copy the `tools/efd-bridge` folder to the computer (for example `C:\efd-bridge`);
   - copy `config.example.json` to `config.json` and type the server address (the one you open BytePay with,
     starting `https://`) and the pairing key;
   - put the driver file for the machine in the `drivers` folder (the file name is the driver name:
     `mybrand.mjs`);
   - run `node bridge.mjs`. Within seconds Settings shows **Bridge online**.
4. Press **Test the machine**. It checks that the driver answers and **does not print a fiscal receipt**.
5. Make the bridge start with the computer:
   - **Windows:** Task Scheduler → Create task → *Run whether user is logged on or not* → trigger *At startup* →
     action: program `C:\Program Files\nodejs\node.exe`, arguments `bridge.mjs`, start in `C:\efd-bridge`.
     (Or use NSSM: `nssm install BytePayBridge`.)
   - **Linux:** a systemd service with `WorkingDirectory=/opt/efd-bridge` and `ExecStart=/usr/bin/node bridge.mjs`,
     `Restart=always`.
6. Keep `bridge-state.json` (next to `config.json`). It is what stops a sale printing twice after a restart.
   Do not delete it. Back it up with the computer.

Stopping a machine: *Use this machine* off (tills stop sending), *Stop the bridge* (revokes the key), or
*Remove* (the machine is retired; the receipts it printed stay on record).

## 4. Manual mode

Choose **Cashier types the receipt number**. Nothing is sent to the machine. After each sale the cashier
prints on the machine as today, then types the number from the slip under *Last receipt*. A number already
used for another sale on the same machine is refused. The same typing works in bridge mode when a receipt
needs checking.

## 5. At the till and for supervisors

Under *Last receipt* the till shows the machine and the state of the receipt:

| State | Meaning | What to do |
|---|---|---|
| Waiting for the machine | In the queue; the bridge has not taken it yet | Nothing. Check the bridge program if it stays like this |
| Printing on the machine | The bridge has it | Wait |
| EFD receipt 0000123 | Printed; this number is kept against the sale | Nothing |
| Machine could not print | The machine refused it, or all tries are used | Fix the cause (paper, tax name), then **Try again** |
| Check the machine | May or may not have printed | Look at the last slip: if it printed, **type its number**; if not, **Try again**. Never print it twice |
| Skipped | A supervisor chose "No fiscal receipt for this sale" | Needs a reason (3 letters or more), kept with the name of the supervisor |

Skipping needs the supervisor or owner permission. The owner also sees **Receipts that need you** in
Settings → Fiscal machines. Credit notes (refunds) go to the machine as a refund with the original receipt
number when it is known.

## 6. Known limits

- **Sales made offline**, and a sale whose send failed (the till shows *Not sent. Send again* for the last
  receipt only), have no fiscal receipt until someone sends them. There is no list of sales without a
  fiscal receipt yet.
- **Online orders with delivery or service fees** are not sent: the lines do not add up to the total.
- Only whole shillings are sent. Prices with cents are rounded by the sale itself.
- No real brand driver is included. Only `simulator` (testing) and `template`.
- Fiscal records are never pruned.

## 7. Writing a driver

Copy `tools/efd-bridge/drivers/template.mjs` to `<name>.mjs`, type `<name>` as the **Driver** in Settings and
fill in three functions from the manual:

- `selfTest(device, ctx)` checks the machine answers, **without** printing a fiscal receipt. Return `{ device_serial }`.
- `sale(payload, device, ctx)` opens a receipt, adds each line and payment, closes it. Return `{ fiscal_no, ... }`.
- `refund(payload, device, ctx)` the same for a credit note.

`device` has `host`, `port`, `driver`, `serial`, `fields` (the *More settings*, hidden ones included),
`tax_map` and `pay_map`. Names in the payload are already the machine's own.

Throw `DriverError` from `bridge.mjs`:

| Throw | Meaning |
|---|---|
| `new DriverError("Out of paper", { retry: true })` | Nothing printed; try later |
| `new DriverError("Bad tax group")` | Nothing printed; do not retry |
| `new DriverError("Cable dropped", { maybePrinted: true })` | The print command was sent and the answer is unclear. A person must check |

Rule: **if you sent the print command and did not get a clear answer, use `maybePrinted`.** Never invent a
receipt number: `fiscal_no` must be what the machine printed.

### The simulator

Driver `simulator` prints a fake slip on the bridge's screen and numbers receipts 0000001, 0000002... It is
not a fiscal machine and means nothing to TRA. Test settings (Settings → *More settings*):

| Name | Effect |
|---|---|
| `fail` | any text: every receipt fails with that text and is tried again later |
| `fail_hard` | any text: every receipt fails with that text and is not retried |
| `unsure` | the receipt "prints", then the bridge says it cannot be sure (Check the machine) |
| `delay_ms` | wait this long before answering (to watch *Printing on the machine*) |

## 8. The bridge protocol (for driver writers and other bridges)

Both calls are `POST` with a JSON body and the pairing key in `Authorization: Bearer KEY` (or the header
`x-bridge-key`). Dashes and letter case in the key do not matter. Limits: body 20 KB; 600 calls a minute per
address; 180 a minute per key.

### `POST /api/public/fiscal/pull`

Body (optional): `{ "version": "0.1.0", "driver": "simulator" }`. Reply `200`:

```json
{
  "protocol": 1,
  "enabled": true,
  "poll_ms": 4000,
  "device": { "id": "fd_...", "label": "Till 1 EFD", "brand": "", "model": "", "serial": "",
              "host": "192.168.1.50", "port": 3999, "driver": "simulator",
              "fields": { "Baud rate": "115200" },
              "tax_map": { "A": "A", "B": "B", "C": "C", "D": "D", "E": "E" },
              "pay_map": { "cash": "CASH", "credit": "INVOICE", "mobile": "EMONEY", "wallet": "EMONEY" } },
  "jobs": [ { "id": "fj_...", "kind": "sale", "attempt": 1, "payload": { } } ]
}
```

Up to 3 jobs, oldest first. `kind` is `sale`, `refund` or `test`. A job is leased for 90 seconds. `401` is a wrong
or revoked key.

### The `payload` of a sale or refund

| Field | Meaning |
|---|---|
| `protocol`, `kind` | `1`; `sale` or `refund` |
| `ref` | The BytePay order id. **Never print the same ref twice.** |
| `receipt_no`, `at`, `cashier`, `customer`, `currency` | Till receipt number, time (ms), names, `"TZS"` |
| `prices_include_vat` | `true`: line prices already hold VAT. `false`: VAT is added on top of the line price |
| `lines[]` | `{ name, qty, price, tax_code, tax_name, vat, total }` (`tax_name` is the machine's own name) |
| `payments[]` | `{ kind: cash/mobile/wallet/credit, name, amount, tendered?, change? }` (`name` is the machine's own) |
| `vat_total`, `total` | Whole shillings. `total` is always positive, also for a refund |
| `refund_of` | For a refund: `{ ref, fiscal_no }`, the sale it undoes and its receipt number when known |

Lines add up to `total`, and payments add up to `total`; otherwise BytePay refuses to queue the receipt.

### `POST /api/public/fiscal/result`

One call per step, always with `job_id`:

| Body | When | Effect |
|---|---|---|
| `{ "job_id": "fj_...", "outcome": "started" }` | Just before sending to the machine | Reply `{ ok, accepted }`. If `accepted` is false, do not print. A later silence now needs a person |
| `{ "job_id", "ok": true, "fiscal_no": "0000123", "fiscal_code"?, "verify_url"?, "device_serial"?, "z_no"? }` | Printed | `done`. `fiscal_no` is required. `verify_url` is kept only if it starts with `https://` |
| `{ "job_id", "ok": false, "error": "Out of paper", "retry": true }` | Nothing printed | `queued` again after a pause (`retry`), or `failed` |
| `{ "job_id", "outcome": "unknown", "error": "..." }` | May have printed | `needs_check` |

Answers are safe to repeat: a `done` receipt never changes. Replies `200`, `400` (bad body), `404` (unknown
receipt), `401`. The reference bridge saves each answer and sends it again until BytePay answers `200`.

Job states: `queued`, `sending`, `done`, `failed`, `needs_check`, `cancelled`.

## 9. Data

Two tables, created by the app when first used (or by running `psql "$DATABASE_URL" -f scripts/fiscal-devices.sql`):
`fiscal_devices` (machines, settings, key hash) and `fiscal_jobs` (one row per receipt, unique per machine,
kind and sale). Only a SHA-256 hash of the pairing key is stored. Neither table is in the sync snapshot, so
a till never receives a machine's settings.

## 10. If something is wrong

| Sign | Check |
|---|---|
| *Bridge not connected yet* | The bridge never called in. Server address in `config.json` (https, no extra path) and the key |
| *Bridge not answering* | The bridge program or the computer is off, or the internet is down |
| Bridge says "does not accept this pairing key" | The key was replaced or revoked. Make a new key |
| *Machine could not print* | Read the error text under the receipt. Fix it and press Try again |
| *No driver "xyz"* in the bridge | The `xyz.mjs` file is missing from the `drivers` folder |
| Numbers on the machine and in BytePay disagree | A receipt printed without BytePay knowing (typed by hand or printed on the machine). Use *Type the number* on the receipt that needs checking |
