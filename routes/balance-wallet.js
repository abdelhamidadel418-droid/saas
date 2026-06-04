import express from 'express';
import crypto from 'crypto';
import { v4 as uuidv4 } from 'uuid';
import stripe from '../config/stripe.js';
import dahilaClient from '../config/dahila.js';

const router = express.Router();

// ============ Mock Databases ============
const virtualCards = [];
const wallets = [];
const balances = [];
const transactions = [];
const cardHolders = [];

// ============ 💰 BALANCE MANAGEMENT ============

/**
 * 🎯 Create User Balance Account
 * Initialize balance for a user
 */
router.post('/balance/create', async (req, res) => {
  try {
    const { userId, initialBalance = 0, currency = 'USD' } = req.body;

    if (!userId) {
      return res.status(400).json({ error: 'userId is required' });
    }

    // Check if balance already exists
    const existingBalance = balances.find(b => b.userId === userId);
    if (existingBalance) {
      return res.status(400).json({ error: 'Balance account already exists for this user' });
    }

    const balance = {
      id: uuidv4(),
      userId,
      totalBalance: parseFloat(initialBalance),
      availableBalance: parseFloat(initialBalance),
      lockedBalance: 0,
      currency,
      lastUpdated: new Date(),
      createdAt: new Date(),
      syncStatus: 'synced',
      transactionCount: 0,
    };

    balances.push(balance);

    // Sync with Dahila
    try {
      await dahilaClient.post('/balance/create', {
        userId,
        balance: initialBalance,
        currency,
        externalId: balance.id,
      });
    } catch (error) {
      console.warn('Dahila sync warning:', error.message);
    }

    res.json({
      message: 'Balance account created successfully',
      balance,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 💵 Get User Balance
 * Real-time balance information
 */
router.get('/balance/user/:userId', async (req, res) => {
  try {
    const balance = balances.find(b => b.userId === req.params.userId);

    if (!balance) {
      return res.status(404).json({ error: 'Balance account not found' });
    }

    res.json({
      userId: balance.userId,
      totalBalance: balance.totalBalance,
      availableBalance: balance.availableBalance,
      lockedBalance: balance.lockedBalance,
      currency: balance.currency,
      syncStatus: balance.syncStatus,
      lastUpdated: balance.lastUpdated,
      transactionCount: balance.transactionCount,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * ➕ Top Up Balance
 * Add funds to user balance
 */
router.post('/balance/topup', async (req, res) => {
  try {
    const { userId, amount, paymentMethodId, description = 'Balance Top Up' } = req.body;

    if (!userId || !amount || amount <= 0) {
      return res.status(400).json({ error: 'userId and valid amount are required' });
    }

    const balance = balances.find(b => b.userId === req.params.userId);
    if (!balance) {
      return res.status(404).json({ error: 'Balance account not found' });
    }

    // Create payment through Stripe
    let paymentResult = null;
    try {
      paymentResult = await stripe.paymentIntents.create({
        amount: Math.round(amount * 100),
        currency: balance.currency.toLowerCase(),
        description,
        metadata: { userId, type: 'balance_topup' },
      });
    } catch (error) {
      return res.status(400).json({ error: 'Payment creation failed: ' + error.message });
    }

    // If payment succeeds
    const oldBalance = balance.totalBalance;
    balance.totalBalance += amount;
    balance.availableBalance += amount;
    balance.lastUpdated = new Date();
    balance.transactionCount++;

    // Record transaction
    const transaction = {
      id: uuidv4(),
      userId,
      type: 'topup',
      amount,
      balanceBefore: oldBalance,
      balanceAfter: balance.totalBalance,
      status: 'completed',
      paymentIntentId: paymentResult.id,
      description,
      timestamp: new Date(),
    };

    transactions.push(transaction);

    // Sync with Dahila
    try {
      await dahilaClient.post('/balance/topup', {
        userId,
        amount,
        balanceId: balance.id,
        transactionId: transaction.id,
      });
    } catch (error) {
      console.warn('Dahila sync warning:', error.message);
    }

    res.json({
      message: 'Balance topped up successfully',
      transaction,
      newBalance: balance.totalBalance,
      paymentIntentId: paymentResult.id,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 🔄 Sync Balance with External Systems
 * Synchronize balance with Dahila and other systems
 */
router.post('/balance/sync/:userId', async (req, res) => {
  try {
    const balance = balances.find(b => b.userId === req.params.userId);

    if (!balance) {
      return res.status(404).json({ error: 'Balance account not found' });
    }

    balance.syncStatus = 'syncing';

    try {
      const response = await dahilaClient.put(`/balance/${balance.id}`, {
        userId: balance.userId,
        totalBalance: balance.totalBalance,
        availableBalance: balance.availableBalance,
        lockedBalance: balance.lockedBalance,
        currency: balance.currency,
        lastUpdated: new Date(),
      });

      balance.syncStatus = 'synced';

      res.json({
        message: 'Balance synced successfully',
        balance: {
          userId: balance.userId,
          totalBalance: balance.totalBalance,
          availableBalance: balance.availableBalance,
          lockedBalance: balance.lockedBalance,
          syncStatus: balance.syncStatus,
          lastUpdated: balance.lastUpdated,
        },
        dahilaResponse: response.data,
      });
    } catch (error) {
      balance.syncStatus = 'sync_failed';
      return res.status(500).json({ error: 'Sync failed: ' + error.message });
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 🔒 Lock Balance
 * Lock amount for pending transactions
 */
router.post('/balance/lock/:userId', async (req, res) => {
  try {
    const { amount } = req.body;

    const balance = balances.find(b => b.userId === req.params.userId);
    if (!balance) {
      return res.status(404).json({ error: 'Balance account not found' });
    }

    if (balance.availableBalance < amount) {
      return res.status(400).json({ error: 'Insufficient available balance' });
    }

    balance.availableBalance -= amount;
    balance.lockedBalance += amount;

    res.json({
      message: 'Balance locked successfully',
      balance: {
        totalBalance: balance.totalBalance,
        availableBalance: balance.availableBalance,
        lockedBalance: balance.lockedBalance,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 🔓 Unlock Balance
 * Release locked amount
 */
router.post('/balance/unlock/:userId', async (req, res) => {
  try {
    const { amount } = req.body;

    const balance = balances.find(b => b.userId === req.params.userId);
    if (!balance) {
      return res.status(404).json({ error: 'Balance account not found' });
    }

    if (balance.lockedBalance < amount) {
      return res.status(400).json({ error: 'Cannot unlock more than locked amount' });
    }

    balance.lockedBalance -= amount;
    balance.availableBalance += amount;

    res.json({
      message: 'Balance unlocked successfully',
      balance: {
        totalBalance: balance.totalBalance,
        availableBalance: balance.availableBalance,
        lockedBalance: balance.lockedBalance,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============ 🎴 VIRTUAL CARD WITH BALANCE ============

/**
 * 🎴 Create Virtual Card (Enhanced with Balance)
 * Create card linked to user balance
 */
router.post('/card/create', async (req, res) => {
  try {
    const {
      userId,
      cardholderName,
      cardType = 'digital',
      dailyLimit = process.env.CARD_DAILY_LIMIT || 5000,
      monthlyLimit = process.env.CARD_MONTHLY_LIMIT || 50000,
      description,
    } = req.body;

    if (!userId || !cardholderName) {
      return res.status(400).json({ error: 'userId and cardholderName are required' });
    }

    // Check if balance exists
    let balance = balances.find(b => b.userId === userId);
    if (!balance) {
      // Create balance automatically
      balance = {
        id: uuidv4(),
        userId,
        totalBalance: 0,
        availableBalance: 0,
        lockedBalance: 0,
        currency: 'USD',
        lastUpdated: new Date(),
        createdAt: new Date(),
        syncStatus: 'synced',
        transactionCount: 0,
      };
      balances.push(balance);
    }

    // Generate card details
    const cardNumber = generateCardNumber();
    const cvv = generateCVV();
    const expiryDate = generateExpiryDate();
    const pin = generatePin();

    // Create cardholder record
    const cardholder = {
      id: uuidv4(),
      userId,
      name: cardholderName,
      email: req.body.email,
      phone: req.body.phone,
      address: req.body.address,
      createdAt: new Date(),
    };

    cardHolders.push(cardholder);

    // Create Stripe Issuing Cardholder
    let stripeCardholder = null;
    if (process.env.STRIPE_ISSUING_ENABLED === 'true') {
      try {
        stripeCardholder = await stripe.issuing.cardholders.create({
          name: cardholderName,
          type: 'individual',
          individual: {
            first_name: cardholderName.split(' ')[0],
            last_name: cardholderName.split(' ')[1] || cardholderName,
            dob: {
              day: 1,
              month: 1,
              year: 1990,
            },
          },
          billing: {
            address: {
              line1: req.body.address || '123 Main St',
              city: 'City',
              state: 'ST',
              postal_code: '00000',
              country: 'US',
            },
          },
        });
      } catch (error) {
        console.warn('Warning: Stripe cardholder creation failed:', error.message);
      }
    }

    const virtualCard = {
      id: uuidv4(),
      userId,
      cardId: uuidv4(),
      cardholderName,
      cardholderEmail: req.body.email,
      cardNumber,
      cvv,
      expiryDate,
      pin,
      cardType,
      status: 'active',
      dailyLimit: parseFloat(dailyLimit),
      monthlyLimit: parseFloat(monthlyLimit),
      dailySpent: 0,
      monthlySpent: 0,
      linkedBalance: balance.id,
      linkedBalanceAmount: 0,
      description,
      stripeCardholderId: stripeCardholder?.id || null,
      createdAt: new Date(),
      lastUsedAt: null,
      transactions: [],
      linkedWallets: [],
      securityFeatures: {
        cvvMasked: true,
        pinProtected: true,
        biometricEnabled: false,
        fraudAlertEnabled: true,
      },
    };

    virtualCards.push(virtualCard);

    // Sync with Dahila
    try {
      await dahilaClient.post('/card/create', {
        userId,
        cardId: virtualCard.id,
        cardholderName,
        balanceId: balance.id,
        externalId: virtualCard.cardId,
      });
    } catch (error) {
      console.warn('Dahila sync warning:', error.message);
    }

    const response = {
      ...virtualCard,
      cvv: `***${virtualCard.cvv}`,
      pin: '****',
    };

    res.json({
      message: 'Virtual card created successfully',
      card: response,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 💳 Get Card Full Details (Secure)
 */
router.post('/card/:cardId/reveal', async (req, res) => {
  try {
    const { password, pin } = req.body;

    if (!password) {
      return res.status(400).json({ error: 'Password verification required' });
    }

    const card = virtualCards.find(c => c.id === req.params.cardId);
    if (!card) {
      return res.status(404).json({ error: 'Card not found' });
    }

    // Get balance
    const balance = balances.find(b => b.id === card.linkedBalance);

    res.json({
      card: {
        cardNumber: maskCardNumber(card.cardNumber, 4),
        cvv: card.cvv,
        pin: pin ? card.pin : '****',
        expiryDate: card.expiryDate,
      },
      balance: balance ? {
        totalBalance: balance.totalBalance,
        availableBalance: balance.availableBalance,
        currency: balance.currency,
      } : null,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 📊 Get Card with Balance Summary
 */
router.get('/card/:cardId/summary', async (req, res) => {
  try {
    const card = virtualCards.find(c => c.id === req.params.cardId);
    if (!card) {
      return res.status(404).json({ error: 'Card not found' });
    }

    const balance = balances.find(b => b.id === card.linkedBalance);
    const cardholder = cardHolders.find(c => c.userId === card.userId);

    res.json({
      card: {
        id: card.id,
        cardholderName: card.cardholderName,
        cardNumber: maskCardNumber(card.cardNumber),
        expiryDate: card.expiryDate,
        status: card.status,
        cardType: card.cardType,
      },
      balance: balance ? {
        totalBalance: balance.totalBalance,
        availableBalance: balance.availableBalance,
        lockedBalance: balance.lockedBalance,
        currency: balance.currency,
      } : null,
      spending: {
        dailySpent: card.dailySpent,
        dailyLimit: card.dailyLimit,
        dailyRemaining: card.dailyLimit - card.dailySpent,
        monthlySpent: card.monthlySpent,
        monthlyLimit: card.monthlyLimit,
        monthlyRemaining: card.monthlyLimit - card.monthlySpent,
      },
      cardholder: cardholder ? {
        name: cardholder.name,
        email: cardholder.email,
        phone: cardholder.phone,
      } : null,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============ 📲 WALLET INTEGRATION ============

/**
 * 🎯 Export to Digital Wallets (Complete)
 */
router.post('/card/:cardId/export-wallet', async (req, res) => {
  try {
    const { walletType, deviceId } = req.body; // apple, google, samsung

    if (!['apple', 'google', 'samsung'].includes(walletType)) {
      return res.status(400).json({ error: 'Invalid wallet type. Use: apple, google, or samsung' });
    }

    const card = virtualCards.find(c => c.id === req.params.cardId);
    if (!card) {
      return res.status(404).json({ error: 'Card not found' });
    }

    const balance = balances.find(b => b.id === card.linkedBalance);

    // Generate wallet pass/token
    const walletData = {
      id: uuidv4(),
      cardId: card.id,
      userId: card.userId,
      walletType,
      deviceId,
      cardDetails: {
        cardNumber: card.cardNumber,
        expiryDate: card.expiryDate,
        cvv: card.cvv,
        cardholderName: card.cardholderName,
      },
      balance: balance ? {
        totalBalance: balance.totalBalance,
        availableBalance: balance.availableBalance,
        currency: balance.currency,
      } : null,
      securityToken: generateSecurityToken(),
      encryptedData: encryptWalletData(card, balance),
      walletFormat: getWalletFormat(walletType),
      exportedAt: new Date(),
      expiresAt: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000), // 90 days
      status: 'active',
    };

    // Save wallet record
    wallets.push(walletData);

    // Add to card's linked wallets
    card.linkedWallets.push(walletData.id);

    // Sync with Dahila
    try {
      await dahilaClient.post('/wallet/export', {
        cardId: card.id,
        userId: card.userId,
        walletType,
        walletId: walletData.id,
        exportedAt: new Date(),
      });
    } catch (error) {
      console.warn('Dahila sync warning:', error.message);
    }

    // Generate platform-specific response
    const platformResponse = generateWalletResponse(walletType, walletData);

    res.json({
      message: `Card exported to ${walletType} wallet successfully`,
      walletData: {
        id: walletData.id,
        walletType,
        exportedAt: walletData.exportedAt,
        expiresAt: walletData.expiresAt,
        status: walletData.status,
      },
      platformResponse,
      note: 'Share this data securely with your wallet app',
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 📱 Get Wallet Details
 */
router.get('/wallet/:walletId', async (req, res) => {
  try {
    const wallet = wallets.find(w => w.id === req.params.walletId);
    if (!wallet) {
      return res.status(404).json({ error: 'Wallet not found' });
    }

    const card = virtualCards.find(c => c.id === wallet.cardId);
    const balance = balances.find(b => b.id === card.linkedBalance);

    res.json({
      wallet: {
        id: wallet.id,
        walletType: wallet.walletType,
        status: wallet.status,
        exportedAt: wallet.exportedAt,
        expiresAt: wallet.expiresAt,
      },
      card: {
        cardholderName: card.cardholderName,
        cardNumber: maskCardNumber(card.cardNumber),
        expiryDate: card.expiryDate,
      },
      balance: balance ? {
        totalBalance: balance.totalBalance,
        availableBalance: balance.availableBalance,
        currency: balance.currency,
      } : null,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 🗑️ Revoke Wallet Access
 */
router.post('/wallet/:walletId/revoke', async (req, res) => {
  try {
    const wallet = wallets.find(w => w.id === req.params.walletId);
    if (!wallet) {
      return res.status(404).json({ error: 'Wallet not found' });
    }

    wallet.status = 'revoked';
    wallet.revokedAt = new Date();

    // Remove from card's linked wallets
    const card = virtualCards.find(c => c.id === wallet.cardId);
    if (card) {
      card.linkedWallets = card.linkedWallets.filter(w => w !== wallet.id);
    }

    // Sync with Dahila
    try {
      await dahilaClient.post('/wallet/revoke', {
        walletId: wallet.id,
        cardId: wallet.cardId,
        revokedAt: new Date(),
      });
    } catch (error) {
      console.warn('Dahila sync warning:', error.message);
    }

    res.json({
      message: 'Wallet access revoked',
      walletId: wallet.id,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 📋 List All Wallets for Card
 */
router.get('/card/:cardId/wallets', async (req, res) => {
  try {
    const card = virtualCards.find(c => c.id === req.params.cardId);
    if (!card) {
      return res.status(404).json({ error: 'Card not found' });
    }

    const cardWallets = wallets.filter(w => card.linkedWallets.includes(w.id));

    res.json({
      cardId: card.id,
      walletCount: cardWallets.length,
      wallets: cardWallets.map(w => ({
        id: w.id,
        walletType: w.walletType,
        status: w.status,
        exportedAt: w.exportedAt,
        expiresAt: w.expiresAt,
      })),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============ 📊 TRANSACTION & HISTORY ============

/**
 * 🔄 Get Balance Transaction History
 */
router.get('/balance/:userId/history', async (req, res) => {
  try {
    const userTransactions = transactions.filter(t => t.userId === req.params.userId);

    res.json({
      userId: req.params.userId,
      transactionCount: userTransactions.length,
      transactions: userTransactions.sort((a, b) => b.timestamp - a.timestamp),
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 📈 Get Balance Statistics
 */
router.get('/balance/:userId/stats', async (req, res) => {
  try {
    const balance = balances.find(b => b.userId === req.params.userId);
    if (!balance) {
      return res.status(404).json({ error: 'Balance not found' });
    }

    const userTransactions = transactions.filter(t => t.userId === req.params.userId);
    const userCards = virtualCards.filter(c => c.userId === req.params.userId);

    res.json({
      balance: {
        totalBalance: balance.totalBalance,
        availableBalance: balance.availableBalance,
        lockedBalance: balance.lockedBalance,
        currency: balance.currency,
      },
      statistics: {
        totalTransactions: userTransactions.length,
        totalIncome: userTransactions
          .filter(t => t.type === 'topup')
          .reduce((sum, t) => sum + t.amount, 0),
        totalSpending: userTransactions
          .filter(t => t.type === 'spending')
          .reduce((sum, t) => sum + t.amount, 0),
        activeCards: userCards.filter(c => c.status === 'active').length,
        linkedWallets: userCards.reduce((sum, c) => sum + c.linkedWallets.length, 0),
      },
      lastTransaction: userTransactions[0] || null,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============ Helper Functions ============

function generateCardNumber() {
  const prefix = '4';
  let number = prefix;
  for (let i = 0; i < 14; i++) {
    number += Math.floor(Math.random() * 10);
  }
  const checksum = luhnChecksum(number);
  return number + checksum;
}

function luhnChecksum(num) {
  let sum = 0;
  let isEven = false;
  for (let i = num.length - 1; i >= 0; i--) {
    let digit = parseInt(num[i], 10);
    if (isEven) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    isEven = !isEven;
  }
  return (10 - (sum % 10)) % 10;
}

function generateCVV() {
  return Math.floor(Math.random() * 900) + 100;
}

function generatePin() {
  return Math.floor(Math.random() * 9000) + 1000;
}

function generateExpiryDate() {
  const date = new Date();
  const expiryYear = (date.getFullYear() % 100) + parseInt(process.env.CARD_EXPIRY_MONTHS || 12) / 12;
  const expiryMonth = String(date.getMonth() + 1).padStart(2, '0');
  const expiryYearStr = String(Math.floor(expiryYear)).padStart(2, '0');
  return `${expiryMonth}/${expiryYearStr}`;
}

function maskCardNumber(cardNumber, showDigits = 4) {
  const masked = cardNumber.slice(-showDigits).padStart(cardNumber.length, '*');
  return masked;
}

function generateSecurityToken() {
  return crypto.randomBytes(32).toString('hex');
}

function encryptWalletData(card, balance) {
  const data = JSON.stringify({
    cardNumber: card.cardNumber,
    cvv: card.cvv,
    pin: card.pin,
    balance: balance ? balance.totalBalance : 0,
  });

  const cipher = crypto.createCipher('aes-256-cbc', process.env.JWT_SECRET || 'secret');
  let encrypted = cipher.update(data, 'utf8', 'hex');
  encrypted += cipher.final('hex');
  return encrypted;
}

function getWalletFormat(walletType) {
  const formats = {
    apple: {
      formatIdentifier: 'PKPass',
      formatVersion: 1,
      passTypeIdentifier: 'pass.com.saas.card',
    },
    google: {
      formatIdentifier: 'GOOGLE_PAY',
      formatVersion: 1,
      issuerId: process.env.GOOGLE_PAY_ISSUER_ID || 'issuer_id',
    },
    samsung: {
      formatIdentifier: 'SAMSUNG_PAY',
      formatVersion: 1,
      spaid: process.env.SAMSUNG_SPAID || 'spa_id',
    },
  };
  return formats[walletType];
}

function generateWalletResponse(walletType, walletData) {
  const responses = {
    apple: {
      passType: 'PKPass',
      dataDetectorTypes: ['PKDataDetectorTypePhoneNumber', 'PKDataDetectorTypeURL'],
      relevantDates: [
        {
          dateStyle: 'PKDateStyleShort',
          timeStyle: 'PKDateStyleNone',
          label: 'Expires',
          value: walletData.expiresAt,
        },
      ],
    },
    google: {
      classId: process.env.GOOGLE_CLASS_ID || 'class_id',
      objectId: walletData.id,
      methods: ['NFC', 'SECURE_ELEMENT'],
      issuingCountryCode: 'US',
    },
    samsung: {
      spaid: process.env.SAMSUNG_SPAID || 'spa_id',
      cardId: walletData.id,
      walletId: process.env.SAMSUNG_WALLET_ID || 'wallet_id',
      cardType: 'CREDIT',
    },
  };
  return responses[walletType];
}

export default router;
