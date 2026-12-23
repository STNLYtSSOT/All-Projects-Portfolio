# Clickable demo: guide for the client review

The demo is the real app running on sample data inside the browser. Nothing is
sent to a server, and every change stays in that browser tab until you reset it
(menu at the bottom left → **Reset demo data**) or close the tab.

## Running it

| Where | How |
|---|---|
| On your computer | `npm install`, then `npm run dev:demo` from the project folder. Open http://localhost:5173 |
| As a link for the client | `npm run build:demo -w frontend`, then upload `frontend/dist/` to Cloudflare Pages (free). `_redirects` is included so page links work. |

## Sign-in accounts

| Person | Role | How they sign in |
|---|---|---|
| Ama Owusu (`ama`) | Administrator | Password `Vednan-Demo-2026`, then any 6-digit code |
| Adwoa Sarpong (`adwoa`) | Second administrator | Password `Vednan-Demo-2026`, then any 6-digit code |
| Kwame Asante (`kwame`) | Manager | Password `Vednan-Demo-2026`, then any 6-digit code |
| Efua Boateng (`efua`) | Storekeeper | PIN `246810` |
| Yaw Darko (`yaw`) | Accounts | PIN `246810` |
| Akosua Mensah (`akosua`) | Viewer | PIN `246810` |

The sign-in page has buttons that fill these in.

## A 15-minute walk-through

1. **Storekeeper (efua)**
   - Dashboard: how many purchases are recorded, and the latest in each register. The bell at the top lists stock running low or expiring.
   - **Purchases**: enter a medication invoice with two lines, a batch number and expiry for each. Under Mode of Payment, choose how it was paid, or Not paid yet. Save and receive.
   - **Stock Flow → Issue**: send Hydrocortisone to Ward A. The plan shows it skips expired batches and takes the earliest expiry first.
   - **Stock Flow → Move**: the Stock tab's "Top up from another place" says the pharmacy counter has run out of Paracetamol syrup. Press Move, enter a quantity and send it from the main store.
   - **Stock → View all stock → All places**: choose Pharmacy counter to see only what is kept there.
   - **Counts & adjustments → Stock counts**: start a count, type what is on the shelf, submit.
2. **Accounts (yaw)**
   - **Purchases**: medication here is an amount only, so nothing is added to stock. An administrator can choose between **Add to stock** and **Amount only**. Then open it and use **Edit** to correct the amount.
   - **Registers**: payment, bank, cheque number, date cleared and who entered it. Search by cheque number, add one with **New entry**, and export all three registers as PDF or Excel.
   - **Payments & cheques**: the cheques not yet cleared. Mark one cleared.
   - Open an unpaid invoice from **Registers** and record a MoMo payment.
3. **Manager (kwame)**
   - **Reports**: monthly spend, supplier summary; try the Excel button. The calendar button picks any from and to date.
   - **Audit log**: every step above as a plain sentence. Click one to see the details and what changed.
4. **Administrator (ama)**
   - **Counts & adjustments**: approve the waiting write-off and the count. Stock changes only now.
   - **Payments & cheques**: click a payment to see it over the blurred page. **Edit** it there, or **Delete** it with a reason and press **Undo**. The **Deleted** filter keeps it for later.
   - Open an entry from **Registers** and choose **Delete**. It lists the payments and stock that go with it, and **Restore** brings them all back.
   - **Suppliers**: medication and general suppliers are separate lists, and each form only offers its own list.
   - **Users & settings**: add a staff member with a first password. Press **Edit** on someone to reset their password or remove their access, with a reason; both show in the audit log. Change your own password there or from the menu under your name.

## What to ask the client

- Are the three registers (medication, general items, services) and their columns right?
- Are the categories right, and how much of each product should the pharmacy counter keep?
- Which reports does the accountant need, and in which format?
- How many days before expiry should the warning start?

## What the demo does not do yet

- Real Excel and PDF files (the demo downloads CSV).
- Email alerts and the daily summary.
- Data is not saved anywhere: it is sample data for review only.
