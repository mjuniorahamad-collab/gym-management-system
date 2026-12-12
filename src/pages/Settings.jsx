import { useEffect, useRef, useState } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import {
  Building2,
  Database,
  Dumbbell,
  Loader2,
  MessageCircle,
  ShieldCheck,
  Sun,
  Trash2,
  Upload,
  UserPlus,
} from 'lucide-react'
import { settingsFormSchema, ptSurchargeSchema } from '@/schemas/validationSchemas'
import { useSettings, DEFAULT_SETTINGS } from '@/context/SettingsContext'
import { useToast } from '@/context/ToastContext'
import { removeGymLogo, saveGymLogo } from '@/services/photoStore'
import { getPtSurcharge, setPtSurcharge as persistPtSurcharge } from '@/services/pt'
import { getWhatsAppLink, setWhatsAppLink } from '@/services/whatsappGroup'
import { loadSampleData } from '@/services/seedService'
import { ensureOriginPeriods } from '@/services/migration'
import { inviteEmail, listInvites, revokeInvite } from '@/services/signupInvites'
import { PageHeader } from '@/components/layout/PageHeader'
import { Card, CardBody, CardHeader } from '@/components/ui/Card'
import { FormField } from '@/components/ui/FormField'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { Button } from '@/components/ui/Button'
import { ConfirmDialog } from '@/components/ui/ConfirmDialog'
import { CURRENCIES, DATE_FORMATS } from '@/utils/constants'
import { formatCurrency } from '@/utils/formatters'
import { COMMON_GYM_TIMEZONES, resolveGymTimezone } from '@/utils/gymTime'
import { normalizeClosingTime } from '@/utils/attendance'
import { useSecureImage } from '@/hooks/useSecureImage'
import { useGymLogo } from '@/hooks/usePhotoStore'
import { useAuth } from '@/context/AuthContext'
import { useTheme } from '@/context/ThemeContext'
import { IntegrityCard } from '@/components/settings/IntegrityCard'
import { isFirebaseConfigured } from '@/firebase'

/**
 * Renders an absent settings value as an empty controlled input rather than
 * `undefined`, so a value the gym has not chosen yet stays visibly unset (and
 * stays required) instead of becoming an uncontrolled field.
 */
const text = (value) => (typeof value === 'string' ? value : '')

/** Human labels for the fields the bootstrap refuses to invent. */
const FIELD_LABELS = {
  gymName: 'Gym name',
  currency: 'Currency',
  dateFormat: 'Date format',
  receiptPrefix: 'Receipt prefix',
  timezone: 'Gym timezone',
  closingTime: 'Closing time',
}

