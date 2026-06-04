import Stripe from 'stripe';
import dotenv from 'dotenv';

dotenv.config();

// Initialize Stripe with Connected Account ID (not standard sk key)
// For Connected Accounts, use the Account ID instead of API key
const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
  apiVersion: '2023-10-16',
  stripeAccount: process.env.STRIPE_ACCOUNT_ID, // Connected Account ID (acct_xxxxx)
});

// Verify Stripe Connection
export async function verifyStripeConnection() {
  try {
    const account = await stripe.account.retrieve();
    console.log('✅ Stripe Connected Account:', account.id);
    console.log('📊 Account Type:', account.type);
    console.log('🔐 Sandbox Mode:', !account.charges_enabled ? 'Yes (Sandbox)' : 'No (Live)');
    return account;
  } catch (error) {
    console.error('❌ Stripe Connection Error:', error.message);
    throw error;
  }
}

export default stripe;
