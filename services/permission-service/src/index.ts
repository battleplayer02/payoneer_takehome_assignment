import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import { v4 as uuidv4 } from 'uuid';
import { rolesRoutes } from './routes/roles';
import { permissionsRoutes } from './routes/permissions';
import { userRolesRoutes } from './routes/user-roles';
import { policiesRoutes } from './routes/policies';

const app = express();
const PORT = process.env.PORT || 3002;

app.use(helmet());
app.use(cors());
app.use(express.json());
app.use((req, _res, next) => {
  req.headers['x-request-id'] = req.headers['x-request-id'] || uuidv4();
  next();
});

app.get('/health', (_req, res) => res.json({ status: 'ok', service: 'permission-service' }));

app.use('/v1/roles', rolesRoutes);
app.use('/v1/permissions', permissionsRoutes);
app.use('/v1/users', userRolesRoutes);
app.use('/v1/policies', policiesRoutes);

app.listen(PORT, () => console.log(`Permission Service running on port ${PORT}`));
export default app;
