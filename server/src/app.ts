import cookieParser from 'cookie-parser';
import cors from 'cors';
import express from 'express';
import type { ErrorRequestHandler, RequestHandler } from 'express';
import { config } from './config';
import { authRateLimit } from './middleware/auth-rate-limit';
import { checkOriginAndContentType } from './middleware/origin-check';
import { authRouter } from './routes/auth';
import { chatRouter } from './routes/chat';
import { crewRouter } from './routes/crew';
import { groupsRouter } from './routes/groups';
import { meRouter } from './routes/me';
import { placesRouter } from './routes/places';
import { portsRouter } from './routes/ports';
import { vesselsRouter } from './routes/vessels';

export const app = express();
export default app;

app.set('trust proxy', 1);
app.disable('x-powered-by');

app.use(
  cors({
    origin: (origin, callback) => {
      callback(null, origin === config.CLIENT_URL);
    },
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'DELETE'],
    allowedHeaders: ['Content-Type'],
  }),
);
app.use(checkOriginAndContentType);
app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());

const health: RequestHandler = (_req, res) => {
  res.json({ ok: true });
};

app.get('/api/health', health);

app.use('/api/auth', authRateLimit, authRouter);
app.use('/api/me', meRouter);
app.use('/api/ports', portsRouter);
app.use('/api/places', placesRouter);
app.use('/api/vessels', vesselsRouter);
app.use('/api/crew', crewRouter);
app.use('/api/groups', groupsRouter);
app.use('/api/chat', chatRouter);

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
  const status = typeof err?.status === 'number' ? err.status : 500;
  const message = err instanceof Error ? err.message : 'Internal Server Error';

  if (status >= 500) {
    console.error(err);
  }

  res.status(status).json({ error: status >= 500 ? 'Internal Server Error' : message });
};

app.use(errorHandler);
