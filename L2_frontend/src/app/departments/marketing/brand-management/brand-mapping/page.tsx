/**
 * Marketing > Brand Management > Brand mapping
 *
 * Thin server component passes only topologyUrl + topologySource (strings).
 * The ~1MB GeoJSON is never passed as a prop — it is fetched client-side
 * in BrandMappingClient to avoid slow RSC serialization (see gotcha #39).
 */

import BrandMappingClient from './brand-mapping-client'

const TOPOLOGY_URL =
  process.env.BRAND_MAP_TOPOLOGY_URL ??
  'https://gisco-services.ec.europa.eu/distribution/v2/countries/geojson/CNTR_RG_60M_2024_4326.geojson'

const TOPOLOGY_SOURCE = (process.env.BRAND_MAP_SOURCE ?? 'gisco') as 'gisco' | 'natural-earth'

export default function BrandMappingPage() {
  return (
    <BrandMappingClient
      topologyUrl={TOPOLOGY_URL}
      topologySource={TOPOLOGY_SOURCE}
    />
  )
}
