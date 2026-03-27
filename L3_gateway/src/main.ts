import express from 'express';
import cookieParser from 'cookie-parser';
import { env } from './config';
import { corsMiddleware } from './middleware';
import { errorHandler } from './middleware';
import routes from './routes';

const app = express();
const PORT = env.port;

// Middleware
app.use(corsMiddleware);
// Keep JSON limit moderate; file-heavy ticket uploads use multipart handlers on route level.
app.use(express.json({ limit: '20mb' }));
app.use(cookieParser());

// Routes
app.use(routes);

// Error handler (must be last)
app.use(errorHandler);

app.listen(PORT, () => {
  console.log(`Gateway listening on port ${PORT}`);
  console.log(`Environment: ${env.nodeEnv}`);
  console.log(`Health check: http://localhost:${PORT}/health`);
});

