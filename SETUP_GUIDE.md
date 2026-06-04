# 🔧 Detailed Setup Guide - Dahila + Stripe Integration

## Step 1: Stripe Setup ✅

### 1.1 Create a Stripe Account
- Visit https://stripe.com
- Click "Sign up"
- Complete the registration

### 1.2 Get Your Stripe Keys
1. Log in to Stripe Dashboard: https://dashboard.stripe.com
2. Navigate to: **Developers > API Keys**
3. Copy your keys:
   - **Secret Key** (sk_test_...) - Your Master Key
   - **Publishable Key** (pk_test_...)

### 1.3 Set Up Webhooks
1. Go to: **Developers > Webhooks**
2. Click "Add endpoint"
3. Enter: `https://yourdomain.com/api/stripe/webhook`
4. Select events:
   - `payment_intent.succeeded`
   - `payment_intent.payment_failed`
   - `customer.subscription.created`
   - `customer.subscription.deleted`
   - `invoice.payment_succeeded`
5. Copy the Webhook Secret (whsec_...)

---

## Step 2: Dahila Setup 🔐

### 2.1 Get Dahila Master Key
1. Log in to your Dahila account
2. Navigate to: **Settings > API Keys**
3. Copy your **Master Key** / **Root Key**
4. Save it securely

### 2.2 Configure Dahila API
1. Get your Dahila API URL from your account
2. Typically: `https://api.dahila.com` or your custom domain
3. Note: Some installations may have custom URLs

---

## Step 3: Project Setup 🚀

### 3.1 Install Dependencies
\`\`\`bash
npm install
\`\`\`

### 3.2 Create Environment File
\`\`\`bash
cp .env.example .env
\`\`\`

### 3.3 Fill in Your Credentials

Edit `.env`:

\`\`\`env
# Server
PORT=5000
NODE_ENV=development

# ⭐ STRIPE - Your Master Key
STRIPE_SECRET_KEY=sk_test_YOUR_SECRET_KEY_HERE
STRIPE_PUBLISHABLE_KEY=pk_test_YOUR_PUBLISHABLE_KEY_HERE
STRIPE_WEBHOOK_SECRET=whsec_YOUR_WEBHOOK_SECRET_HERE

# ⭐ DAHILA - Your Master Key
DAHILA_API_KEY=your_root_masterkey_placeholder_here
DAHILA_API_URL=https://api.dahila.com

# Database (Optional - for production)
MONGODB_URI=mongodb://localhost:27017/saas-db

# JWT Security
JWT_SECRET=your_super_secret_jwt_key_at_least_32_characters
JWT_EXPIRE=7d

# Email (Optional)
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=your_email@gmail.com
SMTP_PASS=your_app_password
\`\`\`

### 3.4 Start the Server
\`\`\`bash
npm run dev
\`\`\`

You should see:
\`\`\`
🚀 Server running on http://localhost:5000
📦 Stripe Integration: ACTIVE
🔐 Dahila Master Key: CONFIGURED
\`\`\`

---

## Step 4: Testing 🧪

### 4.1 Health Check
\`\`\`bash
curl http://localhost:5000/api/health
\`\`\`

Expected response:
\`\`\`json
{
  "status": "Server is running",
  "timestamp": "2026-06-04T..."
}
\`\`\`

### 4.2 Validate Dahila Master Key
\`\`\`bash
curl http://localhost:5000/api/dahila/master-key
\`\`\`

### 4.3 Test User Registration
\`\`\`bash
curl -X POST http://localhost:5000/api/users/register \
  -H "Content-Type: application/json" \
  -d '{
    "email": "test@example.com",
    "password": "Test123!",
    "fullName": "Test User"
  }'
\`\`\`

### 4.4 Test Stripe Payment Intent
\`\`\`bash
curl -X POST http://localhost:5000/api/stripe/create-payment-intent \
  -H "Content-Type: application/json" \
  -d '{
    "amount": 99.99,
    "currency": "USD",
    "description": "Test Payment"
  }'
\`\`\`

---

## Step 5: Using Master Key in Requests 🔑

### When to Use Master Key:
- ✅ Backend API calls
- ✅ Webhooks from Stripe
- ✅ Dahila integrations
- ✅ Administrative operations

### When NOT to Use Master Key:
- ❌ Frontend/Client-side code
- ❌ Public repositories
- ❌ Email or messaging

### Example: Using Master Key
\`\`\`javascript
// In your Node.js backend
import stripe from './config/stripe.js';  // Uses STRIPE_SECRET_KEY
import dahilaClient from './config/dahila.js';  // Uses DAHILA_API_KEY

// The keys are already configured in config files
// Just use the clients directly
\`\`\`

---

## Step 6: Production Deployment 🌐

### 6.1 Update Stripe Keys
1. Switch from test keys to **live keys**
2. In Stripe Dashboard: **Developers > API Keys**
3. Toggle to live keys
4. Copy `sk_live_...` keys
5. Update `.env` with live keys

### 6.2 Update Dahila Keys
1. Get production Dahila credentials
2. Update `DAHILA_API_KEY` with production key
3. Update `DAHILA_API_URL` if different

### 6.3 Deploy to Hosting (Heroku Example)
\`\`\`bash
# Install Heroku CLI
npm install -g heroku

# Login
heroku login

# Create app
heroku create your-saas-app

# Set environment variables
heroku config:set STRIPE_SECRET_KEY=sk_live_xxxxx
heroku config:set STRIPE_PUBLISHABLE_KEY=pk_live_xxxxx
heroku config:set STRIPE_WEBHOOK_SECRET=whsec_xxxxx
heroku config:set DAHILA_API_KEY=your_production_key
heroku config:set JWT_SECRET=your_production_secret

# Deploy
git push heroku main
\`\`\`

### 6.4 Update Stripe Webhook URL
1. Go to Stripe: **Developers > Webhooks**
2. Update endpoint to: `https://your-saas-app.herokuapp.com/api/stripe/webhook`

