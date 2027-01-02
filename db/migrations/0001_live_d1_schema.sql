-- Live Cloudflare D1 schema baseline (hqs-imobiliare-db, id f5dd366e-e190-48ef-b054-b4c42ad435db)
-- Captured 2027-01-02 from production before merging live-d1-auth.
-- Documents all core tables and the D1-backed /api/sb auth/storage/records tables (sb_*).
-- Do NOT run blindly against the existing live database; all statements use IF NOT EXISTS.

CREATE TABLE IF NOT EXISTS "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "name" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS "Post" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "content" TEXT,
    "published" BOOLEAN NOT NULL DEFAULT false,
    "authorId" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS "Property" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "transaction" TEXT NOT NULL,
    "price" REAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "areaSqm" REAL NOT NULL,
    "rooms" INTEGER NOT NULL,
    "bathrooms" INTEGER NOT NULL,
    "floor" INTEGER,
    "yearBuilt" INTEGER,
    "address" TEXT NOT NULL,
    "zone" TEXT NOT NULL,
    "sector" TEXT,
    "city" TEXT NOT NULL DEFAULT 'Bucuresti',
    "lat" REAL,
    "lng" REAL,
    "status" TEXT NOT NULL DEFAULT 'PUBLISHED',
    "featured" BOOLEAN NOT NULL DEFAULT false,
    "coverUrl" TEXT,
    "galleryUrls" TEXT NOT NULL DEFAULT '[]',
    "pricePerSqm" REAL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
, responsibleName TEXT, responsibleRole TEXT, commissionType TEXT, commissionPercent REAL, commissionAmount REAL, commissionCurrency TEXT, commissionPayer TEXT, commissionNote TEXT, monthlyCosts REAL, monthlyCostsCurrency TEXT, energyClass TEXT, energyCertificateNumber TEXT, energyCertificateExpiresAt TEXT, cadastreStatus TEXT, cadastralNumber TEXT, documentsStatus TEXT, trustVerificationStatus TEXT DEFAULT 'UNVERIFIED', verifiedAt TEXT, trustReviewedAt TEXT, rentalDepositAmount REAL, rentalDepositCurrency TEXT, rentalAdvanceMonths INTEGER, rentalLeaseTermMonths INTEGER, rentalUtilitiesStatus TEXT, rentalUtilitiesNote TEXT, rentalFurnishedStatus TEXT, rentalAvailableFrom DATETIME, rentalPetsAllowed BOOLEAN, rentalTermsNote TEXT, projectName TEXT, buildingName TEXT, developerName TEXT);

CREATE TABLE IF NOT EXISTS "PropertyAnalytics" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "views" INTEGER NOT NULL DEFAULT 0,
    "inquiries" INTEGER NOT NULL DEFAULT 0,
    "saves" INTEGER NOT NULL DEFAULT 0,
    "week" TEXT NOT NULL,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PropertyAnalytics_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE IF NOT EXISTS "MarketData" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "zone" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "avgPriceSqm" REAL NOT NULL,
    "avgAreaSqm" REAL NOT NULL,
    "totalListed" INTEGER NOT NULL DEFAULT 0,
    "soldCount" INTEGER NOT NULL DEFAULT 0,
    "week" TEXT NOT NULL,
    "recordedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Zone" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "sector" TEXT,
    "description" TEXT,
    "avgPriceSqm" REAL,
    "demand" TEXT NOT NULL DEFAULT 'Moderata',
    "popularFor" TEXT NOT NULL DEFAULT '[]',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "ContactSubmission" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "propertyTitle" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "NewsletterSubscription" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "PriceAlert" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "email" TEXT NOT NULL,
    "zone" TEXT,
    "propertyType" TEXT,
    "minPrice" REAL,
    "maxPrice" REAL,
    "minRooms" INTEGER,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
, "userId" TEXT);

CREATE TABLE IF NOT EXISTS "Vizionare" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "userEmail" TEXT NOT NULL,
    "userName" TEXT,
    "propertyId" TEXT NOT NULL,
    "propertyTitle" TEXT NOT NULL,
    "propertyZone" TEXT,
    "staffId" TEXT,
    "staffName" TEXT,
    "date" TEXT NOT NULL,
    "startTime" TEXT NOT NULL,
    "endTime" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'pending',
    "notes" TEXT NOT NULL DEFAULT '',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS "UserProfile" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "fullName" TEXT,
    "phone" TEXT,
    "bio" TEXT,
    "notificationPreferences" TEXT NOT NULL DEFAULT '{}',
    "displayPreferences" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL
);

