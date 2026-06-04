import express from 'express';
import stripe from '../config/stripe.js';
import dahilaClient from '../config/dahila.js';

const router = express.Router();

// Mock subscription database
const subscriptions = [];

// Create Subscription
router.post('/create', async (req, res) => {
  try {
    const { customerId, planId, userId, dahilaData } = req.body;

    if (!customerId || !planId) {
      return res.status(400).json({ error: 'customerId and planId are required' });
    }

    // Create Stripe subscription
    const stripeSubscription = await stripe.subscriptions.create({
      customer: customerId,
      items: [{ price: planId }],
      payment_behavior: 'default_incomplete',
      expand: ['latest_invoice.payment_intent'],
    });

    // Create Dahila subscription record
    const dahilaSubscription = await dahilaClient.post('/subscriptions', {
      userId,
      stripeSubscriptionId: stripeSubscription.id,
      planId,
      status: 'active',
      startDate: new Date(),
      metadata: dahilaData || {},
    });

    const subscription = {
      id: stripeSubscription.id,
      customerId,
      planId,
      userId,
      stripeSubscription,
      dahilaSubscription: dahilaSubscription.data,
      createdAt: new Date(),
    };

    subscriptions.push(subscription);

    res.json({
      message: 'Subscription created successfully',
      subscription,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Get Subscription
router.get('/:id', async (req, res) => {
  try {
    const subscription = subscriptions.find(s => s.id === req.params.id);
    if (!subscription) {
      return res.status(404).json({ error: 'Subscription not found' });
    }

    res.json(subscription);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Update Subscription Plan
router.put('/:id/change-plan', async (req, res) => {
  try {
    const { newPriceId } = req.body;

    if (!newPriceId) {
      return res.status(400).json({ error: 'newPriceId is required' });
    }

    const subscription = subscriptions.find(s => s.id === req.params.id);
    if (!subscription) {
      return res.status(404).json({ error: 'Subscription not found' });
    }

    // Update in Stripe
    const updatedSubscription = await stripe.subscriptions.update(req.params.id, {
      items: [
        {
          id: subscription.stripeSubscription.items.data[0].id,
          price: newPriceId,
        },
      ],
    });

    subscription.stripeSubscription = updatedSubscription;
    subscription.planId = newPriceId;

    res.json({
      message: 'Plan changed successfully',
      subscription,
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// Cancel Subscription
router.post('/:id/cancel', async (req, res) => {
  try {
    // Cancel in Stripe
    await stripe.subscriptions.del(req.params.id);

    // Update in Dahila
    await dahilaClient.put(`/subscriptions/${req.params.id}`, { status: 'cancelled' });

    const index = subscriptions.findIndex(s => s.id === req.params.id);
    if (index > -1) {
      subscriptions[index].status = 'cancelled';
    }

    res.json({
      message: 'Subscription cancelled successfully',
    });
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

// List All Subscriptions
router.get('/user/:userId', (req, res) => {
  try {
    const userSubscriptions = subscriptions.filter(s => s.userId === req.params.userId);
    res.json(userSubscriptions);
  } catch (error) {
    res.status(500).json({ error: error.message });
  }
});

export default router;
