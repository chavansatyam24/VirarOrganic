Virar Organics
Tech stack
- Frontend: React, Vite, JavaScript, CSS
- Backend: Node.js, Express
- Database: MongoDB with Mongoose
- Payments: Razorpay
How to run
1. Install Node.js and MongoDB, then open the project folder in a terminal.
2. Install the root dependencies with npm install.
3. Install backend dependencies with npm install --prefix server.
4. Install frontend dependencies with npm install --prefix client.
5. Create server/.env with MONGODB_URI, JWT_SECRET, CLIENT_URL, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET, and RAZORPAY_WEBHOOK_SECRET.
6. Create client/.env with VITE_API_URL=http://localhost:5000/api.
7. Start the app with npm run dev. The frontend runs at http://localhost:5173; the API runs at http://localhost:5000.
Database collections
- Users: customer, admin, and sales executive accounts with hashed passwords and roles.
- Products: product details, category, price, stock, images, and availability.
- Orders: customer, purchased items, saved product details, total, payment and fulfilment status, and inventory reservation state.
- Leads: bulk enquiries, contact details, requested products and quantities, status, notes, assignment, and follow-up date.
- Payment events: provider webhook event IDs and processing details, with uniqueness enforced for duplicate protection.
- Sessions: hashed refresh tokens, expiration, and revocation details.

  For Test logins 
Problem 1: Last item in stock
When an order is placed, the backend reserves each item with a MongoDB conditional update that decrements stock only when the available quantity is sufficient. The stock changes and order creation run in a transaction, so concurrent requests cannot both buy the final unit. If any item in a multi-product order is unavailable, the transaction rolls back all reservations. Cancellation or payment failure releases reserved stock through guarded state transitions so it is restored at most once.
Problem 2: Payment succeeds but the customer leaves
The backend creates the Razorpay order and stores its ID with the internal order. Razorpay sends payment events to the backend webhook independently of the browser redirect. The webhook verifies the signature using the configured webhook secret, then updates the payment and order in a transaction. The provider event ID has a unique database index, and the order’s payment state is checked before updating it, so retries or duplicate events do not mark the order Paid twice.

      
7:06 PM
