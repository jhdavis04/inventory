// ETSY_MODE=mock (the default) keeps everything on this machine.
// ETSY_MODE=live uses the real OAuth flow and Etsy's API.
export const etsyMock = () => (process.env.ETSY_MODE ?? 'mock') !== 'live';

// Each business gets its own pretend shop id, so two demo accounts never collide.
export const mockEtsyShopId = (businessId: number) => String(900_000_000 + businessId);