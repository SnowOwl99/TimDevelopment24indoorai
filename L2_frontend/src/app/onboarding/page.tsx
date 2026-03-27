'use client'

/**
 * Public Onboarding Page
 * Employee-facing form for Loket HR onboarding. No auth required.
 * Access via ?token=... in URL.
 */

import { useState, useEffect, useCallback } from 'react'
import { useSearchParams } from 'next/navigation'
import { apiClient } from '@/lib/api/client'
import { validateBSN } from '@/lib/utils/bsn-validation'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { AlertCircle, Loader2, FileText } from 'lucide-react'

const NATIONALITIES = ['Nederlands', 'Duits', 'Belgisch', 'Brits', 'Pools', 'Overig'] as const
const GENDERS = [
  { value: 'male', label: 'Man' },
  { value: 'female', label: 'Vrouw' },
  { value: 'unknown', label: 'Onbekend' },
] as const
const CIVIL_STATUS = [
  { value: 'unmarried', label: 'Ongehuwd' },
  { value: 'married', label: 'Gehuwd' },
  { value: 'registered_partner', label: 'Registreerd partnerschap' },
  { value: 'divorced', label: 'Gescheiden' },
  { value: 'widowed', label: 'Weduwe/weduwnaar' },
] as const
const COUNTRIES = ['Nederland', 'België', 'Duitsland', 'Verenigd Koninkrijk', 'Overig'] as const
const ID_TYPES = [
  { value: 'passport', label: 'Paspoort' },
  { value: 'id_card', label: 'ID-kaart' },
  { value: 'drivers_license', label: 'Rijbewijs' },
] as const

interface OnboardingFormData {
  firstName: string
  initials: string
  prefix: string
  lastName: string
  dateOfBirth: string
  nationality: string
  gender: string
  civilStatus: string
  country: string
  postalCode: string
  houseNumber: string
  addition: string
  street: string
  city: string
  phone: string
  mobile: string
  bsn: string
  idType: string
  idNumber: string
  iban: string
  loonheffingskorting: boolean
}

const initialForm: OnboardingFormData = {
  firstName: '',
  initials: '',
  prefix: '',
  lastName: '',
  dateOfBirth: '',
  nationality: '',
  gender: '',
  civilStatus: '',
  country: '',
  postalCode: '',
  houseNumber: '',
  addition: '',
  street: '',
  city: '',
  phone: '',
  mobile: '',
  bsn: '',
  idType: '',
  idNumber: '',
  iban: '',
  loonheffingskorting: false,
}

