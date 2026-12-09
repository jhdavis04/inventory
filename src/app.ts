import express from 'express';
import '@js-temporal/polyfill';
import './lib/temporal';

import type { ErrorRequestHandler } from 'express';

import businessRouter from './api/business';
import categoryRouter from './api/categories';
import productsRouter from './api/products';
import bomRouter from './api/bom';
import costRouter from './api/cost';
import suppliesRouter from './api/supplies';
import batchesRouter from './api/batches';
import salesChannelRouter from './api/salesChannels';
import ordersRouter from './api/orders';
import { mappingsByProduct, productMappings } from './api/productMappings';
import authRouter from './api/auth';
import { requireAuth } from './middleware/requireAuth';
import webhooksRouter from './api/webhooks';
import { oauthCallbacks, oauthStart } from './api/oauth'; // OAUTH
import expensesRouter from './api/expenses';
import { startEtsyOrderProcessor } from './jobs/etsyOrders';
import stockRouter from './api/stock';
import analyticsRouter from './api/analytics';

// --
import siteOrdersRouter from './api/siteOrders'
import etsyMockRouter from './api/etsyMock';
import activityRouter from './api/activity';
import configRouter from './api/config';
// --
const app = express();

app.use((req, res, next) => {
  console.log('REQUEST:', req.method, req.url);
  next();
});

app.use('/api/webhooks', webhooksRouter);
app.use(express.json());

app.use('/api/auth', authRouter);
app.use('/api/oauth', oauthCallbacks);  // OAUTH

//--
app.use('/api/oauth', oauthCallbacks);
app.use('/api/site', siteOrdersRouter);   
//--

app.use('/api', requireAuth);
app.use('/api/analytics', analyticsRouter);

app.use('/api/stock', stockRouter);
app.use('/api/expenses', expensesRouter);

app.use('/api/business', businessRouter);
app.use('/api/categories', categoryRouter);
app.use('/api/products', productsRouter);
app.use('/api/products', bomRouter);
app.use('/api/products', costRouter);
app.use('/api/products', mappingsByProduct);
app.use('/api/supplies', suppliesRouter);
app.use('/api/batches', batchesRouter);
app.use('/api/supplies', suppliesRouter);

app.use('/api/sales-channels/connect', oauthStart);  // OAUTH
app.use('/api/sales-channels', salesChannelRouter);

//--
app.use('/api/etsy/mock', etsyMockRouter);              // mock mode only
app.use('/api/activity', activityRouter);
app.use('/api/stock', stockRouter);
app.use('/api/config', configRouter);
//--

app.use('/api/orders', ordersRouter);
app.use('/api/product-mappings', productMappings);


app.use((req, res) => res.status(404).json({ error: 'Not Found' }));

const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error(err);
    res.status(500).json({ error: 'Internal server error'});
};
app.use(errorHandler);

const PORT = 3001;

app.listen(PORT, (error?: Error) => {
  if (error) {
    console.error(`Could not start the server on port ${PORT}:`, error.message);
    process.exit(1);
  }
  console.log(`API running on http://localhost:${PORT}`);
  startEtsyOrderProcessor().catch((e) => console.error('Could not start the Etsy processor:', e));
});

//import authRouter from './api/auth';
//const app = express();

app.get('/ping', (_req, res) => res.send('pong'));

app.use((req, res, next) => {
  console.log('REQUEST', req.method, req.url);
  next();
});

//app.use('/api/auth', authRouter);

//app.listen(3001);