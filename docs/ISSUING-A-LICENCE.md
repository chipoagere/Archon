# Issuing a licence key

How to turn a paid invoice into a working licence. Takes about a minute.

Licences are Ed25519-signed tokens verified **offline**. There is no licence
server to be down, and the customer's deployment never contacts us to activate.
That also means there is no dashboard — issuing happens from the command line on
the machine holding the signing key.

---

## The short version

```bash
cd C:\Users\chipo\archon

npm run licence:issue -- --org <THEIR-ORG-ID> --name "<Laboratory name>" --tier pro --months 12 --ref "INV-001"
```

Copy the long key it prints, email it to the customer. They paste it at
**Settings → Billing → Activate a licence key**. Done.

---

## Step by step

### 1. Get the customer's organization ID

Ask them for it. It is on **their** Settings → Billing page, in a grey box
labelled "Your organization ID", with a Copy button next to it.

It looks like `d8bfef29-4291-47e2-93dc-654abd993024`.

You cannot work this out yourself and you must not guess it — the ID is signed
into the key, and a key issued against the wrong ID is refused with "this licence
was issued for a different organization".

### 2. Run the command

On **your own laptop** — it is the only machine with the signing key.

```bash
npm run licence:issue -- --org d8bfef29-4291-47e2-93dc-654abd993024 --name "Harare Central Laboratory" --tier pro --months 12 --ref "INV-2026-014"
```

The `--` after `licence:issue` is required. It tells npm the rest of the flags
belong to the script, not to npm.

### 3. Send them the key

The output ends with a long block of text starting `eyJ2Ijox...`. That whole
block is the key. Send it in full — a truncated key fails with "this does not
look like an Archon licence key".

The script verifies its own output before printing it, so a key that would fail
on the customer's machine never leaves yours.

---

## The flags

| Flag | Required | What it does |
|---|---|---|
| `--org` | yes | Their organization ID. `"*"` makes a key valid on *any* deployment — demos only, see warning below |
| `--name` | yes | Laboratory name. Signed, so it cannot be edited afterwards |
| `--tier` | no | `free`, `pro`, `max`. Default `pro` |
| `--months` | no | 1–60. Default 12 |
| `--ref` | no | Invoice or PO number. Signed, so a dispute in two years is settled from the key itself |
| `--note` | no | Free text, also signed |
| `--feature` | no | Grant one capability beyond the tier. Repeatable |

### Tier names

The command takes the short internal name; the customer sees the selling name.

| You type | They see | Price |
|---|---|---|
| `--tier free` | Free | $0 |
| `--tier pro` | Professional | $9,000/lab/year |
| `--tier max` | Accredited | $28,000/lab/year |

Network customers get a `max` key **per site**, one command per site, each bound
to that site's own organization ID. That way a single site keeps working if the
network agreement lapses.

---

## Copy-paste templates

**Professional, one year, paid by invoice**

```bash
npm run licence:issue -- --org PASTE-ID --name "PASTE LAB NAME" --tier pro --months 12 --ref "INV-000"
```

**Accredited, one year**

```bash
npm run licence:issue -- --org PASTE-ID --name "PASTE LAB NAME" --tier max --months 12 --ref "INV-000"
```

**Renewal** — identical to the original, with a new `--ref`. Installing it
supersedes the old key automatically; nothing needs removing first.

**Extending a pilot that is going well**

```bash
npm run licence:issue -- --org PASTE-ID --name "PASTE LAB NAME" --tier max --months 3 --note "Pilot extension"
```

---

## Things that will bite you

**Never use `--org "*"` for a customer.** It mints a key valid on every
deployment in the field. One leaked wildcard licenses everybody. Demos only, and
short terms.

**Never put `LICENCE_SIGNING_KEY` on a server.** It lives in your local `.env`
and nowhere else. Anything holding it can mint itself an unlimited licence.
Vercel gets `LICENCE_PUBLIC_KEY` only.

**Back up the signing key** in a password manager. If you lose it you cannot
renew anyone. If you rotate it, every key already issued dies and you must
reissue for every customer.

**Every deployment needs `LICENCE_PUBLIC_KEY`** set, including the customer's.
Without it nothing verifies, and the error the customer sees says their key is
invalid — which sends them looking at the key instead of at the missing
variable. `GET /api/health` reports whether it is set.

**On Vercel, saving an environment variable is not enough — redeploy.** A build
already running keeps the environment it started with.

---

## When the customer says the key does not work

The wording tells you the cause.

| Message | Cause | Fix |
|---|---|---|
| "No licence public key is configured" | `LICENCE_PUBLIC_KEY` missing on their deployment, or not redeployed since | Set it, redeploy |
| "The licence signature is not valid" | Their public key value is wrong — often paste damage, a base64 `+` turned into a space | Recheck the value character for character |
| "Does not look like an Archon licence key" | The key was truncated when copied | Resend the whole block |
| "Issued for a different organization" | Wrong org ID | Get the ID from their billing page again |
| "This licence expired on…" | Term has run out | Issue a renewal |

An expired or missing licence always degrades to **Free**. It never locks a
laboratory out of its own records — that is a product guarantee, not an
accident, and it is in the terms.

---

## Paid by card or Paynow instead?

Nothing to do. The payment provider's callback mints and installs the licence
automatically. This document is for the invoice and purchase-order path, which
is how most institutional laboratories buy.
