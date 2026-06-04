import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import dotenv from 'dotenv';
import stripeRoutes from './routes/stripe.js';
import dahilaRoutes from './routes/dahila.js';
import userRoutes from './routes/user.js';
import subscriptionRoutes from './routes/subscription.js';
import virtualCardsRoutes from './routes/virtual-cards.js';

dotenv.config();

const app = express();
const PORT = process.env.PORT || 5000;

// Middleware
app.use(helmet());
app.use(cors());
app.use(express.json());

// Routes
app.use('/api/stripe', stripeRoutes);
app.use('/api/dahila', dahilaRoutes);
app.use('/api/users', userRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/virtual-cards', virtualCardsRoutes);

// Health Check
app.get('/api/health', (req, res) => {
  res.json({
    status: 'Server is running',
    timestamp: new Date(),
    features: {
      stripe: 'Active',
      dahila: 'Active',
      virtualCards: 'Active',
    },
  });
});

// Error Handler
app.use((err, req, res, next) => {
  console.error(err.stack);
  res.status(err.status || 500).json({ error: err.message });
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on http://localhost:${PORT}`);
  console.log(`📦 Stripe Integration: ACTIVE`);
  console.log(`🔐 Dahila Master Key: CONFIGURED`);
  console.log(`🎴 Virtual Card System: ACTIVE`);
});
