'use client'

/**
 * Edit Report Page
 * Edit existing reports with the same builder interface
 */

import { useState, useEffect } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Save,
  ArrowLeft,
  GripVertical,
  Trash2,
  Type,
  BarChart3,
  Image as ImageIcon,
} from 'lucide-react'
import { ChartView } from '@/components/reporting/ChartView'
import { DataTableView } from '@/components/reporting/DataTableView'
import { useTranslation } from 'react-i18next'

type SectionType = 'text' | 'heading' | 'dashboard' | 'chart' | 'table'

interface ReportSection {
  id: string
  type: SectionType
  content: string
  title?: string
  dashboardId?: string
  chartType?: 'bar' | 'line' | 'pie' | 'composed'
  data?: any[]
  columns?: Array<{ key: string; label: string; sortable?: boolean; align?: 'left' | 'right' | 'center' }>
}

const availableDashboards = [
  { id: 'kitchen-efficiency', name: 'Kitchen Efficiency' },
  { id: 'sales-performance', name: 'Sales Performance' },
  { id: 'customer-analytics', name: 'Customer Analytics' },
  { id: 'inventory-management', name: 'Inventory Management' },
  { id: 'venue-comparison', name: 'Venue Comparison' },
  { id: 'product-performance', name: 'Product Performance' },
]

// Mock chart data
const mockChartData = [
  { label: 'Jan', value: 120 },
  { label: 'Feb', value: 145 },
  { label: 'Mar', value: 132 },
  { label: 'Apr', value: 168 },
  { label: 'May', value: 155 },
]

const mockTableData = [
  { name: 'Item 1', value: 100, percentage: 25 },
  { name: 'Item 2', value: 200, percentage: 50 },
  { name: 'Item 3', value: 100, percentage: 25 },
]