export default function Settings() {
  const {
    settings,
    updateSettings,
    error: settingsError,
    needsConfiguration,
    missingRequiredFields,
  } = useSettings()
  const toast = useToast()
  // Tenancy comes from the signed-in users/{uid} profile, the same source
  // storage.rules trusts. Branding writes are owner-only server-side, so the
  // gym id must be the caller's own gym and can never be supplied by the form.
  // Null-safe: this page is also rendered in tests without an AuthProvider, and
  // a missing context must mean "no invitation card", never a crash.
  const auth = useAuth()
  const gymId = auth?.gymId ?? null
  // The theme lives in this browser (localStorage), not in gym settings: two
  // staff on the same gym can pick different brightness without fighting.
  const { theme, setTheme } = useTheme()

  // Creating a gym creates a TENANT, and this app is multi-tenant inside one
  // database: `gyms/{gymId}` plus everything stamped with that gymId. The
  // invitation list below is what authorises a new one (firestore.rules enforces
  // it on both the gyms create and the profile bind), so only the owner sees it.
  const canInvite = auth?.can?.('settings.write') === true && isFirebaseConfigured
  // Branding bytes live in gyms/{gymId}/settings/branding as a 320px thumbnail,
  // so every render is authorised by firestore.rules and no public URL (or
  // Storage download token) is ever minted. settings.logoPath / settings.logoUrl
  // are legacy fallbacks for gyms configured before this store existed.
  const { dataUrl: logoDataUrl, refresh: refreshLogo } = useGymLogo(gymId)
  const { url: logoSrc } = useSecureImage(settings.logoPath, settings.logoUrl, logoDataUrl)

  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [seeding, setSeeding] = useState(false)
  const [migrating, setMigrating] = useState(false)
  const [migrateConfirm, setMigrateConfirm] = useState(false)
  const [ptSurcharge, setPtSurcharge] = useState('')
  const [ptLoadError, setPtLoadError] = useState('')
  const [ptSaving, setPtSaving] = useState(false)
  const [ptError, setPtError] = useState('')
  const [whatsAppLink, setWhatsAppLinkLocal] = useState('')
  const [whatsAppSaving, setWhatsAppSaving] = useState(false)
  const [whatsAppError, setWhatsAppError] = useState('')
  const logoRef = useRef(null)
  const [logoConfirm, setLogoConfirm] = useState(false)
  const [removingLogo, setRemovingLogo] = useState(false)
  const [invites, setInvites] = useState([])
  const [inviteAddress, setInviteAddress] = useState('')
  const [inviteError, setInviteError] = useState('')
  const [invitesLoading, setInvitesLoading] = useState(false)
  const [inviting, setInviting] = useState(false)
  const [revoking, setRevoking] = useState('')

  const refreshInvites = async () => {
    setInvitesLoading(true)
    setInviteError('')
    try {
      setInvites(await listInvites())
    } catch (e) {
      setInviteError(e?.message || 'Could not load invitations')
    } finally {
      setInvitesLoading(false)
    }
  }

  // Loads once the owner's role is known. `refreshInvites` is recreated every
  // render on purpose (it reads the current signed-in owner); `canInvite` only
  // flips when the role resolves, which is exactly when this must run.
  useEffect(() => {
    if (canInvite) refreshInvites()
  }, [canInvite])

  const handleInvite = async (event) => {
    event.preventDefault()
    setInviting(true)
    setInviteError('')
    try {
      await inviteEmail({ email: inviteAddress })
      setInviteAddress('')
      toast.success('Invitation saved')
      await refreshInvites()
    } catch (e) {
      setInviteError(e?.message || 'Could not save the invitation')
    } finally {
      setInviting(false)
    }
  }

  const handleRevokeInvite = async (email) => {
    setRevoking(email)
    setInviteError('')
    try {
      await revokeInvite(email)
      toast.success('Invitation revoked')
      await refreshInvites()
    } catch (e) {
      setInviteError(e?.message || 'Could not revoke the invitation')
    } finally {
      setRevoking('')
    }
  }

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm({ resolver: zodResolver(settingsFormSchema), defaultValues: DEFAULT_SETTINGS })

  useEffect(() => {
    reset({
      gymName: text(settings.gymName),
      // An explicitly empty tagline must reach the form as an empty string, not
      // as `undefined`. Passing undefined would make react-hook-form treat the
      // input as uncontrolled and stop reporting its value on submit, which
      // would silently blank the gym's chosen tagline on the next save.
      tagline: text(settings.tagline),
      currency: text(settings.currency),
      dateFormat: text(settings.dateFormat),
      // A gym created before the timezone field existed has no stored value;
      // show the same default every reader falls back to, so saving cannot
      // silently change the gym's day boundaries.
      timezone: resolveGymTimezone(settings.timezone),
      // Same reason as timezone: show the effective default so saving cannot
      // turn an absent value into a different end-of-day.
      closingTime: normalizeClosingTime(settings.closingTime),
    })
  }, [settings, reset])

  useEffect(() => {
    let active = true
    getPtSurcharge()
      .then((value) => {
        if (!active) return
        setPtSurcharge(value === 0 ? '' : String(value))
        setPtLoadError('')
      })
      .catch((e) => {
        if (!active) return
        // An unread surcharge is indistinguishable from a blank field, and
        // ptSurchargeSchema coerces '' to 0. Saving would therefore silently
        // disable PT pricing for this gym and report success. Block the save
        // until the real value has been read instead.
        setPtSurcharge('')
        setPtLoadError(e?.message || 'Could not read the current PT surcharge')
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    getWhatsAppLink()
      .then((link) => {
        if (active) setWhatsAppLinkLocal(link)
      })
      .catch(() => {
        // Kept empty on read failure; surfaced when saving.
        if (active) setWhatsAppLinkLocal('')
      })
    return () => {
      active = false
    }
  }, [])

  const handlePtSave = async () => {
    setPtError('')
    if (ptLoadError) return
    setPtSaving(true)
    try {
      const parsed = ptSurchargeSchema.parse(ptSurcharge)
      await persistPtSurcharge(parsed)
      setPtSurcharge(parsed === 0 ? '' : String(parsed))
      toast.success(`PT surcharge set to ${formatCurrency(parsed, settings.currency)}`)
    } catch (e) {
      setPtError(e?.issues?.[0]?.message || e?.message || 'Enter a valid PT surcharge')
    } finally {
      setPtSaving(false)
    }
  }

  const handleWhatsAppSave = async () => {
    setWhatsAppError('')
    setWhatsAppSaving(true)
    try {
      await setWhatsAppLink(whatsAppLink)
      setWhatsAppLinkLocal(whatsAppLink.trim())
      toast.success(whatsAppLink.trim() ? 'WhatsApp group link saved' : 'WhatsApp group link cleared')
    } catch (e) {
      setWhatsAppError(e?.issues?.[0]?.message || e?.message || 'Enter a valid WhatsApp group invite link')
    } finally {
      setWhatsAppSaving(false)
    }
  }

  const handleWhatsAppClear = async () => {
    setWhatsAppError('')
    setWhatsAppSaving(true)
    try {
      await setWhatsAppLink('')
      setWhatsAppLinkLocal('')
      toast.success('WhatsApp group link cleared')
    } catch (e) {
      setWhatsAppError(e?.issues?.[0]?.message || e?.message || 'Could not clear the WhatsApp group link')
    } finally {
      setWhatsAppSaving(false)
    }
  }

  // updateSettings() handles its own success/error toasts and resolves to a
  // boolean. try/finally only guarantees the button can never be left spinning
  // if that contract ever changes.
  const onSubmit = async (values) => {
    setSaving(true)
    try {
      await updateSettings(values)
    } finally {
      setSaving(false)
    }
  }

  // One deterministic document per gym: re-uploading replaces it in place, so
  // there is nothing to clean up if the write fails. Only a thumbnail is kept,
  // which is why no download URL is minted or persisted.
  const handleLogo = async (e) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (!gymId) {
      toast.error('Your gym could not be resolved')
      return
    }
    setUploading(true)
    try {
      await saveGymLogo(gymId, file)
      refreshLogo()
      toast.success('Logo uploaded')
    } catch (err) {
      toast.error(err.message || 'Upload failed')
    } finally {
      setUploading(false)
      if (logoRef.current) logoRef.current.value = ''
    }
  }
  // Removing the logo is the undo of uploading one, and the only way back from a
  // wrong file on every printed receipt. firestore.rules allows a client delete
  // for the branding document and nothing else in this collection, so this is
  // owner-only exactly like the upload beside it.
  const handleRemoveLogo = async () => {
    if (!gymId) {
      toast.error('Your gym could not be resolved')
      return
    }
    setRemovingLogo(true)
    try {
      await removeGymLogo(gymId)
      refreshLogo()
      toast.success('Logo removed')
    } catch (err) {
      toast.error(err.message || 'Could not remove the logo')
    } finally {
      setRemovingLogo(false)
      setLogoConfirm(false)
    }
  }

  const handleSeed = async () => {
    setSeeding(true)
    try {
      await loadSampleData()
      toast.success('Sample data loaded')
    } catch (e) {
      toast.error(e.message || 'Could not load sample data')
    } finally {
      setSeeding(false)
    }
  }

  const handleMigrate = async () => {
    setMigrating(true)
    try {
      const { created } = await ensureOriginPeriods()
      toast.success(
        created > 0
          ? `Rebuilt ${created} earlier membership period${created === 1 ? '' : 's'}`
          : 'Nothing to rebuild — all membership periods are already recorded'
      )
      setMigrateConfirm(false)
    } catch (e) {
      toast.error(e.message || 'Could not rebuild membership periods')
    } finally {
      setMigrating(false)
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader title="Settings" subtitle="Gym branding, preferences and data tools" />

      {settingsError && (
        <div
          role="alert"
          className="rounded-lg border border-red-300 bg-red-50 p-4 text-sm text-red-800 dark:border-red-500/30 dark:bg-red-500/10 dark:text-red-300"
        >
          <p className="font-semibold">Tenant settings could not be loaded</p>
          <p className="mt-1">{settingsError}</p>
          <p className="mt-2">
            Changes saved below will fail until this gym has its own scoped settings document at{' '}
            <code className="whitespace-nowrap">gyms/&#123;gymId&#125;/settings/app</code>. This is
            expected during the per-gym isolation migration &mdash; do not fall back to a shared
            global settings record.
          </p>
        </div>
      )}

      {/*
        A gym can hold a valid settings document and still be unconfigured.
        Nothing here invents a value for it: the document is created from the
        gym's own owner-of-record, and anything that cannot be derived — the
        receipt prefix above all, which ends up on printed receipts and on
        persisted payment records — is left unset and demanded here.
      */}
      {!settingsError && needsConfiguration && (
        <div
          role="status"
          className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200"
        >
          <p className="font-semibold">Finish configuring this gym</p>
          <p className="mt-1">
            These required values are not set for this gym, so nothing is being shown or printed in
            their place:{' '}
            <span className="font-medium">
              {missingRequiredFields.map((f) => FIELD_LABELS[f] || f).join(', ')}
            </span>
            . Complete them below and save. The receipt prefix in particular is never
            defaulted, because it appears on customer receipts and on stored payment records.
          </p>
        </div>
      )}

      <Card>
        <CardHeader
          title="Appearance"
          subtitle="Theme for this device only"
          actions={<Sun size={16} className="text-slate-400" />}
        />
        <CardBody>
          <div className="flex flex-wrap gap-2">
            {[
              ['dark', 'Dark'],
              ['light', 'Light'],
            ].map(([value, label]) => (
              <Button
                key={value}
                variant={theme === value ? 'primary' : 'outline'}
                size="sm"
                aria-pressed={theme === value}
                onClick={() => setTheme(value)}
              >
                {label}
              </Button>
            ))}
          </div>
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">
            Dark is the default. The choice is saved in this browser, so it does not change what
            other staff see.
          </p>
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Card>
          <CardHeader
            title="Personal Training pricing"
            subtitle="Per-gym PT surcharge added on top of a member's plan price"
            actions={<Dumbbell size={16} className="text-slate-400" />}
          />
          <CardBody>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              A Personal Training (PT) member is charged their plan price plus this surcharge. Each
              gym sets its own amount &mdash; it never applies to regular members, and past payment
              records are never changed.
            </p>
            <div className="mt-4 grid gap-4 sm:grid-cols-2">
              <FormField
                label={`PT surcharge (${settings.currency})`}
                error={ptLoadError || ptError}
                hint={
                  ptLoadError
                    ? undefined
                    : 'Enter 0 to disable PT pricing for this gym'
                }
              >
                <Input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={ptSurcharge}
                  disabled={Boolean(ptLoadError)}
                  onChange={(e) => {
                    setPtSurcharge(e.target.value)
                    setPtError('')
                  }}
                />
              </FormField>
              <div className="flex items-end">
                <Button
                  onClick={handlePtSave}
                  loading={ptSaving}
                  disabled={Boolean(ptLoadError)}
                  title={
                    ptLoadError
                      ? 'Saving is disabled until the current surcharge can be read'
                      : undefined
                  }
                >
                  Save PT surcharge
                </Button>
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="WhatsApp Group"
            subtitle="Per-gym invite link to your members' WhatsApp group"
            actions={<MessageCircle size={16} className="text-slate-400" />}
          />
          <CardBody>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Paste your gym&rsquo;s WhatsApp group invite link so staff can offer it to members. Members
              join voluntarily — nothing is ever sent or added automatically. Each gym keeps its own link.
            </p>
            <div className="mt-4 space-y-4">
              <FormField
                label="WhatsApp Group Invite Link"
                error={whatsAppError}
                hint="Leave empty to disable the invite action for this gym"
              >
                <Input
                  type="url"
                  placeholder="https://chat.whatsapp.com/…"
                  value={whatsAppLink}
                  onChange={(e) => { setWhatsAppLinkLocal(e.target.value); setWhatsAppError('') }}
                />
              </FormField>
              <div className="flex flex-wrap items-center gap-3">
                <Button onClick={handleWhatsAppSave} loading={whatsAppSaving}>
                  Save
                </Button>
                {whatsAppLink.trim() && (
                  <Button variant="outline" onClick={handleWhatsAppClear} disabled={whatsAppSaving}>
                    Clear
                  </Button>
                )}
              </div>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Gym profile"
            subtitle="Shown on login, receipts and member cards"
            actions={<Building2 size={16} className="text-slate-400" />}
          />
          <CardBody>
            {/* Branding card: a dashed drop-zone in miniature. The hint says what
                the logo is FOR, because "square works best" never told anyone why a
                receipt and a member card were about to change. */}
            <div className="mb-5 flex flex-col gap-4 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 p-4 sm:flex-row sm:items-center dark:border-slate-700 dark:bg-slate-900/40">
              <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white p-1.5 shadow-sm ring-1 ring-slate-200 dark:bg-slate-800 dark:ring-slate-700">
                {logoSrc ? (
                  <img src={logoSrc} alt="Gym logo" className="h-full w-full object-contain" />
                ) : (
                  <div className="flex h-full w-full items-center justify-center rounded-xl bg-gradient-to-br from-indigo-400 to-indigo-600 text-[#0b0d06]">
                    <Building2 size={26} />
                  </div>
                )}
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">Gym logo</p>
                <p className="mt-0.5 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                  Shown on receipts, member cards and the login screen. A square PNG or JPG works
                  best — it is stored as a 320px thumbnail.
                </p>
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Button variant="outline" size="sm" onClick={() => logoRef.current?.click()} loading={uploading}>
                    {uploading ? <Loader2 size={14} className="animate-spin" /> : <Upload size={14} />}
                    Upload logo
                  </Button>
                  {logoSrc && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setLogoConfirm(true)}
                      disabled={removingLogo}
                    >
                      <Trash2 size={14} />
                      Remove
                    </Button>
                  )}
                  <span className="text-[11px] text-slate-400">PNG or JPG · up to 10 MB</span>
                </div>
                <input ref={logoRef} type="file" accept="image/*" className="hidden" onChange={handleLogo} />
              </div>
            </div>

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Gym name" error={errors.gymName?.message} required>
                  <Input error={errors.gymName} {...register('gymName')} />
                </FormField>
                <FormField label="Tagline" error={errors.tagline?.message}>
                  <Input error={errors.tagline} {...register('tagline')} />
                </FormField>
              </div>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <FormField label="Currency" error={errors.currency?.message}>
                  <Select error={errors.currency} {...register('currency')}>
                    {CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.label}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField
                  label="Date format"
                  error={errors.dateFormat?.message}
                  hint="Stored for your gym, but not applied to date display yet — every screen currently renders the standard 'May 5, 2026' style."
                >
                  <Select error={errors.dateFormat} {...register('dateFormat')}>
                    {DATE_FORMATS.map((d) => (
                      <option key={d.value} value={d.value}>
                        {d.label}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField
                  label="Receipt prefix"
                  required
                  hint="Declared when the gym was created and frozen on gyms/{gymId}.receiptPrefix. It is not editable here: changing it would renumber receipts that have already been issued."
                >
                  <Input
                    readOnly
                    value={text(settings.receiptPrefix)}
                    placeholder="Not set"
                    className="cursor-default bg-slate-50 dark:bg-slate-800/60"
                  />
                </FormField>
                <FormField
                  label="Gym timezone"
                  error={errors.timezone?.message}
                  hint="Used for attendance days, membership expiry, reports and billing months. Attendance is recorded in this zone regardless of a staff device's own clock."
                >
                  <Select error={errors.timezone} {...register('timezone')}>
                    {COMMON_GYM_TIMEZONES.map((tz) => (
                      <option key={tz} value={tz}>
                        {tz}
                      </option>
                    ))}
                  </Select>
                </FormField>
                <FormField
                  label="Closing time"
                  error={errors.closingTime?.message}
                  hint="A member who forgets to check out is checked out at this time, so visits do not run overnight. Uses the gym timezone."
                >
                  <Input type="time" error={errors.closingTime} {...register('closingTime')} />
                </FormField>
              </div>
              <div className="flex justify-end pt-2">
                <Button type="submit" loading={saving}>
                  Save settings
                </Button>
              </div>
            </form>
          </CardBody>
        </Card>

        {/* Report-only view of the nightly dues reconciliation. Hidden in demo
            mode, where Cloud Functions do not exist and "no report" would read
            as a problem rather than as an absent feature. */}
        {isFirebaseConfigured && <IntegrityCard />}

        {/* The tenant allowlist. Owner-only, because this card is the app's
            "signup permission": no email listed here can create a gym. */}
        {canInvite && (
          <Card>
            <CardHeader
              title="Access &amp; invitations"
              subtitle="Only an invited email can create a new gym"
              actions={<UserPlus size={16} className="text-slate-400" />}
            />
            <CardBody className="space-y-4">
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Every gym is a separate tenant: its members, payments, settings and photos are its
                own and invisible to other gyms. Creating one is not open to the public — invite the
                email here first, and only then can that address sign up and create its gym.
              </p>

              <form onSubmit={handleInvite} className="flex flex-col gap-2 sm:flex-row">
                <Input
                  type="email"
                  placeholder="owner@example.com"
                  aria-label="Email to invite"
                  value={inviteAddress}
                  onChange={(e) => setInviteAddress(e.target.value)}
                  className="sm:flex-1"
                />
                <Button type="submit" loading={inviting} className="shrink-0">
                  Invite
                </Button>
              </form>

              {inviteError && (
                <p className="text-sm text-red-600 dark:text-red-400" role="alert">
                  {inviteError}
                </p>
              )}

              {invitesLoading ? (
                <p className="flex items-center gap-2 text-sm text-slate-500 dark:text-slate-400">
                  <Loader2 size={14} className="animate-spin" /> Loading invitations…
                </p>
              ) : invites.length === 0 ? (
                <p className="text-sm text-slate-500 dark:text-slate-400">
                  No invitations yet — nobody else can create a gym. An existing owner or staff
                  account signs in normally; this list only controls new gyms.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 dark:divide-slate-800">
                  {invites.map((invite) => (
                    <li
                      key={invite.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-2"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-slate-800 dark:text-slate-100">
                          {invite.email}
                        </p>
                        <p className="text-xs text-slate-400">
                          {invite.usedGymId ? 'Gym created' : 'Invited, not used yet'}
                        </p>
                      </div>
                      {!invite.usedGymId && (
                        <Button
                          variant="ghost"
                          size="sm"
                          loading={revoking === invite.id}
                          onClick={() => handleRevokeInvite(invite.id)}
                        >
                          Revoke
                        </Button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>
        )}

        <Card>
          <CardHeader
            title="Data tools"
            subtitle="Development and maintenance utilities"
            actions={<Database size={16} className="text-slate-400" />}
          />
          <CardBody className="space-y-4">
            {/* Development only. A real gym starts with empty collections — exactly
                the condition this block used to appear under — so the first thing a
                new owner saw was a button that would put 20 demo members, demo
                payments and demo receipts into their real books. */}
            {import.meta.env.DEV && (
              <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-700">
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Load sample data</p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Fills empty collections with demo members, plans, payments and classes. Only works when
                  collections are empty.
                </p>
                <Button variant="outline" size="sm" className="mt-3" onClick={handleSeed} loading={seeding}>
                  Load sample data
                </Button>
              </div>
            )}

            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-700">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Rebuild membership periods</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Creates a membership record for members whose earliest payments predate their oldest
                membership record, so historical dues stay visible and payable per period. Safe to
                run anytime — it never modifies existing records.
              </p>
              <Button variant="outline" size="sm" className="mt-3" onClick={() => setMigrateConfirm(true)} loading={migrating}>
                Rebuild membership periods
              </Button>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-700">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                Legacy record ownership
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Records created before per-gym isolation existed carry no gym. They are no longer
                claimable from this app: whichever gym signed in first would otherwise silently absorb
                pre-tenancy data that may belong to another tenant. Re-assigning them is an
                infrastructure task run against a verified backup with a full audit trail.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-700">
              <p className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-slate-100">
                <ShieldCheck size={16} className="text-emerald-500" /> Security
              </p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Role-based access is enforced both in the UI and in Firestore security rules, and every
                record is scoped to a gym. A new gym can only be created by an email invited under
                Access &amp; invitations above — signup is not open to the public.
              </p>
            </div>

            <div className="rounded-lg border border-slate-200 p-4 dark:border-slate-700">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">Cloud Functions</p>
              <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                Scheduled membership-expiry reminders and daily Firestore backups are ready in the{' '}
                <code className="rounded bg-slate-100 px-1 dark:bg-slate-800">functions/</code> folder.
                Deploy them to enable automation.
              </p>
            </div>
          </CardBody>
        </Card>
      </div>

      <ConfirmDialog
        open={logoConfirm}
        onCancel={() => setLogoConfirm(false)}
        onConfirm={handleRemoveLogo}
        loading={removingLogo}
        title="Remove the gym logo?"
        message="Receipts, member cards and the login screen go back to the default mark until you upload a new one."
        confirmLabel="Remove logo"
      />

      <ConfirmDialog
        open={migrateConfirm}
        onCancel={() => setMigrateConfirm(false)}
        onConfirm={handleMigrate}
        loading={migrating}
        title="Rebuild membership periods?"
        message="This creates membership records for earlier, undocumented membership periods (using each member's current plan price) so historical dues stay tracked per period. Existing records are never modified."
        confirmLabel="Rebuild now"
      />
    </div>
  )
}
