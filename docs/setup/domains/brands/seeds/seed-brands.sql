-- Seed: Insert known 24Indoor brands and initial published brand packs
-- Idempotent: uses MERGE to avoid duplicates

-- Step 1: Seed brand records
MERGE brands.Brands AS target
USING (VALUES
    ('24Indoor',     '24indoor'),
    ('Beestenboel',  'beestenboel'),
    ('Bungelland',   'bungelland'),
    ('Candy Castle', 'candy-castle'),
    ('Monkey Town',  'monkey-town'),
    ('Rascals',      'rascals'),
    ('Street Jump',  'street-jump'),
    ('Tobebox',      'tobebox')
) AS source (Name, Slug)
ON target.Slug = source.Slug
WHEN NOT MATCHED THEN
    INSERT (Name, Slug, IsActive)
    VALUES (source.Name, source.Slug, 1);
PRINT 'Brand seed complete.';
GO

-- Step 2: Create initial published brand pack (v1) for each brand that lacks one
-- Uses a default token set that can be customized per brand later
INSERT INTO brands.BrandPacks (BrandId, Version, Status, TokensJson, ComponentPresetsJson, ConfigJson, PublishedAt, PublishedBy, CreatedBy)
SELECT
    b.BrandId,
    1,
    'published',
    N'{
  "colors": {
    "primary": "#1E3A5F",
    "secondary": "#4A90D9",
    "accent": "#FF6B35",
    "text": "#333333",
    "textLight": "#666666",
    "background": "#FFFFFF",
    "surface": "#F5F5F5",
    "link": "#1E3A5F",
    "onPrimary": "#FFFFFF",
    "onSecondary": "#FFFFFF"
  },
  "typography": {
    "heading": { "fontFamily": "\"Helvetica Neue\", Arial, sans-serif", "fontWeight": "700" },
    "body": { "fontFamily": "\"Open Sans\", Arial, sans-serif", "fontWeight": "400" }
  },
  "spacing": { "xs": "4px", "sm": "8px", "md": "16px", "lg": "24px", "xl": "32px", "xxl": "48px" },
  "radii": { "none": "0", "sm": "4px", "md": "8px", "lg": "16px" },
  "borders": { "thin": "1px solid", "medium": "2px solid" }
}',
    N'{
  "button": {
    "primary": { "backgroundColor": "color.primary", "color": "color.onPrimary", "padding": "spacing.sm spacing.lg", "borderRadius": "radii.md", "fontFamily": "typography.heading.fontFamily" },
    "secondary": { "backgroundColor": "transparent", "color": "color.primary", "borderColor": "color.primary", "padding": "spacing.sm spacing.lg", "borderRadius": "radii.md" }
  },
  "heading": {
    "h1": { "fontSize": "32px", "fontFamily": "typography.heading.fontFamily", "color": "color.text" },
    "h2": { "fontSize": "24px", "fontFamily": "typography.heading.fontFamily", "color": "color.text" }
  },
  "footer": {
    "minimal": { "backgroundColor": "color.surface", "color": "color.textLight", "padding": "spacing.lg" },
    "full": { "backgroundColor": "color.primary", "color": "color.onPrimary", "padding": "spacing.xl" }
  }
}',
    N'{
  "sender": { "defaultFromAddress": "no-reply@24indoor.com", "defaultFromName": "' + b.Name + N'" },
  "legal": { "companyName": "24 Indoor B.V.", "address": "", "unsubscribeText": "Click here to unsubscribe", "privacyUrl": "https://24indoor.com/privacy" },
  "social": {},
  "defaultLogoAssetId": null,
  "localesSupported": ["nl", "en", "de"]
}',
    SYSUTCDATETIME(),
    'system-seed',
    'system-seed'
FROM brands.Brands b
WHERE NOT EXISTS (
    SELECT 1 FROM brands.BrandPacks bp WHERE bp.BrandId = b.BrandId
);
PRINT 'Brand pack seed complete.';
GO
