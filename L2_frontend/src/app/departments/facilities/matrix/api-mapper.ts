import type {
  FacilitiesMatrixRule,
  FacilitiesMatrixRuleCreateRequest,
} from '@/lib/api/types'
import type {
  MatrixFlowState,
  Category,
  SubCategory,
  Requirement,
  DropdownAnswer,
} from './types'

const normalizeKey = (value: string, fallback: string) => {
  const base = value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return base || fallback
}

const catIdFor = (categoryKey: string) => `cat:${categoryKey}`
const subIdFor = (categoryKey: string, subCategoryKey: string) => `sub:${categoryKey}:${subCategoryKey}`
const reqIdFor = (categoryKey: string, subCategoryKey: string, requirementKey: string) =>
  `req:${categoryKey}:${subCategoryKey}:${requirementKey}`

export function mapRulesToMatrixState(rules: FacilitiesMatrixRule[]): MatrixFlowState {
  const categories = new Map<string, Category>()
  const subCategories = new Map<string, SubCategory>()
  const requirements = new Map<string, Requirement>()
  const answers: DropdownAnswer[] = []

  const ordered = [...rules].sort((a, b) => {
    const keyA = `${a.category_key}|${a.sub_category_key}|${a.requirement_key}|${String(a.sort_order).padStart(6, '0')}|${a.answer_key}`
    const keyB = `${b.category_key}|${b.sub_category_key}|${b.requirement_key}|${String(b.sort_order).padStart(6, '0')}|${b.answer_key}`
    return keyA.localeCompare(keyB)
  })

  for (const rule of ordered) {
    const categoryId = catIdFor(rule.category_key)
    const subCategoryId = subIdFor(rule.category_key, rule.sub_category_key)
    const requirementId = reqIdFor(rule.category_key, rule.sub_category_key, rule.requirement_key)

    if (!categories.has(categoryId)) {
      categories.set(categoryId, { id: categoryId, name: rule.category_label })
    }
    if (!subCategories.has(subCategoryId)) {
      subCategories.set(subCategoryId, {
        id: subCategoryId,
        categoryId,
        name: rule.sub_category_label,
      })
    }
    if (!requirements.has(requirementId)) {
      requirements.set(requirementId, {
        id: requirementId,
        categoryId,
        subCategoryId,
        questionText: rule.requirement_question,
      })
    }

    answers.push({
      id: rule.matrix_rule_id,
      requirementId,
      label: rule.answer_label,
      popUpTip: rule.pop_up_tip || '',
      impactLevel: rule.impact_level,
      internExtern: rule.resolver_type === 'intern_td' ? 'Intern TD' : 'Extern Expert',
      supplier: rule.supplier || '',
      materialenOpVoorraad: rule.materials_in_stock ? 'Ja' : 'Nee',
      levertijdMaterialen: rule.material_lead_time || '',
    })
  }

  return {
    categories: Array.from(categories.values()),
    subCategories: Array.from(subCategories.values()),
    requirements: Array.from(requirements.values()),
    dropdownAnswers: answers,
  }
}

export function flattenMatrixStateToCreateRequests(state: MatrixFlowState): FacilitiesMatrixRuleCreateRequest[] {
  const categoryById = new Map(state.categories.map((c) => [c.id, c]))
  const subById = new Map(state.subCategories.map((s) => [s.id, s]))
  const requirementsById = new Map(state.requirements.map((r) => [r.id, r]))
  const answersByReq = new Map<string, DropdownAnswer[]>()
  for (const answer of state.dropdownAnswers) {
    const list = answersByReq.get(answer.requirementId) ?? []
    list.push(answer)
    answersByReq.set(answer.requirementId, list)
  }

  const payloads: FacilitiesMatrixRuleCreateRequest[] = []

  for (const requirement of state.requirements) {
    const sub = subById.get(requirement.subCategoryId)
    const cat = categoryById.get(requirement.categoryId)
    if (!sub || !cat) continue

    const categoryKey = normalizeKey(cat.name, 'category')
    const subCategoryKey = normalizeKey(sub.name, 'subcategory')
    const requirementKey = normalizeKey(requirement.questionText || requirement.id, 'requirement')
    const answers = answersByReq.get(requirement.id) ?? []

    answers.forEach((answer, index) => {
      payloads.push({
        category_key: categoryKey,
        category_label: cat.name || 'Onbekend',
        sub_category_key: subCategoryKey,
        sub_category_label: sub.name || 'Onbekend',
        requirement_key: requirementKey,
        requirement_question: requirement.questionText || '(geen vraag)',
        answer_key: normalizeKey(answer.label || answer.id, `answer_${index + 1}`),
        answer_label: answer.label || '(leeg)',
        pop_up_tip: answer.popUpTip || null,
        impact_level: answer.impactLevel || 'midden',
        resolver_type: answer.internExtern === 'Extern Expert' ? 'extern_expert' : 'intern_td',
        supplier: answer.supplier || null,
        materials_in_stock: answer.materialenOpVoorraad === 'Ja',
        material_lead_time:
          answer.materialenOpVoorraad === 'Ja'
            ? null
            : answer.levertijdMaterialen || null,
        sort_order: index,
      })
    })
  }

  return payloads
}
