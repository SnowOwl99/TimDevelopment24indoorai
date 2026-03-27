# Brand Management API Contract

**Version**: 1.0  
**Last Updated**: 2026-03-17  
**Namespace**: `/api/admin/brands/*`  
**Authentication**: Session-based (L3 Gateway)  
**Permissions**: `marketing.brands.read`, `marketing.brands.write`

## Overview

The Brand Management API provides comprehensive CRUD operations for managing brands, brand packs, and brand assets. It supports the brand lifecycle from creation through asset management and pack versioning.

**Data Flow**: L2 Frontend → L3 Gateway → L4a App Services → L5a Database + L5f Blob Storage

## Authentication & Authorization

- **Session Authentication**: Required for all endpoints
- **Read Permission**: `marketing.brands.read` - View brands, packs, and assets
- **Write Permission**: `marketing.brands.write` - Create, update, delete brands, packs, and assets

## Common Response Patterns

### Success Response
```json
{
  "data": { /* endpoint-specific data */ },
  "meta": {
    "timestamp": "2026-03-17T10:30:00Z"
  }
}
```

### Error Response
```json
{
  "error": "Error message",
  "code": "ERROR_CODE",
  "details": { /* optional error details */ }
}
```

## Brand CRUD Operations

### List Brands
**GET** `/api/admin/brands`

Lists all brands with optional filtering.

**Query Parameters**:
- `include_inactive` (boolean, optional): Include inactive brands. Default: `false`

**Response**:
```json
{
  "brands": [
    {
      "brand_id": "123e4567-e89b-12d3-a456-426614174000",
      "name": "24 Indoor",
      "slug": "24-indoor",
      "is_active": true,
      "created_at": "2026-01-15T10:00:00Z",
      "updated_at": "2026-03-10T14:30:00Z",
      "active_pack_version": 3,
      "asset_count": 45
    }
  ]
}
```

### Get Brand
**GET** `/api/admin/brands/{brandId}`

Retrieves a specific brand by ID.

**Path Parameters**:
- `brandId` (UUID): Brand identifier

**Response**:
```json
{
  "brand_id": "123e4567-e89b-12d3-a456-426614174000",
  "name": "24 Indoor",
  "slug": "24-indoor",
  "is_active": true,
  "created_at": "2026-01-15T10:00:00Z",
  "updated_at": "2026-03-10T14:30:00Z",
  "active_pack_version": 3,
  "asset_count": 45
}
```

### Create Brand
**POST** `/api/admin/brands`

Creates a new brand.

**Request Body**:
```json
{
  "name": "New Brand",
  "slug": "new-brand"
}
```

**Validation Rules**:
- `name`: Required, max 100 characters
- `slug`: Required, max 50 characters, lowercase alphanumeric with hyphens only (`^[a-z0-9-]+$`)

**Response**: Same as Get Brand (201 Created)

### Update Brand
**PUT** `/api/admin/brands/{brandId}`

Updates an existing brand.

**Path Parameters**:
- `brandId` (UUID): Brand identifier

**Request Body**:
```json
{
  "name": "Updated Brand Name",
  "is_active": false
}
```

**Response**: Same as Get Brand

### Delete Brand
**DELETE** `/api/admin/brands/{brandId}`

Soft deletes a brand (sets `is_active` to false).

**Path Parameters**:
- `brandId` (UUID): Brand identifier

**Response**: 204 No Content

## Brand Pack Management

### List Brand Packs
**GET** `/api/admin/brands/{brandId}/packs`

Lists all packs for a brand.

**Path Parameters**:
- `brandId` (UUID): Brand identifier

**Response**:
```json
{
  "packs": [
    {
      "pack_id": "456e7890-e89b-12d3-a456-426614174001",
      "brand_id": "123e4567-e89b-12d3-a456-426614174000",
      "version": 3,
      "is_published": true,
      "is_active": true,
      "tokens_json": "{\"primary_color\": \"#FF6B35\", \"secondary_color\": \"#004E89\"}",
      "component_presets_json": "{\"button\": {\"border_radius\": \"8px\"}}",
      "config_json": "{\"theme\": \"modern\"}",
      "created_at": "2026-03-01T09:00:00Z",
      "updated_at": "2026-03-10T14:30:00Z"
    }
  ]
}
```

### Get Active Brand Pack
**GET** `/api/admin/brands/{brandId}/packs/active`

Retrieves the currently active (published) pack for a brand.

**Path Parameters**:
- `brandId` (UUID): Brand identifier

**Response**: Same as individual pack object from list

### Create Brand Pack
**POST** `/api/admin/brands/{brandId}/packs`

Creates a new brand pack version.

**Path Parameters**:
- `brandId` (UUID): Brand identifier

**Request Body**:
```json
{
  "tokens_json": "{\"primary_color\": \"#FF6B35\", \"secondary_color\": \"#004E89\"}",
  "component_presets_json": "{\"button\": {\"border_radius\": \"8px\"}}",
  "config_json": "{\"theme\": \"modern\"}",
  "clone_from_latest": false
}
```

**Validation Rules**:
- `tokens_json`: Required, valid JSON string, max 2MB
- `component_presets_json`: Optional, valid JSON string, max 2MB
- `config_json`: Optional, valid JSON string, max 2MB
- `clone_from_latest`: Optional boolean, default false

**Response**: Same as pack object (201 Created)

### Update Brand Pack
**PUT** `/api/admin/brands/packs/{packId}`

Updates an existing brand pack (only if not published).

**Path Parameters**:
- `packId` (UUID): Pack identifier

**Request Body**: Same as Create Brand Pack

**Response**: Same as pack object

### Publish Brand Pack
**POST** `/api/admin/brands/packs/{packId}/publish`

