# SHOBHIT SALES AGENCIES - ERP Workspace

A simple ERP web app for SHOBHIT SALES AGENCIES, built with TanStack Start and TypeScript, with a Supabase database.

## Modules

| Module | What it does |
| --- | --- |
| Master Creation | Create and manage Items, Party, UoM and Category records |
| Inventory | Live stock view, stock movements and the Item Ledger |
| Procurement | Purchase Orders (PO) and the approval workflow |
| Purchase Receiving | Goods receipts against Purchase Orders |
| Vendor Bills | Record supplier bills |
| Sales Order | Create and track sales orders |
| Salesperson | Salesperson selling, stock issue and balances (admin and salesperson logins) |
| Payments | Record payments received and paid |
| Reports | Business and stock reports |
| Private Cash and Inventory | Separate private cash book and stock |

## Recommended Daily Workflow

Follow this order so that stock and accounts always stay correct.

1. **Set up masters first (one time, then as needed).** Open Master Creation and add UoM, Category, Items and Parties (customers and suppliers). Nothing else works properly until these exist.
2. **Raise a Purchase Order.** In Procurement, create a PO for the supplier and items you want to buy, and get it approved.
3. **Receive the goods.** In Purchase Receiving, make a Goods Receipt against the PO. Stock in Inventory increases automatically.
4. **Record the vendor bill.** In Vendor Bills, enter the supplier's bill against the receipt.
5. **Issue stock to a salesperson (if used).** In the Salesperson module, the admin issues stock to a salesperson. The salesperson then sees only their own stock.
6. **Sell.** Create a Sales Order, or let the salesperson record sales from their own login. Stock reduces automatically.
7. **Record payments.** In Payments, enter money received from customers and money paid to suppliers.
8. **Check the ledger.** Open Item Ledger to see every stock in and out for an item, and confirm the balance.
9. **Review reports.** Use Reports at the end of the day or week for totals and stock status.

## Salesperson Login Flow

1. The admin sets the admin password on first use, then signs in.
2. The admin creates each salesperson with a unique Login ID and password.
3. The salesperson signs in with that Login ID and password and sees only their own data.
4. To reset access, the admin enters a new password for that salesperson.

## Running the app locally

1. Install Node.js and a package manager (npm or bun).
2. Install dependencies: `npm install`
3. Create a file named `.env` in the project root with these values from your Supabase project dashboard:
   - `VITE_SUPABASE_URL`
   - `VITE_SUPABASE_PUBLISHABLE_KEY`
   - `VITE_SUPABASE_PROJECT_ID`
4. Start the app: `npm run dev`
5. Open the local address shown in the terminal.

## Security Notes

- Never commit the `.env` file or any secret key to GitHub. Keep this repository private.
- Only the publishable key is used in the browser. Any secret or service role key must stay on the server.
- All database tables use Row Level Security. Do not make a table public.
- Passwords are stored hashed on the server and are never shown.

## Troubleshooting

- **Yellow "Database Tables Setup Required" banner:** the app is pointing to the wrong Supabase project. Check that the project ID in `.env` is the current one, then publish and refresh.
- **Cannot sign in as salesperson:** ask the admin to reset your password.
- **Stock looks wrong:** open Item Ledger for that item and check each movement.
