import { ModuleRegistry } from 'ag-charts-community'
import { AllEnterpriseModule, LicenseManager } from 'ag-charts-enterprise'
import 'ag-charts-enterprise'

ModuleRegistry.registerModules([AllEnterpriseModule])

const key = process.env.NEXT_PUBLIC_AG_CHARTS_LICENSE_KEY
if (key) {
  LicenseManager.setLicenseKey(key)
}
