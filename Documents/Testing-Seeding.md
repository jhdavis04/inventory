I had to use a mock Etsy store which i explain more later in here to act as though everything was being pulled from an actual etsy store, it still does everything that it actually would do in the process, but is just a fake store. It was apparently like a month long process to actually get approved by etsy to use an actual store and I did not have time to handle all the paperwork and corporate stuff that entailed
#### Seeding
- Writes a years worth of fake data
- It runs the simulate function and plays a years worth of data in memory
- Shows rising prices for supplies, production that uses oldest supplies
- Does stock adjustments and finished good stock after sales
- Then writes into tables
- Handles demo login, it handles the fake Etsy shop and mock website channel
- Does pre-seeded events and syncs so activity is not empty
- It does not do anything directly with webhooks, it is just data used to verify that everything actually works
#### Fake Etsy
- in my env file I created an ETSY_MODE=mock so the website will act as though there is an Etsy store without connecting to Etsy, uses no tokens and the only thing that the mock mode changes, is where receipt comes from
#### Webhooks
- Clicking new order calls 'POST /api/Etsy/mock/orders' and this builds a fake receipt that is designed like Etsy's receipts and is saved as a WebhookEvent with status being received
#### Processor and Receipt Fetcher
- Next it runs the actual order processor which does this
	- claim event
	- asks fetcher for receipt
	- matches products by SKU
	- saves sale-time cost
	- saves order, items, and marks the WHevent as processed
	- stock syncs with other channels
- Key difference 1 is that between mock and real is that with real Etsy would sign to web hooks route and check signature
- Key difference 2 is that the fetcher would use stored token to call Etsy's API for the receipt instead of reading the fake one. I did make the route code, it just does not get used because of mock
- Other than those two minor things, the mock uses the EXACT same code that the Etsy stuff would use
#### Stock Sync and Activity Feed
- Once order is saved, the stock is recounted and every channel that lists said product, the mock writes a set stock for item on channel to the sync log. The live version code calls Etsy's or whatever channel API here
- Updates dashboard too
#### Tests
- Vitest unit tests check stock math, analytics, sim rules, and the receipt parsing
- test-etsy-processor.ts does exactly what it says, tests the Etsy processor, that runs aagainst the actual database with fake fetcher
- Manual demo is everything end to end

#### REAL
- Database
- API
- Login
- Processor
- Order-saving
- sale-time cost
- stock math
- syncing
- analytics
- UI
#### MOCKED
- Etsys side
	- OAuth
	- Webhook signing
	- receipt fetching
	- stock sync call
- Everything is real but Etsy's side is replaced by something that sends the same type of data 
#### Designed
- Live Etsy
- Real stock updates