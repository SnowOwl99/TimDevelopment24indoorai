'use client'

/**
 * Excel-style table view for matrix editing.
 * One row = one dropdown answer on a requirement path (category -> subcategory -> question).
 */

import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { MatrixFlowState, ImpactLevel, InternExtern, MaterialenOpVoorraad } from './types'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Plus, Trash2 } from 'lucide-react'

const IMPACT_OPTIONS: ImpactLevel[] = ['laag', 'midden', 'hoog', 'critical']
const INTERN_EXTERN_OPTIONS: InternExtern[] = ['Intern TD', 'Extern Expert']
const MATERIALEN_OPTIONS: MaterialenOpVoorraad[] = ['Ja', 'Nee']
const stockLabel = (value: MaterialenOpVoorraad) => (value === 'Ja' ? 'Yes' : 'No')

type MatrixEditableRow = {
  id: string
  categoryName: string
  subCategoryName: string
  requirementQuestion: string
  answerLabel: string
  popUpTip: string
  impactLevel: ImpactLevel
  internExtern: InternExtern
  supplier: string
  materialenOpVoorraad: MaterialenOpVoorraad
  levertijdMaterialen: string
}

type MatrixRenderRow = {
  row: MatrixEditableRow
  showCategory: boolean
  categoryRowSpan: number
  showSubCategory: boolean
  subCategoryRowSpan: number
  showRequirement: boolean
  requirementRowSpan: number
}

type AddActionType = 'answer' | 'requirement' | 'subcategory' | 'category'

type AddActionContext = {
  categoryName: string
  subCategoryName: string
  requirementQuestion: string
}

interface MatrixTableViewProps {
  state: MatrixFlowState
  onStateChange: (state: MatrixFlowState) => void
}

function createAnswerRowId(): string {
  return `ans-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`
}

function flattenStateToRows(state: MatrixFlowState): MatrixEditableRow[] {
  const categoryById = new Map(state.categories.map((c) => [c.id, c]))
  const subById = new Map(state.subCategories.map((s) => [s.id, s]))
  const reqById = new Map(state.requirements.map((r) => [r.id, r]))

  return state.dropdownAnswers.map((ans) => {
    const req = reqById.get(ans.requirementId)
    const sub = req ? subById.get(req.subCategoryId) : undefined
    const cat = req ? categoryById.get(req.categoryId) : undefined
    return {
      id: ans.id,
      categoryName: cat?.name ?? '',
      subCategoryName: sub?.name ?? '',
      requirementQuestion: req?.questionText ?? '',
      answerLabel: ans.label ?? '',
      popUpTip: ans.popUpTip ?? '',
      impactLevel: ans.impactLevel ?? '',
      internExtern: ans.internExtern ?? '',
      supplier: ans.supplier ?? '',
      materialenOpVoorraad: ans.materialenOpVoorraad ?? '',
      levertijdMaterialen: ans.levertijdMaterialen ?? '',
    }
  })
}

function buildStateFromRows(rows: MatrixEditableRow[]): MatrixFlowState {
  const categories: MatrixFlowState['categories'] = []
  const subCategories: MatrixFlowState['subCategories'] = []
  const requirements: MatrixFlowState['requirements'] = []
  const dropdownAnswers: MatrixFlowState['dropdownAnswers'] = []

  const categoryIdByName = new Map<string, string>()
  const subIdByCatAndName = new Map<string, string>()
  const reqIdByPath = new Map<string, string>()

  let categoryCounter = 1
  let subCounter = 1
  let reqCounter = 1

  for (const row of rows) {
    const categoryName = row.categoryName.trim() || '(category)'
    const subCategoryName = row.subCategoryName.trim() || '(subcategory)'
    const requirementQuestion = row.requirementQuestion.trim() || '(question)'

    let categoryId = categoryIdByName.get(categoryName.toLowerCase())
    if (!categoryId) {
      categoryId = `cat-${categoryCounter++}`
      categoryIdByName.set(categoryName.toLowerCase(), categoryId)
      categories.push({ id: categoryId, name: categoryName })
    }

    const subKey = `${categoryId}|${subCategoryName.toLowerCase()}`
    let subCategoryId = subIdByCatAndName.get(subKey)
    if (!subCategoryId) {
      subCategoryId = `sub-${subCounter++}`
      subIdByCatAndName.set(subKey, subCategoryId)
      subCategories.push({
        id: subCategoryId,
        categoryId,
        name: subCategoryName,
      })
    }

    const reqKey = `${categoryId}|${subCategoryId}|${requirementQuestion.toLowerCase()}`
    let requirementId = reqIdByPath.get(reqKey)
    if (!requirementId) {
      requirementId = `req-${reqCounter++}`
      reqIdByPath.set(reqKey, requirementId)
      requirements.push({
        id: requirementId,
        categoryId,
        subCategoryId,
        questionText: requirementQuestion,
      })
    }

    dropdownAnswers.push({
      id: row.id,
      requirementId,
      label: row.answerLabel,
      popUpTip: row.popUpTip,
      impactLevel: row.impactLevel,
      internExtern: row.internExtern,
      supplier: row.supplier,
      materialenOpVoorraad: row.materialenOpVoorraad,
      levertijdMaterialen:
        row.materialenOpVoorraad === 'Ja' ? '' : row.levertijdMaterialen,
    })
  }

  return { categories, subCategories, requirements, dropdownAnswers }
}