---

## Troubleshooting 🔍

### Issue: "Dahila Master Key is invalid"
\`\`\`
❌ Check: DAHILA_API_KEY in .env is correct
❌ Check: DAHILA_API_URL is reachable
❌ Check: Master key hasn't expired
✅ Solution: Re-generate key from Dahila dashboard
\`\`\`

### Issue: "Stripe webhook signature verification failed"
\`\`\`
❌ Check: STRIPE_WEBHOOK_SECRET matches webhook endpoint
❌ Check: POST body is not modified
✅ Solution: Use raw body parser for webhooks
\`\`\`

### Issue: "Cannot connect to MongoDB"
\`\`\`
❌ Check: MongoDB is running locally
❌ Check: MONGODB_URI is correct
✅ Solution: Use MongoDB Atlas cloud database
\`\`\`

### Issue: "Port already in use"
\`\`\`bash
# Change port in .env
PORT=3001

# Or kill process using port 5000
lsof -ti:5000 | xargs kill -9
\`\`\`

---

## Security Checklist ✅

- [ ] `.env` file is in `.gitignore`
- [ ] Never commit real API keys
- [ ] Use environment variables for all secrets
- [ ] Implement rate limiting in production
- [ ] Use HTTPS only in production
- [ ] Validate all user inputs
- [ ] Implement proper error handling
- [ ] Use JWT tokens with expiration
- [ ] Implement CORS properly
- [ ] Log suspicious activities
- [ ] Regularly rotate API keys
- [ ] Use webhook signatures for verification

---

## Next Steps 🎯

1. ✅ Customize routes for your business logic
2. ✅ Add MongoDB models for persistent storage
3. ✅ Implement advanced authentication
4. ✅ Add email notifications
5. ✅ Create frontend dashboard
6. ✅ Set up CI/CD pipeline
7. ✅ Add comprehensive logging
8. ✅ Implement rate limiting

---

**🎉 You're all set! Your SaaS with Dahila + Stripe is ready!**

For detailed API documentation, see `README.md`
