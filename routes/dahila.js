import express from 'express';
import dahilaClient from '../config/dahila.js';

const router = express.Router();

// Get Master Key Info
router.get('/master-key', async (req, res) => {
  try {
    const response = await dahilaClient.get('/auth/validate');
    res.json({
      status: 'Master Key is valid',
      data: response.data,
    });
  } catch (error) {
    res.status(500).json({ error: 'Invalid Master Key or API connection failed' });
  }
});

// Get All Products
router.get('/products', async (req, res) => {
  try {
    const response = await dahilaClient.get('/products');
    res.json(response.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create Product
router.post('/products', async (req, res) => {
  try {
    const { name, description, price, currency } = req.body;

    const response = await dahilaClient.post('/products', {
      name,
      description,
      price,
      currency,
    });

    res.json(response.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get Orders
router.get('/orders', async (req, res) => {
  try {
    const response = await dahilaClient.get('/orders');
    res.json(response.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get Order Details
router.get('/orders/:id', async (req, res) => {
  try {
    const response = await dahilaClient.get(`/orders/${req.params.id}`);
    res.json(response.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Create Order
router.post('/orders', async (req, res) => {
  try {
    const { customerId, items, totalAmount, status } = req.body;

    const response = await dahilaClient.post('/orders', {
      customerId,
      items,
      totalAmount,
      status: status || 'pending',
    });

    res.json(response.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update Order
router.put('/orders/:id', async (req, res) => {
  try {
    const response = await dahilaClient.put(`/orders/${req.params.id}`, req.body);
    res.json(response.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get Invoices
router.get('/invoices', async (req, res) => {
  try {
    const response = await dahilaClient.get('/invoices');
    res.json(response.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Generate Invoice
router.post('/invoices', async (req, res) => {
  try {
    const { orderId, customerId } = req.body;

    const response = await dahilaClient.post('/invoices', {
      orderId,
      customerId,
    });

    res.json(response.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get Dashboard Stats
router.get('/dashboard', async (req, res) => {
  try {
    const response = await dahilaClient.get('/dashboard/stats');
    res.json(response.data);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;