Publishes a brand pack, making it the active version.

**Path Parameters**:
- `packId` (UUID): Pack identifier

**Request Body**: Empty (`{}`)

**Response**: Same as pack object

## Brand Asset Management

### List Brand Assets
**GET** `/api/admin/brands/{brandId}/assets`

Lists all assets for a brand.

**Path Parameters**:
- `brandId` (UUID): Brand identifier

**Query Parameters**:
- `asset_type` (string, optional): Filter by asset type (`logo`, `icon`, `image`, `font`, `video`, `document`)
- `search` (string, optional): Search in asset names and descriptions

**Response**:
```json
{
  "assets": [
    {
      "asset_id": "789e1234-e89b-12d3-a456-426614174002",
      "brand_id": "123e4567-e89b-12d3-a456-426614174000",
      "name": "Primary Logo",
      "description": "Main brand logo for web use",
      "asset_type": "logo",
      "file_name": "logo-primary.png",
      "file_size": 45678,
      "mime_type": "image/png",
      "blob_path": "brands/24-indoor/assets/logo-primary.png",
      "public_url": "https://assets.24indoor.ai/brands/24-indoor/assets/logo-primary.png",
      "metadata_json": "{\"dimensions\": {\"width\": 300, \"height\": 100}}",
      "created_at": "2026-02-15T11:00:00Z",
      "updated_at": "2026-02-15T11:00:00Z"
    }
  ]
}
```

### Upload Brand Asset
**POST** `/api/admin/brands/{brandId}/assets`

Uploads a new brand asset.

**Path Parameters**:
- `brandId` (UUID): Brand identifier

**Request**: Multipart form data
- `file` (file): Asset file to upload
- `name` (string): Asset name
- `description` (string, optional): Asset description
- `asset_type` (string): Asset type (`logo`, `icon`, `image`, `font`, `video`, `document`)
- `metadata_json` (string, optional): Additional metadata as JSON

**File Restrictions**:
- **Max Size**: 50MB
- **Allowed Types**: 
  - Images: `image/png`, `image/jpeg`, `image/webp`, `image/gif`
  - Fonts: `font/woff`, `font/woff2`, `font/ttf`, `font/otf`, `application/font-*`, `application/x-font-*`
  - Documents: `application/pdf`
  - Videos: `video/mp4`, `video/webm`
- **Blocked Types**: `image/svg+xml` (security restriction)

**Response**: Same as asset object (201 Created)

### Delete Brand Asset
**DELETE** `/api/admin/brands/assets/{assetId}`

Deletes a brand asset and its associated file.

**Path Parameters**:
- `assetId` (UUID): Asset identifier

**Response**: 204 No Content

## Utility Endpoints

### Get Venue Addresses
**GET** `/api/admin/brands/venue-addresses`

Retrieves venue addresses for brand-venue mapping (used in brand portal scoping).

**Response**:
```json
{
  "venues": [
    {
      "venue_id": "venue-001",
      "name": "Amsterdam Central",
      "address": "Damrak 1, 1012 LG Amsterdam",
      "country": "Netherlands"
    }
  ]
}
```

## Error Codes

| Code | HTTP Status | Description |
|------|-------------|-------------|
| `BRAND_NOT_FOUND` | 404 | Brand does not exist |
| `PACK_NOT_FOUND` | 404 | Brand pack does not exist |
| `ASSET_NOT_FOUND` | 404 | Brand asset does not exist |
| `INVALID_SLUG` | 400 | Brand slug format is invalid |
| `SLUG_EXISTS` | 409 | Brand slug already exists |
| `PACK_ALREADY_PUBLISHED` | 409 | Cannot modify published pack |
| `INVALID_JSON` | 400 | JSON field contains invalid JSON |
| `FILE_TOO_LARGE` | 413 | Uploaded file exceeds 50MB limit |
| `INVALID_FILE_TYPE` | 400 | File type not allowed |
| `UPLOAD_FAILED` | 500 | File upload to blob storage failed |
| `PERMISSION_DENIED` | 403 | Insufficient permissions |

## Usage Examples

### Creating a Complete Brand

1. **Create Brand**:
```bash
POST /api/admin/brands
{
  "name": "Acme Corp",
  "slug": "acme-corp"
}
```

2. **Upload Logo**:
```bash
POST /api/admin/brands/{brandId}/assets
Content-Type: multipart/form-data

file: logo.png
name: "Primary Logo"
asset_type: "logo"
description: "Main brand logo"
```

3. **Create Brand Pack**:
```bash
POST /api/admin/brands/{brandId}/packs
{
  "tokens_json": "{\"primary_color\": \"#FF6B35\", \"font_family\": \"Inter\"}",
  "component_presets_json": "{\"button\": {\"border_radius\": \"8px\"}}",
  "config_json": "{\"theme\": \"corporate\"}"
}
```

4. **Publish Pack**:
```bash
POST /api/admin/brands/packs/{packId}/publish
{}
```

### Frontend Integration

The L2 frontend uses this API through the brands API client:

```typescript
import { brandsApi } from '@/lib/api/brands';

// List brands
const brands = await brandsApi.listBrands({ include_inactive: false });

// Upload asset
const formData = new FormData();
formData.append('file', file);
formData.append('name', 'Logo');
formData.append('asset_type', 'logo');
const asset = await brandsApi.uploadAsset(brandId, formData);
```

## Related Documentation

- **Database Schema**: `docs/architecture/data-scope-schema/database-schema-reference.md` (brands.* tables)
- **Permissions**: `docs/setup/domains/brands/permissions/create-marketing-brands-permissions.sql`
- **Blob Storage**: ADR-0018 (Direct blob access from L4a)
- **Brand Portal API**: `/api/brand-portal/*` (view-only access for venues)