export default function OnboardingPage() {
  const searchParams = useSearchParams()
  const token = searchParams.get('token') ?? ''

  const [validating, setValidating] = useState(true)
  const [valid, setValid] = useState(false)
  const [employeeName, setEmployeeName] = useState('')
  const [venueName, setVenueName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState<OnboardingFormData>(initialForm)
  const [bsnError, setBsnError] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const [submitSuccess, setSubmitSuccess] = useState<string | null>(null)
  const [submitError, setSubmitError] = useState<string | null>(null)

  const [fileIdFront, setFileIdFront] = useState<File | null>(null)
  const [fileIdBack, setFileIdBack] = useState<File | null>(null)
  const [fileBankCard, setFileBankCard] = useState<File | null>(null)
  const [fileImmigration, setFileImmigration] = useState<File | null>(null)
  const [fileVog, setFileVog] = useState<File | null>(null)

  const validateToken = useCallback(async () => {
    if (!token) {
      setValidating(false)
      setValid(false)
      setError('Geen token opgegeven. Gebruik de link uit uw e-mail.')
      return
    }
    setValidating(true)
    setError(null)
    try {
      const res = await apiClient.onboarding.validate(token)
      setValid(res.is_valid)
      if (res.is_valid) {
        const parts = [res.employee_first_name, res.employee_last_name].filter(Boolean)
        setEmployeeName(parts.join(' '))
        setVenueName(res.venue_name ?? '')
      } else {
        setError('Deze link is ongeldig of verlopen.')
      }
    } catch (e) {
      setValid(false)
      setError(e instanceof Error ? e.message : 'Kon token niet valideren.')
    } finally {
      setValidating(false)
    }
  }, [token])

  useEffect(() => {
    void validateToken()
  }, [validateToken])

  const updateForm = (updates: Partial<OnboardingFormData>) => {
    setForm((prev) => ({ ...prev, ...updates }))
    if ('bsn' in updates) {
      const v = updates.bsn ?? ''
      if (v && !validateBSN(v)) setBsnError('Ongeldig BSN (controleer het 11-proef)')
      else setBsnError(null)
    }
  }

  const buildFormData = (): FormData => {
    const fd = new FormData()
    fd.append('data', JSON.stringify(form))
    if (fileIdFront) fd.append('id_front', fileIdFront)
    if (fileIdBack) fd.append('id_back', fileIdBack)
    if (fileBankCard) fd.append('bank_card', fileBankCard)
    if (fileImmigration) fd.append('immigration_form', fileImmigration)
    if (fileVog) fd.append('vog', fileVog)
    return fd
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (bsnError || !form.bsn || !validateBSN(form.bsn)) {
      setBsnError('Voer een geldig BSN in.')
      return
    }
    setSubmitting(true)
    setSubmitSuccess(null)
    setSubmitError(null)
    try {
      const fd = buildFormData()
      const res = await apiClient.onboarding.submit(token, fd)
      if (res.success) {
        setSubmitSuccess(res.message ?? 'Uw gegevens zijn succesvol verzonden.')
      } else {
        setSubmitError(res.error ?? 'Er is iets misgegaan.')
      }
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : 'Verzenden mislukt.')
    } finally {
      setSubmitting(false)
    }
  }

  if (validating) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="max-w-md w-full">
          <CardContent className="pt-6 flex flex-col items-center gap-4">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
            <p className="text-muted-foreground">Bezig met valideren...</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!valid) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-muted/30 p-4">
        <Card className="max-w-md w-full border-destructive/40">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-destructive">
              <AlertCircle className="h-5 w-5" />
              Ongeldige of verlopen link
            </CardTitle>
            <CardDescription>{error}</CardDescription>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">
              Neem contact op met uw werkgever als u een nieuwe link nodig heeft.
            </p>
          </CardContent>
        </Card>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-muted/30 py-8 px-4">
      <div className="max-w-2xl mx-auto space-y-6">
        <div className="text-center">
          <h1 className="text-2xl font-bold text-foreground">Onboardingformulier</h1>
          <p className="text-muted-foreground mt-1">
            {employeeName
              ? `Welkom ${employeeName}${venueName ? ` bij ${venueName}` : ''}. Vul uw gegevens in voor de verwerking van uw dienstverband.`
              : 'Vul uw gegevens in voor de verwerking van uw dienstverband.'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {submitSuccess && (
            <Card className="border-green-500/40 bg-green-500/5">
              <CardContent className="pt-6">
                <p className="text-green-700 dark:text-green-400">{submitSuccess}</p>
              </CardContent>
            </Card>
          )}
          {submitError && (
            <Card className="border-destructive/40">
              <CardContent className="pt-6">
                <p className="text-destructive flex items-center gap-2">
                  <AlertCircle className="h-4 w-4" />
                  {submitError}
                </p>
              </CardContent>
            </Card>
          )}

          {/* Section 1: Personal Details */}
          <Card>
            <CardHeader>
              <CardTitle>1. Persoonlijke gegevens</CardTitle>
              <CardDescription>Uw naam en persoonlijke informatie</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="firstName">Voornaam *</Label>
                  <Input
                    id="firstName"
                    value={form.firstName}
                    onChange={(e) => updateForm({ firstName: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="initials">Voorletters</Label>
                  <Input
                    id="initials"
                    value={form.initials}
                    onChange={(e) => updateForm({ initials: e.target.value })}
                  />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="prefix">Tussenvoegsel</Label>
                  <Input
                    id="prefix"
                    value={form.prefix}
                    onChange={(e) => updateForm({ prefix: e.target.value })}
                    placeholder="van, de, van de"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="lastName">Achternaam *</Label>
                  <Input
                    id="lastName"
                    value={form.lastName}
                    onChange={(e) => updateForm({ lastName: e.target.value })}
                    required
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="dateOfBirth">Geboortedatum *</Label>
                <Input
                  id="dateOfBirth"
                  type="date"
                  value={form.dateOfBirth}
                  onChange={(e) => updateForm({ dateOfBirth: e.target.value })}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>Nationaliteit</Label>
                  <Select value={form.nationality} onValueChange={(v) => updateForm({ nationality: v })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecteer" />
                    </SelectTrigger>
                    <SelectContent>
                      {NATIONALITIES.map((n) => (
                        <SelectItem key={n} value={n}>
                          {n}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label>Geslacht</Label>
                  <Select value={form.gender} onValueChange={(v) => updateForm({ gender: v })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecteer" />
                    </SelectTrigger>
                    <SelectContent>
                      {GENDERS.map((g) => (
                        <SelectItem key={g.value} value={g.value}>
                          {g.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>
              <div className="space-y-2">
                <Label>Burgerlijke staat</Label>
                <Select value={form.civilStatus} onValueChange={(v) => updateForm({ civilStatus: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecteer" />
                  </SelectTrigger>
                  <SelectContent>
                    {CIVIL_STATUS.map((c) => (
                      <SelectItem key={c.value} value={c.value}>
                        {c.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </CardContent>
          </Card>

          {/* Section 2: Address & Contact */}
          <Card>
            <CardHeader>
              <CardTitle>2. Adres & Contact</CardTitle>
              <CardDescription>Uw adresgegevens en telefoonnummers</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label>Land</Label>
                <Select value={form.country} onValueChange={(v) => updateForm({ country: v })}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecteer" />
                  </SelectTrigger>
                  <SelectContent>
                    {COUNTRIES.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="grid grid-cols-3 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="postalCode">Postcode *</Label>
                  <Input
                    id="postalCode"
                    value={form.postalCode}
                    onChange={(e) => updateForm({ postalCode: e.target.value.toUpperCase() })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="houseNumber">Huisnummer *</Label>
                  <Input
                    id="houseNumber"
                    value={form.houseNumber}
                    onChange={(e) => updateForm({ houseNumber: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="addition">Toevoeging</Label>
                  <Input
                    id="addition"
                    value={form.addition}
                    onChange={(e) => updateForm({ addition: e.target.value })}
                    placeholder="A, B, etc."
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="street">Straat *</Label>
                <Input
                  id="street"
                  value={form.street}
                  onChange={(e) => updateForm({ street: e.target.value })}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="city">Plaats *</Label>
                <Input
                  id="city"
                  value={form.city}
                  onChange={(e) => updateForm({ city: e.target.value })}
                  required
                />
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label htmlFor="phone">Telefoonnummer</Label>
                  <Input
                    id="phone"
                    type="tel"
                    value={form.phone}
                    onChange={(e) => updateForm({ phone: e.target.value })}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="mobile">Mobiel nummer</Label>
                  <Input
                    id="mobile"
                    type="tel"
                    value={form.mobile}
                    onChange={(e) => updateForm({ mobile: e.target.value })}
                  />
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Section 3: Identity & Payment */}
          <Card>
            <CardHeader>
              <CardTitle>3. Identiteit & Betaling</CardTitle>
              <CardDescription>BSN, legitimatie en bankgegevens</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="bsn">BSN (Burgerservicenummer) *</Label>
                <Input
                  id="bsn"
                  value={form.bsn}
                  onChange={(e) => updateForm({ bsn: e.target.value.replace(/\D/g, '').slice(0, 9) })}
                  placeholder="9 cijfers"
                  maxLength={9}
                  className={bsnError ? 'border-destructive' : ''}
                />
                {bsnError && <p className="text-sm text-destructive">{bsnError}</p>}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-2">
                  <Label>ID-type</Label>
                  <Select value={form.idType} onValueChange={(v) => updateForm({ idType: v })}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecteer" />
                    </SelectTrigger>
                    <SelectContent>
                      {ID_TYPES.map((id) => (
                        <SelectItem key={id.value} value={id.value}>
                          {id.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="space-y-2">
                  <Label htmlFor="idNumber">ID-nummer</Label>
                  <Input
                    id="idNumber"
                    value={form.idNumber}
                    onChange={(e) => updateForm({ idNumber: e.target.value })}
                  />
                </div>
              </div>
              <div className="space-y-2">
                <Label htmlFor="iban">IBAN *</Label>
                <Input
                  id="iban"
                  value={form.iban}
                  onChange={(e) => updateForm({ iban: e.target.value.toUpperCase().replace(/\s/g, '') })}
                  placeholder="NL00 BANK 0000 0000 00"
                  required
                />
              </div>
              <div className="flex items-center space-x-2">
                <Switch
                  id="loonheffingskorting"
                  checked={form.loonheffingskorting}
                  onCheckedChange={(v) => updateForm({ loonheffingskorting: v })}
                />
                <Label htmlFor="loonheffingskorting">Loonheffingskorting toepassen</Label>
              </div>

              <div className="space-y-3 pt-4 border-t">
                <p className="text-sm font-medium flex items-center gap-2">
                  <FileText className="h-4 w-4" />
                  Documenten uploaden
                </p>
                <div className="grid gap-3">
                  <div className="flex items-center gap-2">
                    <Input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => setFileIdFront(e.target.files?.[0] ?? null)}
                    />
                    <span className="text-xs text-muted-foreground">ID voorzijde *</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => setFileIdBack(e.target.files?.[0] ?? null)}
                    />
                    <span className="text-xs text-muted-foreground">ID achterzijde *</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => setFileBankCard(e.target.files?.[0] ?? null)}
                    />
                    <span className="text-xs text-muted-foreground">Bankpas (optioneel)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => setFileImmigration(e.target.files?.[0] ?? null)}
                    />
                    <span className="text-xs text-muted-foreground">Immigratieformulier (optioneel)</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <Input
                      type="file"
                      accept="image/*,.pdf"
                      onChange={(e) => setFileVog(e.target.files?.[0] ?? null)}
                    />
                    <span className="text-xs text-muted-foreground">VOG (optioneel)</span>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="flex justify-end gap-4">
            <Button type="submit" disabled={submitting || !!bsnError}>
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                  Verzenden...
                </>
              ) : (
                'Verzenden'
              )}
            </Button>
          </div>
        </form>
      </div>
    </div>
  )
}
