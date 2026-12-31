
import express from 'express';
import cors from 'cors';
import 'dotenv/config';

import authRoutes from './routes/authRoutes.js';
import customerRoutes from './routes/customerRoutes.js';
import productRoutes from './routes/productRoutes.js';
import saleRoutes from './routes/saleRoutes.js';
import paymentRoutes from './routes/paymentRoutes.js';
import workspaceRoutes from './routes/workspaceRoutes.js';
import subscriptionRoutes from './routes/subscriptionRoutes.js';
import platformAdminRoutes from './routes/platformAdminRoutes.js';

const app = express();

// ========================================
// TRUST PROXY — Bonto deployment
// ========================================

// Trust one reverse proxy in front of the application.
// This allows Express to handle X-Forwarded-For correctly.
app.set('trust proxy', 1);

// ========================================
// CORS — restricted to allowed origins
// ========================================

const allowedOrigins = (
  process.env.CORS_ORIGINS ||
  'http://localhost:5173,http://localhost:3000'
)
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(
  cors({
    origin: (origin, callback) => {
      // Allow requests with no origin (e.g., curl, Postman, same-origin)
      if (!origin) return callback(null, true);

      if (allowedOrigins.includes(origin)) {
        return callback(null, true);
      }

      return callback(new Error('Not allowed by CORS'));
    },
    credentials: true,
  })
);

// ========================================
// OTHER MIDDLEWARE
// ========================================

app.use(express.json());

// ========================================
// HEALTH CHECK
// ========================================

app.get('/', (req, res) => {
  res.json({
    name: 'CrediFlow API',
    message: 'API is running successfully!',
    status: 'success',
  });
});

// ========================================
// API ROUTES
// ========================================

app.use('/api/auth', authRoutes);
app.use('/api/customers', customerRoutes);
app.use('/api/products', productRoutes);
app.use('/api/sales', saleRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/workspace', workspaceRoutes);
app.use('/api/subscriptions', subscriptionRoutes);
app.use('/api/admin', platformAdminRoutes);

// ========================================
// SERVER
// ========================================

const PORT = process.env.PORT || 5000;

app.listen(PORT, () => {
  console.log(`CrediFlow API running on port ${PORT}`);
  console.log(`CORS allowed origins: ${allowedOrigins.join(', ')}`);
  console.log('Trust proxy: 1');
});
