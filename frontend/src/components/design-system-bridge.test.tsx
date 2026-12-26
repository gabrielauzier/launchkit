import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClientProvider } from '@tanstack/react-query'
import { I18nextProvider } from 'react-i18next'
import type { ReactNode } from 'react'
import {
  DatePickerInput,
  DateRangePicker,
  useDateLocale as usePackageDateLocale,
  useDisplayLocale as usePackageDisplayLocale,
} from '@launchkit/design-system'

import { admin } from '@/lib/api'
import type { DateFormat, NumberFormat } from '@/lib/format'
import { createTestQueryClient, i18n, renderWithProviders } from '@/test/utils'
import { DesignSystemBridge } from './design-system-bridge'

vi.mock('@/lib/api', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/api')>()
  return {
    ...actual,
    admin: {
      ...actual.admin,
      numberFormat: vi.fn(),
      dateFormat: vi.fn(),
    },
  }
})

// 4 June 2026: day-first reads 04/06/2026, month-first 6/4/2026.
const JUNE_FOURTH = '2026-06-04'

function adminFormats(number: NumberFormat, date: DateFormat) {
  vi.mocked(admin.numberFormat).mockResolvedValue({ format: number })
  vi.mocked(admin.dateFormat).mockResolvedValue({ format: date })
}

/** The bridge alone, over the providers its hooks need. */
function renderUnderBridge(ui: ReactNode) {
  return render(
    <I18nextProvider i18n={i18n}>
      <QueryClientProvider client={createTestQueryClient()}>
        <DesignSystemBridge>{ui}</DesignSystemBridge>
      </QueryClientProvider>
    </I18nextProvider>,
  )
}

function PackageLocales() {
  return (
    <output>
      {usePackageDisplayLocale()} | {usePackageDateLocale()}
    </output>
  )
}

beforeEach(async () => {
  await i18n.changeLanguage('en')
  adminFormats('auto', 'auto')
})

afterEach(async () => {
  await i18n.changeLanguage('en')
})

describe('DesignSystemBridge', () => {
  it("passes the app's display and date locales to the package", async () => {
    // Day-first dots: the app resolves de-DE for numbers and en-GB for English dates.
    adminFormats('dot_comma', 'auto')

    renderUnderBridge(<PackageLocales />)

    expect(await screen.findByText('de-DE | en-GB')).toBeInTheDocument()
  })

  it('shows a date day-first when the admin date format is day-first and the language is English', async () => {
    adminFormats('auto', 'dmy')

    renderUnderBridge(<DatePickerInput value={JUNE_FOURTH} onChange={vi.fn()} />)

    expect(await screen.findByRole('button', { name: '04/06/2026' })).toBeInTheDocument()
  })

  it('shows a date day-first when the date format is on auto and the number format is day-first', async () => {
    adminFormats('space_comma', 'auto')

    renderUnderBridge(<DatePickerInput value={JUNE_FOURTH} onChange={vi.fn()} />)

    expect(await screen.findByRole('button', { name: '04/06/2026' })).toBeInTheDocument()
  })

  it('shows a date month-first when the admin formats are on auto and the language is English', async () => {
    renderUnderBridge(<DatePickerInput value={JUNE_FOURTH} onChange={vi.fn()} />)

    await vi.waitFor(() => expect(admin.dateFormat).toHaveBeenCalled())
    expect(await screen.findByRole('button', { name: '6/4/2026' })).toBeInTheDocument()
  })

  it("shows the date range texts of the app's pt-BR locale file", async () => {
    await i18n.changeLanguage('pt-BR')
    const user = userEvent.setup()

    renderUnderBridge(<DateRangePicker from="2026-06-01" to="2026-06-04" onChange={vi.fn()} />)
    await user.click(screen.getByRole('button'))

    expect(await screen.findByRole('button', { name: 'Aplicar' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Cancelar' })).toBeInTheDocument()
  })
})

describe('a package date component with no bridge', () => {
  it('renders in the order of the UI language, pt-BR', async () => {
    await i18n.changeLanguage('pt-BR')

    render(
      <I18nextProvider i18n={i18n}>
        <DatePickerInput value={JUNE_FOURTH} onChange={vi.fn()} />
      </I18nextProvider>,
    )

    expect(screen.getByRole('button', { name: '04/06/2026' })).toBeInTheDocument()
  })

  it('renders in the order of the UI language, English', () => {
    render(
      <I18nextProvider i18n={i18n}>
        <DatePickerInput value={JUNE_FOURTH} onChange={vi.fn()} />
      </I18nextProvider>,
    )

    expect(screen.getByRole('button', { name: '6/4/2026' })).toBeInTheDocument()
  })
})

describe('renderWithProviders', () => {
  it('mounts the bridge, so package date components get the admin format', async () => {
    adminFormats('auto', 'dmy')

    renderWithProviders(<DatePickerInput value={JUNE_FOURTH} onChange={vi.fn()} />)

    expect(await screen.findByRole('button', { name: '04/06/2026' })).toBeInTheDocument()
  })
})
