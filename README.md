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

<div align="center">

<table>
<tr>
<td align="center" width="520">

### 🟦 STEP 1 · MASTER CREATION
**Set up once, update when needed**

📦 Items &nbsp;·&nbsp; 🤝 Parties &nbsp;·&nbsp; ⚖️ UoM &nbsp;·&nbsp; 🗂️ Category

`Nothing else works until masters exist`

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="520">

### 🟧 STEP 2 · PURCHASE ORDER (PO)
**Raise and approve an order to the vendor**

🛒 Pick vendor &nbsp;→&nbsp; add items &nbsp;→&nbsp; approve PO

`Module: Purchase Orders (PO)`

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="520">

### 🟩 STEP 3 · PURCHASE RECEIVING
**Goods arrive, make a Goods Receipt against the PO**

🚚 Check quantity &nbsp;→&nbsp; save receipt

✅ **Stock in Inventory increases automatically**

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="520">

### 🟪 STEP 4 · VENDOR BILLS
**Enter the supplier bill against the receipt**

🧾 Bill number &nbsp;→&nbsp; amount &nbsp;→&nbsp; due date

`Module: Vendor Bills & Payments`

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="520">

### 🟨 STEP 5 · SALESPERSON STOCK (optional)
**Admin issues stock to a salesperson**

👤 Salesperson sees **only their own** stock and sales

`Module: Salesperson Selling`

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="520">

### 🟥 STEP 6 · SALE ORDER (SO)
**Create a sale, or the salesperson sells from their login**

🛍️ Customer &nbsp;→&nbsp; items &nbsp;→&nbsp; confirm

✅ **Stock reduces automatically**

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="520">

### 💰 STEP 7 · PAYMENTS
**Record money received and money paid**

📥 From customers &nbsp;·&nbsp; 📤 To suppliers

`Module: Payment`

</td>
</tr>
</table>

⬇️

<table>
<tr>
<td align="center" width="520">

### 📊 STEP 8 · CHECK AND REPORT
**Verify the numbers at the end of the day**

📒 Item Ledger shows every stock in and out &nbsp;·&nbsp; 📈 Reports show totals and stock status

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