export function MatrixTableView({ state, onStateChange }: MatrixTableViewProps) {
  const { t } = useTranslation()
  const derivedRows = useMemo(() => flattenStateToRows(state), [state])
  const [rows, setRows] = useState<MatrixEditableRow[]>(derivedRows)

  useEffect(() => {
    setRows(derivedRows)
  }, [derivedRows])

  const commitRows = (nextRows: MatrixEditableRow[]) => {
    setRows(nextRows)
    onStateChange(buildStateFromRows(nextRows))
  }

  const [addActionOpen, setAddActionOpen] = useState(false)
  const [addActionType, setAddActionType] = useState<AddActionType>('answer')
  const [addContext, setAddContext] = useState<AddActionContext | null>(null)
  const [newCategoryName, setNewCategoryName] = useState('')
  const [newSubCategoryName, setNewSubCategoryName] = useState('')
  const [newRequirementQuestion, setNewRequirementQuestion] = useState('')

  const createBlankRow = (
    categoryName: string,
    subCategoryName: string,
    requirementQuestion: string
  ): MatrixEditableRow => ({
    id: createAnswerRowId(),
    categoryName,
    subCategoryName,
    requirementQuestion,
    answerLabel: '',
    popUpTip: '',
    impactLevel: '',
    internExtern: '',
    supplier: '',
    materialenOpVoorraad: '',
    levertijdMaterialen: '',
  })

  const openAddActionDialog = (row?: MatrixEditableRow) => {
    if (row) {
      setAddContext({
        categoryName: row.categoryName,
        subCategoryName: row.subCategoryName,
        requirementQuestion: row.requirementQuestion,
      })
      setAddActionType('answer')
    } else {
      setAddContext(null)
      setAddActionType('category')
    }
    setNewCategoryName('')
    setNewSubCategoryName('')
    setNewRequirementQuestion('')
    setAddActionOpen(true)
  }

  const insertAfterLastMatching = (
    matcher: (row: MatrixEditableRow) => boolean,
    nextRow: MatrixEditableRow
  ) => {
    const lastMatchingIndex = rows.reduce((acc, row, index) => {
      if (matcher(row)) return index
      return acc
    }, -1)
    const insertAt = lastMatchingIndex >= 0 ? lastMatchingIndex + 1 : rows.length
    const nextRows = [...rows]
    nextRows.splice(insertAt, 0, nextRow)
    commitRows(nextRows)
  }

  const canConfirmAddAction = useMemo(() => {
    if (addActionType === 'category') return newCategoryName.trim().length > 0
    if (addActionType === 'subcategory') return Boolean(addContext?.categoryName.trim()) && newSubCategoryName.trim().length > 0
    if (addActionType === 'requirement') return Boolean(addContext?.categoryName.trim() && addContext?.subCategoryName.trim()) && newRequirementQuestion.trim().length > 0
    return Boolean(addContext?.categoryName.trim() && addContext?.subCategoryName.trim() && addContext?.requirementQuestion.trim())
  }, [addActionType, addContext, newCategoryName, newSubCategoryName, newRequirementQuestion])

  const confirmAddAction = () => {
    if (!canConfirmAddAction) return

    if (addActionType === 'category') {
      const categoryName = newCategoryName.trim()
      const nextRow = createBlankRow(categoryName, '(subcategory)', '(question)')
      commitRows([...rows, nextRow])
      setAddActionOpen(false)
      return
    }

    if (!addContext) return

    if (addActionType === 'subcategory') {
      const subCategoryName = newSubCategoryName.trim()
      const nextRow = createBlankRow(addContext.categoryName, subCategoryName, '(question)')
      insertAfterLastMatching((row) => row.categoryName === addContext.categoryName, nextRow)
      setAddActionOpen(false)
      return
    }

    if (addActionType === 'requirement') {
      const requirementQuestion = newRequirementQuestion.trim()
      const nextRow = createBlankRow(
        addContext.categoryName,
        addContext.subCategoryName,
        requirementQuestion
      )
      insertAfterLastMatching(
        (row) =>
          row.categoryName === addContext.categoryName &&
          row.subCategoryName === addContext.subCategoryName,
        nextRow
      )
      setAddActionOpen(false)
      return
    }

    const nextRow = createBlankRow(
      addContext.categoryName,
      addContext.subCategoryName,
      addContext.requirementQuestion
    )
    insertAfterLastMatching(
      (row) =>
        row.categoryName === addContext.categoryName &&
        row.subCategoryName === addContext.subCategoryName &&
        row.requirementQuestion === addContext.requirementQuestion,
      nextRow
    )
    setAddActionOpen(false)
  }

  const sortedRows = useMemo(() => {
    return [...rows].sort((a, b) => {
      const keyA = `${a.categoryName.toLowerCase()}|${a.subCategoryName.toLowerCase()}|${a.requirementQuestion.toLowerCase()}|${a.id}`
      const keyB = `${b.categoryName.toLowerCase()}|${b.subCategoryName.toLowerCase()}|${b.requirementQuestion.toLowerCase()}|${b.id}`
      return keyA.localeCompare(keyB)
    })
  }, [rows])

  const renderRows = useMemo<MatrixRenderRow[]>(() => {
    const out: MatrixRenderRow[] = []

    const countSpan = (start: number, test: (r: MatrixEditableRow) => boolean) => {
      let span = 0
      for (let i = start; i < sortedRows.length; i++) {
        if (!test(sortedRows[i])) break
        span++
      }
      return span
    }

    for (let i = 0; i < sortedRows.length; i++) {
      const row = sortedRows[i]
      const prev = i > 0 ? sortedRows[i - 1] : null

      const showCategory = !prev || prev.categoryName !== row.categoryName
      const showSubCategory =
        !prev ||
        prev.categoryName !== row.categoryName ||
        prev.subCategoryName !== row.subCategoryName
      const showRequirement =
        !prev ||
        prev.categoryName !== row.categoryName ||
        prev.subCategoryName !== row.subCategoryName ||
        prev.requirementQuestion !== row.requirementQuestion

      const categoryRowSpan = showCategory
        ? countSpan(i, (r) => r.categoryName === row.categoryName)
        : 0
      const subCategoryRowSpan = showSubCategory
        ? countSpan(
            i,
            (r) =>
              r.categoryName === row.categoryName &&
              r.subCategoryName === row.subCategoryName
          )
        : 0
      const requirementRowSpan = showRequirement
        ? countSpan(
            i,
            (r) =>
              r.categoryName === row.categoryName &&
              r.subCategoryName === row.subCategoryName &&
              r.requirementQuestion === row.requirementQuestion
          )
        : 0

      out.push({
        row,
        showCategory,
        categoryRowSpan,
        showSubCategory,
        subCategoryRowSpan,
        showRequirement,
        requirementRowSpan,
      })
    }

    return out
  }, [sortedRows])

  const updateRow = <K extends keyof MatrixEditableRow>(
    rowId: string,
    field: K,
    value: MatrixEditableRow[K]
  ) => {
    const target = rows.find((r) => r.id === rowId)
    if (!target) return

    let nextRows: MatrixEditableRow[] = []

    if (field === 'categoryName') {
      nextRows = rows.map((row) =>
        row.categoryName === target.categoryName
          ? { ...row, categoryName: value as string }
          : row
      )
    } else if (field === 'subCategoryName') {
      nextRows = rows.map((row) =>
        row.categoryName === target.categoryName &&
        row.subCategoryName === target.subCategoryName
          ? { ...row, subCategoryName: value as string }
          : row
      )
    } else if (field === 'requirementQuestion') {
      nextRows = rows.map((row) =>
        row.categoryName === target.categoryName &&
        row.subCategoryName === target.subCategoryName &&
        row.requirementQuestion === target.requirementQuestion
          ? { ...row, requirementQuestion: value as string }
          : row
      )
    } else {
      nextRows = rows.map((row) => {
        if (row.id !== rowId) return row
        const updated: MatrixEditableRow = { ...row, [field]: value }
        if (field === 'materialenOpVoorraad' && value === 'Ja') {
          updated.levertijdMaterialen = ''
        }
        return updated
      })
    }

    commitRows(nextRows)
  }

  const removeRow = (rowId: string) => {
    if (!window.confirm('Delete this row?')) return
    const nextRows = rows.filter((r) => r.id !== rowId)
    commitRows(nextRows)
  }

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle>Matrix (Excel view)</CardTitle>
          <CardDescription>
            One row is one answer path in the flow: Category → Subcategory → Requirement → Answer.
            Use the + action on a row to add category/subcategory/requirement/answer.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="overflow-auto rounded-md border">
            <table className="min-w-[1500px] w-full text-sm">
              <thead className="bg-muted/40 sticky top-0 z-10">
                <tr className="text-left">
                  <th className="px-2 py-2 border-b whitespace-nowrap">Category</th>
                  <th className="px-2 py-2 border-b whitespace-nowrap">Subcategory</th>
                  <th className="px-2 py-2 border-b whitespace-nowrap">Requirement</th>
                  <th className="px-2 py-2 border-b whitespace-nowrap">Dropdown answer</th>
                  <th className="px-2 py-2 border-b whitespace-nowrap">Pop-up tip</th>
                  <th className="px-2 py-2 border-b whitespace-nowrap">Impact level</th>
                  <th className="px-2 py-2 border-b whitespace-nowrap">Internal TD / External expert</th>
                  <th className="px-2 py-2 border-b whitespace-nowrap">Supplier</th>
                  <th className="px-2 py-2 border-b whitespace-nowrap">Materials in stock?</th>
                  <th className="px-2 py-2 border-b whitespace-nowrap">Material lead time</th>
                  <th className="px-2 py-2 border-b whitespace-nowrap w-[92px]">Action</th>
                </tr>
              </thead>
              <tbody>
                {renderRows.length === 0 ? (
                  <tr>
                    <td className="px-3 py-6 text-muted-foreground text-center space-y-3" colSpan={11}>
                      <p>No rows yet. Add your first category to get started.</p>
                      <Button type="button" size="sm" onClick={() => openAddActionDialog()}>
                        <Plus className="h-4 w-4 mr-1" />
                        Add
                      </Button>
                    </td>
                  </tr>
                ) : (
                  renderRows.map((renderRow) => {
                    const row = renderRow.row
                    return (
                    <tr key={row.id} className="align-top">
                      {renderRow.showCategory && (
                        <td className="p-1 border-b align-top" rowSpan={renderRow.categoryRowSpan}>
                          <Input
                            value={row.categoryName}
                            onChange={(e) => updateRow(row.id, 'categoryName', e.target.value)}
                            className="h-8 min-w-[150px]"
                          />
                        </td>
                      )}
                      {renderRow.showSubCategory && (
                        <td className="p-1 border-b align-top" rowSpan={renderRow.subCategoryRowSpan}>
                          <Input
                            value={row.subCategoryName}
                            onChange={(e) => updateRow(row.id, 'subCategoryName', e.target.value)}
                            className="h-8 min-w-[150px]"
                          />
                        </td>
                      )}
                      {renderRow.showRequirement && (
                        <td className="p-1 border-b align-top" rowSpan={renderRow.requirementRowSpan}>
                          <Input
                            value={row.requirementQuestion}
                            onChange={(e) => updateRow(row.id, 'requirementQuestion', e.target.value)}
                            className="h-8 min-w-[220px]"
                          />
                        </td>
                      )}
                      <td className="p-1 border-b">
                        <Input
                          value={row.answerLabel}
                          onChange={(e) => updateRow(row.id, 'answerLabel', e.target.value)}
                          className="h-8 min-w-[180px]"
                        />
                      </td>
                      <td className="p-1 border-b">
                        <Input
                          value={row.popUpTip}
                          onChange={(e) => updateRow(row.id, 'popUpTip', e.target.value)}
                          className="h-8 min-w-[220px]"
                        />
                      </td>
                      <td className="p-1 border-b">
                        <Select
                          value={row.impactLevel || undefined}
                          onValueChange={(v) => updateRow(row.id, 'impactLevel', v as ImpactLevel)}
                        >
                          <SelectTrigger className="h-8 min-w-[140px]">
                            <SelectValue placeholder="—" />
                          </SelectTrigger>
                          <SelectContent>
                            {IMPACT_OPTIONS.map((o) => (
                              <SelectItem key={o} value={o}>
                                {t(`facilities.matrix.impact.${o}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="p-1 border-b">
                        <Select
                          value={row.internExtern || undefined}
                          onValueChange={(v) => updateRow(row.id, 'internExtern', v as InternExtern)}
                        >
                          <SelectTrigger className="h-8 min-w-[170px]">
                            <SelectValue placeholder="—" />
                          </SelectTrigger>
                          <SelectContent>
                            {INTERN_EXTERN_OPTIONS.map((o) => (
                              <SelectItem key={o} value={o}>
                                {o}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="p-1 border-b">
                        <Input
                          value={row.supplier}
                          onChange={(e) => updateRow(row.id, 'supplier', e.target.value)}
                          className="h-8 min-w-[180px]"
                        />
                      </td>
                      <td className="p-1 border-b">
                        <Select
                          value={row.materialenOpVoorraad || undefined}
                          onValueChange={(v) =>
                            updateRow(row.id, 'materialenOpVoorraad', v as MaterialenOpVoorraad)
                          }
                        >
                          <SelectTrigger className="h-8 min-w-[180px]">
                            <SelectValue placeholder="—" />
                          </SelectTrigger>
                          <SelectContent>
                            {MATERIALEN_OPTIONS.map((o) => (
                              <SelectItem key={o} value={o}>
                                {stockLabel(o)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </td>
                      <td className="p-1 border-b">
                        <Input
                          value={row.materialenOpVoorraad === 'Ja' ? '' : row.levertijdMaterialen}
                          onChange={(e) => updateRow(row.id, 'levertijdMaterialen', e.target.value)}
                          className="h-8 min-w-[160px]"
                          disabled={row.materialenOpVoorraad === 'Ja'}
                          placeholder={row.materialenOpVoorraad === 'Ja' ? 'N/A' : ''}
                        />
                      </td>
                      <td className="p-1 border-b">
                        <div className="flex items-center justify-end gap-1">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-primary"
                            title="Add item"
                            onClick={() => openAddActionDialog(row)}
                          >
                            <Plus className="h-4 w-4" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8 text-destructive"
                            title="Delete row"
                            onClick={() => removeRow(row.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </div>
                      </td>
                    </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <Dialog open={addActionOpen} onOpenChange={setAddActionOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add item</DialogTitle>
            <DialogDescription>
              Choose what you want to add to the matrix structure.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label className="text-sm font-medium">Action</label>
              <Select
                value={addActionType}
                onValueChange={(v) => setAddActionType(v as AddActionType)}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="category">Add category</SelectItem>
                  {addContext && (
                    <>
                      <SelectItem value="subcategory">Add subcategory under category</SelectItem>
                      <SelectItem value="requirement">Add requirement under subcategory</SelectItem>
                      <SelectItem value="answer">Add answer under requirement</SelectItem>
                    </>
                  )}
                </SelectContent>
              </Select>
            </div>

            {addActionType === 'category' && (
              <div className="space-y-2">
                <label className="text-sm font-medium">Category name</label>
                <Input
                  placeholder="New category"
                  value={newCategoryName}
                  onChange={(e) => setNewCategoryName(e.target.value)}
                />
              </div>
            )}

            {addContext && addActionType === 'subcategory' && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Category: <span className="font-medium text-foreground">{addContext.categoryName}</span>
                </p>
                <label className="text-sm font-medium">Subcategory name</label>
                <Input
                  placeholder="New subcategory"
                  value={newSubCategoryName}
                  onChange={(e) => setNewSubCategoryName(e.target.value)}
                />
              </div>
            )}

            {addContext && addActionType === 'requirement' && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Category: <span className="font-medium text-foreground">{addContext.categoryName}</span> · Subcategory:{' '}
                  <span className="font-medium text-foreground">{addContext.subCategoryName}</span>
                </p>
                <label className="text-sm font-medium">Requirement question</label>
                <Input
                  placeholder="New requirement question"
                  value={newRequirementQuestion}
                  onChange={(e) => setNewRequirementQuestion(e.target.value)}
                />
              </div>
            )}

            {addContext && addActionType === 'answer' && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Category: <span className="font-medium text-foreground">{addContext.categoryName}</span> · Subcategory:{' '}
                  <span className="font-medium text-foreground">{addContext.subCategoryName}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  Requirement: <span className="font-medium text-foreground">{addContext.requirementQuestion}</span>
                </p>
                <p className="text-xs text-muted-foreground">
                  A new blank answer row will be added under this requirement.
                </p>
              </div>
            )}
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setAddActionOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={confirmAddAction} disabled={!canConfirmAddAction}>
              <Plus className="h-4 w-4 mr-1" />
              Add
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
