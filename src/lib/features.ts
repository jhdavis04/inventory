import type { RequestHandler } from 'express';

export const shopifyEnabled = () => process.env.ENABLE_SHOPIFY === 'true';

// the channel types the product shows. Shopify is built, tested, and hidden.
export const enabledChannelTypes = () => ['etsy', 'custom', ...(shopifyEnabled() ? ['shopify'] : [])];

// put in front of any Shopify route route doesnt exist if switch is off
// FOR FUTURE USE
export const requireShopify: RequestHandler = (req, res, next) => {
	if (shopifyEnabled()) return next();
	res.status(404).json({ error: 'Not found' });
};