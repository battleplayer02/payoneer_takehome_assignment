import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { v4 as uuidv4 } from 'uuid';
import { tokenRoutes } from './routes/token';
import { userRoutes } from './routes/users';
import { tenantRoutes } from './routes/tenants';
import { jwksRoutes } from './routes/jwks';

const app = express();
const PORT = process.env.PORT || 3001;

app.use(helmet());
app.use(cors());
app.use(express.json());

// Request ID
app.use((req, _res, next) => {
  req.headers['x-request-id'] = req.headers['x-request-id'] || uuidv4();
  next();
});

// Health check
app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'auth-service' }));

// Routes
app.use('/auth', tokenRoutes);
app.use('/auth', jwksRoutes);
app.use('/auth/users', userRoutes);
app.use('/auth/tenants', tenantRoutes);

app.listen(PORT, () => {
  console.log(`Auth Service running on port ${PORT}`);
});

export default app;
