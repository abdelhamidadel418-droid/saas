import express from 'express';
import stripe from '../config/stripe.js';
import dahilaClient from '../config/dahila.js';

const router = express.Router();

// Mock customer database
const customers = [];
const syncLogs = [];

// ============ 👥 CUSTOMER SYNCHRONIZATION ============

/**
 * 🔄 Sync All Customers from Stripe to Dahila
 * Comprehensive sync of all customers and their data
 */
router.post('/sync/all-customers', async (req, res) => {
  try {
    const syncId = generateSyncId();
    const syncLog = {
      id: syncId,
      type: 'full_sync',
      startTime: new Date(),
      status: 'in_progress',
      totalCustomers: 0,
      successfulSyncs: 0,
      failedSyncs: 0,
      errors: [],
    };

    syncLogs.push(syncLog);

    // Fetch all customers from Stripe
    let stripeCustomers = [];
    let hasMore = true;
    let startingAfter = null;

    while (hasMore) {
      const params = { limit: 100 };
      if (startingAfter) params.starting_after = startingAfter;

      const response = await stripe.customers.list(params);
      stripeCustomers = [...stripeCustomers, ...response.data];
      hasMore = response.has_more;
      if (response.data.length > 0) {
        startingAfter = response.data[response.data.length - 1].id;
      }
    }

    syncLog.totalCustomers = stripeCustomers.length;

    // Sync each customer to Dahila
    for (const stripeCustomer of stripeCustomers) {
      try {
        const customerData = {
          stripeId: stripeCustomer.id,
          email: stripeCustomer.email,
          name: stripeCustomer.name,
          phone: stripeCustomer.phone,
          address: stripeCustomer.address,
          metadata: stripeCustomer.metadata,
          created: new Date(stripeCustomer.created * 1000),
          balance: stripeCustomer.balance,
          defaultSourceId: stripeCustomer.default_source,
          syncedAt: new Date(),
          syncStatus: 'synced',
        };

        // Save locally
        const existingCustomer = customers.find(c => c.stripeId === stripeCustomer.id);
        if (existingCustomer) {
          Object.assign(existingCustomer, customerData);
        } else {
          customers.push(customerData);
        }

        // Sync to Dahila
        try {
          await dahilaClient.post('/customers/sync', customerData);
          syncLog.successfulSyncs++;
        } catch (error) {
          syncLog.failedSyncs++;
          syncLog.errors.push({
            customerId: stripeCustomer.id,
            error: error.message,
          });
        }
      } catch (error) {
        syncLog.failedSyncs++;
        syncLog.errors.push({
          customerId: stripeCustomer.id,
          error: error.message,
        });
      }
    }

    syncLog.endTime = new Date();
    syncLog.status = 'completed';
    syncLog.duration = syncLog.endTime - syncLog.startTime;

    res.json({
      message: 'Customer synchronization completed',
      syncId,
      summary: {
        totalCustomers: syncLog.totalCustomers,
        successfulSyncs: syncLog.successfulSyncs,
        failedSyncs: syncLog.failedSyncs,
        duration: `${Math.round(syncLog.duration / 1000)}s`,
      },
      errors: syncLog.errors.length > 0 ? syncLog.errors : null,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 📱 Create Customer with Auto-Sync
 * Create customer in Stripe and automatically sync to Dahila
 */
router.post('/create', async (req, res) => {
  try {
    const { email, name, phone, address, metadata } = req.body;

    if (!email || !name) {
      return res.status(400).json({ error: 'email and name are required' });
    }

    // Create in Stripe
    const stripeCustomer = await stripe.customers.create({
      email,
      name,
      phone,
      address,
      metadata: metadata || {},
    });

    const customerData = {
      stripeId: stripeCustomer.id,
      email: stripeCustomer.email,
      name: stripeCustomer.name,
      phone: stripeCustomer.phone,
      address: stripeCustomer.address,
      metadata: stripeCustomer.metadata,
      created: new Date(stripeCustomer.created * 1000),
      balance: stripeCustomer.balance,
      syncedAt: new Date(),
      syncStatus: 'synced',
    };

    customers.push(customerData);

    // Sync to Dahila
    try {
      await dahilaClient.post('/customers/sync', customerData);
    } catch (error) {
      console.warn('Dahila sync warning:', error.message);
      customerData.syncStatus = 'sync_pending';
    }

    res.json({
      message: 'Customer created and synced',
      customer: customerData,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 🔍 Get Customer Details with Sync Status
 */
router.get('/:customerId', async (req, res) => {
  try {
    const customer = customers.find(c => c.stripeId === req.params.customerId);

    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    res.json(customer);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 🔄 Sync Single Customer
 * Manually sync a specific customer to Dahila
 */
router.post('/:customerId/sync', async (req, res) => {
  try {
    const customer = customers.find(c => c.stripeId === req.params.customerId);

    if (!customer) {
      return res.status(404).json({ error: 'Customer not found' });
    }

    customer.syncStatus = 'syncing';

    try {
      await dahilaClient.post('/customers/sync', customer);
      customer.syncStatus = 'synced';
      customer.syncedAt = new Date();

      res.json({
        message: 'Customer synced successfully',
        customer,
      });
    } catch (error) {
      customer.syncStatus = 'sync_failed';
      throw error;
    }
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 📋 List All Customers
 * Get all synced customers with pagination
 */
router.get('/', async (req, res) => {
  try {
    const page = parseInt(req.query.page) || 1;
    const limit = parseInt(req.query.limit) || 50;
    const startIndex = (page - 1) * limit;
    const endIndex = startIndex + limit;

    const paginatedCustomers = customers.slice(startIndex, endIndex);

    res.json({
      total: customers.length,
      page,
      limit,
      customers: paginatedCustomers,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 📊 Get Sync Statistics
 * Overall synchronization statistics
 */
router.get('/stats/overview', async (req, res) => {
  try {
    const totalCustomers = customers.length;
    const syncedCustomers = customers.filter(c => c.syncStatus === 'synced').length;
    const syncPendingCustomers = customers.filter(c => c.syncStatus === 'sync_pending').length;
    const syncFailedCustomers = customers.filter(c => c.syncStatus === 'sync_failed').length;

    const recentSyncLog = syncLogs[syncLogs.length - 1] || null;

    res.json({
      statistics: {
        totalCustomers,
        syncedCustomers,
        syncPendingCustomers,
        syncFailedCustomers,
        syncPercentage: ((syncedCustomers / totalCustomers) * 100).toFixed(2) + '%',
      },
      lastSync: recentSyncLog ? {
        syncId: recentSyncLog.id,
        startTime: recentSyncLog.startTime,
        endTime: recentSyncLog.endTime,
        status: recentSyncLog.status,
        successfulSyncs: recentSyncLog.successfulSyncs,
        failedSyncs: recentSyncLog.failedSyncs,
      } : null,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 📜 Get Sync Logs
 * Get history of all sync operations
 */
router.get('/logs/history', async (req, res) => {
  try {
    const limit = parseInt(req.query.limit) || 10;
    const recentLogs = syncLogs.slice(-limit).reverse();

    res.json({
      totalSyncs: syncLogs.length,
      recentSyncs: recentLogs,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 🔧 Retry Failed Syncs
 * Retry synchronization for customers with sync failures
 */
router.post('/sync/retry-failed', async (req, res) => {
  try {
    const failedCustomers = customers.filter(c => c.syncStatus === 'sync_failed');

    if (failedCustomers.length === 0) {
      return res.json({ message: 'No failed syncs to retry' });
    }

    const retryLog = {
      id: generateSyncId(),
      type: 'retry_sync',
      startTime: new Date(),
      status: 'in_progress',
      totalRetries: failedCustomers.length,
      successfulRetries: 0,
      failedRetries: 0,
      errors: [],
    };

    syncLogs.push(retryLog);

    for (const customer of failedCustomers) {
      try {
        customer.syncStatus = 'syncing';
        await dahilaClient.post('/customers/sync', customer);
        customer.syncStatus = 'synced';
        customer.syncedAt = new Date();
        retryLog.successfulRetries++;
      } catch (error) {
        customer.syncStatus = 'sync_failed';
        retryLog.failedRetries++;
        retryLog.errors.push({
          customerId: customer.stripeId,
          error: error.message,
        });
      }
    }

    retryLog.endTime = new Date();
    retryLog.status = 'completed';

    res.json({
      message: 'Retry completed',
      syncId: retryLog.id,
      summary: {
        totalRetries: retryLog.totalRetries,
        successfulRetries: retryLog.successfulRetries,
        failedRetries: retryLog.failedRetries,
      },
      errors: retryLog.errors.length > 0 ? retryLog.errors : null,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 🌐 Get Sync Status for Multiple Customers
 * Batch check sync status
 */
router.post('/sync/check-status', async (req, res) => {
  try {
    const { customerIds } = req.body;

    if (!Array.isArray(customerIds) || customerIds.length === 0) {
      return res.status(400).json({ error: 'customerIds array is required' });
    }

    const statuses = customerIds.map(stripeId => {
      const customer = customers.find(c => c.stripeId === stripeId);
      return {
        stripeId,
        status: customer ? customer.syncStatus : 'not_found',
        lastSyncTime: customer ? customer.syncedAt : null,
      };
    });

    res.json({ syncStatuses: statuses });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

/**
 * 💾 Export Synced Customers
 * Export all customers to JSON/CSV
 */
router.get('/export/json', async (req, res) => {
  try {
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Content-Disposition', 'attachment; filename="customers.json"');

    res.json({
      exportedAt: new Date(),
      totalCustomers: customers.length,
      customers: customers,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// ============ Helper Functions ============

function generateSyncId() {
  return `sync_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`;
}

export default router;
