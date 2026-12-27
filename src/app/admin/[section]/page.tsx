import { notFound, redirect } from 'next/navigation'

const SECTION_SLUGS: Record<string, string> = {
  proprietati: 'properties',
  utilizatori: 'people',
  operatiuni: 'tasks',
  tranzactii: 'transactions',
  setari: 'settings',
  mesaje: 'inbox',
  conformitate: 'compliance',
  'tururi-virtuale': 'virtual-tours',
  audit: 'audit',
}

export default async function AdminSectionRoute({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params
  const tab = SECTION_SLUGS[section]
  if (!tab) notFound()
  redirect(`/admin?sectiune=${tab}`)
}
