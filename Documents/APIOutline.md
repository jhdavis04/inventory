### API Outline
##### Initial API Plan
Business - Uses business table
- GET `/api/business`
	- Return business profile
- PATCH `/api/business`
	- Update the business profile

Categories - Uses category table
- GET `/api/categories`
	- Return a list of categories
- POST `/api/categories`
	- Creates a new category
- PATCH `/api/categories/:id`
	- Update a category
- DELETE `/api/categories/:id`
	- Remove a category

Products
- GET `/api/products`
	- Return a list of all products
	- Connects with Products
- GET `/api/products/:id`
	- Return specific product
	- Connects Product + Category + BillOfMaterial
- POST `/api/products
	- Create a new product
	- Connects with Products
- PATCH `/api/products/:id`
	- Update a product
	- Connects with Products
- DELETE `/api/products/:id`
	- Delete a product
	- Connects with Products

Supplies
- GET `/api/supplies`
	- Gives list of all materials
	- Connects to Supply Table
- POST `/api/supplies`
	- Creates new material/supply
	- Connects to Supply Table
- GET `/api/supplies/:id`
	- Returns specific material
	- Connects to Supply Table + SupplyLot
- DELETE `/api/supplies/:id`
	- Delete a material
	- Connects to Supply Table
- GET `/api/supplies/:id/lots`
	- Gets history for specific material
	- Connects to SupplyLot table
- POST `/api/supplies:id/lots`
	- Creates a new record of supply purchase
	- Connects to SupplyLot table

BOM
- GET `/api/products/:id/bom`
	- Lists a "recipe" for product
	- Connects to BillOfMaterials Table + Supply
- POST `/api/products/:id/bom`
	- Adds an ingredient to product "recipe"
	- Connects to BillOfMaterials table
- DELETE `/api/products/:id/bom/:supplyId`
	- Deletes a ingredient in "recipe"
	- Connects to BillOfMaterials

Batches
- GET `/api/batches`
	- Returns list of recently made batches
	- Connects to Batch
- GET `/api/batches/:id`
	- Connects to Batch + BatchSupplyUsage + SupplyLot
	- Returns one specific batch details
- POST `/api/batches`
	- Records a batch that can be used
	- Connects with BillOfMaterials + SupplyLot, then Batch + BatchSupplyUsage + SupplyLot

Sales Channels - All connect with SalesChannel
- GET `/api/sales-channels`
	- Lists what channels business is connected to
		- EX: Etsy and Shopify
- POST `/api/sales-channels`
	- Start connecting a channel to business
- DELETE `/api/sales-channels/:id`
	- Remove a specific channel

External Orders
- GET `/api/orders`
	- List all orders
	- Connects ExternalOrder + SalesChannel
- GET `/api/orders/:id`
	- Gets specific order
	- Connects with ExternalOrder + ExternalOrderItem + Product

Product Mappings - All use ProductMapping table
- GET `/api/products/:id/mappings`
	- Show what channel maps to product
- POST `/api/product-mappings`
	- Link external item to internal item
- DELETE `/api/product-mappings/:id`
	- Remove a mapping

#### ADDED LATER 
##### All documentation for these APIs are in their respective files
- auth
- analytics
- webhooks
- activity
- config
- cost
- etsyMock
- expenses
- oauth
- siteOrders
- stock