<div align="center">

# 🏢 SHOBHIT SALES AGENCIES

### ERP Workspace · Master · Inventory · Purchase · Sales · Payments

![TanStack Start](https://img.shields.io/badge/TanStack_Start-1a1a1a?style=for-the-badge&logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3ECF8E?style=for-the-badge&logo=supabase&logoColor=white)
![RLS](https://img.shields.io/badge/Row_Level_Security-ON-brightgreen?style=for-the-badge)

</div>

---

## 🔄 Complete Business Workflow

> Follow the cards from top to bottom. Each card feeds the next one, so stock and accounts always stay correct.
> Every card has a **How to use** box. Open the module from the **left sidebar** (on mobile, tap the **☰ menu** at the top right), then follow the numbered clicks.

<div align="center">

<table>
<tr>
<td align="center" width="560">

### 🟦 STEP 1 · MASTER CREATION
**Set up once, update when needed**

📦 Items &nbsp;·&nbsp; 🤝 Parties &nbsp;·&nbsp; ⚖️ UoM &nbsp;·&nbsp; 🗂️ Category

`Nothing else works until masters exist`

<details>
<summary><b>👉 How to use (click to open)</b></summary>

1. Open the sidebar and click **Master Creation**.
2. You land on the **Master Creation Dashboard**. It shows the total and active counts, and the tabs **Items, Party, UoM, Category**.
3. Create the **UoM** first (for example ROLL, SHEET, PIECE, KILOGRAM).
4. Create the **Category** if you use categories.
5. Create each **Party** (vendor or customer) with its name.
6. Create each **Item** with its name, size, and UoM.
7. Check the **All Master Records** list below. Use the search box to find any code or name, and the tabs to filter.

</details>

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="560">

### 🟧 STEP 2 · PURCHASE ORDER (PO)
**Raise and approve an order to the vendor**

🛒 Pick vendor &nbsp;→&nbsp; add items &nbsp;→&nbsp; approve PO

`Module: Purchase Orders (PO)`

<details>
<summary><b>👉 How to use (click to open)</b></summary>

1. Click **Purchase Orders (PO)** in the sidebar.
2. Click the button to create a new PO.
3. Select the **vendor** (Party).
4. Add each **item** and enter the **quantity**.
5. Save the PO.
6. Approve the PO. A PO number is created automatically.

</details>

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="560">

### 🟩 STEP 3 · PURCHASE RECEIVING
**Goods arrive, make a Goods Receipt against the PO**

🚚 Check quantity &nbsp;→&nbsp; save receipt

✅ **Stock in Inventory increases automatically**

<details>
<summary><b>👉 How to use (click to open)</b></summary>

1. Click **Purchase Receiving** in the sidebar.
2. Select the **approved PO** for which the goods arrived.
3. Check the quantity of each item you actually received. Change it if the received quantity is different.
4. Save the **Goods Receipt**.
5. Open **Inventory** to confirm the stock has increased.

</details>

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="560">

### 🟪 STEP 4 · VENDOR BILLS
**Enter the supplier bill against the receipt**

🧾 Bill number &nbsp;→&nbsp; amount &nbsp;→&nbsp; due date

`Module: Vendor Bills & Payments`

<details>
<summary><b>👉 How to use (click to open)</b></summary>

1. Click **Vendor Bills & Payments** in the sidebar.
2. Choose the receipt or PO the bill belongs to.
3. Enter the **bill number**, the **amount**, and the **date**.
4. Save the bill. It now shows as payable to that vendor.

</details>

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="560">

### 🟨 STEP 5 · SALESPERSON STOCK (optional)
**Admin issues stock to a salesperson**

👤 Salesperson sees **only their own** stock and sales

`Module: Salesperson Selling`

<details>
<summary><b>👉 How to use (click to open)</b></summary>

1. Click **Salesperson Selling** in the sidebar.
2. The first time, set the **Admin password** and sign in as Admin.
3. Add a salesperson: enter a **name, Login ID, and Password**, then save.
4. Issue stock: choose the salesperson, pick the items and quantities, and save the issue.
5. The salesperson signs in with their own Login ID and password and sees **only their own stock**.
6. To reset access, the admin edits the salesperson and enters a new password.

</details>

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="560">

### 🟥 STEP 6 · SALE ORDER (SO)
**Create a sale, or the salesperson sells from their login**

🛍️ Customer &nbsp;→&nbsp; items &nbsp;→&nbsp; confirm

✅ **Stock reduces automatically**

<details>
<summary><b>👉 How to use (click to open)</b></summary>

1. Click **Sale Orders (SO)** in the sidebar.
2. Click the button to create a new sale order.
3. Select the **customer** (Party).
4. Add each **item** and enter the **quantity and rate**.
5. Confirm and save the order.
6. Check **Inventory** to see the stock go down.

</details>

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="560">

### 💰 STEP 7 · PAYMENTS
**Record money received and money paid**

📥 From customers &nbsp;·&nbsp; 📤 To suppliers

`Module: Payment`

<details>
<summary><b>👉 How to use (click to open)</b></summary>

1. Click **Vendor Bills & Payments** (to pay a supplier) or the payment section for customers.
2. Select the **bill or order** the payment is for.
3. Enter the **amount**, the **date**, and the **payment mode**.
4. Save. The balance due updates automatically.

</details>

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="560">

### 📊 STEP 8 · CHECK AND REPORT
**Verify the numbers at the end of the day**

📒 Item Ledger shows every stock in and out &nbsp;·&nbsp; 📈 Reports show totals and stock status

<details>
<summary><b>👉 How to use (click to open)</b></summary>

1. Click **Inventory** and open the **Item Ledger** for any item to see each stock in and stock out entry and its balance.
2. Click **Payment Report** in the sidebar to see totals.
3. Use the search box or filters to narrow down by item, party, or date.
4. If a number looks wrong, open the Item Ledger of that item and check each movement.

</details>

</td>
</tr>
</table>

</div>

---

## 🧩 Modules at a Glance

<table>
<tr>
<td width="33%" align="center">

### 🟦 Master Creation
Items, Party, UoM, Category

</td>
<td width="33%" align="center">

### 📦 Inventory
Live stock, movements, Item Ledger

</td>
<td width="33%" align="center">

### 🟧 Purchase Orders
PO create and approval

</td>
</tr>
<tr>
<td width="33%" align="center">

### 🟩 Purchase Receiving
Goods receipts against PO

</td>
<td width="33%" align="center">

### 🟪 Vendor Bills & Payments
Supplier bills, money in and out

</td>
<td width="33%" align="center">

### 🟥 Sale Orders
Create and track sales

</td>
</tr>
<tr>
<td width="33%" align="center">

### 👤 Salesperson Selling
Own stock, own sales, own login

</td>
<td width="33%" align="center">

### 📊 Payment Report
Business and stock reports

</td>
<td width="33%" align="center">

### 🔒 Private Cash & Inventory
Separate private cash book and stock

</td>
</tr>
</table>

---

## 🔐 Salesperson Login Flow

<table>
<tr>
<td align="center" width="25%">

**1️⃣ Admin**
sets the admin password on first use

</td>
<td align="center" width="25%">

**2️⃣ Create**
admin adds a salesperson with a Login ID and password

</td>
<td align="center" width="25%">

**3️⃣ Sign in**
salesperson logs in and sees only their own data

</td>
<td align="center" width="25%">

**4️⃣ Reset**
admin sets a new password if it is forgotten

</td>
</tr>
</table>

---

## 🛡️ Security Notes

| 🔒 Rule | Why it matters |
| :--- | :--- |
| Never commit `.env` or any secret key to GitHub | Keys must stay private |
| Keep this repository **private** | Hides code and settings |
| Only the publishable key is used in the browser | Secret keys stay on the server |
| Row Level Security is ON for every table | Data is not open to outsiders |
| Passwords are stored hashed on the server | Passwords are never shown |

---

## 💻 Run Locally

```bash
npm install
npm run dev
```

Create a `.env` file in the project root with these values from your Supabase dashboard:

```
VITE_SUPABASE_URL=
VITE_SUPABASE_PUBLISHABLE_KEY=
VITE_SUPABASE_PROJECT_ID=
```

---

## 🛠️ Troubleshooting

| ⚠️ Problem | ✅ Fix |
| :--- | :--- |
| Yellow "Database Tables Setup Required" banner | The app points to the wrong Supabase project. Check the project ID in `.env`, then publish and refresh |
| Salesperson cannot sign in | Ask the admin to reset the password |
| Stock looks wrong | Open **Item Ledger** for that item and check each movement |