export default function EditReportPage() {
  const router = useRouter()
  const params = useParams()
  const { t } = useTranslation()
  const reportId = params.id as string

  const [reportTitle, setReportTitle] = useState('')
  const [reportDescription, setReportDescription] = useState('')
  const [department, setDepartment] = useState('')
  const [sections, setSections] = useState<ReportSection[]>([])

  // Load report data (mock for now)
  useEffect(() => {
    // In real implementation, fetch report by ID
    setReportTitle('Kitchen Efficiency Analysis - Q1 2024')
    setReportDescription('Comprehensive analysis of kitchen performance metrics')
    setDepartment('ops')
    setSections([
      {
        id: 'intro',
        type: 'heading',
        content: '',
        title: 'Introduction',
      },
      {
        id: 'intro-text',
        type: 'text',
        content: 'This report provides a comprehensive analysis of kitchen efficiency metrics...',
      },
      {
        id: 'dashboard-1',
        type: 'dashboard',
        content: '',
        dashboardId: 'kitchen-efficiency',
      },
    ])
  }, [reportId])

  const addSection = (type: SectionType, afterId?: string) => {
    const newSection: ReportSection = {
      id: Date.now().toString(),
      type,
      content: '',
      ...(type === 'heading' && { title: 'New Heading' }),
      ...(type === 'dashboard' && { dashboardId: availableDashboards[0]?.id }),
      ...(type === 'chart' && {
        chartType: 'bar',
        data: mockChartData,
      }),
      ...(type === 'table' && {
        data: mockTableData,
        columns: [
          { key: 'name', label: 'Name', sortable: true },
          { key: 'value', label: 'Value', sortable: true, align: 'right' },
          { key: 'percentage', label: '%', sortable: true, align: 'right' },
        ],
      }),
    }

    if (afterId) {
      const index = sections.findIndex((s) => s.id === afterId)
      setSections([...sections.slice(0, index + 1), newSection, ...sections.slice(index + 1)])
    } else {
      setSections([...sections, newSection])
    }
  }

  const removeSection = (id: string) => {
    setSections(sections.filter((s) => s.id !== id))
  }

  const updateSection = (id: string, updates: Partial<ReportSection>) => {
    setSections(sections.map((s) => (s.id === id ? { ...s, ...updates } : s)))
  }

  const handleSave = () => {
    // Save functionality - will be implemented with backend
    console.log('Saving report:', { reportId, reportTitle, reportDescription, department, sections })
    router.push('/reporting/reports')
  }

  return (
    <div className="space-y-6">
      {/* Page header */}
      <div className="flex items-center justify-between">
        <div>
          <div className="flex items-center gap-2 mb-2">
            <Button variant="ghost" size="sm" onClick={() => router.back()}>
              <ArrowLeft className="h-4 w-4 mr-1" />
              {t('common.back', { defaultValue: 'Back' })}
            </Button>
          </div>
          <h1 className="text-3xl font-bold text-foreground">
            {t('pages.reportBuilder.editTitle', { defaultValue: 'Edit Report' })}
          </h1>
          <p className="text-muted-foreground mt-2">
            {t('pages.reportBuilder.editSubtitle', {
              defaultValue: 'Modify your report by editing sections and importing dashboard views or charts.',
            })}
          </p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={() => router.back()}>
            {t('common.cancel', { defaultValue: 'Cancel' })}
          </Button>
          <Button onClick={handleSave}>
            <Save className="h-4 w-4 mr-2" />
            {t('pages.reportBuilder.saveChanges', { defaultValue: 'Save Changes' })}
          </Button>
        </div>
      </div>

      {/* Report metadata */}
      <Card>
        <CardHeader>
          <CardTitle>{t('pages.reportBuilder.reportInformation', { defaultValue: 'Report Information' })}</CardTitle>
          <CardDescription>{t('pages.reportBuilder.reportInformationDesc', { defaultValue: 'Basic information about your report' })}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div>
            <label className="text-sm font-medium mb-2 block">Report Title</label>
            <Input
              value={reportTitle}
              onChange={(e) => setReportTitle(e.target.value)}
              placeholder="Enter report title..."
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Description</label>
            <Textarea
              value={reportDescription}
              onChange={(e) => setReportDescription(e.target.value)}
              placeholder="Enter report description..."
              rows={3}
            />
          </div>
          <div>
            <label className="text-sm font-medium mb-2 block">Department</label>
            <Select value={department} onValueChange={setDepartment}>
              <SelectTrigger>
                <SelectValue placeholder="Select department" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="ops">Operations</SelectItem>
                <SelectItem value="finance">Finance</SelectItem>
                <SelectItem value="marketing">Marketing</SelectItem>
                <SelectItem value="commerce">Commerce</SelectItem>
                <SelectItem value="service-centre">Service Centre/Sales</SelectItem>
                <SelectItem value="hq-expansion">HQ Expansion</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {/* Report sections */}
      <div className="space-y-4">
        {sections.map((section, index) => (
          <Card key={section.id} className="relative group">
            <CardHeader>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <GripVertical className="h-5 w-5 text-muted-foreground cursor-move" />
                  <CardTitle className="text-lg">
                    {section.type === 'heading' ? (
                      <Input
                        value={section.title || ''}
                        onChange={(e) => updateSection(section.id, { title: e.target.value })}
                        className="font-semibold text-lg border-none p-0 h-auto focus-visible:ring-0"
                        placeholder="Section heading..."
                      />
                    ) : (
                      <span className="capitalize">{section.type} Section</span>
                    )}
                  </CardTitle>
                </div>
                <div className="flex gap-2">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => removeSection(section.id)}
                    className="opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {section.type === 'text' && (
                <Textarea
                  value={section.content}
                  onChange={(e) => updateSection(section.id, { content: e.target.value })}
                  placeholder="Enter your text content here..."
                  rows={6}
                  className="resize-none"
                />
              )}

              {section.type === 'heading' && (
                <div className="pt-2">
                  <Textarea
                    value={section.content}
                    onChange={(e) => updateSection(section.id, { content: e.target.value })}
                    placeholder="Enter content for this section..."
                    rows={4}
                    className="resize-none"
                  />
                </div>
              )}

              {section.type === 'dashboard' && (
                <div className="space-y-4">
                  <div>
                    <label className="text-sm font-medium mb-2 block">Select Dashboard</label>
                    <Select
                      value={section.dashboardId || ''}
                      onValueChange={(value) => updateSection(section.id, { dashboardId: value })}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Select a dashboard" />
                      </SelectTrigger>
                      <SelectContent>
                        {availableDashboards.map((dashboard) => (
                          <SelectItem key={dashboard.id} value={dashboard.id}>
                            {dashboard.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {section.dashboardId && (
                    <div className="p-4 border border-dashed rounded-lg bg-muted/30">
                      <p className="text-sm text-muted-foreground mb-2">
                        Dashboard preview: {availableDashboards.find((d) => d.id === section.dashboardId)?.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        The full dashboard view will be embedded here when the report is generated.
                      </p>
                    </div>
                  )}
                </div>
              )}

              {section.type === 'chart' && (
                <div className="space-y-4">
                  <div>
                    <label className="text-sm font-medium mb-2 block">Chart Type</label>
                    <Select
                      value={section.chartType || 'bar'}
                      onValueChange={(value: 'bar' | 'line' | 'pie' | 'composed') =>
                        updateSection(section.id, { chartType: value })
                      }
                    >
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="bar">Bar Chart</SelectItem>
                        <SelectItem value="line">Line Chart</SelectItem>
                        <SelectItem value="pie">Pie Chart</SelectItem>
                        <SelectItem value="composed">Composed Chart</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  {section.data && section.chartType && (
                    <ChartView
                      data={section.data}
                      chartType={section.chartType}
                      title=""
                      dataKey="value"
                      xAxisKey="label"
                      height={300}
                    />
                  )}
                </div>
              )}

              {section.type === 'table' && section.data && section.columns && (
                <DataTableView
                  data={section.data}
                  columns={section.columns}
                  title=""
                />
              )}
            </CardContent>

            {/* Add section buttons */}
            <div className="absolute -bottom-4 left-1/2 transform -translate-x-1/2 opacity-0 group-hover:opacity-100 transition-opacity z-10">
              <div className="flex gap-1 bg-card border border-border rounded-lg p-1 shadow-lg">
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => addSection('text', section.id)}
                  title="Add text section"
                >
                  <Type className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => addSection('heading', section.id)}
                  title="Add heading"
                >
                  <Type className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => addSection('dashboard', section.id)}
                  title="Import dashboard"
                >
                  <BarChart3 className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => addSection('chart', section.id)}
                  title="Add chart"
                >
                  <ImageIcon className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => addSection('table', section.id)}
                  title="Add table"
                >
                  <BarChart3 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </Card>
        ))}

        {/* Add section button at the end */}
        {sections.length > 0 && (
          <Card className="border-dashed">
            <CardContent className="pt-6">
              <div className="text-center py-8">
                <div className="flex gap-2 justify-center">
                  <Button variant="outline" onClick={() => addSection('heading')}>
                    <Type className="h-4 w-4 mr-2" />
                    Add Heading
                  </Button>
                  <Button variant="outline" onClick={() => addSection('text')}>
                    <Type className="h-4 w-4 mr-2" />
                    Add Text
                  </Button>
                  <Button variant="outline" onClick={() => addSection('dashboard')}>
                    <BarChart3 className="h-4 w-4 mr-2" />
                    Import Dashboard
                  </Button>
                  <Button variant="outline" onClick={() => addSection('chart')}>
                    <ImageIcon className="h-4 w-4 mr-2" />
                    Add Chart
                  </Button>
                  <Button variant="outline" onClick={() => addSection('table')}>
                    <BarChart3 className="h-4 w-4 mr-2" />
                    Add Table
                  </Button>
                </div>
              </div>
            </CardContent>
          </Card>
        )}
      </div>
    </div>
  )
}

