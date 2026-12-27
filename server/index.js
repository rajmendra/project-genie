import express from 'express';
import cors from 'cors';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import connectDB from './config/db.js';
import authRoutes from './routes/auth.js';
import sessionRoutes from './routes/sessions.js';
import walletRoutes from './routes/wallet.js';
import expenseRoutes from './routes/expenses.js';
import notificationRoutes from './routes/notifications.js';
import messageRoutes from './routes/messages.js';
import remittanceRoutes from './routes/remittances.js';
import freezeAlertRoutes from './routes/freezeAlerts.js';
import leadRoutes from './routes/leads.js';
import memberRoutes from './routes/members.js';
import teamRoutes from './routes/team.js';
import accountRoutes from './routes/account.js';
import planRoutes from './routes/plans.js';
import dashboardRoutes from './routes/dashboard.js';
import gymRequestRoutes from './routes/gymRequests.js';
import adminRoutes from './routes/admin.js';
import memberAppRoutes from './routes/memberApp.js';
import outletRoutes, { documentRouter } from './routes/outlets.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: join(__dirname, '.env') });

const app = express();
app.use(cors());
app.use(express.json({ limit: '3mb' }));
app.use('/api', async (req, res, next) => {
  try { await connectDB(); next(); }
  catch { res.status(503).json({ message: 'The database is temporarily unavailable. Please try again.' }); }
});

app.use('/api/auth', authRoutes);
app.use('/api/member-app', memberAppRoutes);
app.use('/api/sessions', sessionRoutes);
app.use('/api/wallet', walletRoutes);
app.use('/api/expenses', expenseRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/messages', messageRoutes);
app.use('/api/remittances', remittanceRoutes);
app.use('/api/freeze-alerts', freezeAlertRoutes);
app.use('/api/leads', leadRoutes);
app.use('/api/members', memberRoutes);
app.use('/api/team', teamRoutes);
app.use('/api/account', accountRoutes);
app.use('/api/plans', planRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/gym-requests', gymRequestRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/outlets', outletRoutes);
app.use('/api/documents', documentRouter);

app.get('/api/health', (req, res) => res.json({ status: 'ok' }));

if (process.env.NODE_ENV !== 'production') {
  const PORT = process.env.PORT || 5001;
  app.listen(PORT, () => console.log(`Server running on port ${PORT}`));
}

export default app;
