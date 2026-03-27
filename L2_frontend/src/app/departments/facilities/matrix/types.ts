/**
 * Facilities Matrix flow – base layer for tickets, assignments, options
 * Flow: Category → SubCategory → Requirement (question) → multiple DropdownAnswers
 * Each answer has its own: pop-up tip, impact level, intern/extern, supplier, stock, lead time
 */

export type ImpactLevel = 'laag' | 'midden' | 'hoog' | 'critical' | ''
export type InternExtern = 'Intern TD' | 'Extern Expert' | ''
export type MaterialenOpVoorraad = 'Ja' | 'Nee' | ''

export interface Category {
  id: string
  name: string
}

export interface SubCategory {
  id: string
  categoryId: string
  name: string
}

export interface Requirement {
  id: string
  categoryId: string
  subCategoryId: string
  questionText: string
}

export interface DropdownAnswer {
  id: string
  requirementId: string
  label: string
  popUpTip: string
  impactLevel: ImpactLevel
  internExtern: InternExtern
  supplier: string
  materialenOpVoorraad: MaterialenOpVoorraad
  levertijdMaterialen: string
}

export interface MatrixFlowState {
  categories: Category[]
  subCategories: SubCategory[]
  requirements: Requirement[]
  dropdownAnswers: DropdownAnswer[]
}

export function createId(): string {
  return crypto.randomUUID()
}

export function createCategory(name = ''): Category {
  return { id: createId(), name }
}

export function createSubCategory(categoryId: string, name = ''): SubCategory {
  return { id: createId(), categoryId, name }
}

export function createRequirement(categoryId: string, subCategoryId: string, questionText = ''): Requirement {
  return { id: createId(), categoryId, subCategoryId, questionText }
}

export function createDropdownAnswer(requirementId: string): DropdownAnswer {
  return {
    id: createId(),
    requirementId,
    label: '',
    popUpTip: '',
    impactLevel: '',
    internExtern: '',
    supplier: '',
    materialenOpVoorraad: '',
    levertijdMaterialen: '',
  }
}

export const INITIAL_MATRIX_STATE: MatrixFlowState = {
  categories: [
    { id: 'cat-1', name: 'Maintenance' },
    { id: 'cat-2', name: 'Inspection' },
  ],
  subCategories: [
    { id: 'sub-1', categoryId: 'cat-1', name: 'HVAC' },
    { id: 'sub-2', categoryId: 'cat-1', name: 'Electrical' },
    { id: 'sub-3', categoryId: 'cat-2', name: 'Safety' },
  ],
  requirements: [
    { id: 'req-1', categoryId: 'cat-1', subCategoryId: 'sub-1', questionText: 'What is the issue?' },
    { id: 'req-2', categoryId: 'cat-2', subCategoryId: 'sub-3', questionText: 'Inspection type?' },
  ],
  dropdownAnswers: [
    {
      id: 'ans-1',
      requirementId: 'req-1',
      label: 'Replace filter',
      popUpTip: 'Check the filter in the technical room.',
      impactLevel: 'midden',
      internExtern: 'Intern TD',
      supplier: 'Supplier A',
      materialenOpVoorraad: 'Ja',
      levertijdMaterialen: '2-5 days',
    },
    {
      id: 'ans-2',
      requirementId: 'req-1',
      label: 'Pipe leak',
      popUpTip: 'Close the main valve and contact technical service.',
      impactLevel: 'hoog',
      internExtern: 'Extern Expert',
      supplier: 'Supplier B',
      materialenOpVoorraad: 'Nee',
      levertijdMaterialen: '1-2 weeks',
    },
    {
      id: 'ans-3',
      requirementId: 'req-2',
      label: 'Annual inspection',
      popUpTip: 'Schedule with external partner.',
      impactLevel: 'hoog',
      internExtern: 'Extern Expert',
      supplier: '',
      materialenOpVoorraad: 'Nee',
      levertijdMaterialen: '',
    },
  ],
}
