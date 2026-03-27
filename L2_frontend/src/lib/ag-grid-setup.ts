import { AllCommunityModule, ModuleRegistry } from 'ag-grid-community'
import type { ColDef } from 'ag-grid-community'
import { AllEnterpriseModule, LicenseManager } from 'ag-grid-enterprise'

ModuleRegistry.registerModules([AllCommunityModule, AllEnterpriseModule])

const key = process.env.NEXT_PUBLIC_AG_GRID_LICENSE_KEY
if (key) {
  LicenseManager.setLicenseKey(key)
}

export const DEFAULT_COL_DEF: ColDef = {
  sortable: true,
  filter: true,
  floatingFilter: true,
  resizable: true,
}
