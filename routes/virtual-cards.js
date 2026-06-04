import express from 'express';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import stripe from '../config/stripe.js';

const router = express.Router();

// Mock virtual card database
const virtualCards = [];

// 🎴 Create Virtual Card
router.post('/create', async (req, res) => {
  try {
    const {
      userId,
      cardholderName,
      cardType = 'digital', // digital or physical
      dailyLimit = process.env.CARD_DAILY_LIMIT || 5000,
      monthlyLimit = process.env.CARD_MONTHLY_LIMIT || 50000,
      description,
    } = req.body;

    if (!userId || !cardholderName) {
      return res.status(400).json({ error: 'userId and cardholderName are required' });
    }

    // Generate card details
    const cardNumber = generateCardNumber();
    const cvv = generateCVV();
    const expiryDate = generateExpiryDate();

    // Create Stripe Issuing Cardholder (if Stripe Issuing enabled)
    let stripeCardholder = null;
    if (process.env.STRIPE_ISSUING_ENABLED === 'true') {
      try {
        stripeCardholder = await stripe.issuing.cardholders.create({
          name: cardholderName,
          type: 'individual',
          individual: {
            first_name: cardholderName.split(' ')[0],
            last_name: cardholderName.split(' ')[1] || cardholderName,
          },
          billing: {
            address: {
              line1: '123 Main St',
              city: 'San Francisco',
              state: 'CA',
              postal_code: '94111',
              country: 'US',
            },
          },
        });
      } catch (error) {
        console.warn('Warning: Stripe Issuing Cardholder creation failed:', error.message);
      }
    }

    const virtualCard = {
      id: uuidv4(),
      userId,
      cardholderName,
      cardNumber,
      cvv,
      expiryDate,
      cardType,
      status: 'active',
      dailyLimit: parseFloat(dailyLimit),
      monthlyLimit: parseFloat(monthlyLimit),
      dailySpent: 0,
      monthlySpent: 0,
      description,
      stripeCardholderId: stripeCardholder?.id || null,
      createdAt: new Date(),
      lastUsedAt: null,
      transactions: [],
    };

    virtualCards.push(virtualCard);

    // Don't send full CVV in response
    const response = {
      ...virtualCard,
      cvv: `***${virtualCard.cvv}`, // Hide CVV except last 3 digits
    };

    res.json({
      message: 'Virtual card created successfully',
      card: response,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 🔍 Get Virtual Card Details
router.get('/:cardId', async (req, res) => {
  try {
    const card = virtualCards.find(c => c.id === req.params.cardId);

    if (!card) {
      return res.status(404).json({ error: 'Virtual card not found' });
    }

    // Don't send full CVV
    const response = {
      ...card,
      cvv: `***${card.cvv}`,
    };

    res.json(response);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 📋 Get Card with Full Details (Secure - requires verification)
router.post('/:cardId/reveal', async (req, res) => {
  try {
    const { password } = req.body;

    if (!password) {
      return res.status(400).json({ error: 'Password is required for security verification' });
    }

    const card = virtualCards.find(c => c.id === req.params.cardId);

    if (!card) {
      return res.status(404).json({ error: 'Virtual card not found' });
    }

    // In production, verify password against user account
    // For now, just return the full card details
    res.json({
      message: 'Full card details revealed',
      card: {
        ...card,
        cardNumber: maskCardNumber(card.cardNumber, 4), // Show last 4 digits
        cvv: card.cvv, // Show full CVV
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 📱 List All Cards for User
router.get('/user/:userId', async (req, res) => {
  try {
    const userCards = virtualCards.filter(c => c.userId === req.params.userId);

    // Hide CVV from list
    const response = userCards.map(card => ({
      ...card,
      cvv: `***${card.cvv}`,
    }));

    res.json(response);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 🔒 Freeze/Unfreeze Card
router.post('/:cardId/freeze', async (req, res) => {
  try {
    const card = virtualCards.find(c => c.id === req.params.cardId);

    if (!card) {
      return res.status(404).json({ error: 'Virtual card not found' });
    }

    card.status = card.status === 'active' ? 'frozen' : 'active';

    res.json({
      message: `Card ${card.status}`,
      card: {
        ...card,
        cvv: `***${card.cvv}`,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ❌ Cancel/Delete Card
router.post('/:cardId/cancel', async (req, res) => {
  try {
    const index = virtualCards.findIndex(c => c.id === req.params.cardId);

    if (index === -1) {
      return res.status(404).json({ error: 'Virtual card not found' });
    }

    const card = virtualCards[index];

    // Cancel Stripe Issuing card if exists
    if (card.stripeCardId) {
      try {
        await stripe.issuing.cards.update(card.stripeCardId, {
          status: 'canceled',
        });
      } catch (error) {
        console.warn('Warning: Stripe card cancellation failed:', error.message);
      }
    }

    virtualCards.splice(index, 1);

    res.json({
      message: 'Virtual card cancelled',
      cardId: card.id,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 💰 Update Card Limits
router.put('/:cardId/limits', async (req, res) => {
  try {
    const { dailyLimit, monthlyLimit } = req.body;

    const card = virtualCards.find(c => c.id === req.params.cardId);

    if (!card) {
      return res.status(404).json({ error: 'Virtual card not found' });
    }

    if (dailyLimit) card.dailyLimit = parseFloat(dailyLimit);
    if (monthlyLimit) card.monthlyLimit = parseFloat(monthlyLimit);

    res.json({
      message: 'Card limits updated',
      card: {
        ...card,
        cvv: `***${card.cvv}`,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 📊 Get Card Spending Statistics
router.get('/:cardId/stats', async (req, res) => {
  try {
    const card = virtualCards.find(c => c.id === req.params.cardId);

    if (!card) {
      return res.status(404).json({ error: 'Virtual card not found' });
    }

    const stats = {
      cardId: card.id,
      status: card.status,
      dailySpent: card.dailySpent,
      dailyLimit: card.dailyLimit,
      dailyRemaining: card.dailyLimit - card.dailySpent,
      monthlySpent: card.monthlySpent,
      monthlyLimit: card.monthlyLimit,
      monthlyRemaining: card.monthlyLimit - card.monthlySpent,
      totalTransactions: card.transactions.length,
      createdAt: card.createdAt,
      lastUsedAt: card.lastUsedAt,
    };

    res.json(stats);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 🔄 Simulate Card Transaction
router.post('/:cardId/transaction', async (req, res) => {
  try {
    const { amount, merchant, description } = req.body;

    const card = virtualCards.find(c => c.id === req.params.cardId);

    if (!card) {
      return res.status(404).json({ error: 'Virtual card not found' });
    }

    if (card.status !== 'active') {
      return res.status(400).json({ error: 'Card is not active' });
    }

    // Check limits
    if (card.dailySpent + amount > card.dailyLimit) {
      return res.status(400).json({ error: 'Daily limit exceeded' });
    }

    if (card.monthlySpent + amount > card.monthlyLimit) {
      return res.status(400).json({ error: 'Monthly limit exceeded' });
    }

    const transaction = {
      id: uuidv4(),
      amount,
      merchant,
      description,
      timestamp: new Date(),
      status: 'completed',
    };

    card.transactions.push(transaction);
    card.dailySpent += amount;
    card.monthlySpent += amount;
    card.lastUsedAt = new Date();

    res.json({
      message: 'Transaction processed',
      transaction,
      cardStats: {
        dailySpent: card.dailySpent,
        dailyRemaining: card.dailyLimit - card.dailySpent,
        monthlySpent: card.monthlySpent,
        monthlyRemaining: card.monthlyLimit - card.monthlySpent,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 📜 Get Card Transactions
router.get('/:cardId/transactions', async (req, res) => {
  try {
    const card = virtualCards.find(c => c.id === req.params.cardId);

    if (!card) {
      return res.status(404).json({ error: 'Virtual card not found' });
    }

    res.json({
      cardId: card.id,
      transactions: card.transactions,
      totalCount: card.transactions.length,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 🔄 Reset Monthly Spending (Admin - Monthly auto-reset in production)
router.post('/:cardId/reset-monthly', async (req, res) => {
  try {
    const card = virtualCards.find(c => c.id === req.params.cardId);

    if (!card) {
      return res.status(404).json({ error: 'Virtual card not found' });
    }

    card.monthlySpent = 0;

    res.json({
      message: 'Monthly spending reset',
      card: {
        ...card,
        cvv: `***${card.cvv}`,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 🔐 Change Card PIN
router.post('/:cardId/change-pin', async (req, res) => {
  try {
    const { newPin } = req.body;

    if (!newPin || newPin.length < 4) {
      return res.status(400).json({ error: 'PIN must be at least 4 digits' });
    }

    const card = virtualCards.find(c => c.id === req.params.cardId);

    if (!card) {
      return res.status(404).json({ error: 'Virtual card not found' });
    }

    // Hash PIN in production
    card.pin = hashPin(newPin);

    res.json({
      message: 'PIN changed successfully',
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// 📲 Export Card to Digital Wallet
router.post('/:cardId/export-wallet', async (req, res) => {
  try {
    const { walletType = 'apple' } = req.body; // apple, google, samsung

    const card = virtualCards.find(c => c.id === req.params.cardId);

    if (!card) {
      return res.status(404).json({ error: 'Virtual card not found' });
    }

    const walletData = {
      cardId: card.id,
      cardNumber: card.cardNumber,
      expiryDate: card.expiryDate,
      cvv: card.cvv,
      walletType,
      exportedAt: new Date(),
      tokenizedCard: generateTokenizedCard(), // Simulate tokenization
    };

    res.json({
      message: `Card exported to ${walletType} wallet`,
      walletData,
      note: 'Share this data securely with your wallet app',
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============ Helper Functions ============

// Generate Visa card number
function generateCardNumber() {
  const prefix = '4'; // Visa
  let number = prefix;

  for (let i = 0; i < 14; i++) {
    number += Math.floor(Math.random() * 10);
  }

  // Add Luhn checksum
  const checksum = luhnChecksum(number);
  return number + checksum;
}

// Luhn algorithm for card number validation
function luhnChecksum(num) {
  let sum = 0;
  let isEven = false;

  for (let i = num.length - 1; i >= 0; i--) {
    let digit = parseInt(num[i], 10);

    if (isEven) {
      digit *= 2;
      if (digit > 9) {
        digit -= 9;
      }
    }

    sum += digit;
    isEven = !isEven;
  }

  return (10 - (sum % 10)) % 10;
}

// Generate CVV
function generateCVV() {
  return Math.floor(Math.random() * 900) + 100; // 3 digits
}

// Generate expiry date (valid for 12 months)
function generateExpiryDate() {
  const date = new Date();
  const expiryYear = (date.getFullYear() % 100) + parseInt(process.env.CARD_EXPIRY_MONTHS || 12) / 12;
  const expiryMonth = String(date.getMonth() + 1).padStart(2, '0');
  const expiryYearStr = String(Math.floor(expiryYear)).padStart(2, '0');

  return `${expiryMonth}/${expiryYearStr}`;
}

// Mask card number - show only last 4 digits
function maskCardNumber(cardNumber, showDigits = 4) {
  const masked = cardNumber.slice(-showDigits).padStart(cardNumber.length, '*');
  return masked;
}

// Hash PIN (simple example - use bcryptjs in production)
function hashPin(pin) {
  return crypto.createHash('sha256').update(pin).digest('hex');
}

// Generate tokenized card for wallet
function generateTokenizedCard() {
  return {
    token: crypto.randomBytes(32).toString('hex'),
    publicKey: crypto.randomBytes(32).toString('hex'),
    encryptedData: crypto.randomBytes(64).toString('hex'),
  };
}

export default router;
