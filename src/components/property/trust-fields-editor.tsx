'use client'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  CADASTRE_STATUS_LABELS,
  CADASTRE_STATUSES,
  COMMISSION_PAYER_LABELS,
  COMMISSION_PAYERS,
  COMMISSION_TYPE_LABELS,
  COMMISSION_TYPES,
  DOCUMENTS_STATUS_LABELS,
  DOCUMENTS_STATUSES,
  ENERGY_CLASSES,
  RENTAL_FURNISHED_LABELS,
  RENTAL_FURNISHED_STATUSES,
  RENTAL_UTILITIES_LABELS,
  RENTAL_UTILITIES_STATUSES,
  type TrustFormFields,
} from '@/lib/trust-fields'

/**
 * Owner/agent input for declared listing trust fields (Phase 5), shared by
 * the create form and the edit dialog. Everything is optional: an empty
 * field stays "Necompletat" on the public page — that honesty is the
 * point, so nothing here is prefilled or required. Verification is not
 * editable here; only an admin can mark values "Verificat".
 */
export function TrustFieldsEditor({
  value,
  onChange,
  idPrefix = 'trust',
  showRentalTerms = false,
}: {
  value: TrustFormFields
  onChange: (value: TrustFormFields) => void
  idPrefix?: string
  /** Rental listings also declare deposit / lease / utilities terms. */
  showRentalTerms?: boolean
}) {
  const set = (key: keyof TrustFormFields, next: string) => onChange({ ...value, [key]: next })
  const selectClassName = 'h-11 w-full rounded-md border border-input bg-background px-3 text-sm'

  return (
    <div className="space-y-5">
      <p className="text-sm leading-relaxed text-muted-foreground">
        Datele de mai jos apar în anunț ca <strong className="text-foreground">declarate de tine</strong>.
        Un administrator le poate marca ulterior ca verificate, după documente. Câmpurile lăsate
        goale apar explicit ca „Necompletat” — cumpărătorii întreabă oricum, așa că merită completate.
      </p>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-responsible-name`}>Persoană responsabilă</Label>
          <Input
            id={`${idPrefix}-responsible-name`}
            placeholder="Numele afișat în anunț"
            value={value.responsibleName}
            onChange={(event) => set('responsibleName', event.target.value)}
            className="h-11"
            maxLength={120}
          />
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-responsible-role`}>Calitate</Label>
          <select
            id={`${idPrefix}-responsible-role`}
            value={value.responsibleRole}
            onChange={(event) => set('responsibleRole', event.target.value)}
            className={selectClassName}
          >
            <option value="">Nespecificată</option>
            <option value="OWNER">Proprietar</option>
            <option value="AGENT">Agent</option>
          </select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-commission-type`}>Comision de intermediere</Label>
          <select
            id={`${idPrefix}-commission-type`}
            value={value.commissionType}
            onChange={(event) => set('commissionType', event.target.value)}
            className={selectClassName}
          >
            <option value="">Nepublicat în anunț</option>
            {COMMISSION_TYPES.map((type) => (
              <option key={type} value={type}>{COMMISSION_TYPE_LABELS[type]}</option>
            ))}
          </select>
        </div>
        {value.commissionType === 'PERCENT' ? (
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-commission-percent`}>Procent comision (%)</Label>
            <Input
              id={`${idPrefix}-commission-percent`}
              inputMode="decimal"
              placeholder="ex. 2"
              value={value.commissionPercent}
              onChange={(event) => set('commissionPercent', event.target.value)}
              className="h-11 tabular-nums"
            />
          </div>
        ) : null}
        {value.commissionType === 'FIXED' ? (
          <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-2">
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-commission-amount`}>Sumă comision</Label>
              <Input
                id={`${idPrefix}-commission-amount`}
                inputMode="decimal"
                placeholder="ex. 1500"
                value={value.commissionAmount}
                onChange={(event) => set('commissionAmount', event.target.value)}
                className="h-11 tabular-nums"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-commission-currency`}>Monedă</Label>
              <select
                id={`${idPrefix}-commission-currency`}
                value={value.commissionCurrency}
                onChange={(event) => set('commissionCurrency', event.target.value)}
                className={selectClassName}
              >
                <option value="EUR">EUR</option>
                <option value="RON">RON</option>
              </select>
            </div>
          </div>
        ) : null}
        {value.commissionType && value.commissionType !== 'NONE' ? (
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-commission-payer`}>Cine plătește comisionul</Label>
            <select
              id={`${idPrefix}-commission-payer`}
              value={value.commissionPayer}
              onChange={(event) => set('commissionPayer', event.target.value)}
              className={selectClassName}
            >
              <option value="">Nespecificat</option>
              {COMMISSION_PAYERS.map((payer) => (
                <option key={payer} value={payer}>
                  {COMMISSION_PAYER_LABELS[payer].replace(/^./, (c) => c.toUpperCase())}
                </option>
              ))}
            </select>
          </div>
        ) : null}
      </div>

      {value.commissionType ? (
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-commission-note`}>Notă despre comision (opțional)</Label>
          <Textarea
            id={`${idPrefix}-commission-note`}
            placeholder="ex. comisionul include TVA; negociabil la ofertă fermă"
            value={value.commissionNote}
            onChange={(event) => set('commissionNote', event.target.value)}
            maxLength={500}
            rows={2}
          />
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-2">
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-monthly-costs`}>Costuri lunare (întreținere + utilități)</Label>
            <Input
              id={`${idPrefix}-monthly-costs`}
              inputMode="decimal"
              placeholder="ex. 450"
              value={value.monthlyCosts}
              onChange={(event) => set('monthlyCosts', event.target.value)}
              className="h-11 tabular-nums"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-monthly-costs-currency`}>Monedă</Label>
            <select
              id={`${idPrefix}-monthly-costs-currency`}
              value={value.monthlyCostsCurrency}
              onChange={(event) => set('monthlyCostsCurrency', event.target.value)}
              className={selectClassName}
            >
              <option value="RON">RON</option>
              <option value="EUR">EUR</option>
            </select>
          </div>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-energy-class`}>Clasă energetică</Label>
          <select
            id={`${idPrefix}-energy-class`}
            value={value.energyClass}
            onChange={(event) => set('energyClass', event.target.value)}
            className={selectClassName}
          >
            <option value="">Nepublicată în anunț</option>
            {ENERGY_CLASSES.map((energyClass) => (
              <option key={energyClass} value={energyClass}>Clasa {energyClass}</option>
            ))}
          </select>
        </div>
      </div>

      {value.energyClass ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-energy-certificate-number`}>Număr certificat energetic</Label>
            <Input
              id={`${idPrefix}-energy-certificate-number`}
              value={value.energyCertificateNumber}
              onChange={(event) => set('energyCertificateNumber', event.target.value)}
              className="h-11"
              maxLength={64}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-energy-certificate-expires`}>Certificat valabil până la</Label>
            <Input
              id={`${idPrefix}-energy-certificate-expires`}
              type="date"
              value={value.energyCertificateExpiresAt}
              onChange={(event) => set('energyCertificateExpiresAt', event.target.value)}
              className="h-11 tabular-nums"
            />
          </div>
        </div>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-cadastre-status`}>Cadastru / intabulare</Label>
          <select
            id={`${idPrefix}-cadastre-status`}
            value={value.cadastreStatus}
            onChange={(event) => set('cadastreStatus', event.target.value)}
            className={selectClassName}
          >
            <option value="">Nepublicat în anunț</option>
            {CADASTRE_STATUSES.map((status) => (
              <option key={status} value={status}>{CADASTRE_STATUS_LABELS[status]}</option>
            ))}
          </select>
        </div>
        <div className="space-y-2">
          <Label htmlFor={`${idPrefix}-cadastral-number`}>Număr cadastral</Label>
          <Input
            id={`${idPrefix}-cadastral-number`}
            value={value.cadastralNumber}
            onChange={(event) => set('cadastralNumber', event.target.value)}
            className="h-11"
            maxLength={64}
          />
        </div>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${idPrefix}-documents-status`}>Documente de proprietate</Label>
        <select
          id={`${idPrefix}-documents-status`}
          value={value.documentsStatus}
          onChange={(event) => set('documentsStatus', event.target.value)}
          className={selectClassName}
        >
          <option value="">Neconfirmat în anunț</option>
          {DOCUMENTS_STATUSES.map((status) => (
            <option key={status} value={status}>{DOCUMENTS_STATUS_LABELS[status]}</option>
          ))}
        </select>
        <p className="text-xs leading-relaxed text-muted-foreground">
          Dacă modifici aceste date după o verificare administrativă, verificarea se resetează
          automat și anunțul revine la „Declarat” până la o nouă verificare.
        </p>
      </div>

      <div className="space-y-5 border-t border-dashed border-border pt-5">
        <div>
          <h4 className="text-sm font-semibold">Proiect / ansamblu nou (opțional)</h4>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Completează doar dacă locuința face parte dintr-un proiect cu nume. Anunțurile
            care declară același proiect sunt grupate pe pagina publică a proiectului;
            nu deducem proiectul din titlu sau descriere.
          </p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-project-name`}>Nume proiect / ansamblu</Label>
            <Input
              id={`${idPrefix}-project-name`}
              placeholder="ex. numele ansamblului rezidențial"
              value={value.projectName}
              onChange={(event) => set('projectName', event.target.value)}
              className="h-11"
              maxLength={120}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-building-name`}>Clădire / fază (opțional)</Label>
            <Input
              id={`${idPrefix}-building-name`}
              placeholder="ex. Corp B · Faza 2"
              value={value.buildingName}
              onChange={(event) => set('buildingName', event.target.value)}
              className="h-11"
              maxLength={80}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-developer-name`}>Dezvoltator (opțional)</Label>
            <Input
              id={`${idPrefix}-developer-name`}
              placeholder="Numele dezvoltatorului, cum apare în acte"
              value={value.developerName}
              onChange={(event) => set('developerName', event.target.value)}
              className="h-11"
              maxLength={120}
            />
          </div>
        </div>
      </div>

      {showRentalTerms ? (
        <div className="space-y-5 border-t border-dashed border-border pt-5">
          <div>
            <h4 className="text-sm font-semibold">Condiții de închiriere</h4>
            <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
              Garanția, durata contractului și utilitățile sunt primele întrebări ale unui
              chiriaș. Ce lași gol apare explicit ca „Necompletat” în anunț; garanția 0 înseamnă
              declarat „fără garanție”.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-2">
              <div className="space-y-2">
                <Label htmlFor={`${idPrefix}-rental-deposit`}>Garanție (depozit)</Label>
                <Input
                  id={`${idPrefix}-rental-deposit`}
                  inputMode="decimal"
                  placeholder="ex. 700 · 0 = fără garanție"
                  value={value.rentalDepositAmount}
                  onChange={(event) => set('rentalDepositAmount', event.target.value)}
                  className="h-11 tabular-nums"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor={`${idPrefix}-rental-deposit-currency`}>Monedă</Label>
                <select
                  id={`${idPrefix}-rental-deposit-currency`}
                  value={value.rentalDepositCurrency}
                  onChange={(event) => set('rentalDepositCurrency', event.target.value)}
                  className={selectClassName}
                >
                  <option value="EUR">EUR</option>
                  <option value="RON">RON</option>
                </select>
              </div>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-rental-advance`}>Chirie în avans (luni)</Label>
              <Input
                id={`${idPrefix}-rental-advance`}
                inputMode="numeric"
                placeholder="ex. 1 · 0 = fără avans"
                value={value.rentalAdvanceMonths}
                onChange={(event) => set('rentalAdvanceMonths', event.target.value)}
                className="h-11 tabular-nums"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-rental-lease-term`}>Durată minimă contract (luni)</Label>
              <Input
                id={`${idPrefix}-rental-lease-term`}
                inputMode="numeric"
                placeholder="ex. 12"
                value={value.rentalLeaseTermMonths}
                onChange={(event) => set('rentalLeaseTermMonths', event.target.value)}
                className="h-11 tabular-nums"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-rental-available-from`}>Disponibil de la</Label>
              <Input
                id={`${idPrefix}-rental-available-from`}
                type="date"
                value={value.rentalAvailableFrom}
                onChange={(event) => set('rentalAvailableFrom', event.target.value)}
                className="h-11 tabular-nums"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-rental-utilities`}>Utilități</Label>
              <select
                id={`${idPrefix}-rental-utilities`}
                value={value.rentalUtilitiesStatus}
                onChange={(event) => set('rentalUtilitiesStatus', event.target.value)}
                className={selectClassName}
              >
                <option value="">Nepublicat în anunț</option>
                {RENTAL_UTILITIES_STATUSES.map((status) => (
                  <option key={status} value={status}>{RENTAL_UTILITIES_LABELS[status]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-rental-furnished`}>Mobilare</Label>
              <select
                id={`${idPrefix}-rental-furnished`}
                value={value.rentalFurnishedStatus}
                onChange={(event) => set('rentalFurnishedStatus', event.target.value)}
                className={selectClassName}
              >
                <option value="">Nepublicat în anunț</option>
                {RENTAL_FURNISHED_STATUSES.map((status) => (
                  <option key={status} value={status}>{RENTAL_FURNISHED_LABELS[status]}</option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-rental-pets`}>Animale de companie</Label>
              <select
                id={`${idPrefix}-rental-pets`}
                value={value.rentalPetsAllowed}
                onChange={(event) => set('rentalPetsAllowed', event.target.value)}
                className={selectClassName}
              >
                <option value="">Nepublicat în anunț</option>
                <option value="true">Acceptate</option>
                <option value="false">Neacceptate</option>
              </select>
            </div>
          </div>
          {value.rentalUtilitiesStatus ? (
            <div className="space-y-2">
              <Label htmlFor={`${idPrefix}-rental-utilities-note`}>Ce include / ce se plătește separat (opțional)</Label>
              <Textarea
                id={`${idPrefix}-rental-utilities-note`}
                placeholder="ex. internet și TV incluse; curentul și gazul se plătesc separat, după consum"
                value={value.rentalUtilitiesNote}
                onChange={(event) => set('rentalUtilitiesNote', event.target.value)}
                maxLength={500}
                rows={2}
              />
            </div>
          ) : null}
          <div className="space-y-2">
            <Label htmlFor={`${idPrefix}-rental-terms-note`}>Alte condiții de închiriere (opțional)</Label>
            <Textarea
              id={`${idPrefix}-rental-terms-note`}
              placeholder="ex. garanția se restituie în 15 zile de la predare, dacă nu există datorii sau deteriorări"
              value={value.rentalTermsNote}
              onChange={(event) => set('rentalTermsNote', event.target.value)}
              maxLength={500}
              rows={2}
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