CREATE TABLE IF NOT EXISTS "StaffMember" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "userId" TEXT UNIQUE,
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL UNIQUE,
    "phone" TEXT,
    "role" TEXT NOT NULL DEFAULT 'AGENT',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "avatarUrl" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Lead" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL DEFAULT 'website',
    "status" TEXT NOT NULL DEFAULT 'NEW',
    "priority" TEXT NOT NULL DEFAULT 'NORMAL',
    "name" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "phone" TEXT,
    "notes" TEXT NOT NULL DEFAULT '',
    "budgetMin" REAL,
    "budgetMax" REAL,
    "preferredZones" TEXT NOT NULL DEFAULT '[]',
    "preferredTypes" TEXT NOT NULL DEFAULT '[]',
    "transaction" TEXT,
    "propertyId" TEXT,
    "assignedToId" TEXT,
    "clientUserId" TEXT,
    "lostReason" TEXT,
    "nextFollowUpAt" DATETIME,
    "lastContactedAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "LeadActivity" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "leadId" TEXT NOT NULL,
    "actorId" TEXT,
    "actorName" TEXT,
    "type" TEXT NOT NULL,
    "body" TEXT NOT NULL DEFAULT '',
    "metadata" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "Offer" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "leadId" TEXT,
    "buyerUserId" TEXT,
    "buyerName" TEXT NOT NULL,
    "buyerEmail" TEXT NOT NULL,
    "buyerPhone" TEXT,
    "agentId" TEXT,
    "status" TEXT NOT NULL DEFAULT 'SUBMITTED',
    "amount" REAL NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EUR',
    "message" TEXT NOT NULL DEFAULT '',
    "conditions" TEXT NOT NULL DEFAULT '',
    "validUntil" DATETIME,
    "parentOfferId" DATETIME,
    "respondedAt" DATETIME,
    "responseNote" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS "NotificationLog" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "channel" TEXT NOT NULL,
    "to" TEXT NOT NULL,
    "subject" TEXT,
    "body" TEXT NOT NULL,
    "template" TEXT,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "error" TEXT,
    "metadata" TEXT NOT NULL DEFAULT '{}',
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sentAt" DATETIME
, updatedAt TEXT);

CREATE TABLE IF NOT EXISTS sb_config (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      );

CREATE TABLE IF NOT EXISTS sb_auth_users (
        id TEXT PRIMARY KEY,
        email TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        user_metadata TEXT NOT NULL DEFAULT '{}',
        app_metadata TEXT NOT NULL DEFAULT '{}',
        email_confirmed_at TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );

CREATE TABLE IF NOT EXISTS sb_auth_sessions (
        id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        revoked_at TEXT,
        created_at TEXT NOT NULL
      );

CREATE TABLE IF NOT EXISTS sb_records (
        table_name TEXT NOT NULL,
        id TEXT NOT NULL,
        data TEXT NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        PRIMARY KEY (table_name, id)
      );

CREATE TABLE IF NOT EXISTS sb_storage_objects (
        bucket TEXT NOT NULL,
        path TEXT NOT NULL,
        content_type TEXT NOT NULL,
        data_base64 TEXT NOT NULL,
        byte_size INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        PRIMARY KEY (bucket, path)
      );

CREATE TABLE IF NOT EXISTS AlertNotification (
      id TEXT PRIMARY KEY,
      email TEXT NOT NULL,
      userId TEXT,
      alertId TEXT NOT NULL,
      propertyId TEXT NOT NULL,
      propertySlug TEXT NOT NULL,
      kind TEXT NOT NULL,
      title TEXT NOT NULL,
      message TEXT NOT NULL,
      dedupeKey TEXT NOT NULL UNIQUE,
      emailStatus TEXT NOT NULL DEFAULT 'PENDING',
      emailError TEXT,
      readAt TEXT,
      createdAt TEXT NOT NULL DEFAULT (datetime('now')),
      updatedAt TEXT NOT NULL DEFAULT (datetime('now'))
    );

CREATE TABLE IF NOT EXISTS PropertyPriceHistory (
      id TEXT PRIMARY KEY,
      propertyId TEXT NOT NULL,
      oldPrice REAL,
      newPrice REAL NOT NULL,
      currency TEXT NOT NULL DEFAULT 'EUR',
      oldCurrency TEXT,
      changedAt TEXT NOT NULL DEFAULT (datetime('now')),
      changedBy TEXT,
      source TEXT NOT NULL DEFAULT 'update'
    );

CREATE TABLE IF NOT EXISTS RateLimitBucket (
  bucketKey TEXT PRIMARY KEY,
  route TEXT NOT NULL,
  windowStart INTEGER NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  expiresAt INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS FunnelDailyCount (
  day TEXT NOT NULL,
  event TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event)
);

CREATE UNIQUE INDEX IF NOT EXISTS "User_email_key" ON "User"("email");

CREATE UNIQUE INDEX IF NOT EXISTS "Property_slug_key" ON "Property"("slug");

CREATE UNIQUE INDEX IF NOT EXISTS "PropertyAnalytics_propertyId_week_key" ON "PropertyAnalytics"("propertyId", "week");

CREATE UNIQUE INDEX IF NOT EXISTS "MarketData_zone_type_week_key" ON "MarketData"("zone", "type", "week");

CREATE UNIQUE INDEX IF NOT EXISTS "Zone_name_key" ON "Zone"("name");

CREATE UNIQUE INDEX IF NOT EXISTS "Zone_slug_key" ON "Zone"("slug");

CREATE UNIQUE INDEX IF NOT EXISTS "NewsletterSubscription_email_key" ON "NewsletterSubscription"("email");

CREATE UNIQUE INDEX IF NOT EXISTS "UserProfile_userId_key" ON "UserProfile"("userId");

CREATE INDEX IF NOT EXISTS idx_sb_records_table_updated ON sb_records (table_name, updated_at);

CREATE INDEX IF NOT EXISTS idx_alertNotification_email ON AlertNotification(email, createdAt);

CREATE INDEX IF NOT EXISTS idx_alertNotification_alert ON AlertNotification(alertId);

CREATE INDEX IF NOT EXISTS idx_propertyPriceHistory_prop ON PropertyPriceHistory(propertyId, changedAt);

CREATE INDEX IF NOT EXISTS RateLimitBucket_expiresAt_idx ON RateLimitBucket (expiresAt);
